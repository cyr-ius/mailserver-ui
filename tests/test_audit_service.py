"""Audit trail service (``app.services.audit_service``) and service layering."""

import ast
import json
import socket
from collections.abc import Iterator
from pathlib import Path

import pytest
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.models.audit_models import AuditLog
from app.services import audit_service

pytestmark = pytest.mark.anyio

SERVICES_DIR = Path(audit_service.__file__).parent


@pytest.fixture
def syslog_server() -> Iterator[socket.socket]:
    """A UDP syslog receiver on localhost, the audit trail pointed at it."""
    server = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    server.bind(("127.0.0.1", 0))
    server.settimeout(5)
    audit_service.configure_syslog(f"udp://127.0.0.1:{server.getsockname()[1]}")
    yield server
    audit_service.configure_syslog("")
    server.close()


async def test_an_entry_reaches_syslog_as_one_json_line(
    session: AsyncSession, syslog_server: socket.socket
) -> None:
    await audit_service.record(
        session,
        category="auth",
        action="auth.login",
        actor="eve\nforged=entry",
        status="failure",
        ip="198.51.100.7",
    )

    datagram = syslog_server.recv(65535).decode()
    # <PRI>: authpriv (10) * 8 + warning (4), since the sign-in failed.
    assert datagram.startswith("<84>mailserver-ui-audit: ")
    assert "\n" not in datagram
    payload = json.loads(datagram.split(": ", 1)[1].rstrip("\x00"))
    assert payload["actor"] == "eve\nforged=entry"
    assert (payload["action"], payload["status"], payload["ip"]) == (
        "auth.login",
        "failure",
        "198.51.100.7",
    )


def test_an_invalid_syslog_address_keeps_the_database_trail_only(
    caplog: pytest.LogCaptureFixture,
) -> None:
    audit_service.configure_syslog("smtp://nowhere")

    assert "not sent to syslog" in caplog.text
    assert not audit_service._syslog.handlers


async def test_record_stores_the_client_address_given_by_the_caller(
    session: AsyncSession,
) -> None:
    await audit_service.record(
        session, category="auth", action="auth.login", actor="cli", ip="198.51.100.7"
    )
    entry = (await session.exec(select(AuditLog))).one()
    assert (entry.actor, entry.ip) == ("cli", "198.51.100.7")


@pytest.mark.parametrize("module", sorted(SERVICES_DIR.glob("*.py")), ids=lambda p: p.name)
def test_services_do_not_depend_on_fastapi(module: Path) -> None:
    """Services raise application exceptions and are reusable by the CLI and tests."""
    imported = set()
    for node in ast.walk(ast.parse(module.read_text(encoding="utf-8"))):
        if isinstance(node, ast.Import):
            imported.update(alias.name.split(".")[0] for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
            imported.add(node.module.split(".")[0])
    assert not imported & {"fastapi", "starlette"}


async def test_list_entries_searches_literally_and_sorts_on_a_known_column(
    session: AsyncSession,
) -> None:
    for actor, target in [("bob", "100%_done"), ("alice", "1000 done"), ("carol", "other")]:
        await audit_service.record(
            session, category="user", action="user.update", actor=actor, target=target
        )

    # `%` and `_` are searched as text, not as LIKE wildcards.
    found, total = await audit_service.list_entries(session, search="0%_D")
    assert ([entry.actor for entry in found], total) == (["bob"], 1)

    ordered, _ = await audit_service.list_entries(session, sort="actor", descending=False)
    assert [entry.actor for entry in ordered] == ["alice", "bob", "carol"]


async def test_purge_keeps_only_the_most_recent_entries(session: AsyncSession) -> None:
    for actor in ("oldest", "middle", "newest"):
        await audit_service.record(session, category="user", action="user.update", actor=actor)

    assert await audit_service.purge(session, retention_days=0, max_events=2) == 1
    kept = (await session.exec(select(AuditLog.actor))).all()
    assert sorted(kept) == ["middle", "newest"]
