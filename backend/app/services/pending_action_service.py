"""Tracks pending operator actions — currently, only "restart the mailserver".

Saving a docker-mailserver config file that is only read at container startup
leaves the running container out of sync with it until the next restart.
Rather than scattering that warning across every settings page, each such write
calls :func:`mark_restart_required`, which registers or refreshes one row per
area; the navbar bell reads the aggregate through :func:`list_all`.

The mailserver may also be restarted outside this application (``docker
restart``, Compose, a host reboot): :func:`clear_applied` compares each change
with the start time of the container to drop those already applied.
"""

import asyncio
import logging
from datetime import UTC, datetime

from sqlmodel import col, delete, select
from sqlmodel.ext.asyncio.session import AsyncSession

from ..config import get_settings
from ..exceptions import BadGatewayException
from ..models.pending_action_models import (
    PendingAction,
    PendingActionPublic,
    PendingActionsSummary,
)
from . import container

logger = logging.getLogger(__name__)


async def mark_restart_required(
    session: AsyncSession, *, key: str, title: str, detail: str = ""
) -> None:
    """Register a pending restart for ``key``, refreshing it if already pending.

    Failing to record this is logged and swallowed: the settings write it
    describes already succeeded, and must not be undone by a bookkeeping error.
    """
    try:
        result = await session.exec(select(PendingAction).where(col(PendingAction.key) == key))
        existing = result.first()
        if existing:
            existing.title = title
            existing.detail = detail
            existing.updated_at = datetime.now(UTC)
            session.add(existing)
        else:
            session.add(PendingAction(key=key, title=title, detail=detail))
        await session.commit()
    except Exception as exc:  # noqa: BLE001 — the settings write already happened
        await session.rollback()
        logger.error("Failed to record pending action %s: %s", key, exc)


async def list_all(session: AsyncSession) -> list[PendingAction]:
    """Return every pending action, newest change first."""
    result = await session.exec(
        select(PendingAction).order_by(col(PendingAction.updated_at).desc())
    )
    return list(result.all())


async def clear(session: AsyncSession, key: str) -> None:
    """Dismiss a single pending action; a missing ``key`` is not an error."""
    result = await session.exec(select(PendingAction).where(col(PendingAction.key) == key))
    existing = result.first()
    if existing:
        await session.delete(existing)
        await session.commit()


async def clear_all(session: AsyncSession) -> None:
    """Dismiss every pending action, e.g. once the mailserver has been restarted."""
    result = await session.exec(select(PendingAction))
    for item in result.all():
        await session.delete(item)
    await session.commit()


async def clear_applied(session: AsyncSession) -> None:
    """Dismiss the actions recorded before the mailserver container last started.

    Docker is asked only when something is pending. When it does not answer, the
    list is kept as is: an action must not vanish without proof of a restart.
    """
    if not await list_all(session):
        return
    try:
        started_at = await asyncio.to_thread(
            container.started_at, timeout=get_settings().mailserver_command_timeout
        )
    except BadGatewayException as exc:
        logger.warning("Cannot tell whether the mailserver restarted: %s", exc)
        return
    # One conditional statement: a change saved meanwhile stays pending.
    await session.exec(delete(PendingAction).where(col(PendingAction.updated_at) < started_at))
    await session.commit()


async def summary(session: AsyncSession) -> PendingActionsSummary:
    """Return every pending action in the shape the API responds with."""
    items = await list_all(session)
    public = [PendingActionPublic.model_validate(item.model_dump()) for item in items]
    return PendingActionsSummary(items=public, count=len(public))
