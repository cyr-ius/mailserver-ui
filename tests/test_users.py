"""User routes (``app.routers.users``): nominal cases and business errors.

Authentication and role checks are covered once for every route in
``tests/test_depends.py``; this module covers what the routes decide.
"""

import httpx
import pytest
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.models.audit_models import AuditLog
from app.services import user_service

from .conftest import TEST_PASSWORD, MakeUser, login_as

pytestmark = pytest.mark.anyio

NEW_PASSWORD = "Another-Strong-7-Pass"


@pytest.fixture
async def admin(client: httpx.AsyncClient, make_user: MakeUser) -> httpx.AsyncClient:
    """The client, signed in as the administrator ``root``."""
    return login_as(client, await make_user("root", "admin"))


async def test_an_admin_creates_a_guest_account_and_the_audit_records_it(
    admin: httpx.AsyncClient, session: AsyncSession
) -> None:
    created = await admin.post(
        "/api/users", json={"username": "carol", "display_name": "Carol", "password": NEW_PASSWORD}
    )

    assert created.status_code == 201
    body = created.json()
    assert (body["username"], body["role"], body["effective_role"]) == ("carol", "guest", "guest")
    assert "password_hash" not in body
    events = (await session.exec(select(AuditLog).where(AuditLog.action == "user.create"))).all()
    assert [event.target for event in events] == ["carol"]


@pytest.mark.parametrize(
    ("payload", "status"),
    [
        ({"username": "root", "password": NEW_PASSWORD}, 409),
        ({"username": "dave", "password": "short"}, 422),
        ({"username": "", "password": NEW_PASSWORD}, 422),
    ],
)
async def test_account_creation_refuses_a_taken_name_or_a_weak_password(
    admin: httpx.AsyncClient, payload: dict[str, str], status: int
) -> None:
    assert (await admin.post("/api/users", json=payload)).status_code == status


async def test_an_admin_cannot_delete_nor_deactivate_their_own_account(
    admin: httpx.AsyncClient, session: AsyncSession
) -> None:
    root = await user_service.get_by_username(session, "root")
    assert root is not None

    assert (await admin.delete(f"/api/users/{root.id}")).status_code == 409
    deactivated = await admin.patch(f"/api/users/{root.id}/status", json={"is_active": False})
    assert deactivated.status_code == 409
    assert (await admin.delete("/api/users/9999")).status_code == 404


async def test_an_admin_deactivates_then_deletes_another_account(
    admin: httpx.AsyncClient, make_user: MakeUser
) -> None:
    bob = await make_user("bob", "guest")

    deactivated = await admin.patch(f"/api/users/{bob.id}/status", json={"is_active": False})
    assert deactivated.status_code == 200
    assert deactivated.json()["is_active"] is False

    assert (await admin.delete(f"/api/users/{bob.id}")).status_code == 204
    listed = (await admin.get("/api/users")).json()
    assert [user["username"] for user in listed] == ["root"]


async def test_an_admin_reset_forces_a_change_and_skips_oidc_accounts(
    admin: httpx.AsyncClient, make_user: MakeUser, session: AsyncSession
) -> None:
    bob = await make_user("bob", "guest")

    reset = await admin.patch(f"/api/users/{bob.id}/password", json={"new_password": NEW_PASSWORD})
    assert reset.status_code == 200
    await session.refresh(bob)
    assert bob.must_change_password is True

    bob.provider = "oidc"
    session.add(bob)
    await session.commit()
    refused = await admin.patch(
        f"/api/users/{bob.id}/password", json={"new_password": NEW_PASSWORD}
    )
    assert refused.status_code == 409


@pytest.mark.parametrize(
    ("current", "new", "status"),
    [
        (TEST_PASSWORD, NEW_PASSWORD, 200),
        ("wrong-password", NEW_PASSWORD, 400),
        (TEST_PASSWORD, TEST_PASSWORD, 400),
    ],
)
async def test_a_user_changes_their_password_only_with_the_current_one(
    client: httpx.AsyncClient, make_user: MakeUser, current: str, new: str, status: int
) -> None:
    login_as(client, await make_user("alice", "guest"))
    changed = await client.patch(
        "/api/users/me/password", json={"current_password": current, "new_password": new}
    )
    assert changed.status_code == status


async def test_a_user_stores_their_theme(client: httpx.AsyncClient, make_user: MakeUser) -> None:
    login_as(client, await make_user("alice", "guest"))

    assert (await client.patch("/api/users/me/theme", json={"theme": "dark"})).status_code == 200
    assert (await client.get("/api/auth/me")).json()["theme"] == "dark"
    assert (await client.patch("/api/users/me/theme", json={"theme": "pink"})).status_code == 422


async def test_personal_access_tokens_are_shown_once_and_revoked_by_their_owner(
    client: httpx.AsyncClient, make_user: MakeUser
) -> None:
    bob = await make_user("bob", "guest")
    alice = await make_user("alice", "guest")
    login_as(client, alice)

    created = await client.post("/api/users/me/pats", json={"name": "ci", "expires_in_days": 30})
    assert created.status_code == 201
    token = created.json()
    assert token["token"]
    listed = (await client.get("/api/users/me/pats")).json()
    assert [pat["name"] for pat in listed] == ["ci"]
    assert "token" not in listed[0]
    assert "token_hash" not in listed[0]

    # Another account does not see nor revoke it.
    login_as(client, bob)
    assert (await client.get("/api/users/me/pats")).json() == []
    assert (await client.delete(f"/api/users/me/pats/{token['id']}")).status_code == 404

    login_as(client, alice)
    assert (await client.delete(f"/api/users/me/pats/{token['id']}")).status_code == 204
