"""Schema migrations (``app.database``, ``app/migrations``)."""

from collections.abc import AsyncIterator
from pathlib import Path

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from pydantic import SecretStr
from sqlalchemy import inspect, text
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine
from sqlmodel import SQLModel

from app import database
from app.config import get_settings

pytestmark = pytest.mark.anyio


@pytest.fixture
async def file_engine(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> AsyncIterator[AsyncEngine]:
    """Point the application at an empty SQLite file, as on a first startup."""
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'app.db'}")
    monkeypatch.setattr(database, "engine", engine)
    monkeypatch.setattr(get_settings(), "data_dir", tmp_path)
    yield engine
    await engine.dispose()


def _head() -> str:
    head = ScriptDirectory.from_config(database.alembic_config()).get_current_head()
    assert head is not None
    return head


def _state(connection: Connection) -> tuple[str | None, list[object]]:
    """Return the stamped revision and the differences with the models."""
    context = MigrationContext.configure(connection, opts={"render_as_batch": True})
    return context.get_current_revision(), compare_metadata(context, SQLModel.metadata)


async def test_migrations_build_the_schema_of_the_models(
    file_engine: AsyncEngine, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    """A model change without its revision fails here; the database password is never logged."""
    # Only logged: the migrations still run on ``file_engine``.
    monkeypatch.setattr(
        get_settings(),
        "database_url",
        SecretStr("postgresql+asyncpg://app:db-pass-value@db.example/app"),
    )
    caplog.set_level("DEBUG")

    await database.migrate_database()
    await database.migrate_database()  # a second worker finds nothing to do

    async with file_engine.connect() as connection:
        revision, diff = await connection.run_sync(_state)
    assert revision == _head()
    assert diff == []
    assert "db-pass-value" not in caplog.text


async def test_database_created_before_alembic_is_adopted(file_engine: AsyncEngine) -> None:
    """A pre-Alembic database keeps its rows and gains the missing columns and tables."""
    async with file_engine.begin() as connection:
        await connection.execute(
            text(
                'CREATE TABLE "user" (id INTEGER PRIMARY KEY, username VARCHAR(255) NOT NULL, '
                "display_name VARCHAR(255) NOT NULL, role VARCHAR NOT NULL, "
                "provider VARCHAR NOT NULL, password_hash VARCHAR, created_at DATETIME NOT NULL, "
                "updated_at DATETIME NOT NULL, last_login_at DATETIME)"
            )
        )
        await connection.execute(
            text(
                "INSERT INTO \"user\" VALUES (1, 'admin', 'admin', 'admin', 'local', 'x', "
                "'2025-01-01', '2025-01-01', NULL)"
            )
        )
        # An OIDC configuration of the two-role model, and a superseded table.
        await connection.execute(
            text(
                "CREATE TABLE oidcsettings (id INTEGER PRIMARY KEY, enabled BOOLEAN NOT NULL, "
                "issuer VARCHAR NOT NULL, client_id VARCHAR NOT NULL, "
                "redirect_uri VARCHAR NOT NULL, post_logout_redirect_uri VARCHAR NOT NULL, "
                "response_type VARCHAR NOT NULL, scope VARCHAR NOT NULL, "
                "oidc_only BOOLEAN NOT NULL, admin_group_claim VARCHAR NOT NULL, "
                "admin_group VARCHAR NOT NULL, user_group_claim VARCHAR NOT NULL, "
                "user_group VARCHAR NOT NULL, restrict_to_groups BOOLEAN NOT NULL, "
                "client_secret VARCHAR NOT NULL, updated_at DATETIME NOT NULL)"
            )
        )
        await connection.execute(
            text(
                "INSERT INTO oidcsettings VALUES (1, 0, '', '', '', '', 'code', 'openid', 0, "
                "'groups', 'admins', 'groups', 'staff', 0, '', '2025-01-01')"
            )
        )
        await connection.execute(text("CREATE TABLE api_key (id INTEGER PRIMARY KEY)"))

    await database.migrate_database()

    async with file_engine.connect() as connection:
        tables = await connection.run_sync(lambda c: set(inspect(c).get_table_names()))
        active = (await connection.execute(text('SELECT is_active FROM "user"'))).scalar_one()
        manager_group = (
            await connection.execute(text("SELECT manager_group FROM oidcsettings"))
        ).scalar_one()
        revision = await connection.run_sync(
            lambda c: MigrationContext.configure(c).get_current_revision()
        )
    assert {"pat", "group", "auditlog"} <= tables
    assert "api_key" not in tables
    assert active == 1
    assert manager_group == "staff"
    assert revision == _head()
