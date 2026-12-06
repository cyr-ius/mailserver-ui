"""Group service: group management and user membership."""

import logging
from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy import func, or_
from sqlalchemy import text as sql_text
from sqlmodel import col, select
from sqlmodel.ext.asyncio.session import AsyncSession

from ..exceptions import ConflictException
from ..models.group_models import Group, UserGroupLink
from ..models.user_models import User

logger = logging.getLogger(__name__)


def _utcnow() -> datetime:
    """Return the current time, timezone-aware in UTC."""
    return datetime.now(UTC)


# ── Queries ──────────────────────────────────────────────────────────────────


async def list_groups(session: AsyncSession) -> list[Group]:
    """Return every group ordered by name."""
    result = await session.exec(select(Group).order_by(Group.name))
    return list(result.all())


async def get_granted_roles(session: AsyncSession, user_ids: Sequence[int]) -> dict[int, list[str]]:
    """Return, per user id, the roles granted by the groups that user belongs to.

    Resolved for every user in one query so callers listing users do not issue a
    membership lookup per row.
    """
    if not user_ids:
        return {}
    result = await session.exec(
        select(UserGroupLink.user_id, Group.role)
        .join(Group, onclause=col(Group.id) == col(UserGroupLink.group_id))
        .where(col(UserGroupLink.user_id).in_(user_ids))
    )
    granted: dict[int, list[str]] = {}
    for user_id, role in result.all():
        if user_id is not None:
            granted.setdefault(user_id, []).append(role)
    return granted


async def count_active_admins(session: AsyncSession) -> int:
    """Return how many active accounts hold the admin role, directly or through a group.

    Pending changes of the session are flushed first, so the count reflects them.
    """
    admin_members = (
        select(UserGroupLink.user_id)
        .join(Group, onclause=col(Group.id) == col(UserGroupLink.group_id))
        .where(Group.role == "admin")
    )
    result = await session.exec(
        select(func.count())
        .select_from(User)
        .where(
            col(User.is_active),
            or_(col(User.role) == "admin", col(User.id).in_(admin_members)),
        )
    )
    return result.one()


async def _commit_keeping_an_admin(session: AsyncSession, before: int) -> None:
    """Commit the pending change, unless it leaves no active administrator.

    ``before`` is the count taken before the change: an instance that had no
    administrator is not blocked by this rule.
    """
    if before > 0 and await count_active_admins(session) == 0:
        await session.rollback()
        raise ConflictException("This change would leave no active administrator")
    await session.commit()


async def get_group(session: AsyncSession, group_id: int) -> Group | None:
    """Return a group by primary key, or None."""
    return await session.get(Group, group_id)


async def get_group_members(session: AsyncSession, group_id: int) -> list[User]:
    """Return all users in a group, ordered by username."""
    result = await session.exec(
        select(User)
        .join(UserGroupLink, onclause=col(User.id) == col(UserGroupLink.user_id))
        .where(UserGroupLink.group_id == group_id)
        .order_by(col(User.username))
    )
    return list(result.all())


async def count_members(session: AsyncSession, group_ids: Sequence[int]) -> dict[int, int]:
    """Return the number of members of each group, in one query.

    A group without members is absent from the result.
    """
    if not group_ids:
        return {}
    result = await session.exec(
        select(UserGroupLink.group_id, func.count())
        .where(col(UserGroupLink.group_id).in_(group_ids))
        .group_by(col(UserGroupLink.group_id))
    )
    return {group_id: count for group_id, count in result.all() if group_id is not None}


# ── Mutations ────────────────────────────────────────────────────────────────


async def create_group(
    session: AsyncSession, name: str, description: str = "", role: str = "guest"
) -> Group:
    """Create a new group granting ``role`` to its members."""
    group = Group(name=name, description=description, role=role)
    session.add(group)
    await session.commit()
    await session.refresh(group)
    logger.info("Created group: %s (id=%s, role=%s)", group.name, group.id, group.role)
    return group


async def update_group(
    session: AsyncSession,
    group: Group,
    name: str | None = None,
    description: str | None = None,
    role: str | None = None,
) -> Group:
    """Update group name, description and/or granted role.

    Taking the admin role away from the group that holds the last active
    administrator is refused.
    """
    before = await count_active_admins(session)
    if name is not None:
        group.name = name
    if description is not None:
        group.description = description
    if role is not None:
        group.role = role
    group.updated_at = _utcnow()
    session.add(group)
    await _commit_keeping_an_admin(session, before)
    await session.refresh(group)
    logger.info("Updated group: %s (id=%s, role=%s)", group.name, group.id, group.role)
    return group


async def delete_group(session: AsyncSession, group_id: int) -> None:
    """Delete a group and all its memberships, unless it holds the last administrator."""
    group = await session.get(Group, group_id)
    if group is not None:
        before = await count_active_admins(session)
        await session.exec(
            sql_text("DELETE FROM user_group WHERE group_id = :group_id").bindparams(
                group_id=group_id
            )
        )
        await session.delete(group)
        await _commit_keeping_an_admin(session, before)
        logger.info("Deleted group: %s (id=%s)", group.name, group.id)


async def add_user_to_group(session: AsyncSession, group_id: int, user_id: int) -> None:
    """Add a user to a group."""
    await session.exec(
        sql_text(
            "INSERT INTO user_group (user_id, group_id) "
            "VALUES (:user_id, :group_id) "
            "ON CONFLICT DO NOTHING"
        ).bindparams(user_id=user_id, group_id=group_id)
    )
    await session.commit()
    logger.info("Added user %s to group %s", user_id, group_id)


async def remove_user_from_group(session: AsyncSession, group_id: int, user_id: int) -> None:
    """Remove a user from a group, unless that removes the last administrator."""
    before = await count_active_admins(session)
    await session.exec(
        sql_text(
            "DELETE FROM user_group WHERE group_id = :group_id AND user_id = :user_id"
        ).bindparams(group_id=group_id, user_id=user_id)
    )
    await _commit_keeping_an_admin(session, before)
    logger.info("Removed user %s from group %s", user_id, group_id)


async def remove_user_memberships(session: AsyncSession, user_id: int) -> None:
    """Drop every group membership of a user, without committing.

    Called just before deleting the account so the caller can wipe the
    memberships and the user itself in a single transaction.
    """
    await session.exec(
        sql_text("DELETE FROM user_group WHERE user_id = :user_id").bindparams(user_id=user_id)
    )


async def add_users_to_group(session: AsyncSession, group_id: int, user_ids: list[int]) -> None:
    """Add multiple users to a group."""
    for user_id in user_ids:
        await session.exec(
            sql_text(
                "INSERT INTO user_group (user_id, group_id) "
                "VALUES (:user_id, :group_id) "
                "ON CONFLICT DO NOTHING"
            ).bindparams(user_id=user_id, group_id=group_id)
        )
    await session.commit()
    logger.info("Added %s users to group %s", len(user_ids), group_id)
