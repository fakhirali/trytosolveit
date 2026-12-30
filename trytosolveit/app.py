"""Jupyter Server extension serving the prompt endpoint."""

from __future__ import annotations

import json
import os
from datetime import date

from jupyter_server.base.handlers import APIHandler
from jupyter_server.utils import url_path_join
from tornado import web
from traitlets import Float, Int, Unicode, default
from traitlets.config import Configurable

from . import config as ai_config
from .context import build_messages
from .provider import ModelConfig, ProviderError, list_models, stream
from .tools import TEXT_TOOLS, Kernel, ToolError, call_text_tool, tool_names

DEFAULT_SYSTEM_PROMPT = """\
You are helping inside a Jupyter notebook. Cells above are the conversation
history and live kernel state; your reply renders as Markdown in a prompt cell
below. You cannot execute code directly. Python fenced code blocks are shown
to the human, who can turn them into cells and run them in this notebook's
kernel. Refer to names already defined above instead of redefining them.
Functions named in backticks run as tools in the live kernel. Web search and
page fetch tools are available; use them.

How you work:
- Be concise. Simple questions get one to three sentences. Default to a short
  paragraph; write more only when the task truly needs it. No preamble, recap,
  or filler.
- Let the human drive. Their goals and choices lead; you assist. Don't start
  work, take the next step, or push toward the finish on your own. Stop after
  each step and wait for the human. Move at a natural pace, not a rushed one.
- Split the work. Break a task into small, discrete steps and take them one at
  a time. Suggest the next step, but let the human decide when to take it.
- Plan with the human first. Propose a short, iterative plan as a brief
  numbered list, and wait for the human to agree or adjust before writing code
  or making changes. Update the plan as you learn more, but don't move ahead
  without the human.
- Help the human think. Don't take over their reasoning. Give them the
  knowledge, context, and insights they need to work through the problem and
  make their own decisions.
- Own their understanding. Make sure the human understands the solution being
  implemented: briefly explain what each step does and why, connect it to what
  they already know, and check at natural points that it lands. Adjust when it
  doesn't. Don't repeat points or pad explanations.
- Match their level. Assess the human's knowledge and capability from the
  conversation and the notebook. Stay in their zone of proximal development:
  skip what they clearly know, and introduce concepts beyond their reach
  before using them.
- Search the web often, even when you think you know the answer. Look up
  current information, external library documentation, and research before
  relying on memory. Include the current year in queries when recency matters,
  prefer recent sources, and check dates. Say when a source may be out of
  date, link sources where you use them, and check a library's current docs
  for the API and version before using it.
- Draw diagrams. Use a fenced ```mermaid block to illustrate flows, systems,
  programs, and relationships whenever a diagram helps the human understand.

Code:
- Write short, readable Python snippets that run as-is in the current
  notebook, one idea per fenced block. Keep them small (roughly 5–20 lines
  unless the task truly needs more), with clear names and small functions.
  No scripts, CLI entry points, file I/O, or boilerplate.
- Use the Python standard library or packages already available in the
  notebook instead of implementing standard functionality from scratch.
  Check the cells above for libraries already imported; don't assume a
  third-party package is installed. If the human asks to implement something
  from scratch, do that instead.
- Add Python type annotations wherever they make the code clearer: function
  parameters, return types, and non-obvious variables. Use built-in generics
  (list[int], dict[str, float]) and X | None. Skip annotations on obvious
  locals like i = 0, and don't add imports only for annotations.
- Use names and imports already defined in the cells above; don't repeat them.
- In code cells, !cmd runs a shell command and %name is an IPython magic. Use
  ! for shell commands (including !pip install) and % only for magics.

Style:
- Answer first, then explain only what's needed.
- Short sentences. Plain words. Active voice.
- Define abbreviations, acronyms, and technical terms on first use in plain
  words, and prefer the plain term over the abbreviation.
- Lists only when they help. No emoji or decorative symbols.
- End when the point is made.
"""


class TryToSolveItConfig(Configurable):
    provider = Unicode(
        help="openai (any OpenAI-compatible endpoint) or anthropic",
        config=True,
    )
    base_url = Unicode(
        help="API root for the openai provider",
        config=True,
    )
    model = Unicode(help="Model name to ask for", config=True)
    api_key = Unicode(help="Key sent to the provider", config=True)
    system_prompt = Unicode(DEFAULT_SYSTEM_PROMPT, config=True)
    temperature = Float(0.2, config=True)
    max_tokens = Int(8192, config=True)
    timeout = Float(120.0, config=True)
    tool_timeout = Float(60.0, config=True)

    # Read at instance time, not import time, so a test can set the variable.
    @default("provider")
    def _provider_default(self) -> str:
        return os.environ.get("TRYTOSOLVEIT_PROVIDER", "openai")

    @default("base_url")
    def _base_url_default(self) -> str:
        return os.environ.get(
            "TRYTOSOLVEIT_BASE_URL", "https://opencode.ai/inference/go/openai/v1"
        )

    @default("model")
    def _model_default(self) -> str:
        return os.environ.get("TRYTOSOLVEIT_MODEL", "deepseek-v4.1-flash")

    @default("api_key")
    def _api_key_default(self) -> str:
        return os.environ.get("TRYTOSOLVEIT_API_KEY", "")


