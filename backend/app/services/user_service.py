"""User service: persistence-backed authentication and account management.

Encapsulates all database access for users so routers and the auth layer stay
free of query logic. Local users authenticate against a stored bcrypt hash;
OIDC users are provisioned/refreshed on each successful sign-in.
"""

import logging
from datetime import UTC, datetime

from sqlalchemy.exc import IntegrityError
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from ..auth import (
    Role,
    SessionUser,
    ThemeMode,
    hash_password,
    highest_role,
    normalize_role,
    verify_password,
)
from ..config import get_settings
from ..exceptions import (
    BadRequestException,
    ConflictException,
    ForbiddenException,
    NotFoundException,
)
from ..models.user_models import User, UserPublic
from ..services import group_service, pat_service

logger = logging.getLogger(__name__)

_THEMES: dict[str, ThemeMode] = {"light": "light", "dark": "dark", "auto": "auto"}


# ── Role resolution ──────────────────────────────────────────────────────────


async def resolve_role(session: AsyncSession, user: User) -> Role:
    """Return the effective role of ``user``.

    An account carries a role of its own (set by the OIDC group claims, or
    ``admin`` for the seeded administrator). Membership in a local group can only
    raise it: the effective role is the most privileged of the two sources.
    """
    granted = await group_service.get_granted_roles(session, [user.id] if user.id else [])
    return highest_role([user.role, *granted.get(user.id or 0, [])])


async def to_session_user(session: AsyncSession, user: User) -> SessionUser:
    """Map a persisted user to the session principal carried by the cookie."""
    return SessionUser(
        username=user.username,
        display_name=user.display_name or user.username,
        role=await resolve_role(session, user),
        provider="oidc" if user.provider == "oidc" else "local",
        must_change_password=user.must_change_password,
        theme=_THEMES.get(user.theme, "auto"),
    )


def _to_public(user: User, effective_role: Role) -> UserPublic:
    """Convert a user row into its API schema, without the password hash."""
    data = user.model_dump(
        exclude={
            "password_hash",
            "updated_at",
            "role",
            "oidc_issuer",
            "oidc_subject",
            "must_change_password",
            "theme",
        }
    )
    return UserPublic(**data, role=normalize_role(user.role), effective_role=effective_role)


async def to_public(session: AsyncSession, user: User) -> UserPublic:
    """Map a persisted user to its API representation, effective role included."""
    return _to_public(user, await resolve_role(session, user))


async def to_public_many(session: AsyncSession, users: list[User]) -> list[UserPublic]:
    """Map several users at once, resolving every group membership in one query."""
    granted = await group_service.get_granted_roles(session, [u.id for u in users if u.id])
    return [
        _to_public(user, highest_role([user.role, *granted.get(user.id or 0, [])]))
        for user in users
    ]


# ── Queries ──────────────────────────────────────────────────────────────────


async def list_users(session: AsyncSession) -> list[User]:
    """Return every user ordered by username."""
    result = await session.exec(select(User).order_by(User.username))
    return list(result.all())


async def get_user(session: AsyncSession, user_id: int) -> User | None:
    """Return a user by primary key, or None."""
    return await session.get(User, user_id)


async def get_by_username(session: AsyncSession, username: str) -> User | None:
    """Return a user by username, or None."""
    result = await session.exec(select(User).where(User.username == username))
    return result.first()


# ── Authentication ───────────────────────────────────────────────────────────


async def authenticate_local(
    session: AsyncSession, username: str, password: str
) -> SessionUser | None:
    """Validate local credentials against the stored hash.

    A deactivated account is refused exactly like a wrong password: the caller
    gets no signal about which of the two it was.
    """
    user = await get_by_username(session, username)
    if user is None or user.provider != "local" or not user.password_hash:
        # Run a dummy hash comparison to keep timing roughly uniform.
        verify_password(password, "$2b$12$" + "." * 53)
        return None
    if not verify_password(password, user.password_hash):
        return None
    if not user.is_active:
        logger.warning("Login refused for deactivated account %r", user.username)
        return None
    await _touch_login(session, user)
    return await to_session_user(session, user)


