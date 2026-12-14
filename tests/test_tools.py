"""Tool helpers that do not need a running kernel."""

from ai_in_notebook.tools import _call_code, _resolve_code, mentioned, tool_names


def test_mentioned_names_in_order_without_duplicates():
    source = "Use `add` and `scale`, then `add` again; ignore `x = 1`."
    assert mentioned(source) == ["add", "scale"]


def test_mentioned_ignores_prose():
    assert mentioned("Add two numbers, please.") == []


def test_generated_resolve_code_compiles():
    compile(_resolve_code(["add", "weird name"]), "<resolve>", "exec")


def test_generated_call_code_compiles_and_escapes():
    code = _call_code("add", {"a": 1, "text": "it's \"quoted\""})
    compile(code, "<call>", "exec")
    assert "add(**" in code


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