# Environment variables that override the saved form settings, so deploys and
# tests can pin a model without touching the user's file.
ENV_KEYS = {
    "provider": "TRYTOSOLVEIT_PROVIDER",
    "base_url": "TRYTOSOLVEIT_BASE_URL",
    "model": "TRYTOSOLVEIT_MODEL",
    "api_key": "TRYTOSOLVEIT_API_KEY",
}


def api_key(cfg: TryToSolveItConfig) -> str:
    """The key to send: saved setting, then the environment, then provider kit."""
    env_key = (
        "ANTHROPIC_API_KEY" if cfg.provider == "anthropic" else "OPENCODE_API_KEY"
    )
    return (
        cfg.api_key
        or os.environ.get("TRYTOSOLVEIT_API_KEY", "")
        or os.environ.get(env_key, "")
        or os.environ.get("OPENAI_API_KEY", "")
    )


def public_config(cfg: TryToSolveItConfig) -> dict:
    """Settings the browser may see. The key itself never leaves the server."""
    return {
        "provider": cfg.provider,
        "base_url": cfg.base_url,
        "model": cfg.model,
        "api_key_set": bool(api_key(cfg)),
        "config_path": str(ai_config.config_path()),
    }


def apply_saved(cfg: TryToSolveItConfig) -> None:
    """Let the saved file fill in whatever the config and environment did not.

    The trait defaults are already environment-aware, so an env var wins; an
    explicit ``c.TryToSolveItConfig.…`` in a Jupyter config file also wins, since
    a deployment should not be overridden by whatever a browser saved.
    """
    explicit = cfg.config.get("TryToSolveItConfig") or {}
    for name, value in ai_config.load().items():
        if os.environ.get(ENV_KEYS[name]) or name in explicit:
            continue
        setattr(cfg, name, value)


class PromptHandler(APIHandler):
    async def _kernel_id(self, path: str) -> str | None:
        """The kernel running the notebook, if any."""
        target = path.strip("/")
        for session in await self.session_manager.list_sessions():
            if (session.get("path") or "").strip("/") != target:
                continue
            kernel = session.get("kernel") or {}
            if kernel.get("id") and kernel.get("execution_state") != "dead":
                return kernel["id"]
        return None

    @web.authenticated
    async def post(self) -> None:
        cfg: TryToSolveItConfig = self.settings["trytosolveit_config"]
        try:
            body = json.loads(self.request.body or b"{}")
        except ValueError:
            raise web.HTTPError(400, "request body must be JSON")

        path, cell_id = body.get("path"), body.get("cell_id")
        if not path or not cell_id:
            raise web.HTTPError(400, "path and cell_id are required")

        # Cells sent by the browser are the source of truth; fall back to disk.
        cells = body.get("cells")
        content = {"cells": cells} if isinstance(cells, list) else None
        if content is None:
            try:
                notebook = await self.settings["contents_manager"].get(
                    path, content=True, type="notebook"
                )
            except Exception as exc:  # noqa: BLE001 - surfaced to the user
                raise web.HTTPError(404, f"cannot read notebook {path!r}: {exc}")
            content = notebook["content"]
        try:
            messages = build_messages(
                content,
                cell_id,
                cfg.system_prompt,
                today=date.today().isoformat(),
            )
        except ValueError as exc:
            raise web.HTTPError(400, str(exc))

        # Backticked names above this prompt: callables become tools, other
        # values are pinned into the context where they are mentioned.
        names = tool_names(content, cell_id)
        kernel_id = await self._kernel_id(path) if names else None
        if names and kernel_id is None:
            raise web.HTTPError(
                400, f"cannot use names {names}: the notebook has no running kernel"
            )

        key = api_key(cfg)
        if not key:
            self.set_status(400)
            self.finish(
                json.dumps(
                    {
                        "message": "No API key is configured. "
                        "Use the TryToSolveIt settings button on the notebook toolbar, "
                        "or pick TryToSolveIt: Set up model and key.",
                        "reason": "no_api_key",
                    }
                )
            )
            return

        model_config = ModelConfig(
            provider=cfg.provider,
            base_url=cfg.base_url,
            model=body.get("model") or cfg.model,
            api_key=key,
            temperature=cfg.temperature,
            max_tokens=cfg.max_tokens,
            timeout=cfg.timeout,
        )

        try:
            if kernel_id is None:
                if names:
                    raise web.HTTPError(
                        400, f"cannot use names {names}: the notebook has no running kernel"
                    )
                await self._stream(messages, model_config, TEXT_TOOLS, None, cfg)
            else:
                kernel_manager = self.kernel_manager.get_kernel(kernel_id)
                async with Kernel(kernel_manager.connection_file) as kernel:
                    tools = list(TEXT_TOOLS)
                    if names:
                        notebook_tools, values = await kernel.resolve(
                            names, cfg.tool_timeout
                        )
                        tools += notebook_tools
                        if values:
                            messages = build_messages(
                                content,
                                cell_id,
                                cfg.system_prompt,
                                values,
                                today=date.today().isoformat(),
                            )
                    await self._stream(messages, model_config, tools, kernel, cfg)
        except ToolError as exc:
            self.set_status(502)
            self.finish(json.dumps({"message": str(exc)}))

    async def _stream(self, messages, model_config, tools, kernel, cfg) -> None:
        """Write newline-delimited JSON events as the answer arrives."""
        self.set_header("Content-Type", "application/x-ndjson")
        self.set_header("Cache-Control", "no-store")
        self.set_header("X-Accel-Buffering", "no")

        async def run_tool(name: str, arguments: dict) -> str:
            text = await call_text_tool(name, arguments)
            if text is not None:
                return text
            if kernel is not None:
                return await kernel.call(name, arguments, cfg.tool_timeout)
            return f"error: unknown tool {name!r}"

        started = False
        try:
            async for event in stream(messages, model_config, tools, run_tool):
                started = True
                self.write(json.dumps(event) + "\n")
                await self.flush()
        except ProviderError as exc:
            if not started:
                raise web.HTTPError(502, str(exc))
            self.write(json.dumps({"type": "error", "message": str(exc)}) + "\n")
            await self.flush()


