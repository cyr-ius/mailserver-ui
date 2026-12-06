"""SQLModel models for runtime-editable application settings.

Settings that used to be read only from environment variables now live in the
database so administrators can change them from the UI. Each settings group is a
singleton row (``id == 1``), created from the matching environment variables the
first time it is read. A defined environment variable keeps winning over the
stored value (see :mod:`app.services.settings_service`).
"""

from datetime import UTC, datetime

from sqlmodel import Field, SQLModel

# Upper bounds of the editable fields (the request schemas enforce them).
_URL_MAX = 2048
_NAME_MAX = 255

# Fixed primary key of the OIDC settings singleton row.
OIDC_SETTINGS_ID = 1


def _utcnow() -> datetime:
    """Return the current time, timezone-aware in UTC."""
    return datetime.now(UTC)


# ── Base (shared fields, data model only) ─────────────────────────────────────


class OidcSettingsBase(SQLModel):
    """OIDC fields shared by the table model and the API schemas."""

    enabled: bool = False
    issuer: str = ""
    client_id: str = ""
    redirect_uri: str = ""
    post_logout_redirect_uri: str = ""
    # No ``response_type``: the flow is always the authorization code flow with
    # PKCE, and is not configurable.
    scope: str = "openid profile email groups"

    # Disable local username/password login and force SSO.
    oidc_only: bool = False

    # Claim/value pairs mapping an identity-provider group onto an application
    # role. A user in neither group signs in as ``guest`` unless
    # ``restrict_to_groups`` is set, in which case access is denied outright.
    admin_group_claim: str = ""
    admin_group: str = ""
    manager_group_claim: str = ""
    manager_group: str = ""
    restrict_to_groups: bool = False


# ── Table model ───────────────────────────────────────────────────────────────


class OidcSettings(OidcSettingsBase, table=True):
    """OIDC configuration — stored as a single row (``id == 1``)."""

    id: int | None = Field(default=None, primary_key=True)
    # Stored in clear, exactly as it previously lived in an env variable. Never
    # returned to the client (see ``OidcSettingsPublic``).
    client_secret: str = Field(default="")
    updated_at: datetime = Field(default_factory=_utcnow)


# ── API schemas (not stored) ──────────────────────────────────────────────────


class OidcSettingsPublic(OidcSettingsBase):
    """Response schema — exposes whether a secret is set, never its value."""

    client_secret_set: bool
    # Field → name of the environment variable that sets it: read-only in the UI.
    locked_fields: dict[str, str] = {}


class OidcSettingsUpdate(OidcSettingsBase):
    """Request schema for updating the OIDC configuration.

    ``client_secret`` is write-only: send a new value to replace it, or leave it
    ``None``/empty to keep the stored secret unchanged.
    """

    issuer: str = Field(default="", max_length=_URL_MAX)
    client_id: str = Field(default="", max_length=_NAME_MAX)
    redirect_uri: str = Field(default="", max_length=_URL_MAX)
    post_logout_redirect_uri: str = Field(default="", max_length=_URL_MAX)
    scope: str = Field(default="openid profile email groups", max_length=1024)
    admin_group_claim: str = Field(default="", max_length=_NAME_MAX)
    admin_group: str = Field(default="", max_length=_NAME_MAX)
    manager_group_claim: str = Field(default="", max_length=_NAME_MAX)
    manager_group: str = Field(default="", max_length=_NAME_MAX)
    client_secret: str | None = Field(default=None, max_length=4096)
