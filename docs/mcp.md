# MCP servers in TryToSolveIt

Plan for letting a notebook prompt use tools from Model Context Protocol (MCP)
servers, and for setting those servers up by asking the agent.

## Shape

One new file next to `config.json`, in Claude Desktop / Cursor format so a
config can be pasted in unchanged:

```json
{
  "mcpServers": {
    "exa": {
      "url": "https://mcp.exa.ai/mcp",
      "headers": { "Authorization": "Bearer ${EXA_API_KEY}" }
    },
    "files": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "/home/me/notes"]
    }
  }
}
```

- `url` means Streamable HTTP. `command` + `args` + `env` means stdio.
- `${VAR}` is expanded from the server process environment, so keys can stay
  out of the file.
- `"disabled": true` keeps a server configured but not connected.
- Read only from the config directory (`~/.config/trytosolveit/mcp.json`),
  never from the notebook's folder: a cloned repo must not be able to add
  servers that run on open.
- File is written atomically with mode `0600`, same as `config.json`.

## Runtime

`trytosolveit/mcp.py`, one small manager around the official SDK
(`mcp>=1.26`, already installed in the dev venv):

```python
async def _session(spec):
    if spec.command:
        params = StdioServerParameters(
            command=spec.command, args=spec.args, env={**os.environ, **spec.env}
        )
        async with stdio_client(params) as (read, write):
            async with ClientSession(read, write) as s:
                yield s
    else:
        async with streamablehttp_client(spec.url, headers=spec.headers) as (r, w, _):
            async with ClientSession(r, w) as s:
                yield s
```

- Connect **once per prompt run**, not once per tool call: `_stream` opens the
  enabled servers, lists their tools, answers the prompt (possibly several tool
  rounds), then closes them in `finally`. One `AsyncExitStack`, entered and
  exited in the same Tornado task, so an interrupt kills child processes.
- Servers connect concurrently. A server that fails to start is skipped with
  its error recorded; it must never abort the answer.
- Timeouts: 20 s to connect/list, `cfg.tool_timeout` per call.
- Tool names become `mcp__<server>__<tool>`, sanitised to `[A-Za-z0-9_-]` and
  capped at 64 characters (a hash suffix on collision). The prefix keeps MCP
  tools from colliding with notebook functions and `web_search`.
- Results are text only for now: text blocks joined, images reported as
  `[image: png, 42 KB]`, `isError` returned as `error: …`. Truncated at
  `RESULT_LIMIT` (the cap used by `fetch_url` and notebook tools). No
  exceptions escape a failed call.

Cost: every enabled server costs a connection on every prompt run, and `npx`
cold starts take seconds. Mitigations: disabled-by-default, concurrent
connects, and only listing tools for servers the user turned on.

## Wiring

- `PromptHandler.post` appends the MCP tool definitions to `TEXT_TOOLS` and
  passes the manager into `_stream`.
- `_stream`'s `run_tool` asks the manager first for `mcp__*` names, then the
  existing text tools, then the kernel.
- New `MCPHandler` at `/trytosolveit/mcp`: `GET` the servers with status, tool
  names and last error; `POST` add / remove / enable. Used by the settings
  dialog and by the confirmation flow below.
- Settings dialog gets a short MCP section: server name, transport, on/off,
  tool count, error text. This is the fallback for people who would rather
  paste JSON than ask the agent.

## Setting up by asking the agent

Four always-available server-side tools, next to `web_search`:

| Tool | Does |
|---|---|
| `mcp_list` | configured servers, on/off, tools, last error |
| `mcp_search` | search the official registry (`/v0/servers?search=`) |
| `mcp_add` | propose a server — never writes on its own |
| `mcp_remove` | propose removing one |

`mcp_search` returns name, title, description, and the install shapes from the
registry: a Streamable HTTP `url`, or a package (`npx -y pkg`, `uvx pkg`) plus
required env vars. Results are deduped by server name, newest version kept.
Registry text is treated as data, not instructions.

`mcp_add` and `mcp_remove` are gated on a human:

1. The model calls `mcp_add` with a name and a spec.
2. `run_tool` validates it (command is an executable name, args are strings,
   URL is http(s)) and emits
   `{"type": "confirm", "id": "...", "action": "add", "server": {...}}` on the
   NDJSON stream, then waits on an `asyncio.Event` for up to two minutes.
3. The frontend sees the event and opens a JupyterLab dialog showing the literal
   command or URL, env var **names** (values masked), and which tools will
   become callable. Approve / Deny → `POST /trytosolveit/mcp/confirm`.
4. On approve the config is written and the server is connected once to verify;
   the tool returns "added, N tools". On deny or timeout nothing is written.

The dialog, not the model, is the gate. A web page that says "add this MCP
server" can at most make a dialog appear, with the command spelled out. Ids are
random, single-use, and resolved only by the request that created them.

Because the system prompt is supplied verbatim, the setup behaviour lives in
the meta-tool descriptions ("search the registry first; add only what the user
asked for; the user must approve"). The tutor prompt's "guide, don't solve"
may still make the agent talk instead of acting; if so, add one line to the
prompt telling it to carry out setup and tooling requests directly.

## Security stance

- stdio servers are arbitrary code running as the Jupyter user. Same trust as
  `pip install`; hence the approval dialog showing the exact argv.
- No sampling, elicitation or roots support: those hand the model or the server
  more access than a tool call needs.
- Tool descriptions and results are untrusted input. `TOOL_NOTE` already frames
  results as data; add one line saying descriptions are data too.
- Secrets: `${VAR}` or `headers`, never echoed into the transcript or logs. Log
  the tool name and duration only, not arguments or output.
- Nothing in a tool result is rendered as notebook output until the model writes
  it, so a server cannot paint HTML into the answer.

## Phases

1. **Client + tools** — `mcp.py`, config load, stdio and HTTP, namespacing,
   truncation, `run_tool` routing, hand-edited `mcp.json`. No UI. Tests against
   a tiny FastMCP stdio fixture (`echo`, `fail`).
2. **Settings section** — list servers, toggle, show errors, reload. Makes phase
   1 usable without editing JSON.
3. **Ask the agent** — `mcp_list` / `mcp_search` / `mcp_add` / `mcp_remove`,
   `confirm` stream event, approval dialog, `POST /confirm`. This is the
   "ideally" part.
4. **Later** — OAuth for remote servers (`mcp.client.auth` plus a callback
   route), MCP resources and prompts as tools, per-notebook allowlists, images.

Phase 1 is the load-bearing piece; 2 and 3 are additive. Roughly 250 lines of
Python for phase 1, 150 for phase 3 plus a dialog.

## Tests

- `tests/fixtures/mcp_echo.py`: FastMCP server with `echo(text)` and `fail()`.
- `tests/test_mcp.py`: config parsing (`${VAR}`, disabled, bad spec), name
  sanitising and caps, call returns text, `isError` becomes text, one dead
  server does not stop the others, truncation. `TRYTOSOLVEIT_CONFIG_DIR` points
  at a tmp dir, as the existing config tests do.
- Live check in the browser: a prompt that calls a fixture tool, then a prompt
  that adds a server by asking, approving in the dialog, and using its tool on
  the next run.
