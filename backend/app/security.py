"""HTTP middlewares: security headers, rate limiting and CSRF protection."""

import logging
import math
import secrets
import time
from typing import Any

from fastapi import Request, status
from sqlalchemy import Table, case, delete
from sqlalchemy.dialects.postgresql import insert as postgresql_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.responses import JSONResponse, Response
from starlette.types import ASGIApp

from . import database
from .client_ip import get_client_ip, is_secure_request
from .config import settings
from .models.rate_limit_models import RateLimitBucket

logger = logging.getLogger(__name__)


def csp_nonce(request: Request) -> str:
    """Return the Content-Security-Policy nonce of ``request``, created on first use.

    A page that carries inline ``<script>`` or ``<style>`` elements marks them with
    this nonce; :class:`SecurityHeadersMiddleware` then allows exactly those.
    """
    nonce: str | None = getattr(request.state, "csp_nonce", None)
    if nonce is None:
        nonce = secrets.token_urlsafe(18)
        request.state.csp_nonce = nonce
    return nonce


def content_security_policy(nonce: str | None = None) -> str:
    """Return the Content-Security-Policy, allowing the inline elements of ``nonce``.

    No ``'unsafe-inline'`` and no third-party origin for scripts and styles: the
    SPA and Swagger UI are served from here, and their inline elements carry the
    per-response nonce (Angular reads it from ``ngCspNonce`` on its root element).
    """
    inline = f" 'nonce-{nonce}'" if nonce else ""
    directives = [
        "default-src 'self'",
        f"script-src 'self'{inline}",
        f"style-src 'self'{inline}",
        "img-src 'self' data: https:",  # logos, QR codes base64
        "font-src 'self' data:",  # Bootstrap Icons, bundled
        "connect-src 'self' https://api.github.com",  # About: latest release
        "worker-src 'self'",
        "base-uri 'self'",
        "form-action 'self'",
        "object-src 'none'",
        "frame-ancestors 'none'",  # replaces X-Frame-Options
    ]
    return "; ".join(directives) + ";"


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Add security headers to every HTTP response."""

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        """Add the security headers to every response."""
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-XSS-Protection"] = "1; mode=block"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = (
            "camera=(), microphone=(), geolocation=(), payment=()"
        )
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        response.headers["Content-Security-Policy"] = content_security_policy(
            getattr(request.state, "csp_nonce", None)
        )
        return response


_BUCKET: Table = RateLimitBucket.__table__  # type: ignore[attr-defined]


class DatabaseRateLimiter:
    """Sliding-window rate limiter whose counters live in the database.

    Every Uvicorn worker reads and writes the same rows, so the limits hold for
    the whole application instead of for each process. A hit is recorded by a
    single ``INSERT … ON CONFLICT DO UPDATE … RETURNING`` statement: concurrent
    workers cannot lose an increment, and the counts are known without a second
    query.

    The window slides: the hits of the previous window still count, weighted by
    the share of it the sliding window still covers. A client cannot spend its
    budget just before a boundary and again just after it.

    Expired buckets are purged at most once per :attr:`_CLEANUP_INTERVAL_S` per
    worker, so the table stays bounded as client addresses churn.
    """

    _CLEANUP_INTERVAL_S: int = 300

    def __init__(self) -> None:
        """Initialise the purge bookkeeping of the shared rate limiter."""
        self._last_cleanup = 0
        # Largest window seen: a bucket is never purged while it can still count.
        self._max_window = 0

    async def check(self, key: str, max_requests: int, window_seconds: int) -> tuple[bool, int]:
        """Record a hit for ``key`` and report whether it is allowed.

        Returns ``(allowed, retry_after)``, ``retry_after`` being the whole
        number of seconds until a new hit would be allowed (``0`` when allowed).
        """
        now = int(time.time())
        window_start = now - now % window_seconds
        bucket = _BUCKET
        same_window = bucket.c.window_start == window_start
        previous_window = bucket.c.window_start == window_start - window_seconds
        insert = _dialect_insert(database.engine.dialect.name)
        statement = (
            insert(bucket)
            .values(key=key, window_start=window_start, hits=1, previous_hits=0)
            .on_conflict_do_update(
                index_elements=[bucket.c.key],
                set_={
                    # Every expression reads the row as it was before the update.
                    "hits": case((same_window, bucket.c.hits + 1), else_=1),
                    "previous_hits": case(
                        (same_window, bucket.c.previous_hits),
                        (previous_window, bucket.c.hits),
                        else_=0,
                    ),
                    "window_start": window_start,
                },
            )
            .returning(bucket.c.hits, bucket.c.previous_hits)
        )
        async with database.engine.begin() as connection:
            hits, previous_hits = (await connection.execute(statement)).one()
            await self._purge(connection, now, window_seconds)

        return _sliding_verdict(
            hits, previous_hits, now - window_start, max_requests, window_seconds
        )

    async def _purge(self, connection: AsyncConnection, now: int, window_seconds: int) -> None:
        """Delete the buckets too old to count (throttled per worker)."""
        self._max_window = max(self._max_window, window_seconds)
        if now - self._last_cleanup < self._CLEANUP_INTERVAL_S:
            return
        self._last_cleanup = now
        bucket = _BUCKET
        # A bucket still counts during the window after its own.
        await connection.execute(
            delete(bucket).where(bucket.c.window_start < now - 2 * self._max_window)
        )


def _sliding_verdict(
    hits: int, previous_hits: int, elapsed: int, max_requests: int, window_seconds: int
) -> tuple[bool, int]:
    """Weigh the hits of both windows and return ``(allowed, retry_after)``.

    ``elapsed`` is the time spent in the current window. The previous window
    counts for the share of it the sliding window still covers.
    """
    remaining = window_seconds - elapsed
    if hits + previous_hits * remaining / window_seconds <= max_requests:
        return True, 0
    if hits > max_requests:
        # Over budget in this window alone: wait for the next one, then for
        # these hits to slide out enough.
        wait = remaining + math.ceil(window_seconds * (1 - max_requests / hits))
    else:
        # The previous window's share must shrink to the budget left.
        wait = math.ceil(remaining - (max_requests - hits) * window_seconds / previous_hits)
    return False, max(wait, 1)


def _dialect_insert(dialect: str) -> Any:
    """Return the ``insert`` construct supporting ``ON CONFLICT`` for ``dialect``."""
    if dialect == "postgresql":
        return postgresql_insert
    return sqlite_insert


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Per-client-IP rate limiting, shared by every worker through the database.

    Only ``/api/*`` routes are throttled (the SPA's static assets and the health
    probe are exempt so orchestration is never blocked). Every request is keyed
    by the real client IP (resolved through the trusted-proxy chain, so the real
    caller is used even behind a reverse proxy). A stricter, separate budget is
    applied to the login endpoint to slow credential brute-forcing. Blocked
    requests are answered with 429 before reaching any route. The login budget
    also blocks the address temporarily once exhausted.
    """

    _EXEMPT_PATHS: frozenset[str] = frozenset({"/api/health"})

    def __init__(
        self,
        app: ASGIApp,
        *,
        max_requests: int,
        window_seconds: int,
        login_max_attempts: int,
        login_window_seconds: int,
        login_path: str,
    ) -> None:
        """Configure the rate limits applied by the middleware."""
        super().__init__(app)
        self._max_requests = max_requests
        self._window_seconds = window_seconds
        self._login_max_attempts = login_max_attempts
        self._login_window_seconds = login_window_seconds
        self._login_path = login_path
        # Buckets keyed by "<scope>:<ip>"; global and login
        # limits live in the same store under distinct prefixes.
        self._limiter = DatabaseRateLimiter()
        if not settings.trusted_proxies:
            logger.warning(
                "Rate limiting is enabled but no trusted_proxies are configured. "
                "Behind a reverse proxy every request will share the proxy IP as "
                "the key. Set TRUSTED_PROXIES so the real client IP is used."
            )

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        """Reject the request with 429 when its client exceeds the rate limit."""
        path = request.url.path
        if not path.startswith("/api/") or path in self._EXEMPT_PATHS:
            return await call_next(request)

        ip = get_client_ip(request) or "unknown"
        bucket = "global"
        allowed, retry_after = await self._limiter.check(
            f"ip:{ip}", self._max_requests, self._window_seconds
        )
        if allowed and request.method == "POST" and path == self._login_path:
            bucket = "login"
            allowed, retry_after = await self._limiter.check(
                f"login:{ip}", self._login_max_attempts, self._login_window_seconds
            )

        if not allowed:
            logger.warning("Rate limit exceeded: ip=%s path=%s bucket=%s", ip, path, bucket)
            return JSONResponse(
                {"detail": "Too many attempts. Please try again later."},
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                headers={"Retry-After": str(retry_after)},
            )
        return await call_next(request)


