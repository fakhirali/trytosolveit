import {
  JupyterFrontEnd,
  JupyterFrontEndPlugin
} from '@jupyterlab/application';
import {
  Dialog,
  ICommandPalette,
  ToolbarButton,
  showErrorMessage
} from '@jupyterlab/apputils';
import { Cell, ICodeCellModel } from '@jupyterlab/cells';
import {
  INotebookModel,
  INotebookTracker,
  Notebook,
  NotebookActions,
  NotebookPanel
} from '@jupyterlab/notebook';
import { settingsIcon } from '@jupyterlab/ui-components';

import { URLExt } from '@jupyterlab/coreutils';
import { ServerConnection } from '@jupyterlab/services';
import { Widget } from '@lumino/widgets';

import '../style/index.css';

const PROMPT_CLASS = 'jp-ai-prompt';
const BUSY_CLASS = 'jp-ai-prompt-busy';
const QUEUED_CLASS = 'jp-ai-prompt-queued';

/** The built-in cell type menu, extended with a Prompt entry below. */
const CELL_TYPE_SELECT =
  '.jp-Notebook-toolbarCellTypeDropdown select';

/** Editors whose Enter key we changed to a plain newline for prompts. */
const plainEnter = new WeakSet<object>();

interface AIMeta {
  type?: 'prompt';
  skipped?: boolean;
  pinned?: boolean;
}

interface ToolCallInfo {
  name: string;
  arguments: Record<string, unknown>;
  result: string;
}

/** What the server tells the browser about the saved model settings. */
interface ConfigInfo {
  provider: string;
  base_url: string;
  model: string;
  api_key_set: boolean;
  config_path: string;
}

function configUrl(leaf: 'config' | 'models'): string {
  return URLExt.join(
    ServerConnection.makeSettings().baseUrl,
    'trytosolveit',
    leaf
  );
}

async function readConfig(): Promise<ConfigInfo> {
  const response = await ServerConnection.makeRequest(
    configUrl('config'),
    {},
    ServerConnection.makeSettings()
  );
  if (!response.ok) {
    throw new Error(`could not read the TryToSolveIt settings (${response.status})`);
  }
  return (await response.json()) as ConfigInfo;
}

let modelListId = 0;

/**
 * The settings form: provider, endpoint, model and key, stored on the server
 * rather than in the notebook or the browser.
 */
class SettingsForm extends Widget {
  private readonly _provider = document.createElement('select');
  private readonly _baseUrl = document.createElement('input');
  private readonly _model = document.createElement('input');
  private readonly _key = document.createElement('input');
  private readonly _models = document.createElement('datalist');
  private readonly _note = document.createElement('div');

  constructor(info: ConfigInfo) {
    super();
    this.addClass('trytosolveit-form');

    const grid = document.createElement('div');
    grid.className = 'trytosolveit-form-grid';
    this.node.appendChild(grid);

    const add = (
      labelText: string,
      control: HTMLElement,
      hint?: string
    ): void => {
      const label = document.createElement('label');
      label.className = 'trytosolveit-form-label';
      label.textContent = labelText;
      grid.appendChild(label);

      const cell = document.createElement('div');
      cell.className = 'trytosolveit-form-control';
      cell.appendChild(control);
      if (hint) {
        const note = document.createElement('div');
        note.className = 'trytosolveit-form-hint';
        note.textContent = hint;
        cell.appendChild(note);
      }
      grid.appendChild(cell);
    };

    for (const [value, label] of [
      ['openai', 'OpenAI-compatible'],
      ['anthropic', 'Anthropic']
    ] as const) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      this._provider.appendChild(option);
    }
    this._provider.value = info.provider === 'anthropic' ? 'anthropic' : 'openai';

    this._baseUrl.type = 'url';
    this._baseUrl.value =
      info.provider === 'anthropic' ? '' : info.base_url;
    this._baseUrl.placeholder = 'https://api.openai.com/v1';
    this._baseUrl.spellcheck = false;

    this._model.type = 'text';
    this._model.value = info.model;
    this._model.placeholder = 'model name';
    this._model.spellcheck = false;

    this._models.id = `trytosolveit-models-${++modelListId}`;
    this._model.setAttribute('list', this._models.id);

    const modelRow = document.createElement('div');
    modelRow.className = 'trytosolveit-form-row';
    modelRow.appendChild(this._model);
    modelRow.appendChild(this._models);
    const load = document.createElement('button');
    load.type = 'button';
    load.className = 'jp-mod-styled';
    load.textContent = 'Load list';
    load.title = 'Ask the provider which models this key can use';
    load.addEventListener('click', () => {
      void this._loadModels(load);
    });
    modelRow.appendChild(load);

    this._key.type = 'password';
    this._key.autocomplete = 'off';
    this._key.spellcheck = false;
    this._key.value = '';
    this._key.placeholder = info.api_key_set
      ? '••••••••  saved — leave blank to keep it'
      : 'paste your API key';

