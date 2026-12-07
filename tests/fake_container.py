"""In-memory stand-in for the docker-mailserver container.

The mailserver services read and write their flat config files through
:mod:`app.services.container`, which shells out to ``docker exec``. The tests
replace that module's file helpers with a dictionary, so no Docker daemon is
needed and nothing leaves the process.
"""

import pytest

from app.services import container


def install_config_store(monkeypatch: pytest.MonkeyPatch, dms_settings: str = "") -> dict[str, str]:
    """Replace the container's config files with an in-memory store and return it.

    ``dms_settings`` is the content of ``/etc/dms-settings``, which carries the
    ``ENABLE_*`` toggles the container started with.
    """
    files: dict[str, str] = {}

    def read_file(path: str) -> str:
        return dms_settings if path == "/etc/dms-settings" else ""

    monkeypatch.setattr(container, "read_config", lambda rel: files.get(rel, ""))
    monkeypatch.setattr(container, "write_config", files.__setitem__)
    monkeypatch.setattr(container, "delete_config", lambda rel: files.pop(rel, None))
    monkeypatch.setattr(container, "read_file", read_file)
    return files
