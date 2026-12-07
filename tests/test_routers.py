"""Routers (``app.routers``): no blocking call on the event loop."""

import ast
import inspect
from pathlib import Path

import pytest

from app import routers, services

ROUTERS_DIR = Path(routers.__file__).parent

#: Synchronous service functions without I/O, safe to call on the event loop.
PURE_FUNCTIONS = {"mail_service.parse_recipients"}


def _blocking_calls(module: Path) -> list[str]:
    """Return the synchronous service functions called directly in an ``async def``."""
    found = []
    for node in ast.walk(ast.parse(module.read_text(encoding="utf-8"))):
        if not isinstance(node, ast.AsyncFunctionDef):
            continue
        for call in ast.walk(node):
            if not (
                isinstance(call, ast.Call)
                and isinstance(call.func, ast.Attribute)
                and isinstance(call.func.value, ast.Name)
                and call.func.value.id.endswith("_service")
            ):
                continue
            service = getattr(services, call.func.value.id, None)
            function = getattr(service, call.func.attr, None)
            name = f"{call.func.value.id}.{call.func.attr}"
            if name in PURE_FUNCTIONS:
                continue
            if callable(function) and not inspect.iscoroutinefunction(function):
                found.append(f"{node.name}: {call.func.value.id}.{call.func.attr}")
    return found


@pytest.mark.parametrize("module", sorted(ROUTERS_DIR.glob("*.py")), ids=lambda p: p.name)
def test_async_routes_run_blocking_services_in_a_thread(module: Path) -> None:
    """A blocking call (``docker exec``, SMTP…) in an async route freezes the worker."""
    assert _blocking_calls(module) == []
