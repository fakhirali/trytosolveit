"""AI in notebook: Solveit-style prompt cells for JupyterLab."""

from ._version import __version__

__all__ = ["__version__"]


def _jupyter_labextension_paths():
    return [{"src": "labextension", "dest": "ai-in-notebook"}]


def _jupyter_server_extension_points():
    return [{"module": "ai_in_notebook.app"}]