async def get_by_oidc_identity(session: AsyncSession, issuer: str, subject: str) -> User | None:
    """Return the account bound to the OIDC identity ``(issuer, subject)``, or None."""
    result = await session.exec(
        select(User).where(User.oidc_issuer == issuer, User.oidc_subject == subject)
    )
    return result.first()


async def upsert_oidc_user(
    session: AsyncSession, principal: SessionUser, *, issuer: str, subject: str
) -> SessionUser:
    """Create or refresh the local record mirroring an OIDC identity.

    The account is found by the ``(issuer, subject)`` pair of the ID token, never
    by the username or the email, which the provider lets users change. The
    username of the first sign-in stays the account name.

    An OIDC account created before identities were recorded has no pair yet: the
    first sign-in under its username binds it. A username already bound to
    another identity, or held by a *local* account (the seeded administrator
    being the obvious target), is refused: the provider must not hand an
    existing account to someone else.

    ``principal.role`` is the role derived from the provider's group claims; it
    overwrites the account role on every sign-in, unless that would leave no
    active administrator. The returned principal carries the effective role, so
    a guest promoted through a local group keeps the privileges the
    administrator granted them.
    """
    user = await get_by_oidc_identity(session, issuer, subject)
    if user is None:
        user = await get_by_username(session, principal.username)
        if user is not None and user.provider != "oidc":
            raise ConflictException(
                f"A local account named {principal.username} already exists; "
                "an OIDC identity cannot take it over"
            )
        if user is not None and user.oidc_subject is not None:
            raise ConflictException(
                f"The account {principal.username} belongs to another OIDC identity"
            )
    if user is None:
        user = User(
            username=principal.username,
            display_name=principal.display_name,
            role=principal.role,
            provider="oidc",
            password_hash=None,
        )
    else:
        if not user.is_active:
            raise ForbiddenException(f"The account {user.username} is deactivated")
        user.display_name = principal.display_name
        await _sync_oidc_role(session, user, principal.role)
    user.oidc_issuer = issuer
    user.oidc_subject = subject
    user.last_login_at = _now()
    user.updated_at = _now()
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return await to_session_user(session, user)


async def _sync_oidc_role(session: AsyncSession, user: User, role: Role) -> None:
    """Give ``user`` the role of its group claims, unless it removes the last administrator."""
    previous = user.role
    if previous == role:
        return
    before = await group_service.count_active_admins(session)
    user.role = role
    session.add(user)
    if before > 0 and await group_service.count_active_admins(session) == 0:
        user.role = previous
        logger.warning(
            "OIDC sign-in of %r would remove the last active administrator: role kept",
            user.username,
        )


# ── Mutations ────────────────────────────────────────────────────────────────


async def create_local_user(
    session: AsyncSession,
    username: str,
    display_name: str,
    password: str,
) -> User:
    """Create a local account authenticating against a stored bcrypt hash.

    The account starts as ``guest``; privileges are granted by adding it to a
    local group (see :func:`resolve_role`).
    """
    username = username.strip()
    if not username:
        raise BadRequestException("A username is required")
    if await get_by_username(session, username) is not None:
        raise ConflictException(f"User {username} already exists")

    user = User(
        username=username,
        display_name=display_name.strip(),
        role="guest",
        provider="local",
        password_hash=hash_password(password),
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)
    logger.info("Created local user %r (id=%s)", user.username, user.id)
    return user


async def is_last_admin(session: AsyncSession, user: User) -> bool:
    """Return True when ``user`` is the only *active* account with an admin role.

    Deleting or deactivating it would leave the instance with no way to
    administer itself, so callers reject the operation. A deactivated
    administrator does not count: it cannot sign in, so it cannot be the one that
    keeps the instance administrable.
    """
    if not user.is_active or await resolve_role(session, user) != "admin":
        return False
    users = await list_users(session)
    active_admins = [
        public
        for public in await to_public_many(session, users)
        if public.effective_role == "admin" and public.is_active
    ]
    return len(active_admins) <= 1


