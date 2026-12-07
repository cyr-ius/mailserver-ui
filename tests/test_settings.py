"""Settings routes (``app.routers.settings``): nominal cases and business errors.

Authentication and role checks are covered in ``tests/test_depends.py``; the
precedence of the environment in ``tests/test_settings_service.py``.
"""

import httpx
import pytest

from .conftest import MakeUser, login_as

pytestmark = pytest.mark.anyio

OIDC = {
    "enabled": True,
    "issuer": "https://idp.example",
    "client_id": "ui",
    "client_secret": "s3cret-value",
}
MAIL = {
    "enabled": True,
    "host": "smtp.example",
    "port": 587,
    "from_address": "ui@example.com",
    "password": "smtp-pass-value",
}


@pytest.fixture
async def admin(client: httpx.AsyncClient, make_user: MakeUser) -> httpx.AsyncClient:
    """The client, signed in as the administrator ``root``."""
    return login_as(client, await make_user("root", "admin"))


async def test_a_secret_is_stored_never_returned_and_kept_when_left_empty(
    admin: httpx.AsyncClient,
) -> None:
    saved = await admin.put("/api/settings/oidc", json=OIDC)
    assert saved.status_code == 200
    assert saved.json()["client_secret_set"] is True
    assert "s3cret-value" not in saved.text

    kept = await admin.put("/api/settings/oidc", json={**OIDC, "client_secret": None})
    assert kept.json()["client_secret_set"] is True

    mail = await admin.put("/api/settings/mail", json=MAIL)
    assert mail.status_code == 200
    assert mail.json()["password_set"] is True
    assert "smtp-pass-value" not in (await admin.get("/api/settings/mail")).text


@pytest.mark.parametrize(
    ("path", "body"),
    [
        ("/api/settings/oidc", {**OIDC, "issuer": ""}),
        ("/api/settings/mail", {**MAIL, "host": ""}),
        ("/api/settings/mail", {**MAIL, "from_address": ""}),
        ("/api/settings/mail", {**MAIL, "use_tls": True, "use_ssl": True}),
        ("/api/settings/mail", {**MAIL, "port": 70000}),
    ],
)
async def test_an_enabled_configuration_that_cannot_work_is_refused(
    admin: httpx.AsyncClient, path: str, body: dict[str, object]
) -> None:
    assert (await admin.put(path, json=body)).status_code == 400


async def test_a_disabled_connector_reports_the_failed_test_without_raising(
    admin: httpx.AsyncClient,
) -> None:
    result = await admin.post("/api/settings/mail/test", json={"recipient": "me@example.com"})

    assert result.status_code == 200
    assert result.json()["sent"] is False
    assert result.json()["detail"]
