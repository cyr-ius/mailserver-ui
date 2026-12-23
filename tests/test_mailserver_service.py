"""Mailserver configuration (``app.services.mailserver_service``).

Request size limits and pagination of its routes are tested in
``tests/test_mailserver.py``.
"""

from collections.abc import Callable
from functools import partial
from typing import Any

import pytest

from app.exceptions import BadRequestException, ConflictException
from app.models.mailserver_models import (
    PostfixMasterOverride,
    PostfixOverride,
    RelayHostCreate,
    RspamdCommand,
)
from app.services import mailserver_service

from .fake_container import install_config_store


@pytest.fixture
def files(monkeypatch: pytest.MonkeyPatch) -> dict[str, str]:
    """The mailserver config files, kept in memory."""
    return install_config_store(monkeypatch, dms_settings="ENABLE_RSPAMD='1'\n")


def _relay(**fields: str) -> RelayHostCreate:
    """An SMTP relay with credentials, valid except for ``fields``."""
    valid = {"sender": "@example.com", "host": "smtp.example.com", "username": "me"}
    return RelayHostCreate.model_validate(valid | fields)


@pytest.mark.parametrize(
    ("change", "args"),
    [
        (
            mailserver_service.set_postfix_overrides,
            [PostfixOverride(key="smtpd_banner\nrelayhost", value="x")],
        ),
        (
            mailserver_service.set_postfix_overrides,
            [PostfixOverride(key="smtpd_banner", value="x\nrelayhost = [evil]:25")],
        ),
        (
            mailserver_service.set_postfix_master_overrides,
            [
                PostfixMasterOverride(
                    key="submission/inet/smtpd_sasl_auth_enable",
                    value="yes\r\nsmtp/inet/smtpd_tls_security_level=none",
                )
            ],
        ),
        (
            mailserver_service.set_rspamd_overrides,
            [RspamdCommand(kind="set-common-option", option="dns", value="1\nadd-line x y")],
        ),
        (mailserver_service.create_relay, _relay(host="smtp.example.com\n@evil.com [evil]")),
        (mailserver_service.create_relay, _relay(password="x\n@evil.com me:pw")),
        (mailserver_service.create_relay_exclusion, "@example.com\u2028@evil.com"),
        (partial(mailserver_service.create_system_alias, "root"), ["a@b.c\nabuse: evil@b.c"]),
        (partial(mailserver_service.create_regex_alias, "/^a@/"), ["a@b.c\n/.*/ evil@b.c"]),
        (partial(mailserver_service.add_restriction, "send"), "a@b.c\nd@e.f"),
    ],
    ids=[
        "postfix-key",
        "postfix-value",
        "postfix-master-value",
        "rspamd-value",
        "relay-host",
        "relay-password",
        "relay-exclusion",
        "system-alias",
        "regex-alias",
        "restriction",
    ],
)
def test_input_cannot_forge_a_second_directive(
    files: dict[str, str], change: Callable[[Any], object], args: Any
) -> None:
    with pytest.raises(BadRequestException):
        change(args)

    assert files == {}


def test_a_restriction_is_written_once_and_only_for_a_known_kind(files: dict[str, str]) -> None:
    mailserver_service.add_restriction("send", "Spammer@Example.com")

    with pytest.raises(ConflictException):
        mailserver_service.add_restriction("send", "spammer@example.com")
    with pytest.raises(BadRequestException):
        mailserver_service.add_restriction("../../etc/passwd", "spammer@example.com")
    assert [r.address for r in mailserver_service.list_restrictions("send")] == [
        "spammer@example.com"
    ]
    assert mailserver_service.list_restrictions("receive") == []
