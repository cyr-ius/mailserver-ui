"""Fail2ban routes (``app.routers.fail2ban``).

Authentication and role checks are covered in ``tests/test_depends.py``.
"""

import httpx
import pytest

from .conftest import MakeUser, login_as
from .fake_container import install_config_store

pytestmark = pytest.mark.anyio

POLICY = {"bantime": 3600, "findtime": 600, "maxretry": 5}


@pytest.fixture
async def admin(
    client: httpx.AsyncClient, make_user: MakeUser, monkeypatch: pytest.MonkeyPatch
) -> httpx.AsyncClient:
    """The client, signed in as an administrator, on a mailserver with fail2ban on."""
    install_config_store(monkeypatch, dms_settings="ENABLE_FAIL2BAN='1'\n")
    return login_as(client, await make_user("root", "admin"))


async def test_a_policy_change_waits_for_a_restart(admin: httpx.AsyncClient) -> None:
    response = await admin.put("/api/fail2ban/policy", json=POLICY)

    assert response.status_code == 200
    stored = (await admin.get("/api/fail2ban/policy")).json()
    assert {key: stored[key] for key in POLICY} == POLICY
    pending = (await admin.get("/api/pending-actions")).json()
    assert pending["count"] == 1


async def test_an_invalid_address_is_a_bad_request(admin: httpx.AsyncClient) -> None:
    response = await admin.post("/api/fail2ban/ban", json={"ip": "not-an-ip"})

    assert response.status_code == 400
