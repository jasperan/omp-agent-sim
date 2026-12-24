// Follows Claude Code's own session logs (~/.claude/projects) and restates them
// as OMP records. Claude Code logs a request when the model makes it, not when
// it starts to run, so a start is only stated where the log proves one.
import { readFileSync } from 'node:fs';
import { basename, dirname, join, relative, sep } from 'node:path';
import { idFor, projectOf, readHead } from './watcher.mjs';

const tools = new Map([
  ['Bash', 'bash'],
  ['Read', 'read'],
  ['WebFetch', 'read'],
  ['Grep', 'grep'],
  ['Glob', 'glob'],
  ['LS', 'glob'],
  ['Edit', 'edit'],
  ['MultiEdit', 'edit'],
  ['NotebookEdit', 'edit'],
  ['Write', 'write'],
  ['Agent', 'task'],
  ['Task', 'task'],
  ['TaskOutput', 'wait'],
  ['TodoWrite', 'todo'],
  ['WebSearch', 'web_search'],
  ['AskUserQuestion', 'ask'],
  ['LSP', 'lsp'],
  ['SubagentHandback', 'yield'], // Gives a subagent's report to its caller.
]);
const agents = [
  ['reviewer', /review|critic|audit/],
  ['scout', /explor|search|research|scout|fetch/],
  ['coder', /executor|coder|engineer|develop|implement/],
];
const stops = new Map([
  ['end_turn', 'stop'],
  ['stop_sequence', 'stop'],
  ['refusal', 'stop'],
  ['max_tokens', 'length'],
]);
const list = (content) => (Array.isArray(content) ? content.filter((c) => c && typeof c === 'object') : []);
const blocks = (content) => (typeof content === 'string' ? [{ type: 'text', text: content }] : list(content));
const notice =
  /^\s*<task-notification>\s*<task-id>([^<]*)<\/task-id>\s*(?:<tool-use-id>([^<]*)<\/tool-use-id>\s*)?(?:<output-file>[^<]*<\/output-file>\s*)?<status>(\w+)<\/status>/;

// Only the arguments that decide what kind of work a call is.
function argumentsOf(name, input = {}) {
  if (name === 'Bash') return { command: input.command };
  if (name === 'WebFetch') return { path: input.url };
  if (name === 'Read' || name === 'Write') return { path: input.file_path };
  return name.startsWith('mcp__') ? input : {};
}
const changed = (path, op) => ({ path, op, diff: 'changed' });
// Restates what a tool reported about its own result.
function detailsOf(name, result, { content, is_error: isError }, input) {
  const report = result && typeof result === 'object' ? result : {};
  if (report.interrupted) return { status: 'cancelled' };
  if (name === 'Bash') {
    const text = typeof content === 'string' ? content : (list(content)[0]?.text ?? '');
    const exit = isError ? /^(?:<tool_use_error>)?Exit code (\d+)/.exec(text)?.[1] : 0;
    const details = exit === undefined ? {} : { exitCode: Number(exit) };
    if (report.gitOperation) details.gitOperation = report.gitOperation;
    const files = list(report.bashEditDiff?.files).filter(({ filePath }) => typeof filePath === 'string');
    if (files.length && !isError) {
      const fresh = ({ hunks }) => list(hunks).length > 0 && hunks.every((hunk) => hunk.oldStart === 0 && hunk.oldLines === 0);
      const perFileResults = files.map((file) => changed(file.filePath, fresh(file) ? 'create' : 'update'));
      details.changes = [{ mode: 'execute', exitCode: 0, inner: { perFileResults } }];
    }
    return details;
  }
  // Subagents' logs leave the report out. These tools fail unless the file was
  // written, so the request then says which one it was.
  const path = report.filePath ?? input?.path;
  if (name === 'Write') {
    const text = blocks(content)[0]?.text ?? '';
    const fresh = report.type === 'create' || text.startsWith('File created successfully');
    return { resolvedPath: path, op: fresh ? 'create' : 'update' };
  }
  if (tools.get(name) === 'edit') return typeof path === 'string' && !isError ? changed(path, 'update') : {};
  if (name === 'TodoWrite') return { plan: input?.todos };
  if (name === 'SubagentHandback') return report.success === true ? { status: 'success' } : {};
  if (report.status === 'completed' && report.totalDurationMs > 0)
    return { results: [{ durationMs: report.totalDurationMs }] };
  return {};
}
// Whether the shell hid a failure that Claude Code noticed or explained away.
const doubtful = (result) => !!(result?.hiddenRunFailure || result?.returnCodeInterpretation);

