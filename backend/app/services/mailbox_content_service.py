"""Read-only view of the messages stored in a mailbox.

Everything goes through ``doveadm`` inside the mailserver container. Reading a
message this way does not mark it as seen: its owner cannot be misled by a
change of state. Nothing is ever written.

Messages come from strangers, so nothing in them is trusted: sizes are bounded,
broken headers and encodings are tolerated, and a message is only ever returned
as plain text, never as HTML.
"""

import json
import logging
import re
from datetime import UTC, datetime
from email import message_from_bytes
from email.errors import HeaderParseError
from email.header import Header, decode_header, make_header
from email.message import Message
from html.parser import HTMLParser

from ..config import get_settings
from ..exceptions import BadGatewayException, NotFoundException
from ..models.mailbox_models import (
    MailboxAttachment,
    MailboxFolder,
    MailboxMessage,
    MailboxMessagePage,
    MailboxMessageSummary,
)
from ..services import container, mailbox_service

logger = logging.getLogger(__name__)

# What is read of a listing, and of one message (attachments included).
_MAX_LISTING_BYTES = 8 * 1024 * 1024
_MAX_MESSAGE_BYTES = 1024 * 1024
# What is returned of a header, and of a body.
_MAX_HEADER_CHARS = 1000
_MAX_BODY_CHARS = 200_000
_MAX_ATTACHMENTS = 100

_LIST_FIELDS = "uid date.received.unixtime size.virtual flags hdr.from hdr.subject"
_BLANK_LINES_RE = re.compile(r"\n[ \t\r]*(?:\n[ \t\r]*)+")


# ── Public API ────────────────────────────────────────────────────────────────


def list_folders(email: str) -> list[MailboxFolder]:
    """Return the folders of a mail account, the inbox first."""
    return _folders(mailbox_service.existing_address(email))


def list_messages(email: str, folder: str, *, limit: int, offset: int) -> MailboxMessagePage:
    """Return one page of the messages of ``folder``, the latest received first."""
    address = mailbox_service.existing_address(email)
    total = _require_folder(address, folder).message_count
    # Sequence numbers run from 1 (the oldest) to ``total``.
    last = total - offset
    if last < 1:
        return MailboxMessagePage(total=total)
    first = max(1, last - limit + 1)
    rows = _doveadm_json(
        ["fetch", "-u", address, _LIST_FIELDS, "mailbox", folder, f"{first}:{last}"]
    )
    return MailboxMessagePage(total=total, messages=[_summary(row) for row in reversed(rows)])


def get_message(email: str, folder: str, uid: int) -> MailboxMessage:
    """Return one message as plain text, with the names of its attachments."""
    address = mailbox_service.existing_address(email)
    _require_folder(address, folder)
    output = container.read_command_output(
        ["doveadm", "fetch", "-u", address, "date.received.unixtime text"]
        + ["mailbox", folder, "uid", str(uid)],
        timeout=get_settings().mailserver_command_timeout,
        max_bytes=_MAX_MESSAGE_BYTES,
    )
    # "date.received.unixtime: 1798460269\ntext:\n<the raw message>"
    received, found, raw = output.partition(b"\ntext:\n")
    if not found:
        raise NotFoundException("Message", uid)
    try:
        message = message_from_bytes(raw)
        body, attachments = _content(message)
    except RecursionError as exc:  # Thousands of nested parts.
        raise BadGatewayException("This message is too deeply nested to be read") from exc
    return MailboxMessage(
        uid=uid,
        received_at=_timestamp(received.rpartition(b":")[2].decode("ascii", "replace")),
        sender=_decode(message["From"]),
        recipients=_decode(message["To"]),
        subject=_decode(message["Subject"]),
        body=body[:_MAX_BODY_CHARS],
        attachments=attachments[:_MAX_ATTACHMENTS],
        truncated=len(output) >= _MAX_MESSAGE_BYTES or len(body) > _MAX_BODY_CHARS,
    )


# ── doveadm ───────────────────────────────────────────────────────────────────


def _doveadm_json(args: list[str]) -> list[dict[str, str]]:
    """Run ``doveadm -f json <args…>`` and return its rows."""
    output = container.read_command_output(
        ["doveadm", "-f", "json", *args],
        timeout=get_settings().mailserver_command_timeout,
        max_bytes=_MAX_LISTING_BYTES,
    )
    try:
        # Headers are copied as they were received, in any encoding.
        rows: list[dict[str, str]] = json.loads(output.decode("utf-8", "replace"), strict=False)
    except ValueError as exc:
        logger.warning("doveadm %s returned no valid JSON", args[0])
        raise BadGatewayException("The mailserver could not read this mailbox") from exc
    return rows


