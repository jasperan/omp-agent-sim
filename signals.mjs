import { createHash } from 'node:crypto';
import { confirmsStart, oracleOutcome, oracleRead } from './oracle.mjs';
import { confirmsEdit } from './postmarks.mjs';
import { modelProvider } from './provider.mjs';
import { checklist, testReport } from './records.mjs';

// Turn OMP session records into visible activity without retaining raw calls.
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
const keepFailures = 64;
const keepReads = 4;
const killGrace = 10_000; // How long a command may outlive its time limit.
const largeRead = 20_000; // Characters returned, more than a usual page of code.

const toolName = (name) => (typeof name === 'string' && /^[\w.:-]{1,48}$/.test(name) ? name : 'tool');
// SQL, from the keyword that opens it to the end of the text. "Select the row
// from the table" is English; SQL has no article after FROM.
const article = String.raw`(?:the|an?|this|that|these|those|each|every|all|any|our|your|its|their|multiple|several|which)\b`;
const sqlObject = String.raw`(?:table|user|index|view|sequence|tablespace|role|select|all|session|system|pluggable|materialized|vector)\b`;
const sqlText = new RegExp(
  String.raw`\b(?:` +
    [
      String.raw`select\b.*?\bfrom\s+(?!${article}\s+\w)[\w"$#(]`,
      String.raw`select\s+(?:\*|\d|'|\w+\s*\()`,
      String.raw`with\s+\w+\s+as\s*\(`,
      String.raw`insert\s+into\s+\S+\s*(?:\(|values\b|select\b)`,
      String.raw`update\s+\S+\s+set\s+\S+\s*=`,
      String.raw`delete\s+from\s+\S+\s+where\b`,
      String.raw`merge\s+into\s+\S+\s+(?:\w+\s+)?using\b`,
      String.raw`(?:create|alter|drop|truncate|grant|revoke)\s+(?:or\s+replace\s+)?${sqlObject}[^;]*;`,
      String.raw`alter\s+(?:session|system)\s+set\b`,
      String.raw`(?:create|alter)\s+user\s+\S+\s+identified\b`,
      String.raw`(?:begin|declare)\b.*\bend\s*;`,
      String.raw`exec(?:ute)?\s+(?:immediate|dbms_|utl_)`,
    ].join('|') +
    ').*$',
  'i',
);
// What follows the @ in a package or action name, unlike in a database logon.
const version = String.raw`(?:v?\d+(?:\.\d+){0,2}(?:-[\w.]+)?|latest|next|main)(?=[\s,;)]|$)`;
const logon = new RegExp(String.raw`[^\s@/]*/(?:"[^"]*"|[^\s@"])*@(?!${version})\S+`, 'g');