function translator({ cwd, agent, child }) {
  const calls = new Map(), // Requests without a result
    jobs = new Map(), // tool_use ID -> tool name, for work in the background
    tasks = new Map(); // task ID -> tool_use ID
  let begun = false,
    reply, // The message being logged, one row per block
    ended = true,
    spent;

  const message = (timestamp, value) => ({ type: 'message', timestamp, message: value });
  const custom = (timestamp, customType, data) => ({ type: 'custom', timestamp, customType, data });
  const assistant = (timestamp, stopReason, model) =>
    message(timestamp, { role: 'assistant', stopReason, model, content: stopReason === 'toolUse' ? [...calls.values()] : [] });

  function* answered(row, timestamp) {
    const { id, model, stop_reason: reason, content, usage } = row.message;
    if (row.isApiErrorMessage) {
      calls.clear();
      ended = true;
      return yield assistant(timestamp, 'error');
    }
    if (model === '<synthetic>') return;
    const first = id === undefined || id !== reply;
    if (first) {
      reply = id;
      calls.clear();
      ended = false;
      spent = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
    }
    let added = false;
    for (const block of list(content)) {
      if (block.type !== 'tool_use' || !block.id || typeof block.name !== 'string') continue;
      const { name, input } = block;
      calls.set(block.id, {
        type: 'toolCall',
        id: block.id,
        name: tools.get(name) ?? name,
        intent: typeof input?.description === 'string' ? input.description : undefined,
        input, // Only to be counted. Nothing else may use it.
        arguments: argumentsOf(name, input),
        // A subagent's log names the request that it answers.
        targets: tools.get(name) === 'task' ? [block.id] : name === 'TaskOutput' ? [String(input?.task_id)] : undefined,
        source: { name, todos: input?.todos, path: input?.file_path ?? input?.notebook_path },
      });
      added = true;
    }
    const stop = stops.get(reason);
    if (first || added || (stop && !ended)) {
      const settled = stop && !calls.size;
      ended = !!settled;
      yield assistant(timestamp, settled ? stop : 'toolUse', model);
    }
    for (const block of list(content))
      if (block.type === 'tool_use' && block.name === 'AskUserQuestion' && calls.has(block.id))
        yield custom(timestamp, 'tool_execution_start', { toolCallId: block.id, toolName: 'ask' });
    // Every row repeats the usage of the whole reply, as known by then.
    if (!usage) return;
    const now = {
      input: usage.input_tokens ?? 0,
      output: usage.output_tokens ?? 0,
      cacheRead: usage.cache_read_input_tokens ?? 0,
      cacheWrite: usage.cache_creation_input_tokens ?? 0,
    };
    const more = Object.fromEntries(Object.entries(now).map(([key, n]) => [key, Math.max(0, n - spent[key])]));
    if (!Object.values(more).some((n) => n > 0)) return;
    for (const key of Object.keys(now)) spent[key] = Math.max(spent[key], now[key]);
    yield { type: 'usage', timestamp, usage: more };
  }

  function* returned(block, result, timestamp) {
    const id = block.tool_use_id,
      call = calls.get(id);
    calls.delete(id);
    const name = call?.source.name ?? '',
      toolName = call?.name ?? 'tool';
    const task = result?.backgroundTaskId ?? (result?.status === 'async_launched' ? result.agentId : undefined);
    const value = { role: 'toolResult', toolCallId: id, toolName, content: blocks(block.content) };
    value.outputTokens = block.output_tokens ?? block.outputTokens ?? block.usage?.output_tokens;
    // Few tools log how long they took. The request alone doesn't tell when one began.
    value.elapsedMs = result?.durationMs ?? result?.totalDurationMs ?? (result?.durationSeconds >= 0 ? result.durationSeconds * 1000 : undefined);
    if (typeof task === 'string' && call) {
      jobs.set(id, toolName);
      tasks.set(task, id);
      yield custom(timestamp, 'tool_execution_start', {
        toolCallId: id,
        toolName,
        intent: call.intent,
        args: call.arguments,
      });
      const type = toolName === 'task' ? 'task' : 'bash';
      const details = { async: { state: 'running', type, jobIds: [task] } };
      return yield message(timestamp, { ...value, isError: false, details });
    }
    const isError = block.is_error === true;
    yield message(timestamp, {
      ...value,
      isError: isError || (doubtful(result) ? undefined : false),
      details: doubtful(result) ? {} : detailsOf(name, result, block, call?.source),
    });
  }

  function* notified(text, timestamp) {
    const [, task, use, status] = notice.exec(text) ?? [];
    const id = jobs.has(use) ? use : tasks.get(task);
    if (!jobs.has(id)) return;
    const state = { completed: 'completed', failed: 'failed', killed: 'cancelled', stopped: 'cancelled' }[status];
    if (!state) return;
    const toolName = jobs.get(id);
    jobs.delete(id);
    tasks.delete(task);
    const result = { content: blocks(text), isError: state === 'failed', details: { async: { state } } };
    yield custom(timestamp, 'job_result', { toolCallId: id, toolName, result });
  }

  function* translate(row) {
    if (!begun) {
      begun = true;
      yield { type: 'session', cwd };
      if (agent) yield { type: 'session_init', agent };
    }
    const { type, timestamp } = row ?? {};
    // Older versions also logged subagents in the main session's file.
    if (typeof timestamp !== 'string' || (!child && row.isSidechain)) return;
    if (type === 'assistant' && row.message) yield* answered(row, timestamp);
    else if (type === 'queue-operation' && row.operation === 'enqueue' && typeof row.content === 'string')
      yield* notified(row.content, timestamp);
    else if (type === 'system') {
      if (row.subtype === 'compact_boundary') yield { type: 'compaction', timestamp };
      // Some versions never say that a reply was the last one.
      else if (['turn_duration', 'stop_hook_summary'].includes(row.subtype) && !row.preventedContinuation && !ended && !calls.size) {
        ended = true;
        yield assistant(timestamp, 'stop');
      }
    } else if (type === 'user' && row.message && !row.isCompactSummary) {
      const { content } = row.message,
        results = list(content).filter((c) => c.type === 'tool_result');
      for (const block of results) yield* returned(block, row.toolUseResult, timestamp);
      if (results.length) return;
      const text = blocks(content).find((c) => typeof c.text === 'string')?.text ?? '';
      if (row.interruptedByCancel || text.startsWith('[Request interrupted by user')) {
        calls.clear();
        ended = true;
        return yield assistant(timestamp, 'aborted');
      }
      const told = row.origin?.kind === 'task-notification';
      if (told) yield* notified(text, timestamp);
      if (row.isMeta && !told) return;
      calls.clear();
      ended = false;
      yield message(timestamp, { role: 'user' });
    }
  }
  return (row) => [...translate(row)];
}

