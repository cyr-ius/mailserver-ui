"""Authentication endpoints: local login, session, and OIDC code flow."""

import logging
import secrets
import time
from typing import Annotated

import jwt
from fastapi import APIRouter, Depends, Request, Response, status
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sqlmodel.ext.asyncio.session import AsyncSession

from ..auth import SessionUser, create_session_token
from ..client_ip import get_client_ip, is_secure_request
from ..config import get_settings
from ..depends import get_session, require_user
from ..exceptions import (
    BadGatewayException,
    ConflictException,
    ForbiddenException,
    NotFoundException,
    UnauthorizedException,
)
from ..services import audit_service, oidc, settings_service, user_service

SessionDep = Annotated[AsyncSession, Depends(get_session)]

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/auth", tags=["auth"])

_OIDC_STATE_COOKIE = "pc_oidc_state"
_OIDC_STATE_TTL_S = 600
_STATE_ALGORITHM = "HS256"


# ── Schemas ──────────────────────────────────────────────────────────────────


class LoginRequest(BaseModel):
    """Credentials of a local login."""

    username: str = Field(min_length=1, max_length=255)
    password: str = Field(min_length=1, max_length=1024)


class AuthConfig(BaseModel):
    """Public auth capabilities, consumed by the login page and the profile page."""

    local_enabled: bool
    oidc_enabled: bool
    # When false, the profile page hides the personal access token section
    # entirely: the backend rejects tokens, so minting one would be a dead end.
    pats_enabled: bool
    # When false, the About page does not look up the latest release.
    update_check_enabled: bool
    # When false, the About page hides the Swagger link.
    swagger_enabled: bool


# ── Cookie helpers ───────────────────────────────────────────────────────────


def _set_session_cookie(response: Response, token: str, *, secure: bool) -> None:
    """Set the HttpOnly session cookie carrying the signed session token."""
    response.set_cookie(
        key=get_settings().auth_cookie_name,
        value=token,
        max_age=get_settings().token_expire_minutes * 60,
        httponly=True,
        secure=secure,
        samesite="lax",
        path="/",
    )


def _clear_cookie(response: Response, name: str) -> None:
    """Remove a cookie from the browser."""
    response.delete_cookie(key=name, path="/")


# ── Endpoints ────────────────────────────────────────────────────────────────


@router.get("/config", response_model=AuthConfig)
async def auth_config(session: SessionDep) -> AuthConfig:
    """Report which login methods are available to the frontend."""
    cfg = await settings_service.get_oidc_settings(session)
    return AuthConfig(
        local_enabled=not cfg.oidc_only,
        oidc_enabled=cfg.enabled,
        pats_enabled=get_settings().api_keys_enabled,
        update_check_enabled=get_settings().update_check_enabled,
        swagger_enabled=get_settings().swagger_enabled,
    )


@router.post("/login", response_model=SessionUser, status_code=status.HTTP_200_OK)
async def login(
    payload: LoginRequest, request: Request, response: Response, session: SessionDep
) -> SessionUser:
    """Authenticate local credentials against the database and start a session."""
    if (await settings_service.get_oidc_settings(session)).oidc_only:
        raise ForbiddenException("Local login is disabled")

    user = await user_service.authenticate_local(session, payload.username, payload.password)
    if user is None:
        # The audit trail names the account that was attempted — a burst of
        # failures against one username is exactly what it exists to surface.
        await audit_service.record(
            session,
            ip=get_client_ip(request),
            category="auth",
            action="auth.login",
            actor=payload.username,
            target=payload.username,
            status="failure",
            detail="Invalid credentials, or the account is deactivated",
        )
        raise UnauthorizedException("Invalid username or password")

    _set_session_cookie(response, create_session_token(user), secure=is_secure_request(request))
    logger.info("Local login succeeded for %r", user.username)
    await audit_service.record(
        session,
        ip=get_client_ip(request),
        category="auth",
        action="auth.login",
        actor=user.username,
        target=user.username,
        detail="provider=local",
    )
    return user


@router.get("/me", response_model=SessionUser)
async def me(user: Annotated[SessionUser, Depends(require_user)]) -> SessionUser:
    """Return the current authenticated user."""
    return user


@router.post("/logout", status_code=status.HTTP_200_OK)
async def logout(
    request: Request,
    response: Response,
    session: SessionDep,
    user: Annotated[SessionUser, Depends(require_user)],
) -> dict[str, str]:
    """Clear the session cookie."""
    _clear_cookie(response, get_settings().auth_cookie_name)
    await audit_service.record(
        session,
        ip=get_client_ip(request),
        category="auth",
        action="auth.logout",
        actor=user.username,
        target=user.username,
        detail=f"provider={user.provider}",
    )
    return {"detail": "Logged out"}


# ── OIDC authorization-code flow ─────────────────────────────────────────────


