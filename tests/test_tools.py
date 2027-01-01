"""Tool helpers that do not need a running kernel."""

import ast

from trytosolveit.tools import _call_code, _resolve_code, mentioned, tool_names


def test_mentioned_names_in_order_without_duplicates():
    source = "Use `add` and `scale`, then `add` again; ignore `x = 1`."
    assert mentioned(source) == ["add", "scale"]


def test_mentioned_ignores_prose():
    assert mentioned("Add two numbers, please.") == []


def test_generated_resolve_code_compiles():
    compile(_resolve_code(["add", "weird name"]), "<resolve>", "exec")


def test_generated_call_code_compiles_and_escapes():
    code = _call_code("add", {"a": 1, "text": "it's \"quoted\""})
    # The call may await a coroutine at top level, which IPython allows.
    compile(code, "<call>", "exec", flags=ast.PyCF_ALLOW_TOP_LEVEL_AWAIT)
    assert "add(**" in code


def test_generated_call_code_awaits_async_tools():
    code = _call_code("slow_add", {"a": 1})
    assert "isawaitable" in code
    assert "await _trytosolveit_result" in code


def test_generated_call_code_cleans_up_its_names():
    code = _call_code("add", {})
    assert "_trytosolveit_args" in code
    assert "globals().pop" in code


def test_generated_code_caps_large_outputs():
    resolve = _resolve_code(["x"], max_value_chars=123)
    compile(resolve, "<resolve>", "exec")
    assert "limit = 123" in resolve
    assert "truncated" in resolve

    call = _call_code("add", {}, max_output=456)
    compile(call, "<call>", "exec", flags=ast.PyCF_ALLOW_TOP_LEVEL_AWAIT)
    assert "> 456" in call
    assert "truncated" in call


def cell(cell_id, source, cell_type="markdown", **ai):
    metadata = {"ai": ai} if ai else {}
    return {"id": cell_id, "cell_type": cell_type, "metadata": metadata, "source": source}


def test_names_carry_to_later_prompts():
    notebook = {
        "cells": [
            cell("note", "Use `add` for sums."),
            cell("p1", "And `scale` the result.", "code", type="prompt"),
            cell("p2", "Now `add` it again.", "code", type="prompt"),
            cell("below", "`ignored`"),
        ]
    }
    assert tool_names(notebook, "p2") == ["add", "scale"]


def test_skipped_cells_do_not_contribute_names():
    notebook = {
        "cells": [
            cell("hidden", "`secret`", skipped=True),
            cell("p", "`show` it", "code", type="prompt"),
        ]
    }
    assert tool_names(notebook, "p") == ["show"]
