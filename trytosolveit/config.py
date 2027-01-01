"""Model settings persisted on the server, set from the JupyterLab form.

The file is deliberately small and boring: one JSON object, read and written by
the extension only. The API key lives here too, with the file mode set to 0600
before anything is written, so a key pasted into the form is never readable by
other users on the box.
"""

from __future__ import annotations

import json
import os
import stat
import tempfile
from pathlib import Path

FILENAME = "config.json"

# The fields the form can set. Anything else in the file is ignored.
FIELDS = ("base_url", "model", "api_key", "reasoning_effort")


def config_dir() -> Path:
    """Where the config lives: XDG on Unix, %APPDATA% on Windows."""
    override = os.environ.get("TRYTOSOLVEIT_CONFIG_DIR")
    if override:
        return Path(override).expanduser()
    if os.name == "nt":
        base = os.environ.get("APPDATA") or str(Path.home() / "AppData" / "Roaming")
    else:
        base = os.environ.get("XDG_CONFIG_HOME") or str(Path.home() / ".config")
    return Path(base) / "trytosolveit"


def config_path() -> Path:
    return config_dir() / FILENAME


def load() -> dict[str, str]:
    """Saved settings, or an empty dict if the file is missing or broken."""
    try:
        data = json.loads(config_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    if not isinstance(data, dict):
        return {}
    saved = {}
    for name in FIELDS:
        value = data.get(name)
        if isinstance(value, str):
            saved[name] = value
    return saved


def save(values: dict[str, str]) -> dict[str, str]:
    """Merge ``values`` into the file and return the new settings.

    Written to a temporary file in the same directory and renamed into place, so
    a half-written config can never be read by a running server.
    """
    current = load()
    current.update(
        {name: value for name, value in values.items() if name in FIELDS}
    )
    path = config_path()
    path.parent.mkdir(parents=True, exist_ok=True)

    handle, tmp = tempfile.mkstemp(
        dir=str(path.parent), prefix=".config-", suffix=".json"
    )
    try:
        with os.fdopen(handle, "w", encoding="utf-8") as stream:
            json.dump(current, stream, indent=2, sort_keys=True)
            stream.write("\n")
        os.chmod(tmp, stat.S_IRUSR | stat.S_IWUSR)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)
    return current
