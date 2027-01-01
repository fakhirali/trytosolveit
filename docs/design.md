# Design: Solveit-like prompt cells in JupyterLab

Decisions (2026-12-09):

- Interface: **prompt cells inside a normal `.ipynb`** (not a chat panel, not a new document type).
- Backend: **direct model API** from the Jupyter server (OpenAI-compatible).

## What we are copying from Solveit

1. A prompt can be placed **anywhere** in the document; the model sees only what is above it.
2. Notes, code, outputs and prompts live in **one document**.
3. The AI's answer sits with its prompt (as the cell's output), and cells can be
   **hidden from (or pinned to) the prompt**.
4. Code runs in the notebook's normal kernel; state persists.

## Cell model: why a tagged code cell

`nbformat` defines exactly three cell types — `code`, `markdown`, `raw` — and
only code cells have an output area. A literal fourth "prompt" cell type would
stop the file being a standard notebook.

So a **prompt cell is a code cell** with metadata:

```json
{ "ai": { "type": "prompt" } }
```

It looks and behaves like a cell you type into, but the extension never sends
its source to the kernel. The answer is written back as a real output:

```json
{
  "output_type": "display_data",
  "data": { "text/markdown": "…", "text/plain": "…" },
  "metadata": { "ai": { "model": "gpt-4.1-mini" } }
}
```

That means the answer renders as markdown in the output area, survives reload,
exports with nbconvert, and is replaced when the prompt is re-run. Notes and
code remain ordinary cells, so a plain JupyterLab user sees a normal notebook.

Also on any cell:

```json
{ "ai": { "skipped": true } }   // exclude from context
{ "ai": { "pinned": true } }    // mark as pinned (no trimming now)
```

## Execution flow

```
Shift+Enter / toolbar Run / Ctrl+Enter
        │
        ▼
NotebookActions run* wrapper: is the cell metadata ai.type == "prompt"?
        │ yes                              │ no
        ▼                                  ▼
POST /trytosolveit/prompt { path, cell_id }   normal kernel execution
        │
        ├── cells and prompt come from the browser model (unsaved edits included)
        ├── walk cells above cell_id → transcript (prompts include their answers)
        ├── backticked names → tools (kernel) and [value] blocks
        └── system prompt + transcript + prompt → model, streamed back
        │
        ▼
Write text deltas, plus thinking and tool calls in a details block, into
the prompt cell's display_data output (text/markdown)
```

The response is newline-delimited JSON, not one payload: `{"type":"thinking"}`
and `{"type":"text"}` deltas, `{"type":"tool","name":…,"arguments":{…}}` before a
call runs, `{"type":"tool_result","result":…}` after, and a final
`{"type":"done","model":…,"tools":[…]}`. The handler writes and flushes each
frame; the frontend parses them and repaints the output at most every 80 ms,
so a long answer appears while it is being written. The frontend keeps the
thinking passes and tool calls in sequence and renders them as nested
`<details>` blocks inside one outer `<details>` above the answer. Running a
prompt expands its cell output if it was collapsed. The outer block is open
while streaming and closes when the response finishes; nested
blocks start closed and keep their open state across streaming repaints.
When the model writes a
new message after a tool round, a blank line is sent first, so the two
messages don't run together mid-sentence. An abort of the fetch cancels the
previous run of that cell. Reasoning from OpenAI-compatible models is passed
back with tool calls on the next round, as DeepSeek requires. Previous answers
in the prompt context include the details block, so their thinking and tool
calls are visible too.

The prior cells are sent as one labelled transcript with no token budget and no
dropping, and code outputs and kernel values are not truncated.

The wrapper covers `run`, `runAndAdvance`, `runAndInsert`, `runCells`, and the
three run-all variants. Single-cell run paths send prompt cells to the model;
the run-all variants and `runCells` (Restart & Run All) filter prompt cells out
and only execute ordinary code and markdown cells. Re-running replaces the
previous output. A prompt with no text is never a run: it is skipped by the AI
and by the kernel, and Shift+Enter still advances past it.

Shift+Enter on a prompt moves to the cell below, active and in edit mode. It
only inserts a blank code cell when there is no cell below it; an existing
prompt, code or markdown cell is used as-is. The advance happens as soon as
the run starts, not when the answer finishes, so the next prompt can be typed
and queued while the current answer streams.

### Prompts one at a time

The model call happens on the server, so the kernel is really idle while it
thinks. To make the notebook behave like it is running one cell:

- the prompt cell's `executionState` is `running` for the duration, and a
  `jp-ai-prompt-busy` class makes its gutter pulse **AI…**;
