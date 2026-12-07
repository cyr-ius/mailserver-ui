"""Audit trail routes (``app.routers.audit``): the trail is read-only.

Authentication and role checks are covered in ``tests/test_depends.py``; search
and sorting in ``tests/test_audit_service.py``.
"""

import httpx
import pytest
from sqlmodel.ext.asyncio.session import AsyncSession

from app.services import audit_service

from .conftest import MakeUser, login_as

pytestmark = pytest.mark.anyio


@pytest.fixture
async def admin(
    client: httpx.AsyncClient, make_user: MakeUser, session: AsyncSession
) -> httpx.AsyncClient:
    """The client, signed in as an administrator, with two audit entries."""
    await audit_service.record(session, category="auth", action="auth.login", actor="alice")
    await audit_service.record(
        session, category="user", action="user.create", actor="root", status="failure"
    )
    return login_as(client, await make_user("root", "admin"))


async def test_entries_are_listed_and_filtered(admin: httpx.AsyncClient) -> None:
    everything = (await admin.get("/api/audit")).json()
    failures = (await admin.get("/api/audit", params={"status": "failure"})).json()

    assert everything["total"] == 2
    assert [entry["action"] for entry in failures["items"]] == ["user.create"]


@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH", "DELETE"])
async def test_the_trail_cannot_be_written_through_the_api(
    admin: httpx.AsyncClient, method: str
) -> None:
    response = await admin.request(method, "/api/audit", json={"action": "forged"})

    assert response.status_code == 405
    assert (await admin.get("/api/audit")).json()["total"] == 2
