"""Error handlers (``app.exceptions``): nothing internal reaches the client."""

import json

import pytest
from starlette.requests import Request

from app.exceptions import unexpected_error_handler

pytestmark = pytest.mark.anyio


async def test_unexpected_error_returns_a_neutral_message(
    caplog: pytest.LogCaptureFixture,
) -> None:
    request = Request({"type": "http", "method": "GET", "path": "/api/boom", "headers": []})
    error = RuntimeError("SELECT secret FROM user WHERE id = 1")

    response = await unexpected_error_handler(request, error)

    assert response.status_code == 500
    assert json.loads(bytes(response.body)) == {"detail": "Internal server error"}
    # The trace stays on the server side.
    assert caplog.records[-1].exc_info and caplog.records[-1].exc_info[1] is error
