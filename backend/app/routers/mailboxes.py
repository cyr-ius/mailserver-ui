"""Mailbox management endpoints (mailbox managers and administrators).

Manages docker-mailserver mail accounts (``postfix-accounts.cf``), their quotas
(``dovecot-quotas.cf``), their inbound aliases (``postfix-virtual.cf``) and their
personal Sieve filter (``<email>.dovecot.sieve``), stored in the shared config
volume. Every operation requires at least the ``mailbox_manager`` role.

Reading the messages themselves is for administrators only, and only when
``MAILBOX_CONTENT_ENABLED`` allows it.
"""

import logging
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, Response, status
from fastapi.concurrency import run_in_threadpool

from ..auth import SessionUser
from ..config import get_settings
from ..depends import (
    AuditDep,
    PageDep,
    PathText,
    QueryText,
    require_admin,
    require_mailbox_manager,
)
from ..exceptions import ForbiddenException
from ..models.mailbox_models import (
    Alias,
    AliasCreate,
    Mailbox,
    MailboxCreate,
    MailboxFeatures,
    MailboxFolder,
    MailboxMessage,
    MailboxMessagePage,
    MailboxPasswordUpdate,
    MailboxSieveScript,
    MailboxSieveScriptUpdate,
    MailboxUsageSummary,
    QuotaUpdate,
)
from ..services import mailbox_content_service, mailbox_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/mailboxes", tags=["mailboxes"])

ManagerDep = Annotated[SessionUser, Depends(require_mailbox_manager)]


def require_content_reader(
    response: Response,
    admin: Annotated[SessionUser, Depends(require_admin)],
) -> SessionUser:
    """Dependency enforcing an administrator, when reading messages is enabled.

    The answer is private mail: no browser nor proxy may keep a copy.
    """
    if not get_settings().mailbox_content_enabled:
        raise ForbiddenException("Reading mailbox content is disabled")
    response.headers["Cache-Control"] = "no-store"
    return admin


ContentReaderDep = Annotated[SessionUser, Depends(require_content_reader)]


# ── Accounts ──────────────────────────────────────────────────────────────────


@router.get("", response_model=list[Mailbox])
async def list_mailboxes(_manager: ManagerDep, page: PageDep) -> list[Mailbox]:
    """List the mail accounts (mailbox manager, paginated)."""
    return page.apply(await run_in_threadpool(mailbox_service.list_mailboxes))


@router.get("/features", response_model=MailboxFeatures)
async def get_features(_manager: ManagerDep) -> MailboxFeatures:
    """Report the mailserver toggles bearing on mailbox management (mailbox manager).

    Declared before ``/{email}`` so that "features" is not read as an address.
    """
    return await run_in_threadpool(mailbox_service.get_features)


@router.get("/usage", response_model=MailboxUsageSummary)
async def get_usage(_manager: ManagerDep) -> MailboxUsageSummary:
    """Report the disk each mail account really occupies (mailbox manager).

    Declared before ``/{email}`` so that "usage" is not read as an address.
    Unlike the ``quota`` field of a mailbox — the configured limit — this asks
    Dovecot what is actually stored, so it shells out to the container.
    """
    return await run_in_threadpool(mailbox_service.get_usage)


@router.post("", response_model=Mailbox, status_code=status.HTTP_201_CREATED)
async def create_mailbox(payload: MailboxCreate, _manager: ManagerDep, audit: AuditDep) -> Mailbox:
    """Create a new mail account, optionally with a quota (mailbox manager)."""
    result = await run_in_threadpool(
        mailbox_service.create_mailbox, str(payload.email), payload.password, payload.quota
    )
    await audit.record(
        "mailserver",
        "mailbox.create",
        target=result.email,
        detail=f"Quota: {result.quota or 'none'}",
    )
    return result


@router.patch("/{email}/password", response_model=Mailbox)
async def reset_password(
    email: PathText,
    payload: MailboxPasswordUpdate,
    _manager: ManagerDep,
    audit: AuditDep,
) -> Mailbox:
    """Reset the password of an existing mail account (mailbox manager)."""
    result = await run_in_threadpool(mailbox_service.set_password, email, payload.new_password)
    await audit.record("mailserver", "mailbox.password.reset", target=result.email)
    return result


@router.put("/{email}/quota", response_model=Mailbox)
async def set_quota(
    email: PathText, payload: QuotaUpdate, _manager: ManagerDep, audit: AuditDep
) -> Mailbox:
    """Set or clear the quota of a mail account (mailbox manager).

    An empty/omitted ``quota`` clears any existing limit.
    """
    result = await run_in_threadpool(mailbox_service.set_quota, email, payload.quota)
    await audit.record(
        "mailserver",
        "mailbox.quota.update",
        target=result.email,
        detail=f"Quota: {result.quota or 'none'}",
    )
    return result


