import { watch, readdirSync, lstatSync, openSync, readSync, closeSync, fstatSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { relative, basename, dirname, join, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { Signals } from './signals.mjs';
import { Postmarks, attachPostmarks } from './postmarks.mjs';
import { Actions } from './result-tokens.mjs';
import { readsBack, savedAs } from './journal.mjs';
import { categoryOf } from './categories.mjs';

export const idFor = (file) => createHash('sha256').update(file).digest('hex').slice(0, 16);
const quietAfter = 120_000;
const expireAfter = 30 * 60_000;
const departure = 14_000;
const tailSize = 4 << 20,
  headStep = 256 << 10,
  headLimit = 4 << 20;

export function identity(root, file) {
  const parts = relative(root, file).split(sep);
  const child = parts.length > 2;
  const project = parts[0].replace(/^-(personal-|work-)?/, '') || 'OMP';
  return {
    id: idFor(file),
    project,
    name: child ? basename(file, '.jsonl') : project,
    parent: child ? idFor(dirname(file) + '.jsonl') : null,
  };
}

// The ID of the main session at the root of a session's team.
const treeOf = (root, file) => idFor(join(root, ...relative(root, file).split(sep).slice(0, 2)).replace(/(?:\.jsonl)?$/, '.jsonl'));

// OMP names a project's folder after its path, so the same project gets the
// same name whichever runtime works in it.
export function projectOf(cwd) {
  const inside = relative(homedir(), cwd),
    path = inside.startsWith('..') ? cwd : inside;
  return path.split(sep).filter(Boolean).join('-').replace(/^(personal|work)-/, '') || 'home';
}
// OMP's own logs. runtimes.mjs describes what every source provides.
const ompLogs = (root) => ({
  root,
  ignores: new Set(['local', 'blobs']),
  holds: (file) => file.endsWith('.jsonl') && basename(file) !== 'changes.jsonl',
  open: (file) => ({ who: identity(root, file) }),
});

function slice(fd, start, end) {
  const bytes = Buffer.allocUnsafe(end - start);
  let length = 0;
  while (length < bytes.length) {
    const read = readSync(fd, bytes, length, bytes.length - length, start + length);
    if (!read) break;
    length += read;
  }
  return bytes.subarray(0, length);
}
// Visits complete lines until visit returns true. Returns the bytes consumed;
// an unfinished JSONL line belongs to the next read.
function eachRecord(bytes, visit) {
  let start = 0;
  for (let end; (end = bytes.indexOf(10, start)) !== -1; start = end + 1) {
    let record;
    try {
      record = JSON.parse(bytes.toString('utf8', start, end));
    } catch {
      continue; /* skip damaged lines */
    }
    if (visit(record)) return end + 1;
  }
  return start;
}

// Visits a log's first records until visit returns true.
export function readHead(file, visit) {
  const fd = openSync(file, 'r');
  try {
    const { size } = fstatSync(fd);
    for (let span = headStep, done = false; !done; span *= 2) {
      eachRecord(slice(fd, 0, Math.min(span, size)), (record) => (done = !!visit(record)));
      if (span >= size || span >= headLimit) return;
    }
  } finally {
    closeSync(fd);
  }
}

// Replaces the names of awaited agents with worker IDs. A name counts only
// within its own team, so an agent who isn't in the office is left out.
// `note` is told of each worker, whom it waits for and by which name.
export function attachWaits(workers, note) {
  if (!workers.some((worker) => worker.waits)) {
    for (const worker of workers) delete worker.aliases;
    return;
  }
  const byId = new Map(workers.map((worker) => [worker.id, worker])),
    roster = new Map();
  const homes = workers.map((worker) => {
    while (byId.has(worker.parent)) worker = byId.get(worker.parent);
    return worker.parent ?? worker.id;
  });
  workers.forEach((worker, i) => {
    for (const name of new Set(worker.aliases ?? (worker.parent ? [worker.name] : []))) {
      const seat = `${homes[i]}/${name}`;
      roster.set(seat, roster.has(seat) ? null : worker.id);
    }
    delete worker.aliases;
  });
  workers.forEach((worker, i) => {
    const ids = new Set();
    for (const name of worker.waits ?? []) {
      const id = roster.get(`${homes[i]}/${name}`);
      if (!id || id === worker.id) continue;
      ids.add(id);
      note?.(worker, id, name);
    }
    delete worker.waits;
    if (ids.size) worker.waitingFor = [...ids];
  });
}

// What a token of new input cost in one reply, and one the conversation already held.
function inputRates({ cost, ...usage }) {
  const rate = (key) => (cost[key] > 0 && cost[key] <= cost.total && usage[key] > 0 ? cost[key] / usage[key] : 0);
  const fresh = rate('cacheWrite') || rate('input');
  return { fresh, held: usage.cacheRead > 0 ? rate('cacheRead') : fresh };
}

let tickets = 0; // Given to results that may prove shorter, one each in this process

// A background tool's first result is a launch acknowledgement. Its job,
// not that acknowledgement, can carry a shortened result.
function delivered(record) {
  if (record?.type === 'message') return record.message;
  if (record?.type !== 'custom' || record.customType !== 'job_result' || record.derived) return;
  const { toolCallId, toolName, result } = record.data ?? {};
  if (result) return { ...result, role: 'toolResult', toolCallId, toolName,
    isError: result.isError ?? result.details?.async?.state !== 'completed' };
}

// Include unchanged tool results on both sides. Only a delivered local artifact
// can earn savings; a failed rewrite leaves the original in the journal.
// The model is sent the whole conversation for every reply, so a result keeps saving
// until a compaction: at the price of new input first, then at that of reading the cache.
// Whatever a read of the original brought back is held at the same prices.
class TaskStats {
  chars = 0;
  charsSaved = 0;
  cost = 0;
  avoided = 0;
  reread = 0; // The part of `avoided` that replies after the first one saved
  returned = 0; // What originals that were read back cost, a part of `cost`
  unpriced = 0;
  originals = new Map();
  receipts = new Map(); // Call ID -> a receipt whose original size isn't known yet
  held = []; // Receipts and reads of originals in the conversation
  files = new Map(); // Saved original -> its receipt
  reads = new Map(); // Outstanding call -> the receipt whose original it reads
  calls = new Map(); // The calls of the latest reply that have no result yet
  jobs = new Map(); // Background calls retain a category and receipt, not their arguments
  byCategory = {}; // Kind of work -> tokens saved, whatever was read back later
  // `tell` hears of a receipt once its original is known, and of each read of that original.
  constructor(ledger, tell) {
    this.ledger = ledger;
    this.tell = tell;
  }

  // `tokens` were saved, of `whole` where the plugin recorded that. Returns what match() does.
  original(id, chars, tokens, whole) {
    if (!id || !Number.isSafeInteger(chars) || chars <= 0 || !Number.isSafeInteger(tokens) || tokens < 0) return;
    this.originals.set(id, { chars, tokens, whole: Number.isSafeInteger(whole) && whole >= tokens ? whole : undefined });
    return this.match(id);
  }

  // Returns the ticket of a result now known to be shorter, and the tokens it saved.
  match(id) {
    const receipt = this.receipts.get(id), original = this.originals.get(id);
    if (!receipt || !original) return;
    this.receipts.delete(id);
    this.originals.delete(id);
    if (original.chars <= receipt.chars) return;
    this.charsSaved += original.chars - receipt.chars;
    receipt.tokens = original.tokens;
    receipt.original = original;
    // The plugin knows how long a token is; older versions took four characters.
    receipt.size = original.whole ? original.chars / original.whole : 4;
    // A size that was looked up later makes up for the replies since.
    const avoided = (receipt.first + receipt.later) * original.tokens;
    this.avoided += avoided;
    this.reread += receipt.later * original.tokens;
    const { category } = receipt;
    if (original.tokens > 0) this.byCategory[category] = (this.byCategory[category] ?? 0) + original.tokens;
    if (receipt.unpriced) this.unpriced++;
    let returned = 0;
    for (const read of receipt.reads) returned += (read.first + read.later) * read.chars / receipt.size;
    this.returned += returned;
    if (receipt.event) this.ledger.shorten(receipt.event, { saved: original.tokens, tokens: original.whole, size: receipt.size, avoided, returned, category });
    this.tell?.(receipt);
    if (original.tokens > 0) return { ticket: receipt.ticket, saved: original.tokens, category,
      ...(original.whole && { delivered: original.whole - original.tokens }) };
  }

  // One reply was asked for with every held receipt in place of its original.
  sent(usage) {
    const { fresh, held } = usage.cost?.total > 0 ? inputRates(usage) : { fresh: 0, held: 0 };
    let first = 0,
      later = 0,
      returned = 0,
      unpriced = 0;
    for (const item of this.held) {
      const { tokens = 0, of, sent } = item,
        rate = sent ? held : fresh;
      if (sent) item.later += rate;
      else {
        item.sent = true;
        item.first = rate;
        item.unpriced = !rate;
      }
      // A read counts only once Oracle is known to have shortened that original.
      if (of) returned += of.size ? (rate * item.chars) / of.size : 0;
      else if (sent) later += rate * tokens;
      else {
        first += rate * tokens;
        if (!rate && tokens) unpriced++;
      }
    }
    this.avoided += first + later;
    this.reread += later;
    this.returned += returned;
    this.unpriced += unpriced;
    this.ledger?.spare({ avoided: first + later, returned, unpriced });
  }
  compacted() {
    this.held = [];
  }

  // `action` is what result-tokens.mjs knows of the action this message ended. It gets
  // the ticket of its result. Returns what match() does.
  message({ role, usage, content, toolCallId, toolName, isError, details }, at, action) {
    if (role === 'assistant') {
      if (Number.isFinite(usage?.cost?.total) && usage.cost.total > 0) this.cost += usage.cost.total;
      // A request that failed or was stopped early reports no input.
      if (usage?.input > 0 || usage?.cacheRead > 0 || usage?.cacheWrite > 0) this.sent(usage);
      this.reads.clear();
      this.calls.clear();
      for (const part of Array.isArray(content) ? content : []) {
        if (part?.type !== 'toolCall') continue;
        this.calls.set(part.id, part);
        const receipt = this.files.get(readsBack(part));
        if (receipt) this.reads.set(part.id, receipt);
      }
      return;
    }
    if (role !== 'toolResult') return;
    let chars = 0, artifact;
    const count = text => {
      if (typeof text !== 'string') return;
      // OVA's originalChars is the extension's JavaScript string length.
      chars += text.length;
      if (text.includes('\nFull output: local://')) artifact = text;
    };
    if (Array.isArray(content)) for (const part of content) count(typeof part === 'string' ? part : part?.text);
    else count(content);
    this.chars += chars;
    const call = this.calls.get(toolCallId);
    this.calls.delete(toolCallId);
    if (details?.async?.state === 'running') {
      if (call) this.jobs.set(toolCallId, { name: call.name, category: categoryOf(call.name, call.arguments), read: this.reads.get(toolCallId) });
      return;
    }
    const job = this.jobs.get(toolCallId);
    if (job) this.jobs.delete(toolCallId);
    const of = !isError && (job?.read ?? this.reads.get(toolCallId));
    if (of) {
      const read = { of, at, chars, first: 0, later: 0 };
      of.reads.push(read);
      this.held.push(read);
      if (of.original) this.tell?.(of);
    } else if (artifact && toolCallId) {
      const tool = toolName ?? job?.name ?? call?.name;
      const receipt = { id: toolCallId, ticket: ++tickets, tool, category: job?.category ?? categoryOf(tool, call?.arguments),
        at, chars, first: 0, later: 0, reads: [],
        event: this.ledger?.receipt(toolCallId, artifact) };
      if (action) action.ticket = receipt.ticket;
      this.files.set(savedAs(artifact), receipt);
      this.receipts.set(toolCallId, receipt);
      this.held.push(receipt);
      return this.match(toolCallId);
    }
  }
}

// A session can take one task after another, so each is measured from where the last
// one ended. Shares alone leave the server; what a worker consumed does not.
const measured = ['saved', 'toolInput', 'chars', 'charsSaved', 'cost', 'avoided', 'returned'];
const tally = (counted) => ({
  ...Object.fromEntries(measured.map((key) => [key, counted[key] ?? 0])),
  byCategory: { ...counted.byCategory },
});
// What each category gained since `before`, or nothing if none did.
function gained(now, before) {
  const more = Object.entries(now ?? {}).map(([key, tokens]) => [key, tokens - (before?.[key] ?? 0)]).filter(([, tokens]) => tokens > 0);
  return more.length ? Object.fromEntries(more) : undefined;
}
function taskSavings(counted, done, at) {
  if (!done) {
    if (counted.end) counted.mark = counted.end;
    counted.end = undefined;
    return;
  }
  counted.end = tally(counted);
  const spent = (key) => counted.end[key] - (counted.mark[key] ?? 0);
  const share = (saved, whole) => (whole > 0 ? Number(((100 * saved) / whole).toPrecision(4)) : undefined);
  const tokens = share(spent('saved'), spent('toolInput')),
    chars = share(spent('charsSaved'), spent('chars') + spent('charsSaved')),
    net = spent('avoided') - spent('returned'),
    cost = net < 0 ? undefined : share(net, spent('cost') + net),
    byCategory = gained(counted.end.byCategory, counted.mark.byCategory);
  if (tokens > 0 || chars > 0 || cost > 0) return { at, tokens, chars, cost, byCategory };
}

// The tools whose results Oracle Vector Agent shortens. An MCP tool's name could say more.
const shapedTool = (name) => (name === 'bash' || name === 'read' ? name : /^mcp__/.test(name) ? 'mcp' : 'other');

// Follows one append-only session. The bytes before the offset reveal a file
// that was replaced or rewritten in place.
class Session {
  offset = 0;
  mark = Buffer.alloc(0);
  ino;
  size;
  mtimeMs;
  linked = false;
  shortened = []; // Results found to be shortened by lines that are news.
  traces; // Rows about Oracle operations not passed on yet, if anyone wants them
  tracedUntil = 0; // Rows up to this time were passed on before the session was dropped.
  shapes = new Map(); // Call ID -> the row about its shortened result
  leftAt = 0; // When an open main session closed its link.
  // `tree` is the ID of the main session it belongs to.
  constructor(file, { who, translator }, journal, tree) {
    this.file = file;
    this.who = who;
    this.translator = translator;
    this.journal = journal;
    this.tree = tree;
    this.signals = new Signals(!who.parent);
  }

  trace(row, callId) {
    // A session can begin with a copy of another's records.
    if (row.at < this.createdAt) return;
    if (callId) this.shapes.set(callId, row);
    if (row.at > this.tracedUntil) this.traces.push(row);
  }
  // Sizes count only for the very result that the agent was given.
  traceShape({ id, tool, category, at, chars, tokens, size, original, reads, event }) {
    const row = this.shapes.get(id);
    if (!row || Math.max(row.at, at, reads.at(-1)?.at ?? 0) <= this.tracedUntil) return;
    const sum = (value) => reads.reduce((total, read) => total + value(read), 0);
    this.traces.push({
      ...row,
      tool: shapedTool(tool),
      category,
      originalChars: original.chars,
      deliveredChars: chars,
      ...(original.whole && { originalTokens: original.whole }),
      savedTokens: tokens,
      ...(at && { deliveredAt: at }),
      ...(event && { ref: event.ref }),
      ...(reads.length && {
        readBacks: reads.length,
        returnedChars: sum((read) => read.chars),
        returnedTokens: sum((read) => Math.ceil(read.chars / size)),
      }),
    });
  }
  stats() {
    return new TaskStats(this.ledger, receipt => {
      this.signals.measured(receipt.id, receipt.tokens, receipt.category);
      if (this.traces) this.traceShape(receipt);
    });
  }

  // Returns the records that ended an action, each with that `action`. A session
  // read anew has only those logged after `since`, so that its history isn't kept.
  read(since = Infinity) {
    const fd = openSync(this.file, 'r');
    try {
      const { ino, size, mtimeMs } = fstatSync(fd);
      const from = this.offset - this.mark.length;
      let bytes;
      if (this.ino === ino && size >= this.offset) {
        bytes = slice(fd, from, size);
        if (!bytes.subarray(0, this.mark.length).equals(this.mark)) bytes = undefined;
      }
      const added = bytes ? this.advance(bytes, from, this.mark.length, 0) : this.open(fd, size, since);
      this.ledger?.flush();
      this.ino = ino;
      this.size = size;
      this.mtimeMs = mtimeMs;
      return added;
    } finally {
      closeSync(fd);
    }
  }
  advance(bytes, from, skip, since) {
    const results = [];
    const take = (record) => {
      if (record?.type === 'session') this.header(record);
      this.signals.push(record);
      this.marks.push(record);
      const action = this.actions.push(record);
      let at, event;
      if (action) {
        at = Date.parse(record.timestamp);
        event = this.signals.events.findLast(e => e.at === at && e.tool && e.outcome !== 'start' && e.outcome !== 'input');
        // Keep durationMs for matching logged start/result pairs. Batches can
        // share a timestamp even though each tool reports a different wall time.
        if (event && action.elapsedMs !== undefined && action.elapsedMs !== event.durationMs) event.elapsedMs = action.elapsedMs;
      }
      const message = delivered(record);
      if (record) this.ledger?.push(record, action, message);
      let pair;
      if (message) pair = this.task?.message(message, Date.parse(record.timestamp), action);
      if (record?.type === 'compaction') this.task?.compacted();
      if (record?.type === 'custom' && record.customType === 'after-hours:vector-reduction' &&
          this.sessionId && record.data?.session === this.sessionId) {
        const { reduction: value, saved, callId, originalChars, savedTokens, originalTokens } = record.data;
        if (originalChars) pair = this.task?.original(callId, originalChars, savedTokens, originalTokens);
        if (!Number.isFinite(value) || value <= 0 || value > 100) this.vector = undefined;
        else {
          // The plugin logs the unrounded ratio: 100 * saved / original tool tokens.
          const toolInput = Number.isSafeInteger(saved) && saved > 0 ? Math.round(100 * saved / value) : undefined;
          this.vector = Number.isSafeInteger(toolInput)
            ? { reduction: value, saved, toolInput, legacy: !callId }
            : { ...this.vector, reduction: value, partial: true, retryAt: 0 };
        }
      }
      if (pair && Date.parse(record.timestamp) > since) this.shortened.push(pair);
      if (action && at > since) results.push({ ...record, action, event });
    };
    const end =
      skip +
      eachRecord(bytes.subarray(skip), (record) => {
        if (this.translate) this.translate(record).forEach(take);
        else take(record);
      });
    this.offset = from + end;
    this.mark = Buffer.from(bytes.subarray(Math.max(0, end - 64), end));
    return results;
  }
  // Long histories start near the end, widened until a whole turn is visible.
  open(fd, size, since) {
    // A log that was rewritten may no longer tell how these ended.
    this.signals.lapse(Infinity);
    const waiting = this.traces?.length;
    for (let span = tailSize; ; span *= 4) {
      const from = Math.max(0, size - span),
        bytes = slice(fd, from, size);
      this.signals = new Signals(!this.who.parent);
      this.signals.partial = from > 0;
      if (this.traces) {
        this.signals.trace = (row, callId) => this.trace(row, callId);
        this.traces.length = waiting;
        this.shapes.clear();
      }
      this.createdAt = undefined;
      this.shortened = [];
      this.sessionId = this.vector = this.task = undefined;
      this.scope?.ids.delete(this.who.id);
      this.marks = new Postmarks(this.who);
      this.actions = new Actions();
      this.ledger = this.journal?.ledger(this.who, this.tree, this.signals, this.marks);
      this.translate = this.translator?.();
      // A translator states what the header holds by itself.
      if (from && !this.translate) this.assign(fd, size);
      const results = this.advance(bytes, from, from ? bytes.indexOf(10) + 1 : 0, since);
      if (!from || this.signals.anchored) return results;
    }
  }
  header(record) {
    this.createdAt = Date.parse(record.timestamp);
    this.ledger?.header(record.cwd, this.createdAt);
    this.sessionId = this.signals.session = record.id;
    this.vector = this.task = undefined;
    if (!this.scope) {
      if (!this.translator) this.task = this.stats();
      return;
    }
    this.scope.ids.delete(this.who.id);
    // Session directory names are lossy; match the actual checkout, including symlinks.
    if (typeof record.cwd !== 'string' || !record.cwd.startsWith('/')) return;
    try {
      if (realpathSync(record.cwd) === this.scope.path) {
        this.scope.ids.add(this.who.id);
        this.task = this.stats();
      }
    } catch { /* Missing or inaccessible working directories stay out of scope. */ }
  }
  // A tail read still needs the working directory and agent type from the header.
  assign(fd, size) {
    for (let span = headStep; span <= headLimit; span *= 2) {
      let found = false;
      eachRecord(slice(fd, 0, Math.min(span, size)), (record) => {
        if (record?.type === 'session') this.header(record);
        if (record?.type === 'session' || record?.type === 'session_init') this.marks.push(record);
        if (record?.type === 'session_init') this.signals.assign(record.agent);
        return (found = record?.type === 'session_init' || record?.type === 'message');
      });
      if (found || span >= size) return;
    }
  }
}

// linked() returns the IDs of sessions known to be open. An open main session
// stays in the office between turns, however long it has been idle.
// onResult(id, record) is told of each action that ends from now on, once.
// `record.action` is what result-tokens.mjs knows of it, raw text included.
// `sources` are the logs of other runtimes, as runtimeSources() returns them.
// `tally` keeps what Oracle saved each day. `shortened(id, { ticket, saved, category })` hears of
// every tool result that Oracle Vector Agent made shorter, once it was delivered, with the tokens
// saved and the kind of work it came from. onResult() gets the same ticket as `record.action.ticket`, before or after.
// `journal` takes in everything that is read, as createJournal() returns it.
// `traffic(row)` hears of each step of every Oracle operation the sessions record, also of
// those from before the office opened. A row is complete and replaces the one before it with
// the same `worker` and `id`. It holds only fixed words, sizes, times and digests.
export function watchOffice(root, publish, linked = () => [], onResult, { sources: others = [], presence = new Map(), scope, savings, tally: daily, shortened, journal, traffic } = {}) {
  const files = new Map(), // Path -> Session
    dirs = new Map(), // Path -> its listener
    pending = new Map(), // Path -> the source it belongs to
    past = new Map(); // Last read and counters for a session no longer followed
  // A viewer can mark a starting point in this cumulative stream. Live totals
  // alone would lose tokens on departure and count a returning worker twice.
  const counter = { since: Date.now(), input: 0, output: 0, saved: 0, toolInput: 0,
    chars: 0, charsSaved: 0, cost: 0, avoided: 0, reread: 0, returned: 0, unpriced: 0 };
  const sources = [ompLogs(root), ...others];
  let began = Infinity, // Once the office has opened, when it did
    previous,
    timer,
    available = false,
    links = new Set(linked());
  const open = (who) => !who.parent && links.has(who.id);
  // A session that was idle before its link opened may have been skipped as old.
  function relink() {
    const before = links;
    links = new Set(linked());
    for (const [id, lease] of presence) {
      if (lease.until <= Date.now()) presence.delete(id);
      else links.add(id);
    }
    const added = [...links].filter((id) => !before.has(id));
    if (!added.length) return;
    const known = new Set(Array.from(files.values(), ({ who }) => who.id));
    if (added.some((id) => !known.has(id))) enqueue(root, sources[0]);
  }
  function deliver({ who, traces }) {
    if (traces) for (const row of traces.splice(0)) traffic({ ...row, worker: who.id });
  }
  function forget(file) {
    const session = files.get(file);
    if (session) {
      session.signals.lapse(Infinity);
      deliver(session);
      past.set(file, { at: Date.now(), counted: session.counted });
      files.delete(file);
    }
  }
  // A session is credited whenever its log is read, whether or not it is on show. Sizes
  // still being looked up are credited once they are known.
  function credit({ who, signals, vector, task, createdAt, mtimeMs }) {
    if (!daily || !(task || vector)) return;
    if (savings && (vector?.retryAt !== undefined || (vector?.legacy && task?.receipts.size))) return;
    const seen = !scope || scope.ids.has(who.id) ? vector : undefined;
    daily.observe(who.id, { created: createdAt, at: Math.min(Date.now(), signals.at || mtimeMs), partial: signals.partial,
      counted: { ...task, saved: seen?.saved, toolInput: seen?.toolInput } });
  }
  function emit() {
    relink();
    const workers = [],
      now = Date.now(),
      kin = new Map(),
      byId = new Map(Array.from(files.values(), (session) => [session.who.id, session.who]));
    const totals = { input: 0, output: 0, saved: 0, toolInput: 0, counter };
    // A delegating parent writes nothing while its team works.
    for (const { who, signals } of files.values()) {
      if (!signals.state || signals.done || (now - signals.at > quietAfter && !signals.pending && !signals.approval && signals.state !== 'blocked')) continue;
      for (let up = byId.get(who.parent); up; up = byId.get(up.parent))
        kin.set(up.id, Math.max(kin.get(up.id) ?? 0, signals.at));
    }
    for (const [file, session] of files) {
      const { who, signals, mtimeMs } = session;
      signals.lapse(now);
      deliver(session);
      const { role, provider, model, usage, waits, tool, intent, events } = signals;
      const stays = open(who);
      // A lead can be silent (or finish its response) while delegated jobs run.
      // Keep that team together without treating an idle lease as model activity.
      const childAt = kin.get(who.id) ?? 0;
      const supervising = childAt > 0 && now - childAt < expireAfter &&
        (!signals.state || signals.done || (!signals.pending && signals.state !== 'blocked' && now - signals.at > quietAfter));
      const state = supervising ? 'waiting' : signals.state || (session.createdAt || stays ? 'quiet' : '');
      const at = supervising ? childAt : signals.at || session.createdAt || mtimeMs;
      const done = !supervising && signals.done;
      const approval = !done && signals.approval;
      if (session.linked && !stays) session.leftAt = now;
      session.linked = stays;
      const team = state === 'waiting' || state === 'delegating' ? childAt : 0;
      const elapsed = now - Math.max(at, team);
      // Someone whose link just closed still gets the usual time to walk out.
      if (!stays && now - session.leftAt > departure) {
        if (elapsed > expireAfter && now - mtimeMs > expireAfter) {
          forget(file);
          continue;
        }
        if (elapsed > (done ? departure : expireAfter)) continue;
      }
      if (!state) continue;
      // An unanswered question or approval is silent by nature, not quiet. Other calls
      // may never have ended if a crash cut them off, so they count only for so long.
      const quiet = done
        ? stays
        : state !== 'blocked' &&
          !approval &&
          (elapsed > expireAfter || (!signals.pending && !team && state !== 'waiting' && elapsed > quietAfter));
      const worker = { ...who, state: quiet ? 'quiet' : state, at, role, provider, tool, intent, events, approval };
      if (approval) worker.approvalAt = signals.approvalAt;
      // `at` follows the team meanwhile, so it doesn't tell how long the lead has waited.
      if (supervising && signals.at) worker.waitingAt = signals.at;
      if (model) worker.model = model;
      const counted = session.counted ??= { input: 0, output: 0, saved: 0, toolInput: 0 };
      if (usage) {
        worker.usage = usage;
        totals.input += usage.input;
        totals.output += usage.output;
        counter.input += Math.max(0, usage.input - counted.input);
        counter.output += Math.max(0, usage.output - counted.output);
        counted.input = usage.input;
        counted.output = usage.output;
        if (usage.partial) totals.partial = counter.partial = true;
      }
      if (waits && !quiet) worker.waits = waits;
      const active = !quiet && !done && signals.pending;
      if (active) worker.openTools = signals.openTools;
      if (!quiet && !done && signals.retries) worker.retries = signals.retries;
      const oracle = signals.oracleReads(now, active);
      if (oracle) worker.oracle = oracle;
      const { vector, task } = session;
      if (task) {
        for (const key of ['chars', 'charsSaved', 'cost', 'avoided', 'reread', 'returned', 'unpriced']) {
          counter[key] += Math.max(0, task[key] - (counted[key] ?? 0));
          counted[key] = task[key];
        }
        const more = gained(task.byCategory, counted.byCategory);
        if (more) {
          counter.byCategory ??= {};
          for (const [key, tokens] of Object.entries(more)) counter.byCategory[key] = (counter.byCategory[key] ?? 0) + tokens;
        }
        counted.byCategory = { ...task.byCategory };
        if (signals.partial) counter.partialTasks = true;
      }
      if (vector && (!scope || scope.ids.has(who.id))) {
        if (vector.saved) {
          const { saved, toolInput } = vector;
          totals.saved += saved;
          totals.toolInput += toolInput;
          counter.saved += Math.max(0, saved - counted.saved);
          counter.toolInput += Math.max(0, toolInput - counted.toolInput);
          counted.saved = saved;
          counted.toolInput = toolInput;
        }
        if (vector.legacy && task?.receipts.size && vector.retryAt === undefined) {
          vector.legacy = false;
          vector.retryAt = 0;
        }
        if (vector.retryAt !== undefined) {
          if (vector.partial) totals.partialSavings = true;
          totals.pendingDetails = true;
          // Each journal entry owns its lookup, so late results cannot
          // overwrite a newer count. The office clock publishes the result.
          if (savings && now >= vector.retryAt) {
            vector.retryAt = Infinity;
            savings(session.sessionId).then(result => {
              if (result && vector === session.vector) {
                if (vector.partial) {
                  vector.saved = result.saved;
                  vector.toolInput = result.toolInput;
                  vector.partial = false;
                }
                vector.retryAt = undefined;
                for (const [id, chars, tokens] of result.originals ?? [])
                  task?.original(id, chars, tokens);
                session.ledger?.flush();
                deliver(session);
                credit(session);
              } else vector.retryAt = Date.now() + 30_000;
            });
          }
        }
      }
      // The office may open in the middle of a lead's session, whose earlier tasks aren't news.
      counted.mark ??= who.parent ? {} : tally(counted);
      const shares = taskSavings(counted, done, at);
      // A lookup under way can still change them.
      if (shares && state === 'finished' && vector?.retryAt !== Infinity) worker.savings = shares;
      if (signals.checklist) worker.checklist = signals.checklist;
      if (signals.report) worker.report = signals.report;
      if (session.marks.edits.length) worker.edits = session.marks.edits;
      if (session.marks.mail.length) worker.mail = session.marks.mail;
      workers.push(worker);
    }
    // OMP can allocate a filename a turn before it creates the log. The same
    // opaque ID takes over on disk, so the boss keeps their avatar and seat.
    for (const [id, { at }] of presence) if (!byId.has(id)) {
      workers.push({ id, name: 'OMP', project: 'OMP', parent: null, role: 'lead', state: 'quiet', at, events: [] });
    }
    attachPostmarks(workers);
    if (journal) {
      const sessions = new Map(Array.from(files.values(), (session) => [session.who.id, session]));
      for (const { id, mail } of workers) if (mail) sessions.get(id).ledger.mail(mail, now);
      attachWaits(workers, ({ id }, target, name) => {
        const { ledger, signals } = sessions.get(id);
        ledger.wait(target, signals.waitingSince.get(name));
      });
      for (const { ledger } of sessions.values()) ledger.flush();
    } else attachWaits(workers);
    const json = JSON.stringify({ available: available || presence.size > 0, workers, totals });
    if (previous !== json) {
      previous = json;
      publish(json);
    }
  }
  function update(file, source, ancestor = false) {
    if (!source.holds(file)) return;
    let session = files.get(file),
      results;
    try {
      const stat = lstatSync(file, { throwIfNoEntry: false });
      if (!stat?.isFile()) return forget(file);
      if (!session) {
        const stale = Date.now() - stat.mtimeMs > expireAfter;
        const shown = !stale || ancestor || (source === sources[0] && links.size && open(identity(root, file)));
        // Work that ended while the office was closed still counts towards its day.
        const missed = !shown && began === Infinity &&
          (journal?.missed(stat.mtimeMs) || (source === sources[0] && daily?.missed(stat.mtimeMs)));
        if (!shown && !missed) return;
        const opened = source.open(file);
        if (!opened) return; // The log doesn't say yet whose it is.
        session = new Session(file, opened, journal, source === sources[0] ? treeOf(root, file) : opened.who.id);
        if (source === sources[0]) session.scope = scope;
        if (missed) {
          session.read();
          return credit(session);
        }
        if (traffic) session.traces = [];
        // Only what was logged since the office opened, or since this session
        // was last read, is news.
        const prior = past.get(file);
        session.counted = prior?.counted;
        session.tracedUntil = prior?.at ?? 0;
        results = session.read(Math.max(began, prior?.at ?? 0));
        past.delete(file);
      } else if (session.ino === stat.ino && session.size === stat.size && session.mtimeMs === stat.mtimeMs) return;
      else results = session.read();
      files.set(file, session);
      credit(session);
      for (const pair of session.shortened.splice(0)) shortened?.(session.who.id, pair);
      if (source === sources[0] && session.who.parent && !session.signals.done) {
        const parent = dirname(file) + '.jsonl';
        if (!files.has(parent)) update(parent, source, true);
      }
    } catch (e) {
      if (e.code !== 'ENOENT') console.warn('Session read:', e.code ?? e.name);
      return forget(file);
    }
    deliver(session);
    if (onResult) for (const record of results) onResult(session.who.id, record, source === sources[0] ? session.who : undefined);
  }
  function enqueue(path, source) {
    pending.set(path, source);
    timer ??= setTimeout(() => {
      timer = undefined;
      for (const [path, source] of pending) {
        if (path.endsWith('.jsonl')) update(path, source);
        else if (lstatSync(path, { throwIfNoEntry: false })?.isDirectory()) scan(path, source);
        else if (dirs.has(path)) unwatch(path);
      }
      pending.clear();
      emit();
    }, 100);
  }
  function unwatch(dir) {
    dirs.get(dir)?.close();
    dirs.delete(dir);
  }
  function scan(dir, source) {
    if (dir !== source.root && source.ignores.has(basename(dir))) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      unwatch(dir);
      return;
    }
    if (dir === source.root) available = true;
    if (!dirs.has(dir)) {
      try {
        const listener = watch(dir, (_, name) => enqueue(name ? join(dir, name) : dir, source));
        listener.on('error', () => unwatch(dir));
        dirs.set(dir, listener);
      } catch {
        /* The reconciliation pass also covers watch limits. */
      }
    }
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) scan(path, source);
      else if (entry.isFile()) update(path, source);
    }
  }
  function reconcile() {
    for (const dir of dirs.keys()) if (!lstatSync(dir, { throwIfNoEntry: false })) unwatch(dir);
    for (const file of files.keys()) if (!lstatSync(file, { throwIfNoEntry: false })) forget(file);
    available = sources.some(({ root }) => lstatSync(root, { throwIfNoEntry: false })?.isDirectory());
    for (const source of sources) scan(source.root, source);
    emit();
  }
  reconcile();
  began = Date.now();
  const rescan = setInterval(reconcile, 30_000),
    clock = setInterval(() => {
      if (!dirs.has(root) && lstatSync(root, { throwIfNoEntry: false })?.isDirectory()) scan(root, sources[0]);
      emit();
    }, 1000);
  return {
    refresh: emit,
    stop() {
      clearInterval(rescan);
      clearInterval(clock);
      clearTimeout(timer);
      for (const dir of dirs.keys()) unwatch(dir);
    },
  };
}