    add(
      'Provider',
      this._provider,
      'Use Anthropic for a Claude key, OpenAI-compatible for everything else.'
    );
    add('Base URL', this._baseUrl, 'The provider API root, ending at /v1.');
    add('Model', modelRow, 'Name the model this key may call.');
    add(
      'API key',
      this._key,
      'Stored on this Jupyter server, never in the notebook or in git.'
    );

    this._note.className = 'trytosolveit-form-note';
    this.node.appendChild(this._note);
    this._say(`Saved in ${info.config_path} (mode 600).`);

    this._provider.addEventListener('change', () => this._syncProvider());
    this._syncProvider();
  }

  value(): Record<string, string> {
    const values: Record<string, string> = {
      provider: this._provider.value,
      model: this._model.value.trim()
    };
    const baseUrl = this._baseUrl.value.trim();
    if (baseUrl) {
      values.base_url = baseUrl;
    }
    const key = this._key.value.trim();
    if (key) {
      values.api_key = key;
    }
    return values;
  }

  private _syncProvider(): void {
    const anthropic = this._provider.value === 'anthropic';
    this._baseUrl.disabled = anthropic;
    if (anthropic) {
      this._baseUrl.placeholder = 'https://api.anthropic.com (fixed)';
    } else if (!this._baseUrl.value) {
      this._baseUrl.placeholder = 'https://api.openai.com/v1';
    }
  }

  private _say(text: string, error = false): void {
    this._note.textContent = text;
    this._note.classList.toggle('jp-mod-error', error);
  }

  private async _loadModels(button: HTMLButtonElement): Promise<void> {
    button.disabled = true;
    this._say('Loading models…');
    try {
      const response = await ServerConnection.makeRequest(
        configUrl('models'),
        { method: 'POST', body: JSON.stringify(this.value()) },
        ServerConnection.makeSettings()
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || response.statusText);
      }
      const names: string[] = Array.isArray(data.models) ? data.models : [];
      this._models.innerHTML = '';
      names.forEach(name => {
        const option = document.createElement('option');
        option.value = name;
        this._models.appendChild(option);
      });
      this._say(
        names.length
          ? `${names.length} models found — start typing in Model.`
          : 'The provider listed no models for this key.'
      );
    } catch (error) {
      this._say(
        error instanceof Error ? error.message : String(error),
        true
      );
    } finally {
      button.disabled = false;
    }
  }
}

let settingsInFlight: Promise<boolean> | null = null;

/** Open the form; resolves true when the settings were saved. */
async function openSettings(): Promise<boolean> {
  if (settingsInFlight) {
    return settingsInFlight;
  }
  settingsInFlight = (async () => {
    const form = new SettingsForm(await readConfig());
    const dialog = new Dialog({
      title: 'TryToSolveIt settings',
      body: form,
      buttons: [Dialog.cancelButton(), Dialog.okButton({ label: 'Save' })]
    });
    const result = await dialog.launch();
    if (!result.button.accept) {
      return false;
    }
    const response = await ServerConnection.makeRequest(
      configUrl('config'),
      { method: 'POST', body: JSON.stringify(form.value()) },
      ServerConnection.makeSettings()
    );
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.message || response.statusText);
    }
    return true;
  })();
  try {
    return await settingsInFlight;
  } finally {
    settingsInFlight = null;
  }
}

/** Ask for settings, and report a save failure instead of swallowing it. */
async function promptForSettings(): Promise<boolean> {
  try {
    return await openSettings();
  } catch (error) {
    void showErrorMessage(
      'TryToSolveIt',
      error instanceof Error ? error.message : String(error)
    );
    return false;
  }
}

/** One in-flight request per cell, so a re-run cancels the previous answer. */
const running = new Map<string, AbortController>();

/** Prompts run one at a time; code cells queue with the kernel independently. */
let aiTail: Promise<void> = Promise.resolve();

/** Prompt cells not finished yet, including ones waiting for their turn. */
let promptRuns = 0;

/**
 * The answer is written by the server, so the kernel itself is idle. Mark it
 * busy for the duration anyway, so the notebook shows one running execution
 * and its Interrupt action has something to stop. A tool call really does use
 * the kernel, so its idle message is followed by busy again.
 */
function markKernelBusy(kernel: any): () => void {
  if (!kernel) {
    return () => undefined;
  }
  const busy = () => {
    if (!kernel.isDisposed) {
      kernel._updateStatus?.('busy');
    }
  };
  const reassert = (_sender: unknown, status: string) => {
    if (status === 'idle') {
      busy();
    }
  };
  busy();
  kernel.statusChanged.connect(reassert);
  return () => {
    kernel.statusChanged.disconnect(reassert);
    if (!kernel.isDisposed) {
      kernel._updateStatus?.('idle');
    }
  };
}

function meta(cell: Cell): AIMeta {
  const value = cell.model.sharedModel.getMetadata('ai');
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as AIMeta)
    : {};
}

