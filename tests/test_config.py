"""Settings (``app.config``): secrets and paths derived from DATA_DIR."""

import os
import stat
from pathlib import Path

import pytest

from app.config import Settings


def test_secrets_are_masked_in_repr(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SECRET_KEY", "plain-secret-key")
    monkeypatch.setenv("OIDC_CLIENT_SECRET", "plain-oidc-secret")
    monkeypatch.setenv("SMTP_PASSWORD", "plain-smtp-password")
    monkeypatch.setenv("DATABASE_URL", "postgresql+asyncpg://app:plain-db-password@db/app")
    config = Settings(_env_file=None)  # type: ignore[call-arg]
    dump = repr(config) + str(config.model_dump())
    for secret in (
        "plain-secret-key",
        "plain-oidc-secret",
        "plain-smtp-password",
        "plain-db-password",
    ):
        assert secret not in dump
    assert config.signing_key == "plain-secret-key"


def test_data_dir_drives_database_and_generated_secret_key(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.delenv("SECRET_KEY", raising=False)
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("DATA_DIR", str(tmp_path))

    first = Settings(_env_file=None)  # type: ignore[call-arg]
    key_file = tmp_path / "secret_key"
    assert (
        first.database_url.get_secret_value()
        == f"sqlite+aiosqlite:///{tmp_path / 'mailserver-ui.db'}"
    )
    assert stat.S_IMODE(key_file.stat().st_mode) == 0o600
    # A second worker reads the key the first one generated.
    assert Settings(_env_file=None).signing_key == first.signing_key  # type: ignore[call-arg]


@pytest.mark.skipif(os.geteuid() == 0, reason="root ignores directory permissions")
def test_secret_key_that_cannot_be_stored_stops_startup(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """A key private to one worker would reject the sessions of the others."""
    monkeypatch.delenv("SECRET_KEY", raising=False)
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    tmp_path.chmod(0o500)
    try:
        with pytest.raises(RuntimeError, match="SECRET_KEY"):
            Settings(_env_file=None)  # type: ignore[call-arg]
    finally:
        tmp_path.chmod(0o700)


@pytest.mark.parametrize(
    ("env", "field", "expected"),
    [
        ({"PATS_ENABLED": "false"}, "api_keys_enabled", False),
        ({"ACCESS_TOKEN_EXPIRE_MINUTES": "30"}, "token_expire_minutes", 30),
        ({"RATE_LIMIT_LOGIN_MAX_ATTEMPTS": "3"}, "rate_limit_auth_max_requests", 3),
        ({"SMTP_USE_SSL": "true"}, "smtp_security", "tls"),
        ({"SMTP_USE_TLS": "false"}, "smtp_security", "none"),
        # The standard name wins over the deprecated one.
        ({"PATS_ENABLED": "false", "API_KEYS_ENABLED": "true"}, "api_keys_enabled", True),
        ({"SMTP_USE_SSL": "true", "SMTP_SECURITY": "none"}, "smtp_security", "none"),
    ],
)
def test_deprecated_variable_names_still_apply(
    monkeypatch: pytest.MonkeyPatch, env: dict[str, str], field: str, expected: object
) -> None:
    for name, value in env.items():
        monkeypatch.setenv(name, value)
    assert getattr(Settings(_env_file=None), field) == expected  # type: ignore[call-arg]
