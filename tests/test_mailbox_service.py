"""Mail accounts (``app.services.mailbox_service``).

The password policy of a new mailbox password is tested in
``tests/test_password_policy.py``.
"""

import pytest

from app.exceptions import ConflictException
from app.services import container, mailbox_service

from .fake_container import install_config_store

PASSWORD = "Correct-Horse-9-Battery"


@pytest.fixture
def files(monkeypatch: pytest.MonkeyPatch) -> dict[str, str]:
    """The mailserver config files, kept in memory."""
    return install_config_store(monkeypatch)


def test_the_password_is_stored_as_a_dovecot_hash(files: dict[str, str]) -> None:
    mailbox_service.create_mailbox("Alice@Example.com", PASSWORD)

    accounts = files["postfix-accounts.cf"]
    assert accounts.startswith("alice@example.com|{SHA512-CRYPT}$6$")
    assert PASSWORD not in accounts


def test_an_existing_address_is_refused(files: dict[str, str]) -> None:
    mailbox_service.create_mailbox("alice@example.com", PASSWORD)

    with pytest.raises(ConflictException):
        mailbox_service.create_mailbox("ALICE@example.com ", PASSWORD)


def test_deleting_a_mailbox_drops_it_from_every_alias(files: dict[str, str]) -> None:
    mailbox_service.create_mailbox("alice@example.com", PASSWORD)
    files["postfix-virtual.cf"] = (
        "info@example.com alice@example.com,bob@example.com\n"
        "postmaster@example.com alice@example.com\n"
    )

    mailbox_service.delete_mailbox("alice@example.com")

    assert files["postfix-virtual.cf"] == "info@example.com bob@example.com\n"
    assert "alice@example.com" not in files["postfix-accounts.cf"]


@pytest.mark.parametrize(
    ("toggle", "command", "output", "used"),
    [
        (
            "1",
            "quota",
            "Username\tQuota name\tType\tValue\tLimit\t%\n"
            "alice@example.com\tuser\tSTORAGE\t7\t5120\t0\n"
            "alice@example.com\tuser\tMESSAGE\t10\t-\t0\n",
            7 * 1024,
        ),
        # Without quotas, Dovecot has no "quota" command.
        (
            "0",
            "mailbox",
            "Username\tmailbox\tmessages\tvsize\n"
            "alice@example.com\tINBOX\t8\t6000\n"
            "alice@example.com\tSent\t2\t500\n"
            "stale@example.com\tINBOX\t1\t99\n",
            6500,
        ),
    ],
    ids=["quotas", "no quotas"],
)
def test_the_usage_is_known_with_or_without_quotas(
    monkeypatch: pytest.MonkeyPatch, toggle: str, command: str, output: str, used: int
) -> None:
    install_config_store(monkeypatch, dms_settings=f"ENABLE_QUOTAS='{toggle}'\n")
    mailbox_service.create_mailbox("alice@example.com", PASSWORD)

    def run(args: list[str], **_: object) -> str:
        assert args[3] == command
        return output

    monkeypatch.setattr(container, "run_in_container", run)

    summary = mailbox_service.get_usage()

    assert [(u.used_bytes, u.message_count) for u in summary.mailboxes] == [(used, 10)]
    assert summary.total_used_bytes == used
