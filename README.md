# TryToSolveIt

Solveit-style prompt cells for JupyterLab: put a prompt **anywhere** in a
normal `.ipynb`, and the model sees only the notes, code and answers above it.
The answer appears as the prompt cell's own output.

A prompt cell is a code cell tagged `metadata.ai.type = "prompt"`. `nbformat`
only defines code, markdown and raw cells, and only code cells can carry
outputs — so this keeps the notebook a standard, portable `.ipynb` while still
giving the prompt a real output area.

Design: [`docs/design.md`](docs/design.md) · MCP plan: [`docs/mcp.md`](docs/mcp.md) · Research: [`docs/research.md`](docs/research.md)

## Install

```sh
pip install "git+https://github.com/fakhirali/trytosolveit"
jupyter lab
```

JupyterLab 4.x is not a declared dependency, so install it first if you do
not have it. The package ships the prebuilt JupyterLab extension, so Node and
jlpm are not needed to install or run it. A small tour is in
[`examples/tour.ipynb`](examples/tour.ipynb).

## Use

The first prompt asks for the model: endpoint, model, thinking level and API
key. The same form opens from the settings button on the notebook toolbar, from
the cell context menu, and from **TryToSolveIt: Set up model and key** in the
command palette. Nothing else has to be configured, and there is no launcher
script.

Settings are stored on the server, not in the notebook or the browser:

```text
~/.config/trytosolveit/config.json     # %APPDATA%\trytosolveit on Windows
```

The file is written with mode 600, so a key pasted into the form is readable
only by the account running Jupyter. `POST /trytosolveit/config` never returns
the key itself, only whether one is saved.

Defaults point at **OpenCode Go** (`https://opencode.ai/inference/go/openai/v1`)
with `deepseek-v4.1-flash`; change the endpoint and model in the form to use
another provider. `Load list` asks the provider which models the key can call.

Deployments can still pin everything, and their values win over the form:

```python
c.TryToSolveItConfig.base_url = "https://opencode.ai/inference/go/openai/v1"
c.TryToSolveItConfig.model = "deepseek-v4.1-flash"
c.TryToSolveItConfig.reasoning_effort = ""              # or TRYTOSOLVEIT_REASONING_EFFORT
c.TryToSolveItConfig.api_key = ""                       # or TRYTOSOLVEIT_API_KEY
```

Temperature and max tokens are not sent, so each model uses its own defaults.
The thinking level is sent as `reasoning_effort`; leave it on Default to omit
it.

Order, strongest first: Jupyter config, `TRYTOSOLVEIT_*` / provider environment
variables, the saved form settings, the built-in defaults.

Then in a notebook:

1. In command mode press **Shift+P** (or right-click a cell → **Insert AI
   prompt cell**, also in the palette under **TryToSolveIt**). It creates a
   code cell tagged as a prompt below the current cell and puts it in edit mode.
   If the current cell is an empty code cell, such as the one Shift+Enter just
   left, it becomes the prompt instead.
2. Or select any cell and press **P** to mark it as a prompt, like **M** marks
   markdown, or pick **Prompt** from the cell type menu in the toolbar. A
   markdown or raw cell turns into a code cell first, since the answer needs an
   output. Press **P** again (or pick another cell type) to drop the mark and
   get a plain code cell back; **M** makes it markdown and the mark goes with
   the type. Changing a cell to markdown drops its output, so copy an answer
   you want to keep, or press **W** to turn its code into cells first.
3. Type a question and press **Shift+Enter** (or the toolbar Run button, or
   Ctrl+Enter). The question is not sent to the kernel; the answer appears as
   the cell's output, rendered as markdown. Run All skips prompt cells.
4. Press **W** on an answered prompt to turn the Python fenced code blocks in
   the answer into real code cells, inserted below it in order.
5. Right-click any cell → hide from AI context / pin in AI context.

Prompt cells are marked visually: a blue bar on the left, **AI** where the
execution count normally sits, and the question rendered as plain prose (UI
font, no syntax colours, no auto-indent, so Enter always starts a new line at
the left margin). Run All leaves prompt cells alone: no request, no output, no
kernel execution, so only code and markdown cells run. An empty prompt never
runs on any path either.

Cell metadata is plain JSON: `{"ai": {"type": "prompt"}}`. The answer is a
normal `display_data` output (`text/markdown` + `text/plain`). Notebooks stay
standard `.ipynb` files.

## Tools

Define a function in a code cell, run the cell, then name it in backticks in
your prompt:

```python
def add(a: float, b: float) -> float:
    """Add two numbers."""
    return a + b
```

> Use `add` to add 2.5 and 3.25, then tell me the result.