export function cleanIntent(value) {
  if (typeof value !== 'string') return '';
  const text = value
    .slice(0, 400)
    .replace(/[\p{C}\s]+/gu, ' ')
    .replace(sqlText, '…')
    .replace(/\(\s*(?:description|address|connect_data)\w*\s*=.*$/i, '…')
    .replace(/\b[a-z][\w+.-]*:\/\/\S+/gi, '…')
    .replace(logon, '…')
    .replace(/\b(sqlplus|sqlcl|conn(?:ect)?)((?:\s+-\w+)*)\s+(?:(?:to|as|with|using|via)\s+)?[^\s/]+\/\S+/gi, '$1 …')
    .replace(/\b(identified\s+by\s+)\S+/gi, '$1…')
    .replace(/\b((?:password|passwd|passphrase|pwd)\s+is\s+)\S+/gi, '$1…')
    // Easy Connect strings, addresses, cloud hosts and wallet service names.
    .replace(/\b[\w-]+(?:\.[\w-]+)*:\d{2,5}\/[\w.$#:-]+/g, '…')
    .replace(/\b(?!(?:127\.0\.0\.1|0\.0\.0\.0)\b)\d{1,3}(?:\.\d{1,3}){3}\b(?::\d+)?/g, '…')
    .replace(/\b[\w-]+(?:\.[\w-]+)*\.(?:oraclecloud|oraclevcn)\.com\b\S*/gi, '…')
    .replace(/\b\w+_(?:tpurgent|tp|high|medium|low)\b/gi, '…')
    .replace(/(^|[^\w/\\.~-])(?:~|\.{1,2}|[A-Za-z]:)?[\\/][^\s"'`),]+/g, '$1…')
    .replace(/\S+@\S+\.\S+/g, '…')
    .replace(
      /\b(\w*(?:token|secret|password|passwd|passphrase|pwd|api_?key|credential)\w*\s*[=:]\s*|bearer\s+)\S+/gi,
      '$1…',
    )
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
const blocks = (content) => (Array.isArray(content) ? content.filter((c) => c && typeof c === 'object') : []);
const texts = (content) =>
  blocks(content)
    .map((c) => c.text)
    .filter((text) => typeof text === 'string');

// A commit needs both the request and the line Git, or OMP's own commit helper,
// prints once it exists: "[branch 1a2b3c4] subject".
const gitCommit = /\bgit\b[^\n;&|]*\scommit(?![\w-])/;
const helperCommit = /\.commit\s*\(/;
const gitCommitted = /^\[[^\]\n]+ [0-9a-f]{7,64}\] /m;
const helperCommitted = /^\[[^\]\n]+ [0-9a-f]{7,64}\] .*\n(?:amended .*\n)?\d+ path\(s\): /m;
function commitProof(name, args) {
  const source = name === 'bash' ? args?.command : name === 'eval' ? args?.code : undefined;
  if (typeof source !== 'string') return;
  if (gitCommit.test(source)) return gitCommitted;
  if (name === 'eval' && helperCommit.test(source)) return helperCommitted;
}
// Tells whether two foreground commands were the same without keeping either.
function commandKey(name, args) {
  if (name !== 'bash' || typeof args?.command !== 'string' || args.name) return;
  const command = JSON.stringify([args.command.trim(), args.cwd, args.env]);
  return createHash('sha256').update(command).digest('base64');
}
// OMP reports a task before its agents finish, or with their results.
const spawned = (details) =>
  ['running', 'completed'].includes(details?.async?.state) ||
  blocks(details?.results).some(({ durationMs }) => durationMs > 0);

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
  provider = null; // Whose model is in use; the model's name is never retained.
  events = [];
  anchored = false; // An assistant turn fixes which calls are outstanding.
  #calls = new Map(); // toolCallId -> call awaiting its result
  #jobs = new Map(); // toolCallId -> call moved to the background
  #settled = new Set(); // Jobs that ended before their call reported the move
  #approvals = new Map(); // toolCallId awaiting permission -> the call that contains it
  #failures = new Set(); // Keys of commands that failed and have not succeeded since
  #reads = []; // Oracle reads whose outcome was recorded
  #selected; // When the model was last switched, once any model is known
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
    if (record.type === 'session_init') {
      // A later header may repeat the model the agent began with.
      if (this.#selected === undefined) this.#select(record.resolvedModel, 0);
      return this.assign(record.agent);
    }
    const at = Date.parse(record.timestamp);
    if (!Number.isFinite(at)) return;
    if (record.type === 'message' && record.message) {
      const { role } = record.message;
      if (role === 'assistant') this.#assistant(record.message, at);
      else if (role === 'toolResult') this.#result(record.message, at);
      else if (role === 'user') this.#wake(at);
    } else if (record.type === 'model_change') {
      this.#select(record.model, at);
    } else if (record.type === 'compaction') {
      this.#log('ok', at, undefined, 'thinking', 'compact');
    } else if (record.type === 'custom_message') {
      if (this.#idle && wakes.has(record.customType)) this.#wake(at);
    } else if (record.type !== 'custom') return;
    else if (record.customType === 'tool_execution_start') this.#start(record.data, at);
    else if (record.customType === 'job_result') this.#job(record.data, at);
    else if (record.customType === 'tool_approval_requested') this.#request(record.data);
    else if (record.customType === 'tool_approval_resolved') this.#resolve(record.data, at);
    else if (record.customType === 'session_exit') this.#exit(at);
  }

  get pending() {
    return this.#calls.size > 0 || this.#jobs.size > 0;
  }
  // Takes OMP's "provider/model" form.
  #select(model, at) {
    if (typeof model !== 'string' || !model) return;
    const slash = model.indexOf('/');
    this.provider = modelProvider(model.slice(0, Math.max(0, slash)), model.slice(slash + 1));
    this.#selected = at;
  }
  // A reply shows which model answered, unless the model was switched meanwhile.
  // A router names the one it chose, though some report an internal alias.
  #answered({ provider, model, upstreamModel, timestamp }) {
    if (typeof model !== 'string' || !model || timestamp < this.#selected) return;
    this.provider = modelProvider(provider, modelProvider('', upstreamModel) ? upstreamModel : model);
    this.#selected ??= 0;
  }
  // Whether the user has yet to permit a call. A request whose call has ended
  // was abandoned, even if no answer was recorded. Questions are not approvals.
  get approval() {
    const open = (id) => this.#jobs.has(id) || (this.#calls.has(id) && !this.#settled.has(id));
    for (const [id, owner] of this.#approvals) if (open(id) || open(owner)) return true;
    return false;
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
  // Oracle reads as { id, path, phase, at }, oldest first. One is running only
  // while its call is open, permitted and within its time limit, so a call that
  // never ended leaves nothing behind. Finished ones add `startedAt`.
  oracleReads(now = 0, running = true) {
    const rows = [...this.#reads];
    if (running)
      for (const { id, read } of this.#openReads())
        if (now < read.until) rows.push({ id: read.id, path: read.path, phase: 'running', at: read.since });
    return rows.length ? rows.sort((a, b) => a.at - b.at) : undefined;
  }
  get oracle() {
    return this.oracleReads();
  }
  // When the next running read exceeds its time limit.
  oracleExpiry(now) {
    let next = Infinity;
    for (const { read } of this.#openReads()) if (read.until > now) next = Math.min(next, read.until);
    return next;
  }
  *#openReads() {
    for (const calls of [this.#calls, this.#jobs])
      for (const [id, { read }] of calls) if (read?.id && !this.#approvals.has(id)) yield { id, read };
  }
  #beginRead(id, call, args, at) {
    const { read } = call;
    if (!read) return;
    if (!confirmsStart(read, args)) return (call.read = undefined);
    // The call's own ID never leaves this process.
    read.id = createHash('sha256')
      .update(JSON.stringify([id, at]))
      .digest('hex')
      .slice(0, 16);
    this.#timeRead(read, at);
  }
  #timeRead(read, at) {
    read.since = at;
    read.until = at + read.seconds * 1000 + killGrace;
  }
  #endRead(toolCallId, call, result, at) {
    const { read } = call;
    call.read = undefined;
    // A call that ended while awaiting permission never ran.
    if (!read?.id || this.#approvals.has(toolCallId)) return;
    const phase = oracleOutcome(read, result);
    if (!phase) return;
    this.#reads.push({ id: read.id, path: read.path, phase, at, startedAt: read.since });
    if (this.#reads.length > keepReads) this.#reads.shift();
  }
  #show(state, at, call) {
    this.state = state;
    this.at = at;
    this.tool = call?.tool ?? '';
    this.intent = call?.intent ?? '';
  }
  // `cue` names a notable moment the records confirm. It never carries content.
  #log(outcome, at, call, state = call?.state ?? this.state, cue) {
    const event = { at, state, tool: call?.tool ?? '', intent: call?.intent ?? '', outcome };
    if (call?.started && at >= call.started && outcome !== 'start' && outcome !== 'input')
      event.durationMs = at - call.started;
    if (cue) event.cue = cue;
    this.events.push(event);
    if (this.events.length > keep) this.events.shift();
    return event;
  }
  #cue(call, { content, details } = {}, outcome, report) {
    const exit = details?.exitCode ?? details?.trace?.status;
    const nonzero = Number.isInteger(exit) && exit !== 0;
    if (outcome === 'failed' || nonzero) {
      // A command that was refused or never started did not fail by itself.
      if (call.key && (nonzero || details?.timedOut)) {
        this.#failures.add(call.key);
        if (this.#failures.size > keepFailures) this.#failures.delete(this.#failures.values().next().value);
      }
      return report?.outcome === 'failed' ? 'test-failed' : undefined;
    }
    // A test command that exits zero may have run no tests.
    if (outcome !== 'tests-passed' && (outcome !== 'ok' || call.test)) return;
    const retried = this.#failures.delete(call.key);
    if (call.proof && texts(content).some((text) => call.proof.test(text))) return 'commit';
    if (retried) return 'retry-ok';
    if (call.tool === 'read' && texts(content).reduce((sum, text) => sum + text.length, 0) >= largeRead)
      return 'large-read';
    if (confirmsEdit(call.tool, details, call.target)) return 'edit';
  }
  #request(data) {
    if (data?.toolCallId) this.#approvals.set(data.toolCallId, data.parentToolCallId ?? data.toolCallId);
  }
  // A permitted command starts only now; a refused one never does.
  #resolve(data, at) {
    const id = data?.toolCallId;
    if (!this.#approvals.delete(id)) return;
    const call = this.#calls.get(id) ?? this.#jobs.get(id);
    if (!call?.read) return;
    if (data.approved !== true) call.read = undefined;
    else if (call.read.id) this.#timeRead(call.read, at);
  }
  #clear() {
    this.#calls.clear();
    for (const [id, owner] of this.#approvals)
      if (!this.#jobs.has(id) && !this.#jobs.has(owner)) this.#approvals.delete(id);
  }
  #end(state, at) {
    this.#clear();
    this.#idle = true;
    if (this.state === state) return;
    this.#show(state, at);
    this.#log(state, at);
  }
  #wake(at) {
    this.#clear();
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
    const read = oracleRead(name, args);
    return {
      tool: toolName(name),
      // The agent's own words may name the host, schema or data.
      intent: read ? 'Reading Oracle AI Database' : cleanIntent(intent),
      read,
      test,
      key: commandKey(name, args),
      proof: commitProof(name, args),
      target: name === 'write' ? args?.path : undefined,
      started: 0,
      state: test ? 'checking' : edits && Object.hasOwn(kinds, name) ? kinds[name] : 'working',
    };
  }

  #assistant(message, at) {
    const { stopReason, content } = message;
    this.anchored = true;
    this.#answered(message);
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
    this.#beginRead(data.toolCallId, call, data.args, at);
    this.#idle = false;
    this.#busy(at);
    const outcome = call.state === 'blocked' ? 'input' : 'start';
    call.event = this.#log(outcome, at, call, call.state, call.test ? 'testing' : undefined);
  }

  #result(message, at) {
    const { toolCallId, details } = message;
    const isError = failed(message);
    const call = this.#calls.get(toolCallId) ?? this.#call(message.toolName);
    const expected = this.#calls.delete(toolCallId);
    // The start alone does not prove that an agent was created.
    if (call.event && call.tool === 'task' && spawned(details)) call.event.cue = 'delegate';
    if (details?.async?.state === 'running') {
      if (call.read?.id && details.timeoutSeconds > 0) {
        call.read.seconds = details.timeoutSeconds;
        this.#timeRead(call.read, call.read.since);
      }
      if (!this.#settled.delete(toolCallId)) this.#jobs.set(toolCallId, call);
    } else {
      this.#endRead(toolCallId, call, message, at);
      const cancelled = ['aborted', 'cancelled'].includes(details?.status) || details?.async?.state === 'cancelled';
      if (call.tool === 'todo' && message.isError === false && !cancelled && !isError)
        this.checklist = checklist(message.content, at, details);
      const report = call.test && !cancelled && testReport(message, at);
      if (report) this.report = report;
      const outcome = cancelled
        ? 'unknown'
        : isError
          ? 'failed'
          : report?.outcome === 'passed'
            ? 'tests-passed'
            : message.isError === false || details?.exitCode === 0 || details?.status === 'success'
              ? 'ok'
              : 'unknown';
      this.#log(outcome, at, call, call.state, cancelled ? undefined : this.#cue(call, message, outcome, report));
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
    this.#endRead(id, call, data?.result, at);
    const state = data?.result?.details?.async?.state;
    const outcome =
      state === 'cancelled' ? 'unknown' : failed(data?.result) ? 'failed' : state === 'completed' ? 'ok' : 'unknown';
    this.#log(outcome, at, call, call.state, state === 'cancelled' ? undefined : this.#cue(call, data?.result, outcome));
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
