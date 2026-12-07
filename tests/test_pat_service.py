"""Personal access tokens (``app.services.pat_service``).

That a PAT cannot manage tokens is an invariant tested in ``tests/test_depends.py``.
"""

from datetime import UTC, datetime, timedelta

import pytest
from sqlmodel.ext.asyncio.session import AsyncSession

from app.services import pat_service

from .conftest import MakeUser

pytestmark = pytest.mark.anyio


async def test_the_secret_is_given_once_and_only_its_digest_is_stored(
    session: AsyncSession, make_user: MakeUser
) -> None:
    owner = await make_user("bot", "admin")

    pat, raw = await pat_service.create(session, owner, "ci", expires_in_days=30)

    assert raw not in pat.model_dump_json()
    assert pat.token_hash != raw
    authenticated = await pat_service.authenticate(session, raw)
    assert authenticated is not None
    assert authenticated.id == owner.id


async def test_an_expired_token_is_refused(session: AsyncSession, make_user: MakeUser) -> None:
    pat, raw = await pat_service.create(session, await make_user("bot", "admin"), "ci")
    pat.expires_at = datetime.now(UTC) - timedelta(seconds=1)
    session.add(pat)
    await session.commit()

    assert await pat_service.authenticate(session, raw) is None


async def test_a_revoked_token_is_refused(session: AsyncSession, make_user: MakeUser) -> None:
    pat, raw = await pat_service.create(session, await make_user("bot", "admin"), "ci")

    await pat_service.delete_pat(session, pat)

    assert await pat_service.authenticate(session, raw) is None
