import { createHash } from 'node:crypto';
import { confirmsStart, oracleOutcome, oracleRead, oracleResponse } from './oracle.mjs';
import { confirmsEdit } from './postmarks.mjs';
import { modelProvider } from './provider.mjs';
import { checklist, testReport } from './records.mjs';
import { shellOutcome, shellWork } from './shell.mjs';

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
const searches = new Set(['grep', 'glob', 'find', 'ast_grep']);
const keep = 12;
const keepFailures = 64;
const keepReads = 16; // Oracle Vector Agent can take ten for one checked tool result.
const driverActions = new Set(['query', 'execute', 'rerank', 'embed', 'store', 'recall']);
const driverTimeout = 20_000; // Upper bound on an unanswered plugin request.
const killGrace = 10_000; // How long a command may outlive its time limit.
const largeRead = 20_000; // Characters returned, more than a usual page of code.

export const toolName = (name) => (typeof name === 'string' && /^[\w.:-]{1,48}$/.test(name) ? name : 'tool');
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
// A model's own ID: without the provider path, the effort it was asked for, or
// anything that is not plainly a name.
const effort = /:(?:off|none|auto|minimal|low|medium|med|high|xhigh|max)$/;
function modelId(model) {
  const id = model.slice(model.lastIndexOf('/') + 1).replace(effort, '');
  return /^[A-Za-z\d][\w.:+-]{0,63}$/.test(id) ? id : null;
}
const measured = (n) => (Number.isSafeInteger(n) && n > 0 ? n : 0);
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
// Tells whether two calls asked for the same, whatever tool was used. `abridged`
// marks arguments of which another runtime's log gave only a part. A call without
// arguments can't be told from another. The answer keeps none of the text.
function sameCall(name, args, abridged) {
  if (name === 'bash') return commandKey(name, args);
  if (!args || typeof args !== 'object' || (abridged && !isWeb(name, args))) return;
  const { i, ...rest } = args, // OMP's `i` says why, not what.
    keys = Object.keys(rest).sort();
  if (keys.length) return createHash('sha256').update(JSON.stringify(keys.map((key) => [key, rest[key]]))).digest('base64');
}
const isWeb = (name, args) => name === 'read' && /^https?:\/\//i.test(args?.path);
// Agents that a result says were started as background jobs.
function startedAgents({ async, progress } = {}) {
  if (async?.type !== 'task') return [];
  const ids = async.jobIds?.length ? async.jobIds : blocks(progress).map(({ id }) => id);
  return ids.filter((id) => typeof id === 'string');
}
// Whether a confirmed change made only new files, by the record's own account.
function createdOnly(tool, details) {
  const results = tool === 'bash' ? blocks(details?.changes).map(({ inner }) => inner) : [details];
  const files = results.flatMap((result) => (Array.isArray(result?.perFileResults) ? blocks(result.perFileResults) : [result]));
  return files.length > 0 && files.every((file) => file?.op === 'create');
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
  provider = null; // Whose model is in use
  model = null; // Its ID, for this computer only
  partial = false; // The records before a certain point were skipped.
  events = [];
  anchored = false; // An assistant turn fixes which calls are outstanding.
  #calls = new Map(); // toolCallId -> call awaiting its result
  #jobs = new Map(); // toolCallId -> call moved to the background
  #settled = new Set(); // Jobs that ended before their call reported the move
  #approvals = new Map(); // toolCallId awaiting permission -> { owner, at }, owner being the call that contains it
  #usage; // Tokens reported so far
  #metered; // The model that used them
  #failures = new Map(); // Key of a command that has not succeeded since -> its failures in a row
  #failing; // { key, count, at } of the command that failed last, while the turn goes on
  #reads = []; // Oracle reads whose outcome was recorded
  session; // The session whose log this is, once its header was read
  // Told of each event as it is logged, with the call it belongs to. An event may
  // gain an artifact until push() returns. Only the server's journal listens.
  tell;
  // Told of each step of every Oracle operation, as a complete row, with the ID of the
  // tool call that a row about a shortened result belongs to. The rows of one operation
  // share an ID. An 'unknown' one may still be settled by a later record.
  trace;
  #traced = new Map(); // Row ID -> { row, op, lapsed } of an operation not settled yet
  #waitingAt = 0; // When the turn ended with background work still running
  #driver; // Operations observed inside the session's Python worker.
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
    this.#take(record);
    if (this.#traced.size) this.#dropTraces(Date.parse(record?.timestamp));
  }
  #take(record) {
    if (!record || typeof record !== 'object') return;
    if (record.type === 'session') this.session = record.id;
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
      this.#log('ok', at, undefined, 'thinking', 'compact').artifact = 'compact';
    } else if (record.type === 'usage') {
      this.#spend(record);
    } else if (record.type === 'review') {
      // Another runtime recorded that a code review delivered its findings.
      this.#log('ok', at, undefined, 'checking').artifact = 'review';
    } else if (record.type === 'custom_message') {
      if (record.customType === 'async-result') this.#settle(record.details?.jobs);
      if (this.#idle && wakes.has(record.customType)) this.#wake(at);
    } else if (record.type !== 'custom') return;
    else if (record.customType === 'tool_execution_start') this.#start(record.data, at);
    else if (record.customType === 'after-hours:oracledb') this.#driverEvent(record.data, at);
    else if (record.customType === 'after-hours:vector-reduction') this.#shaped(record.data, at);
    else if (record.customType === 'job_result') this.#job(record.data, at);
    else if (record.customType === 'tool_approval_requested') this.#request(record.data, at);
    else if (record.customType === 'tool_approval_resolved') this.#resolve(record.data, at);
    else if (record.customType === 'session_exit') this.#exit(at);
  }

  // How often in a row the command that failed last has failed, once it was tried again.
  get retries() {
    if (this.#failing?.count > 1) return { count: this.#failing.count, at: this.#failing.at };
  }
  get pending() {
    return this.#calls.size > 0 || this.#jobs.size > 0;
  }
  // Takes OMP's "provider/model" form.
  #select(model, at) {
    if (typeof model !== 'string' || !model) return;
    const slash = model.indexOf('/');
    this.provider = modelProvider(model.slice(0, Math.max(0, slash)), model.slice(slash + 1));
    this.model = modelId(model);
    this.#selected = at;
  }
  // A reply shows which model answered, unless the model was switched meanwhile.
  // A router names the one it chose, though some report an internal alias.
  #answered({ provider, model, upstreamModel, timestamp }) {
    if (typeof model !== 'string' || !model || timestamp < this.#selected) return;
    const chosen = modelProvider('', upstreamModel) ? upstreamModel : model;
    this.provider = modelProvider(provider, chosen);
    this.model = modelId(chosen);
    this.#selected ??= 0;
  }
  // Adds one reply's tokens, or takes a running total that the runtime keeps.
  #spend({ usage, total }) {
    const { input, output, cacheRead, cacheWrite } = total ?? usage ?? {};
    const cached = measured(cacheRead),
      all = measured(input) + cached + measured(cacheWrite),
      made = measured(output);
    if (!all && !made) return;
    if (this.#metered !== undefined && this.#metered !== this.model) this.#usage.mixed = true;
    this.#metered = this.model;
    const sum = (this.#usage ??= { input: 0, output: 0, cached: 0 });
    sum.input = all + (total ? 0 : sum.input);
    sum.output = made + (total ? 0 : sum.output);
    sum.cached = cached + (total ? 0 : sum.cached);
    sum.whole = !!total;
  }
  // Tokens as the runtime reported them: `input` is everything sent, of which
  // `cached` was read from a cache. `partial` means that earlier replies are
  // missing, and `mixed` that several models share the total.
  get usage() {
    if (!this.#usage) return;
    const { input, output, cached, whole, mixed } = this.#usage;
    return { input, output, cached, ...(this.partial && !whole && { partial: true }), ...(mixed && { mixed }) };
  }
  // Names of the agents this one is waiting for, as its own records give them.
  get waits() {
    const since = this.waitingSince;
    return since && [...since.keys()];
  }
  // The same names, each with the time from which it was awaited.
  get waitingSince() {
    if (this.done) return;
    const names = new Map();
    for (const { targets, asked } of this.#calls.values())
      for (const name of targets ?? []) if (!names.has(name)) names.set(name, asked);
    if (!names.size && this.state === 'waiting')
      for (const { agents } of this.#jobs.values()) for (const name of agents ?? []) names.set(name, this.#waitingAt);
    return names.size ? names : undefined;
  }
  // Agents may end one by one before the call that started them all does.
  #settle(jobs) {
    for (const { type, status, jobId, agentId, id } of blocks(jobs))
      if (type === 'task' && status !== 'running')
        for (const { agents } of this.#jobs.values()) agents?.delete(agentId ?? jobId ?? id);
  }
  // Whether the user has yet to permit a call. A request whose call has ended
  // was abandoned, even if no answer was recorded. Questions are not approvals.
  get approval() {
    return this.#asked !== undefined;
  }
  // When the oldest open request was made.
  get approvalAt() {
    return this.#asked;
  }
  get #asked() {
    const open = (id) => this.#jobs.has(id) || (this.#calls.has(id) && !this.#settled.has(id));
    let first;
    for (const [id, { owner, at }] of this.#approvals)
      if ((open(id) || open(owner)) && !(first <= at)) first = at;
    return first;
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
  // Driver callbacks are not tool calls. Do not start a new turn or count a
  // second tool result. Never spread a log record into a worker snapshot.
  #driverEvent(data, at) {
    const { id, action, phase } = data ?? {};
    if (typeof id !== 'string' || !/^[0-9a-f]{16}$/.test(id) || !driverActions.has(action)) return;
    if (phase === 'running') {
      this.#traceStart({ id, path: 'driver', action, client: 'plugin', phase, at, startedAt: at }, { until: at + driverTimeout });
      this.#driver ??= new Map();
      if (this.#driver.size >= keepReads) this.#driver.delete(this.#driver.keys().next().value);
      this.#driver.set(id, { id, path: 'driver', action, phase, at });
      return;
    }
    const traced = this.#traced.get(id)?.row;
    if (traced?.action === action && at >= traced.at && ['success', 'failed'].includes(phase)) this.#traceEnd(id, phase, at);
    const start = this.#driver?.get(id);
    if (!start || start.action !== action || at < start.at || !['success', 'failed'].includes(phase)) return;
    this.#driver.delete(id);
    this.#rememberRead({ ...start, startedAt: start.at, phase, at });
  }
  // An unconfirmed or abandoned operation never generates a successful return.
  oracleReads(now = 0, running = true) {
    const rows = this.#reads.map(entry => entry.op);
    if (this.#driver && !this.#closed)
      for (const op of this.#driver.values()) if (now < op.at + driverTimeout) rows.push(op);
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
    if (this.#driver)
      for (const { at } of this.#driver.values()) if (at + driverTimeout > now) next = Math.min(next, at + driverTimeout);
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
    if (!this.#approvals.has(id)) this.#traceRead(read);
  }
  #timeRead(read, at) {
    read.since = at;
    read.until = at + read.seconds * 1000 + killGrace;
  }
  #endRead(toolCallId, call, result, at) {
    const { read } = call;
    call.read = undefined;
    if (!read?.id) return;
    // A call that ended while awaiting permission never ran.
    if (this.#approvals.has(toolCallId)) return this.#traceEnd(read.id, 'unknown', at, { reason: 'refused' });
    const phase = oracleOutcome(read, result);
    if (this.trace) this.#traceEnd(read.id, phase ?? 'unknown', at, oracleResponse(read, result, phase));
    if (!phase) return;
    this.#rememberRead({ id: read.id, path: read.path, phase, at, startedAt: read.since });
  }
  // Oracle Vector Agent worked on a tool result. The log says so once Oracle was asked for
  // the session's totals, and only valid totals show that it answered.
  #shaped(data, at) {
    if (!this.session || data?.session !== this.session) return;
    const id = createHash('sha256').update(JSON.stringify([this.session, data.callId, at])).digest('hex').slice(0, 16);
    const answered = Number.isFinite(data.reduction) && data.reduction > 0 && data.reduction <= 100;
    const row = { id, path: 'vector', action: 'shape', phase: answered ? 'success' : 'unknown', at };
    this.#rememberRead({ ...row, startedAt: at }, data.callId);
    // The log doesn't tell when that work began.
    this.trace?.({ ...row, client: 'plugin', ...(!answered && { reason: 'unconfirmed' }) }, data.callId);
  }
  #traceStart(row, op) {
    if (!this.trace) return;
    this.#traced.set(row.id, { row, op });
    this.trace(row);
  }
  #traceRead(read) {
    const { id, path, client, request, since: at } = read;
    this.#traceStart(
      { id, path, action: 'query', client, tool: path === 'mcp' ? 'mcp' : 'bash', phase: 'running', at, startedAt: at, ...request },
      read,
    );
  }
  #traceEnd(id, phase, at, facts) {
    const open = this.#traced.get(id);
    if (!open) return;
    this.#traced.delete(id);
    this.trace({ ...open.row, phase, at, ...facts });
  }
  // Nothing more may be heard of an operation, but its outcome would still count.
  #traceLapse(open, at, reason) {
    if (open.lapsed) return;
    open.lapsed = true;
    this.trace({ ...open.row, phase: 'unknown', at, reason });
  }
  // Calls whose turn or session ended no longer get a result here.
  #dropTraces(at) {
    const followed = new Set();
    for (const calls of [this.#calls, this.#jobs]) for (const { read } of calls.values()) if (read?.id) followed.add(read.id);
    for (const [id, open] of this.#traced) {
      const inline = open.row.client !== 'plugin';
      if (inline ? followed.has(id) : !this.#closed) continue;
      this.#traceLapse(open, at, 'ended');
      if (inline) this.#traced.delete(id);
    }
  }
  // Gives up on operations whose time limit has passed. The log doesn't say when
  // they ended, so the time of such a row stays that of the start.
  lapse(now) {
    for (const open of this.#traced.values()) if (now >= open.op.until) this.#traceLapse(open, open.row.at, 'no-answer');
  }
  // Only after the delivered result matches the reduction. Keep call IDs out of snapshots.
  // `category` is one of the words of categories.mjs.
  measured(callId, savedTokens, category) {
    const entry = this.#reads.findLast(e => e.callId === callId);
    if (entry) Object.assign(entry.op, { savedTokens, category });
  }
  #rememberRead(op, callId) {
    this.#reads.push({ op, callId });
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
    this.tell?.(event, call);
    this.events.push(event);
    if (this.events.length > keep) this.events.shift();
    return event;
  }
  #cue(call, { content, details } = {}, outcome, at, report) {
    const exit = details?.exitCode ?? details?.trace?.status;
    const nonzero = Number.isInteger(exit) && exit !== 0;
    if (outcome === 'failed' || nonzero) {
      // A command that was refused or never started did not fail by itself.
      if (call.key && (nonzero || details?.timedOut)) {
        const count = (this.#failures.get(call.key) ?? 0) + 1;
        this.#failures.set(call.key, count);
        this.#failing = { key: call.key, count, at };
        if (this.#failures.size > keepFailures) this.#failures.delete(this.#failures.keys().next().value);
      }
      return report?.outcome === 'failed' ? 'test-failed' : undefined;
    }
    // A test command that exits zero may have run no tests.
    if (outcome !== 'tests-passed' && (outcome !== 'ok' || call.test)) return;
    const retried = this.#failures.delete(call.key);
    if (retried && this.#failing?.key === call.key) this.#failing = undefined;
    if (call.proof && texts(content).some((text) => call.proof.test(text))) return 'commit';
    if (retried) return 'retry-ok';
    if (call.tool === 'read' && texts(content).reduce((sum, text) => sum + text.length, 0) >= largeRead)
      return 'large-read';
    if (confirmsEdit(call.tool, details, call.target)) return 'edit';
  }
  // What a finished call accomplished, if its result establishes it. A verified
  // test run counts whether it passed or not; anything else only if it worked.
  #artifact(call, { content, details, isError } = {}, outcome, report, cue) {
    if (report) return 'test';
    const exit = details?.exitCode ?? details?.trace?.status;
    if (outcome !== 'ok' || isError || details?.service || (Number.isInteger(exit) && exit !== 0)) return;
    // Another runtime may itself report what Git did.
    const { gitOperation: git } = details ?? {};
    if (git?.pr?.action === 'created') return 'pr';
    if (git?.push) return 'push';
    const shell = call.work && shellOutcome(call.work, texts(content).join('\n'), cue === 'commit');
    if (shell && !['read', 'search', 'network'].includes(shell)) return shell;
    if (cue === 'commit' && call.tool !== 'bash') return 'commit';
    if (confirmsEdit(call.tool, details, call.target)) return createdOnly(call.tool, details) ? 'create' : 'edit';
    if (shell) return shell;
    if (call.tool === 'web_search' || call.web) return 'research';
    if (call.tool === 'read') return 'read';
    if (searches.has(call.tool)) return 'search';
    // A review agent hands in its findings by yielding.
    if (call.tool === 'yield' && this.role === 'reviewer' && details?.status === 'success' && !details.type) return 'review';
  }
  #request(data, at) {
    const id = data?.toolCallId;
    if (!id) return;
    this.#approvals.set(id, { owner: data.parentToolCallId ?? id, at });
    // A call may be logged as started before the user is asked about it.
    const open = this.#traced.get((this.#calls.get(id) ?? this.#jobs.get(id))?.read?.id);
    if (open) this.#traceLapse(open, at, 'approval');
  }
  // A permitted command starts only now; a refused one never does.
  #resolve(data, at) {
    const id = data?.toolCallId;
    if (!this.#approvals.delete(id)) return;
    const call = this.#calls.get(id) ?? this.#jobs.get(id);
    if (!call?.read) return;
    if (data.approved !== true) {
      this.#traceEnd(call.read.id, 'unknown', at, { reason: 'refused' });
      call.read = undefined;
    } else if (call.read.id) {
      this.#timeRead(call.read, at);
      this.#traceRead(call.read);
    }
  }
  #clear() {
    this.#calls.clear();
    for (const [id, { owner }] of this.#approvals)
      if (!this.#jobs.has(id) && !this.#jobs.has(owner)) this.#approvals.delete(id);
  }
  #end(state, at) {
    this.#clear();
    this.#driver?.clear();
    this.#failing = undefined;
    this.#idle = true;
    if (this.state === state) return;
    this.#show(state, at);
    this.#log(state, at);
  }
  #wake(at) {
    this.#clear();
    this.#idle = this.#closed = this.#yielded = false;
    this.#failing = undefined;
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
  // `targets` names the agents a call waits for, where a runtime records them.
  #call(id, asked, name, intent, args, targets, abridged) {
    const test = isTest(name, args);
    // Writing to an internal address sends a message or controls a job.
    const edits = name !== 'write' || !/^(?:agent|proc|mcp):/.test(args?.path);
    const read = oracleRead(name, args);
    return {
      id,
      asked, // When the agent made this call
      same: this.tell && sameCall(name, args, abridged),
      tool: toolName(name),
      // The agent's own words may name the host, schema or data.
      intent: read ? 'Reading Oracle AI Database' : cleanIntent(intent),
      read,
      test,
      key: commandKey(name, args),
      proof: commitProof(name, args),
      target: name === 'write' ? args?.path : undefined,
      work: name === 'bash' && !args?.name ? shellWork(args?.command) : undefined,
      web: isWeb(name, args),
      targets,
      agents: undefined, // Those a background task has not finished with
      started: 0,
      state: test ? 'checking' : edits && Object.hasOwn(kinds, name) ? kinds[name] : 'working',
    };
  }

  #assistant(message, at) {
    const { stopReason, content } = message;
    this.anchored = true;
    this.#answered(message);
    this.#spend(message);
    // Another runtime may log one reply in parts, which repeat its open calls.
    const open = this.#calls;
    this.#calls = new Map();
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
      if (c.type === 'toolCall' && c.id)
        this.#calls.set(c.id, open.get(c.id) ?? this.#call(c.id, at, c.name, c.intent, c.arguments, c.targets, 'input' in c));
    this.#idle = false;
    if (this.#busy(at)) return;
    if (stopReason === 'length') return this.#end('stopped', at);
    if (stopReason !== 'stop') return this.#show('thinking', at);
    this.#idle = true;
    // Jobs a subagent leaves running pass to its parent, so its turn is over.
    if (this.role !== 'lead') this.#jobs.clear();
    this.#waitingAt = at;
    if (this.#jobs.size) this.#show('waiting', at, [...this.#jobs.values()].at(-1));
    else this.#end('finished', at);
  }

  #start(data, at) {
    if (!data?.toolCallId || this.#closed) return;
    let call = this.#calls.get(data.toolCallId);
    if (!call) this.#calls.set(data.toolCallId, (call = this.#call(data.toolCallId, at, data.toolName, data.intent, data.args)));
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
    const call = this.#calls.get(toolCallId) ?? this.#call(toolCallId, at, message.toolName);
    const expected = this.#calls.delete(toolCallId);
    // The start alone does not prove that an agent was created.
    if (call.tool === 'task' && spawned(details)) {
      call.delegated = true;
      if (call.event) call.event.cue = 'delegate';
    }
    if (details?.async?.state === 'running') {
      if (call.read?.id && details.timeoutSeconds > 0) {
        call.read.seconds = details.timeoutSeconds;
        this.#timeRead(call.read, call.read.since);
      }
      // The call has returned although its work goes on, so no event is logged.
      if (call.delegated) {
        call.delegated = false;
        this.tell?.({ at, tool: call.tool, outcome: 'ok', cue: 'delegate' }, call);
      }
      call.agents = new Set(startedAgents(details));
      call.targets = undefined;
      if (!this.#settled.delete(toolCallId)) this.#jobs.set(toolCallId, call);
    } else {
      if (call.tool === 'wait') this.#settle(details?.jobs);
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
      const cue = cancelled ? undefined : this.#cue(call, message, outcome, at, report);
      const artifact = this.#artifact(call, message, outcome, report, cue);
      const event = this.#log(outcome, at, call, call.state, cue);
      if (artifact) event.artifact = artifact;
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
    const call = this.#jobs.get(id) ?? this.#calls.get(id) ?? this.#call(id, at, data?.toolName);
    if (!this.#jobs.delete(id) && id) this.#settled.add(id);
    this.#endRead(id, call, data?.result, at);
    const state = data?.result?.details?.async?.state;
    const outcome =
      state === 'cancelled' ? 'unknown' : failed(data?.result) ? 'failed' : state === 'completed' ? 'ok' : 'unknown';
    const cue = state === 'cancelled' ? undefined : this.#cue(call, data?.result, outcome, at);
    const event = this.#log(outcome, at, call, call.state, cue);
    // An independent job that is known to have ended well is itself a result.
    if (outcome === 'ok') event.artifact = this.#artifact(call, data.result, outcome, undefined, cue) ?? 'job';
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
