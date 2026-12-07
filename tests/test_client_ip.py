"""Client address resolution (``app.client_ip``).

The forwarded headers are client-controlled: they are honoured only when the
request comes straight from a reverse proxy listed in ``TRUSTED_PROXIES``.
"""

import pytest
from starlette.requests import Request

from app.client_ip import get_client_ip, is_secure_request
from app.config import get_settings

PROXY = "10.0.0.5"
CLIENT = "198.51.100.7"


def _request(peer: str, headers: dict[str, str], scheme: str = "http") -> Request:
    return Request(
        {
            "type": "http",
            "method": "GET",
            "path": "/",
            "scheme": scheme,
            "client": (peer, 40000),
            "headers": [(k.lower().encode(), v.encode()) for k, v in headers.items()],
        }
    )


@pytest.fixture
def trusted_proxy(monkeypatch: pytest.MonkeyPatch) -> None:
    """Trust the reverse proxy at :data:`PROXY` only."""
    monkeypatch.setattr(get_settings(), "trusted_proxies", "10.0.0.0/24")


@pytest.mark.usefixtures("trusted_proxy")
@pytest.mark.parametrize(
    ("peer", "forwarded", "expected"),
    [
        # Through the proxy: the rightmost untrusted hop is the client, so an
        # address the client prepended itself is ignored.
        (PROXY, f"203.0.113.66, {CLIENT}", CLIENT),
        (PROXY, f"{CLIENT}, 10.0.0.9", CLIENT),
        # Straight from the Internet: the header is the caller's own claim.
        (CLIENT, "203.0.113.66", CLIENT),
    ],
    ids=["proxy-chain", "two-proxies", "untrusted-peer"],
)
def test_the_forwarded_address_counts_only_through_a_trusted_proxy(
    peer: str, forwarded: str, expected: str
) -> None:
    assert get_client_ip(_request(peer, {"X-Forwarded-For": forwarded})) == expected


def test_without_trusted_proxies_the_forwarded_address_is_ignored() -> None:
    request = _request(CLIENT, {"X-Forwarded-For": "203.0.113.66"})

    assert get_client_ip(request) == CLIENT


@pytest.mark.usefixtures("trusted_proxy")
def test_the_forwarded_scheme_counts_only_through_a_trusted_proxy() -> None:
    headers = {"X-Forwarded-Proto": "https"}

    assert is_secure_request(_request(PROXY, headers))
    assert not is_secure_request(_request(CLIENT, headers))
