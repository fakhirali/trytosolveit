"""web_search: Exa over MCP first, ddgs as the fallback. No network."""

from __future__ import annotations

import asyncio
import json

import httpx
import pytest

from trytosolveit import tools

TEXT = "Title: JupyterLab\nURL: https://jupyter.org\nHighlights:\nA notebook IDE."


def reply(text: str = TEXT, error: dict | None = None) -> dict:
    body: dict = {"jsonrpc": "2.0", "id": 2}
    if error:
        body["error"] = error
    else:
        body["result"] = {"content": [{"type": "text", "text": text}]}
    return body


def handler(call: httpx.Response, seen: dict | None = None):
    """Answer the MCP handshake, then `call` for tools/call."""

    def handle(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        if body["method"] == "initialize":
            return httpx.Response(
                200,
                headers={"Mcp-Session-Id": "s1"},
                json={"jsonrpc": "2.0", "id": 1, "result": {}},
            )
        if body["method"] == "notifications/initialized":
            return httpx.Response(202)
        if seen is not None:
            seen["headers"] = request.headers
            seen["body"] = body
        return call

    return handle


def run(handle):
    async def go():
        async with httpx.AsyncClient(
            transport=httpx.MockTransport(handle), timeout=5
        ) as client:
            return await tools._exa(client, "jupyterlab", 3)

    return asyncio.run(go())


def test_exa_parses_sse_frames():
    frame = "event: message\ndata: " + json.dumps(reply()) + "\n\n"
    response = httpx.Response(
        200, content=frame, headers={"Content-Type": "text/event-stream"}
    )
    assert run(handler(response)) == TEXT


def test_exa_parses_plain_json_and_sends_the_session_id():
    seen: dict = {}
    assert run(handler(httpx.Response(200, json=reply()), seen)) == TEXT
    assert seen["headers"]["Mcp-Session-Id"] == "s1"
    assert seen["body"]["params"] == {
        "name": "web_search_exa",
        "arguments": {"query": "jupyterlab", "numResults": 3, "livecrawl": "fallback"},
    }


def test_exa_error_reply_raises():
    response = httpx.Response(200, json=reply(error={"code": -1, "message": "nope"}))
    with pytest.raises(ValueError):
        run(handler(response))


def test_exa_rate_limit_notice_raises():
    notice = (
        "You've hit Exa's free MCP rate limit. Sign in to a free Exa account "
        "for dedicated rate limits."
    )
    response = httpx.Response(200, json=reply(notice))
    with pytest.raises(ValueError):
        run(handler(response))


def test_web_search_falls_back_when_exa_rate_limited(monkeypatch):
    async def limited(query, count):
        raise ValueError("exa: You've hit Exa's free MCP rate limit.")

    monkeypatch.setattr(tools, "_exa_search", limited)
    monkeypatch.setattr(
        tools,
        "_search",
        lambda q, c: [{"title": "T", "url": "https://e.com", "snippet": "S"}],
    )
    assert asyncio.run(tools.web_search("q", 3)) == "1. T\nhttps://e.com\nS"


def test_web_search_falls_back_to_ddgs(monkeypatch):
    async def down(query, count):
        raise httpx.ConnectError("exa is down")

    monkeypatch.setattr(tools, "_exa_search", down)
    monkeypatch.setattr(
        tools,
        "_search",
        lambda q, c: [{"title": "T", "url": "https://e.com", "snippet": "S"}],
    )
    assert asyncio.run(tools.web_search("q", 3)) == "1. T\nhttps://e.com\nS"


def test_web_search_reports_when_both_fail(monkeypatch):
    async def down(query, count):
        raise httpx.ConnectError("exa is down")

    monkeypatch.setattr(tools, "_exa_search", down)
    monkeypatch.setattr(tools, "_search", lambda q, c: [])
    assert "no results" in asyncio.run(tools.web_search("q"))


def test_web_search_keeps_all_exa_text(monkeypatch):
    long = "x" * 20_000

    async def long_reply(query, count):
        return long

    monkeypatch.setattr(tools, "_exa_search", long_reply)
    text = asyncio.run(tools.web_search("q"))
    assert text == long
    assert "… [truncated]" not in text


def test_fetch_url_keeps_all_page_text(monkeypatch):
    class Response:
        text = "a" * 20_100

        def raise_for_status(self):
            pass

    class Client:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        async def get(self, url):
            return Response()

    monkeypatch.setattr(tools.httpx, "AsyncClient", Client)
    text = asyncio.run(tools.fetch_url("https://example.com"))
    assert text == "a" * 20_100
