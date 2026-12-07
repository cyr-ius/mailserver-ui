"""Audit trail service (``app.services.audit_service``) and service layering."""

import ast
import datetime
import ipaddress
import json
import logging
import socket
import ssl
import threading
from collections.abc import Iterator
from pathlib import Path

import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID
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


async def test_a_stalled_receiver_does_not_block_the_audited_action(
    session: AsyncSession, syslog_server: socket.socket, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The entry is queued: a receiver that hangs delays the export, not the request."""
    assert audit_service._listener is not None
    handler = audit_service._listener.handlers[0]
    release, sent = threading.Event(), threading.Event()
    emit = handler.emit

    def stalled_emit(record: logging.LogRecord) -> None:
        release.wait(5)
        emit(record)
        sent.set()

    monkeypatch.setattr(handler, "emit", stalled_emit)

    await audit_service.record(session, category="auth", action="auth.login", actor="bob")
    assert not sent.is_set()

    release.set()
    payload = syslog_server.recv(65535).decode().split(": ", 1)[1].rstrip("\x00")
    assert json.loads(payload)["actor"] == "bob"


def _certificate(
    subject: str,
    key: ec.EllipticCurvePrivateKey,
    issuer: x509.Certificate | None = None,
    issuer_key: ec.EllipticCurvePrivateKey | None = None,
) -> x509.Certificate:
    """A one-day certificate: a CA when ``issuer`` is unset, else a server for 127.0.0.1."""
    now = datetime.datetime.now(datetime.UTC)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, subject)])
    builder = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(issuer.subject if issuer else name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - datetime.timedelta(minutes=1))
        .not_valid_after(now + datetime.timedelta(days=1))
    )
    # The extensions that strict X.509 verification, on by default, requires.
    builder = builder.add_extension(
        x509.SubjectKeyIdentifier.from_public_key(key.public_key()), False
    ).add_extension(
        x509.AuthorityKeyIdentifier.from_issuer_public_key((issuer_key or key).public_key()),
        False,
    )
    if issuer is None:
        builder = builder.add_extension(x509.BasicConstraints(ca=True, path_length=None), True)
        builder = builder.add_extension(
            x509.KeyUsage(False, False, False, False, False, True, True, False, False), True
        )
    else:
        builder = builder.add_extension(
            x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address("127.0.0.1"))]),
            False,
        ).add_extension(x509.ExtendedKeyUsage([x509.ExtendedKeyUsageOID.SERVER_AUTH]), False)
    return builder.sign(issuer_key or key, hashes.SHA256())


@pytest.fixture
def tls_syslog_server(
    tmp_path: Path,
) -> Iterator[tuple[int, Path, list[bytes], threading.Thread]]:
    """A TLS syslog receiver on localhost: port, CA file, bytes read, reading thread."""
    ca_key, server_key = (
        ec.generate_private_key(ec.SECP256R1()),
        ec.generate_private_key(ec.SECP256R1()),
    )
    ca = _certificate("test-ca", ca_key)
    server_cert = _certificate("syslog", server_key, ca, ca_key)
    ca_file, cert_file, key_file = tmp_path / "ca.pem", tmp_path / "cert.pem", tmp_path / "key.pem"
    ca_file.write_bytes(ca.public_bytes(serialization.Encoding.PEM))
    cert_file.write_bytes(server_cert.public_bytes(serialization.Encoding.PEM))
    key_file.write_bytes(
        server_key.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption(),
        )
    )
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(cert_file, key_file)

    listener = socket.create_server(("127.0.0.1", 0))
    listener.settimeout(5)
    received: list[bytes] = []

    def serve() -> None:
        try:
            conn, _ = listener.accept()
            with context.wrap_socket(conn, server_side=True) as tls:
                tls.settimeout(5)
                while chunk := tls.recv(65535):
                    received.append(chunk)
        except OSError:
            pass  # A refused handshake or a timeout: the test asserts on ``received``.

    thread = threading.Thread(target=serve, daemon=True)
    thread.start()
    yield listener.getsockname()[1], ca_file, received, thread
    audit_service.configure_syslog("")
    thread.join(5)
    listener.close()


async def test_an_entry_reaches_a_tls_receiver_framed_by_its_length(
    session: AsyncSession,
    tls_syslog_server: tuple[int, Path, list[bytes], threading.Thread],
) -> None:
    port, ca_file, received, thread = tls_syslog_server
    audit_service.configure_syslog(f"tls://127.0.0.1:{port}", ca_file)

    await audit_service.record(session, category="auth", action="auth.login", actor="alice")
    audit_service.configure_syslog("")  # Closes the connection: the receiver stops reading.
    thread.join(5)

    # RFC 5425 framing: "<octet count> <syslog message>".
    length, message = b"".join(received).split(b" ", 1)
    assert int(length) == len(message)
    # <PRI>: authpriv (10) * 8 + info (6).
    assert message.startswith(b"<86>mailserver-ui-audit: ")
    assert json.loads(message.split(b": ", 1)[1])["actor"] == "alice"


def test_a_tls_receiver_with_an_untrusted_certificate_gets_nothing(
    caplog: pytest.LogCaptureFixture,
    tls_syslog_server: tuple[int, Path, list[bytes], threading.Thread],
) -> None:
    port, _, received, _ = tls_syslog_server
    # No CA file: the system store does not trust the test authority.
    audit_service.configure_syslog(f"tls://127.0.0.1:{port}")

    assert "not sent to syslog" in caplog.text
    assert "CERTIFICATE_VERIFY_FAILED" in caplog.text
    assert not audit_service._syslog.handlers
    assert not received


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