- the kernel is reported busy (`kernel._updateStatus('busy')`) so the notebook
  indicator and the tab show work in progress, and reasserted after a tool's
  idle message;
- prompts join a single `aiTail` promise, so prompts run one at a time;
- code cells never wait for an answer: every run path hands them straight to
  the kernel, so Shift+Enter queues a code cell and advances even mid-answer;
- a prompt submitted while another is in flight shows a `jp-ai-prompt-queued`
  class (dimmed **AI…**) and a *Queued…* output, then takes its turn when the
  previous answer finishes;
- `kernel.interrupt` is wrapped for the duration, so the Interrupt action
  aborts the fetch, marks the partial answer *Interrupted.*, and releases the
  queue.

None of this changes what runs: the answer still never goes to the kernel.

## Tools

A prompt can put a notebook function in the model's hands by naming it in
backticks:

```python
def add(a: float, b: float) -> float:
    """Add two numbers."""
    return a + b
```

> Use `add` to add 2.5 and 3.25.

The server collects backticked identifiers from every non-skipped cell up to and
including the prompt, then asks the notebook's kernel for their signatures with
`inspect`. Names introduced in earlier cells stay available to later prompts,
which matches the context: those cells are above them too. If a cell is hidden
from context (`ai.skipped`), its names are not collected. The docstring's first
line becomes the description and each parameter becomes a JSON-schema property
(`int`→integer, `float`→number, `bool`→boolean, `str`→string, `list`→array,
`dict`→object; anything else is `string`). Parameters without defaults are
required.

Backticked names that are not callable are values: the server asks the kernel
for `repr(value)` and `build_messages` adds a `[value]` block (`name = repr`)
directly after the cell text that mentions the name. That keeps the
substitution in place instead of dumping a list of
variables at the end. A missing name, or an unrepresentable one, is skipped.

The schemas are sent as `tools` on the completion. When the model calls one, the
server runs it in the notebook's kernel through a second `AsyncKernelClient` on
the same connection file:

- `store_history=False`, so the notebook's execution counts and history stay clean.
- the call is `name(**arguments)`, and the tool result is the printed output
  plus `repr(return_value)`, not truncated.
- exceptions come back as `ErrorName: message`; the model decides what to do.
- one assistant turn may request several calls; they are executed in order and
  each result is appended before the next model turn.
- the turn repeats until the model answers without asking for tools; there is
  no round limit, so a runaway search is stopped with Interrupt, not a counter.

Two tools are always offered, so prompts work even with no kernel: `web_search`
(Exa's hosted MCP endpoint first, keyless; DuckDuckGo via `ddgs`, Yahoo-first,
if that fails — ad redirects are dropped) and `fetch_url` (HTML stripped to
text, not truncated). `web_search` is bounded by `count` (1–10) and its text is
not truncated either. They run in the server process.
Names are resolved built-in first, then in the kernel.