def _folders(address: str) -> list[MailboxFolder]:
    """Return the folders of an existing account, the inbox first."""
    rows = _doveadm_json(["mailbox", "status", "-u", address, "messages unseen vsize", "*"])
    folders = [
        MailboxFolder(
            name=row["mailbox"],
            message_count=int(row["messages"]),
            unseen_count=int(row["unseen"]),
            size_bytes=int(row["vsize"]),
        )
        for row in rows
    ]
    return sorted(folders, key=lambda f: (f.name.upper() != "INBOX", f.name.lower()))


def _require_folder(address: str, name: str) -> MailboxFolder:
    """Return the folder called exactly ``name``.

    ``doveadm`` accepts wildcards in a folder name, so only a listed name may
    reach it.
    """
    for folder in _folders(address):
        if folder.name == name:
            return folder
    raise NotFoundException("Folder", name)


def _summary(row: dict[str, str]) -> MailboxMessageSummary:
    """Build the list entry of one fetched message."""
    return MailboxMessageSummary(
        uid=int(row["uid"]),
        received_at=_timestamp(row["date.received.unixtime"]),
        size_bytes=int(row["size.virtual"]),
        seen="\\Seen" in row["flags"].split(),
        sender=_decode(row["hdr.from"]),
        subject=_decode(row["hdr.subject"]),
    )


def _timestamp(value: str) -> datetime | None:
    """Return a Unix time as a date, or ``None`` when it is not one."""
    try:
        return datetime.fromtimestamp(int(value), UTC)
    except ValueError, OverflowError, OSError:
        return None


# ── Message parsing ───────────────────────────────────────────────────────────


def _decode(value: str | Header | None) -> str:
    """Return a header as one line of text, its RFC 2047 words decoded."""
    if value is None:
        return ""
    text = str(value)[: _MAX_HEADER_CHARS * 4]
    try:
        text = str(make_header(decode_header(text)))
    except HeaderParseError, LookupError, ValueError:
        pass  # A broken header is shown as it was received.
    return " ".join(text.split())[:_MAX_HEADER_CHARS]


def _content(message: Message) -> tuple[str, list[MailboxAttachment]]:
    """Return the text of a message and its attachments.

    The plain text part wins; an HTML-only message is reduced to its text.
    """
    plain: str | None = None
    html: str | None = None
    attachments: list[MailboxAttachment] = []
    for part in message.walk():
        if part.is_multipart():
            continue
        content_type = part.get_content_type()
        filename = part.get_filename()
        if (
            filename
            or part.get_content_disposition() == "attachment"
            or content_type not in ("text/plain", "text/html")
        ):
            attachments.append(
                MailboxAttachment(name=_decode(filename), content_type=content_type[:255])
            )
        elif content_type == "text/plain" and plain is None:
            plain = _text(part)
        elif content_type == "text/html" and html is None:
            html = _text(part)
    if plain is None or (html and not plain.strip()):
        plain = _html_to_text((html or "")[:_MAX_BODY_CHARS])
    return plain, attachments


def _text(part: Message) -> str:
    """Return the decoded text of a leaf part, whatever charset it claims."""
    payload = part.get_payload(decode=True)
    if not isinstance(payload, bytes):
        return ""
    try:
        return payload.decode(part.get_content_charset() or "utf-8", "replace")
    except LookupError, ValueError:
        return payload.decode("utf-8", "replace")


class _TextExtractor(HTMLParser):
    """Collect the visible text of an HTML document."""

    _HIDDEN = frozenset({"script", "style", "title"})
    _BLOCKS = frozenset({"br", "div", "h1", "h2", "h3", "h4", "h5", "h6", "li", "p", "tr"})

    def __init__(self) -> None:
        """Start with no text."""
        super().__init__(convert_charrefs=True)
        self.chunks: list[str] = []
        self._hidden_tag: str | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        """Skip what a browser does not show; start blocks on a new line."""
        if tag in self._HIDDEN:
            self._hidden_tag = tag
        elif tag in self._BLOCKS:
            self.chunks.append("\n")

    def handle_endtag(self, tag: str) -> None:
        """Show the text again after a hidden element."""
        if tag == self._hidden_tag:
            self._hidden_tag = None

    def handle_data(self, data: str) -> None:
        """Keep the visible text."""
        if self._hidden_tag is None:
            self.chunks.append(data)


def _html_to_text(html: str) -> str:
    """Return the visible text of an HTML body."""
    parser = _TextExtractor()
    parser.feed(html)
    parser.close()
    return _BLANK_LINES_RE.sub("\n\n", "".join(parser.chunks)).strip()
