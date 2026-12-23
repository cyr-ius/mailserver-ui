"""FastAPI dependencies: database session and current-user enforcement.

Centralises everything injected via ``Depends()`` so routers stay declarative
and the authentication rules live in one place.

A request authenticates either with the session cookie issued by the login flow,
or with a personal access token presented as ``Authorization: Bearer``. Both
resolve to the same :class:`~app.auth.SessionUser` principal, so every route
enforces roles identically whichever credential was used.
"""

import logging
from collections.abc import AsyncGenerator, Sequence
from typing import Annotated

from fastapi import Depends, Path, Query, Request, Response, Security
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlmodel.ext.asyncio.session import AsyncSession

from .auth import SessionUser, decode_session_token, password_unchanged, role_grants
from .client_ip import get_client_ip
from .config import get_settings
from .database import engine
from .exceptions import ForbiddenException, UnauthorizedException
from .models.audit_models import AuditCategory
from .services import audit_service, pat_service, user_service

logger = logging.getLogger(__name__)

#: Declared so Swagger's *Authorize* dialog offers a personal access token. It
#: does not error on its own, because a request may authenticate with the
#: session cookie instead.
_pat_bearer = HTTPBearer(
    auto_error=False,
    scheme_name="PersonalAccessToken",
    description="A personal access token (pat_…) issued from the profile page.",
)


async def get_session() -> AsyncGenerator[AsyncSession]:
    """Yield a database session scoped to the current request.

    ``expire_on_commit=False``: a committed object's attributes stay loaded
    instead of expiring, so code that keeps using it right after (e.g. a
    router returning the row it just updated) does not trigger an implicit
    lazy-load — which would require IO outside of an ``await``, an async
    session cannot do that transparently the way a sync one can.
    """
    async with AsyncSession(engine, expire_on_commit=False) as session:
        yield session


async def current_user_optional(
    request: Request,
    session: Annotated[AsyncSession, Depends(get_session)],
    bearer: Annotated[HTTPAuthorizationCredentials | None, Security(_pat_bearer)] = None,
) -> SessionUser | None:
    """Return the authenticated principal, from the session cookie or a PAT.

    The cookie wins when both are present: a browser session is the more
    specific credential, and re-resolving the token would cost a query for
    nothing.

    A cookie is not trusted on its own: the account behind it is re-read on every
    request, so a session held by an account that has since been deactivated (or
    deleted) stops working immediately instead of surviving until the JWT expires.
    So does a session opened before the password of the account last changed.
    """
    token = request.cookies.get(get_settings().auth_cookie_name)
    if token:
        user = decode_session_token(token)
        if user is not None:
            account = await user_service.get_by_username(session, user.username)
            if (
                account is not None
                and account.is_active
                and password_unchanged(user, account.password_hash)
            ):
                return await user_service.to_session_user(session, account)
            logger.info(
                "Rejected session of %r: unknown or deactivated account, or password changed",
                user.username,
            )
            return None

    if not get_settings().api_keys_enabled or bearer is None:
        return None
    # Only a credential that looks like a PAT is resolved, so a session JWT sent
    # as a bearer token is never mistaken for one.
    if not bearer.credentials.startswith(pat_service.TOKEN_PREFIX):
        return None
    account = await pat_service.authenticate(session, bearer.credentials)
    if account is None or not account.is_active:
        return None
    return await user_service.to_session_user(session, account)


#: What an account whose password must be replaced can still reach.
_PASSWORD_CHANGE_ROUTES = {
    ("GET", "/api/auth/me"),
    ("POST", "/api/auth/logout"),
    ("GET", "/api/users/me"),
    ("PATCH", "/api/users/me/password"),
    ("PATCH", "/api/users/me/theme"),
}


