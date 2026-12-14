# Research: putting an AI agent inside the existing notebook UI

Date: 2026-12-09
Status: complete — decision pending

## The question

The Notion page "Try to solve it" (2026-12-08) says:

> Jupyter interface with AI in it. I wish I could just incorporate it in the
> existing jupyter interface instead of rebuilding it. A plugin would've been
> nice. I'll research this first.

So: what are the ways to get an agent into the notebook UI without forking
Jupyter, and where is there still room to build something of our own?

## Executive summary

1. **The "plugin would be nice" wish has been granted — twice over.** Jupyter AI
   v3 (April 2026) is now a chat panel *inside* JupyterLab that drives external
   agents over ACP (Agent Client Protocol), including OpenCode, Claude, Codex,
   Gemini, Copilot, Goose, Kiro, Mistral Vibe. Notebook Intelligence (NBI) does
   the same for Claude Code plus inline chat/completion. Both are plugins; neither
   rebuilds the notebook.
2. **The notebook-editing gap is now a tooling problem, not a UI problem.**
   `jupyter-server-mcp` exposes notebook operations as MCP tools; agents modify
   notebooks through it. Live visibility is handled either by the collaboration
   stack (`jupyter-collaboration` / `jupyter-server-documents`) or by
   file-change reload extensions.
3. **The remaining gaps are semantics, not surfaces.** Concurrency between a
   human and an agent in the same notebook, stale-write protection, and
   "works with any agent, no ACP adapter" are still weak spots. That is exactly
   what `jupyter-pair` already addresses.
4. **Do not build another chat panel.** Build the layer that makes agents
   *safe and visible* inside a notebook, and plug it into Jupyter AI as a custom
   MCP server/skill. Fallback: contribute upstream.

## Landscape (as of Dec 2026)

| Project | What it is | How the agent acts | Live in the open notebook? | Notes |
|---|---|---|---|---|
| **Jupyter AI v3.x** (`jupyter-ai`) | Official, incubating in JupyterLab org. Chat panel in JupyterLab; ACP agents (incl. OpenCode) | ACP + Jupyter MCP server (`jupyter_server_mcp`) | Yes (RTC / live-reload stack) | BSD-3. Ships no agent. Chats are `.chat` files; permission prompts |
| **jupyter-ai-core** | The "JupyterLab + extensions for a terminal coding agent" package | MCP via `jupyter-server-mcp-proxy` | Yes | Terminal agent, no chat panel; newest piece (0.0.0a0) |
| **jupyter-server-mcp** | MCP server extension for Jupyter Server; registers Python tools; proxy for stdio agents | MCP tools | Depends on live-reload layer | The de-facto standard tool bridge |
| **Notebook Intelligence (NBI) 6.3** | Chat + inline chat + completion + agent + Claude mode (Claude Agent SDK) | Claude Code SDK / built-in agent / experimental ACP (Codex) | Yes (external-change refresh) | GPL-3.0. Feature-rich, single-vendor-ish |
| **Jupyter AI Lite** | Browser-side assistant (Jupyternaut) for JupyterLab/Notebook 7/JupyterLite | Direct provider calls + JupyterLab commands | Yes (same page) | No server; no terminal agent |
| **xtralab** | Opinionated JupyterLab meta-package for coding agents; agent launcher, git diffs, MCP | Terminal agents + MCP | Yes | BSD-3. Desktop app too |
| **jupyter-sidekick** | Early JupyterLab extension: one ACP agent bound per chat, Zed-inspired | ACP; agent writes `.ipynb`, server documents reflect it | Yes, via `jupyter-server-documents` | Reference design for upstream discussion |
| **jupyter-collaboration / jupyter-server-documents** | CRDT (Yjs/pycrdt) rooms; server owns document state | Not an agent tool — the substrate | Yes | The real-time layer jupyter-pair joins |
| **jupyter-live-content** | File-change → reload extension (no RTC) | N/A | Text/markdown/images only — **explicitly not notebooks** | Notebook reconciliation still unsolved upstream |
| **ganymede / nb-cli** | Standalone server speaking the collaboration protocol; CLI + MCP for rooms | Rooms (CRDT) + MCP | Yes | Same protocol as jupyter-pair |
| **jupyter-pair** (ours) | OpenCode plugin + skill; joins the CRDT room and mutates cells | Direct CRDT mutation, cell-id addressing, stale-write guard | Yes, no reload at all | OpenCode V2-specific; npm package + `npx skills add` |

