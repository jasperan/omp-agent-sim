// Follows Codex's own session logs (~/.codex/sessions) and restates them as
// OMP records. Codex logs a request when the model makes it, not when it is
// allowed to run, so a start is only stated where the log proves one.
import { basename } from 'node:path';
import { idFor, projectOf, readHead } from './watcher.mjs';

const tools = new Map([
  ['exec_command', 'bash'],
  ['shell', 'bash'],
  ['shell_command', 'bash'],
  ['local_shell', 'bash'],
  ['exec', 'eval'],
  ['apply_patch', 'edit'],
  ['spawn_agent', 'task'],
  ['wait_agent', 'wait'],
  ['wait', 'wait'],
  ['sleep', 'wait'],
  ['update_plan', 'todo'],
  ['view_image', 'read'],
  ['request_user_input', 'ask'],
]);
const agents = [
  ['reviewer', /review|guardian|critic/],
  ['scout', /explor|research|scout/],
  ['coder', /worker|executor|coder|engineer/],
];
const keepSeen = 64;
const list = (value) => (Array.isArray(value) ? value.filter((v) => v && typeof v === 'object') : []);
const blocks = (output) =>
  typeof output === 'string'
    ? [{ type: 'text', text: output }]
    : list(output).filter(({ text }) => typeof text === 'string').map(({ text }) => ({ type: 'text', text }));
function parsed(text) {
  try {
    const value = JSON.parse(text);
    if (value && typeof value === 'object') return value;
  } catch {
    /* Not every tool answers in JSON. */
  }
}
// A shell is given its script as the last argument.
const commandOf = (command) =>
  Array.isArray(command) && /^-\w*c$/.test(command.at(-2)) ? command.at(-1) : typeof command === 'string' ? command : undefined;
// What Codex printed about a call, above that call's own output.
function headOf(content) {
  const text = content[0]?.text ?? '',
    end = /^Output:$/m.exec(text)?.index;
  return end === undefined ? '' : text.slice(0, end);
}
// How long a call took, as Codex printed it or recorded it.
function printedMs(head) {
  const seconds = /^Wall time:? (\d+(?:\.\d+)?) seconds$/m.exec(head)?.[1];
  return seconds === undefined ? undefined : Number(seconds) * 1000;
}
const lasted = (duration) =>
  Number.isFinite(duration?.secs) ? { elapsedMs: duration.secs * 1000 + (duration.nanos ?? 0) / 1e6 } : {};
const kinds = { add: 'create', delete: 'delete', update: 'update' };
const patched = (changes) => ({
  perFileResults: Object.entries(changes ?? {}).map(([path, change]) => ({
    path: change?.move_path ?? path,
    op: kinds[change?.type],
    diff: 'changed',
  })),
});

