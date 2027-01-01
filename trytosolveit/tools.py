"""Notebook functions the model may call, run in the notebook's kernel.

`web_search` and `fetch_url` run in the server process instead.
"""

from __future__ import annotations

import asyncio
import html
import json
import os
import re
import time

import httpx
from ddgs import DDGS
from jupyter_client import AsyncKernelClient

USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126 Safari/537.36"
)
EXA_URL = "https://mcp.exa.ai/mcp"

WEB_SEARCH = {
    "name": "web_search",
    "description": "Search the web. Returns titles, links and page text.",
    "parameters": {
        "type": "object",
        "properties": {
            "query": {"type": "string"},
            "count": {"type": "integer"},
        },
        "required": ["query"],
    },
}

FETCH_URL = {
    "name": "fetch_url",
    "description": "Fetch a web page and return its readable text.",
    "parameters": {
        "type": "object",
        "properties": {"url": {"type": "string"}},
        "required": ["url"],
    },
}

TEXT_TOOLS = [WEB_SEARCH, FETCH_URL]

# Tool results go into the model's context and values are pinned into the
# prompt, so cap both: one large repr should not flood the conversation.
MAX_TOOL_OUTPUT = 20_000
MAX_VALUE_CHARS = 2_000
TRUNCATED = "… (truncated)"


class ToolError(RuntimeError):
    """Tools could not be reached; the message is safe to show to the user."""


def mentioned(source: str) -> list[str]:
    """Names written in backticks in a prompt, in order: ``use `add` here``."""
    return list(dict.fromkeys(re.findall(r"`([A-Za-z_]\w*)`", source)))


def tool_names(notebook: dict, cell_id: str) -> list[str]:
    """Backticked names in the cells up to and including the prompt.

    A name introduced in one cell stays available to every AI cell below it,
    because those cells see that earlier cell in their context.
    """
    names: list[str] = []
    for cell in notebook.get("cells", []):
        ai = (cell.get("metadata") or {}).get("ai") or {}
        if not ai.get("skipped"):
            source = cell.get("source") or ""
            names.extend(mentioned("".join(source) if isinstance(source, list) else source))
        if cell.get("id") == cell_id:
            break
    return list(dict.fromkeys(names))


def _plain(fragment: str) -> str:
    """Tags out, entities decoded, whitespace collapsed."""
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", fragment)).split())


def _search(query: str, count: int) -> list[dict]:
    """DuckDuckGo results with usable links; ads use relative redirects, so skip them."""
    for attempt in range(3):
        for backend in ("yahoo,duckduckgo,brave", "yahoo"):
            try:
                found = DDGS().text(query, max_results=count, backend=backend)
            except Exception:  # noqa: BLE001 - engines are best-effort
                continue
            results = [
                {
                    "title": item.get("title") or "",
                    "url": item.get("href") or "",
                    "snippet": item.get("body") or "",
                }
                for item in found
                if (item.get("href") or "").startswith(("http://", "https://"))
            ]
            if results:
                return results[:count]
        if attempt < 2:
            time.sleep(0.6)
    return []


def _reply(body: str) -> dict:
    """The JSON-RPC reply in a plain JSON body or an SSE stream."""
    frames = [line[5:].strip() for line in body.splitlines() if line.startswith("data:")]
    for frame in frames or [body]:
        try:
            data = json.loads(frame)
        except ValueError:
            continue
        if isinstance(data, dict) and ("result" in data or "error" in data):
            return data
    raise ValueError("no JSON-RPC reply in the search response")


async def _exa(client: httpx.AsyncClient, query: str, count: int) -> str:
    """Search Exa's hosted MCP server; its result text, or "" for no hits."""
    init = await client.post(
        EXA_URL,
        json={
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": "2025-03-26",
                "capabilities": {},
                "clientInfo": {"name": "trytosolveit", "version": "0.2"},
            },
        },
    )
    init.raise_for_status()
    session = init.headers.get("Mcp-Session-Id")
    headers = {"Mcp-Session-Id": session} if session else {}
    await client.post(
        EXA_URL,
        headers=headers,
        json={"jsonrpc": "2.0", "method": "notifications/initialized"},
    )
    call = await client.post(
        EXA_URL,
        headers=headers,
        json={
            "jsonrpc": "2.0",
            "id": 2,
            "method": "tools/call",
            "params": {
                "name": "web_search_exa",
                "arguments": {"query": query, "numResults": count, "livecrawl": "fallback"},
            },
        },
    )
    call.raise_for_status()
    reply = _reply(call.text)
    if reply.get("error"):
        raise ValueError(f"exa: {reply['error']}")
    result = reply.get("result") or {}
    content = result.get("content") or []
    text = "".join(part.get("text") or "" for part in content).strip()
    # The hosted MCP server reports its free-tier limit as normal result text;
    # treat that as a failure so `web_search` falls back to ddgs.
    if result.get("isError") or "exa's free mcp rate limit" in text.lower():
        raise ValueError(f"exa: {text[:200] or 'tool call failed'}")
    return text


