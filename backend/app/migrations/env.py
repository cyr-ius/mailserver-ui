"""Alembic environment.

The application runs the migrations itself on startup
(:func:`app.database.migrate_database`) and from the CLI, handing its own
connection over through ``config.attributes["connection"]``. The ``alembic``
command (``alembic.ini`` at the root of the repository) is only used by
developers to write new revisions; it then opens a connection from the
application settings.
"""

import asyncio

from alembic import context
from sqlalchemy.engine import Connection
from sqlmodel import SQLModel

target_metadata = SQLModel.metadata


def _run(connection: Connection) -> None:
    """Run the pending revisions on ``connection``."""
    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        # SQLite cannot alter most column definitions in place: batch mode
        # rebuilds the table instead.
        render_as_batch=True,
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


async def _run_from_settings() -> None:
    """Open a connection from the application settings (developer command)."""
    from app.database import engine, register_models

    register_models()
    async with engine.begin() as connection:
        await connection.run_sync(_run)
    await engine.dispose()


connection = context.config.attributes.get("connection")
if connection is not None:
    _run(connection)
else:
    asyncio.run(_run_from_settings())
