"""Local login and logout (``app.routers.auth``) and session tokens (``app.auth``)."""

import time
from collections.abc import Callable

import httpx
import jwt
import pytest
from sqlmodel.ext.asyncio.session import AsyncSession

from app.auth import decode_session_token
from app.config import get_settings
from app.models.settings_models import OidcSettingsUpdate
from app.services import settings_service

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
    assert cookie.startswith(f"{get_settings().auth_cookie_name}=")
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
    assert get_settings().auth_cookie_name not in response.cookies


def _token(key: str | None = "", algorithm: str = "HS256", **claims: object) -> str:
    now = int(time.time())
    payload = {"sub": "alice", "role": "admin", "iat": now, "exp": now + 60, **claims}
    signing_key = get_settings().signing_key if key == "" else key
    return jwt.encode(payload, signing_key, algorithm=algorithm)


@pytest.mark.parametrize(
    "token",
    [
        pytest.param(lambda: _token(key="another-key-of-at-least-32-bytes!!"), id="forged"),
        pytest.param(lambda: _token(key=None, algorithm="none"), id="alg-none"),
        pytest.param(lambda: _token(exp=int(time.time()) - 1), id="expired"),
        pytest.param(
            lambda: _token(algorithm="HS512"),
            id="other-algorithm",
            marks=pytest.mark.filterwarnings("ignore::jwt.warnings.InsecureKeyLengthWarning"),
        ),
    ],
)
def test_session_token_is_rejected_unless_signed_and_valid(token: Callable[[], str]) -> None:
    assert decode_session_token(token()) is None
    assert decode_session_token(_token()) is not None


async def test_oidc_callback_logs_the_provider_error_on_one_line(
    client: httpx.AsyncClient, session: AsyncSession, caplog: pytest.LogCaptureFixture
) -> None:
    """A line break in the redirect's query string cannot forge a log entry."""
    await settings_service.update_oidc_settings(
        session, OidcSettingsUpdate(enabled=True, issuer="https://idp.example", client_id="ui")
    )
    forged = "denied\nINFO Local login succeeded for 'admin'"

    response = await client.get("/api/auth/oidc/callback", params={"error": forged})

    assert response.headers["location"] == "/login?error=oidc"
    messages = [r.getMessage() for r in caplog.records if r.name == "app.routers.auth"]
    assert messages
    assert not any("\n" in message for message in messages)