def require_user(
    request: Request,
    user: Annotated[SessionUser | None, Depends(current_user_optional)],
) -> SessionUser:
    """Dependency enforcing an authenticated session.

    An account whose password was set by someone else (CLI, administrator) is
    refused everything but its own password change until it is done.
    """
    if user is None:
        raise UnauthorizedException()
    if (
        user.must_change_password
        and (request.method, request.url.path) not in _PASSWORD_CHANGE_ROUTES
    ):
        raise ForbiddenException("The password must be changed first")
    return user


def require_session_login(
    request: Request,
    _user: Annotated[SessionUser, Depends(require_user)],
) -> SessionUser:
    """Dependency enforcing an interactive session, rejecting PAT callers.

    Guards the endpoints that manage tokens themselves: a stolen token must not
    be enough to mint further ones, nor to revoke the ones its owner relies on.
    """
    user = decode_session_token(request.cookies.get(get_settings().auth_cookie_name, ""))
    if user is None:
        raise ForbiddenException(
            "This operation requires an interactive session, not a personal access token"
        )
    return user


def require_mailbox_manager(
    user: Annotated[SessionUser, Depends(require_user)],
) -> SessionUser:
    """Dependency enforcing mailbox-management privileges (managers and admins)."""
    if not role_grants(user.role, "mailbox_manager"):
        raise ForbiddenException("Mailbox manager privileges required")
    return user


def require_admin(
    user: Annotated[SessionUser, Depends(require_user)],
) -> SessionUser:
    """Dependency enforcing an authenticated session with the admin role."""
    if not role_grants(user.role, "admin"):
        raise ForbiddenException("Administrator privileges required")
    return user


# ── Audit trail ──────────────────────────────────────────────────────────────


class Auditor:
    """Audit trail of the current request: the actor and the address are filled in."""

    def __init__(
        self,
        request: Request,
        session: Annotated[AsyncSession, Depends(get_session)],
        user: Annotated[SessionUser, Depends(require_user)],
    ) -> None:
        """Bind the trail to the caller of the request."""
        self._request = request
        self._session = session
        self._user = user

    async def record(
        self, category: AuditCategory, action: str, *, target: str = "", detail: str = ""
    ) -> None:
        """Record a successful action; ``detail`` must never carry a secret."""
        await audit_service.record(
            self._session,
            ip=get_client_ip(self._request),
            category=category,
            action=action,
            actor=self._user.username,
            target=target,
            detail=detail,
        )


AuditDep = Annotated[Auditor, Depends()]


# ── Pagination ───────────────────────────────────────────────────────────────

#: Largest page a list route returns when ``limit`` is given.
MAX_PAGE_SIZE = 1000


class Page:
    """Optional ``limit``/``offset`` pagination of a list route.

    Without ``limit`` the whole list is returned, as before pagination existed:
    the web interface and existing scripts keep working. The size of the full
    list is always sent in the ``X-Total-Count`` header.
    """

    def __init__(
        self,
        response: Response,
        limit: Annotated[int | None, Query(ge=1, le=MAX_PAGE_SIZE)] = None,
        offset: Annotated[int, Query(ge=0)] = 0,
    ) -> None:
        """Read the pagination query parameters of the request."""
        self.response = response
        self.limit = limit
        self.offset = offset

    def apply[T](self, items: Sequence[T]) -> list[T]:
        """Return the requested page of ``items`` and report their total."""
        self.response.headers["X-Total-Count"] = str(len(items))
        end = None if self.limit is None else self.offset + self.limit
        return list(items[self.offset : end])


PageDep = Annotated[Page, Depends()]


# ── Free-text parameters ─────────────────────────────────────────────────────

#: Longest free-text path or query parameter: a regex alias pattern, the longest key.
MAX_TEXT_PARAM_LENGTH = 1024

#: A free-text path segment (address, name...), bounded like the request bodies.
PathText = Annotated[str, Path(min_length=1, max_length=MAX_TEXT_PARAM_LENGTH)]

#: A free-text query parameter that identifies a resource, bounded the same way.
QueryText = Annotated[str, Query(min_length=1, max_length=MAX_TEXT_PARAM_LENGTH)]
