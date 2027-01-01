"""OpenAI-compatible streaming: thinking, tool calls, and reasoning passback."""

from __future__ import annotations

import asyncio
import json

from trytosolveit import provider


def line(payload: dict) -> str:
    return "data: " + json.dumps(payload)


def delta_chunk(delta: dict) -> dict:
    return {"model": "test-model", "choices": [{"delta": delta}]}


class FakeResponse:
    def __init__(self, lines: list[str], status_code: int = 200):
        self.status_code = status_code
        self.lines = lines

    async def aread(self) -> bytes:
        return b""

    async def aiter_lines(self):
        for item in self.lines:
            yield item


class FakeResponseContext:
    def __init__(self, response: FakeResponse):
        self.response = response

    async def __aenter__(self) -> FakeResponse:
        return self.response

    async def __aexit__(self, *args) -> None:
        return None


def fake_client(monkeypatch, rounds: list[list[str]]) -> list[dict]:
    payloads: list[dict] = []
    responses = [FakeResponse(lines) for lines in rounds]

    class FakeAsyncClient:
        def __init__(self, timeout=None):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return None

        def stream(self, method, url, json=None, headers=None):
            payloads.append(json)
            return FakeResponseContext(responses.pop(0))

    monkeypatch.setattr(provider.httpx, "AsyncClient", FakeAsyncClient)
    return payloads


def collect(events) -> list[dict]:
    async def go():
        return [event async for event in events]

    return asyncio.run(go())


def test_thinking_and_tool_events_are_ordered_and_reasoning_is_passed_back(
    monkeypatch,
):
    first = [
        line(delta_chunk({"reasoning_content": "Think "})),
        line(delta_chunk({"reasoning_content": "more."})),
        line(delta_chunk({"content": "Calling."})),
        line(
            delta_chunk(
                {
                    "tool_calls": [
                        {
                            "index": 0,
                            "id": "call_1",
                            "function": {"name": "add", "arguments": '{"a":'},
                        }
                    ]
                }
            )
        ),
        line(
            delta_chunk(
                {
                    "tool_calls": [
                        {
                            "index": 0,
                            "function": {"arguments": "1}"},
                        }
                    ]
                }
            )
        ),
        "data: [DONE]",
    ]
    second = [
        line(delta_chunk({"reasoning_content": "After."})),
        line(delta_chunk({"content": "Done."})),
        "data: [DONE]",
    ]
    payloads = fake_client(monkeypatch, [first, second])

    calls: list[tuple[str, dict]] = []

    async def run_tool(name: str, arguments: dict) -> str:
        calls.append((name, arguments))
        return "3"

    cfg = provider.ModelConfig(
        base_url="https://example.test/v1",
        model="test-model",
        api_key="key",
    )
    events = collect(
        provider.stream(
            [
                {"role": "system", "content": "Be brief."},
                {"role": "user", "content": "2+1?"},
            ],
            cfg,
            tools=[{"name": "add", "description": "", "parameters": {}}],
            run_tool=run_tool,
        )
    )

    kinds = [event["type"] for event in events]
    assert kinds == [
        "thinking",
        "thinking",
        "text",
        "tool",
        "tool_result",
        "thinking",
        "text",
        "text",
        "done",
    ]
    assert "".join(
        event["text"] for event in events if event["type"] == "thinking"
    ) == "Think more.After."
    tool = next(event for event in events if event["type"] == "tool")
    assert tool["name"] == "add"
    assert tool["arguments"] == {"a": 1}
    result = next(event for event in events if event["type"] == "tool_result")
    assert result == {"type": "tool_result", "id": "call_1", "name": "add", "result": "3"}
    assert calls == [("add", {"a": 1})]
    done = events[-1]
    assert done["model"] == "test-model"
    assert done["tools"] == [{"name": "add", "arguments": {"a": 1}, "result": "3"}]

    assistant = payloads[1]["messages"][-2]
    assert assistant["role"] == "assistant"
    assert assistant["reasoning_content"] == "Think more."
    assert assistant["tool_calls"][0]["function"]["name"] == "add"
    assert payloads[1]["messages"][-1]["role"] == "tool"
    for payload in payloads:
        assert "temperature" not in payload
        assert "max_tokens" not in payload
        assert "reasoning_effort" not in payload


def test_reasoning_effort_is_sent_for_openai_compatible(monkeypatch):
    payloads = fake_client(
        monkeypatch,
        [[line(delta_chunk({"content": "Done."})), "data: [DONE]"]],
    )
    cfg = provider.ModelConfig(
        base_url="https://example.test/v1",
        model="test-model",
        api_key="key",
        reasoning_effort="high",
    )
    collect(
        provider.stream(
            [{"role": "user", "content": "hi"}],
            cfg,
        )
    )
    assert payloads[0]["reasoning_effort"] == "high"
    assert "temperature" not in payloads[0]
    assert "max_tokens" not in payloads[0]
