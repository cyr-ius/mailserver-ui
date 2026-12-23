"""Access control enforced by the dependencies of ``app.depends``.

These tests walk every API route of the application, so a new route that forgets
its guard fails here without a test of its own.
"""

import re
from collections.abc import Callable, Iterator
from typing import Any

import httpx
import pytest
from fastapi.dependencies.models import Dependant
from fastapi.routing import APIRoute
from sqlmodel.ext.asyncio.session import AsyncSession

from app import depends
from app.main import app
from app.services import pat_service

from .conftest import TEST_PASSWORD, MakeUser, anonymous_client, login_as

pytestmark = pytest.mark.anyio

#: Routes reachable without credentials, on purpose.
PUBLIC_ROUTES = {
    ("GET", "/api/health"),
    ("GET", "/api/docs"),
    ("GET", "/api/auth/config"),
    ("POST", "/api/auth/login"),
    ("GET", "/api/auth/oidc/login"),
    ("GET", "/api/auth/oidc/callback"),
    ("GET", "/{full_path:path}"),
}


def _calls(dependant: Dependant) -> Iterator[Callable[..., Any]]:
    """Yield every dependency callable of ``dependant``, recursively."""
    for sub in dependant.dependencies:
        if sub.call is not None:
            yield sub.call
        yield from _calls(sub)


def _flatten(routes: list[Any]) -> Iterator[APIRoute]:
    """Yield the API routes of ``routes``, including those of included routers.

    FastAPI wraps an included router in an object exposing ``original_router``
    instead of copying its routes into ``app.routes``.
    """
    for route in routes:
        if isinstance(route, APIRoute):
            yield route
        elif (included := getattr(route, "original_router", None)) is not None:
            yield from _flatten(included.routes)


def _api_routes() -> list[tuple[str, str, APIRoute]]:
    return [
        (method, route.path, route)
        for route in _flatten(app.routes)
        for method in sorted(route.methods)
    ]


def _concrete(path: str) -> str:
    """Replace every path parameter with a harmless placeholder value."""
    return re.sub(r"\{[^}]+\}", "1", path)


def _guarded_by(guard: Callable[..., Any]) -> list[tuple[str, str]]:
    return [(m, p) for m, p, r in _api_routes() if guard in set(_calls(r.dependant))]


PROTECTED = [(m, p) for m, p, _ in _api_routes() if (m, p) not in PUBLIC_ROUTES]
ADMIN_ONLY = _guarded_by(depends.require_admin)
MANAGER_ONLY = _guarded_by(depends.require_mailbox_manager)
SESSION_ONLY = _guarded_by(depends.require_session_login)


def test_every_protected_route_requires_a_guard() -> None:
    """A route outside PUBLIC_ROUTES must depend on require_user (directly or not)."""
    unguarded = [
        (m, p)
        for m, p, r in _api_routes()
        if (m, p) not in PUBLIC_ROUTES and depends.require_user not in set(_calls(r.dependant))
    ]
    assert unguarded == []


@pytest.mark.parametrize(("method", "path"), PROTECTED)
async def test_protected_route_rejects_anonymous_caller(
    client: httpx.AsyncClient, method: str, path: str
) -> None:
    response = await client.request(method, _concrete(path))
    assert response.status_code == 401


@pytest.mark.parametrize(("method", "path"), [*ADMIN_ONLY, *MANAGER_ONLY])
async def test_privileged_route_rejects_guest(
    client: httpx.AsyncClient, make_user: MakeUser, method: str, path: str
) -> None:
    login_as(client, await make_user("guest-user", "guest"))
    response = await client.request(method, _concrete(path))
    assert response.status_code == 403


@pytest.mark.parametrize(("method", "path"), ADMIN_ONLY)
async def test_admin_route_rejects_mailbox_manager(
    client: httpx.AsyncClient, make_user: MakeUser, method: str, path: str
) -> None:
    login_as(client, await make_user("manager", "mailbox_manager"))
    response = await client.request(method, _concrete(path))
    assert response.status_code == 403


@pytest.mark.parametrize(("method", "path"), SESSION_ONLY)
async def test_token_management_rejects_personal_access_token(
    client: httpx.AsyncClient,
    session: AsyncSession,
    make_user: MakeUser,
    method: str,
    path: str,
) -> None:
    """A stolen PAT must not be enough to mint or revoke tokens."""
    _, raw = await pat_service.create(session, await make_user("pat-owner", "admin"), "ci")
    response = await client.request(
        method, _concrete(path), headers={"Authorization": f"Bearer {raw}"}
    )
    assert response.status_code == 403


async def test_deactivated_account_session_is_rejected(
    client: httpx.AsyncClient, make_user: MakeUser, caplog: pytest.LogCaptureFixture
) -> None:
    # A line break in the username must not forge a log entry.
    login_as(client, await make_user("gone\nforged", "admin", is_active=False))
    with caplog.at_level("INFO", logger="app.depends"):
        assert (await client.get("/api/auth/me")).status_code == 401
    assert caplog.messages and not any("\n" in message for message in caplog.messages)


async def test_forced_password_change_blocks_everything_but_the_change(
    client: httpx.AsyncClient, session: AsyncSession, make_user: MakeUser
) -> None:
    user = await make_user("reset-by-admin", "admin")
    user.must_change_password = True
    session.add(user)
    await session.commit()
    login_as(client, user)

    assert (await client.get("/api/users")).status_code == 403
    me = await client.get("/api/auth/me")
    assert me.status_code == 200 and me.json()["must_change_password"] is True
    change = await client.patch(
        "/api/users/me/password",
        json={"current_password": TEST_PASSWORD, "new_password": "Brand-new-Passw0rd!"},
    )
    assert change.status_code == 200
    assert (await client.get("/api/users")).status_code == 200


@pytest.mark.parametrize("by_admin", [False, True])
async def test_password_change_ends_the_other_sessions(
    client: httpx.AsyncClient, make_user: MakeUser, by_admin: bool
) -> None:
    """A stolen cookie dies with the password; only the session that changed it goes on."""
    user = await make_user("alice", "admin")
    login_as(client, user)
    async with anonymous_client() as other:
        login_as(other, user)
        assert (await other.get("/api/auth/me")).status_code == 200
        new = {"new_password": "Brand-new-Passw0rd!"}
        change = await client.patch(
            f"/api/users/{user.id}/password" if by_admin else "/api/users/me/password",
            json=new if by_admin else {"current_password": TEST_PASSWORD, **new},
        )
        assert change.status_code == 200
        assert (await other.get("/api/auth/me")).status_code == 401
    assert (await client.get("/api/auth/me")).status_code == 200


async def test_list_route_paginates_only_when_asked(
    client: httpx.AsyncClient, make_user: MakeUser
) -> None:
    login_as(client, await make_user("admin", "admin"))
    for name in ("bob", "carol", "dave"):
        await make_user(name)

    everything = await client.get("/api/users")
    assert len(everything.json()) == 4 and everything.headers["x-total-count"] == "4"
    page = await client.get("/api/users", params={"limit": 2, "offset": 1})
    assert [u["username"] for u in page.json()] == ["bob", "carol"]
    assert page.headers["x-total-count"] == "4"


def test_route_inventory_is_not_empty() -> None:
    """Guards the parametrised tests above against silently testing nothing."""
    assert PROTECTED and ADMIN_ONLY and MANAGER_ONLY and SESSION_ONLY
