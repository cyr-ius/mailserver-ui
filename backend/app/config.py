"""Application configuration.

Every setting is read from the environment (or the ``.env`` file) through
:class:`Settings`; nothing else in the code reads ``os.environ``.
"""

import logging
import os
import secrets
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger(__name__)

# ── Constants ─────────────────────────────────────────────────────────────────

DEFAULT_DATA_DIR = Path("/var/lib/mailserver-ui")
DATABASE_FILENAME = "mailserver-ui.db"
FRONTEND_DIR = Path("/app/ui").resolve()
INDEX_HTML = FRONTEND_DIR / "index.html"
DEFAULT_TIMEOUT: float = 10.0
MAILSERVER_CONFIG_DIR = "/tmp/docker-mailserver"
DOCKER_BINARY = "docker"
SECRET_KEY_FILENAME = "secret_key"


def _open_0600(path: str, flags: int) -> int:
    """``open`` opener that creates files with 0600 permissions (owner-only)."""
    return os.open(path, flags, 0o600)


# ── Settings ─────────────────────────────────────────────────────────────────


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    # ``extra="ignore"``: the .env file is shared with docker compose, which
    # reads variables of its own (DOCKER_GID…).
    model_config = SettingsConfigDict(env_file=".env", case_sensitive=False, extra="ignore")

    admin_username: str = "admin"
    app_version: str = "Development"
    audit_retention_days: int = 0
    auth_cookie_name: str = "pc_token"
    database_echo: bool = False
    # Persistent data (SQLite database, generated secret key).
    data_dir: Path = DEFAULT_DATA_DIR
    # Empty: a SQLite file under ``data_dir``.
    database_url: str = ""
    log_level: str = "INFO"
    # Empty: generated on first startup and kept in ``secret_key_file``.
    secret_key: SecretStr | None = None
    # Unset: ``data_dir/secret_key``.
    secret_key_file: Path | None = None
    swagger_enabled: bool = False
    # Session lifetime in minutes.
    token_expire_minutes: int = 8 * 60
    # Let the About page look up the latest release on GitHub.
    update_check_enabled: bool = True

    # ── Mailserver docker exec (docker-mailserver) ────────────────────────────
    # All mailserver management (mailboxes, aliases, relays, DKIM, mail log, …)
    # runs inside the mailserver container via ``docker exec`` — reading and
    # writing its config files as well as runtime-only actions. This requires the
    # Docker socket to be mounted into this container.
    #
    # Name (or ID) of the docker-mailserver container to exec into.
    mailserver_container: str = "mailserver"
    # Timeout (seconds) for a single mailserver ``docker exec`` command.
    mailserver_command_timeout: int = 30
    # Timeout (seconds) for ``docker restart``: it blocks until the container has
    # stopped and started again, which takes longer than a single ``exec``.
    mailserver_restart_timeout: int = 120
    # Number of trailing mail log lines returned by the mail log endpoint.
    mailserver_log_lines: int = 200
    # Trailing time window the mail statistics endpoint reports on.
    mailserver_stats_hours: int = 24
    # Trailing mail log lines scanned to build those statistics. A busy server
    # can overflow this window; the endpoint reports how many lines it read.
    mailserver_stats_log_lines: int = 20000

    # ── Fail2ban (docker-mailserver) ──────────────────────────────────────────
    # Fail2ban lives inside the mailserver container and cannot be driven through
    # the shared config files, so it is managed with ``docker exec`` too. Whether
    # the views are usable is decided by the container's own ``ENABLE_FAIL2BAN``
    # toggle, not by a setting of ours.
    #
    # Timeout (seconds) for a single fail2ban command.
    fail2ban_command_timeout: int = 15
    # Number of trailing fail2ban log lines returned by the log endpoint.
    fail2ban_log_lines: int = 200

    # ── Personal access tokens (PAT) ──────────────────────────────────────────
    # Users issue tokens from their profile to call the REST API without a
    # browser session. A token carries the effective role of the account that
    # owns it, and is presented as ``Authorization: Bearer <token>``.
    api_keys_enabled: bool = True
    # Upper bound on the number of live tokens a single account may own.
    pat_max_per_user: int = 10
    # The auth cookie ``Secure`` flag is detected per request from the scheme
    # (honouring ``X-Forwarded-Proto`` behind trusted proxies), not configured.

    # OIDC configuration
    oidc_enabled: bool = False
    oidc_issuer: str = ""
    oidc_client_id: str = ""
    oidc_client_secret: SecretStr = SecretStr("")
    oidc_redirect_uri: str = ""
    oidc_post_logout_redirect_uri: str = ""
    oidc_response_type: str = "code"
    oidc_scope: str = "openid profile email groups"
    oidc_only: bool = False
    oidc_admin_group_claim: str = ""
    oidc_admin_group: str = ""
    oidc_manager_group_claim: str = ""
    oidc_manager_group: str = ""
    oidc_restrict_to_groups: bool = False

    # ── Mail connector (first-boot seed only) ─────────────────────────────────
    # Like OIDC, the connector is configured from the UI and stored in the
    # database; these variables seed the row the first time it is read.
    smtp_enabled: bool = False
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: SecretStr = SecretStr("")
    # ``none``, ``starttls`` (STARTTLS, usually port 587) or ``tls`` (implicit
    # TLS, usually port 465).
    smtp_security: Literal["none", "starttls", "tls"] = "starttls"
    smtp_from: str = ""
    smtp_recipients: str = ""  # Comma-separated list of notification recipients.
    smtp_notify_auth_events: bool = False
    smtp_notify_audit_events: bool = False

    # Reverse proxy: comma-separated trusted proxy IPs/CIDRs (e.g.
    # "10.0.0.0/8,172.16.0.0/12"). X-Forwarded-For is honoured only when the
    # direct peer matches one of these; otherwise it is ignored to prevent
    # client IP spoofing. Leave empty when not behind a proxy.
    trusted_proxies: str = ""
    rate_limit_enabled: bool = True
    rate_limit_max_requests: int = 100  # per IP per window, all /api/* routes
    rate_limit_window_seconds: int = 60
    rate_limit_auth_max_requests: int = 5  # login attempts per IP per auth window
    rate_limit_auth_window_seconds: int = 300
    rate_limit_auth_path: str = "/api/auth/login"

    # ── Deprecated names ──────────────────────────────────────────────────────
    # Still read so that existing deployments keep working; the standard name
    # wins when both are set. See ``_apply_deprecated_names``.
    access_token_expire_minutes: int | None = Field(default=None, exclude=True, repr=False)
    pats_enabled: bool | None = Field(default=None, exclude=True, repr=False)
    smtp_use_tls: bool | None = Field(default=None, exclude=True, repr=False)
    smtp_use_ssl: bool | None = Field(default=None, exclude=True, repr=False)
    rate_limit_login_max_attempts: int | None = Field(default=None, exclude=True, repr=False)
    rate_limit_login_window_seconds: int | None = Field(default=None, exclude=True, repr=False)
    rate_limit_login_path: str | None = Field(default=None, exclude=True, repr=False)

    # ── Internal helpers ─────────────────────────────────────────────────────────

    @model_validator(mode="after")
    def _apply_deprecated_names(self) -> Settings:
        """Carry a deprecated variable over to its standard name, with a warning.

        The standard name wins when both are set.
        """
        renames = {
            "access_token_expire_minutes": "token_expire_minutes",
            "pats_enabled": "api_keys_enabled",
            "rate_limit_login_max_attempts": "rate_limit_auth_max_requests",
            "rate_limit_login_window_seconds": "rate_limit_auth_window_seconds",
            "rate_limit_login_path": "rate_limit_auth_path",
        }
        for old, new in renames.items():
            value = getattr(self, old)
            if value is None:
                continue
            logger.warning("%s is deprecated; use %s instead.", old.upper(), new.upper())
            if new not in self.model_fields_set:
                setattr(self, new, value)

        if self.smtp_use_tls is not None or self.smtp_use_ssl is not None:
            logger.warning(
                "SMTP_USE_TLS and SMTP_USE_SSL are deprecated; use SMTP_SECURITY instead."
            )
            if "smtp_security" not in self.model_fields_set:
                if self.smtp_use_ssl:
                    self.smtp_security = "tls"
                elif self.smtp_use_tls is False:
                    self.smtp_security = "none"
                else:
                    self.smtp_security = "starttls"
        return self

    @model_validator(mode="after")
    def _derive_paths(self) -> Settings:
        """Derive the database URL and the secret key file from ``data_dir``."""
        if not self.database_url:
            self.database_url = f"sqlite+aiosqlite:///{self.data_dir / DATABASE_FILENAME}"
        if self.secret_key_file is None:
            self.secret_key_file = self.data_dir / SECRET_KEY_FILENAME
        return self

    @model_validator(mode="after")
    def _ensure_secret_key(self) -> Settings:
        """Generate and persist a random ``secret_key`` when none is provided.

        When ``SECRET_KEY`` is not set in the environment, a random key is read
        from (or written to) ``secret_key_file`` so it stays stable across
        restarts. This lets the app boot securely out of the box without a
        hard-coded default, while keeping issued cookies/JWTs valid.
        """
        if self.secret_key is not None and self.secret_key.get_secret_value():
            return self

        key_file = self.secret_key_file or self.data_dir / SECRET_KEY_FILENAME
        try:
            existing = key_file.read_text(encoding="utf-8").strip()
        except OSError:
            existing = ""

        if existing:
            self.secret_key = SecretStr(existing)
            return self

        key = secrets.token_hex(32)
        try:
            key_file.parent.mkdir(parents=True, exist_ok=True)
            # Create exclusively so concurrent workers don't clobber each other's
            # key on first boot: whoever loses the race reads the winner's key.
            with open(key_file, "x", encoding="utf-8", opener=_open_0600) as fh:
                fh.write(key)
            logger.warning(
                "SECRET_KEY not set; generated a random one and persisted it to %s. "
                "Set SECRET_KEY explicitly to control it.",
                key_file,
            )
        except FileExistsError:
            key = key_file.read_text(encoding="utf-8").strip()
        except OSError:
            # Read-only data dir: fall back to an ephemeral key so the app still
            # boots. Sessions will not survive a restart until SECRET_KEY is set.
            logger.warning(
                "SECRET_KEY not set and %s is not writable; using an ephemeral "
                "key. Sessions will be invalidated on restart — set SECRET_KEY.",
                key_file,
            )
        self.secret_key = SecretStr(key)
        return self

    @property
    def signing_key(self) -> str:
        """The plaintext ``secret_key``, for the JWT library only."""
        if self.secret_key is None:  # unreachable: set by _ensure_secret_key
            raise RuntimeError("SECRET_KEY is not initialised")
        return self.secret_key.get_secret_value()


@lru_cache
def get_settings() -> Settings:
    """Get cached application settings."""
    return Settings()


app_settings = get_settings()
# ``settings`` is the canonical name imported across the app.
settings = app_settings
