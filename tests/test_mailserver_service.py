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
    DkimGenerateRequest,
    PostfixMasterOverride,
    PostfixOverride,
    RelayHostCreate,
    RspamdCommand,
)
from app.services import container, mailserver_service

from .fake_container import install_config_store


@pytest.fixture
def files(monkeypatch: pytest.MonkeyPatch) -> dict[str, str]:
    """The mailserver config files, kept in memory."""
    return install_config_store(
        monkeypatch, dms_settings="ENABLE_RSPAMD='1'\nENABLE_OPENDKIM='0'\n"
    )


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


@pytest.mark.parametrize(
    ("conf", "declared"),
    [
        (
            "# mine\nuse_esld = true;\n\ndomain {\n    a.example {\n"
            '        selector = "old";\n    }\n}\n',
            ["b.example", "c.example"],
        ),
        ("", ["a.example", "b.example", "c.example"]),
        ('selector = "mail";\n', []),
    ],
    ids=["declared-domain-kept", "no-file", "no-domain-section"],
)
def test_rspamd_generates_and_declares_a_dkim_key_for_every_domain(
    files: dict[str, str], monkeypatch: pytest.MonkeyPatch, conf: str, declared: list[str]
) -> None:
    def list_files(rel_dir: str, suffix: str) -> list[str]:
        prefix = f"{rel_dir}/"
        return [p[len(prefix) :] for p in files if p.startswith(prefix) and p.endswith(suffix)]

    def rspamd_dkim(args: list[str], *, timeout: int) -> str:
        # Like the real script: one domain per run, the server's own by default.
        options = dict(zip(args[3::2], args[4::2], strict=True))
        domain = options.get("domain", "a.example")
        path = f"rspamd/dkim/rsa-2048-{options['selector']}-{domain}.public.txt"
        assert path not in files, "the script refuses to overwrite a key"
        files[path] = f'{options["selector"]}._domainkey IN TXT ( "v=DKIM1; p=new" ) ;'
        files[path.replace(".public.", ".private.")] = "key"
        return ""

    monkeypatch.setattr(container, "list_config_files", list_files)
    monkeypatch.setattr(container, "run_in_container", rspamd_dkim)
    files["postfix-accounts.cf"] = (
        "me@a.example|x\nme@b.example|x\nyou@b.example|x\nme@c.example|x\n"
    )
    files["rspamd/dkim/rsa-2048-mail-a.example.public.txt"] = (
        'mail._domainkey IN TXT ( "v=DKIM1; p=old" ) ;'
    )
    files["rspamd/dkim/rsa-2048-mail-a.example.private.txt"] = "key"
    conf_file = "rspamd/override.d/dkim_signing.conf"
    files[conf_file] = conf

    keys, added = mailserver_service.generate_dkim(DkimGenerateRequest())

    assert [(key.domain, key.public_key) for key in keys] == [
        ("a.example", "old"),
        ("b.example", "new"),
        ("c.example", "new"),
    ]
    assert added == declared
    for domain in declared:
        key_file = f"/tmp/docker-mailserver/rspamd/dkim/rsa-2048-mail-{domain}.private.txt"
        entry = (
            f'    {domain} {{\n        path = "{key_file}";\n        selector = "mail";\n    }}\n'
        )
        assert files[conf_file].count(entry) == 1
        if conf:
            files[conf_file] = files[conf_file].replace(entry, "")
    if conf:
        assert files[conf_file] == conf, "the rest of the file is untouched"
    assert all(key.signing_configured for key in keys) is bool(declared)


def test_dkim_keys_of_both_engines_are_listed_when_both_run(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    files = install_config_store(
        monkeypatch, dms_settings="ENABLE_RSPAMD='1'\nENABLE_OPENDKIM='1'\n"
    )
    monkeypatch.setattr(
        container,
        "list_config_files",
        lambda rel_dir, suffix: [
            path.removeprefix(f"{rel_dir}/")
            for path in files
            if path.startswith(f"{rel_dir}/") and path.endswith(suffix)
        ],
    )
    record = 'mail._domainkey IN TXT ( "v=DKIM1; p={}" ) ;'
    files["rspamd/dkim/rsa-2048-mail-a.example.public.txt"] = record.format("rspamd")
    files["rspamd/dkim/rsa-2048-mail-b.example.public.txt"] = record.format("rspamd")
    files["opendkim/keys/b.example/mail.txt"] = record.format("opendkim")
    files["opendkim/keys/c.example/mail.txt"] = record.format("opendkim")

    keys = mailserver_service.list_dkim_keys()

    # As in ``setup config dkim``, OpenDKIM has the last word on a shared record.
    assert [(key.domain, key.public_key) for key in keys] == [
        ("a.example", "rspamd"),
        ("b.example", "opendkim"),
        ("c.example", "opendkim"),
    ]