function setMeta(cell: Cell, value: AIMeta): void {
  cell.model.sharedModel.setMetadata('ai', value as never);
}

function updateMeta(cell: Cell, patch: AIMeta): void {
  setMeta(cell, { ...meta(cell), ...patch });
}

/** Show markdown in the cell's output area, like a code cell's result. */
function setOutput(
  cell: Cell,
  markdown: string,
  model?: string,
  tools?: ToolCallInfo[]
): void {
  const code = cell.model as ICodeCellModel;
  const ai = {
    ...(model ? { model } : {}),
    ...(tools?.length ? { tools } : {})
  };
  code.sharedModel.setOutputs([
    {
      output_type: 'display_data',
      data: { 'text/markdown': markdown, 'text/plain': markdown },
      metadata: Object.keys(ai).length ? ({ ai } as never) : {}
    }
  ]);
}

/** Cells as the server needs them: text outputs only, no images. */
function contextCells(cells: any[]): any[] {
  return cells.map(cell => ({
    ...cell,
    outputs: (cell.outputs ?? []).map((out: any) => {
      if (out.output_type === 'stream' || out.output_type === 'error') {
        return out;
      }
      const data = out.data ?? {};
      const text: Record<string, unknown> = {};
      for (const mime of ['text/plain', 'text/markdown']) {
        if (data[mime] !== undefined) {
          text[mime] = data[mime];
        }
      }
      return { output_type: out.output_type, data: text };
    })
  }));
}

type TraceEntry =
  | { kind: 'thinking'; text: string }
  | {
      kind: 'tool';
      id?: string;
      name: string;
      arguments: Record<string, unknown>;
      result?: string;
    };

const TRACE_SUMMARY = '<summary>Thinking and tool calls</summary>';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** A single collapsible block for thinking and tool calls, in order. */
function renderTrace(
  entries: readonly TraceEntry[],
  streaming: boolean,
  open: ReadonlySet<number>
): string {
  const blocks: string[] = [];
  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index];
    const openAttr = open.has(index) ? ' open' : '';
    if (entry.kind === 'thinking') {
      const thought = entry.text.trim();
      if (!thought) {
        continue;
      }
      // A blockquote indents the thought, so it reads differently from the
      // answer and stays distinct inside the nested details block.
      const quoted = thought
        .split('\n')
        .map(line => (line.trim() ? `> ${line}` : '>'))
        .join('\n');
      blocks.push(
        `<details class="trytosolveit-trace-${index}"${openAttr}>\n` +
          '<summary>Thinking</summary>\n\n' +
          `${quoted}\n\n</details>`
      );
      continue;
    }
    let args = '';
    try {
      args = JSON.stringify(entry.arguments ?? {}, null, 2);
    } catch {
      args = String(entry.arguments);
    }
    const result = entry.result === undefined
      ? '_Running…_'
      : `<pre><code>${escapeHtml(entry.result ?? '')}</code></pre>`;
    blocks.push(
      `<details class="trytosolveit-trace-${index}"${openAttr}>\n` +
        `<summary>Tool call: <code>${escapeHtml(entry.name)}</code></summary>\n\n` +
        `**Arguments**\n\n<pre><code>${escapeHtml(args)}</code></pre>\n\n` +
        `**Result**\n\n${result}\n\n</details>`
    );
  }
  if (!blocks.length) {
    return '';
  }
  return (
    `<details${streaming ? ' open' : ''}>\n` +
    `${TRACE_SUMMARY}\n\n${blocks.join('\n\n')}\n\n</details>`
  );
}

/** Remove our trace block, leaving the answer markdown. */
function withoutTrace(markdown: string): string {
  const trimmed = markdown.replace(/^\s+/, '');
  if (!trimmed.startsWith('<details')) {
    return markdown;
  }
  const summaryAt = trimmed.indexOf(TRACE_SUMMARY);
  if (summaryAt < 0 || summaryAt > 120) {
    return markdown;
  }
  const tag = /<\/?details\b[^>]*>/gi;
  let depth = 0;
  let match: RegExpExecArray | null;
  while ((match = tag.exec(trimmed)) !== null) {
    depth += match[0].startsWith('</') ? -1 : 1;
    if (depth === 0) {
      return trimmed.slice(tag.lastIndex).replace(/^\s+/, '');
    }
  }
  return markdown;
}

