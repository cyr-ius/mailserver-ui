"""
Docker Mailserver UI - FastAPI Backend
Copyright (C) 2021-2024  Cyr-ius (github.com/cyr-ius)
"""

import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.openapi.docs import get_swagger_ui_html
from fastapi.responses import FileResponse, HTMLResponse, Response
from fastapi.staticfiles import StaticFiles
from sqlmodel.ext.asyncio.session import AsyncSession

from .config import get_settings
from .database import engine, migrate_database
from .exceptions import BaseAPIException, api_exception_handler, unexpected_error_handler
from .routers import (
    about,
    audit,
    auth,
    fail2ban,
    groups,
    mailboxes,
    mailserver,
    pending_actions,
    users,
)
from .routers import settings as settings_router
from .security import (
    CsrfMiddleware,
    RateLimitMiddleware,
    SecurityHeadersMiddleware,
    csp_nonce,
)
from .services import audit_service, user_service
from .utils import resolve_safe_path

logger = logging.getLogger(__name__)
logging.basicConfig(
    level=get_settings().log_level,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Initialise the database, seed the default admin and trim the audit trail."""
    await migrate_database()
    # Connecting to syslog blocks (TCP, TLS handshake): off the event loop.
    await asyncio.to_thread(
        audit_service.configure_syslog,
        get_settings().audit_syslog_address,
        get_settings().audit_syslog_ca_file,
    )
    async with AsyncSession(engine, expire_on_commit=False) as session:
        await user_service.ensure_default_admin(session)
        await audit_service.purge(
            session, get_settings().audit_retention_days, get_settings().audit_max_events
        )
    yield
    # Send the entries still queued for syslog before the process exits.
    await asyncio.to_thread(audit_service.configure_syslog, "")


app = FastAPI(
    title="Mailserver UI",
    description="REST API for docker mailserver management",
    version=get_settings().app_version,
    openapi_url="/api/openapi.json" if get_settings().swagger_enabled else None,
    docs_url=None,
    redoc_url=None,
    lifespan=lifespan,
)


# ── Exception handlers ────────────────────────────────────────────────────────
app.add_exception_handler(BaseAPIException, api_exception_handler)
app.add_exception_handler(Exception, unexpected_error_handler)


# ── Middleware ───────────────────────────────────────────────────────────────
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(
    CsrfMiddleware,
    session_cookie=get_settings().auth_cookie_name,
    login_path=get_settings().rate_limit_auth_path,
)
if get_settings().rate_limit_enabled:
    # Added last → outermost: throttled requests are rejected before any work.
    app.add_middleware(
        RateLimitMiddleware,
        max_requests=get_settings().rate_limit_max_requests,
        window_seconds=get_settings().rate_limit_window_seconds,
        login_max_attempts=get_settings().rate_limit_auth_max_requests,
        login_window_seconds=get_settings().rate_limit_auth_window_seconds,
        login_path=get_settings().rate_limit_auth_path,
    )

# ── API routers ───────────────────────────────────────────────────────────────
app.include_router(auth.router)
app.include_router(about.router)
app.include_router(users.router)
app.include_router(groups.router)
app.include_router(mailboxes.router)
app.include_router(mailserver.router)
app.include_router(fail2ban.router)
app.include_router(settings_router.router)
app.include_router(audit.router)
app.include_router(pending_actions.router)

# ── Self-hosted static assets (Swagger UI, no Internet dependency) ─────────────
static_dir = Path(__file__).resolve().parent / "static"
app.mount("/api/static", StaticFiles(directory=static_dir), name="static")


@app.get("/api/docs", include_in_schema=False)
async def swagger_ui(request: Request) -> HTMLResponse:
    """Serve Swagger UI from local assets, or 404 when Swagger is disabled.

    Its inline start-up script carries the CSP nonce of the response.
    """
    if not get_settings().swagger_enabled:
        raise HTTPException(status_code=404, detail="Not Found")
    page = get_swagger_ui_html(
        openapi_url="/api/openapi.json",
        title=f"{app.title} - Swagger UI",
        swagger_js_url="/api/static/swagger/swagger-ui-bundle.js",
        swagger_css_url="/api/static/swagger/swagger-ui.css",
        swagger_favicon_url="/api/static/favicon.ico",
    )
    html = bytes(page.body).decode().replace("<script>", f'<script nonce="{csp_nonce(request)}">')
    return HTMLResponse(html)


@app.get("/api/health")
async def health() -> dict[str, str]:
    """Report that the backend is up, without authentication."""
    return {"status": "healthy", "app": app.title, "version": app.version}


# ── Serve Angular SPA (must be last) ─────────────────────────────────────────
# The Angular build output, resolved once at import.
FRONTEND_DIST = (Path(__file__).resolve().parent / "webui").resolve()


@app.get("/{full_path:path}", include_in_schema=False)
async def serve_spa(full_path: str, request: Request) -> Response:
    """
    Serve Angular static files with path traversal protection.

    Requests for existing static assets (JS, CSS, images) are served directly.
    All other paths fall back to index.html to support client-side SPA routing.
    Unknown or unsafe paths also fall back to index.html rather than 404-ing,
    letting the Angular router handle the error page.
    """

    frontend_dist = FRONTEND_DIST
    frontend_index = frontend_dist / "index.html"

    if not frontend_index.is_file():
        logger.error("SPA index.html not found at %s", frontend_index)
        raise HTTPException(status_code=503, detail="Frontend not available.")

    safe = resolve_safe_path(full_path, frontend_dist)
    if safe is not None and safe != frontend_index:
        return FileResponse(safe)

    # SPA fallback: Angular router handles unknown client-side routes. Angular
    # marks the <style> elements it inserts with the nonce of its root element.
    html = frontend_index.read_text(encoding="utf-8").replace(
        "<app-root>", f'<app-root ngCspNonce="{csp_nonce(request)}">', 1
    )
    return HTMLResponse(html, headers={"Cache-Control": "no-store"})
