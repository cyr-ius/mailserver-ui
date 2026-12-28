"""Shared fixtures of the backend test suite.

The application reads its settings once, at import time. This module therefore
isolates the environment *before* anything from ``app`` is imported:

* every variable a ``Settings`` field could read is removed, so the developer's
  shell does not leak into the tests;
* the application is imported from an empty temporary folder, so the
  developer's ``.env`` file (resolved against the working directory) is never
  read;
* the database is an in-memory SQLite (``StaticPool``), recreated for every test.

A test that needs another setting overrides it itself (``monkeypatch``).
"""

import os
import tempfile
from collections.abc import AsyncIterator, Awaitable, Callable
from pathlib import Path

_SANDBOX = Path(tempfile.mkdtemp(prefix="mailserver-ui-tests-"))

# Only the variables this suite sets are kept; everything else a Settings field
# could read is dropped (pydantic-settings matches names case-insensitively).
_KNOWN_PREFIXES = (
    "ACCESS_TOKEN",
    "ADMIN_",
    "API_KEYS_",
    "APP_",
    "AUDIT_",
    "AUTH_",
    "DATA_DIR",
    "DATABASE_",
    "FAIL2BAN_",
    "LOG_LEVEL",
    "MAILBOX_",
    "MAILSERVER_",
    "OIDC_",
    "PAT_",
    "PATS_",
    "RATE_LIMIT_",
    "SECRET_KEY",
    "SMTP_",
    "SWAGGER_",
    "TOKEN_",
    "TRUSTED_PROXIES",
    "UPDATE_CHECK_",
)
for _name in list(os.environ):
    if _name.upper().startswith(_KNOWN_PREFIXES):
        del os.environ[_name]

os.environ["DATA_DIR"] = str(_SANDBOX / "data")
os.environ["DATABASE_URL"] = "sqlite+aiosqlite://"
os.environ["SECRET_KEY"] = "test-secret-key-not-used-anywhere-else"
# Hundreds of requests hit the app from one address: the limiter is tested on
# its own (tests/test_security.py), not through every test.
os.environ["RATE_LIMIT_ENABLED"] = "false"

import httpx  # noqa: E402
import pytest  # noqa: E402
from sqlmodel import SQLModel  # noqa: E402
from sqlmodel.ext.asyncio.session import AsyncSession  # noqa: E402

_cwd = Path.cwd()
os.chdir(_SANDBOX)
try:
    from app import database
    from app.auth import SessionUser, create_session_token, hash_password
    from app.config import get_settings
    from app.main import app
    from app.models.user_models import User
finally:
    os.chdir(_cwd)

#: Password of every account created by :func:`make_user`.
TEST_PASSWORD = "Correct-Horse-9-Battery"

# Hashing is deliberately slow: hash the shared test password once.
_TEST_PASSWORD_HASH = hash_password(TEST_PASSWORD)


@pytest.fixture
def anyio_backend() -> str:
    """Run the async tests on asyncio only (the backend's runtime)."""
    return "asyncio"


@pytest.fixture(autouse=True)
async def _database(anyio_backend: str) -> AsyncIterator[None]:
    """Give every test an empty schema in the in-memory database."""
    from app import models  # noqa: F401  (registers every table on the metadata)
    from app.models import (  # noqa: F401
        audit_models,
        group_models,
        mail_models,
        pat_models,
        pending_action_models,
        rate_limit_models,
        settings_models,
        user_models,
    )

    async with database.engine.begin() as connection:
        await connection.run_sync(SQLModel.metadata.drop_all)
        await connection.run_sync(SQLModel.metadata.create_all)
    yield
    # Drop the pooled connection: the next test may run on another event loop.
    await database.engine.dispose()


@pytest.fixture
async def session() -> AsyncIterator[AsyncSession]:
    """A database session on the test database."""
    async with AsyncSession(database.engine, expire_on_commit=False) as db:
        yield db


def anonymous_client() -> httpx.AsyncClient:
    """An HTTP client calling the application in-process, with no cookie at all."""
    transport = httpx.ASGITransport(app=app, client=("203.0.113.10", 51000))
    return httpx.AsyncClient(transport=transport, base_url="http://testserver")


@pytest.fixture
async def client() -> AsyncIterator[httpx.AsyncClient]:
    """An HTTP client without credentials, behaving like the SPA.

    Like Angular's ``HttpClient``, it echoes the CSRF cookie in the CSRF header;
    the tests of the CSRF protection use :func:`anonymous_client` instead.
    """
    async with anonymous_client() as http:
        http.cookies.set(CSRF_TEST_TOKEN_COOKIE, CSRF_TEST_TOKEN)
        http.headers[CSRF_TEST_TOKEN_HEADER] = CSRF_TEST_TOKEN
        yield http


MakeUser = Callable[..., Awaitable[User]]


@pytest.fixture
def make_user(session: AsyncSession) -> MakeUser:
    """Create a local account with :data:`TEST_PASSWORD` and the given role."""

    async def _make(
        username: str = "alice", role: str = "guest", *, is_active: bool = True
    ) -> User:
        user = User(
            username=username,
            display_name=username,
            role=role,
            provider="local",
            password_hash=_TEST_PASSWORD_HASH,
            is_active=is_active,
        )
        session.add(user)
        await session.commit()
        await session.refresh(user)
        return user

    return _make


def login_as(client: httpx.AsyncClient, user: User) -> httpx.AsyncClient:
    """Give ``client`` the session cookie of ``user``, as after a login."""
    token = create_session_token(
        SessionUser(
            username=user.username,
            display_name=user.display_name,
            role=user.role,  # type: ignore[arg-type]
            provider="local",
        ),
        user.password_hash,
    )
    client.cookies.set(get_settings().auth_cookie_name, token)
    return client


CSRF_TEST_TOKEN = "csrf-test-token"
CSRF_TEST_TOKEN_COOKIE = "XSRF-TOKEN"
CSRF_TEST_TOKEN_HEADER = "X-XSRF-TOKEN"