async def _exa_search(query: str, count: int) -> str:
    """Exa results as text, keyless unless EXA_API_KEY is set; 15 s at most."""
    headers = {
        "Accept": "application/json, text/event-stream",
        "Content-Type": "application/json",
    }
    key = os.environ.get("EXA_API_KEY")
    if key:
        headers["Authorization"] = f"Bearer {key}"
    async with httpx.AsyncClient(headers=headers, timeout=10) as client:
        return await asyncio.wait_for(_exa(client, query, count), timeout=14)


async def web_search(query: str, count: int = 6) -> str:
    """Search the web with Exa, or DuckDuckGo (via `ddgs`) if that fails."""
    count = max(1, min(int(count), 10))
    try:
        text = await _exa_search(query, count)
    except Exception:  # noqa: BLE001 - any failure falls back to ddgs
        text = ""
    if not text:
        results = await asyncio.to_thread(_search, query, count)
        if not results:
            return f"no results for {query!r}; try another query or fetch a page"
        text = "\n\n".join(
            f"{i}. {r['title']}\n{r['url']}\n{r['snippet']}"
            for i, r in enumerate(results, 1)
        )
    return text


async def fetch_url(url: str) -> str:
    """The readable text of one web page."""
    if not url.startswith(("http://", "https://")):
        return "only http(s) URLs can be fetched"
    try:
        async with httpx.AsyncClient(
            timeout=20, follow_redirects=True, headers={"User-Agent": USER_AGENT}
        ) as client:
            resp = await client.get(url)
            resp.raise_for_status()
    except httpx.HTTPError as exc:
        return f"could not fetch {url}: {exc}"

    page = re.sub(
        r"(?is)<(script|style|noscript|nav|footer|svg)[^>]*>.*?</\1>", " ", resp.text
    )
    return _plain(page)


async def call_text_tool(name: str, arguments: dict) -> str | None:
    """Run a server-side tool; None means "not one of ours"."""
    fn = {"web_search": web_search, "fetch_url": fetch_url}.get(name)
    if fn is None:
        return None
    try:
        return await fn(**arguments)
    except TypeError as exc:
        return f"error: bad arguments for {name}: {exc}"


def _resolve_code(names: list[str], max_value_chars: int = MAX_VALUE_CHARS) -> str:
    marker = json.dumps(TRUNCATED)
    return f"""
import inspect as _inspect, json as _json, types as _types, typing as _typing
def _trytosolveit_kind(annotation, default):
    simple = {{int: "integer", float: "number", bool: "boolean",
               str: "string", list: "array", dict: "object"}}
    if annotation is _inspect.Parameter.empty:
        if default is _inspect.Parameter.empty:
            return "string"
        return simple.get(type(default), "string")
    origin = _typing.get_origin(annotation)
    if origin in (_typing.Union, _types.UnionType):
        members = [a for a in _typing.get_args(annotation) if a is not type(None)]
        return _trytosolveit_kind(members[0], default) if len(members) == 1 else "string"
    if origin in (list, set, tuple, frozenset):
        return "array"
    if origin is dict:
        return "object"
    if isinstance(annotation, str):
        return {{"int": "integer", "float": "number", "bool": "boolean",
                 "str": "string", "list": "array", "dict": "object"}}.get(
            annotation.strip(), "string")
    return simple.get(annotation, "string")
def _trytosolveit_resolve():
    missing = object()
    limit = {max_value_chars}
    tools, values = [], {{}}
    for name in {json.dumps(names)}:
        value = globals().get(name, missing)
        if value is missing:
            continue
        if not callable(value):
            try:
                text = repr(value)
            except Exception:
                text = "<unrepresentable>"
            if len(text) > limit:
                text = text[:limit] + {marker}
            values[name] = text
            continue
        try:
            sig = _inspect.signature(value)
        except (TypeError, ValueError):
            continue
        try:
            # String annotations (from __future__ import annotations) and
            # forward references resolve to real types through get_type_hints.
            hints = _typing.get_type_hints(value) if (
                _inspect.isfunction(value) or _inspect.ismethod(value)
            ) else {{}}
        except Exception:
            hints = {{}}
        props, required = {{}}, []
        for p in sig.parameters.values():
            if p.kind in (p.VAR_POSITIONAL, p.VAR_KEYWORD):
                continue
            annotation = hints.get(p.name, p.annotation)
            props[p.name] = {{"type": _trytosolveit_kind(annotation, p.default)}}
            if p.default is _inspect.Parameter.empty:
                required.append(p.name)
        doc = _inspect.getdoc(value) or ""
        tools.append({{
            "name": name,
            "description": doc.splitlines()[0] if doc else "",
            "parameters": {{"type": "object", "properties": props,
                            "required": required, "additionalProperties": True}},
        }})
    return {{"tools": tools, "values": values}}
try:
    print(_json.dumps(_trytosolveit_resolve()))
finally:
    for _trytosolveit_name in (
        "_trytosolveit_kind", "_trytosolveit_resolve",
        "_inspect", "_json", "_types", "_typing", "_trytosolveit_name",
    ):
        globals().pop(_trytosolveit_name, None)
"""


