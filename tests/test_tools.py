"""Tool helpers that do not need a running kernel."""

import ast
import contextlib
import io
import json

from trytosolveit.tools import _call_code, _resolve_code, mentioned, tool_names


def schema(namespace: dict, names: list[str]) -> dict:
    """Run the generated resolve code against a namespace, as a kernel would."""
    buffer = io.StringIO()
    with contextlib.redirect_stdout(buffer):
        exec(_resolve_code(names), namespace)
    return json.loads(buffer.getvalue().strip().splitlines()[-1])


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


def tool_types(namespace: dict, name: str) -> dict:
    found = schema(namespace, [name])["tools"]
    return {
        param: spec["type"]
        for param, spec in found[0]["parameters"]["properties"].items()
    }


def test_int_parameters_are_integers():
    def scale(n: int) -> int:
        return n * 2

    assert tool_types({"scale": scale}, "scale") == {"n": "integer"}


def test_string_annotations_resolve_to_their_types():
    # What `from __future__ import annotations` makes of `n: int`.
    def scale(n):
        return n * 2

    scale.__annotations__ = {"n": "int", "return": "int"}
    assert tool_types({"scale": scale}, "scale") == {"n": "integer"}


def test_optional_and_container_annotations():
    def f(a: int | None = None, b: list[int] | None = None, c: dict[str, int] | None = None):
        return None

    assert tool_types({"f": f}, "f") == {"a": "integer", "b": "array", "c": "object"}


def test_unannotated_defaults_infer_their_type():
    def f(count=3, ratio=1.5, label="x", items=None):
        return None

    assert tool_types({"f": f}, "f") == {
        "count": "integer",
        "ratio": "number",
        "label": "string",
        "items": "string",
    }


def test_unannotated_parameters_without_defaults_stay_strings():
    def f(value):
        return value

    assert tool_types({"f": f}, "f") == {"value": "string"}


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
