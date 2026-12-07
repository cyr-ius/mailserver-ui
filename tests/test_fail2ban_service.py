"""Fail2ban actions (``app.services.fail2ban_service``)."""

import pytest

from app.exceptions import BadRequestException
from app.services import fail2ban_service

from .fake_container import install_config_store


@pytest.fixture
def commands(monkeypatch: pytest.MonkeyPatch) -> list[list[str]]:
    """The commands sent to a mailserver started with fail2ban on."""
    install_config_store(monkeypatch, dms_settings="ENABLE_FAIL2BAN='1'\n")
    sent: list[list[str]] = []

    def run(args: list[str], *, timeout: int, check: bool = True) -> str:
        sent.append(args)
        return ""

    monkeypatch.setattr(fail2ban_service, "run_in_container", run)
    return sent


def test_a_ban_sends_the_normalised_address_as_its_own_argument(
    commands: list[list[str]],
) -> None:
    fail2ban_service.ban_ip(" 2001:DB8::1 ")
    fail2ban_service.unban_ip("192.0.2.4")

    assert commands == [
        ["setup", "fail2ban", "ban", "2001:db8::1"],
        ["setup", "fail2ban", "unban", "192.0.2.4"],
    ]


@pytest.mark.parametrize("ip", ["192.0.2.4; reboot", "--help", "example.com"])
def test_anything_but_an_ip_address_never_reaches_the_container(
    commands: list[list[str]], ip: str
) -> None:
    with pytest.raises(BadRequestException):
        fail2ban_service.ban_ip(ip)

    assert commands == []


def test_a_disabled_fail2ban_is_reported(monkeypatch: pytest.MonkeyPatch) -> None:
    install_config_store(monkeypatch, dms_settings="ENABLE_FAIL2BAN='0'\n")

    with pytest.raises(BadRequestException):
        fail2ban_service.ban_ip("192.0.2.4")
