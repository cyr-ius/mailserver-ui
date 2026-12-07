"""Slide the rate limit window.

``ratelimitbucket.previous_hits`` keeps the hits of the previous window, so a
budget no longer doubles across a window boundary.

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-06 18:40:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Apply this revision."""
    with op.batch_alter_table("ratelimitbucket", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column("previous_hits", sa.Integer(), nullable=False, server_default="0")
        )


def downgrade() -> None:
    """Revert this revision."""
    with op.batch_alter_table("ratelimitbucket", schema=None) as batch_op:
        batch_op.drop_column("previous_hits")
