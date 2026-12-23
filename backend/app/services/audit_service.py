"""Audit service: append-only trail of security-relevant actions.

Every write goes through :func:`record`, which persists the entry, hands it to
the mail connector for notification and, when :func:`configure_syslog` set an
address, queues it for syslog as one JSON line: a thread of its own sends it, so
a slow or unreachable receiver never blocks a request. The trail is never updated: the only way an
entry leaves the table is :func:`purge`, applied on startup when a retention
window is configured.

Recording must never break the action it describes. A failure to write the entry
(or to notify) is logged and swallowed — losing an audit line is bad, but failing
a mailbox deletion *after* it happened, because the trail could not be written,
is worse and leaves the client with a wrong answer.
"""

import json
import logging
import queue
import socket
import ssl
from datetime import UTC, datetime, timedelta
from logging.handlers import QueueHandler, QueueListener, SysLogHandler
from pathlib import Path
from socket import socket as Socket
from urllib.parse import urlsplit

from sqlalchemy import func, or_
from sqlmodel import col, select
from sqlmodel.ext.asyncio.session import AsyncSession

from ..models.audit_models import AuditCategory, AuditLog, AuditStatus
from ..services import mail_service, settings_service

logger = logging.getLogger(__name__)

#: Cap on a page of entries, so a client cannot ask for the whole table at once.
MAX_PAGE_SIZE = 200

# Audit entries sent to syslog, when an address is configured. Not propagated:
# the application log already says what failed, the trail goes to syslog only.
_syslog = logging.getLogger("mailserver_ui.audit")
_syslog.propagate = False
_syslog.setLevel(logging.INFO)


#: Seconds a syslog connection may block the sending thread (connect, handshake, send).
SYSLOG_TIMEOUT = 5.0
#: Entries waiting for the syslog thread. Beyond, an entry is dropped from the
#: export only (it stays in the database): memory stays bounded while the
#: receiver is down.
SYSLOG_QUEUE_SIZE = 10_000

# The thread that sends the queued entries, while an address is configured.
_listener: QueueListener | None = None


class _DroppingQueueHandler(QueueHandler):
    """Queue a record without waiting; a full queue drops it with a warning."""

    def enqueue(self, record: logging.LogRecord) -> None:
        """Put ``record`` on the queue, or drop it when the queue is full."""
        try:
            self.queue.put_nowait(record)
        except queue.Full:
            logger.warning("Syslog queue full: audit entry not exported (kept in the database)")


class TLSSysLogHandler(SysLogHandler):
    """Syslog over TLS (RFC 5425): the certificate and host name are verified.

    Each message is framed with its octet count, as RFC 5425 requires. A broken
    connection is dropped and opened again on the next message.
    """

    # Not declared by the stdlib stubs: the plain socket, then its TLS wrapper.
    socket: Socket | None

    def __init__(self, address: tuple[str, int], context: ssl.SSLContext) -> None:
        """Connect to ``address`` and verify its certificate with ``context``."""
        # Set before the parent constructor, which already connects.
        self._context = context
        super().__init__(
            address=address,
            facility=SysLogHandler.LOG_AUTHPRIV,
            socktype=socket.SOCK_STREAM,
            timeout=SYSLOG_TIMEOUT,
        )

    def createSocket(self) -> None:  # noqa: N802 — overrides the stdlib name
        """Connect as the parent does, then run the TLS handshake."""
        super().createSocket()
        plain, self.socket = self.socket, None
        if plain is None:
            return
        try:
            self.socket = self._context.wrap_socket(plain, server_hostname=self.address[0])
        except OSError:
            plain.close()
            raise

    def emit(self, record: logging.LogRecord) -> None:
        """Send ``record`` framed by its octet count, reconnecting if needed."""
        try:
            priority = self.encodePriority(self.facility, self.mapPriority(record.levelname))
            message = f"<{priority}>{self.format(record)}".encode()
            if not self.socket:
                self.createSocket()
            if self.socket is None:
                raise ConnectionError(f"No syslog connection to {self.address}")
            self.socket.sendall(b"%d %b" % (len(message), message))
        except Exception:  # noqa: BLE001 — logging must not raise; handleError reports it
            if self.socket:
                self.socket.close()
                self.socket = None
            self.handleError(record)


def _syslog_handler(address: str, ca_file: Path | None = None) -> SysLogHandler:
    """Build the handler of ``udp://``, ``tcp://``, ``tls://host:port`` or a socket path.

    ``ca_file`` trusts a private authority for ``tls://``; unset, the system store.
    """
    if address.startswith("/"):
        return SysLogHandler(address=address, facility=SysLogHandler.LOG_AUTHPRIV)
    url = urlsplit(address)
    if url.scheme not in ("udp", "tcp", "tls") or not url.hostname:
        raise ValueError(f"Invalid AUDIT_SYSLOG_ADDRESS {address!r}")
    if url.scheme == "tls":
        context = ssl.create_default_context(cafile=ca_file)
        context.minimum_version = ssl.TLSVersion.TLSv1_2
        return TLSSysLogHandler((url.hostname, url.port or 6514), context)
    kind = socket.SOCK_DGRAM if url.scheme == "udp" else socket.SOCK_STREAM
    return SysLogHandler(
        address=(url.hostname, url.port or 514),
        facility=SysLogHandler.LOG_AUTHPRIV,
        socktype=kind,
        timeout=SYSLOG_TIMEOUT,
    )


def configure_syslog(address: str, ca_file: Path | None = None) -> None:
    """Send every audit entry recorded from now on to ``address`` (empty: stop).

    ``ca_file`` is the authority that signs the certificate of a ``tls://``
    receiver, when the system store does not. An unreachable or invalid address,
    or a certificate that fails verification, is logged and leaves the trail in
    the database only: exporting the trail must not stop the application.

    Stopping sends the entries still queued first. This call connects, so it
    blocks: call it at startup or shutdown, off the event loop.
    """
    global _listener
    for queued in list(_syslog.handlers):
        _syslog.removeHandler(queued)
    if _listener is not None:
        _listener.stop()
        for handler in _listener.handlers:
            handler.close()
        _listener = None
    if not address:
        return
    try:
        handler = _syslog_handler(address, ca_file)
    except (OSError, ValueError) as exc:
        logger.error("Audit entries are not sent to syslog: %s", exc)
        return
    handler.setFormatter(logging.Formatter("mailserver-ui-audit: %(message)s"))
    entries: queue.Queue[logging.LogRecord] = queue.Queue(SYSLOG_QUEUE_SIZE)
    _listener = QueueListener(entries, handler)
    _listener.start()
    _syslog.addHandler(_DroppingQueueHandler(entries))
    logger.info("Audit entries are also sent to syslog at %s", address)


def _send_to_syslog(entry: AuditLog) -> None:
    """Queue ``entry`` for syslog as one JSON object, a failure as a warning."""
    if not _syslog.handlers:
        return
    # JSON escapes the line breaks a user-supplied value could carry, so one
    # entry stays one syslog line.
    line = json.dumps(
        {
            "time": entry.created_at.isoformat(),
            "category": entry.category,
            "action": entry.action,
            "actor": entry.actor,
            "target": entry.target,
            "status": entry.status,
            "ip": entry.ip,
            "detail": entry.detail,
        },
        ensure_ascii=False,
    )
    _syslog.log(logging.WARNING if entry.status == "failure" else logging.INFO, line)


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
        target=target[:255],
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

    _send_to_syslog(entry)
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
