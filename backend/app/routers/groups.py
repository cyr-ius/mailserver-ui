"""Group management endpoints."""

import logging
from itertools import batched
from typing import Annotated

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlmodel.ext.asyncio.session import AsyncSession

from ..auth import SessionUser
from ..depends import MAX_PAGE_SIZE, AuditDep, PageDep, get_session, require_admin
from ..exceptions import NotFoundException
from ..models.group_models import Group, GroupPublic, GroupWithMembers, GroupWrite
from ..models.user_models import UserPublic
from ..services import group_service, user_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/groups", tags=["groups"])

SessionDep = Annotated[AsyncSession, Depends(get_session)]
AdminDep = Annotated[SessionUser, Depends(require_admin)]


class AddUsersPayload(BaseModel):
    """Payload for adding multiple users to a group."""

    # Bounded like a page of the user list the selection comes from.
    user_ids: list[int] = Field(max_length=MAX_PAGE_SIZE)


#: Members named in one audit entry, so that its detail is not truncated.
_AUDITED_MEMBERS = 20


def _membership(group: Group, *usernames: str) -> str:
    """Return the audit detail of a membership change: the role granted and the members."""
    return f"Role: {group.role}, members: {', '.join(usernames)}"


@router.get("", response_model=list[GroupWithMembers])
async def list_groups(
    session: SessionDep,
    _admin: AdminDep,
    page: PageDep,
) -> list[GroupWithMembers]:
    """List the groups with their member count (admin only, paginated)."""
    groups = page.apply(await group_service.list_groups(session))
    counts = await group_service.count_members(session, [group.id or 0 for group in groups])
    return [
        GroupWithMembers(
            id=group.id or 0,
            name=group.name,
            description=group.description,
            role=group.role,
            created_at=group.created_at,
            updated_at=group.updated_at,
            member_count=counts.get(group.id or 0, 0),
        )
        for group in groups
    ]


@router.post("", response_model=GroupPublic, status_code=status.HTTP_201_CREATED)
async def create_group(
    payload: GroupWrite,
    session: SessionDep,
    _admin: AdminDep,
    audit: AuditDep,
) -> GroupPublic:
    """Create a new group granting a role to its members (admin only)."""
    group = await group_service.create_group(
        session, payload.name, payload.description, payload.role
    )
    await audit.record("user", "group.create", target=group.name, detail=f"Role: {group.role}")
    return GroupPublic.model_validate(group, from_attributes=True)


@router.patch("/{group_id}", response_model=GroupPublic)
async def update_group(
    group_id: int,
    payload: GroupWrite,
    session: SessionDep,
    _admin: AdminDep,
    audit: AuditDep,
) -> GroupPublic:
    """Update a group's name, description and granted role (admin only)."""
    group = await group_service.get_group(session, group_id)
    if group is None:
        raise NotFoundException("Group", group_id)
    before = f"{group.name} ({group.role})"
    updated = await group_service.update_group(
        session, group, payload.name, payload.description, payload.role
    )
    await audit.record(
        "user",
        "group.update",
        target=updated.name,
        detail=f"{before} -> {updated.name} ({updated.role})",
    )
    return GroupPublic.model_validate(updated, from_attributes=True)


@router.delete("/{group_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_group(
    group_id: int,
    session: SessionDep,
    _admin: AdminDep,
    audit: AuditDep,
) -> None:
    """Delete a group (admin only)."""
    group = await group_service.get_group(session, group_id)
    if group is None:
        raise NotFoundException("Group", group_id)
    await group_service.delete_group(session, group_id)
    await audit.record("user", "group.delete", target=group.name, detail=f"Role: {group.role}")


@router.get("/{group_id}/members", response_model=list[UserPublic])
async def get_group_members(
    group_id: int,
    session: SessionDep,
    _admin: AdminDep,
    page: PageDep,
) -> list[UserPublic]:
    """Get the members of a group (admin only, paginated)."""
    group = await group_service.get_group(session, group_id)
    if group is None:
        raise NotFoundException("Group", group_id)
    members = page.apply(await group_service.get_group_members(session, group_id))
    return await user_service.to_public_many(session, members)


# Declared before /{user_id}: a literal path segment must be matched before the
# catch-all converter, otherwise "batch" is parsed as a user id.
@router.post("/{group_id}/members/batch", status_code=status.HTTP_204_NO_CONTENT)
async def add_users_to_group(
    group_id: int,
    payload: AddUsersPayload,
    session: SessionDep,
    _admin: AdminDep,
    audit: AuditDep,
) -> None:
    """Add multiple users to a group (admin only)."""
    group = await group_service.get_group(session, group_id)
    if group is None:
        raise NotFoundException("Group", group_id)
    usernames = []
    for user_id in payload.user_ids:
        user = await user_service.get_user(session, user_id)
        if user is None:
            raise NotFoundException("User", user_id)
        usernames.append(user.username)
    await group_service.add_users_to_group(session, group_id, payload.user_ids)
    for names in batched(usernames, _AUDITED_MEMBERS, strict=False):
        await audit.record(
            "user", "group.member.add", target=group.name, detail=_membership(group, *names)
        )


@router.post("/{group_id}/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def add_user_to_group(
    group_id: int,
    user_id: int,
    session: SessionDep,
    _admin: AdminDep,
    audit: AuditDep,
) -> None:
    """Add a user to a group (admin only)."""
    group = await group_service.get_group(session, group_id)
    if group is None:
        raise NotFoundException("Group", group_id)
    user = await user_service.get_user(session, user_id)
    if user is None:
        raise NotFoundException("User", user_id)
    await group_service.add_user_to_group(session, group_id, user_id)
    await audit.record(
        "user", "group.member.add", target=group.name, detail=_membership(group, user.username)
    )


@router.delete("/{group_id}/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_user_from_group(
    group_id: int,
    user_id: int,
    session: SessionDep,
    _admin: AdminDep,
    audit: AuditDep,
) -> None:
    """Remove a user from a group (admin only)."""
    group = await group_service.get_group(session, group_id)
    if group is None:
        raise NotFoundException("Group", group_id)
    user = await user_service.get_user(session, user_id)
    await group_service.remove_user_from_group(session, group_id, user_id)
    await audit.record(
        "user",
        "group.member.remove",
        target=group.name,
        detail=_membership(group, user.username if user else f"#{user_id}"),
    )
