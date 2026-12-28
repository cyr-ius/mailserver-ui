"""Reading the messages of a mailbox (``app.services.mailbox_content_service``)."""

import json

import pytest

from app.exceptions import NotFoundException
from app.services import container, mailbox_content_service

from .fake_container import install_config_store

ALICE = "alice@example.com"
FOLDERS = [{"mailbox": "INBOX", "messages": "10", "unseen": "1", "vsize": "6747"}]


@pytest.fixture
def commands(monkeypatch: pytest.MonkeyPatch) -> list[list[str]]:
    """The ``doveadm fetch`` commands run on a mailbox of ten messages."""
    files = install_config_store(monkeypatch)
    files["postfix-accounts.cf"] = f"{ALICE}|hash\n"
    fetched: list[list[str]] = []

    def run(args: list[str], **_: object) -> bytes:
        if "status" in args:
            return json.dumps(FOLDERS).encode()
        fetched.append(args)
        return b"[]"

    monkeypatch.setattr(container, "read_command_output", run)
    return fetched


def test_pages_run_from_the_latest_message(commands: list[list[str]]) -> None:
    for offset in (0, 8, 10):
        page = mailbox_content_service.list_messages(ALICE, "INBOX", limit=4, offset=offset)
        assert page.total == 10

    # Nothing is fetched past the oldest message.
    assert [args[-1] for args in commands] == ["7:10", "1:2"]


def test_a_folder_name_with_a_wildcard_is_refused(commands: list[list[str]]) -> None:
    with pytest.raises(NotFoundException):
        mailbox_content_service.get_message(ALICE, "IN*", 1)
    assert commands == []


@pytest.mark.parametrize(
    ("raw", "subject", "body", "attachments"),
    [
        (
            b"Subject: =?utf-8?q?=C3=89t=C3=A9?=\n"
            b"Content-Type: text/html\n\n"
            b"<style>p{}</style><p>Hi <b>you</b></p><script>alert(1)</script>",
            "Été",
            "Hi you",
            [],
        ),
        (
            b"Subject: \xe9t\xe9\nContent-Type: text/plain; charset=nope\n\nd\xe9j\n",
            None,
            "d�j\n",
            [],
        ),
        (
            b'Content-Type: multipart/mixed; boundary="b"\n\n'
            b"--b\nContent-Type: text/plain\n\nsee file\n"
            b"--b\nContent-Type: application/pdf\n"
            b'Content-Disposition: attachment; filename="a.pdf"\n\nx\n--b--\n',
            "",
            "see file",
            ["a.pdf"],
        ),
    ],
    ids=["html", "broken encoding", "attachment"],
)
def test_a_message_is_reduced_to_text(
    commands: list[list[str]],
    monkeypatch: pytest.MonkeyPatch,
    raw: bytes,
    subject: str | None,
    body: str,
    attachments: list[str],
) -> None:
    listing = container.read_command_output

    def run(args: list[str], *, timeout: int, max_bytes: int) -> bytes:
        if "status" in args:
            return listing(args, timeout=timeout, max_bytes=max_bytes)
        return b"date.received.unixtime: 1798460269\ntext:\n" + raw

    monkeypatch.setattr(container, "read_command_output", run)

    message = mailbox_content_service.get_message(ALICE, "INBOX", 3)

    assert message.body == body
    assert subject is None or message.subject == subject
    assert [a.name for a in message.attachments] == attachments
    assert message.received_at is not None and message.received_at.year == 2026
