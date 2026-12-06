"""Audit service: append-only trail of security-relevant actions.

Every write goes through :func:`record`, which persists the entry and hands it to
the mail connector for notification. The trail is never updated: the only way an
entry leaves the table is :func:`purge`, applied on startup when a retention
window is configured.

Recording must never break the action it describes. A failure to write the entry
(or to notify) is logged and swallowed — losing an audit line is bad, but failing
a mailbox deletion *after* it happened, because the trail could not be written,
is worse and leaves the client with a wrong answer.
"""

import logging
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, or_
from sqlmodel import col, select
from sqlmodel.ext.asyncio.session import AsyncSession

from ..models.audit_models import AuditCategory, AuditLog, AuditStatus
from ..services import mail_service, settings_service

logger = logging.getLogger(__name__)

#: Cap on a page of entries, so a client cannot ask for the whole table at once.
MAX_PAGE_SIZE = 200


async def record(
    session: AsyncSession,
    *,
    category: AuditCategory,
    action: str,
    actor: str = "anonymous",
    target: str = "",
    status: AuditStatus = "success",
    detail: str = "",
    ip: str | None = None,
) -> None:
    """Append one entry to the audit trail and notify the mail connector.

    ``detail`` is free-form context (what changed, why it was rejected). It must
    never carry a secret: record the fact, not the value. ``ip`` is the client
    address, resolved by the caller (the service knows nothing of HTTP).
    """
    entry = AuditLog(
        actor=actor or "anonymous",
        category=category,
        action=action,
        target=target,
        status=status,
        detail=detail[:2000],
        ip=ip or "",
    )
    try:
        session.add(entry)
        await session.commit()
        await session.refresh(entry)
    except Exception as exc:  # noqa: BLE001 — the audited action already happened
        await session.rollback()
        logger.error("Failed to record audit entry %s: %s", action, exc)
        return

    try:
        # Detached snapshot: the notification is sent in the background, long
        # after this request's session is closed.
        config = await settings_service.get_mail_settings(session)
        mail_service.notify(config.model_copy(), entry)
    except Exception as exc:  # noqa: BLE001 — notification is best-effort
        logger.error("Failed to dispatch audit notification for %s: %s", action, exc)


# ── Queries ──────────────────────────────────────────────────────────────────


# Columns the audit list can be sorted on, by the name the API exposes. A fixed
# map keeps the client from ordering on an arbitrary column.
SORT_COLUMNS = {
    "time": AuditLog.created_at,
    "actor": AuditLog.actor,
    "action": AuditLog.action,
    "target": AuditLog.target,
    "status": AuditLog.status,
    "ip": AuditLog.ip,
}

# Fields the free-text search looks into.
_SEARCH_COLUMNS = (AuditLog.actor, AuditLog.action, AuditLog.target, AuditLog.detail, AuditLog.ip)


def _like_pattern(text: str) -> str:
    """Return a LIKE pattern matching ``text`` anywhere, its wildcards taken literally."""
    escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


async def list_entries(
    session: AsyncSession,
    *,
    actor: str = "",
    action: str = "",
    category: str = "",
    status: str = "",
    search: str = "",
    sort: str = "time",
    descending: bool = True,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[AuditLog], int]:
    """Return a page of entries, plus the total matching the filters.

    ``search`` matches the actor, action, target, detail or address, case
    ignored. ``sort`` names a key of :data:`SORT_COLUMNS`; an unknown name sorts
    by time. Entries are newest first by default, and ties keep that order.
    """
    filters = []
    if search.strip():
        pattern = _like_pattern(search.strip())
        filters.append(
            or_(*(col(column).ilike(pattern, escape="\\") for column in _SEARCH_COLUMNS))
        )
    if actor:
        filters.append(col(AuditLog.actor) == actor)
    if action:
        filters.append(col(AuditLog.action) == action)
    if category:
        filters.append(col(AuditLog.category) == category)
    if status:
        filters.append(col(AuditLog.status) == status)

    total_statement = select(func.count()).select_from(AuditLog)
    page_statement = select(AuditLog)
    for condition in filters:
        total_statement = total_statement.where(condition)
        page_statement = page_statement.where(condition)

    sort_column = col(SORT_COLUMNS.get(sort, AuditLog.created_at))
    sort_order = sort_column.desc() if descending else sort_column.asc()

    total_result = await session.exec(total_statement)
    total = total_result.one()
    entries_result = await session.exec(
        page_statement.order_by(
            sort_order,
            col(AuditLog.created_at).desc(),
            col(AuditLog.id).desc(),
        )
        .offset(max(offset, 0))
        .limit(min(max(limit, 1), MAX_PAGE_SIZE))
    )
    entries = entries_result.all()
    return list(entries), int(total)


async def purge(session: AsyncSession, retention_days: int, max_events: int = 0) -> int:
    """Delete the entries older than ``retention_days`` and those beyond ``max_events``.

    ``0`` disables either limit. The most recent entries are the ones kept.
    """
    stale: list[AuditLog] = []
    if retention_days > 0:
        cutoff = datetime.now(UTC) - timedelta(days=retention_days)
        result = await session.exec(select(AuditLog).where(col(AuditLog.created_at) < cutoff))
        stale.extend(result.all())
    if max_events > 0:
        result = await session.exec(
            select(AuditLog)
            .order_by(col(AuditLog.created_at).desc(), col(AuditLog.id).desc())
            .offset(max_events)
        )
        expired = {entry.id for entry in stale}
        stale.extend(entry for entry in result.all() if entry.id not in expired)
    for entry in stale:
        await session.delete(entry)
    await session.commit()
    if stale:
        logger.info(
            "Purged %d audit entries (retention %d days, at most %d entries)",
            len(stale),
            retention_days,
            max_events,
        )
    return len(stale)
