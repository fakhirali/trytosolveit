"""Turn the cells above a prompt into model input."""

from __future__ import annotations

import re
from functools import lru_cache

from .tools import mentioned

TRACE_SUMMARY = "<summary>Thinking and tool calls</summary>"


@lru_cache(maxsize=1)
def _encoding():
    try:
        import tiktoken
        return tiktoken.get_encoding("o200k_base")
    except Exception:  # noqa: BLE001 - fall back to a rough estimate
        return None


def count_tokens(text: str) -> int:
    """Approximate model tokens, using tiktoken when available."""
    encoding = _encoding()
    if encoding is None:
        return (len(text) + 3) // 4
    return len(encoding.encode(text))


def _without_trace(markdown: str) -> str:
    """Drop the collapsible thinking/tool trace, keeping the answer."""
    trimmed = markdown.lstrip()
    if not trimmed.startswith("<details"):
        return markdown
    summary_at = trimmed.find(TRACE_SUMMARY)
    if summary_at < 0 or summary_at > 140:
        return markdown
    depth = 0
    for match in re.finditer(r"</?details\b[^>]*>", trimmed, re.IGNORECASE):
        depth += -1 if match.group(0).startswith("</") else 1
        if depth == 0:
            return trimmed[match.end():].lstrip()
    return markdown


def _text(value) -> str:
    return "".join(value) if isinstance(value, list) else (value or "")


def _ai(cell: dict) -> dict:
    ai = (cell.get("metadata") or {}).get("ai")
    return ai if isinstance(ai, dict) else {}


def _output(cell: dict, limit: int = 2000) -> str:
    parts = []
    for out in cell.get("outputs", []) or []:
        if out.get("output_type") == "stream":
            parts.append(_text(out.get("text")))
        elif out.get("output_type") in ("execute_result", "display_data"):
            parts.append(_text((out.get("data") or {}).get("text/plain")))
        elif out.get("output_type") == "error":
            parts.append(f"{out.get('ename', 'Error')}: {out.get('evalue', '')}")
    text = "\n".join(p.strip() for p in parts if p.strip())
    return text[:limit] + "\n… [truncated]" if len(text) > limit else text


def _reply(cell: dict) -> str:
    """The AI answer stored as markdown output of a prompt cell."""
    parts = []
    for out in cell.get("outputs", []) or []:
        if out.get("output_type") not in ("execute_result", "display_data"):
            continue
        data = out.get("data") or {}
        text = _without_trace(_text(data.get("text/markdown")))
        if text.strip():
            parts.append(text.strip())
    return "\n\n".join(parts)


def _values(source: str, values: dict[str, str] | None) -> str:
    """Current values of the variables this cell names in backticks."""
    if not values:
        return ""
    lines = [f"{name} = {values[name]}" for name in mentioned(source) if name in values]
    return "[value]\n" + "\n".join(lines) if lines else ""


def _block(cell: dict, values: dict[str, str] | None = None) -> str | None:
    """Render one cell as a labelled block, or None if it is excluded."""
    ai = _ai(cell)
    if ai.get("skipped"):
        return None

    src = _text(cell.get("source")).strip()
    kind = ai.get("type") or cell.get("cell_type")

    if kind == "prompt":
        body = f"[prompt]\n{src}"
        extra = _values(src, values)
        if extra:
            body += f"\n{extra}"
        answer = _reply(cell)
        if answer:
            body += f"\n\n[reply]\n{answer}"
        return body

    if kind == "reply":
        body = f"[reply]\n{src}"
    elif kind == "markdown":
        body = f"[note]\n{src}"
    elif kind == "code":
        body = f"[code]\n```python\n{src}\n```"
        out = _output(cell)
        if out:
            body += f"\n[output]\n```\n{out}\n```"
    else:
        body = f"[{kind}]\n{src}"

    extra = _values(src, values)
    if extra:
        body += f"\n{extra}"

    return body


def build_messages(
    nb: dict,
    cell_id: str,
    system_prompt: str,
    max_tokens: int,
    values: dict[str, str] | None = None,
    today: str = "",
) -> list[dict]:
    cells = nb.get("cells", [])
    ids = [c.get("id") for c in cells]
    if cell_id not in ids:
        raise ValueError(f"no cell with id {cell_id!r} in notebook")
    index = ids.index(cell_id)

    prompt_cell = cells[index]
    if _ai(prompt_cell).get("type") != "prompt":
        raise ValueError(f"cell {cell_id!r} is not a prompt cell")
    prompt = _text(prompt_cell.get("source")).strip()
    if not prompt:
        raise ValueError(f"prompt cell {cell_id!r} is empty")

    blocks = [
        (bool(_ai(c).get("pinned")), block, count_tokens(block))
        for c in cells[:index]
        for block in [_block(c, values)]
        if block
    ]

    # Trim oldest non-pinned blocks until the transcript fits.
    total = sum(tokens for _, _, tokens in blocks)
    while blocks and total > max_tokens:
        for i, (pinned, _, tokens) in enumerate(blocks):
            if not pinned:
                blocks.pop(i)
                total -= tokens
                break
        else:
            break

    transcript = "\n\n".join(block for _, block, _ in blocks)
    content = f"{transcript}\n\n---\n\n{prompt}" if transcript else prompt
    extra = _values(prompt, values)
    if extra:
        content += f"\n\n{extra}"
    if today:
        content = f"{content}\n\nToday is {today}."

    return [
        {"role": "system", "content": system_prompt.strip()},
        {"role": "user", "content": content},
    ]
