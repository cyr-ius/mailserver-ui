"""Shared helpers to drive the docker-mailserver container over the Docker socket.

Every mailserver management action goes through ``docker exec`` into the
mailserver container — no host directory is bind-mounted. The docker-mailserver
flat config files (``postfix-accounts.cf`` and friends) are read and written
*inside* the container, and runtime-only actions (fail2ban, DKIM generation,
reading the mail log) run there too. This requires the Docker socket to be
mounted into this container: without it every command fails with a bad gateway.

Commands always use a fixed argument list (never ``shell=True`` on our side).
When a POSIX shell is needed inside the container, user-influenced data is
passed as positional arguments or streamed on stdin — never interpolated into
the script string — so nothing reaches a shell for evaluation.
"""

import base64
import logging
import subprocess
from datetime import datetime

from ..config import DOCKER_BINARY, MAILSERVER_CONFIG_DIR, get_settings
from ..exceptions import BadGatewayException

logger = logging.getLogger(__name__)


def _run_docker(
    cmd: list[str],
    *,
    timeout: int,
    stdin: str | None = None,
    check: bool = True,
) -> str:
    """Run a fixed ``docker <cmd…>`` argv and return stdout.

    ``stdin`` is streamed to the process when provided. Raises
    :class:`BadGatewayException` when the Docker CLI is missing, the command
    times out, or it reports a non-zero exit status.

    ``check=False`` suits commands that report state through their exit code
    (``supervisorctl status`` exits 3 when a service is down) yet still print
    their answer. A failure that printed *nothing* — an unreachable container,
    say — is still raised, so a silent empty result cannot pass for data.
    """
    try:
        result = subprocess.run(  # noqa: S603 - fixed argv, no shell, validated input
            cmd,
            input=stdin,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
    except FileNotFoundError as exc:
        raise BadGatewayException(
            "Docker CLI not found in this container. Managing the mailserver "
            "container requires the docker binary and a mounted Docker socket."
        ) from exc
    except subprocess.TimeoutExpired as exc:
        raise BadGatewayException("The mailserver command timed out.") from exc

    if result.returncode != 0 and (check or not result.stdout.strip()):
        detail = (result.stderr or result.stdout or "").strip() or "unknown error"
        logger.warning("docker command %s failed (%s): %s", cmd, result.returncode, detail)
        raise BadGatewayException(f"Mailserver command failed: {detail[:300]}")
    return result.stdout


def _docker_exec(
    args: list[str],
    *,
    timeout: int,
    stdin: str | None = None,
    check: bool = True,
) -> str:
    """Run ``docker exec [-i] <container> <args…>`` and return stdout."""
    cmd = [DOCKER_BINARY, "exec"]
    if stdin is not None:
        cmd.append("-i")
    cmd += [get_settings().mailserver_container, *args]
    return _run_docker(cmd, timeout=timeout, stdin=stdin, check=check)


def run_in_container(args: list[str], *, timeout: int, check: bool = True) -> str:
    """Run ``docker exec <container> <args…>`` and return stdout (see module docs).

    Validating any user-provided token before it reaches this function is the
    caller's responsibility. Pass ``check=False`` to accept a non-zero exit
    status *that produced output*.
    """
    return _docker_exec(args, timeout=timeout, check=check)


def read_command_output(args: list[str], *, timeout: int, max_bytes: int) -> bytes:
    """Run a command in the container and return at most ``max_bytes`` of its raw output.

    For output that may be large or in any encoding, such as mail: it is cut
    inside the container and carried in Base64. The exit status of the command
    is lost in the pipe, so the caller must check what it gets.
    """
    script = 'max=$1; shift; "$@" | head -c "$max" | base64 -w0'
    return base64.b64decode(
        _docker_exec(["sh", "-c", script, "sh", str(max_bytes), *args], timeout=timeout)
    )


def restart_container(*, timeout: int) -> None:
    """Restart the mailserver container and block until it is running again.

    ``docker restart`` stops the container (SIGTERM, then SIGKILL after its
    stop-timeout) and starts it again before returning, so a successful call
    already means the container is back up — not that every service inside it
    has finished initialising.
    """
    _run_docker([DOCKER_BINARY, "restart", get_settings().mailserver_container], timeout=timeout)


def started_at(*, timeout: int) -> datetime:
    """Return when the mailserver container last started, whoever started it."""
    out = _run_docker(
        [
            DOCKER_BINARY,
            "container",
            "inspect",
            "--format",
            "{{.State.StartedAt}}",
            get_settings().mailserver_container,
        ],
        timeout=timeout,
    ).strip()
    try:
        return datetime.fromisoformat(out)
    except ValueError as exc:
        raise BadGatewayException("Docker returned an invalid container start time.") from exc


# ── Config files inside the container ─────────────────────────────────────────

# The config directory path inside the container, without its trailing slash.
_CONFIG_DIR = MAILSERVER_CONFIG_DIR.rstrip("/")


def config_path(rel_path: str) -> str:
    """Return the absolute in-container path for ``<config_dir>/<rel_path>``.

    Only needed when a path must be embedded as text inside another config
    file (e.g. Rspamd's ``dkim_signing.conf`` refers to a key file by its
    absolute path) rather than read or written directly through this module.
    """
    return f"{_CONFIG_DIR}/{rel_path}"


def read_file(path: str) -> str:
    """Return the contents of ``path`` inside the container (``""`` when absent).

    ``path`` is absolute and container-side; a missing file reads as an empty
    string rather than an error.
    """
    # ``cat`` on a missing file exits non-zero; swallow it so absent == empty.
    return _docker_exec(
        ["sh", "-c", 'cat -- "$1" 2>/dev/null || true', "sh", path],
        timeout=get_settings().mailserver_command_timeout,
    )


def read_config(rel_path: str) -> str:
    """Return the contents of ``<config_dir>/<rel_path>`` (``""`` when absent).

    A missing file reads as an empty string rather than an error, mirroring the
    "no file yet" case of the previous filesystem-backed implementation.
    """
    return read_file(f"{_CONFIG_DIR}/{rel_path}")


def write_config(rel_path: str, content: str) -> None:
    """Atomically (over)write ``<config_dir>/<rel_path>`` inside the container.

    ``content`` is streamed on stdin to a temp file that is ``mv``-ed into place,
    so docker-mailserver's file watcher never observes a half-written file.
    """
    path = f"{_CONFIG_DIR}/{rel_path}"
    script = (
        'dir=$(dirname -- "$1"); mkdir -p -- "$dir"; '
        'tmp="$1.tmp"; cat > "$tmp" && mv -- "$tmp" "$1"'
    )
    _docker_exec(
        ["sh", "-c", script, "sh", path],
        timeout=get_settings().mailserver_command_timeout,
        stdin=content,
    )


def delete_config(rel_path: str) -> None:
    """Delete ``<config_dir>/<rel_path>`` inside the container; absent is not an error."""
    _docker_exec(
        ["sh", "-c", 'rm -f -- "$1"', "sh", f"{_CONFIG_DIR}/{rel_path}"],
        timeout=get_settings().mailserver_command_timeout,
    )


def list_config_files(rel_dir: str, suffix: str) -> list[str]:
    """Return the ``suffix`` files under ``<config_dir>/<rel_dir>``.

    Paths are returned relative to ``rel_dir`` and sorted; an empty list is
    returned when the directory does not exist.
    """
    base = f"{_CONFIG_DIR}/{rel_dir}"
    out = _docker_exec(
        [
            "sh",
            "-c",
            'test -d "$1" && find "$1" -type f -name "$2" 2>/dev/null || true',
            "sh",
            base,
            f"*{suffix}",
        ],
        timeout=get_settings().mailserver_command_timeout,
    )
    prefix = f"{base}/"
    return sorted(line[len(prefix) :] for line in out.splitlines() if line.startswith(prefix))
