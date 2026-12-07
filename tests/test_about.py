"""Update check (``app.services.update_service``) and ``GET /api/about/update``."""

from collections.abc import Iterator
from typing import Any

import httpx
import pytest

from app.config import get_settings
from app.services import update_service

from .conftest import MakeUser, login_as

pytestmark = pytest.mark.anyio

RELEASE = {
    "tag_name": "v1.4.0",
    "html_url": "https://github.com/cyr-ius/mailserver-ui/releases/tag/v1.4.0",
    "body": "ignored",
}


class _Github:
    """Stands in for ``httpx.AsyncClient``: counts the calls, answers a canned response."""

    def __init__(self, response: httpx.Response | Exception) -> None:
        self.response = response
        self.calls = 0
        self.trust_env: bool | None = None

    def install(self, monkeypatch: pytest.MonkeyPatch) -> None:
        real = httpx.AsyncClient

        def factory(*args: Any, **kwargs: Any) -> httpx.AsyncClient:
            self.trust_env = kwargs.get("trust_env")

            def handler(request: httpx.Request) -> httpx.Response:
                self.calls += 1
                assert str(request.url) == update_service.RELEASE_URL
                if isinstance(self.response, Exception):
                    raise self.response
                return self.response

            return real(*args, transport=httpx.MockTransport(handler), **kwargs)

        monkeypatch.setattr(update_service.httpx, "AsyncClient", factory)


@pytest.fixture(autouse=True)
def _fresh_cache() -> Iterator[None]:
    update_service.reset_cache()
    yield
    update_service.reset_cache()


@pytest.fixture
async def user(client: httpx.AsyncClient, make_user: MakeUser) -> httpx.AsyncClient:
    return login_as(client, await make_user("alice", "guest"))


async def test_the_latest_release_is_reduced_to_its_tag_and_page_and_cached(
    user: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    github = _Github(httpx.Response(200, json=RELEASE))
    github.install(monkeypatch)

    first = await user.get("/api/about/update")
    second = await user.get("/api/about/update")

    assert first.json() == {
        "checked": True,
        "tag_name": "v1.4.0",
        "html_url": RELEASE["html_url"],
    }
    assert second.json() == first.json()
    assert github.calls == 1
    assert github.trust_env is True  # HTTP(S)_PROXY and NO_PROXY apply


async def test_a_disabled_check_never_calls_github(
    user: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    github = _Github(httpx.Response(200, json=RELEASE))
    github.install(monkeypatch)
    monkeypatch.setattr(get_settings(), "update_check_enabled", False)

    response = await user.get("/api/about/update")

    assert response.json() == {"checked": False, "tag_name": None, "html_url": None}
    assert github.calls == 0


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(500),
        httpx.Response(200, content=b"not json"),
        httpx.Response(200, json=["a list"]),
        httpx.Response(200, json={**RELEASE, "html_url": "https://evil.example/x"}),
        httpx.Response(200, json={**RELEASE, "tag_name": "<script>"}),
        httpx.Response(200, content=b'{"tag_name": "' + b"a" * (2 * 1024 * 1024) + b'"}'),
        httpx.ConnectError("unreachable"),
    ],
    ids=["status", "not-json", "not-object", "foreign-url", "bad-tag", "too-large", "network"],
)
async def test_a_failed_lookup_gives_a_neutral_result_and_is_logged(
    user: httpx.AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
    response: httpx.Response | Exception,
) -> None:
    _Github(response).install(monkeypatch)

    result = await user.get("/api/about/update")

    assert result.status_code == 200
    assert result.json() == {"checked": False, "tag_name": None, "html_url": None}
    assert "Update check failed" in caplog.text
