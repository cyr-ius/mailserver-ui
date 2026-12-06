"""User service (``app.services.user_service``): OIDC accounts."""

import pytest
from sqlmodel.ext.asyncio.session import AsyncSession

from app.auth import Role, SessionUser
from app.exceptions import ConflictException
from app.services import user_service

from .conftest import MakeUser

pytestmark = pytest.mark.anyio

ISSUER = "https://idp.example.test"


def _principal(username: str, role: Role = "guest") -> SessionUser:
    return SessionUser(username=username, display_name=username, role=role, provider="oidc")


async def test_oidc_account_is_bound_to_its_issuer_and_subject(
    session: AsyncSession, make_user: MakeUser
) -> None:
    first = await user_service.upsert_oidc_user(
        session, _principal("alice"), issuer=ISSUER, subject="sub-alice"
    )
    # The provider lets the user rename themselves: the account stays the same.
    renamed = await user_service.upsert_oidc_user(
        session, _principal("alice-renamed"), issuer=ISSUER, subject="sub-alice"
    )
    assert renamed.username == first.username == "alice"

    # Another identity asserting the same username, or a local account's, is refused.
    await make_user("bob")
    for username in ("alice", "bob"):
        with pytest.raises(ConflictException):
            await user_service.upsert_oidc_user(
                session, _principal(username), issuer=ISSUER, subject="sub-mallory"
            )


async def test_oidc_sync_never_removes_the_last_administrator(
    session: AsyncSession, make_user: MakeUser
) -> None:
    admin = _principal("root-sso", "admin")
    await user_service.upsert_oidc_user(session, admin, issuer=ISSUER, subject="sub-root")
    demoted = _principal("root-sso", "guest")

    kept = await user_service.upsert_oidc_user(session, demoted, issuer=ISSUER, subject="sub-root")
    assert kept.role == "admin"

    # Once another administrator exists, the group claims apply again.
    await make_user("other-admin", "admin")
    synced = await user_service.upsert_oidc_user(
        session, demoted, issuer=ISSUER, subject="sub-root"
    )
    assert synced.role == "guest"
