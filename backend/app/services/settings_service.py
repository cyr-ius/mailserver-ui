"""Settings service: persistence for runtime-editable configuration.

The OIDC configuration and the mail connector each live in a single database row,
edited from the UI. An environment variable that is defined wins over the stored
value: the row is brought in line with it whenever it is read, the field is
reported as locked to the UI, and an update that would change it is refused.
On first access the row is created from the environment-backed settings.
"""

import logging
from datetime import UTC, datetime
from typing import Any

from sqlmodel.ext.asyncio.session import AsyncSession

from ..config import get_settings
from ..exceptions import BadRequestException
from ..models.mail_models import MAIL_SETTINGS_ID, MailSettings, MailSettingsUpdate
from ..models.settings_models import OIDC_SETTINGS_ID, OidcSettings, OidcSettingsUpdate
from ..services import oidc

logger = logging.getLogger(__name__)

# Environment-backed setting → the stored fields it defines.
_OIDC_ENV_FIELDS: dict[str, tuple[str, ...]] = {
    "oidc_enabled": ("enabled",),
    "oidc_issuer": ("issuer",),
    "oidc_client_id": ("client_id",),
    "oidc_client_secret": ("client_secret",),
    "oidc_redirect_uri": ("redirect_uri",),
    "oidc_post_logout_redirect_uri": ("post_logout_redirect_uri",),
    "oidc_scope": ("scope",),
    "oidc_only": ("oidc_only",),
    "oidc_admin_group_claim": ("admin_group_claim",),
    "oidc_admin_group": ("admin_group",),
    "oidc_manager_group_claim": ("manager_group_claim",),
    "oidc_manager_group": ("manager_group",),
    "oidc_restrict_to_groups": ("restrict_to_groups",),
}
_MAIL_ENV_FIELDS: dict[str, tuple[str, ...]] = {
    "smtp_enabled": ("enabled",),
    "smtp_host": ("host",),
    "smtp_port": ("port",),
    "smtp_username": ("username",),
    "smtp_password": ("password",),
    "smtp_security": ("use_tls", "use_ssl"),
    "smtp_from": ("from_address",),
    "smtp_recipients": ("recipients",),
    "smtp_notify_auth_events": ("notify_auth_events",),
    "smtp_notify_audit_events": ("notify_audit_events",),
}
# Write-only fields: an empty value in an update keeps the stored one.
_OIDC_SECRET = "client_secret"
_MAIL_SECRET = "password"


def _env_values(
    seed: OidcSettings | MailSettings, fields: dict[str, tuple[str, ...]]
) -> dict[str, Any]:
    """Return the stored fields that a defined environment variable sets, with their value."""
    return {field: getattr(seed, field) for field in _locked_fields(fields)}


def _locked_fields(fields: dict[str, tuple[str, ...]]) -> dict[str, str]:
    """Return the stored fields that a defined environment variable sets, with its name."""
    defined = get_settings().model_fields_set
    return {
        field: env.upper() for env, stored in fields.items() if env in defined for field in stored
    }


def oidc_locked_fields() -> dict[str, str]:
    """Return the OIDC fields locked by an environment variable, with the variable name."""
    return _locked_fields(_OIDC_ENV_FIELDS)


def mail_locked_fields() -> dict[str, str]:
    """Return the mail connector fields locked by an environment variable, with its name."""
    return _locked_fields(_MAIL_ENV_FIELDS)


def oidc_env_values() -> dict[str, Any]:
    """Return the OIDC fields locked by an environment variable, with their value."""
    return _env_values(_seed_from_env(), _OIDC_ENV_FIELDS)


def mail_env_values() -> dict[str, Any]:
    """Return the mail connector fields locked by an environment variable, with their value."""
    return _env_values(_seed_mail_from_env(), _MAIL_ENV_FIELDS)


def _align_with_env(config: OidcSettings | MailSettings, env: dict[str, Any]) -> bool:
    """Give ``config`` the values of the environment; return True when one changed."""
    changed = False
    for field, value in env.items():
        if getattr(config, field) != value:
            setattr(config, field, value)
            changed = True
    return changed


def _refuse_locked_changes(
    payload: OidcSettingsUpdate | MailSettingsUpdate, env: dict[str, Any], secret: str
) -> None:
    """Refuse an update that changes a field an environment variable defines."""
    for field, value in env.items():
        sent = getattr(payload, field)
        if field == secret:
            changed = bool(sent)
        else:
            changed = sent != value
        if changed:
            raise BadRequestException(f"{field} is set by an environment variable")


async def get_oidc_settings(session: AsyncSession) -> OidcSettings:
    """Return the OIDC settings singleton, the environment variables winning."""
    config = await session.get(OidcSettings, OIDC_SETTINGS_ID)
    if config is None:
        config = _seed_from_env()
        session.add(config)
        await session.commit()
        await session.refresh(config)
        logger.info("OIDC settings initialised from environment variables")
    elif _align_with_env(config, oidc_env_values()):
        config.updated_at = datetime.now(UTC)
        session.add(config)
        await session.commit()
        await session.refresh(config)
        oidc.reset_discovery_cache()
        logger.info("OIDC settings aligned with the environment variables")
    return config