## The four architectures

1. **ACP chat panel** (Jupyter AI, NBI, sidekick)
   - JupyterLab extension starts the agent process and speaks ACP; agent reports
     models, modes, permissions, tool calls.
   - Pros: standard protocol, permission prompts, chat UI, works with many agents.
   - Cons: you inherit the agent's own tool loop; the notebook is just files to it
     unless the MCP server gives better semantics.

2. **MCP tool bridge** (jupyter-server-mcp, jupyter-ai-core, xtralab)
   - A server-side MCP server exposes notebook/JupyterLab operations; the agent
     connects over stdio via `jupyter-server-mcp-proxy`.
   - Pros: agent-agnostic, works with terminal agents, small surface.
   - Cons: tools are mostly file-shaped; cell identity, concurrency and outputs
     are second-class. This is where jupyter-pair's cell-id + hash-guard model
     is genuinely better.

3. **CRDT room client** (jupyter-pair, ganymede, sidekick via server-documents)
   - Join `json:notebook:<fileId>` over the collaboration websocket; mutate the
     shared document. No file-change dialog, no reload, user's unsaved edits are
     preserved.
   - Pros: truly live; concurrency-safe by construction; outputs visible.
   - Cons: depends on the RTC stack being installed (`jupyter-collaboration` /
     `jupyter-server-documents`), and the protocol/API moves between versions.

4. **File write + live reload**
   - Agent rewrites `.ipynb`; an extension notices and reverts/merges the open doc.
   - Pros: simplest for the agent; works with every tool.
   - Cons: needs the reload layer; unsaved edits and outputs are the hard part —
     `jupyter-live-content` deliberately refuses notebooks; JupyterLab #18699
     (open) asks upstream to solve it.

## What jupyter-pair already proved

- The room ID is not the path (`json:notebook:<fileId>`), and pycrdt's provider
  API is subtle; documented in `jupyter-pair/REFERENCE.md`.
- Cell **ids** are stable and are a better address than indices.
- A **source-hash stamp** (`metadata.agent_seen`) makes stale writes refuse
  instead of clobbering the human's keystrokes.
- Running cells through `jupyter_client` and writing outputs back into the room
  works; the outputs render in the user's tab.
- The whole thing fits in a skill + plugin, no JupyterLab fork, no server patch.

## Where there is still room to build

Ranked by (gap size × fit with what we know):

1. **Agent-native notebook semantics over MCP.**
   Cell-id addressing, stale-write guards, "run this cell and give me the
   outputs" as first-class tools — exposed as an MCP server so *any* agent
   (OpenCode, Claude Code, Codex) gets them, and registerable in Jupyter AI as a
   custom MCP server. Today the MCP tools are file-shaped; this is the clearest
   differentiation.
2. **Notebook live updates without the full RTC dependency.**
   JupyterLab #18699 is open, `jupyter-live-content` skips notebooks, and the
   known workaround is "install jupyter-collaboration". A small, correct
   notebook-aware change detector (cell-level diff, preserve outputs/kernel) is
   upstreamable and useful to every agent workflow.
3. **Concurrent human+agent editing UX.**
   Awareness ("agent is editing cell X"), presence, and conflict announcements.
   The CRDT layer supports awareness already; nobody surfaces it for agents.