export function claudeLogs(root) {
  const parts = (file) => relative(root, file).split(sep);
  const isLead = (file) => parts(file).length === 2;
  // Its folder is named after the session that owns it, at whatever depth.
  const leadOf = (file) => join(root, ...parts(file).slice(0, 2)) + '.jsonl';
  return {
    runtime: 'claude',
    root,
    ignores: new Set(['tool-results', 'memory']),
    holds(file) {
      if (!file.endsWith('.jsonl')) return false;
      const path = parts(file);
      return path.length === 2 || (path[2] === 'subagents' && basename(file).startsWith('agent-'));
    },
    id: idFor,
    open(file) {
      let cwd;
      readHead(file, (row) => typeof row?.cwd === 'string' && (cwd = row.cwd));
      if (!cwd) return;
      const project = projectOf(cwd),
        who = { id: idFor(file), project, name: project, parent: null, runtime: 'claude' };
      if (isLead(file)) return { who, translator: () => translator({ cwd }) };
      const agentId = basename(file, '.jsonl').slice('agent-'.length);
      let meta;
      try {
        meta = JSON.parse(readFileSync(file.slice(0, -'.jsonl'.length) + '.meta.json', 'utf8'));
      } catch {
        /* Without it the agent has no type. */
      }
      const kind = typeof meta?.agentType === 'string' ? meta.agentType.split(':').at(-1).replace(/[^\w-]+/g, '-') : '';
      who.name = `${kind.slice(0, 40) || 'agent'}-${agentId.slice(-4)}`;
      who.parent = idFor(leadOf(file));
      who.aliases = [agentId, meta?.toolUseId].filter((name) => typeof name === 'string' && name);
      const agent = agents.find(([, pattern]) => pattern.test(kind.toLowerCase()))?.[0];
      return { who, translator: () => translator({ cwd, agent, child: true }) };
    },
    leads: (files) => files.filter(isLead),
    team: (lead, files) => files.filter((file) => !isLead(file) && leadOf(file) === lead),
  };
}