function translator({ cwd, agent, host }) {
  const calls = new Map(), // Requests without an output
    jobs = new Map(), // call ID -> tool name, for work in the background
    handles = new Map(), // Session or cell -> the call that started it
    reports = new Map(), // call ID -> what Codex recorded before the output
    seen = new Set(); // Work already told of, which Codex may record once more
  let begun = false,
    model,
    working = false;

  const message = (timestamp, value) => ({ type: 'message', timestamp, message: value });
  const custom = (timestamp, customType, data) => ({ type: 'custom', timestamp, customType, data });
  const start = (timestamp, toolCallId, toolName, args) =>
    custom(timestamp, 'tool_execution_start', { toolCallId, toolName, args });
  // An output can prove that a call was started, but not when.
  const started = (...call) => ({ ...start(...call), derived: true });

  function* asked({ name, namespace, call_id: id, arguments: text, input }, timestamp) {
    if (!id || typeof name !== 'string') return;
    const args = parsed(text) ?? {};
    const server = typeof namespace === 'string' && namespace.startsWith('mcp__') ? namespace.replace(/_*$/, '__') : '';
    const poll = name === 'write_stdin' && !args.chars;
    const command = commandOf(args.cmd ?? args.command);
    calls.set(id, {
      type: 'toolCall',
      id,
      name: server ? server + name : poll ? 'wait' : (tools.get(name) ?? name),
      arguments: server ? args : command === undefined ? {} : { command },
      input: text ?? input, // Only to be counted. Nothing else may use it.
      targets: name === 'wait_agent' ? [args.targets ?? args.ids ?? args.target ?? []].flat().map(String) : undefined,
      source: { name, plan: args.plan, handle: args.session_id ?? args.cell_id },
    });
    working = true;
    yield message(timestamp, { role: 'assistant', stopReason: 'toolUse', content: [...calls.values()] });
    if (name === 'request_user_input') yield start(timestamp, id, 'ask');
  }

  function* answered(payload, timestamp) {
    const { call_id: id, output } = payload;
    const call = calls.get(id);
    if (!call) return;
    calls.delete(id);
    tell(id);
    const { name, plan, handle } = call.source,
      content = blocks(output),
      head = headOf(content),
      known = reports.get(id);
    reports.delete(id);
    const value = { role: 'toolResult', toolCallId: id, toolName: call.name, content };
    value.outputTokens = payload.output_tokens ?? payload.outputTokens ?? payload.usage?.output_tokens;
    value.elapsedMs = printedMs(head);
    const running = /^(?:Process running with session ID|Script running with cell ID) (\S+)$/m.exec(head)?.[1];
    // A later look at work that is still running.
    if (handle !== undefined) {
      const first = handles.get(String(handle));
      yield message(timestamp, { ...value, isError: false });
      if (!running) yield* settled(first, outcome(jobs.get(first), content, head), timestamp);
      return;
    }
    if (running && !known) {
      jobs.set(id, call.name);
      handles.set(running, id);
      yield started(timestamp, id, call.name, call.arguments);
      return yield message(timestamp, { ...value, isError: false, details: { async: { state: 'running', type: 'bash' } } });
    }
    if (name === 'spawn_agent') {
      const { agent_id: thread, task_name: path } = parsed(content[0]?.text) ?? {};
      if (!thread && !path) return yield message(timestamp, { ...value, isError: true });
      yield started(timestamp, id, 'task');
      return yield message(timestamp, { ...value, isError: false, details: { async: { state: 'completed' } } });
    }
    const result = known ?? outcome(call.name, content, head);
    if (name === 'update_plan' && content[0]?.text === 'Plan updated') {
      result.isError = false;
      result.details = { plan: list(plan).map(({ step, status }) => ({ content: step, status })) };
    } else if (call.name === 'read' || name === 'wait_agent') result.isError ??= false;
    yield message(timestamp, { ...value, ...result });
  }
  // How a call ended, from its output alone.
  function outcome(tool, content, head) {
    if (tool === 'eval') {
      const verdict = /^Script (completed|failed|terminated)$/m.exec(head)?.[1];
      return verdict === 'terminated'
        ? { details: { status: 'cancelled' } }
        : { isError: verdict && verdict === 'failed', details: {} };
    }
    if (tool !== 'bash' && tool !== 'edit') return { details: {} };
    // Older versions wrap the output in JSON.
    const exit =
      /^(?:Process exited with code|Exit code:) (-?\d+)$/m.exec(head)?.[1] ?? parsed(content[0]?.text)?.metadata?.exit_code;
    return exit === undefined ? { details: {} } : ended(Number(exit));
  }
  const ended = (exitCode) => ({ isError: exitCode !== 0, details: { exitCode } });
  function tell(id) {
    seen.add(id);
    if (seen.size > keepSeen) seen.delete(seen.values().next().value);
  }

  function* settled(id, { isError, details, elapsedMs }, timestamp, output) {
    if (!jobs.has(id)) return;
    const toolName = jobs.get(id);
    jobs.delete(id);
    for (const [handle, call] of handles) if (call === id) handles.delete(handle);
    const state = details.status === 'cancelled' || isError === undefined ? 'cancelled' : isError ? 'failed' : 'completed';
    // The output already came back through the call that asked for it.
    const result = { content: blocks(output ?? ''), isError, elapsedMs, details: { ...details, async: { state } } };
    yield { ...custom(timestamp, 'job_result', { toolCallId: id, toolName, result }), derived: true };
  }

  // Codex records some work by itself: for a call whose output is still to
  // come, for a background job, or for work run from inside another call.
  function* recorded(id, tool, args, result, output, timestamp, began) {
    if (!id) return;
    if (calls.has(id)) return void reports.set(id, result);
    if (jobs.has(id)) return yield* settled(id, result, timestamp, output);
    if (seen.has(id)) return;
    tell(id);
    // Work that outlives its turn doesn't resume it.
    if (working) yield start(began > 0 ? new Date(began).toISOString() : timestamp, id, tool, args);
    const value = { role: 'toolResult', toolCallId: id, toolName: tool, content: blocks(output ?? ''), ...result };
    yield { ...message(timestamp, value), derived: true };
  }
  function* executed({ exit_code: exit, status, command, aggregated_output: output, duration }, id, timestamp, began) {
    const result = Number.isInteger(exit) ? ended(exit) : { isError: status === 'failed' ? true : undefined, details: {} };
    yield* recorded(id, 'bash', { command: commandOf(command) }, { ...result, ...lasted(duration) }, output, timestamp, began);
  }
  function* edited({ changes, status, success, stdout }, id, timestamp, began) {
    const ok = success ?? status === 'completed';
    yield* recorded(id, 'edit', {}, { isError: !ok, details: ok ? patched(changes) : {} }, stdout, timestamp, began);
  }
  function* item(value, { started_at_ms: began }, timestamp) {
    const { type, id } = value;
    if (type === 'CommandExecution') yield* executed(value, id, timestamp, began);
    else if (type === 'FileChange') yield* edited(value, id, timestamp, began);
    else if (type === 'WebSearch' || (type === 'Extension' && value.kind === 'web.search'))
      yield* recorded(id, 'web_search', {}, { isError: false, details: {} }, '', timestamp, began);
    else if (type === 'CollabAgentToolCall' && value.tool === 'spawn_agent' && list(value.receiver_agents).length)
      yield* recorded(id, 'task', {}, { isError: false, details: { async: { state: 'completed' } } }, '', timestamp, began);
  }

  function* event(payload, timestamp) {
    const { type } = payload;
    if (type === 'task_started') {
      calls.clear();
      reports.clear();
      working = true;
      yield message(timestamp, { role: 'user' });
    } else if (type === 'task_complete' || type === 'turn_aborted') {
      calls.clear();
      reports.clear();
      working = false;
      yield message(timestamp, { role: 'assistant', stopReason: type === 'task_complete' ? 'stop' : 'aborted', content: [] });
    } else if (type === 'token_count') {
      const total = payload.info?.total_token_usage;
      if (!total) return;
      const { input_tokens: all = 0, cached_input_tokens: cacheRead = 0, output_tokens: output } = total;
      yield { type: 'usage', timestamp, total: { input: all - cacheRead, cacheRead, output } };
    } else if (type === 'exec_command_end') yield* executed(payload, payload.call_id, timestamp);
    else if (type === 'patch_apply_end') yield* edited(payload, payload.call_id, timestamp);
    else if (type === 'web_search_end')
      yield* recorded(payload.call_id, 'web_search', {}, { isError: false, details: {} }, '', timestamp);
    else if (type === 'mcp_tool_call_end') {
      const { server, tool, arguments: args } = payload.invocation ?? {},
        { Ok: ok } = payload.result ?? {};
      const result = { isError: !ok || ok.isError === true || ok.is_error === true, details: {}, ...lasted(payload.duration) };
      yield* recorded(payload.call_id, `mcp__${server}__${tool}`, args, result, ok?.content, timestamp);
    } else if (type === 'exited_review_mode' && payload.review_output) yield { type: 'review', timestamp };
    else if (type === 'item_completed' && payload.item) yield* item(payload.item, payload, timestamp);
  }

  function* translate(row) {
    if (!begun) {
      begun = true;
      yield { type: 'session', cwd };
      if (agent) yield { type: 'session_init', agent };
    }
    const { type, timestamp, payload } = row ?? {};
    if (typeof timestamp !== 'string' || !payload) return;
    if (type === 'event_msg') yield* event(payload, timestamp);
    else if (type === 'turn_context') {
      if (typeof payload.cwd === 'string' && payload.cwd !== cwd) yield { type: 'session', cwd: (cwd = payload.cwd) };
      if (typeof payload.model !== 'string' || payload.model === model) return;
      model = payload.model;
      yield { type: 'model_change', timestamp, model: `${host}/${model}` };
    } else if (type === 'compacted') yield { type: 'compaction', timestamp };
    else if (type !== 'response_item') return;
    else if (payload.type === 'function_call' || payload.type === 'custom_tool_call') yield* asked(payload, timestamp);
    else if (payload.type === 'function_call_output' || payload.type === 'custom_tool_call_output')
      yield* answered(payload, timestamp);
  }
  return (row) => [...translate(row)];
}