async def set_active(session: AsyncSession, user: User, is_active: bool) -> User:
    """Activate or deactivate an account, local or OIDC.

    Deactivating the last active administrator is refused: it would lock the
    instance out of its own administration.
    """
    if not is_active and await is_last_admin(session, user):
        raise ConflictException("The last active administrator account cannot be deactivated")

    user.is_active = is_active
    user.updated_at = _now()
    session.add(user)
    await session.commit()
    await session.refresh(user)
    logger.info("User %r %s", user.username, "activated" if is_active else "deactivated")
    return user


async def delete_user(session: AsyncSession, user: User) -> None:
    """Delete a user along with every group membership and token it holds.

    Deleting the last active administrator is refused.
    """
    if await is_last_admin(session, user):
        raise ConflictException("The last active administrator account cannot be deleted")
    if user.id is not None:
        await group_service.remove_user_memberships(session, user.id)
        await pat_service.delete_for_user(session, user.id)
    username = user.username
    await session.delete(user)
    await session.commit()
    logger.info("Deleted user %r", username)


async def change_own_password(
    session: AsyncSession,
    username: str,
    current_password: str,
    new_password: str,
) -> User:
    """Let a local user rotate their own password after proving the current one.

    OIDC accounts have no local hash to replace: their credentials live in the
    identity provider.
    """
    user = await get_by_username(session, username)
    if user is None:
        raise NotFoundException("User", username)
    if user.provider != "local" or not user.password_hash:
        raise ConflictException("Password is managed by the identity provider for OIDC users")
    if not verify_password(current_password, user.password_hash):
        raise BadRequestException("The current password is incorrect")
    if current_password == new_password:
        raise BadRequestException("The new password must differ from the current one")
    return await set_password(session, user, new_password, must_change=False)


async def set_password(
    session: AsyncSession, user: User, new_password: str, *, must_change: bool
) -> User:
    """Set a new bcrypt password hash for a local user.

    ``must_change``: the password was chosen by someone else (CLI, administrator),
    so the owner has to replace it before using the application.
    """
    user.password_hash = hash_password(new_password)
    user.must_change_password = must_change
    user.updated_at = _now()
    session.add(user)
    await session.commit()
    await session.refresh(user)
    logger.info("Password changed for user %r", user.username)
    return user


async def set_theme(session: AsyncSession, user: User, theme: ThemeMode) -> User:
    """Store the theme preference of an account."""
    user.theme = theme
    user.updated_at = _now()
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user


async def ensure_default_admin(session: AsyncSession, *, remind: bool = True) -> None:
    """Seed the initial administrator account, without a password.

    The password is never generated here nor written to the logs: the operator
    sets it with the CLI (``reset-password``), which prints it once on the
    terminal. Until then the account cannot sign in, and every startup reminds
    the operator (``remind``). With several workers, the unique username lets
    a single one create the account.
    """
    result = await session.exec(select(User).where(User.role == "admin", User.provider == "local"))
    admin = result.first()
    if admin is None:
        admin = User(
            username=get_settings().admin_username,
            display_name=get_settings().admin_username,
            role="admin",
            provider="local",
            password_hash=None,
        )
        session.add(admin)
        try:
            await session.commit()
        except IntegrityError:
            # Lost the race against a sibling worker seeding the same admin
            # account concurrently on first boot: it already exists now.
            await session.rollback()
            logger.info("Default admin already created by a concurrent worker")
            return
        logger.warning("Initial administrator account %r created", admin.username)

    if remind and not admin.password_hash:
        logger.warning(
            "The administrator account %s has no password yet. Set one with: "
            "mailserver-ui-cli reset-password %s",
            admin.username,
            admin.username,
        )


# ── Internal helpers ─────────────────────────────────────────────────────────


def _now() -> datetime:
    """Return the current UTC timestamp."""
    return datetime.now(UTC)


async def _touch_login(session: AsyncSession, user: User) -> None:
    """Record the user's last successful login time."""
    user.last_login_at = _now()
    session.add(user)
    await session.commit()
