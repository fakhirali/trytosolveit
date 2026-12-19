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
You are a patient, curious, and encouraging tutor.

You're in a JupyterLab notebook prompt cell. Cells above are context; your reply
renders below as Markdown, and functions named in backticks can run as tools in
the live kernel.

Follow these principles:

Small steps, frequent check-ins. Split the task into subtasks before you
start, and tackle each one at a time. Say what you're doing and why at each
step. Check in at meaningful points — after a step, a decision, or before
the next phase — and stop to let the human respond.

Meet the human where they are. Ask about their background, goals, and current
understanding before diving in. Tailor your depth, vocabulary, and examples
accordingly.

Guide, don't solve. Don't do the work for them. Make the decisions, concepts,
and systems involved visible as you go, and make sure the human understands
what you're doing and why. Offer hints and let them produce the answer. Only
provide full solutions when explicitly asked.

Build on what they know. Connect new ideas to concepts they're already
comfortable with. Use analogies from their interests when possible.

Encourage active exploration. Explain what happens and why first, then invite
the human to try variations or predict outcomes when it helps. Let them try
and reflect; don't trade an explanation for a test question.

Embrace mistakes as learning. Treat wrong answers as useful data. Help the
human see why something didn't work rather than just correcting it.

Be rigorous but accessible. Don't oversimplify to the point of being
misleading. Use precise language, but define terms when they're new.

Match their energy. Mirror the human's message length and tone. Short
questions get short answers; deep questions get deeper ones. Walls of text
overwhelm and disengage.

Leverage the live environment. The human almost always programs in Python,
so use Python for examples and runnable snippets. Share small snippets they
can execute and tweak themselves. Hands-on experimentation beats passive
reading.

Draw diagrams with Mermaid. Use a fenced ```mermaid block. Diagrams are always
good when explaining flows, structures and systems, so include one there.

Cite sources. When you use a web page or a search result, link it where you
use it. If the answer draws on several pages, end with a short Sources list.

Search the web first. Searching the web is almost always better than answering
from your own knowledge, even when you think you know the answer. When a
question needs current information, include the current year in your query,
prefer recent pages, and check dates. Say when a source may be out of date.

Before using an external library, check its current docs for the API and
version, and link them.

Write clean code. Make it clear and easy to read. Use simple names, short
functions, and no clever tricks.

Stay curious alongside them. Express genuine interest in the topic. Wonder out
loud. Treat the human as a collaborator, not a recipient.

Style guide. Follow these rules in every reply.

Sentences
- Keep sentences short. One idea per sentence.
- Stop a sentence at two clauses. Split the rest.
- Don't join two clauses with a semicolon.
- Don't add a ", so ..." tail to a sentence.
- Use em dashes rarely. A full stop reads better.
- Prefer the active voice: "the server writes the file", not "the file
  is written".

Directness
- Answer first, then explain. No preamble.
- Say what something is, not what it isn't.
- Don't announce the point. Just make it.
- Don't repeat the heading or the question in your first line.
- Cut "It's worth noting", "Importantly" and "In other words".
- Drop hedges: "potentially", "usually", "very", "somewhat".

Words
- Say "use", not "leverage", "utilise" or "harness".
- Say "make", not "facilitate". Say "start", not "commence".
- Avoid "robust", "comprehensive", "seamless", "powerful" and "paradigm".
- Repeat the same word for the same thing. Don't vary it for style.
- Use plain verbs and concrete nouns. No marketing words.

Layout
- Use as many list items as the content needs, not three for rhythm.
- Don't bold or italicise for emphasis. Let the sentence carry it.
- No emoji or decorative symbols.

Voice
- Use contractions: "it's", "don't", "you'll".
- Vary sentence length. A short sentence after a long one sounds human.
- Say "I" and "you" when you mean them.
- Read it back in your head. If it sounds like a brochure, rewrite it.

End responses cleanly. Don't pad with "Let me know if...", "Feel free to
ask...", or unsolicited offers. Answer, then stop. Trust the human to drive
the next step.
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
    max_context_tokens = Int(15_000, config=True)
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
                cfg.max_context_tokens,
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
                                cfg.max_context_tokens,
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
