"""Group routes (``app.routers.groups``): nominal cases and business errors.

Authentication and role checks are covered in ``tests/test_depends.py``; the
last-administrator rule in ``tests/test_group_service.py``.
"""

import httpx
import pytest

from app.depends import MAX_PAGE_SIZE

from .conftest import MakeUser, login_as

pytestmark = pytest.mark.anyio


@pytest.fixture
async def admin(client: httpx.AsyncClient, make_user: MakeUser) -> httpx.AsyncClient:
    """The client, signed in as the administrator ``root``."""
    return login_as(client, await make_user("root", "admin"))


async def test_a_group_grants_its_role_to_its_members(
    admin: httpx.AsyncClient, make_user: MakeUser
) -> None:
    alice = await make_user("alice", "guest")
    bob = await make_user("bob", "guest")
    created = await admin.post("/api/groups", json={"name": "ops", "role": "mailbox_manager"})
    assert created.status_code == 201
    group_id = created.json()["id"]

    added = await admin.post(
        f"/api/groups/{group_id}/members/batch", json={"user_ids": [alice.id, bob.id]}
    )
    assert added.status_code == 204
    oversized = await admin.post(
        f"/api/groups/{group_id}/members/batch",
        json={"user_ids": [alice.id] * (MAX_PAGE_SIZE + 1)},
    )
    assert oversized.status_code == 422
    members = (await admin.get(f"/api/groups/{group_id}/members")).json()
    assert {m["username"]: m["effective_role"] for m in members} == {
        "alice": "mailbox_manager",
        "bob": "mailbox_manager",
    }
    await admin.post("/api/groups", json={"name": "empty", "role": "guest"})
    listed = (await admin.get("/api/groups")).json()
    assert [(g["name"], g["member_count"]) for g in listed] == [("empty", 0), ("ops", 2)]

    removed = await admin.delete(f"/api/groups/{group_id}/members/{bob.id}")
    assert removed.status_code == 204
    assert [m["username"] for m in (await admin.get(f"/api/groups/{group_id}/members")).json()] == [
        "alice"
    ]

    trail = (await admin.get("/api/audit", params={"q": "group.member"})).json()["items"]
    assert [(e["actor"], e["action"], e["target"], e["detail"], e["ip"]) for e in trail] == [
        (
            "root",
            "group.member.remove",
            "ops",
            "Role: mailbox_manager, members: bob",
            "203.0.113.10",
        ),
        (
            "root",
            "group.member.add",
            "ops",
            "Role: mailbox_manager, members: alice, bob",
            "203.0.113.10",
        ),
    ]


async def test_a_group_is_renamed_then_deleted(admin: httpx.AsyncClient) -> None:
    group_id = (await admin.post("/api/groups", json={"name": "ops", "role": "guest"})).json()["id"]

    renamed = await admin.patch(
        f"/api/groups/{group_id}", json={"name": "support", "description": "L1", "role": "guest"}
    )
    assert renamed.status_code == 200
    assert (renamed.json()["name"], renamed.json()["description"]) == ("support", "L1")

    assert (await admin.delete(f"/api/groups/{group_id}")).status_code == 204
    assert (await admin.get("/api/groups")).json() == []


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("PATCH", "/api/groups/9999", {"name": "x", "role": "guest"}),
        ("DELETE", "/api/groups/9999", None),
        ("GET", "/api/groups/9999/members", None),
        ("POST", "/api/groups/9999/members/1", None),
        ("DELETE", "/api/groups/9999/members/1", None),
        ("POST", "/api/groups/9999/members/batch", {"user_ids": [1]}),
    ],
)
async def test_an_unknown_group_is_not_found(
    admin: httpx.AsyncClient, method: str, path: str, body: dict[str, object] | None
) -> None:
    assert (await admin.request(method, path, json=body)).status_code == 404


async def test_adding_an_unknown_user_is_refused_and_adds_nobody(
    admin: httpx.AsyncClient, make_user: MakeUser
) -> None:
    alice = await make_user("alice", "guest")
    group_id = (await admin.post("/api/groups", json={"name": "ops", "role": "guest"})).json()["id"]

    assert (await admin.post(f"/api/groups/{group_id}/members/9999")).status_code == 404
    batch = await admin.post(
        f"/api/groups/{group_id}/members/batch", json={"user_ids": [alice.id, 9999]}
    )
    assert batch.status_code == 404
    assert (await admin.get(f"/api/groups/{group_id}/members")).json() == []


@pytest.mark.parametrize(
    "body", [{"name": "", "role": "guest"}, {"name": "ops", "role": "superuser"}]
)
async def test_a_group_needs_a_name_and_a_known_role(
    admin: httpx.AsyncClient, body: dict[str, str]
) -> None:
    assert (await admin.post("/api/groups", json=body)).status_code == 422