The system prompt casts the model as a tutor in a Python notebook, so examples
and snippets are Python unless asked otherwise. It also tells the model it is
in a JupyterLab prompt cell: cells above are context, the reply renders below
as Markdown, and backticked functions can run as tools in the live kernel.
The first reply to a new topic
is questions about the learner's background, goal and what success looks like —
no plan or explanation yet; then one idea at a time, a check-in before moving
on, hints rather than solutions unless asked, the learner's tone and length,
and a clean stop with no offers of more. A style guide at the end bans em
dashes, semicolons between clauses, filler openers, hedges and marketing words.
The request appends today's date to the transcript. It also tells the model to
search the web first (almost always better than its own knowledge), cite
sources, check recent pages, check current library docs before using an
external library, and draw flows, structures and systems with Mermaid
diagrams in fenced ```mermaid blocks.
A deployment can replace it entirely with `c.TryToSolveItConfig.system_prompt`.

Tool calls and results from earlier prompts reach the model through the stored
answer markdown (the details block). Every call is also recorded in the answer's
output metadata:

```json
{ "ai": { "model": "…", "tools": [
  { "name": "add", "arguments": { "a": 2.5, "b": 3.25 }, "result": "5.75" }
] } }
```

## Why direct model API

- No agent CLI/ACP adapter to install; works with OpenAI, OpenRouter, vLLM,
  Ollama and LiteLLM.
- The context is ours to shape — which is the point of the Solveit model
  ("AI sees everything above"), rather than delegating tool-loop decisions.
- Trade-off: the model never gets the file system or a shell; its tools are
  the notebook functions you name plus `web_search` and `fetch_url`.

## Server extension

`trytosolveit` (Jupyter Server extension):

| Route | Purpose |
|---|---|
| `POST /trytosolveit/prompt` | `{path, cell_id, cells?}` → streamed NDJSON events |

`cells` is the notebook as it is on screen; when omitted the server reads the
file from disk. The browser sends them so prompting never has to save first,
which avoids racing the server-side save (and the "File Changed" dialog).
Errors before the first event are a JSON `502`; errors mid-stream are an
`{"type":"error"}` event.

Configuration (`jupyter_server_config.py` or env):

```python
c.TryToSolveItConfig.base_url = "https://opencode.ai/inference/go/openai/v1"
c.TryToSolveItConfig.model = "deepseek-v4.1-flash"
c.TryToSolveItConfig.reasoning_effort = ""  # or $TRYTOSOLVEIT_REASONING_EFFORT
c.TryToSolveItConfig.api_key = ""         # or $TRYTOSOLVEIT_API_KEY
c.TryToSolveItConfig.tool_timeout = 60.0
```

Temperature and `max_tokens` are omitted from requests so models use their
defaults. A non-empty `reasoning_effort` (`none`, `minimal`, `low`, `medium`,
`high`, `xhigh`, `max`) is sent as `reasoning_effort`.

OpenCode's gateway is routed per session and rejects requests without an
`x-opencode-session` header, so the client adds one whenever the base URL is on
`opencode.ai`. `scripts/serve.sh` starts the server with these settings and
resolves a key from `TRYTOSOLVEIT_API_KEY`, `OPENCODE_API_KEY`,
`~/.config/trytosolveit/key`, or the signed-in OpenCode desktop app.

## Frontend extension

Commands:

- `trytosolveit:insert-prompt` — insert a code cell tagged as a prompt below the
  active cell, or turn an empty code cell into one. Bound to **Shift+P** in
  command mode.
- `trytosolveit:toggle-prompt` — mark any cell as a prompt; a markdown or raw
  cell becomes a code cell first, because the answer needs an output. Untagging
  leaves a plain code cell. The mark is dropped automatically when the cell
  stops being a code cell (`M`, `R`), so the **AI** gutter never outlives the
  type. Bound to **P** in command mode, alongside **Y** / **M** / **R**. The
  toolbar cell type menu also gains a **Prompt** entry, next to Code, Markdown
  and Raw; choosing any other type drops the mark.
- `trytosolveit:toggle-skip` / `trytosolveit:toggle-pin` — flip `ai.skipped` /
  `ai.pinned` on the active cell.
- `trytosolveit:extract-code` — insert the answer's Python fenced code blocks as
  code cells below the prompt, in order. Bound to **W** in command mode.

Prompt cells are decorated with a `jp-ai-prompt` class on the cell node: a
brand-coloured left bar, **AI** in the execution-count gutter, and the prose
font with no syntax colours for the input. While the cell is a prompt, Enter is
handled by the extension: it inserts a plain newline, so Python indentation
never pushes the next line in (even inside brackets). The class is kept in sync
through cell metadata signals on every open notebook.

Run handling is not a keybinding: the extension wraps the `NotebookActions`
run functions (`run`, `runAndAdvance`, `runAndInsert`, `runCells`, `runAll`,
`runAllAbove`, `runAllBelow`). Shift+Enter, Ctrl/Alt+Enter and the toolbar ask
the model for prompt cells; the Run All variants and Restart & Run All skip
them.

All four menu commands are also in the command palette under **TryToSolveIt**.

## Not in v2

- Tool approval cards / per-tool permissions.
- File and terminal tools (the model's tools are the notebook functions you name
  plus `web_search` and `fetch_url`).
- MCP servers; the plan is in [mcp.md](mcp.md).

## Roadmap

1. **v0.1** — server extension + prompt/reply loop, OpenAI-compatible.
   *Done.*
2. **v0.2** — answers as the prompt cell's output; run paths routed through the
   AI executor (Run All and Restart & Run All later changed to skip prompts).
   *Done: verified in JupyterLab 4.6 (Shift+Enter, toolbar, Ctrl/Alt+Enter).*
3. **v0.3** — streaming, "apply code fences as cells", built-in web search.
   *Done: verified live — delta events paint the answer, `W` inserts cells,
   web_search/fetch_url answer from live sources.*
4. **v0.4** — context controls UI (skip badge), cell toolbar.
5. **v0.5** — approval cards for tool calls, plus file/terminal tools.