async function runPrompt(
  panel: NotebookPanel,
  cell: Cell,
  retry = true
): Promise<void> {
  const model = panel.context.model;
  if (!model) {
    return;
  }
  if (cell.model.sharedModel.getSource().trim() === '') {
    return;
  }
  const cellId = cell.model.id;
  // A prompt that runs shows its output, even if the cell was collapsed before.
  (cell as unknown as { outputHidden: boolean }).outputHidden = false;
  running.get(cellId)?.abort();
  const controller = new AbortController();
  running.set(cellId, controller);

  // Join the queue behind any prompt already running, then take the slot.
  const queued = promptRuns > 0;
  promptRuns += 1;
  const previous = aiTail;
  let release: () => void = () => undefined;
  aiTail = new Promise<void>(resolve => {
    release = resolve;
  });

  const code = cell.model as ICodeCellModel;
  if (queued) {
    cell.node.classList.add(QUEUED_CLASS);
    try {
      setOutput(cell, '_Queued…_');
    } catch {
      // The cell was deleted before its turn.
    }
  }
  const kernel = panel.sessionContext.session?.kernel as any;
  let restoreInterrupt: (() => void) | null = null;
  let interrupted = false;
  let stopBusy: () => void = () => undefined;
  let text = '';
  let status = 'Thinking…';
  let modelName = '';
  let tools: ToolCallInfo[] = [];
  let trace: TraceEntry[] = [];
  let streaming = true;
  const openTrace = new Set<number>();

  // Repainting replaces the rendered output, so remember which nested trace
  // blocks the user opened and keep them open across streaming repaints.
  const traceIndex = (node: EventTarget | null): number | null => {
    const className = (node as HTMLElement | null)?.className;
    if (typeof className !== 'string') {
      return null;
    }
    const match = /(?:^|\s)trytosolveit-trace-(\d+)(?:\s|$)/.exec(className);
    return match ? Number(match[1]) : null;
  };
  const onTraceToggle = (event: Event): void => {
    const target = event.target as HTMLElement | null;
    const index = traceIndex(target);
    if (index === null) {
      return;
    }
    if ((target as HTMLDetailsElement).open) {
      openTrace.add(index);
    } else {
      openTrace.delete(index);
    }
  };
  const onTraceClick = (event: MouseEvent): void => {
    const target = event.target as Element | null;
    const details = target?.closest?.('summary')?.parentElement;
    if (!details || details.tagName !== 'DETAILS') {
      return;
    }
    const index = traceIndex(details);
    if (index === null) {
      return;
    }
    // The click's default action toggles the element right after this handler.
    if ((details as HTMLDetailsElement).open) {
      openTrace.delete(index);
    } else {
      openTrace.add(index);
    }
  };
  cell.node.addEventListener('toggle', onTraceToggle, true);
  cell.node.addEventListener('click', onTraceClick, true);

  const answer = (): string => {
    const traceBlock = renderTrace(trace, streaming, openTrace);
    const parts = [traceBlock, text].filter(Boolean);
    return parts.join('\n\n');
  };

  try {
    await previous;
    if (controller.signal.aborted) {
      return;
    }

    cell.node.classList.remove(QUEUED_CLASS);
    code.executionState = 'running';
    cell.node.classList.add(BUSY_CLASS);
    stopBusy = markKernelBusy(kernel);
    if (kernel?.interrupt) {
      // Interrupting the kernel cancels the answer, not just the kernel.
      const original = kernel.interrupt;
      kernel.interrupt = () => {
        interrupted = true;
        controller.abort();
        return original.call(kernel);
      };
      restoreInterrupt = () => {
        kernel.interrupt = original;
      };
    }

    const notebook = model.toJSON() as { cells: any[] };
    let painted = 0;

    const paint = (force = false): void => {
      const now = Date.now();
      if (!force && now - painted < 80) {
        return;
      }
      painted = now;
      try {
        setOutput(cell, answer() || `_${status}_`, modelName || undefined, tools);
      } catch {
        // The cell was deleted while the answer was arriving.
      }
    };
    paint(true);

    const settings = ServerConnection.makeSettings();
    const url = URLExt.join(settings.baseUrl, 'trytosolveit', 'prompt');
    const response = await ServerConnection.makeRequest(
      url,
      {
        method: 'POST',
        body: JSON.stringify({
          path: panel.context.path,
          cell_id: cellId,
          // Send the notebook as it is on screen; no save, so no save conflict.
          cells: contextCells(notebook.cells)
        }),
        signal: controller.signal
      },
      settings
    );
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      if (data.reason === 'no_api_key' && retry) {
        // Offer the form right where the user hit the wall, then try again.
        running.delete(cellId);
        setOutput(cell, '_No API key yet — opening AI settings…_');
        if (await promptForSettings()) {
          return runPrompt(panel, cell, false);
        }
        setOutput(
          cell,
          '**AI error:** no API key yet. Add one with the AI settings ' +
            'button on the notebook toolbar.'
        );
        return;
      }
      throw new Error(data.message || data.error || response.statusText);
    }
    if (!response.body) {
      throw new Error('the server did not stream a response');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
        const line = buffer.slice(0, end).trim();
        buffer = buffer.slice(end + 1);
        if (!line) {
          continue;
        }
        const event = JSON.parse(line);
        if (event.type === 'text') {
          text += event.text;
          status = '';
        } else if (event.type === 'thinking') {
          const piece = typeof event.text === 'string' ? event.text : '';
          if (piece) {
            const last = trace[trace.length - 1];
            if (last?.kind === 'thinking') {
              last.text += piece;
            } else {
              trace.push({ kind: 'thinking', text: piece });
            }
          }
          status = '';
        } else if (event.type === 'tool') {
          trace.push({
            kind: 'tool',
            id: typeof event.id === 'string' ? event.id : undefined,
            name: String(event.name ?? ''),
            arguments:
              event.arguments && typeof event.arguments === 'object'
                ? (event.arguments as Record<string, unknown>)
                : {}
          });
          status = `Running \`${event.name}\`…`;
        } else if (event.type === 'tool_result') {
          for (let i = trace.length - 1; i >= 0; i--) {
            const entry = trace[i];
            if (entry.kind !== 'tool') {
              continue;
            }
            if (event.id && entry.id !== event.id) {
              continue;
            }
            if (entry.result === undefined) {
              entry.result = String(event.result ?? '');
              break;
            }
          }
        } else if (event.type === 'done') {
          modelName = event.model || '';
          tools = event.tools ?? [];
          // Fill in any call details the result events did not carry.
          let index = 0;
          for (const entry of trace) {
            if (entry.kind !== 'tool') {
              continue;
            }
            const info = tools[index++];
            if (!info) {
              continue;
            }
            if (entry.result === undefined) {
              entry.result = info.result;
            }
            if (!entry.name) {
              entry.name = info.name;
            }
            if (!Object.keys(entry.arguments).length) {
              entry.arguments = info.arguments ?? {};
            }
          }
        } else if (event.type === 'error') {
          throw new Error(event.message);
        }
        paint();
      }
    }
    streaming = false;
    paint(true);
  } catch (error) {
    streaming = false;
    if (controller.signal.aborted) {
      if (interrupted) {
        try {
          const partial = answer();
          setOutput(
            cell,
            partial ? `${partial}\n\n*Interrupted.*` : '*Interrupted.*'
          );
        } catch {
          // The cell was deleted while the answer was arriving.
        }
      }
      return;
    }
    const message = error instanceof Error ? error.message : String(error);
    try {
      setOutput(cell, `**AI error:** ${message}`);
    } catch {
      // The cell was deleted while the answer was arriving.
    }
  } finally {
    cell.node.removeEventListener('toggle', onTraceToggle, true);
    cell.node.removeEventListener('click', onTraceClick, true);
    restoreInterrupt?.();
    stopBusy();
    cell.node.classList.remove(BUSY_CLASS);
    code.executionState = 'idle';
    if (running.get(cellId) === controller) {
      running.delete(cellId);
      cell.node.classList.remove(QUEUED_CLASS);
    }
    promptRuns -= 1;
    release();
  }
}