def _encode_state(state: str, nonce: str, code_verifier: str) -> str:
    """Sign the OIDC state, nonce and PKCE verifier into a short-lived token."""
    payload = {
        "state": state,
        "nonce": nonce,
        "code_verifier": code_verifier,
        "exp": int(time.time()) + _OIDC_STATE_TTL_S,
    }
    token: str = jwt.encode(payload, get_settings().signing_key, algorithm=_STATE_ALGORITHM)
    return token


def _decode_state(token: str) -> dict[str, str] | None:
    """Return the OIDC state payload, or None when invalid or expired."""
    try:
        payload: dict[str, str] = jwt.decode(
            token,
            get_settings().signing_key,
            algorithms=[_STATE_ALGORITHM],
            options={"require": ["exp"]},
        )
        return payload
    except jwt.InvalidTokenError:
        return None


@router.get("/oidc/login")
async def oidc_login(request: Request, session: SessionDep) -> RedirectResponse:
    """Start the OIDC flow: stash state, nonce and PKCE verifier in a cookie and redirect."""
    cfg = await settings_service.get_oidc_settings(session)
    if not cfg.enabled:
        raise NotFoundException("OIDC endpoint", "login")

    state = secrets.token_urlsafe(24)
    nonce = secrets.token_urlsafe(24)
    code_verifier, code_challenge = oidc.new_pkce_pair()
    try:
        url = await oidc.authorization_url(cfg, state, nonce, code_challenge)
    except oidc.OIDCError as exc:
        logger.error("OIDC authorization URL build failed: %s", exc)
        raise BadGatewayException("OIDC provider unavailable") from exc

    response = RedirectResponse(url, status_code=status.HTTP_302_FOUND)
    response.set_cookie(
        key=_OIDC_STATE_COOKIE,
        value=_encode_state(state, nonce, code_verifier),
        max_age=_OIDC_STATE_TTL_S,
        httponly=True,
        secure=is_secure_request(request),
        samesite="lax",
        path="/",
    )
    return response


@router.get("/oidc/callback")
async def oidc_callback(
    request: Request,
    session: SessionDep,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
) -> RedirectResponse:
    """Handle the provider redirect and start a session.

    The ``state`` must match the cookie, the code is exchanged with its PKCE
    verifier, and the ID token must carry the ``nonce`` of the cookie. The
    account is the one of the ``(iss, sub)`` pair of the ID token.
    """
    cfg = await settings_service.get_oidc_settings(session)
    if not cfg.enabled:
        raise NotFoundException("OIDC endpoint", "callback")

    if error or not code or not state:
        logger.warning("OIDC callback error=%r code=%s", error, bool(code))
        return RedirectResponse("/login?error=oidc", status_code=status.HTTP_302_FOUND)

    stored = _decode_state(request.cookies.get(_OIDC_STATE_COOKIE, ""))
    if not stored or not secrets.compare_digest(stored.get("state", ""), state):
        logger.warning("OIDC state mismatch")
        return RedirectResponse("/login?error=state", status_code=status.HTTP_302_FOUND)

    try:
        tokens = await oidc.exchange_code(cfg, code, stored.get("code_verifier", ""))
        id_claims = await oidc.validate_id_token(cfg, tokens, stored.get("nonce", ""))
        userinfo = await oidc.fetch_userinfo(cfg, tokens["access_token"], id_claims["sub"])
    except (oidc.OIDCError, KeyError) as exc:
        logger.error("OIDC token/userinfo failure: %r", str(exc))
        return RedirectResponse("/login?error=oidc", status_code=status.HTTP_302_FOUND)

    claims = {**userinfo, **id_claims}
    principal = oidc.map_claims_to_user(cfg, claims)
    if principal is None:
        return RedirectResponse("/login?error=forbidden", status_code=status.HTTP_302_FOUND)

    # Persist/refresh the OIDC account so it appears in the users list, and pick
    # up any role granted by the local groups it belongs to. Refuses to take over
    # a local account of the same name, and to sign in a deactivated one.
    try:
        user = await user_service.upsert_oidc_user(
            session, principal, issuer=str(id_claims["iss"]), subject=str(id_claims["sub"])
        )
    except (ConflictException, ForbiddenException) as exc:
        logger.warning("OIDC login refused for %r: %r", principal.username, exc.detail)
        await audit_service.record(
            session,
            ip=get_client_ip(request),
            category="auth",
            action="auth.login",
            actor=principal.username,
            target=principal.username,
            status="failure",
            detail=f"OIDC sign-in refused: {exc.detail}",
        )
        reason = "conflict" if isinstance(exc, ConflictException) else "disabled"
        return RedirectResponse(f"/login?error={reason}", status_code=status.HTTP_302_FOUND)

    response = RedirectResponse("/welcome", status_code=status.HTTP_302_FOUND)
    _set_session_cookie(response, create_session_token(user), secure=is_secure_request(request))
    _clear_cookie(response, _OIDC_STATE_COOKIE)
    logger.info("OIDC login succeeded for %r", user.username)
    await audit_service.record(
        session,
        ip=get_client_ip(request),
        category="auth",
        action="auth.login",
        actor=user.username,
        target=user.username,
        detail="provider=oidc",
    )
    return response
