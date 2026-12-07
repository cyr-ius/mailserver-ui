"""Mailserver routes (``app.routers.mailserver``): request bounds and pagination.

Authentication and role checks are covered in ``tests/test_depends.py``.
"""

import httpx
import pytest

from app.models.mailserver_models import DomainDnsRecords
from app.services import mailserver_service

from .conftest import MakeUser, login_as

pytestmark = pytest.mark.anyio


@pytest.fixture
async def admin(client: httpx.AsyncClient, make_user: MakeUser) -> httpx.AsyncClient:
    """The client, signed in as the administrator ``root``."""
    return login_as(client, await make_user("root", "admin"))


def _override(i: int) -> dict[str, str]:
    return {"key": f"k{i}", "value": "v"}


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("PUT", "/api/mailserver/postfix", {"overrides": [_override(i) for i in range(1001)]}),
        (
            "PUT",
            "/api/mailserver/postfix-master",
            {"overrides": [_override(i) for i in range(1001)]},
        ),
        (
            "POST",
            "/api/mailserver/system-aliases",
            {"name": "root", "targets": [f"a{i}@example.com" for i in range(101)]},
        ),
        (
            "POST",
            "/api/mailserver/system-aliases",
            {"name": "root", "targets": ["a" * 321]},
        ),
        (
            "POST",
            "/api/mailserver/regex-aliases",
            {"pattern": "/^a@/", "targets": [f"a{i}@example.com" for i in range(101)]},
        ),
        (
            "POST",
            "/api/mailserver/regex-aliases",
            {"pattern": "/^a@/", "targets": ["a" * 321]},
        ),
        (
            "PUT",
            "/api/mailserver/rspamd",
            {"commands": [{"kind": "add-line", "target": "x"} for _ in range(1001)]},
        ),
    ],
    ids=[
        "postfix",
        "postfix-master",
        "system-alias-list",
        "system-alias-item",
        "regex-alias-list",
        "regex-alias-item",
        "rspamd",
    ],
)
async def test_an_oversize_request_list_is_rejected(
    admin: httpx.AsyncClient, method: str, path: str, body: dict[str, object]
) -> None:
    response = await admin.request(method, path, json=body)

    assert response.status_code == 422


async def test_dns_records_are_paginated(
    admin: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    domains = [DomainDnsRecords(domain=f"d{i}.example") for i in range(5)]
    monkeypatch.setattr(mailserver_service, "list_dns_records", lambda: domains)

    page = await admin.get("/api/mailserver/dns", params={"limit": 2, "offset": 1})
    everything = await admin.get("/api/mailserver/dns")

    assert [d["domain"] for d in page.json()] == ["d1.example", "d2.example"]
    assert page.headers["X-Total-Count"] == "5"
    assert len(everything.json()) == 5
