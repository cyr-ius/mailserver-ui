"""Mailserver configuration endpoints (admin only).

Exposes the parts of the docker-mailserver global configuration that live in the
shared config volume — SMTP relays, Postfix and Dovecot overrides, aliases,
global Sieve scripts, DKIM records, Rspamd overrides, SpamAssassin rules and
Postgrey whitelists — plus the read-only runtime views: the mail queue, the TLS
certificate, the DNS records to publish and the container's effective environment.

Every call shells out to ``docker exec`` and blocks, so it is offloaded to a
threadpool. All operations require the admin role. See
:mod:`app.services.mailserver_service`.
"""

import logging
from typing import Annotated

from fastapi import APIRouter, Depends, status
from fastapi.concurrency import run_in_threadpool
from sqlmodel.ext.asyncio.session import AsyncSession

from ..auth import SessionUser
from ..depends import AuditDep, PageDep, PathText, QueryText, get_session, require_admin
from ..models.mailserver_models import (
    DkimGenerateRequest,
    DkimKey,
    DkimMigrationResult,
    DkimMigrationStatus,
    DomainDnsRecords,
    DovecotConfig,
    DovecotConfigUpdate,
    DovecotMaster,
    DovecotMasterCreate,
    LdapConfig,
    LdapConfigUpdate,
    LdapScope,
    MailLog,
    MailserverEnvironment,
    MailStats,
    PostfixMasterOverride,
    PostfixMasterOverridesUpdate,
    PostfixOverride,
    PostfixOverridesUpdate,
    QueueActionResult,
    QueueSummary,
    RegexAlias,
    RegexAliasCreate,
    RelayExclusion,
    RelayExclusionCreate,
    RelayHost,
    RelayHostCreate,
    Restriction,
    RestrictionCreate,
    RestrictionKind,
    RspamdCommandsUpdate,
    RspamdOverrideFile,
    RspamdOverrideFileUpdate,
    RspamdOverrides,
    ServiceStatus,
    SieveScope,
    SieveScript,
    SieveScriptUpdate,
    SpamConfig,
    SpamConfigScope,
    SpamConfigUpdate,
    SystemAlias,
    SystemAliasCreate,
    TlsCertificate,
)
from ..models.pending_action_models import PendingActionsSummary
from ..services import mailserver_service, pending_action_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/mailserver", tags=["mailserver"])

AdminDep = Annotated[SessionUser, Depends(require_admin)]
SessionDep = Annotated[AsyncSession, Depends(get_session)]

# Human-readable label per spam-filtering scope, for the pending-actions list.
_SPAM_SCOPE_TITLES: dict[str, str] = {
    "rules": "SpamAssassin rules changed",
    "whitelist-clients": "Postgrey client whitelist changed",
    "whitelist-recipients": "Postgrey recipient whitelist changed",
    "amavis": "Amavis overrides changed",
}


# ── Container restart ─────────────────────────────────────────────────────────


@router.post("/restart", response_model=PendingActionsSummary, status_code=status.HTTP_200_OK)
async def restart_mailserver(
    _admin: AdminDep, session: SessionDep, audit: AuditDep
) -> PendingActionsSummary:
    """Restart the mailserver container and dismiss every pending action (admin only).

    Blocks until Docker reports the container running again, so a successful
    response means the restart has already happened, not just been requested.
    """
    await run_in_threadpool(mailserver_service.restart_container)
    await audit.record("mailserver", "mailserver.restart")
    await pending_action_service.clear_all(session)
    return await pending_action_service.summary(session)


# ── SMTP relays ───────────────────────────────────────────────────────────────


@router.get("/relays", response_model=list[RelayHost])
async def list_relays(_admin: AdminDep, page: PageDep) -> list[RelayHost]:
    """List the configured SMTP relays (admin only, passwords never returned)."""
    return page.apply(await run_in_threadpool(mailserver_service.list_relays))


@router.post("/relays", response_model=RelayHost, status_code=status.HTTP_201_CREATED)
async def create_relay(payload: RelayHostCreate, _admin: AdminDep, audit: AuditDep) -> RelayHost:
    """Add an SMTP relay for a sender domain (admin only)."""
    result = await run_in_threadpool(mailserver_service.create_relay, payload)
    await audit.record(
        "mailserver",
        "relay.create",
        target=result.sender,
        detail=f"Relay host: {result.host}:{result.port}",
    )
    return result


