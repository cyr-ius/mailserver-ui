"""Mail accounts (``app.services.mailbox_service``).

The password policy of a new mailbox password is tested in
``tests/test_password_policy.py``.
"""

import pytest

from app.exceptions import ConflictException
from app.services import mailbox_service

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