const threadOf = (file) => /([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})\.jsonl$/.exec(file)?.[1];
const idOf = (thread) => idFor('codex:' + thread);

export function codexLogs(root) {
  function open(file) {
    let head;
    readHead(file, (row) => {
      head = row;
      return true;
    });
    const meta = head?.type === 'session_meta' ? head.payload : undefined,
      thread = threadOf(file);
    if (typeof meta?.cwd !== 'string' || !thread) return;
    const { cwd, source } = meta,
      kin = source?.subagent,
      spawn = kin?.thread_spawn;
    const parent = spawn?.parent_thread_id ?? (kin ? meta.parent_thread_id : undefined);
    const project = projectOf(cwd),
      who = { id: idOf(thread), project, name: project, parent: null, runtime: 'codex' };
    const kind = kin === 'review' ? 'review' : String(spawn?.agent_role ?? kin?.other ?? '');
    if (typeof parent === 'string') {
      const path = typeof spawn?.agent_path === 'string' ? spawn.agent_path : '';
      const name = String(spawn?.agent_nickname ?? (basename(path) || kind)).replace(/[^\w.-]+/g, '-').slice(0, 48);
      who.name = name || `agent-${thread.slice(-4)}`;
      who.parent = idOf(parent);
      who.aliases = [thread, path, basename(path)].filter(Boolean);
    }
    const agent = agents.find(([, pattern]) => pattern.test(kind.toLowerCase()))?.[0];
    const host = typeof meta.model_provider === 'string' ? meta.model_provider : '';
    return { who, translator: () => translator({ cwd, agent, host }) };
  }
  return {
    runtime: 'codex',
    root,
    ignores: new Set(),
    holds: (file) => basename(file).startsWith('rollout-') && !!threadOf(file),
    id: (file) => idOf(threadOf(file)),
    open,
    leads: (files) => files,
    // An agent's log is begun after its parent's, and names begin with the time.
    team(lead, files) {
      const later = files.filter((file) => file !== lead && basename(file) >= basename(lead)).sort((a, b) => (basename(a) < basename(b) ? -1 : 1)),
        members = new Set([this.id(lead)]);
      return later.filter((file) => {
        let who;
        try {
          ({ who } = open(file) ?? {});
        } catch {
          return false; // The log was removed.
        }
        return who?.parent && members.has(who.parent) && members.add(who.id);
      });
    },
  };
}
