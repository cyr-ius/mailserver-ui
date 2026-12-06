"""Group service (``app.services.group_service``): the last administrator."""

from collections.abc import Awaitable, Callable

import pytest
from sqlmodel.ext.asyncio.session import AsyncSession

from app.exceptions import ConflictException
from app.models.group_models import Group
from app.services import group_service

from .conftest import MakeUser

pytestmark = pytest.mark.anyio

Change = Callable[[AsyncSession, Group, int], Awaitable[object]]


async def _demote(session: AsyncSession, group: Group, _user_id: int) -> object:
    return await group_service.update_group(session, group, role="guest")


async def _remove_member(session: AsyncSession, group: Group, user_id: int) -> object:
    return await group_service.remove_user_from_group(session, group.id or 0, user_id)


async def _delete_group(session: AsyncSession, group: Group, _user_id: int) -> object:
    return await group_service.delete_group(session, group.id or 0)


@pytest.mark.parametrize("change", [_demote, _remove_member, _delete_group])
async def test_group_change_cannot_remove_the_last_administrator(
    session: AsyncSession, make_user: MakeUser, change: Change
) -> None:
    # The only administrator holds the role through a group, not on the account.
    user = await make_user("alice", "guest")
    group = await group_service.create_group(session, "admins", role="admin")
    group_id, user_id = group.id or 0, user.id or 0
    await group_service.add_user_to_group(session, group_id, user_id)

    with pytest.raises(ConflictException):
        await change(session, group, user_id)
    assert await group_service.count_active_admins(session) == 1

    # With another administrator, the same change goes through.
    await make_user("bob", "admin")
    current = await group_service.get_group(session, group_id)
    assert current is not None
    await change(session, current, user_id)
    assert await group_service.count_active_admins(session) == 1
