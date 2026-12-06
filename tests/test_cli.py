"""Administration command line (``app.cli``)."""

from pathlib import Path

import anyio.to_thread
import pytest
from sqlalchemy.ext.asyncio import create_async_engine
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app import cli, database
from app.auth import verify_password
from app.config import settings
from app.models.audit_models import AuditLog
from app.models.user_models import User
from app.services import user_service


@pytest.fixture
def cli_database(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> str:
    """A SQLite file shared by the CLI (its own event loop) and the assertions."""
    url = f"sqlite+aiosqlite:///{tmp_path / 'cli.db'}"
    monkeypatch.setattr(settings, "data_dir", tmp_path)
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
