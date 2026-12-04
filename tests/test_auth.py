"""Local login and logout (``app.routers.auth``)."""

import httpx
import pytest

from app.config import settings

from .conftest import TEST_PASSWORD, MakeUser

pytestmark = pytest.mark.anyio


async def test_login_sets_an_httponly_session_cookie(
    client: httpx.AsyncClient, make_user: MakeUser
) -> None:
    await make_user("alice")
    response = await client.post(
        "/api/auth/login", json={"username": "alice", "password": TEST_PASSWORD}
    )
    assert response.status_code == 200
    cookie = response.headers["set-cookie"]
    assert cookie.startswith(f"{settings.auth_cookie_name}=")
    assert "HttpOnly" in cookie
    assert (await client.get("/api/auth/me")).json()["username"] == "alice"


@pytest.mark.parametrize(
    ("username", "password", "active"),
    [
        ("alice", "Wrong-password-1", True),  # wrong password
        ("nobody", TEST_PASSWORD, True),  # unknown account
        ("alice", TEST_PASSWORD, False),  # deactivated account
    ],
)
async def test_login_failure_does_not_reveal_the_reason(
    client: httpx.AsyncClient, make_user: MakeUser, username: str, password: str, active: bool
) -> None:
    await make_user("alice", is_active=active)
    response = await client.post(
        "/api/auth/login", json={"username": username, "password": password}
    )
    assert response.status_code == 401
    assert response.json() == {"detail": "Invalid username or password"}
    assert settings.auth_cookie_name not in response.cookies
