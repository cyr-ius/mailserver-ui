"""Pending action routes (``app.routers.pending_actions``).

Authentication and role checks are covered in ``tests/test_depends.py``.
"""

from datetime import UTC, datetime

import httpx
import pytest
from sqlmodel.ext.asyncio.session import AsyncSession

from app.services import container, pending_action_service

from .conftest import MakeUser, login_as

pytestmark = pytest.mark.anyio


async def test_pending_actions_are_dismissed_one_by_one_or_all_at_once(
    client: httpx.AsyncClient,
    make_user: MakeUser,
    session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    long_ago = datetime(2020, 1, 1, tzinfo=UTC)
    monkeypatch.setattr(container, "started_at", lambda *, timeout: long_ago)
    login_as(client, await make_user("root", "admin"))
    for key in ("postfix", "dkim", "rspamd"):
        await pending_action_service.mark_restart_required(session, key=key, title=key)

    one = await client.delete("/api/pending-actions/dkim")
    unknown = await client.delete("/api/pending-actions/never-pending")
    left = (await client.get("/api/pending-actions")).json()
    everything = await client.delete("/api/pending-actions")

    assert (one.status_code, unknown.status_code, everything.status_code) == (204, 204, 204)
    assert sorted(item["key"] for item in left["items"]) == ["postfix", "rspamd"]
    assert (await client.get("/api/pending-actions")).json()["count"] == 0
