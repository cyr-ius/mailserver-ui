"""Pending operator actions (``app.services.pending_action_service``)."""

import pytest
from sqlmodel.ext.asyncio.session import AsyncSession

from app.services import pending_action_service

pytestmark = pytest.mark.anyio


async def test_an_area_changed_twice_waits_for_a_single_restart(session: AsyncSession) -> None:
    await pending_action_service.mark_restart_required(session, key="postfix", title="First")
    await pending_action_service.mark_restart_required(session, key="postfix", title="Second")
    await pending_action_service.mark_restart_required(session, key="dkim", title="DKIM")

    summary = await pending_action_service.summary(session)

    assert summary.count == 2
    assert {item.key: item.title for item in summary.items} == {
        "postfix": "Second",
        "dkim": "DKIM",
    }
