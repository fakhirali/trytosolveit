"""TryToSolveIt: Solveit-style prompt cells for JupyterLab."""

from ._version import __version__

__all__ = ["__version__"]


def _jupyter_labextension_paths():
    return [{"src": "labextension", "dest": "trytosolveit"}]


def _jupyter_server_extension_points():
    return [{"module": "trytosolveit.app"}]
