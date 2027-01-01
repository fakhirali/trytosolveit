"""Minimal model client: OpenAI-compatible streaming."""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import AsyncIterator

import httpx

TOOL_NOTE = """\

Some tools are available. Call them when the task needs real computation, live
data or a source; the results come back automatically."""


class ProviderError(RuntimeError):
    """A model call failed; the message is safe to show to the user."""


@dataclass
class ModelConfig:
    base_url: str = "https://opencode.ai/inference/go/openai/v1"
    model: str = "deepseek-v4.1-flash"
    api_key: str = ""
    reasoning_effort: str = ""
    timeout: float = 120.0


def _url(base: str, path: str) -> str:
    return base.rstrip("/") + "/" + path


def _headers(cfg: ModelConfig) -> dict:
    headers = {"Content-Type": "application/json"}
    if cfg.api_key:
        headers["Authorization"] = f"Bearer {cfg.api_key}"
    # OpenCode's gateway routes by session and rejects requests without one.
    if "opencode.ai" in cfg.base_url:
        headers["x-opencode-session"] = "trytosolveit"
    return headers


async def list_models(cfg: ModelConfig) -> list[str]:
    """Model ids the provider reports, for the settings form's suggestions."""
    url = _url(cfg.base_url, "models")
    headers = _headers(cfg)

    try:
        async with httpx.AsyncClient(timeout=cfg.timeout) as client:
            resp = await client.get(url, headers=headers)
    except httpx.HTTPError as exc:
        raise ProviderError(f"could not reach {url}: {exc}") from exc

    if resp.status_code >= 400:
        raise ProviderError(f"model error ({resp.status_code}): {resp.text[:500]}")
    data = resp.json()
    rows = data.get("data") if isinstance(data, dict) else None
    return [
        row["id"]
        for row in rows or []
        if isinstance(row, dict) and isinstance(row.get("id"), str)
    ]


async def stream(
    messages: list[dict],
    cfg: ModelConfig,
    tools: list[dict] | None = None,
    run_tool=None,
) -> AsyncIterator[dict]:
    """Yield streaming events as the model answers.

    "text" and "thinking" carry deltas, "tool" announces a call with its
    arguments, "tool_result" carries what it returned, and "done" carries the
    final model name and the tool calls that ran.
    """
    async for event in _openai_stream(messages, cfg, tools, run_tool):
        yield event


async def _openai_stream(messages, cfg, tools, run_tool) -> AsyncIterator[dict]:
    convo = [dict(m) for m in messages]
    if tools:
        convo[0] = {"role": "system", "content": convo[0]["content"] + TOOL_NOTE}

    headers = _headers(cfg)
    ran: list[dict] = []
    model = cfg.model
    wrote = False

    while True:
        payload = {
            "model": cfg.model,
            "messages": convo,
            "stream": True,
        }
        if cfg.reasoning_effort:
            payload["reasoning_effort"] = cfg.reasoning_effort
        if tools:
            payload["tools"] = [{"type": "function", "function": t} for t in tools]

        text = ""
        reasoning = ""
        reasoning_field = ""
        pending: dict[int, dict] = {}
        try:
            async with httpx.AsyncClient(timeout=cfg.timeout) as client:
                async with client.stream(
                    "POST", _url(cfg.base_url, "chat/completions"), json=payload, headers=headers
                ) as resp:
                    if resp.status_code >= 400:
                        detail = (await resp.aread()).decode("utf-8", "replace")
                        raise ProviderError(
                            f"model error ({resp.status_code}): {detail[:500]}"
                        )
                    async for line in resp.aiter_lines():
                        if not line.startswith("data:"):
                            continue
                        data = line[5:].strip()
                        if data == "[DONE]":
                            break
                        try:
                            chunk = json.loads(data)
                        except ValueError:
                            continue
                        model = chunk.get("model") or model
                        for choice in chunk.get("choices") or []:
                            delta = choice.get("delta") or {}
                            for key in ("reasoning_content", "reasoning", "thinking"):
                                thought = delta.get(key)
                                if isinstance(thought, str) and thought:
                                    if not reasoning_field:
                                        reasoning_field = key
                                    reasoning += thought
                                    yield {"type": "thinking", "text": thought}
                                    break
                            piece = delta.get("content")
                            if piece:
                                if not text and wrote:
                                    # A fresh assistant message after a tool
                                    # round: keep it off the previous one.
                                    yield {"type": "text", "text": "\n\n"}
                                text += piece
                                wrote = True
                                yield {"type": "text", "text": piece}
                            for call in delta.get("tool_calls") or []:
                                slot = pending.setdefault(
                                    call.get("index") or 0,
                                    {"id": "", "name": "", "arguments": ""},
                                )
                                if call.get("id"):
                                    slot["id"] = call["id"]
                                fn = call.get("function") or {}
                                if fn.get("name"):
                                    slot["name"] = fn["name"]
                                if fn.get("arguments"):
                                    slot["arguments"] += fn["arguments"]
        except httpx.HTTPError as exc:
            raise ProviderError(f"could not reach {cfg.base_url}: {exc}") from exc

        requested = [
            {
                "id": slot["id"] or f"call_{index}",
                "type": "function",
                "function": {"name": slot["name"], "arguments": slot["arguments"]},
            }
            for index, slot in sorted(pending.items())
            if slot["name"]
        ]
        if not requested or run_tool is None:
            yield {"type": "done", "model": model, "tools": ran}
            return

        assistant = {"role": "assistant", "content": text, "tool_calls": requested}
        if reasoning:
            # Some thinking models (DeepSeek) require their reasoning back
            # alongside the tool calls on the next round.
            assistant[reasoning_field or "reasoning_content"] = reasoning
        convo.append(assistant)
        for call in requested:
            name = call["function"]["name"]
            try:
                arguments = json.loads(call["function"].get("arguments") or "{}")
            except ValueError:
                arguments = {}
            if not isinstance(arguments, dict):
                arguments = {}
            yield {
                "type": "tool",
                "id": call["id"],
                "name": name,
                "arguments": arguments,
            }
            result = await run_tool(name, arguments)
            ran.append({"name": name, "arguments": arguments, "result": result})
            yield {
                "type": "tool_result",
                "id": call["id"],
                "name": name,
                "result": result,
            }
            convo.append(
                {"role": "tool", "tool_call_id": call["id"], "content": result}
            )
