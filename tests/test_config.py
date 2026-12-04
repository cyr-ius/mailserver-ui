"""Settings (``app.config``): secrets and paths derived from DATA_DIR."""

import stat
from pathlib import Path

import pytest

from app.config import Settings


def test_secrets_are_masked_in_repr(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SECRET_KEY", "plain-secret-key")
    monkeypatch.setenv("OIDC_CLIENT_SECRET", "plain-oidc-secret")
    monkeypatch.setenv("SMTP_PASSWORD", "plain-smtp-password")
    config = Settings(_env_file=None)  # type: ignore[call-arg]
    dump = repr(config) + str(config.model_dump())
    for secret in ("plain-secret-key", "plain-oidc-secret", "plain-smtp-password"):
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
    assert first.database_url == f"sqlite+aiosqlite:///{tmp_path / 'mailserver-ui.db'}"
    assert stat.S_IMODE(key_file.stat().st_mode) == 0o600
    # A second worker reads the key the first one generated.
    assert Settings(_env_file=None).signing_key == first.signing_key  # type: ignore[call-arg]
