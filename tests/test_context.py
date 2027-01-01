"""Context-building tests; no Jupyter server required."""

import pytest

from trytosolveit.context import build_messages


def cell(cell_id, cell_type, source, ai=None, outputs=None):
    return {
        "id": cell_id,
        "cell_type": cell_type,
        "source": source,
        "metadata": {"ai": ai} if ai else {},
        "outputs": outputs or [],
    }


def notebook(*cells):
    return {"cells": list(cells)}


def make_prompt(cell_id="p", source="What does this do?"):
    return cell(cell_id, "code", source, {"type": "prompt"})


def test_includes_notes_code_and_outputs():
    nb = notebook(
        cell("n", "markdown", "Some notes"),
        cell(
            "c",
            "code",
            "print(1)",
            outputs=[{"output_type": "stream", "text": "1\n"}],
        ),
        make_prompt(),
    )
    [system, user] = build_messages(nb, "p", "Be brief.")

    assert system["content"] == "Be brief."
    assert "[cell 0: note]\nSome notes" in user["content"]
    assert "[cell 1: code]" in user["content"]
    assert "[output]" in user["content"]
    assert user["content"].endswith("What does this do?")


def test_today_is_appended_when_given():
    user = build_messages(
        notebook(make_prompt()), "p", "s", today="2026-12-11"
    )[1]["content"]

    assert user.endswith("Today is 2026-12-11.")


def test_skipped_cells_are_excluded():
    nb = notebook(
        cell("a", "markdown", "keep this"),
        cell("b", "markdown", "hide this", {"skipped": True}),
        make_prompt(),
    )
    user = build_messages(nb, "p", "s")[1]["content"]
    assert "keep this" in user
    assert "hide this" not in user


def test_cells_after_the_prompt_are_ignored():
    nb = notebook(make_prompt(), cell("after", "markdown", "later"))
    user = build_messages(nb, "p", "s")[1]["content"]
    assert "later" not in user


def test_cells_are_labelled_with_their_zero_based_position():
    nb = notebook(
        cell("a", "markdown", "first"),
        cell("b", "markdown", "skipped", {"skipped": True}),
        cell("c", "code", "x = 1"),
        make_prompt(),
    )
    user = build_messages(nb, "p", "s")[1]["content"]

    assert "[cell 0: note]\nfirst" in user
    assert "[cell 1" not in user
    assert "[cell 2: code]\n```python\nx = 1\n```" in user


def test_rejects_non_prompt_cell():
    nb = notebook(cell("c", "code", "1 + 1"))
    with pytest.raises(ValueError):
        build_messages(nb, "c", "s")


def test_rejects_an_empty_prompt():
    for source in ("", "  \n "):
        with pytest.raises(ValueError):
            build_messages(notebook(make_prompt(source=source)), "p", "s")


def test_earlier_prompt_answers_are_in_context():
    nb = notebook(
        cell(
            "q1",
            "code",
            "First question",
            {"type": "prompt"},
            outputs=[
                {
                    "output_type": "display_data",
                    "data": {"text/markdown": "First answer"},
                    "metadata": {},
                }
            ],
        ),
        make_prompt("p", "Follow up"),
    )
    user = build_messages(nb, "p", "s")[1]["content"]

    assert "[cell 0: prompt]\nFirst question" in user
    assert "[reply]\nFirst answer" in user
    assert user.endswith("Follow up")


def test_earlier_prompt_answers_keep_the_trace_block():
    answer = (
        "<details>\n<summary>Thinking and tool calls</summary>\n\n"
        "<details>\n<summary>Thinking</summary>\n\nsecret\n\n</details>\n\n"
        "<details>\n<summary>Tool call: <code>add</code></summary>\n\n"
        "args\n\n</details>\n\n</details>\n\nFinal answer"
    )
    nb = notebook(
        cell(
            "q1",
            "code",
            "First question",
            {"type": "prompt"},
            outputs=[
                {
                    "output_type": "display_data",
                    "data": {"text/markdown": answer},
                    "metadata": {},
                }
            ],
        ),
        make_prompt("p", "Follow up"),
    )
    user = build_messages(nb, "p", "s")[1]["content"]

    assert "[reply]\n" + answer in user
    assert "secret" in user
    assert "Tool call" in user
    assert "Final answer" in user


def test_variable_values_appear_where_they_are_mentioned():
    nb = notebook(
        cell("n", "markdown", "The radius is `r`."),
        cell("c", "code", "r = 2.5"),
        make_prompt("p", "What is the area of `r` squared?"),
    )
    user = build_messages(nb, "p", "s", {"r": "2.5"})[1]["content"]

    assert "[cell 0: note]\nThe radius is `r`.\n[value]\nr = 2.5" in user
    assert user.endswith("What is the area of `r` squared?\n\n[value]\nr = 2.5")


def test_values_only_where_the_name_is_mentioned():
    nb = notebook(
        cell("c", "code", "x = 1"),
        make_prompt("p", "No names here"),
    )
    user = build_messages(nb, "p", "s", {"x": "1"})[1]["content"]

    assert "[value]" not in user
