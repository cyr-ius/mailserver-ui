"""Mailbox routes (``app.routers.mailboxes``).

Authentication and role checks are covered in ``tests/test_depends.py``.
"""

import httpx
import pytest
from sqlmodel import col, select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.config import get_settings
from app.models.audit_models import AuditLog
from app.services import container

from .conftest import TEST_PASSWORD, MakeUser, login_as
from .fake_container import install_config_store

pytestmark = pytest.mark.anyio


@pytest.fixture
async def manager(
    client: httpx.AsyncClient, make_user: MakeUser, monkeypatch: pytest.MonkeyPatch
) -> httpx.AsyncClient:
    """The client, signed in as a mailbox manager, on an in-memory mailserver."""
    install_config_store(monkeypatch)
    return login_as(client, await make_user("manager", "mailbox_manager"))


async def test_a_mailbox_and_its_alias_are_managed_end_to_end(
    manager: httpx.AsyncClient, session: AsyncSession
) -> None:
    created = await manager.post(
        "/api/mailboxes", json={"email": "alice@example.com", "password": TEST_PASSWORD}
    )
    alias = await manager.post(
        "/api/mailboxes/alice@example.com/aliases", json={"alias": "info@example.com"}
    )
    listed = await manager.get("/api/mailboxes")
    deleted = await manager.delete("/api/mailboxes/alice@example.com")

    assert created.status_code == 201
    assert TEST_PASSWORD not in created.text
    assert alias.status_code == 201
    assert [m["email"] for m in listed.json()] == ["alice@example.com"]
    assert deleted.status_code == 204
    assert (await manager.get("/api/mailboxes")).json() == []

    trail = (await session.exec(select(AuditLog).order_by(col(AuditLog.id)))).all()
    assert [(e.actor, e.action, e.target) for e in trail] == [
        ("manager", "mailbox.create", "alice@example.com"),
        ("manager", "mailbox.alias.create", "alice@example.com"),
        ("manager", "mailbox.delete", "alice@example.com"),
    ]
    assert all(TEST_PASSWORD not in e.detail for e in trail)


@pytest.mark.parametrize(
    ("method", "path", "body", "expected"),
    [
        ("DELETE", "/api/mailboxes/nobody@example.com", None, 404),
        ("GET", "/api/mailboxes/nobody@example.com/aliases", None, 404),
        (
            "PATCH",
            "/api/mailboxes/nobody@example.com/password",
            {"new_password": TEST_PASSWORD},
            404,
        ),
    ],
    ids=["delete", "aliases", "password"],
)
async def test_an_unknown_mailbox_is_not_found(
    manager: httpx.AsyncClient, method: str, path: str, body: object, expected: int
) -> None:
    response = await manager.request(method, path, json=body)

    assert response.status_code == expected


async def test_messages_are_read_only_when_enabled_and_every_read_is_audited(
    client: httpx.AsyncClient,
    make_user: MakeUser,
    session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    install_config_store(monkeypatch)["postfix-accounts.cf"] = "alice@example.com|hash\n"

    def run(args: list[str], **_: object) -> bytes:
        if "status" in args:
            return b'[{"mailbox":"INBOX","messages":"1","unseen":"1","vsize":"9"}]'
        if "json" in args:
            return b"[]"
        return b"date.received.unixtime: 1798460269\ntext:\nSubject: private\n\nhello\n"

    monkeypatch.setattr(container, "read_command_output", run)
    login_as(client, await make_user("root", "admin"))
    urls = [f"/api/mailboxes/alice@example.com/{p}" for p in ("folders", "messages", "messages/7")]

    assert [(await client.get(url)).status_code for url in urls] == [403, 403, 403]

    monkeypatch.setattr(get_settings(), "mailbox_content_enabled", True)
    responses = [await client.get(url) for url in urls]
    assert [r.status_code for r in responses] == [200, 200, 200]
    assert {r.headers["Cache-Control"] for r in responses} == {"no-store"}
    assert responses[2].json()["body"] == "hello\n"

    trail = (await session.exec(select(AuditLog).order_by(col(AuditLog.id)))).all()
    assert [(e.actor, e.action, e.target) for e in trail] == [
        ("root", "mailbox.content.list", "alice@example.com"),
        ("root", "mailbox.content.read", "alice@example.com"),
    ]
    assert all("private" not in e.detail for e in trail)
