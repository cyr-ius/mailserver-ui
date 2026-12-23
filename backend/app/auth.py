"""Authentication core: password hashing and session JWTs.

The session is a signed JWT stored in an HttpOnly cookie (``auth_cookie_name``).
It carries the authenticated subject, display name and role, and is issued
after either a successful local login or a completed OIDC authorization code
flow. No server-side session store is required.

The FastAPI dependencies that consume these primitives (current-user
enforcement, database session) live in :mod:`app.depends`.
"""

import hashlib
import hmac
import logging
import time
from collections.abc import Iterable
from typing import Literal, get_args

import bcrypt
import jwt
from pydantic import BaseModel

from .config import get_settings

logger = logging.getLogger(__name__)

_ALGORITHM = "HS256"
# bcrypt only considers the first 72 bytes of a password; longer inputs raise in
# bcrypt >= 5, so truncate defensively on both hash and verify.
_BCRYPT_MAX_BYTES = 72

Role = Literal["guest", "mailbox_manager", "admin"]
AuthProvider = Literal["local", "oidc"]
#: Theme preference of an account, applied by the frontend on every device.
ThemeMode = Literal["light", "dark", "auto"]

#: Roles ordered from least to most privileged; a role implies every role before it.
ROLE_PRECEDENCE: tuple[Role, ...] = get_args(Role)

#: Role stored by releases that only knew ``admin``/``user``. The old ``user``
#: role granted nothing beyond the dashboard, which is exactly ``guest`` today —
#: mapping it to ``mailbox_manager`` would silently widen existing accounts.
_LEGACY_ROLES: dict[str, Role] = {"user": "guest"}


def normalize_role(value: str) -> Role:
    """Coerce a stored role string into a known role, defaulting to ``guest``."""
    role = _LEGACY_ROLES.get(value, value)
    return role if role in ROLE_PRECEDENCE else "guest"


def highest_role(roles: Iterable[str]) -> Role:
    """Return the most privileged of ``roles``, or ``guest`` when empty."""
    return max(
        (normalize_role(role) for role in roles),
        key=ROLE_PRECEDENCE.index,
        default="guest",
    )


def role_grants(role: Role, required: Role) -> bool:
    """Return True when ``role`` is at least as privileged as ``required``."""
    return ROLE_PRECEDENCE.index(role) >= ROLE_PRECEDENCE.index(required)


class SessionUser(BaseModel):
    """The authenticated principal carried by the session cookie.

    ``role`` is the *effective* role: the most privileged of the role stored on
    the account and the roles granted by its local group memberships.
    """

    username: str
    display_name: str
    role: Role
    provider: AuthProvider
    # Read from the account on every request, never from the cookie: the API
    # refuses everything but the password change while it is set.
    must_change_password: bool = False
    theme: ThemeMode = "auto"


class SessionClaims(SessionUser):
    """The content of a session token: the principal and its password stamp."""

    password_stamp: str = ""


# ── Password hashing ─────────────────────────────────────────────────────────


def _to_bytes(plain: str) -> bytes:
    """Encode a password and cut it to the 72 bytes bcrypt reads."""
    return plain.encode("utf-8")[:_BCRYPT_MAX_BYTES]


def verify_password(plain: str, hashed: str) -> bool:
    """Return True when ``plain`` matches the bcrypt ``hashed`` value."""
    try:
        return bcrypt.checkpw(_to_bytes(plain), hashed.encode("utf-8"))
    except ValueError, TypeError:
        return False


def hash_password(plain: str) -> str:
    """Hash a plaintext password with bcrypt."""
    return bcrypt.hashpw(_to_bytes(plain), bcrypt.gensalt()).decode("utf-8")


# ── Session tokens ───────────────────────────────────────────────────────────


def _password_stamp(password_hash: str | None) -> str:
    """Return a keyed digest of the stored hash, which never leaves the server itself."""
    message = f"session-password:{password_hash or ''}".encode()
    return hmac.new(get_settings().signing_key.encode(), message, hashlib.sha256).hexdigest()


def password_unchanged(claims: SessionClaims, password_hash: str | None) -> bool:
    """Return True when the account still has the password the session was opened with."""
    return hmac.compare_digest(
        claims.password_stamp.encode(), _password_stamp(password_hash).encode()
    )


def create_session_token(user: SessionUser, password_hash: str | None) -> str:
    """Issue a signed session JWT for ``user``, valid while the password stays the same.

    ``password_hash`` is the stored hash of the account, None for an OIDC account.
    """
    now = int(time.time())
    payload = {
        "sub": user.username,
        "name": user.display_name,
        "role": user.role,
        "provider": user.provider,
        "pwd": _password_stamp(password_hash),
        "iat": now,
        "exp": now + get_settings().token_expire_minutes * 60,
    }
    token: str = jwt.encode(payload, get_settings().signing_key, algorithm=_ALGORITHM)
    return token


def decode_session_token(token: str) -> SessionClaims | None:
    """Decode and validate a session JWT, returning its claims or None."""
    try:
        payload = jwt.decode(
            token,
            get_settings().signing_key,
            algorithms=[_ALGORITHM],
            options={"require": ["exp", "iat", "sub"]},
        )
    except jwt.InvalidTokenError:
        return None
    try:
        return SessionClaims(
            username=payload["sub"],
            display_name=payload.get("name", payload["sub"]),
            role=normalize_role(payload.get("role", "")),
            provider=payload.get("provider", "local"),
            password_stamp=payload.get("pwd", ""),
        )
    except KeyError, ValueError:
        return None