4. **Agent-agnostic, no-ACP-adapter path.**
   jupyter-pair's skill+CLI model works with anything that can run a command;
   ACP coverage varies per agent and version.
5. **A better OpenCode persona/plugin for Jupyter AI.**
   Jupyter AI lists OpenCode as supported, but the OpenCode-specific experience
   (tools, permission UX, skill packaging) is not what we would build.

Explicitly **not** worth doing: another chat sidebar, another persona framework,
or a fork of JupyterLab.

## Options

### A. Continue `jupyter-pair`, generalise it into an MCP server (recommended)

Turn the CRDT/cell-id machinery into a small MCP server + skill:

- tools: `notebook_read`, `notebook_insert_cell`, `notebook_edit_cell`,
  `notebook_delete_cell`, `notebook_run_cell` (with outputs), all by cell id;
- server-side stale-write guard and concurrency notices;
- registers in Jupyter AI via `.jupyter/mcp_settings.json`, and works with
  `jupyter-ai-core` / terminal agents without an ACP adapter;
- keeps the OpenCode plugin as one client of the same core.

Why: builds on proven code, differentiates on semantics rather than UI, and
lands inside the ecosystem instead of beside it.

### B. Contribute upstream

Land cell-id + stale-write semantics in `jupyter-ai-tools` / `jupyter-server-mcp`,
and the notebook live-reload piece in JupyterLab (#18699).

Why: highest leverage, lowest maintenance; slowest, and depends on review.

### C. Build the notebook live-reload shim

Implement the missing piece of `jupyter-live-content`: cell-level reconciliation
of out-of-band `.ipynb` changes for vanilla JupyterLab, no RTC stack.

Why: real gap, small scope, upstreamable — but narrower than A.

### D. Build a new chat panel / persona

Not recommended. Jupyter AI, NBI, xtralab and sidekick already cover it.

## Recommendation

**A, with C as the first slice and upstreaming (B) as the exit.**

Concretely, the first milestone:

1. Extract the cell-id + CRDT core from `jupyter-pair` into a standalone Python
   package (`ainb` / `ai-in-notebook`) with no OpenCode dependency.
2. Wrap it in an MCP server (`notebook_*` tools by cell id, outputs included,
   stale-write guard).
3. Verify it end-to-end with OpenCode and with Jupyter AI's custom-MCP path.
4. Only then decide whether to add the live-reload shim for non-RTC setups.

## Open decisions

- Name/package: `ai-in-notebook` (dir) vs `ainb` vs keep `jupyter-pair`.
- Distribution: MCP server only, Jupyter AI persona, OpenCode plugin, or all three.
- Scope: notebooks only, or also file editors / consoles.
- Dependency posture: require `jupyter-collaboration`/`jupyter-server-documents`,
  or degrade to file-write + reload when absent.

## Sources

- Jupyter AI repo + docs: https://github.com/jupyterlab/jupyter-ai ,
  https://jupyter-ai.readthedocs.io
- Jupyter AI concepts / MCP tools: https://jupyter-ai.readthedocs.io/en/latest/users/concepts.html
- jupyter-server-mcp: https://github.com/jupyter-ai-contrib/jupyter-server-mcp
- jupyter-server-documents (RTC): https://github.com/jupyter-ai-contrib/jupyter-server-documents
- jupyter-live-content (reload, notebooks excluded): https://github.com/jupyter-ai-contrib/jupyter-live-content
- JupyterLab #18699 (external change detection): https://github.com/jupyterlab/jupyterlab/issues/18699
- Notebook Intelligence: https://github.com/plmbr/notebook-intelligence
- xtralab: https://github.com/jtpio/xtralab
- jupyter-sidekick: https://github.com/SchmidtDSE/jupyter-sidekick
- Awesome Jupyter AI (103 extensions): https://openteams.com/awesome-jupyter-ai-extensions
- Local prior art: `~/Code/jupyter-pair` (REFERENCE.md, SKILL.md)
