"""Static file resolution (``app.utils``): no path escapes the served folder."""

from pathlib import Path

import pytest

from app.utils import resolve_safe_path


@pytest.fixture
def served(tmp_path: Path) -> Path:
    """A served folder holding ``index.html``, next to a private file."""
    root = tmp_path / "webui"
    root.mkdir()
    (root / "index.html").write_text("<html></html>")
    (tmp_path / "secret.key").write_text("not for the browser")
    return root


def test_a_file_inside_the_folder_is_served(served: Path) -> None:
    assert resolve_safe_path("index.html", served) == (served / "index.html").resolve()


@pytest.mark.parametrize(
    "relative",
    ["../secret.key", "/etc/passwd", "missing.js", "", "."],
    ids=["traversal", "absolute", "missing", "empty", "directory"],
)
def test_anything_else_is_not_served(served: Path, relative: str) -> None:
    assert resolve_safe_path(relative, served) is None
