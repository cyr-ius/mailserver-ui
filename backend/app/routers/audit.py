"""Audit trail endpoints (admin only).

The trail is append-only: it is read here, and written from the services that
perform the audited actions. There is no endpoint to create or edit an entry.
"""

import logging
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from sqlmodel.ext.asyncio.session import AsyncSession

from ..auth import SessionUser
from ..depends import get_session, require_admin
from ..models.audit_models import AuditLog, AuditLogPublic, AuditPage
from ..services import audit_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/audit", tags=["audit"])

# Mirrors the keys of ``audit_service.SORT_COLUMNS``; FastAPI rejects anything else.
AuditSortColumn = Literal["time", "actor", "action", "target", "status", "ip"]

SessionDep = Annotated[AsyncSession, Depends(get_session)]
AdminDep = Annotated[SessionUser, Depends(require_admin)]


def _to_public(entry: AuditLog) -> AuditLogPublic:
    """Convert an audit table row into its API schema."""
    return AuditLogPublic.model_validate(entry.model_dump())


@router.get("", response_model=AuditPage)
async def list_audit_entries(
    session: SessionDep,
    _admin: AdminDep,
    actor: Annotated[str, Query(max_length=255)] = "",
    action: Annotated[str, Query(max_length=64)] = "",
    category: Annotated[str, Query(max_length=32)] = "",
    status: Annotated[str, Query(max_length=16)] = "",
    q: Annotated[str, Query(max_length=255)] = "",
    sort: Annotated[AuditSortColumn, Query()] = "time",
    order: Annotated[Literal["asc", "desc"], Query()] = "desc",
    limit: Annotated[int, Query(ge=1, le=audit_service.MAX_PAGE_SIZE)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> AuditPage:
    """Return a page of audit entries, newest first unless sorted otherwise (admin only).

    ``q`` searches the actor, action, target, detail and address.
    """
    entries, total = await audit_service.list_entries(
        session,
        actor=actor,
        action=action,
        category=category,
        status=status,
        search=q,
        sort=sort,
        descending=order == "desc",
        limit=limit,
        offset=offset,
    )
    return AuditPage(items=[_to_public(entry) for entry in entries], total=total)
