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

RESULT_LIMIT = 4000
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
    content = (reply.get("result") or {}).get("content") or []
    return "".join(part.get("text") or "" for part in content).strip()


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
    return text[:RESULT_LIMIT] + ("\n… [truncated]" if len(text) > RESULT_LIMIT else "")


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
    text = _plain(page)
    return text[:RESULT_LIMIT] + (
        "\n… [truncated]" if len(text) > RESULT_LIMIT else ""
    )


async def call_text_tool(name: str, arguments: dict) -> str | None:
    """Run a server-side tool; None means "not one of ours"."""
    fn = {"web_search": web_search, "fetch_url": fetch_url}.get(name)
    if fn is None:
        return None
    try:
        return await fn(**arguments)
    except TypeError as exc:
        return f"error: bad arguments for {name}: {exc}"


def _resolve_code(names: list[str]) -> str:
    return f"""
import inspect, json
def _trytosolveit_resolve():
    types = {{int: "integer", float: "number", bool: "boolean",
              str: "string", list: "array", dict: "object"}}
    missing = object()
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
            values[name] = text[:2000] + ("… [truncated]" if len(text) > 2000 else "")
            continue
        try:
            sig = inspect.signature(value)
        except (TypeError, ValueError):
            continue
        props, required = {{}}, []
        for p in sig.parameters.values():
            if p.kind in (p.VAR_POSITIONAL, p.VAR_KEYWORD):
                continue
            props[p.name] = {{"type": types.get(p.annotation, "string")}}
            if p.default is inspect.Parameter.empty:
                required.append(p.name)
        doc = inspect.getdoc(value) or ""
        tools.append({{
            "name": name,
            "description": doc.splitlines()[0] if doc else "",
            "parameters": {{"type": "object", "properties": props,
                            "required": required, "additionalProperties": True}},
        }})
    print(json.dumps({{"tools": tools, "values": values}}))
_trytosolveit_resolve()
"""


def _call_code(name: str, arguments: dict) -> str:
    raw = json.dumps(arguments)
    return (
        "import json as _json\n"
        f"_trytosolveit_args = _json.loads({raw!r})\n"
        f"_trytosolveit_out = {name}(**_trytosolveit_args)\n"
        "print(repr(_trytosolveit_out))\n"
    )


class Kernel:
    """A second client on the notebook's kernel, for tool calls.

    Prompt cells never run in the kernel, but the functions they mention were
    defined there, so tools are resolved and called through it.
    """

    def __init__(self, connection_file: str):
        self.connection_file = connection_file
        self._client = AsyncKernelClient()

    async def __aenter__(self) -> "Kernel":
        try:
            self._client.load_connection_file(self.connection_file)
            self._client.start_channels()
            await self._client.wait_for_ready(timeout=15)
        except Exception as exc:  # noqa: BLE001 - surfaced to the user
            self._client.stop_channels()
            raise ToolError(f"cannot reach the notebook kernel: {exc}") from exc
        return self

    async def __aexit__(self, *exc) -> None:
        self._client.stop_channels()

    async def _run(self, code: str, timeout: float) -> str:
        msg_id = self._client.execute(code, store_history=False)
        parts = []
        try:
            while True:
                msg = await self._client.get_iopub_msg(timeout=timeout)
                if msg["parent_header"].get("msg_id") != msg_id:
                    continue
                kind, body = msg["msg_type"], msg["content"]
                if kind == "stream":
                    parts.append(body.get("text", ""))
                elif kind in ("execute_result", "display_data"):
                    parts.append((body.get("data") or {}).get("text/plain", ""))
                elif kind == "error":
                    parts.append(f"{body.get('ename')}: {body.get('evalue')}")
                elif kind == "status" and body.get("execution_state") == "idle":
                    break
        except TimeoutError as exc:
            raise ToolError(f"the kernel did not answer within {timeout:.0f}s") from exc
        return "".join(parts).strip()

    async def resolve(self, names: list[str], timeout: float) -> tuple[list[dict], dict[str, str]]:
        """Tool schemas for the callables, repr for the other names."""
        text = await self._run(_resolve_code(names), timeout)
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
        raise ToolError("could not read names from the kernel")

    async def call(self, name: str, arguments: dict, timeout: float) -> str:
        """Run one tool; failures come back as text for the model to read."""
        if not name.isidentifier():
            return f"error: unknown tool {name!r}"
        try:
            text = await self._run(_call_code(name, arguments), timeout)
        except ToolError as exc:
            return f"error: {exc}"
        text = text or "(no output)"
        return text[:RESULT_LIMIT] + ("\n… [truncated]" if len(text) > RESULT_LIMIT else "")
