"""Bind OIDC accounts to their identity and add account preferences.

* ``user.oidc_issuer`` / ``user.oidc_subject``: the (iss, sub) pair of an OIDC
  account, unique. Existing OIDC accounts get theirs at their next sign-in.
* ``user.must_change_password``: set by a password reset done by someone else.
* ``user.theme``: the theme of the account, on every device.
* ``oidcsettings.response_type`` is dropped: the flow is always the
  authorization code flow with PKCE.

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-06 17:12:58.866232
"""

from collections.abc import Sequence

import sqlalchemy as sa
import sqlmodel
from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Apply this revision."""
    with op.batch_alter_table("oidcsettings", schema=None) as batch_op:
        batch_op.drop_column("response_type")

    with op.batch_alter_table("user", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column(
                "must_change_password",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            )
        )
        batch_op.add_column(
            sa.Column(
                "theme",
                sqlmodel.sql.sqltypes.AutoString(length=8),
                nullable=False,
                server_default="auto",
            )
        )
        batch_op.add_column(
            sa.Column("oidc_issuer", sqlmodel.sql.sqltypes.AutoString(length=2048), nullable=True)
        )
        batch_op.add_column(
            sa.Column("oidc_subject", sqlmodel.sql.sqltypes.AutoString(length=255), nullable=True)
        )
        batch_op.create_unique_constraint("uq_user_oidc_identity", ["oidc_issuer", "oidc_subject"])


def downgrade() -> None:
    """Revert this revision."""
    with op.batch_alter_table("user", schema=None) as batch_op:
        batch_op.drop_constraint("uq_user_oidc_identity", type_="unique")
        batch_op.drop_column("oidc_subject")
        batch_op.drop_column("oidc_issuer")
        batch_op.drop_column("theme")
        batch_op.drop_column("must_change_password")

    with op.batch_alter_table("oidcsettings", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column("response_type", sa.VARCHAR(), nullable=False, server_default="code")
        )
