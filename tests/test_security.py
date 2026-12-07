"""HTTP protections of ``app.security``: rate limiting, CSRF and the CSP."""

import re
from pathlib import Path
from types import SimpleNamespace

import httpx
import pytest
from fastapi import FastAPI
from sqlmodel.ext.asyncio.session import AsyncSession

from app.config import get_settings
from app.security import CsrfMiddleware, DatabaseRateLimiter, RateLimitMiddleware
from app.services import pat_service

from .conftest import CSRF_TEST_TOKEN, TEST_PASSWORD, MakeUser, anonymous_client, login_as

pytestmark = pytest.mark.anyio


@pytest.fixture(autouse=True)
def _frozen_clock(monkeypatch: pytest.MonkeyPatch) -> None:
    """Keep every hit in one window: a window boundary must not reset a budget."""
    monkeypatch.setattr("app.security.time", SimpleNamespace(time=lambda: 1_000_000.0))


def _app(max_requests: int = 100, login_max_attempts: int = 3) -> FastAPI:
    """A fresh app instance, as served by a separate Uvicorn worker."""
    worker = FastAPI()

    @worker.post("/api/auth/login")
    async def login() -> dict[str, str]:
        return {}

    @worker.get("/api/ping")
    async def ping() -> dict[str, str]:
        return {}

    worker.add_middleware(
        RateLimitMiddleware,
        max_requests=max_requests,
        window_seconds=3600,
        login_max_attempts=login_max_attempts,
        login_window_seconds=3600,
        login_path="/api/auth/login",
    )
    return worker


def _worker(app: FastAPI | None = None, ip: str = "198.51.100.20") -> httpx.AsyncClient:
    """A client calling ``app`` (a new worker by default) from ``ip``."""
    transport = httpx.ASGITransport(app=app or _app(), client=(ip, 40000))
    return httpx.AsyncClient(transport=transport, base_url="http://testserver")


async def test_login_budget_is_shared_by_every_worker() -> None:
    """Two workers must not double the login budget, nor the block that follows."""
    async with _worker() as first, _worker() as second:
        statuses = [
            (await worker.post("/api/auth/login")).status_code
            for worker in (first, second, first, second)
        ]
        blocked = await first.post("/api/auth/login")

    assert statuses == [200, 200, 200, 429]
    assert blocked.status_code == 429
    assert int(blocked.headers["Retry-After"]) > 0


async def test_global_budget_is_per_client_address() -> None:
    first_app = _app(max_requests=2)
    async with _worker(first_app) as first, _worker(_app(max_requests=2)) as second:
        assert (await first.get("/api/ping")).status_code == 200
        assert (await second.get("/api/ping")).status_code == 200
        assert (await first.get("/api/ping")).status_code == 429
        async with _worker(first_app, ip="198.51.100.21") as other_client:
            assert (await other_client.get("/api/ping")).status_code == 200


async def test_a_window_boundary_does_not_double_the_budget(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The budget slides: hits just before a boundary still count just after it."""
    clock = SimpleNamespace(time=lambda: 1_000_000.0)
    monkeypatch.setattr("app.security.time", clock)
    limiter = DatabaseRateLimiter()
    window = 60
    boundary = 1_000_020  # a multiple of 60

    clock.time = lambda: boundary - 1.0
    assert [(await limiter.check("k", 3, window))[0] for _ in range(3)] == [True] * 3

    clock.time = lambda: boundary + 1.0
    allowed, retry_after = await limiter.check("k", 3, window)
    assert not allowed
    assert 0 < retry_after <= window

    # Once the previous hits have slid out, the budget is back.
    clock.time = lambda: boundary + window - 1.0
    assert (await limiter.check("k", 3, window))[0]


# ── CSRF ─────────────────────────────────────────────────────────────────────


async def test_csrf_cookie_is_issued_to_the_browser() -> None:
    async with anonymous_client() as browser:
        response = await browser.get("/api/health")
    cookie = response.headers["set-cookie"]
    assert cookie.startswith(f"{CsrfMiddleware.COOKIE_NAME}=")
    assert "HttpOnly" not in cookie  # the SPA must read it
    assert "SameSite=strict" in cookie


@pytest.mark.parametrize(
    ("header", "expected"),
    [
        (None, 403),  # forged cross-site request: the cookies alone
        ("another-token", 403),  # header that does not match the cookie
        (CSRF_TEST_TOKEN, 200),  # the SPA echoing its cookie
    ],
)
async def test_session_request_requires_the_csrf_header(
    make_user: MakeUser, header: str | None, expected: int
) -> None:
    async with anonymous_client() as browser:
        login_as(browser, await make_user("alice"))
        browser.cookies.set(CsrfMiddleware.COOKIE_NAME, CSRF_TEST_TOKEN)
        headers = {CsrfMiddleware.HEADER_NAME: header} if header else {}
        response = await browser.post("/api/auth/logout", headers=headers)
    assert response.status_code == expected


async def test_login_requires_the_csrf_header(make_user: MakeUser) -> None:
    """Login CSRF: another site must not sign the browser into an account."""
    await make_user("alice")
    async with anonymous_client() as browser:
        response = await browser.post(
            "/api/auth/login", json={"username": "alice", "password": TEST_PASSWORD}
        )
    assert response.status_code == 403


async def test_bearer_clients_need_no_csrf_token(
    session: AsyncSession, make_user: MakeUser
) -> None:
    """A cross-site page cannot set Authorization: the header itself proves the origin."""
    _, raw = await pat_service.create(session, await make_user("bot", "admin"), "ci")
    async with anonymous_client() as api:
        response = await api.post("/api/auth/logout", headers={"Authorization": f"Bearer {raw}"})
    assert response.status_code == 200


# ── Content-Security-Policy ──────────────────────────────────────────────────


def _nonce(response: httpx.Response) -> str | None:
    match = re.search(r"'nonce-([^']+)'", response.headers["content-security-policy"])
    return match.group(1) if match else None


async def test_the_csp_allows_no_inline_code_and_no_third_party_script(
    client: httpx.AsyncClient,
) -> None:
    policy = (await client.get("/api/health")).headers["content-security-policy"]

    assert "unsafe-inline" not in policy
    assert "unsafe-eval" not in policy
    assert "script-src 'self';" in policy
    assert "style-src 'self';" in policy
    assert "object-src 'none'" in policy
    # The browser talks to this server only: GitHub is queried by the backend.
    assert "connect-src 'self';" in policy


async def test_the_spa_page_carries_a_fresh_nonce_for_angular_styles(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    (tmp_path / "index.html").write_text("<html><body><app-root></app-root></body></html>")
    (tmp_path / "theme-init.js").write_text("// theme")
    monkeypatch.setattr("app.main.FRONTEND_DIST", tmp_path)

    first = await client.get("/mailboxes")
    second = await client.get("/index.html")
    asset = await client.get("/theme-init.js")

    nonce = _nonce(first)
    assert nonce
    assert f'<app-root ngCspNonce="{nonce}">' in first.text
    assert _nonce(second) not in (None, nonce)
    assert _nonce(asset) is None
    assert "unsafe-inline" not in first.headers["content-security-policy"]


async def test_swagger_runs_its_inline_script_by_nonce_only(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "swagger_enabled", True)

    page = await client.get("/api/docs")

    nonce = _nonce(page)
    assert nonce
    scripts = re.findall(r"<script(?![^>]*\bsrc=)[^>]*>", page.text)
    assert scripts
    assert all(f'nonce="{nonce}"' in tag for tag in scripts)
