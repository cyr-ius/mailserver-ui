"""HTTP protections of ``app.security``: rate limiting."""

from types import SimpleNamespace

import httpx
import pytest
from fastapi import FastAPI

from app.security import RateLimitMiddleware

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
