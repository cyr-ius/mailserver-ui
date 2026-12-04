"""Add the shared rate limiter table.

The counters move from worker memory to the database, shared by all workers.

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-04 20:26:15.160398
"""

from collections.abc import Sequence

import sqlalchemy as sa
import sqlmodel
from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Apply this revision."""
    op.create_table(
        "ratelimitbucket",
        sa.Column("key", sqlmodel.sql.sqltypes.AutoString(length=128), nullable=False),
        sa.Column("window_start", sa.Integer(), nullable=False),
        sa.Column("hits", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("key"),
    )
    with op.batch_alter_table("ratelimitbucket", schema=None) as batch_op:
        batch_op.create_index(
            batch_op.f("ix_ratelimitbucket_window_start"), ["window_start"], unique=False
        )


def downgrade() -> None:
    """Revert this revision."""
    with op.batch_alter_table("ratelimitbucket", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_ratelimitbucket_window_start"))

    op.drop_table("ratelimitbucket")
