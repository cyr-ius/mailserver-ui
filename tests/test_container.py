"""Commands sent to the mailserver container (``app.services.container``).

User data never becomes part of a shell script: it travels as a positional
argument or on stdin.
"""

import subprocess
from datetime import UTC, datetime
from typing import Any

import pytest

from app.exceptions import BadGatewayException
from app.services import container

HOSTILE = "evil$(touch /tmp/pwned)`id`;.cf"


class _Recorder:
    """Stand-in for :func:`subprocess.run` that records each call."""

    def __init__(self, returncode: int = 0, stdout: str = "", stderr: str = "") -> None:
        self.calls: list[dict[str, Any]] = []
        self._result = subprocess.CompletedProcess([], returncode, stdout, stderr)

    def __call__(self, cmd: list[str], **kwargs: Any) -> subprocess.CompletedProcess[str]:
        self.calls.append({"cmd": cmd, **kwargs})
        return self._result


def test_user_data_never_reaches_the_shell_script(monkeypatch: pytest.MonkeyPatch) -> None:
    run = _Recorder()
    monkeypatch.setattr(container.subprocess, "run", run)

    container.write_config(HOSTILE, "line $(id)\n")
    container.delete_config(HOSTILE)
    container.read_config(HOSTILE)

    for call in run.calls:
        assert call.get("shell") is not True
        script = call["cmd"][call["cmd"].index("-c") + 1]
        assert HOSTILE not in script
        assert "$(id)" not in script
        assert call["cmd"][-1].endswith(HOSTILE)
    assert run.calls[0]["input"] == "line $(id)\n"


@pytest.mark.parametrize(
    "failure",
    [
        _Recorder(returncode=1, stderr="Error: No such container: mailserver"),
        FileNotFoundError("docker"),
        subprocess.TimeoutExpired("docker", 5),
    ],
    ids=["command-failed", "docker-missing", "timeout"],
)
def test_a_failed_command_is_a_bad_gateway(
    monkeypatch: pytest.MonkeyPatch, failure: _Recorder | Exception
) -> None:
    def run(cmd: list[str], **kwargs: Any) -> subprocess.CompletedProcess[str]:
        if isinstance(failure, Exception):
            raise failure
        return failure(cmd, **kwargs)

    monkeypatch.setattr(container.subprocess, "run", run)

    with pytest.raises(BadGatewayException):
        container.run_in_container(["supervisorctl", "status"], timeout=5)


def test_the_start_time_reported_by_docker_is_read_as_utc(monkeypatch: pytest.MonkeyPatch) -> None:
    """Docker prints nanoseconds, which a ``datetime`` cannot hold."""
    run = _Recorder(stdout="2026-12-28T12:01:44.801205655Z\n")
    monkeypatch.setattr(container.subprocess, "run", run)

    assert container.started_at(timeout=5) == datetime(2026, 12, 28, 12, 1, 44, 801205, tzinfo=UTC)
