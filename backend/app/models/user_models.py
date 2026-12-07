"""SQLModel models for application users (local and OIDC).

A single ``user`` table backs both authentication providers. Local users own a
bcrypt ``password_hash``; OIDC users have ``password_hash`` set to ``None`` and
are provisioned/updated automatically on each successful sign-in.
"""

from datetime import UTC, datetime

from sqlalchemy import UniqueConstraint
from sqlmodel import Field, SQLModel

from ..auth import Role, ThemeMode
from .password_policy import StrongPassword


def _utcnow() -> datetime:
    """Return the current time, timezone-aware in UTC."""
    return datetime.now(UTC)


# ── Base (shared fields, data model only) ─────────────────────────────────────


class UserBase(SQLModel):
    """Fields shared by the table model and the public API schema."""

    username: str = Field(index=True, unique=True, min_length=1, max_length=255)
    display_name: str = Field(default="", max_length=255)
    # Role assigned to the account itself. OIDC rewrites it from the group claims
    # on every sign-in; local group memberships can only raise it further (see
    # ``user_service.resolve_role``).
    role: str = Field(default="guest")
    provider: str = Field(default="local")
    # A deactivated account keeps its data, group memberships and access tokens,
    # but cannot authenticate — neither locally, through OIDC, nor with one of
    # its tokens — and any session it holds is rejected on the next request.
    is_active: bool = Field(default=True)


# ── Table model ───────────────────────────────────────────────────────────────


class User(UserBase, table=True):
    """User table model — stored in the database."""

    # An OIDC identity is the (issuer, subject) pair: it maps to one account only.
    __table_args__ = (
        UniqueConstraint("oidc_issuer", "oidc_subject", name="uq_user_oidc_identity"),
    )

    id: int | None = Field(default=None, primary_key=True)
    # Present only for local users; OIDC accounts authenticate externally.
    password_hash: str | None = Field(default=None)
    # Set when someone other than the owner chose the password (CLI reset,
    # administrator): the owner must replace it before using the application.
    must_change_password: bool = Field(default=False)
    theme: str = Field(default="auto", max_length=8)
    # Identity asserted by the OIDC provider (``iss`` and ``sub`` claims). Never
    # the username or the email, which the provider lets users change.
    oidc_issuer: str | None = Field(default=None, max_length=2048)
    oidc_subject: str | None = Field(default=None, max_length=255)
    created_at: datetime = Field(default_factory=_utcnow)
    updated_at: datetime = Field(default_factory=_utcnow)
    last_login_at: datetime | None = Field(default=None)


# ── API schemas (not stored) ──────────────────────────────────────────────────


class UserPublic(UserBase):
    """Response schema — never exposes the password hash."""

    id: int
    created_at: datetime
    last_login_at: datetime | None
    # Role actually enforced at request time: the account role raised by the
    # roles of every local group the user belongs to.
    effective_role: Role


class UserCreate(SQLModel):
    """Request schema for creating a local user.

    No role is accepted: a new account starts as ``guest`` and is promoted
    solely through membership in a local group (see ``group_models.Group``).
    """

    username: str = Field(min_length=1, max_length=255)
    display_name: str = Field(default="", max_length=255)
    password: StrongPassword


class UserStatusUpdate(SQLModel):
    """Request schema for activating or deactivating an account."""

    is_active: bool


class PasswordChangeRequest(SQLModel):
    """Request schema for changing a local user's password."""

    new_password: StrongPassword


class SelfPasswordChangeRequest(SQLModel):
    """Request schema for a user changing their own password.

    Unlike the administrative reset, the current password is required: an
    unattended session must not be enough to take over the account.
    """

    current_password: str = Field(min_length=1, max_length=1024)
    new_password: StrongPassword


class ThemeUpdate(SQLModel):
    """Request schema for the caller choosing their theme."""

    theme: ThemeMode
