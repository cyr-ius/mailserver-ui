"""API schemas for docker-mailserver mailbox management.

Mailboxes are not stored in the application database: they live in the
docker-mailserver flat files shared with the mailserver container through a
common volume:

* ``postfix-accounts.cf`` — one ``email|{scheme}hash`` line per account;
* ``postfix-virtual.cf``  — one ``alias target`` line per alias mapping;
* ``dovecot-quotas.cf``   — one ``email:quota`` line per quota-limited account;
* ``<email>.dovecot.sieve`` — the account's personal Sieve filter, if any.

These Pydantic schemas describe the request/response shapes only; persistence is
handled by :mod:`app.services.mailbox_service`.
"""

from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, EmailStr, Field

from .password_policy import StrongPassword

# A Dovecot quota, e.g. ``5G`` or ``512M``. Units: K/M/G/T (binary suffixes).
QuotaStr = Annotated[str, Field(pattern=r"^\d+[KMGT]$")]


class Mailbox(BaseModel):
    """A single mail account, as exposed by the API (never the password hash)."""

    email: EmailStr
    domain: str
    quota: str | None = None


class MailboxCreate(BaseModel):
    """Request schema for creating a mailbox."""

    email: EmailStr
    password: StrongPassword
    quota: QuotaStr | None = None


class MailboxPasswordUpdate(BaseModel):
    """Request schema for resetting a mailbox password."""

    new_password: StrongPassword


class QuotaUpdate(BaseModel):
    """Request schema for setting or clearing a mailbox quota.

    A ``null`` (or omitted) value clears any existing quota limit.
    """

    quota: QuotaStr | None = None


class MailboxUsage(BaseModel):
    """How much disk one mail account actually occupies, as Dovecot sees it.

    ``quota`` in :class:`Mailbox` is the *configured limit*; this is the storage
    really consumed, reported by ``doveadm quota get``.
    """

    email: str
    # Bytes currently stored in the maildir.
    used_bytes: int = 0
    # The account's storage limit in bytes, or ``None`` when unlimited.
    limit_bytes: int | None = None
    # Percentage of the limit consumed, or ``None`` when unlimited.
    percent: int | None = None
    # Messages currently stored in the maildir.
    message_count: int = 0


class MailboxUsageSummary(BaseModel):
    """Disk usage of every mail account plus the totals across all of them."""

    mailboxes: list[MailboxUsage] = Field(default_factory=list)
    total_used_bytes: int = 0
    # Sum of the configured limits; ``None`` as soon as one account is unlimited.
    total_limit_bytes: int | None = None


class MailboxFeatures(BaseModel):
    """The mailserver toggles that decide what mailbox management can achieve.

    Mailbox managers are not administrators, so they cannot read the mailserver
    environment: the toggles bearing on their own page are surfaced here instead.
    """

    # False when ``ENABLE_QUOTAS=0``: a quota is stored in ``dovecot-quotas.cf``
    # but Dovecot never enforces it.
    quotas_enabled: bool = False
    # True when ``MAILBOX_CONTENT_ENABLED`` lets administrators read the messages.
    content_enabled: bool = False


class MailboxFolder(BaseModel):
    """One folder of a mail account."""

    name: str
    message_count: int
    unseen_count: int
    size_bytes: int


class MailboxMessageSummary(BaseModel):
    """One message in the list of a folder."""

    uid: int
    received_at: datetime | None
    size_bytes: int
    seen: bool
    sender: str
    subject: str


class MailboxMessagePage(BaseModel):
    """One page of the messages of a folder, the latest received first."""

    # Messages in the whole folder.
    total: int
    messages: list[MailboxMessageSummary] = Field(default_factory=list)


class MailboxAttachment(BaseModel):
    """A file attached to a message; its content is never served."""

    name: str
    content_type: str


class MailboxMessage(BaseModel):
    """One message, reduced to plain text."""

    uid: int
    received_at: datetime | None
    sender: str
    recipients: str
    subject: str
    body: str
    attachments: list[MailboxAttachment] = Field(default_factory=list)
    # True when the message was too large to be read whole.
    truncated: bool = False


class Alias(BaseModel):
    """An alias address that forwards to a mailbox."""

    alias: EmailStr


class AliasCreate(BaseModel):
    """Request schema for adding an alias to a mailbox."""

    alias: EmailStr


class MailboxSieveScript(BaseModel):
    """The personal Sieve filter of one account (``<email>.dovecot.sieve``).

    docker-mailserver compiles the script into the account's maildir when it
    starts, so an edit only reaches Dovecot after the container restarts —
    unless the user uploads it themselves over ManageSieve.
    """

    email: str
    content: str = ""
    # False when the account has no personal script yet.
    configured: bool = False
    restart_required: bool = True


class MailboxSieveScriptUpdate(BaseModel):
    """Request schema replacing the personal Sieve filter of an account."""

    content: str = Field(default="", max_length=65536)
