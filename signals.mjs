// Turns OMP session records into one worker's visible activity. Arguments and
// output are inspected here but never stored; only tool names and scrubbed
// intents leave this module.
const kinds = {
  read: 'reading',
  find: 'searching',
  grep: 'searching',
  glob: 'searching',
  web_search: 'searching',
  ast_grep: 'searching',
  edit: 'editing',
  write: 'editing',
  ast_edit: 'editing',
  bash: 'running',
  eval: 'running',
  debug: 'running',
  task: 'delegating',
  todo: 'planning',
  wait: 'waiting',
  ask: 'blocked',
  lsp: 'checking',
  security_scan: 'checking',
};
const roles = {
  scout: 'scout',
  explore: 'scout',
  librarian: 'scout',
  reviewer: 'reviewer',
  coder: 'coder',
  designer: 'coder',
};
// Injected messages that wake an idle agent. Other notices accompany a turn.
const wakes = new Set(['async-result', 'async-notify', 'launch-completion', 'irc:incoming', 'collab-prompt']);
const keep = 12;

const toolName = (name) => (typeof name === 'string' && /^[\w.:-]{1,48}$/.test(name) ? name : 'tool');
export function cleanIntent(value) {
  if (typeof value !== 'string') return '';
  const text = value
    .slice(0, 400)
    .replace(/[\p{C}\s]+/gu, ' ')
    .replace(/\b[a-z][\w+.-]*:\/\/\S+/gi, '…')
    .replace(/(^|[^\w/\\.~-])(?:~|\.{1,2}|[A-Za-z]:)?[\\/][^\s"'`),]+/g, '$1…')
    .replace(/\S+@\S+\.\S+/g, '…')
    .replace(/\b(\w*(?:token|secret|password|passwd|api_?key|credential)\w*\s*[=:]\s*|bearer\s+)\S+/gi, '$1…')
    .replace(/\b(?:sk|pk|gh[a-z]|xox[a-z]|AKIA)[-_]?[\w-]{12,}/g, '…')
    .replace(/(?=[\w+/=-]*\d)[\w+/=-]{24,}/g, '…')
    .trim();
  return text.length > 80 ? text.slice(0, 79).trimEnd() + '…' : text;
}

const testCommand = new RegExp(
  '^' +
    String.raw`(?:[A-Za-z_]\w*=[^\s"']*\s+)*` +
    String.raw`(?:timeout(?:\s+-k\s*\S+)?\s+\d+[smh]?\s+)?` +
    String.raw`(?:uv\s+run(?:\s+--(?:with|extra|group|python)\s+\S+|\s+--\S+)*\s+|poetry\s+run\s+|(?:npx|bunx|pnpm\s+exec|yarn)(?:\s+-\S+)*\s+)?` +
    '(?:' +
    [
      String.raw`(?:\S*/)?(?:pytest|py\.test|jest|mocha|rspec|ctest|tox)`,
      String.raw`(?:\S*/)?python[\d.]*(?:\s+-[A-Za-z]+)*?\s+-m\s+(?:pytest|unittest)`,
      String.raw`(?:\S*/)?vitest\s+(?:run|--run)`,
      String.raw`(?:\S*/)?playwright\s+test`,
      String.raw`node(?:\s+--\S+)*?\s+--test`,
      String.raw`(?:npm|pnpm|yarn|bun)(?:\s+run)?\s+test(?::(?:unit|integration|e2e|ci|all))?`,
      String.raw`(?:cargo|go|deno|dotnet|swift|mix|mvn|make|just)\s+test`,
      String.raw`cargo\s+nextest\s+run`,
    ].join('|') +
    String.raw`)(?=\s|$)`,
);
const notARun =
  /(?:^|\s)(?:-h|-V|-c|-list|--help|--version|--co|--collect-only|--list\w*|--no-run|--fixtures|--markers|--setup-\w+|--showConfig|--init|--clearCache|--dry-run)(?=[\s=]|$)/;

// One foreground command only. Shell syntax could hide a failed run.
function isTest(name, args) {
  if (name !== 'bash' || typeof args?.command !== 'string' || args.name) return false;
  const command = args.command.trim().replace(/\s+2>&1$/, '');
  return (
    command.length < 2000 && !/[\n;&|<>`$()#\\]/.test(command) && testCommand.test(command) && !notARun.test(command)
  );
}
// Exit zero alone can mean that no tests ran, so the runner's summary counts too.
function testsPassed({ isError, details, content }) {
  if (
    isError !== false ||
    !details ||
    details.async ||
    details.service ||
    details.timedOut ||
    details.backgroundJobs?.length
  )
    return false;
  if ((details.exitCode ?? details.trace?.status) !== 0) return false;
  const text = blocks(content)
    .map((c) => (typeof c.text === 'string' ? c.text : ''))
    .join('\n')
    .replace(/\x1b\[[\d;]*m/g, '');
  if (/\b[1-9]\d* (?:failed|failing|fail|failures?)\b|^(?:#|ℹ) fail [1-9]/m.test(text)) return false;
  return (
    /\b[1-9]\d* (?:passed|passing|pass)\b|\bRan [1-9]\d* tests?\b|\bTests run: [1-9]|\btests passed, 0 tests failed out of [1-9]/.test(
      text,
    ) ||
    /^(?:#|ℹ) pass [1-9]/m.test(text) ||
    /^ok\s+\S+\s(?!.*\[no tests to run\])/m.test(text)
  );
}
const blocks = (content) => (Array.isArray(content) ? content.filter((c) => c && typeof c === 'object') : []);

// OMP's checklist is a count of items, not a time estimate. Retain neither the
// checklist text nor the previous count if a newer result cannot be read.
function checklist(content, at) {
  for (const block of blocks(content)) {
    if (typeof block.text !== 'string') continue;
    const match = /^Overall: (\d{1,8})\/(\d{1,8}) done, (\d{1,8}) open\.?$/m.exec(block.text);
    if (!match) continue;
    const done = Number(match[1]),
      total = Number(match[2]);
    if (total && done + Number(match[3]) === total) return { done, total, at };
  }
}

function failed({ isError, details } = {}) {
  return (
    isError ||
    details?.timedOut ||
    details?.async?.state === 'failed' ||
    (typeof details?.exitCode === 'number' && details.exitCode !== 0)
  );
}

export class Signals {
  state = '';
  at = 0;
  tool = '';
  intent = '';
  role = 'agent';
  events = [];
  anchored = false; // An assistant turn fixes which calls are outstanding.
  #calls = new Map(); // toolCallId -> call awaiting its result
  #jobs = new Map(); // toolCallId -> call moved to the background
  #settled = new Set(); // Jobs that ended before their call reported the move
  #idle = false; // The turn has ended.
  #closed = false; // The process left, or the turn was aborted.
  #yielded = false; // The latest message was a successful section yield.

  constructor(lead) {
    if (lead) this.role = 'lead';
  }
  get done() {
    return this.state === 'finished' || this.state === 'stopped';
  }

  assign(agent) {
    if (this.role === 'agent' && Object.hasOwn(roles, agent)) this.role = roles[agent];
  }

  push(record) {
    if (!record || typeof record !== 'object') return;
    if (record.type === 'session_init') return this.assign(record.agent);
    const at = Date.parse(record.timestamp);
    if (!Number.isFinite(at)) return;
    if (record.type === 'message' && record.message) {
      const { role } = record.message;
      if (role === 'assistant') this.#assistant(record.message, at);
      else if (role === 'toolResult') this.#result(record.message, at);
      else if (role === 'user') this.#wake(at);
    } else if (record.type === 'custom_message') {
      if (this.#idle && wakes.has(record.customType)) this.#wake(at);
    } else if (record.type !== 'custom') return;
    else if (record.customType === 'tool_execution_start') this.#start(record.data, at);
    else if (record.customType === 'job_result') this.#job(record.data, at);
    else if (record.customType === 'session_exit') this.#exit(at);
  }

  get pending() {
    return this.#calls.size > 0 || this.#jobs.size > 0;
  }
  // Only execution records count. A proposed call may never start. Neither
  // arguments nor raw call IDs belong in the client snapshot.
  get openTools() {
    const tools = [];
    for (const [id, call] of this.#calls) {
      if (call.started && !this.#settled.has(id))
        tools.push({ tool: call.tool, intent: call.intent, at: call.started, background: false });
    }
    for (const call of this.#jobs.values())
      tools.push({ tool: call.tool, intent: call.intent, at: call.started || undefined, background: true });
    return tools;
  }
  #show(state, at, call) {
    this.state = state;
    this.at = at;
    this.tool = call?.tool ?? '';
    this.intent = call?.intent ?? '';
  }
  #log(outcome, at, call, state = call?.state ?? this.state) {
    const event = { at, state, tool: call?.tool ?? '', intent: call?.intent ?? '', outcome };
    if (call?.started && at >= call.started && outcome !== 'start' && outcome !== 'input')
      event.durationMs = at - call.started;
    this.events.push(event);
    if (this.events.length > keep) this.events.shift();
  }
  #end(state, at) {
    this.#calls.clear();
    this.#idle = true;
    if (this.state === state) return;
    this.#show(state, at);
    this.#log(state, at);
  }
  #wake(at) {
    this.#calls.clear();
    this.#idle = this.#closed = this.#yielded = false;
    this.#show('thinking', at);
  }
  // A question outranks parallel work; otherwise show the call begun last.
  #busy(at) {
    let shown;
    for (const call of this.#calls.values()) {
      if (call.state === 'blocked') {
        shown = call;
        break;
      }
      if (!shown || call.started > shown.started) shown = call;
    }
    if (shown) this.#show(shown.state, at, shown);
    return !!shown;
  }
  #call(name, intent, args) {
    const test = isTest(name, args);
    // Writing to an internal address sends a message or controls a job.
    const edits = name !== 'write' || !/^(?:agent|proc|mcp):/.test(args?.path);
    return {
      tool: toolName(name),
      intent: cleanIntent(intent),
      test,
      started: 0,
      state: test ? 'checking' : edits && Object.hasOwn(kinds, name) ? kinds[name] : 'working',
    };
  }

  #assistant({ stopReason, content }, at) {
    this.anchored = true;
    this.#calls.clear();
    this.#closed = this.#yielded = false;
    if (stopReason === 'aborted') {
      this.#closed = true;
      return this.#end('stopped', at);
    }
    // OMP may retry a failed request, so this is not yet a departure.
    if (stopReason === 'error') {
      this.#idle = true;
      this.#show('error', at);
      return this.#log('failed', at);
    }
    for (const c of blocks(content))
      if (c.type === 'toolCall' && c.id) this.#calls.set(c.id, this.#call(c.name, c.intent, c.arguments));
    this.#idle = false;
    if (this.#busy(at)) return;
    if (stopReason === 'length') return this.#end('stopped', at);
    if (stopReason !== 'stop') return this.#show('thinking', at);
    this.#idle = true;
    // Jobs a subagent leaves running pass to its parent, so its turn is over.
    if (this.role !== 'lead') this.#jobs.clear();
    if (this.#jobs.size) this.#show('waiting', at, [...this.#jobs.values()].at(-1));
    else this.#end('finished', at);
  }

  #start(data, at) {
    if (!data?.toolCallId || this.#closed) return;
    let call = this.#calls.get(data.toolCallId);
    if (!call) this.#calls.set(data.toolCallId, (call = this.#call(data.toolName, data.intent, data.args)));
    call.started = at;
    this.#idle = false;
    this.#busy(at);
    this.#log(call.state === 'blocked' ? 'input' : 'start', at, call);
  }

  #result(message, at) {
    const { toolCallId, details } = message;
    const isError = failed(message);
    const call = this.#calls.get(toolCallId) ?? this.#call(message.toolName);
    const expected = this.#calls.delete(toolCallId);
    if (details?.async?.state === 'running') {
      if (!this.#settled.delete(toolCallId)) this.#jobs.set(toolCallId, call);
    } else {
      const cancelled = ['aborted', 'cancelled'].includes(details?.status) || details?.async?.state === 'cancelled';
      if (call.tool === 'todo' && message.isError === false && !cancelled && !isError)
        this.checklist = checklist(message.content, at);
      this.#log(
        cancelled
          ? 'unknown'
          : isError
            ? 'failed'
            : call.test && testsPassed(message)
              ? 'tests-passed'
              : message.isError === false || details?.exitCode === 0 || details?.status === 'success'
                ? 'ok'
                : 'unknown',
        at,
        call,
      );
    }
    if (!isError && this.role === 'agent' && call.tool === 'edit') this.role = 'coder';
    if (this.#closed) return;
    if (message.toolName === 'yield' && !isError) {
      if (details?.status === 'aborted') return this.#end('stopped', at);
      if (details?.status === 'success') {
        // A typed yield can be one section of several; exit settles it.
        if (!details.type) return this.#end('finished', at);
        this.#yielded = true;
      }
    } else if (expected) this.#yielded = false;
    // Late results of an ended turn are history, not renewed activity.
    if (!expected || this.#busy(at)) return;
    if (isError) this.#show('error', at, call);
    else this.#show('thinking', at);
  }

  #job(data, at) {
    const id = data?.toolCallId;
    const call = this.#jobs.get(id) ?? this.#calls.get(id) ?? this.#call(data?.toolName);
    if (!this.#jobs.delete(id) && id) this.#settled.add(id);
    const state = data?.result?.details?.async?.state;
    this.#log(
      state === 'cancelled' ? 'unknown' : failed(data?.result) ? 'failed' : state === 'completed' ? 'ok' : 'unknown',
      at,
      call,
    );
    if (!this.#idle || this.state !== 'waiting') return;
    if (this.#jobs.size) this.#show('waiting', at, [...this.#jobs.values()].at(-1));
    // Other outcomes are delivered to the agent, which wakes it.
    else if (state === 'cancelled') this.#end('finished', at);
  }

  #exit(at) {
    this.#jobs.clear();
    this.#closed = true;
    if (this.state && !this.done) this.#end(this.#yielded ? 'finished' : 'stopped', at);
  }
}