/** Markdown from the cell's output (the model's answer). */
function outputMarkdown(cell: Cell): string {
  const code = cell.model as ICodeCellModel;
  return code.sharedModel
    .getOutputs()
    .filter(
      out =>
        out.output_type === 'display_data' || out.output_type === 'execute_result'
    )
    .map(out => {
      const data = (out.data ?? {}) as Record<string, unknown>;
      const value = data['text/markdown'];
      const markdown =
        typeof value === 'string'
          ? value
          : Array.isArray(value)
            ? value.join('')
            : '';
      return withoutTrace(markdown);
    })
    .join('\n');
}

/** Python fenced code blocks in a markdown string, in order. */
function codeBlocks(markdown: string): string[] {
  const blocks: string[] = [];
  const fence = /```([^\n]*)\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = fence.exec(markdown)) !== null) {
    const language = match[1].trim().split(/\s+/)[0].toLowerCase();
    if (!/^(py|python|ipython)(\d+(\.\d+)?)?$/.test(language)) {
      continue;
    }
    const code = match[2].replace(/\s+$/, '');
    if (code.trim()) {
      blocks.push(code);
    }
  }
  return blocks;
}

function findPanel(
  app: JupyterFrontEnd,
  model: INotebookModel
): NotebookPanel | null {
  for (const widget of app.shell.widgets('main')) {
    if (widget instanceof NotebookPanel && widget.content.model === model) {
      return widget;
    }
  }
  return null;
}

function selectedCells(notebook: Notebook): Cell[] {
  return notebook.selectedCells.length
    ? notebook.selectedCells
    : notebook.activeCell
      ? [notebook.activeCell]
      : [];
}

function hasPrompt(cells: readonly Cell[]): boolean {
  return cells.some(isPrompt);
}

/** A prompt cell with text: an empty prompt is never sent to the model. */
function isPrompt(cell: Cell): boolean {
  return (
    meta(cell).type === 'prompt' &&
    cell.model.sharedModel.getSource().trim() !== ''
  );
}

/** Every cell is a prompt with no text, so there is nothing to run. */
function blankPrompts(cells: readonly Cell[]): boolean {
  return (
    cells.length > 0 &&
    cells.every(cell => meta(cell).type === 'prompt' && !isPrompt(cell))
  );
}

type RunFunction = (notebook: Notebook, ...rest: any[]) => Promise<boolean>;

/** Run cells in order: prompts ask the model, everything else runs normally. */
async function runWithAI(
  app: JupyterFrontEnd,
  notebook: Notebook,
  cells: readonly Cell[],
  rest: any[],
  runCells: RunFunction
): Promise<boolean> {
  const panel = notebook.model ? findPanel(app, notebook.model) : null;
  for (const cell of cells) {
    if (isPrompt(cell)) {
      if (panel) {
        await runPrompt(panel, cell);
      }
    } else if (meta(cell).type === 'prompt') {
      // An empty prompt has nothing to ask and nothing to execute.
      continue;
    } else {
      // A code cell queues with the kernel right away, even while an answer
      // is streaming in another cell.
      if (!(await runCells(notebook, [cell], ...rest))) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Wrap a NotebookActions run function: when a prompt is involved, ask the
 * model and write the answer as that cell's output instead of sending the
 * prose to the kernel. Everything else keeps the normal behavior.
 */
function withPrompt(
  app: JupyterFrontEnd,
  original: RunFunction,
  runCells: RunFunction,
  after: (notebook: Notebook, start: number) => void,
  all?: (notebook: Notebook) => readonly Cell[],
  skipPrompts = false
): RunFunction {
  return async (notebook, ...rest) => {
    const cells = all ? all(notebook) : selectedCells(notebook);
    if (skipPrompts) {
      // Bulk runs leave prompt cells alone: no request, no kernel execution.
      const runnable = cells.filter(cell => meta(cell).type !== 'prompt');
      const start = notebook.activeCellIndex;
      const done = runnable.length
        ? runCells(notebook, runnable, ...rest)
        : Promise.resolve(true);
      after(notebook, start);
      return done;
    }
    if (!hasPrompt(cells)) {
      // Only empty prompts selected: nothing to run, but still advance.
      if (blankPrompts(cells)) {
        after(notebook, notebook.activeCellIndex);
        return true;
      }
      return original(notebook, ...rest);
    }
    const start = notebook.activeCellIndex;
    const done = runWithAI(app, notebook, cells, rest, runCells);
    // Advance right away, like a normal run: the answer can stream into its
    // cell while the next prompt is typed in the cell below.
    after(notebook, start);
    return done;
  };
}

const plugin: JupyterFrontEndPlugin<void> = {
  id: 'trytosolveit:plugin',
  autoStart: true,
  requires: [INotebookTracker],
  optional: [ICommandPalette],
  activate: (
    app: JupyterFrontEnd,
    tracker: INotebookTracker,
    palette: ICommandPalette | null
  ) => {
    const { commands } = app;
    const notebook = () => tracker.currentWidget?.content;

    // NotebookActions is the single point every run path goes through
    // (Shift+Enter, toolbar, Run menu, run all). Wrap the entry points.
    const actions = NotebookActions as unknown as Record<string, RunFunction>;
    const runCells = actions.runCells;
    const original = {
      run: actions.run,
      runAndAdvance: actions.runAndAdvance,
      runAndInsert: actions.runAndInsert,
      runAll: actions.runAll,
      runAllAbove: actions.runAllAbove,
      runAllBelow: actions.runAllBelow
    };

    actions.run = withPrompt(app, original.run, runCells, () => undefined);

    actions.runAndAdvance = withPrompt(app, original.runAndAdvance, runCells, (nb, start) => {
      // Shift+Enter on a prompt moves to the cell below. If there is no cell
      // below, leave a blank code cell there in edit mode.
      const index =
        start >= 0 ? Math.min(start, nb.widgets.length - 1) : nb.activeCellIndex;
      if (!nb.widgets[index + 1]) {
        nb.model?.sharedModel.insertCell(index + 1, {
          cell_type: 'code',
          metadata: { trusted: true }
        });
      }
      nb.activeCellIndex = index + 1;
      nb.mode = 'edit';
    });

    actions.runAndInsert = withPrompt(app, original.runAndInsert, runCells, nb => {
      NotebookActions.insertBelow(nb);
      nb.mode = 'edit';
    });

    actions.runAll = withPrompt(
      app,
      original.runAll,
      runCells,
      nb => {
        nb.activeCellIndex = nb.widgets.length;
        nb.deselectAll();
      },
      nb => nb.widgets,
      true
    );

    actions.runAllAbove = withPrompt(
      app,
      original.runAllAbove,
      runCells,
      nb => nb.deselectAll(),
      nb => nb.widgets.slice(0, nb.activeCellIndex),
      true
    );

    actions.runAllBelow = withPrompt(
      app,
      original.runAllBelow,
      runCells,
      nb => {
        nb.activeCellIndex = nb.widgets.length;
        nb.deselectAll();
      },
      nb => nb.widgets.slice(nb.activeCellIndex),
      true
    );

    // Restart & Run All calls runCells directly (not runAll).
    actions.runCells = async (nb, cells: readonly Cell[], ...rest) => {
      const runnable = cells.filter(cell => meta(cell).type !== 'prompt');
      if (!runnable.length) {
        return true;
      }
      return runCells(nb, runnable, ...rest);
    };

    commands.addCommand('trytosolveit:insert-prompt', {
      label: 'Insert AI prompt cell',
      isEnabled: () => tracker.activeCell != null,
      execute: () => {
        const nb = notebook();
        if (!nb) {
          return;
        }
        const active = nb.activeCell;
        // An empty code cell, such as the one Shift+Enter left below a prompt,
        // becomes the prompt instead of leaving a gap.
        const reuse =
          active?.model.type === 'code' &&
          meta(active).type !== 'prompt' &&
          active.model.sharedModel.getSource().trim() === '';
        if (!reuse) {
          NotebookActions.insertBelow(nb);
        }
        const cell = nb.activeCell;
        if (cell) {
          setMeta(cell, { ...meta(cell), type: 'prompt' });
          nb.mode = 'edit';
        }
      }
    });

    commands.addCommand('trytosolveit:toggle-prompt', {
      label: 'Mark as AI prompt',
      isEnabled: () => tracker.activeCell != null,
      execute: () => {
        const nb = notebook();
        const cell = tracker.activeCell;
        if (!nb || !cell) {
          return;
        }
        const value = meta(cell);
        if (value.type === 'prompt') {
          delete value.type;
          setMeta(cell, value);
          return;
        }
        // A prompt needs an output, so any other type becomes a code cell.
        if (cell.model.type !== 'code') {
          NotebookActions.changeCellType(nb, 'code');
        }
        const target = nb.activeCell;
        if (target) {
          setMeta(target, { ...meta(target), type: 'prompt' });
        }
      }
    });

    commands.addCommand('trytosolveit:toggle-skip', {
      label: 'Hide cell from AI context',
      isEnabled: () => tracker.activeCell != null,
      execute: () => {
        const cell = tracker.activeCell;
        if (cell) {
          updateMeta(cell, { skipped: !meta(cell).skipped });
        }
      }
    });

    commands.addCommand('trytosolveit:toggle-pin', {
      label: 'Pin cell in AI context',
      isEnabled: () => tracker.activeCell != null,
      execute: () => {
        const cell = tracker.activeCell;
        if (cell) {
          updateMeta(cell, { pinned: !meta(cell).pinned });
        }
      }
    });

    commands.addCommand('trytosolveit:extract-code', {
      label: 'Extract code blocks as cells',
      isEnabled: () => {
        const cell = tracker.activeCell;
        return (
          !!cell &&
          meta(cell).type === 'prompt' &&
          codeBlocks(outputMarkdown(cell)).length > 0
        );
      },
      execute: () => {
        const nb = notebook();
        const cell = tracker.activeCell;
        const model = nb?.model;
        if (!nb || !cell || !model) {
          return;
        }
        const blocks = codeBlocks(outputMarkdown(cell));
        const start = nb.activeCellIndex;
        blocks.forEach((code, offset) => {
          model.sharedModel.insertCell(start + 1 + offset, {
            cell_type: 'code',
            source: code,
            metadata: { trusted: true }
          });
        });
        if (blocks.length) {
          nb.activeCellIndex = start + 1;
          nb.mode = 'command';
        }
      }
    });

    commands.addCommand('trytosolveit:settings', {
      label: 'Set up model and API key…',
      caption: 'Choose the model and store the key on this server',
      execute: () => {
        void promptForSettings();
      }
    });

    const menuCommands = [
      'trytosolveit:insert-prompt',
      'trytosolveit:toggle-prompt',
      'trytosolveit:toggle-skip',
      'trytosolveit:toggle-pin',
      'trytosolveit:extract-code',
      'trytosolveit:settings'
    ];

    for (const command of menuCommands) {
      app.contextMenu.addItem({ command, selector: '.jp-Notebook .jp-Cell', rank: 10 });
      palette?.addItem({ command, category: 'TryToSolveIt' });
    }

    // P marks a cell as a prompt, the way M marks it as markdown.
    commands.addKeyBinding({
      command: 'trytosolveit:toggle-prompt',
      keys: ['P'],
      selector: '.jp-Notebook.jp-mod-commandMode'
    });

    // Shift+P creates a prompt cell below, or turns an empty code cell there
    // into one.
    commands.addKeyBinding({
      command: 'trytosolveit:insert-prompt',
      keys: ['Shift P'],
      selector: '.jp-Notebook.jp-mod-commandMode'
    });

    // W turns the answer's fenced code into real cells below the prompt.
    commands.addKeyBinding({
      command: 'trytosolveit:extract-code',
      keys: ['W'],
      selector: '.jp-Notebook.jp-mod-commandMode'
    });

    // Keep the visual "AI" marker in sync with the cell metadata.
    const watched = new WeakSet<object>();

    const decorate = (panel: NotebookPanel): void => {
      const nb = panel.content;
      if (!panel.toolbar.node.dataset.aiSettings) {
        panel.toolbar.node.dataset.aiSettings = 'true';
        panel.toolbar.addItem(
          'trytosolveit-settings',
          new ToolbarButton({
            icon: settingsIcon,
            tooltip: 'TryToSolveIt: model and API key',
            onClick: () => {
              void commands.execute('trytosolveit:settings');
            }
          })
        );
      }

      /** The cell type menu, with a Prompt option appended once. */
      const cellType = (): HTMLSelectElement | null => {
        const node = panel.toolbar.node.querySelector<HTMLSelectElement>(
          CELL_TYPE_SELECT
        );
        if (
          node &&
          !Array.from(node.options).some(o => o.value === 'prompt')
        ) {
          const option = document.createElement('option');
          option.value = 'prompt';
          option.textContent = 'Prompt';
          node.appendChild(option);
        }
        return node;
      };

      /** Show Prompt when every selected cell is a prompt. */
      const syncCellType = () => {
        if (panel.isDisposed) {
          return;
        }
        const node = cellType();
        if (!node) {
          return;
        }
        const cells = nb.widgets.filter(cell => nb.isSelectedOrActive(cell));
        if (cells.length && cells.every(cell => meta(cell).type === 'prompt')) {
          node.value = 'prompt';
          node.dataset.aiPrompt = 'true';
        } else if (node.dataset.aiPrompt) {
          delete node.dataset.aiPrompt;
          const types = new Set(cells.map(cell => cell.model.type));
          node.value = types.size === 1 ? Array.from(types)[0] : '-';
        }
      };

      // React renders the menu again after a selection change, so set the
      // value once its render has landed too.
      const syncCellTypeSoon = () => {
        syncCellType();
        requestAnimationFrame(syncCellType);
        window.setTimeout(syncCellType, 50);
      };

      if (!panel.toolbar.node.dataset.aiCellType) {
        panel.toolbar.node.dataset.aiCellType = 'true';
        nb.activeCellChanged.connect(syncCellTypeSoon);
        nb.selectionChanged.connect(syncCellTypeSoon);
        panel.toolbar.node.addEventListener(
          'change',
          event => {
            const node = event.target as HTMLSelectElement;
            if (!node.closest('.jp-Notebook-toolbarCellTypeDropdown')) {
              return;
            }
            const value = node.value;
            const targets = nb.widgets.filter(cell =>
              nb.isSelectedOrActive(cell)
            );
            if (value === 'prompt') {
              // React would insert a cell with an unknown type, so keep the
              // event from reaching it and mark the cells ourselves.
              event.stopPropagation();
              event.preventDefault();
              if (targets.some(cell => cell.model.type !== 'code')) {
                NotebookActions.changeCellType(nb, 'code');
              }
              const ids = new Set(targets.map(cell => cell.model.id));
              nb.widgets.forEach(cell => {
                if (ids.has(cell.model.id)) {
                  updateMeta(cell, { type: 'prompt' });
                }
              });
              nb.activate();
              syncCellTypeSoon();
            } else if (value !== '-') {
              // Picking an explicit type means the cell is no longer a prompt.
              targets.forEach(cell => {
                if (meta(cell).type === 'prompt') {
                  const next = meta(cell);
                  delete next.type;
                  setMeta(cell, next);
                }
              });
            }
          },
          true
        );
      }

      const update = () => {
        nb.widgets.forEach(cell => {
          // A prompt is a code cell: changing the type drops the mark.
          if (cell.model.type !== 'code' && meta(cell).type === 'prompt') {
            const value = meta(cell);
            delete value.type;
            setMeta(cell, value);
          }
          const prompt = meta(cell).type === 'prompt';
          // Prompt text is prose: Enter inserts a plain newline, so Python
          // indentation never pushes the next line in.
          if (cell.model.type === 'code' && cell.editor && prompt) {
            const editor = cell.editor.model;
            if (!plainEnter.has(editor)) {
              plainEnter.add(editor);
              const input = cell.editor;
              input.host.addEventListener(
                'keydown',
                (event: KeyboardEvent) => {
                  if (
                    meta(cell).type !== 'prompt' ||
                    event.key !== 'Enter' ||
                    event.shiftKey ||
                    event.ctrlKey ||
                    event.altKey ||
                    event.metaKey ||
                    event.isComposing
                  ) {
                    return;
                  }
                  // Prose newlines never indent, even between brackets the
                  // editor closed for us.
                  event.preventDefault();
                  event.stopPropagation();
                  input.replaceSelection?.('\n');
                },
                true
              );
            }
          }
          cell.node.classList.toggle(PROMPT_CLASS, prompt);
          if (!watched.has(cell.model)) {
            watched.add(cell.model);
            cell.model.metadataChanged.connect(update);
          }
        });
        syncCellTypeSoon();
      };
      update();
      nb.model?.cells.changed.connect(update);
      nb.model?.metadataChanged.connect(update);
    };

    tracker.forEach(decorate);
    tracker.widgetAdded.connect((_, panel) => decorate(panel));
  }
};

export default plugin;
