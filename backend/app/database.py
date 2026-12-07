"""Database engine and schema migrations.

A single SQLite database (path derived from ``Settings.data_dir``) stores the
application data. The engine is created once at import time. The schema is
managed by Alembic (``app/migrations``): :func:`migrate_database` applies the
pending revisions on startup and from the CLI. The request-scoped session
dependency lives in :mod:`app.depends`.
"""

import fcntl
import logging
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import sqlalchemy as sa
from alembic import command
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import inspect
from sqlalchemy.dialects.postgresql import Insert as PostgresqlInsert
from sqlalchemy.dialects.postgresql import insert as postgresql_insert
from sqlalchemy.dialects.sqlite import Insert as SqliteInsert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.engine import Connection, make_url
from sqlalchemy.ext.asyncio import create_async_engine

from .config import get_settings

logger = logging.getLogger(__name__)

MIGRATIONS_DIR = Path(__file__).resolve().parent / "migrations"
_MIGRATION_LOCK_FILE = ".migrations.lock"

# Databases created before Alembic carry no ``alembic_version`` table, and may
# predate some columns: their schema is brought up to the baseline revision by
# the steps below (guarded by existence checks) before Alembic takes over.
# Never extend these lists: a schema change is a new Alembic revision.

# New ``NOT NULL`` columns, as ``(name, type, server default)``: the default gives
# the existing rows a value.
_ADDED_COLUMNS: dict[str, tuple[tuple[str, sa.types.TypeEngine[Any], Any], ...]] = {
    "group": (("role", sa.String(32), "guest"),),
    "oidcsettings": (
        ("manager_group_claim", sa.String(), ""),
        ("manager_group", sa.String(), ""),
    ),
    # Accounts that predate deactivation are active, which is what they were.
    "user": (("is_active", sa.Boolean(), sa.true()),),
}

# Columns renamed as part of the three-role model, as ``(table, old, new)``. The
# value is carried over before the old column is dropped, so a deployment that
# had configured an OIDC user group keeps its mapping — now onto the mailbox
# manager role.
_RENAMED_COLUMNS: tuple[tuple[str, str, str], ...] = (
    ("oidcsettings", "user_group_claim", "manager_group_claim"),
    ("oidcsettings", "user_group", "manager_group"),
)

# Tables left behind by a superseded feature. ``api_key`` gave way to ``pat``:
# a personal access token also carries a short secret, which cannot be derived
# from the digest of an existing key — so the old keys are dropped rather than
# migrated, and their owners reissue a token from the profile page.
_DROPPED_TABLES: tuple[str, ...] = ("api_key",)

engine = create_async_engine(
    get_settings().database_url.get_secret_value(),
    echo=get_settings().database_echo,
)


#: An ``INSERT`` of one of the supported dialects, both with ``ON CONFLICT`` support.
type DialectInsert = PostgresqlInsert | SqliteInsert


def dialect_insert() -> Callable[..., DialectInsert]:
    """Return the ``insert`` construct of the engine's dialect, with ``ON CONFLICT`` support."""
    if engine.dialect.name == "postgresql":
        return postgresql_insert
    return sqlite_insert


def _ensure_sqlite_dir() -> None:
    """Create the parent directory of a SQLite database file if missing."""
    prefix = "sqlite+aiosqlite:///"
    url = get_settings().database_url.get_secret_value()
    if not url.startswith(prefix):
        return
    db_path = Path(url[len(prefix) :])
    db_path.parent.mkdir(parents=True, exist_ok=True)


def _upgrade_legacy_schema(connection: Connection) -> None:
    """Bring a database created before Alembic up to the baseline revision.

    Only the tables that already exist are touched; the baseline revision
    creates the missing ones.
    """
    inspector = inspect(connection)
    tables = set(inspector.get_table_names())
    columns = {table: {c["name"] for c in inspector.get_columns(table)} for table in tables}
    # Alembic's operations build the DDL with quoted identifiers: no SQL is
    # assembled from strings.
    operations = Operations(MigrationContext.configure(connection))

    for table, additions in _ADDED_COLUMNS.items():
        if table not in tables:
            continue
        for name, type_, default in additions:
            if name in columns[table]:
                continue
            operations.add_column(
                table, sa.Column(name, type_, nullable=False, server_default=default)
            )
            columns[table].add(name)
            logger.info("Added column %s.%s", table, name)

    for table, old, new in _RENAMED_COLUMNS:
        if table not in tables or old not in columns[table]:
            continue
        reflected = sa.Table(table, sa.MetaData(), autoload_with=connection)
        connection.execute(reflected.update().values({new: reflected.c[old]}))
        operations.drop_column(table, old)
        columns[table].discard(old)
        logger.info("Migrated column %s.%s to %s", table, old, new)

    for table in _DROPPED_TABLES:
        if table not in tables:
            continue
        operations.drop_table(table)
        logger.warning(
            "Dropped obsolete table %s: its credentials must be reissued as personal "
            "access tokens from the profile page",
            table,
        )


def register_models() -> None:
    """Import every model module so its tables are registered on the metadata."""
    from .models import (  # noqa: F401
        audit_models,
        group_models,
        mail_models,
        pat_models,
        pending_action_models,
        rate_limit_models,
        settings_models,
        user_models,
    )


def alembic_config(connection: Connection | None = None) -> Config:
    """Return the Alembic configuration, bound to ``connection`` when given."""
    config = Config()
    config.set_main_option("script_location", str(MIGRATIONS_DIR))
    if connection is not None:
        config.attributes["connection"] = connection
    return config


def _upgrade(connection: Connection) -> None:
    """Apply the pending revisions, adopting a database created before Alembic."""
    tables = set(inspect(connection).get_table_names())
    if tables and "alembic_version" not in tables:
        logger.info("Database created before Alembic: upgrading its legacy schema")
        _upgrade_legacy_schema(connection)
    command.upgrade(alembic_config(connection), "head")


@contextmanager
def _migration_lock() -> Iterator[None]:
    """Hold an exclusive lock so a single worker migrates at a time.

    Uvicorn starts its workers together: without the lock they would all apply
    the same revisions concurrently. The others wait, then find nothing to do.
    """
    get_settings().data_dir.mkdir(parents=True, exist_ok=True)
    with open(get_settings().data_dir / _MIGRATION_LOCK_FILE, "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        try:
            yield
        finally:
            fcntl.flock(lock, fcntl.LOCK_UN)


async def migrate_database() -> None:
    """Bring the database schema to the latest Alembic revision."""
    _ensure_sqlite_dir()
    register_models()
    with _migration_lock():
        async with engine.begin() as connection:
            await connection.run_sync(_upgrade)
    # A server URL may carry a password: log it masked.
    url = make_url(get_settings().database_url.get_secret_value()).render_as_string(
        hide_password=True
    )
    logger.info("Database ready at %s", url)
