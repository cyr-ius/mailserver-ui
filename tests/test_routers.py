"""Routers (``app.routers``): no blocking call on the event loop, every change audited."""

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


#: State-changing routes that leave no audit entry: they only touch display state.
UNAUDITED_ROUTES = {"set_own_theme", "clear_all_pending_actions", "clear_pending_action"}


def _is_change(node: ast.AsyncFunctionDef | ast.FunctionDef) -> bool:
    """Tell whether a function is decorated as a state-changing route."""
    return any(
        isinstance(decorator, ast.Call)
        and isinstance(decorator.func, ast.Attribute)
        and decorator.func.attr in {"post", "put", "patch", "delete"}
        for decorator in node.decorator_list
    )


def _is_audited(node: ast.AST) -> bool:
    """Tell whether a function calls ``audit.record`` or ``audit_service.record``."""
    return any(
        isinstance(call, ast.Call)
        and ast.unparse(call.func) in {"audit.record", "audit_service.record"}
        for call in ast.walk(node)
    )


@pytest.mark.parametrize("module", sorted(ROUTERS_DIR.glob("*.py")), ids=lambda p: p.name)
def test_every_state_changing_route_is_audited(module: Path) -> None:
    """A change made through the API leaves a trace of who made it."""
    unaudited = {
        node.name
        for node in ast.parse(module.read_text(encoding="utf-8")).body
        if isinstance(node, ast.AsyncFunctionDef | ast.FunctionDef)
        and _is_change(node)
        and not _is_audited(node)
    }

    assert unaudited <= UNAUDITED_ROUTES