@router.delete("/relays/{sender}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_relay(sender: PathText, _admin: AdminDep, audit: AuditDep) -> None:
    """Remove an SMTP relay and its stored credentials (admin only)."""
    await run_in_threadpool(mailserver_service.delete_relay, sender)
    await audit.record("mailserver", "relay.delete", target=sender)


# ── Global relay exclusions ───────────────────────────────────────────────────


@router.get("/relay-exclusions", response_model=list[RelayExclusion])
async def list_relay_exclusions(_admin: AdminDep, page: PageDep) -> list[RelayExclusion]:
    """List the sender domains opted out of the global relay (admin only)."""
    return page.apply(await run_in_threadpool(mailserver_service.list_relay_exclusions))


@router.post(
    "/relay-exclusions",
    response_model=RelayExclusion,
    status_code=status.HTTP_201_CREATED,
)
async def create_relay_exclusion(
    payload: RelayExclusionCreate, _admin: AdminDep, audit: AuditDep
) -> RelayExclusion:
    """Opt a sender domain out of the global relay host (admin only)."""
    result = await run_in_threadpool(mailserver_service.create_relay_exclusion, payload.sender)
    await audit.record("mailserver", "relay_exclusion.create", target=result.sender)
    return result


@router.delete("/relay-exclusions/{sender}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_relay_exclusion(sender: PathText, _admin: AdminDep, audit: AuditDep) -> None:
    """Send a sender domain's mail through the global relay again (admin only)."""
    await run_in_threadpool(mailserver_service.delete_relay_exclusion, sender)
    await audit.record("mailserver", "relay_exclusion.delete", target=sender)


# ── Postfix overrides ─────────────────────────────────────────────────────────

# ``/postfix``, ``/postfix-master`` (and ``/services`` below) are not paginated on
# purpose: the overrides are a bounded configuration replaced as a whole by the
# PUT (the request lists are size-limited), and ``/services`` is the fixed set of
# docker-mailserver daemons. Their payload cannot grow with the number of
# mailboxes or domains, unlike the lists that carry ``PageDep``.


@router.get("/postfix", response_model=list[PostfixOverride])
async def get_postfix_overrides(_admin: AdminDep) -> list[PostfixOverride]:
    """Return the Postfix ``main.cf`` overrides (admin only)."""
    return await run_in_threadpool(mailserver_service.list_postfix_overrides)


@router.put("/postfix", response_model=list[PostfixOverride])
async def update_postfix_overrides(
    payload: PostfixOverridesUpdate,
    _admin: AdminDep,
    session: SessionDep,
    audit: AuditDep,
) -> list[PostfixOverride]:
    """Replace the full set of Postfix ``main.cf`` overrides (admin only)."""
    result = await run_in_threadpool(mailserver_service.set_postfix_overrides, payload.overrides)
    await audit.record(
        "mailserver",
        "postfix.update",
        target="main.cf",
        detail="Parameters: " + ", ".join(item.key for item in result),
    )
    await pending_action_service.mark_restart_required(
        session, key="postfix-main", title="Postfix overrides changed"
    )
    return result


@router.get("/postfix-master", response_model=list[PostfixMasterOverride])
async def get_postfix_master_overrides(_admin: AdminDep) -> list[PostfixMasterOverride]:
    """Return the Postfix ``master.cf`` service overrides (admin only)."""
    return await run_in_threadpool(mailserver_service.list_postfix_master_overrides)


@router.put("/postfix-master", response_model=list[PostfixMasterOverride])
async def update_postfix_master_overrides(
    payload: PostfixMasterOverridesUpdate,
    _admin: AdminDep,
    session: SessionDep,
    audit: AuditDep,
) -> list[PostfixMasterOverride]:
    """Replace the full set of Postfix ``master.cf`` overrides (admin only)."""
    result = await run_in_threadpool(
        mailserver_service.set_postfix_master_overrides, payload.overrides
    )
    await audit.record(
        "mailserver",
        "postfix.update",
        target="master.cf",
        detail="Parameters: " + ", ".join(item.key for item in result),
    )
    await pending_action_service.mark_restart_required(
        session, key="postfix-master", title="Postfix master overrides changed"
    )
    return result


# ── Dovecot configuration override ────────────────────────────────────────────


@router.get("/dovecot-config", response_model=DovecotConfig)
async def get_dovecot_config(_admin: AdminDep) -> DovecotConfig:
    """Return the raw ``dovecot.cf`` override (admin only)."""
    return await run_in_threadpool(mailserver_service.get_dovecot_config)


@router.put("/dovecot-config", response_model=DovecotConfig)
async def update_dovecot_config(
    payload: DovecotConfigUpdate, _admin: AdminDep, session: SessionDep, audit: AuditDep
) -> DovecotConfig:
    """Replace the ``dovecot.cf`` override; takes effect on restart (admin only)."""
    result = await run_in_threadpool(mailserver_service.set_dovecot_config, payload.content)
    await audit.record("mailserver", "dovecot.update", target="dovecot.cf")
    await pending_action_service.mark_restart_required(
        session, key="dovecot-config", title="Dovecot configuration changed"
    )
    return result


# ── System and regex aliases ──────────────────────────────────────────────────


@router.get("/system-aliases", response_model=list[SystemAlias])
async def list_system_aliases(_admin: AdminDep, page: PageDep) -> list[SystemAlias]:
    """List the local aliases appended to ``/etc/aliases`` (admin only)."""
    return page.apply(await run_in_threadpool(mailserver_service.list_system_aliases))


@router.post("/system-aliases", response_model=SystemAlias, status_code=status.HTTP_201_CREATED)
async def create_system_alias(
    payload: SystemAliasCreate, _admin: AdminDep, audit: AuditDep
) -> SystemAlias:
    """Add a local system alias such as ``root`` or ``abuse`` (admin only)."""
    result = await run_in_threadpool(
        mailserver_service.create_system_alias, payload.name, payload.targets
    )
    await audit.record(
        "mailserver",
        "system_alias.create",
        target=result.name,
        detail="Targets: " + ", ".join(result.targets),
    )
    return result


@router.delete("/system-aliases/{name}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_system_alias(name: PathText, _admin: AdminDep, audit: AuditDep) -> None:
    """Remove a local system alias (admin only)."""
    await run_in_threadpool(mailserver_service.delete_system_alias, name)
    await audit.record("mailserver", "system_alias.delete", target=name)


@router.get("/regex-aliases", response_model=list[RegexAlias])
async def list_regex_aliases(_admin: AdminDep, page: PageDep) -> list[RegexAlias]:
    """List the PCRE aliases of ``postfix-regexp.cf`` (admin only)."""
    return page.apply(await run_in_threadpool(mailserver_service.list_regex_aliases))


@router.post("/regex-aliases", response_model=RegexAlias, status_code=status.HTTP_201_CREATED)
async def create_regex_alias(
    payload: RegexAliasCreate, _admin: AdminDep, audit: AuditDep
) -> RegexAlias:
    """Add a PCRE alias matching addresses by regular expression (admin only)."""
    result = await run_in_threadpool(
        mailserver_service.create_regex_alias, payload.pattern, payload.targets
    )
    await audit.record(
        "mailserver",
        "regex_alias.create",
        target=result.pattern,
        detail="Targets: " + ", ".join(result.targets),
    )
    return result


@router.delete("/regex-aliases", status_code=status.HTTP_204_NO_CONTENT)
async def delete_regex_alias(pattern: QueryText, _admin: AdminDep, audit: AuditDep) -> None:
    """Remove a PCRE alias (admin only).

    The pattern travels as a query parameter: it contains slashes, so it cannot
    be a path segment.
    """
    await run_in_threadpool(mailserver_service.delete_regex_alias, pattern)
    await audit.record("mailserver", "regex_alias.delete", target=pattern)


# ── DKIM ──────────────────────────────────────────────────────────────────────


@router.get("/dkim", response_model=list[DkimKey])
async def list_dkim_keys(_admin: AdminDep, page: PageDep) -> list[DkimKey]:
    """Return the generated DKIM public records to publish in DNS (admin only)."""
    return page.apply(await run_in_threadpool(mailserver_service.list_dkim_keys))


# Not paginated: the answer holds only the keys this request generated, for its
# domain or for each configured domain, like the fixed-size lists above.
@router.post("/dkim", response_model=list[DkimKey], status_code=status.HTTP_201_CREATED)
async def generate_dkim(
    payload: DkimGenerateRequest, _admin: AdminDep, session: SessionDep, audit: AuditDep
) -> list[DkimKey]:
    """Generate DKIM keys inside the mailserver container (admin only)."""
    result, declared = await run_in_threadpool(mailserver_service.generate_dkim, payload)
    await audit.record(
        "mailserver",
        "dkim.generate",
        target=payload.domain or "all domains",
        detail=f"Selector: {payload.selector}, key size: {payload.key_size}",
    )
    if declared:
        await audit.record("mailserver", "dkim.declare", target=", ".join(declared))
        await pending_action_service.mark_restart_required(
            session, key="dkim-signing", title="DKIM signing domains added to Rspamd"
        )
    return result


@router.get("/dkim/migration", response_model=DkimMigrationStatus)
async def get_dkim_migration_status(_admin: AdminDep) -> DkimMigrationStatus:
    """Return the OpenDKIM domains Rspamd cannot see yet (admin only)."""
    candidates = await run_in_threadpool(mailserver_service.dkim_migration_candidates)
    return DkimMigrationStatus(candidates=candidates)


@router.post(
    "/dkim/migration",
    response_model=DkimMigrationResult,
    status_code=status.HTTP_201_CREATED,
)
async def migrate_dkim(
    _admin: AdminDep, session: SessionDep, audit: AuditDep
) -> DkimMigrationResult:
    """Migrate OpenDKIM-generated keys into Rspamd's layout (admin only)."""
    result = await run_in_threadpool(mailserver_service.migrate_dkim_to_rspamd)
    await audit.record("mailserver", "dkim.migrate", target=", ".join(result.migrated_domains))
    await pending_action_service.mark_restart_required(
        session, key="dkim-migration", title="DKIM keys migrated to Rspamd"
    )
    return result


# ── Send/receive restrictions ─────────────────────────────────────────────────


@router.get("/restrictions/{kind}", response_model=list[Restriction])
async def list_restrictions(
    kind: RestrictionKind, _admin: AdminDep, page: PageDep
) -> list[Restriction]:
    """List the send or receive restrictions (admin only)."""
    return page.apply(await run_in_threadpool(mailserver_service.list_restrictions, kind))


@router.post(
    "/restrictions/{kind}",
    response_model=Restriction,
    status_code=status.HTTP_201_CREATED,
)
async def add_restriction(
    kind: RestrictionKind, payload: RestrictionCreate, _admin: AdminDep, audit: AuditDep
) -> Restriction:
    """Restrict an address from sending or receiving (admin only)."""
    result = await run_in_threadpool(mailserver_service.add_restriction, kind, payload.address)
    await audit.record(
        "mailserver", "restriction.create", target=result.address, detail=f"Restriction: {kind}"
    )
    return result


@router.delete("/restrictions/{kind}/{address}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_restriction(
    kind: RestrictionKind, address: PathText, _admin: AdminDep, audit: AuditDep
) -> None:
    """Remove a send or receive restriction (admin only)."""
    await run_in_threadpool(mailserver_service.delete_restriction, kind, address)
    await audit.record(
        "mailserver", "restriction.delete", target=address, detail=f"Restriction: {kind}"
    )


# ── Global Sieve scripts ──────────────────────────────────────────────────────


@router.get("/sieve/{scope}", response_model=SieveScript)
async def get_sieve_script(scope: SieveScope, _admin: AdminDep) -> SieveScript:
    """Return the global Sieve script running before/after user scripts (admin only)."""
    return await run_in_threadpool(mailserver_service.get_sieve_script, scope)


@router.put("/sieve/{scope}", response_model=SieveScript)
async def update_sieve_script(
    scope: SieveScope,
    payload: SieveScriptUpdate,
    _admin: AdminDep,
    session: SessionDep,
    audit: AuditDep,
) -> SieveScript:
    """Replace a global Sieve script; takes effect on restart (admin only)."""
    result = await run_in_threadpool(mailserver_service.set_sieve_script, scope, payload.content)
    await audit.record(
        "mailserver", "sieve.update", target=scope, detail="Global Sieve script replaced"
    )
    await pending_action_service.mark_restart_required(
        session,
        key=f"sieve-{scope}",
        title=f"Global Sieve script ({scope}) changed",
    )
    return result


# ── Spam filter configuration files ───────────────────────────────────────────


@router.get("/spam/{scope}", response_model=SpamConfig)
async def get_spam_config(scope: SpamConfigScope, _admin: AdminDep) -> SpamConfig:
    """Return the SpamAssassin rules or a Postgrey whitelist (admin only)."""
    return await run_in_threadpool(mailserver_service.get_spam_config, scope)


@router.put("/spam/{scope}", response_model=SpamConfig)
async def update_spam_config(
    scope: SpamConfigScope,
    payload: SpamConfigUpdate,
    _admin: AdminDep,
    session: SessionDep,
    audit: AuditDep,
) -> SpamConfig:
    """Replace a spam-filtering file; takes effect on restart (admin only)."""
    result = await run_in_threadpool(mailserver_service.set_spam_config, scope, payload.content)
    await audit.record("mailserver", "spam.update", target=scope)
    await pending_action_service.mark_restart_required(
        session,
        key=f"spam-{scope}",
        title=_SPAM_SCOPE_TITLES.get(scope, f"Spam filter ({scope}) changed"),
    )
    return result


# ── Rspamd overrides ──────────────────────────────────────────────────────────


@router.get("/rspamd", response_model=RspamdOverrides)
async def get_rspamd_overrides(_admin: AdminDep) -> RspamdOverrides:
    """Return the directives of ``rspamd/custom-commands.conf`` (admin only)."""
    return await run_in_threadpool(mailserver_service.get_rspamd_overrides)


@router.put("/rspamd", response_model=RspamdOverrides)
async def update_rspamd_overrides(
    payload: RspamdCommandsUpdate, _admin: AdminDep, session: SessionDep, audit: AuditDep
) -> RspamdOverrides:
    """Replace the Rspamd custom commands; takes effect on restart (admin only)."""
    result = await run_in_threadpool(mailserver_service.set_rspamd_overrides, payload.commands)
    await audit.record("mailserver", "rspamd.update", target="custom-commands.conf")
    await pending_action_service.mark_restart_required(
        session, key="rspamd-commands", title="Rspamd custom commands changed"
    )
    return result


@router.put("/rspamd/override/{name}", response_model=RspamdOverrideFile)
async def update_rspamd_override_file(
    name: PathText,
    payload: RspamdOverrideFileUpdate,
    _admin: AdminDep,
    session: SessionDep,
    audit: AuditDep,
) -> RspamdOverrideFile:
    """Create or replace one file under ``rspamd/override.d/`` (admin only)."""
    result = await run_in_threadpool(
        mailserver_service.set_rspamd_override_file, name, payload.content
    )
    await audit.record("mailserver", "rspamd.update", target=name)
    await pending_action_service.mark_restart_required(
        session,
        key=f"rspamd-override-{name}",
        title=f"Rspamd override file '{name}' changed",
    )
    return result


@router.delete("/rspamd/override/{name}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_rspamd_override_file(
    name: PathText, _admin: AdminDep, session: SessionDep, audit: AuditDep
) -> None:
    """Delete one file under ``rspamd/override.d/`` (admin only)."""
    await run_in_threadpool(mailserver_service.delete_rspamd_override_file, name)
    await audit.record("mailserver", "rspamd.delete", target=name)
    await pending_action_service.mark_restart_required(
        session,
        key=f"rspamd-override-{name}",
        title=f"Rspamd override file '{name}' deleted",
    )


# ── LDAP provisioner maps ─────────────────────────────────────────────────────


@router.get("/ldap/{scope}", response_model=LdapConfig)
async def get_ldap_config(scope: LdapScope, _admin: AdminDep) -> LdapConfig:
    """Return one Postfix LDAP map, with the keys the environment overrides (admin only)."""
    return await run_in_threadpool(mailserver_service.get_ldap_config, scope)


@router.put("/ldap/{scope}", response_model=LdapConfig)
async def update_ldap_config(
    scope: LdapScope,
    payload: LdapConfigUpdate,
    _admin: AdminDep,
    session: SessionDep,
    audit: AuditDep,
) -> LdapConfig:
    """Replace one Postfix LDAP map; takes effect on restart (admin only)."""
    result = await run_in_threadpool(mailserver_service.set_ldap_config, scope, payload.content)
    await audit.record("mailserver", "ldap.update", target=scope)
    await pending_action_service.mark_restart_required(
        session, key=f"ldap-{scope}", title=f"LDAP {scope} map changed"
    )
    return result


# ── Postfix mail queue ────────────────────────────────────────────────────────


@router.get("/queue", response_model=QueueSummary)
async def get_queue(_admin: AdminDep) -> QueueSummary:
    """Return every message sitting in the Postfix queue (admin only)."""
    return await run_in_threadpool(mailserver_service.get_queue)


@router.post("/queue/flush", response_model=QueueActionResult, status_code=status.HTTP_200_OK)
async def flush_queue(_admin: AdminDep, audit: AuditDep) -> QueueActionResult:
    """Attempt delivery of every deferred message now (admin only)."""
    result = await run_in_threadpool(mailserver_service.flush_queue)
    await audit.record("mailserver", "queue.flush")
    return result


@router.delete("/queue", response_model=QueueActionResult, status_code=status.HTTP_200_OK)
async def delete_all_queued(_admin: AdminDep, audit: AuditDep) -> QueueActionResult:
    """Delete every message currently in the Postfix queue (admin only)."""
    result = await run_in_threadpool(mailserver_service.delete_all_queued)
    await audit.record("mailserver", "queue.delete", target="all messages")
    return result


@router.delete(
    "/queue/{queue_id}", response_model=QueueActionResult, status_code=status.HTTP_200_OK
)
async def delete_queued_message(
    queue_id: PathText, _admin: AdminDep, audit: AuditDep
) -> QueueActionResult:
    """Delete a single message from the Postfix queue (admin only)."""
    result = await run_in_threadpool(mailserver_service.delete_queued_message, queue_id)
    await audit.record("mailserver", "queue.delete", target=queue_id)
    return result


# ── TLS certificate, DNS records and environment (read-only) ──────────────────


@router.get("/tls", response_model=TlsCertificate)
async def get_tls_certificate(_admin: AdminDep) -> TlsCertificate:
    """Return the TLS certificate Postfix serves, with its expiry (admin only)."""
    return await run_in_threadpool(mailserver_service.get_tls_certificate)


@router.get("/dns", response_model=list[DomainDnsRecords])
async def list_dns_records(_admin: AdminDep, page: PageDep) -> list[DomainDnsRecords]:
    """Return the MX, SPF, DMARC and DKIM records to publish (admin only, paginated)."""
    return page.apply(await run_in_threadpool(mailserver_service.list_dns_records))


@router.get("/environment", response_model=MailserverEnvironment)
async def get_environment(_admin: AdminDep) -> MailserverEnvironment:
    """Return the mailserver's effective environment, set at startup (admin only)."""
    return await run_in_threadpool(mailserver_service.get_environment)


# ── Mail log (read-only) ──────────────────────────────────────────────────────


@router.get("/logs", response_model=MailLog)
async def get_mail_logs(_admin: AdminDep) -> MailLog:
    """Return the trailing lines of the mailserver mail log (admin only)."""
    return await run_in_threadpool(mailserver_service.get_mail_logs)


# ── Runtime health (read-only) ────────────────────────────────────────────────


@router.get("/services", response_model=list[ServiceStatus])
async def list_services(_admin: AdminDep) -> list[ServiceStatus]:
    """Report the state of every supervised process in the container (admin only)."""
    return await run_in_threadpool(mailserver_service.list_services)


@router.get("/stats", response_model=MailStats)
async def get_mail_stats(_admin: AdminDep) -> MailStats:
    """Count deliveries, rejections and bounces over the trailing window (admin only)."""
    return await run_in_threadpool(mailserver_service.get_mail_stats)


# ── Dovecot master accounts ───────────────────────────────────────────────────


@router.get("/dovecot-masters", response_model=list[DovecotMaster])
async def list_dovecot_masters(_admin: AdminDep, page: PageDep) -> list[DovecotMaster]:
    """List the Dovecot master accounts (admin only, no passwords)."""
    return page.apply(await run_in_threadpool(mailserver_service.list_dovecot_masters))


@router.post(
    "/dovecot-masters",
    response_model=DovecotMaster,
    status_code=status.HTTP_201_CREATED,
)
async def create_dovecot_master(
    payload: DovecotMasterCreate, _admin: AdminDep, audit: AuditDep
) -> DovecotMaster:
    """Add a Dovecot master account (admin only)."""
    result = await run_in_threadpool(
        mailserver_service.create_dovecot_master, payload.name, payload.password
    )
    await audit.record("mailserver", "dovecot_master.create", target=result.name)
    return result


@router.delete("/dovecot-masters/{name}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_dovecot_master(name: PathText, _admin: AdminDep, audit: AuditDep) -> None:
    """Remove a Dovecot master account (admin only)."""
    await run_in_threadpool(mailserver_service.delete_dovecot_master, name)
    await audit.record("mailserver", "dovecot_master.delete", target=name)