def _call_code(name: str, arguments: dict, max_output: int = MAX_TOOL_OUTPUT) -> str:
    raw = json.dumps(arguments)
    marker = json.dumps(TRUNCATED)
    return (
        "import inspect as _inspect, json as _json\n"
        f"_trytosolveit_args = _json.loads({raw!r})\n"
        "try:\n"
        f"    _trytosolveit_result = {name}(**_trytosolveit_args)\n"
        "    if _inspect.isawaitable(_trytosolveit_result):\n"
        "        _trytosolveit_result = await _trytosolveit_result\n"
        "    _trytosolveit_text = repr(_trytosolveit_result)\n"
        f"    if len(_trytosolveit_text) > {max_output}:\n"
        f"        _trytosolveit_text = _trytosolveit_text[:{max_output}] + {marker}\n"
        "    print(_trytosolveit_text)\n"
        "finally:\n"
        "    for _trytosolveit_name in (\n"
        '        "_trytosolveit_args", "_trytosolveit_result", "_trytosolveit_text",\n'
        '        "_inspect", "_json", "_trytosolveit_name",\n'
        "    ):\n"
        "        globals().pop(_trytosolveit_name, None)\n"
    )


class Kernel:
    """A second client on the notebook's kernel, for tool calls.

    Prompt cells never run in the kernel, but the functions they mention were
    defined there, so tools are resolved and called through it.

    There is no kernel_info handshake on connect: the kernel answers shell
    messages one at a time, so on a busy notebook it would queue behind the
    running cell and fail before the tool even ran.
    """

    def __init__(self, connection_file: str):
        self.connection_file = connection_file
        self._client = AsyncKernelClient()

    async def __aenter__(self) -> "Kernel":
        try:
            self._client.load_connection_file(self.connection_file)
            self._client.start_channels()
        except Exception as exc:  # noqa: BLE001 - surfaced to the user
            self._client.stop_channels()
            raise ToolError(f"cannot reach the notebook kernel: {exc}") from exc
        return self

    async def __aexit__(self, *exc) -> None:
        self._client.stop_channels()

    async def _run(self, code: str, timeout: float, max_chars: int) -> str:
        msg_id = self._client.execute(code, store_history=False)
        parts: list[str] = []
        size = 0
        truncated = False
        try:
            while True:
                msg = await self._client.get_iopub_msg(timeout=timeout)
                if msg["parent_header"].get("msg_id") != msg_id:
                    continue
                kind, body = msg["msg_type"], msg["content"]
                text = ""
                if kind == "stream":
                    text = body.get("text", "")
                elif kind in ("execute_result", "display_data"):
                    text = (body.get("data") or {}).get("text/plain", "")
                elif kind == "error":
                    text = f"{body.get('ename')}: {body.get('evalue')}"
                elif kind == "status" and body.get("execution_state") == "idle":
                    break
                if text:
                    room = max_chars - size
                    if room <= 0:
                        truncated = True
                        continue
                    piece = text[:room]
                    parts.append(piece)
                    size += len(piece)
                    if len(piece) < len(text):
                        truncated = True
        except TimeoutError as exc:
            raise ToolError(
                f"the kernel did not answer within {timeout:.0f}s; it may be "
                "busy with a cell, and the tool call may still be queued or running"
            ) from exc
        result = "".join(parts).strip()
        if truncated:
            result = result[:max_chars] + TRUNCATED
        return result

    async def resolve(self, names: list[str], timeout: float) -> tuple[list[dict], dict[str, str]]:
        """Tool schemas for the callables, repr for the other names."""
        # Room for every value's capped repr, with JSON escaping headroom.
        room = len(names) * (4 * MAX_VALUE_CHARS + 1_000) + 2_000
        text = await self._run(_resolve_code(names), timeout, room)
        for line in reversed(text.splitlines()):
            try:
                data = json.loads(line)
            except ValueError:
                continue
            if isinstance(data, dict) and "tools" in data:
                tools = [
                    t for t in data.get("tools") or []
                    if isinstance(t, dict) and t.get("name")
                ]
                values = {
                    name: value
                    for name, value in (data.get("values") or {}).items()
                    if isinstance(name, str) and isinstance(value, str)
                }
                return tools, values
        raise ToolError(
            f"could not read names from the kernel: {text[:300] or 'no output'}"
        )

    async def call(self, name: str, arguments: dict, timeout: float) -> str:
        """Run one tool; failures come back as text for the model to read."""
        if not name.isidentifier():
            return f"error: unknown tool {name!r}"
        try:
            text = await self._run(
                _call_code(name, arguments), timeout, MAX_TOOL_OUTPUT
            )
        except ToolError as exc:
            return f"error: {exc}"
        return text or "(no output)"
