"""Baseline schema.

The schema as it stood when Alembic was introduced. A database created before
Alembic already holds some of these tables (``create_all`` on startup): only
the missing ones are created, after ``app.database`` has brought the existing
ones up to this definition.

Revision ID: 0001
Revises:
Create Date: 2026-12-04 20:21:04.844978
"""

from collections.abc import Sequence

import sqlalchemy as sa
import sqlmodel
from alembic import op

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _exists(table: str) -> bool:
    """Return True when ``table`` already exists (database created before Alembic)."""
    return sa.inspect(op.get_bind()).has_table(table)


def upgrade() -> None:
    """Apply this revision."""
    if not _exists("auditlog"):
        op.create_table(
            "auditlog",
            sa.Column("actor", sqlmodel.sql.sqltypes.AutoString(length=255), nullable=False),
            sa.Column("category", sqlmodel.sql.sqltypes.AutoString(length=32), nullable=False),
            sa.Column("action", sqlmodel.sql.sqltypes.AutoString(length=64), nullable=False),
            sa.Column("target", sqlmodel.sql.sqltypes.AutoString(length=255), nullable=False),
            sa.Column("status", sqlmodel.sql.sqltypes.AutoString(length=16), nullable=False),
            sa.Column("detail", sqlmodel.sql.sqltypes.AutoString(length=2000), nullable=False),
            sa.Column("ip", sqlmodel.sql.sqltypes.AutoString(length=64), nullable=False),
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("created_at", sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
            sa.PrimaryKeyConstraint("id"),
        )
        with op.batch_alter_table("auditlog", schema=None) as batch_op:
            batch_op.create_index(batch_op.f("ix_auditlog_action"), ["action"], unique=False)
            batch_op.create_index(batch_op.f("ix_auditlog_actor"), ["actor"], unique=False)
            batch_op.create_index(batch_op.f("ix_auditlog_category"), ["category"], unique=False)
            batch_op.create_index(
                batch_op.f("ix_auditlog_created_at"), ["created_at"], unique=False
            )

    if not _exists("group"):
        op.create_table(
            "group",
            sa.Column("name", sqlmodel.sql.sqltypes.AutoString(length=255), nullable=False),
            sa.Column("description", sqlmodel.sql.sqltypes.AutoString(length=1024), nullable=False),
            sa.Column("role", sqlmodel.sql.sqltypes.AutoString(length=32), nullable=False),
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("created_at", sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
            sa.Column("updated_at", sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
            sa.PrimaryKeyConstraint("id"),
        )
        with op.batch_alter_table("group", schema=None) as batch_op:
            batch_op.create_index(batch_op.f("ix_group_name"), ["name"], unique=True)

    if not _exists("mailsettings"):
        op.create_table(
            "mailsettings",
            sa.Column("enabled", sa.Boolean(), nullable=False),
            sa.Column("host", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
            sa.Column("port", sa.Integer(), nullable=False),
            sa.Column("username", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
            sa.Column("use_tls", sa.Boolean(), nullable=False),
            sa.Column("use_ssl", sa.Boolean(), nullable=False),
            sa.Column("from_address", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
            sa.Column("recipients", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
            sa.Column("notify_auth_events", sa.Boolean(), nullable=False),
            sa.Column("notify_audit_events", sa.Boolean(), nullable=False),
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("password", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
            sa.Column("updated_at", sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
            sa.PrimaryKeyConstraint("id"),
        )

    if not _exists("oidcsettings"):
        op.create_table(
            "oidcsettings",
            sa.Column("enabled", sa.Boolean(), nullable=False),
            sa.Column("issuer", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
            sa.Column("client_id", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
            sa.Column("redirect_uri", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
            sa.Column(
                "post_logout_redirect_uri", sqlmodel.sql.sqltypes.AutoString(), nullable=False
            ),
            sa.Column("response_type", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
            sa.Column("scope", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
            sa.Column("oidc_only", sa.Boolean(), nullable=False),
            sa.Column("admin_group_claim", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
            sa.Column("admin_group", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
            sa.Column("manager_group_claim", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
            sa.Column("manager_group", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
            sa.Column("restrict_to_groups", sa.Boolean(), nullable=False),
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("client_secret", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
            sa.Column("updated_at", sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
            sa.PrimaryKeyConstraint("id"),
        )

    if not _exists("pendingaction"):
        op.create_table(
            "pendingaction",
            sa.Column("key", sqlmodel.sql.sqltypes.AutoString(length=128), nullable=False),
            sa.Column("title", sqlmodel.sql.sqltypes.AutoString(length=255), nullable=False),
            sa.Column("detail", sqlmodel.sql.sqltypes.AutoString(length=500), nullable=False),
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("created_at", sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
            sa.Column("updated_at", sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
            sa.PrimaryKeyConstraint("id"),
        )
        with op.batch_alter_table("pendingaction", schema=None) as batch_op:
            batch_op.create_index(batch_op.f("ix_pendingaction_key"), ["key"], unique=True)

    if not _exists("user"):
        op.create_table(
            "user",
            sa.Column("username", sqlmodel.sql.sqltypes.AutoString(length=255), nullable=False),
            sa.Column("display_name", sqlmodel.sql.sqltypes.AutoString(length=255), nullable=False),
            sa.Column("role", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
            sa.Column("provider", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
            sa.Column("is_active", sa.Boolean(), nullable=False),
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("password_hash", sqlmodel.sql.sqltypes.AutoString(), nullable=True),
            sa.Column("created_at", sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
            sa.Column("updated_at", sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
            sa.Column("last_login_at", sqlmodel.sql.sqltypes.UTCDateTime(), nullable=True),
            sa.PrimaryKeyConstraint("id"),
        )
        with op.batch_alter_table("user", schema=None) as batch_op:
            batch_op.create_index(batch_op.f("ix_user_username"), ["username"], unique=True)

    if not _exists("pat"):
        op.create_table(
            "pat",
            sa.Column("name", sqlmodel.sql.sqltypes.AutoString(length=255), nullable=False),
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("user_id", sa.Integer(), nullable=False),
            sa.Column("token_hint", sqlmodel.sql.sqltypes.AutoString(length=32), nullable=False),
            sa.Column("token_hash", sqlmodel.sql.sqltypes.AutoString(length=64), nullable=False),
            sa.Column("created_at", sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
            sa.Column("expires_at", sqlmodel.sql.sqltypes.UTCDateTime(), nullable=True),
            sa.Column("last_used_at", sqlmodel.sql.sqltypes.UTCDateTime(), nullable=True),
            sa.ForeignKeyConstraint(
                ["user_id"],
                ["user.id"],
            ),
            sa.PrimaryKeyConstraint("id"),
        )
        with op.batch_alter_table("pat", schema=None) as batch_op:
            batch_op.create_index(batch_op.f("ix_pat_token_hash"), ["token_hash"], unique=True)
            batch_op.create_index(batch_op.f("ix_pat_user_id"), ["user_id"], unique=False)

    if not _exists("user_group"):
        op.create_table(
            "user_group",
            sa.Column("user_id", sa.Integer(), nullable=False),
            sa.Column("group_id", sa.Integer(), nullable=False),
            sa.ForeignKeyConstraint(
                ["group_id"],
                ["group.id"],
            ),
            sa.ForeignKeyConstraint(
                ["user_id"],
                ["user.id"],
            ),
            sa.PrimaryKeyConstraint("user_id", "group_id"),
        )


def downgrade() -> None:
    """Revert this revision."""
    op.drop_table("user_group")
    with op.batch_alter_table("pat", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_pat_user_id"))
        batch_op.drop_index(batch_op.f("ix_pat_token_hash"))

    op.drop_table("pat")
    with op.batch_alter_table("user", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_user_username"))

    op.drop_table("user")
    with op.batch_alter_table("pendingaction", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_pendingaction_key"))

    op.drop_table("pendingaction")
    op.drop_table("oidcsettings")
    op.drop_table("mailsettings")
    with op.batch_alter_table("group", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_group_name"))

    op.drop_table("group")
    with op.batch_alter_table("auditlog", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_auditlog_created_at"))
        batch_op.drop_index(batch_op.f("ix_auditlog_category"))
        batch_op.drop_index(batch_op.f("ix_auditlog_actor"))
        batch_op.drop_index(batch_op.f("ix_auditlog_action"))

    op.drop_table("auditlog")