async def update_oidc_settings(session: AsyncSession, payload: OidcSettingsUpdate) -> OidcSettings:
    """Apply an update to the OIDC settings and persist it.

    The client secret is preserved when the payload omits it (write-only field).
    Changing the issuer invalidates the cached discovery document. A field set
    by an environment variable cannot be changed.
    """
    config = await get_oidc_settings(session)
    _refuse_locked_changes(payload, oidc_env_values(), _OIDC_SECRET)
    _validate(payload)

    previous_issuer = config.issuer
    data = payload.model_dump(exclude={"client_secret"})
    for key, value in data.items():
        setattr(config, key, value)

    if payload.client_secret:
        config.client_secret = payload.client_secret

    config.updated_at = datetime.now(UTC)
    session.add(config)
    await session.commit()
    await session.refresh(config)

    if config.issuer != previous_issuer:
        oidc.reset_discovery_cache()
    logger.info("OIDC settings updated (enabled=%s)", config.enabled)
    return config


# ── Mail connector ───────────────────────────────────────────────────────────


async def get_mail_settings(session: AsyncSession) -> MailSettings:
    """Return the mail settings singleton, the environment variables winning."""
    config = await session.get(MailSettings, MAIL_SETTINGS_ID)
    if config is None:
        config = _seed_mail_from_env()
        session.add(config)
        await session.commit()
        await session.refresh(config)
        logger.info("Mail settings initialised from environment variables")
    elif _align_with_env(config, mail_env_values()):
        config.updated_at = datetime.now(UTC)
        session.add(config)
        await session.commit()
        await session.refresh(config)
        logger.info("Mail settings aligned with the environment variables")
    return config


async def update_mail_settings(session: AsyncSession, payload: MailSettingsUpdate) -> MailSettings:
    """Apply an update to the mail connector and persist it.

    The password is preserved when the payload omits it (write-only field). A
    field set by an environment variable cannot be changed.
    """
    config = await get_mail_settings(session)
    _refuse_locked_changes(payload, mail_env_values(), _MAIL_SECRET)
    _validate_mail(payload)

    data = payload.model_dump(exclude={"password"})
    for key, value in data.items():
        setattr(config, key, value)

    if payload.password:
        config.password = payload.password

    config.updated_at = datetime.now(UTC)
    session.add(config)
    await session.commit()
    await session.refresh(config)
    logger.info("Mail settings updated (enabled=%s host=%s)", config.enabled, config.host)
    return config


# ── Internal helpers ─────────────────────────────────────────────────────────


def _validate_mail(payload: MailSettingsUpdate) -> None:
    """Reject mail configurations that cannot work once enabled."""
    if not payload.enabled:
        return
    if not payload.host:
        raise BadRequestException("An SMTP host is required when the mail connector is enabled")
    if not payload.from_address:
        raise BadRequestException("A sender address is required when the mail connector is enabled")
    if not 1 <= payload.port <= 65535:
        raise BadRequestException("The SMTP port must be between 1 and 65535")
    if payload.use_ssl and payload.use_tls:
        raise BadRequestException("Choose either implicit TLS (SSL) or STARTTLS, not both")


def _seed_mail_from_env() -> MailSettings:
    """Build the initial mail settings row from environment-backed settings."""
    return MailSettings(
        id=MAIL_SETTINGS_ID,
        enabled=get_settings().smtp_enabled,
        host=get_settings().smtp_host,
        port=get_settings().smtp_port,
        username=get_settings().smtp_username,
        password=get_settings().smtp_password.get_secret_value(),
        use_tls=get_settings().smtp_security == "starttls",
        use_ssl=get_settings().smtp_security == "tls",
        from_address=get_settings().smtp_from,
        recipients=get_settings().smtp_recipients,
        notify_auth_events=get_settings().smtp_notify_auth_events,
        notify_audit_events=get_settings().smtp_notify_audit_events,
    )


def _validate(payload: OidcSettingsUpdate) -> None:
    """Reject configurations that cannot work once enabled."""
    if payload.enabled and not (payload.issuer and payload.client_id):
        raise BadRequestException("Issuer and Client ID are required when OIDC is enabled")


def _seed_from_env() -> OidcSettings:
    """Build the initial OIDC settings row from environment-backed settings."""
    return OidcSettings(
        id=OIDC_SETTINGS_ID,
        enabled=get_settings().oidc_enabled,
        issuer=get_settings().oidc_issuer,
        client_id=get_settings().oidc_client_id,
        client_secret=get_settings().oidc_client_secret.get_secret_value(),
        redirect_uri=get_settings().oidc_redirect_uri,
        post_logout_redirect_uri=get_settings().oidc_post_logout_redirect_uri,
        scope=get_settings().oidc_scope,
        oidc_only=get_settings().oidc_only,
        admin_group_claim=get_settings().oidc_admin_group_claim,
        admin_group=get_settings().oidc_admin_group,
        manager_group_claim=get_settings().oidc_manager_group_claim,
        manager_group=get_settings().oidc_manager_group,
        restrict_to_groups=get_settings().oidc_restrict_to_groups,
    )