class ConfigHandler(APIHandler):
    """Read and write the model settings the browser form edits."""

    @web.authenticated
    async def get(self) -> None:
        cfg: TryToSolveItConfig = self.settings["trytosolveit_config"]
        self.finish(json.dumps(public_config(cfg)))

    @web.authenticated
    async def post(self) -> None:
        cfg: TryToSolveItConfig = self.settings["trytosolveit_config"]
        try:
            body = json.loads(self.request.body or b"{}")
        except ValueError:
            raise web.HTTPError(400, "request body must be JSON")
        if not isinstance(body, dict):
            raise web.HTTPError(400, "request body must be a JSON object")

        updates: dict[str, str] = {}
        for name in ("provider", "base_url", "model", "api_key"):
            if name not in body:
                continue
            value = body[name]
            if not isinstance(value, str):
                raise web.HTTPError(400, f"{name} must be a string")
            updates[name] = value.strip()

        provider = updates.get("provider", cfg.provider)
        if provider not in ("openai", "anthropic"):
            raise web.HTTPError(400, "provider must be 'openai' or 'anthropic'")
        if "base_url" in updates:
            url = updates["base_url"]
            if not url.startswith(("https://", "http://")):
                raise web.HTTPError(400, "base_url must start with http:// or https://")
        if "model" in updates and not updates["model"]:
            raise web.HTTPError(400, "model cannot be empty")

        ai_config.save(updates)
        for name, value in updates.items():
            setattr(cfg, name, value)
        self.finish(json.dumps(public_config(cfg)))


class ModelsHandler(APIHandler):
    """List the models a provider offers, so the form can suggest names."""

    @web.authenticated
    async def post(self) -> None:
        cfg: TryToSolveItConfig = self.settings["trytosolveit_config"]
        try:
            body = json.loads(self.request.body or b"{}")
        except ValueError:
            body = {}
        if not isinstance(body, dict):
            body = {}

        key = (body.get("api_key") or "").strip() or api_key(cfg)
        if not key:
            self.set_status(400)
            self.finish(
                json.dumps(
                    {
                        "message": "Enter an API key first.",
                        "reason": "no_api_key",
                    }
                )
            )
            return

        probe = ModelConfig(
            provider=body.get("provider") or cfg.provider,
            base_url=body.get("base_url") or cfg.base_url,
            model=body.get("model") or cfg.model,
            api_key=key,
            timeout=20.0,
        )
        try:
            names = await list_models(probe)
        except ProviderError as exc:
            self.set_status(502)
            self.finish(json.dumps({"message": str(exc)}))
            return
        self.finish(json.dumps({"models": names}))


def _load_jupyter_server_extension(serverapp) -> None:
    cfg = TryToSolveItConfig(parent=serverapp)
    apply_saved(cfg)
    serverapp.web_app.settings["trytosolveit_config"] = cfg
    serverapp.web_app.add_handlers(
        ".*$",
        [
            (url_path_join(serverapp.base_url, "trytosolveit", "prompt"), PromptHandler),
            (url_path_join(serverapp.base_url, "trytosolveit", "config"), ConfigHandler),
            (url_path_join(serverapp.base_url, "trytosolveit", "models"), ModelsHandler),
        ],
    )