class CsrfMiddleware(BaseHTTPMiddleware):
    """Double-submit cookie protection of the state-changing API requests.

    Every response hands the browser a random token in the ``XSRF-TOKEN`` cookie
    (readable by the SPA, unlike the session cookie). Angular's ``HttpClient``
    copies it into the ``X-XSRF-TOKEN`` header of its mutating requests. Another
    site can make the browser send the cookies, but can neither read the token
    nor set the header, so a request whose header does not match is refused.

    The check applies to unsafe methods on ``/api/*`` when the request carries
    the session cookie (or targets the login, against login CSRF). A request
    with an ``Authorization`` header is exempt: a cross-site page cannot add
    that header without a CORS preflight, which this API does not grant — so a
    personal access token client (Swagger included) needs no CSRF token.
    """

    COOKIE_NAME = "XSRF-TOKEN"
    HEADER_NAME = "X-XSRF-TOKEN"
    _SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS", "TRACE"})
    _TOKEN_BYTES = 32

    def __init__(self, app: ASGIApp, *, session_cookie: str, login_path: str) -> None:
        """Configure the session cookie and the login path the CSRF check covers."""
        super().__init__(app)
        self._session_cookie = session_cookie
        self._login_path = login_path

    def _requires_token(self, request: Request) -> bool:
        """Tell whether the request must carry the CSRF header."""
        path = request.url.path
        if request.method in self._SAFE_METHODS or not path.startswith("/api/"):
            return False
        if "authorization" in request.headers:
            return False
        return self._session_cookie in request.cookies or path == self._login_path

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        """Check the CSRF header against its cookie and issue the cookie when missing."""
        cookie = request.cookies.get(self.COOKIE_NAME, "")
        if self._requires_token(request):
            header = request.headers.get(self.HEADER_NAME, "")
            if not cookie or not secrets.compare_digest(cookie.encode(), header.encode()):
                logger.warning(
                    "CSRF token missing or invalid: %s %r", request.method, request.url.path
                )
                return JSONResponse(
                    {"detail": "CSRF token missing or invalid"},
                    status_code=status.HTTP_403_FORBIDDEN,
                )

        response = await call_next(request)
        if not cookie:
            response.set_cookie(
                key=self.COOKIE_NAME,
                value=secrets.token_urlsafe(self._TOKEN_BYTES),
                httponly=False,  # read by the SPA to fill the header
                secure=is_secure_request(request),
                samesite="strict",
                path="/",
            )
        return response