The signature and docstring become the model's tool schema. The call runs in
the notebook's kernel, so it sees live state; the return value, printed output
or traceback goes back to the model, which writes the final answer. Prompts with
no tools behave as before.

Backticked names that are not functions are read from the kernel instead, and
their `repr` is added to the context right where the name appears:

```markdown
> The radius is `r` — what is the area?
```

```text
[note]
The radius is `r` — what is the area?
[value]
r = 2.5
```

Values are not truncated and only appear in cells that name them.

Calls are recorded in the output's metadata (not in the conversation):

```json
{ "ai": { "model": "…", "tools": [
  { "name": "add", "arguments": { "a": 2.5, "b": 3.25 }, "result": "5.75" }
] } }
```

A name introduced in one cell stays available to every prompt below it, because
that cell is in their context. So you can explain the tools once, near the top
of the notebook, and later prompts can just say "use the tool".

## Web search

Two tools are always available, in every prompt:

- `web_search(query, count?)` — titles, links and page text from Exa, which
  needs no API key; DuckDuckGo via `ddgs` if Exa fails. `count` defaults to 6
  and is capped at 10; result text is not truncated.
- `fetch_url(url)` — the readable text of a page, for release notes, docs or
  JSON APIs, not truncated.

The model calls them on its own when a fact may have changed since its
training; the prompt does not need to mention them. Answers that used the web
are expected to cite the source URL.

## Context

Each prompt is a fresh request. The model gets the system prompt and a labelled
transcript of every non-skipped cell above it: notes, code and outputs, earlier
prompts with their thinking, tool calls and final answers, and values named in
backticks. Nothing
is trimmed for length, and code outputs and kernel values are not truncated.

## Streaming

The answer streams into the cell as it is written. The server sends
newline-delimited JSON (`thinking` and `text` deltas, `tool` and
`tool_result` notifications, a final `done` with the model and calls), and the
frontend repaints the cell's markdown at most every 80 ms. Re-running a prompt
aborts its previous stream.

Thinking and tool calls are collected in order into one collapsible
`<details>` block above the answer. Inside it, each thinking pass and each tool
call has its own nested `<details>` block; thinking passes are indented as
blockquotes so they read differently from the answer, and tool blocks show the
arguments and result. The outer block is open while the answer streams and
closes when it finishes, leaving the answer visible. Nested blocks start
closed; one you open stays open as more text streams in.

While an answer runs the cell's gutter shows a pulsing **AI…** and the
notebook's kernel indicator reads busy. Code cells do not wait for the answer:
Shift+Enter queues the code cell with the kernel and advances right away, even
mid-answer. Prompts wait in line. Submit another prompt while one is running
and it waits with a dimmed **AI…** gutter and *Queued…* output, then starts
when the current answer finishes. Shift+Enter on a prompt moves to the cell
below right away, only adding a blank code cell when there is no cell below it,
so you can keep writing while the answer streams.
Interrupting the kernel (toolbar stop, Kernel menu) cancels the answer too,
leaving the partial text marked *Interrupted.*

## Develop

```sh
python -m venv .venv && . .venv/bin/activate
SKIP_JUPYTER_BUILDER=1 pip install -e ".[test]"
pytest -q

jlpm install
jlpm build:prod
jupyter labextension develop . --overwrite   # once: serve the repo copy
```

The built extension in `trytosolveit/labextension` is committed, because
`pip install git+...` copies the repository as it is and does not run Node.
After changing `src/` or `style/`, run `jlpm build:prod` and commit the
refreshed folder. `SKIP_JUPYTER_BUILDER=1` keeps an editable install from
rebuilding it, since `jlpm build:prod` already does that.

After that, `jlpm build:prod` plus a browser reload is enough for frontend
changes; Python changes need a server restart. In a pip install the static
files are copied into `share/jupyter/labextensions` instead.

`scripts/serve.sh` is an optional dev launcher: it serves this checkout as the
root directory, turns the token off, and digs a key out of the OpenCode desktop
app. Users do not need it; the settings form is the supported path.

## Status

Works in JupyterLab 4.6: prompt cells are tagged code cells and answers stream
into the cell's output. Shift+Enter, the toolbar, and Ctrl/Alt+Enter route
through the AI path; Run All, Run All Above/Below and Restart & Run All skip
prompt cells. **Prompt** is in the cell type
menu, `P` toggles the mark, `W` turns Python fenced code blocks into cells, and the
model can call notebook functions named in backticks, `web_search`, and
`fetch_url`. MCP servers are planned in `docs/mcp.md`; the roadmap is in
`docs/design.md`.
