"""SMTP connector (``app.services.mail_service``).

A notification never fails the audited action; the test message reports its
failure, since diagnosing the configuration is its purpose.
"""

import asyncio
import smtplib
from email.message import EmailMessage

import pytest

from app.models.audit_models import AuditLog
from app.models.mail_models import MailSettings
from app.services import mail_service

pytestmark = pytest.mark.anyio

CONFIG = MailSettings(
    enabled=True,
    host="smtp.example",
    port=587,
    username="mailer",
    password="smtp-pass-value",
    from_address="ui@example.com",
    recipients="ops@example.com",
    notify_auth_events=True,
)


class _Smtp:
    """Fake SMTP client: records the messages, or refuses the connection."""

    sent: list[EmailMessage] = []
    refuse = False

    def __init__(self, host: str, port: int, timeout: float) -> None:
        if self.refuse:
            raise ConnectionRefusedError(host)

    def __enter__(self) -> _Smtp:
        return self

    def __exit__(self, *exc: object) -> None:
        return None

    def starttls(self, context: object) -> None:
        return None

    def login(self, username: str, password: str) -> None:
        return None

    def send_message(self, message: EmailMessage) -> None:
        self.sent.append(message)


@pytest.fixture
def smtp(monkeypatch: pytest.MonkeyPatch) -> type[_Smtp]:
    """Replace the SMTP client with :class:`_Smtp`, reset for the test."""
    monkeypatch.setattr(_Smtp, "sent", [])
    monkeypatch.setattr(_Smtp, "refuse", False)
    monkeypatch.setattr(smtplib, "SMTP", _Smtp)
    return _Smtp


async def _drain() -> None:
    """Let the notification tasks started by the test finish."""
    while mail_service._BACKGROUND_TASKS:
        await asyncio.gather(*mail_service._BACKGROUND_TASKS)


async def test_a_notification_carries_the_event_but_no_secret(smtp: type[_Smtp]) -> None:
    mail_service.notify(CONFIG, AuditLog(category="auth", action="auth.login", actor="alice"))
    await _drain()

    (message,) = smtp.sent
    assert message["To"] == "ops@example.com"
    assert "auth.login" in message.get_content()
    assert CONFIG.password not in message.as_string()


async def test_an_unreachable_server_fails_the_test_message_only(smtp: type[_Smtp]) -> None:
    smtp.refuse = True

    mail_service.notify(CONFIG, AuditLog(category="auth", action="auth.login"))
    await _drain()
    with pytest.raises(mail_service.MailError):
        await mail_service.send(CONFIG, ["ops@example.com"], "Test", "Test")


def test_only_the_chosen_events_are_notified() -> None:
    auth_only = CONFIG.model_copy(update={"notify_audit_events": False})

    assert mail_service.wants(auth_only, AuditLog(category="auth", action="auth.logout"))
    assert not mail_service.wants(auth_only, AuditLog(category="user", action="user.create"))
    assert not mail_service.wants(
        CONFIG.model_copy(update={"enabled": False}),
        AuditLog(category="auth", action="auth.login"),
    )
