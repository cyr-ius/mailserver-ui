"""Settings service (``app.services.settings_service``): the environment wins."""

import httpx
import pytest
from sqlmodel.ext.asyncio.session import AsyncSession

from app.config import Settings
from app.exceptions import BadRequestException
from app.models.mail_models import MailSettingsUpdate
from app.models.settings_models import OidcSettingsUpdate
from app.services import settings_service

from .conftest import MakeUser, login_as

pytestmark = pytest.mark.anyio


@pytest.fixture
def env(monkeypatch: pytest.MonkeyPatch) -> Settings:
    """Settings where OIDC_ISSUER, OIDC_CLIENT_SECRET and SMTP_SECURITY are defined."""
    defined = Settings(
        oidc_issuer="https://idp.example",
        oidc_client_secret="from-env",
        smtp_security="tls",
    )
    monkeypatch.setattr(settings_service, "get_settings", lambda: defined)
    return defined


async def test_a_defined_variable_wins_over_the_stored_value(
    session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Stored first, with no variable defined.
    await settings_service.update_oidc_settings(
        session, OidcSettingsUpdate(issuer="https://stored.example", client_id="ui")
    )
    defined = Settings(oidc_issuer="https://idp.example")
    monkeypatch.setattr(settings_service, "get_settings", lambda: defined)

    config = await settings_service.get_oidc_settings(session)

    assert config.issuer == "https://idp.example"
    assert config.client_id == "ui"
    assert settings_service.oidc_env_values() == {"issuer": "https://idp.example"}


async def test_an_update_cannot_change_a_locked_field(session: AsyncSession, env: Settings) -> None:
    with pytest.raises(BadRequestException, match="issuer"):
        await settings_service.update_oidc_settings(
            session, OidcSettingsUpdate(issuer="https://other.example")
        )
    with pytest.raises(BadRequestException, match="client_secret"):
        await settings_service.update_oidc_settings(
            session,
            OidcSettingsUpdate(issuer="https://idp.example", client_secret="typed"),
        )

    # The locked value sent back as is: the other fields change.
    config = await settings_service.update_oidc_settings(
        session, OidcSettingsUpdate(issuer="https://idp.example", client_id="ui")
    )
    assert (config.issuer, config.client_id, config.client_secret) == (
        "https://idp.example",
        "ui",
        "from-env",
    )


async def test_smtp_security_locks_both_tls_switches(session: AsyncSession, env: Settings) -> None:
    config = await settings_service.get_mail_settings(session)
    assert (config.use_ssl, config.use_tls) == (True, False)
    assert sorted(settings_service.mail_env_values()) == ["use_ssl", "use_tls"]

    with pytest.raises(BadRequestException, match="use_"):
        await settings_service.update_mail_settings(
            session, MailSettingsUpdate(use_tls=True, use_ssl=False)
        )


async def test_the_api_lists_the_locked_fields(
    client: httpx.AsyncClient, make_user: MakeUser, env: Settings
) -> None:
    login_as(client, await make_user("root", "admin"))

    oidc = (await client.get("/api/settings/oidc")).json()
    mail = (await client.get("/api/settings/mail")).json()

    assert oidc["locked_fields"] == {
        "client_secret": "OIDC_CLIENT_SECRET",
        "issuer": "OIDC_ISSUER",
    }
    assert oidc["client_secret_set"] is True
    assert "from-env" not in str(oidc)
    assert mail["locked_fields"] == {"use_ssl": "SMTP_SECURITY", "use_tls": "SMTP_SECURITY"}

    refused = await client.put("/api/settings/oidc", json={**oidc, "issuer": "https://x"})
    assert refused.status_code == 400
