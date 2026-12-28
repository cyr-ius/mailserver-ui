"""Pending operator actions (``app.services.pending_action_service``)."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlmodel.ext.asyncio.session import AsyncSession

from app.exceptions import BadGatewayException
from app.services import container, pending_action_service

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


async def test_a_restart_made_outside_the_application_clears_only_earlier_changes(
    session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    await pending_action_service.mark_restart_required(session, key="before", title="Before")
    await pending_action_service.mark_restart_required(session, key="after", title="After")
    restart = datetime.now(UTC) + timedelta(minutes=1)
    after = next(a for a in await pending_action_service.list_all(session) if a.key == "after")
    after.updated_at = restart + timedelta(minutes=1)
    session.add(after)
    await session.commit()

    def unreachable(*, timeout: int) -> datetime:
        raise BadGatewayException("Docker does not answer")

    monkeypatch.setattr(container, "started_at", unreachable)
    await pending_action_service.clear_applied(session)
    assert (await pending_action_service.summary(session)).count == 2

    monkeypatch.setattr(container, "started_at", lambda *, timeout: restart)
    await pending_action_service.clear_applied(session)
    summary = await pending_action_service.summary(session)
    assert [item.key for item in summary.items] == ["after"]
