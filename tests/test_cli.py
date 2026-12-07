"""Administration command line (``app.cli``)."""

import io
from pathlib import Path

import anyio.to_thread
import pytest
from sqlalchemy.ext.asyncio import create_async_engine
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app import cli, database
from app.auth import verify_password
from app.config import get_settings
from app.models.audit_models import AuditLog
from app.models.user_models import User
from app.services import user_service


@pytest.fixture
def cli_database(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> str:
    """A SQLite file shared by the CLI (its own event loop) and the assertions."""
    url = f"sqlite+aiosqlite:///{tmp_path / 'cli.db'}"
    monkeypatch.setattr(get_settings(), "data_dir", tmp_path)
    monkeypatch.setattr(cli, "engine", create_async_engine(url))
    monkeypatch.setattr(database, "engine", cli.engine)
    return url


async def _seed_admin() -> None:
    await database.migrate_database()
    async with AsyncSession(database.engine, expire_on_commit=False) as session:
        await user_service.ensure_default_admin(session)
    await database.engine.dispose()


async def _admin(url: str) -> tuple[User, list[AuditLog]]:
    engine = create_async_engine(url)
    async with AsyncSession(engine) as session:
        admin = (await session.exec(select(User).where(User.username == "admin"))).one()
        audit = list((await session.exec(select(AuditLog))).all())
    await engine.dispose()
    return admin, audit


@pytest.mark.anyio
async def test_initial_admin_has_no_password_until_the_cli_sets_one(
    cli_database: str, capsys: pytest.CaptureFixture[str], caplog: pytest.LogCaptureFixture
) -> None:
    await _seed_admin()
    admin, _ = await _admin(cli_database)
    assert admin.password_hash is None  # nothing generated, nothing logged
    assert "reset-password admin" in caplog.text

    # The CLI runs its own event loop, as from a terminal.
    exit_code = await anyio.to_thread.run_sync(cli.main, ["reset-password", "admin"])
    assert exit_code == 0
    password = capsys.readouterr().out.split("New password for admin: ")[1].split()[0]
    admin, audit = await _admin(cli_database)
    assert admin.password_hash and verify_password(password, admin.password_hash)
    # Printed on a terminal: the owner replaces it at the first sign-in.
    assert admin.must_change_password
    assert [(e.actor, e.action) for e in audit] == [("cli", "user.password.reset")]
    assert password not in caplog.text


def test_reset_password_of_unknown_account_fails(
    cli_database: str, capsys: pytest.CaptureFixture[str]
) -> None:
    assert cli.main(["reset-password", "nobody"]) == 1
    assert "No account named nobody" in capsys.readouterr().err


STRONG = "Correct-Horse-9-Battery"


async def _user(url: str, username: str) -> tuple[User | None, list[AuditLog]]:
    engine = create_async_engine(url)
    async with AsyncSession(engine) as session:
        user = (await session.exec(select(User).where(User.username == username))).first()
        audit = list((await session.exec(select(AuditLog))).all())
    await engine.dispose()
    return user, audit


@pytest.mark.anyio
async def test_create_admin_reads_the_password_twice_and_forces_its_change(
    cli_database: str,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    caplog: pytest.LogCaptureFixture,
) -> None:
    answers = iter([STRONG, STRONG])
    monkeypatch.setattr(cli.getpass, "getpass", lambda _prompt="": next(answers))

    exit_code = await anyio.to_thread.run_sync(cli.main, ["create-admin", "alice"])

    assert exit_code == 0
    user, audit = await _user(cli_database, "alice")
    assert user is not None
    assert user.role == "admin" and user.provider == "local" and user.is_active
    assert user.password_hash and verify_password(STRONG, user.password_hash)
    assert user.must_change_password
    assert ("cli", "user.create") in [(e.actor, e.action) for e in audit]
    assert STRONG not in capsys.readouterr().out + caplog.text


@pytest.mark.anyio
async def test_create_admin_reads_the_password_from_stdin(
    cli_database: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(cli.sys, "stdin", io.StringIO(STRONG + "\n"))

    exit_code = await anyio.to_thread.run_sync(
        cli.main, ["create-admin", "bob", "--password-stdin"]
    )

    assert exit_code == 0
    user, _ = await _user(cli_database, "bob")
    assert user is not None and user.password_hash
    assert verify_password(STRONG, user.password_hash)


@pytest.mark.anyio
async def test_create_admin_refuses_a_weak_or_mismatched_password(
    cli_database: str, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(cli.sys, "stdin", io.StringIO("weak\n"))
    assert (
        await anyio.to_thread.run_sync(cli.main, ["create-admin", "eve", "--password-stdin"]) == 1
    )
    assert "The password must contain" in capsys.readouterr().err

    answers = iter([STRONG, STRONG + "x"])
    monkeypatch.setattr(cli.getpass, "getpass", lambda _prompt="": next(answers))
    assert await anyio.to_thread.run_sync(cli.main, ["create-admin", "eve"]) == 1
    assert "differ" in capsys.readouterr().err


@pytest.mark.anyio
async def test_create_admin_refuses_an_existing_username(
    cli_database: str, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    await _seed_admin()
    monkeypatch.setattr(cli.sys, "stdin", io.StringIO(STRONG + "\n"))

    exit_code = await anyio.to_thread.run_sync(
        cli.main, ["create-admin", "admin", "--password-stdin"]
    )

    assert exit_code == 1
    assert "already exists" in capsys.readouterr().err
    admin, _ = await _user(cli_database, "admin")
    assert admin is not None and admin.password_hash is None
