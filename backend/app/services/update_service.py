"""Latest-release lookup for the About page.

The browser never calls GitHub (the Content-Security-Policy forbids it): the
backend does, through the proxy of the environment (``HTTP_PROXY``,
``HTTPS_PROXY``, ``NO_PROXY``), and hands the UI only the two fields it shows.
The result is cached in memory, failures included, so a GitHub outage or a
click-happy administrator cannot turn into a stream of outbound requests.
"""

import json
import logging
import re
import time
from typing import Any

import httpx
from pydantic import BaseModel

from ..config import DEFAULT_TIMEOUT, get_settings

logger = logging.getLogger(__name__)

#: Repository whose releases are checked.
REPOSITORY = "cyr-ius/mailserver-ui"
RELEASE_URL = f"https://api.github.com/repos/{REPOSITORY}/releases/latest"
# A successful lookup is kept an hour; a failed one a few minutes.
_CACHE_TTL_S = 3600.0
_FAILURE_TTL_S = 300.0
# Largest GitHub answer read: a release document is a few kilobytes.
_MAX_RESPONSE_BYTES = 1024 * 1024
_TAG_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$")
_URL_PREFIX = f"https://github.com/{REPOSITORY}/"


class UpdateInfo(BaseModel):
    """Outcome of the update check.

    ``checked`` is false when the check is disabled or could not be done; the
    release fields are then empty.
    """

    checked: bool = False
    tag_name: str | None = None
    html_url: str | None = None


# Cache: (monotonic timestamp, result).
_cache: tuple[float, UpdateInfo] | None = None


def reset_cache() -> None:
    """Forget the cached result."""
    global _cache
    _cache = None


async def _fetch_release() -> dict[str, Any]:
    """Return the JSON object of the latest release, with a bounded read."""
    # ``trust_env`` makes httpx honour HTTP_PROXY, HTTPS_PROXY and NO_PROXY.
    async with (
        httpx.AsyncClient(timeout=DEFAULT_TIMEOUT, trust_env=True) as client,
        client.stream(
            "GET", RELEASE_URL, headers={"Accept": "application/vnd.github+json"}
        ) as resp,
    ):
        if resp.status_code != httpx.codes.OK:
            raise ValueError(f"HTTP {resp.status_code}")
        body = bytearray()
        async for chunk in resp.aiter_bytes():
            body.extend(chunk)
            if len(body) > _MAX_RESPONSE_BYTES:
                raise ValueError("response too large")
    document = json.loads(body)
    if not isinstance(document, dict):
        raise ValueError("unexpected response")
    return document


def _extract(document: dict[str, Any]) -> UpdateInfo:
    """Keep the tag name and the release page, only when they look right."""
    tag, url = document.get("tag_name"), document.get("html_url")
    if not isinstance(tag, str) or not _TAG_PATTERN.match(tag):
        raise ValueError("invalid tag name")
    if not isinstance(url, str) or not url.startswith(_URL_PREFIX) or len(url) > 512:
        raise ValueError("invalid release URL")
    return UpdateInfo(checked=True, tag_name=tag, html_url=url)


async def latest_release() -> UpdateInfo:
    """Return the latest GitHub release, cached; a neutral result on any failure."""
    global _cache
    if not get_settings().update_check_enabled:
        return UpdateInfo()
    now = time.monotonic()
    if _cache is not None:
        stamp, cached = _cache
        if now - stamp < (_CACHE_TTL_S if cached.checked else _FAILURE_TTL_S):
            return cached
    try:
        info = _extract(await _fetch_release())
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning("Update check failed: %s", exc)
        info = UpdateInfo()
    _cache = (now, info)
    return info