@router.delete("/{email}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_mailbox(email: PathText, _manager: ManagerDep, audit: AuditDep) -> None:
    """Delete a mail account with its quota and inbound aliases (mailbox manager).

    The maildir is left on disk.
    """
    await run_in_threadpool(mailbox_service.delete_mailbox, email)
    await audit.record("mailserver", "mailbox.delete", target=email)


# ── Aliases ───────────────────────────────────────────────────────────────────


@router.get("/{email}/aliases", response_model=list[Alias])
async def list_aliases(email: PathText, _manager: ManagerDep, page: PageDep) -> list[Alias]:
    """List the aliases forwarding to a mail account (mailbox manager, paginated)."""
    return page.apply(await run_in_threadpool(mailbox_service.list_aliases_for, email))


@router.post("/{email}/aliases", response_model=Alias, status_code=status.HTTP_201_CREATED)
async def add_alias(
    email: PathText, payload: AliasCreate, _manager: ManagerDep, audit: AuditDep
) -> Alias:
    """Add an alias forwarding to a mail account (mailbox manager)."""
    result = await run_in_threadpool(mailbox_service.add_alias, email, str(payload.alias))
    await audit.record(
        "mailserver", "mailbox.alias.create", target=email, detail=f"Alias: {result.alias}"
    )
    return result


@router.delete("/{email}/aliases/{alias}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_alias(
    email: PathText, alias: PathText, _manager: ManagerDep, audit: AuditDep
) -> None:
    """Remove an alias forwarding to a mail account (mailbox manager)."""
    await run_in_threadpool(mailbox_service.delete_alias, email, alias)
    await audit.record("mailserver", "mailbox.alias.delete", target=email, detail=f"Alias: {alias}")


# ── Personal Sieve filter ─────────────────────────────────────────────────────


@router.get("/{email}/sieve", response_model=MailboxSieveScript)
async def get_sieve_script(email: PathText, _manager: ManagerDep) -> MailboxSieveScript:
    """Return the personal Sieve filter of a mail account (mailbox manager)."""
    return await run_in_threadpool(mailbox_service.get_sieve_script, email)


@router.put("/{email}/sieve", response_model=MailboxSieveScript)
async def set_sieve_script(
    email: PathText,
    payload: MailboxSieveScriptUpdate,
    _manager: ManagerDep,
    audit: AuditDep,
) -> MailboxSieveScript:
    """Replace the personal Sieve filter of a mail account (mailbox manager).

    An empty script removes the filter. It takes effect on the next restart.
    """
    result = await run_in_threadpool(mailbox_service.set_sieve_script, email, payload.content)
    await audit.record("mailserver", "mailbox.sieve.update", target=result.email)
    return result


@router.delete("/{email}/sieve", status_code=status.HTTP_204_NO_CONTENT)
async def delete_sieve_script(email: PathText, _manager: ManagerDep, audit: AuditDep) -> None:
    """Remove the personal Sieve filter of a mail account (mailbox manager)."""
    await run_in_threadpool(mailbox_service.delete_sieve_script, email)
    await audit.record("mailserver", "mailbox.sieve.delete", target=email)


# ── Content (read-only) ───────────────────────────────────────────────────────


@router.get("/{email}/folders", response_model=list[MailboxFolder])
async def list_folders(
    email: PathText, _reader: ContentReaderDep, page: PageDep
) -> list[MailboxFolder]:
    """List the folders of a mail account (admin only, when enabled)."""
    return page.apply(await run_in_threadpool(mailbox_content_service.list_folders, email))


@router.get("/{email}/messages", response_model=MailboxMessagePage)
async def list_messages(
    email: PathText,
    _reader: ContentReaderDep,
    audit: AuditDep,
    folder: QueryText = "INBOX",
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> MailboxMessagePage:
    """List the messages of a folder, the latest first (admin only, when enabled)."""
    result = await run_in_threadpool(
        mailbox_content_service.list_messages, email, folder, limit=limit, offset=offset
    )
    await audit.record(
        "mailserver", "mailbox.content.list", target=email, detail=f"Folder: {folder}"
    )
    return result


@router.get("/{email}/messages/{uid}", response_model=MailboxMessage)
async def get_message(
    email: PathText,
    uid: Annotated[int, Path(ge=1, le=2**32 - 1)],
    _reader: ContentReaderDep,
    audit: AuditDep,
    folder: QueryText = "INBOX",
) -> MailboxMessage:
    """Return one message as plain text (admin only, when enabled).

    The message is not marked as read.
    """
    result = await run_in_threadpool(mailbox_content_service.get_message, email, folder, uid)
    await audit.record(
        "mailserver",
        "mailbox.content.read",
        target=email,
        detail=f"Folder: {folder}, message: {uid}",
    )
    return result
