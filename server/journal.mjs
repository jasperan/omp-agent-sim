// What the followed sessions are known to have done, as one list of small events in
// one form for every runtime. Each says only what a log confirms: no message,
// command, path or tool output. Project names are display labels; checkouts, files,
// repeated actions and Oracle's shortened results appear as digests.
//
// The list lives in memory while the office is open. With `durable` it also
// survives restarts, in a private file beside the activity totals.
import { appendFileSync, chmodSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { storeFor } from './memory.mjs';
import { toolName } from './signals.mjs';

const version = 1,
  keptEvents = 20_000,
  keptFor = 30 * 86_400_000;
const maxFiles = 40, // Files named by one event
  maxHeld = 32; // Reads kept until it is known whether Oracle shortened the original
// Both ends of a message log it, and OMP writes the logs one after another.
const mailSettles = 5000;

const hash = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 16);
const count = (n) => (Number.isSafeInteger(n) && n > 0 ? n : 0);
const list = (value) => (Array.isArray(value) ? value.filter((v) => v && typeof v === 'object') : []);
const kinds = { start: 'start', input: 'input', finished: 'finish', stopped: 'finish' };
const original = /^local:\/\/([\w.-]+)(?::[\w,+:-]*)?$/;
// OVA follows the first numbered spill in a shell command, or the exact
// selected file in a read. Use the same rule for journal and task accounting.
export function readsBack({ name, arguments: args }) {
  if (name === 'read') return original.exec(args?.path)?.[1];
  if (name === 'bash' && typeof args?.command === 'string') return /local:\/\/(\d+\.log)/.exec(args.command)?.[1];
}
export const savedAs = (text) => /\nFull output: local:\/\/([\w.-]+)/.exec(text.slice(text.lastIndexOf('\nFull output: local://')))?.[1];

// Writes one session's part of the journal. Signals and Postmarks must have taken
// each record before push() does. Events wait in `#out` until flush(), since a long
// log may be read again from an earlier point.
export class Ledger {
  #journal;
  #who;
  #tree; // The main session, whose team shares one set of local:// files
  #signals;
  #marks;
  #partial; // The log is read from somewhere in the middle.
  #tail; // As #partial, until its first event has been compared with the journal
  #scope;
  #created; // Records from before this were copied from another session.
  #heard = [];
  #out = [];
  #fetched = []; // Reads of saved originals, with the size of what they returned
  #turn; // { id, at } of the task at hand
  #ended;
  #total; // The running total that some runtimes report
  #last; // The event of the result just read
  #reply; // The event of the usage just read
  #originals = new Map(); // Outstanding reads of local:// files -> their names
  #instant; // Events at one time are told apart by their order.
  #order = new Map();
  #noted = new Set(); // Messages and waits already passed on

  constructor(journal, who, tree, signals, marks) {
    this.#journal = journal;
    this.#who = who;
    this.#tree = tree;
    this.#signals = signals;
    this.#marks = marks;
    this.#partial = this.#tail = signals.partial;
    this.#ended = !signals.partial;
    this.#scope = hash('worker', who.id);
    signals.tell = (event, call) => this.#heard.push({ event, call });
  }

  header(cwd, createdAt) {
    this.#created = createdAt;
    if (typeof cwd !== 'string' || !cwd) return;
    try {
      cwd = realpathSync(cwd);
    } catch {
      /* A folder that is gone keeps the name it had. */
    }
    this.#scope = hash('checkout', cwd);
  }

  // `action` is what result-tokens.mjs knows of the action this record ended.
  push(record, action, message = record.message) {
    const signals = this.#signals,
      heard = this.#heard,
      at = Date.parse(record.timestamp);
    this.#heard = [];
    this.#last = this.#reply = undefined;
    if (!Number.isFinite(at)) return;
    if (this.#ended && signals.state && !signals.done) this.#turn = { id: hash(this.#who.id, 'turn', at), at };
    this.#ended = signals.done || (this.#ended && !signals.state);
    this.#usage(record, at);
    for (const { event, call } of heard) this.#event(event, call);
    if (record.type === 'custom' && record.customType === 'tool_approval_requested')
      this.#add('input', at, record.data?.toolCallId, { tool: toolName(record.data?.toolName), cue: 'approval' });
    this.#recover(message, at, action);
  }

  #event({ at, tool, outcome, cue, artifact, elapsedMs, durationMs }, call) {
    const kind = kinds[outcome] ?? 'result',
      took = kind === 'finish' && this.#turn ? at - this.#turn.at : (elapsedMs ?? durationMs);
    const event = this.#add(kind, at, call?.id, {
      tool: tool || undefined,
      outcome: kind === 'result' || kind === 'finish' ? outcome : undefined,
      cue: cue ?? (kind === 'result' && call?.delegated ? 'delegate' : undefined),
      artifact,
      files: kind === 'result' && this.#marks.touched.length ? [...new Set(this.#marks.touched)].slice(0, maxFiles) : undefined,
      // The same search of the web is the same action wherever it is made.
      key: call?.same && hash(call.web || call.tool === 'web_search' ? '' : this.#scope, call.tool, call.same),
      durationMs: took >= 0 ? Math.round(took) : undefined,
    });
    if (kind === 'result') this.#last = event;
  }

  // One event for each reply, also where the runtime keeps a running total. What
  // came before the first total of a log read from the middle is unknown.
  #usage({ type, message, usage, total }, at) {
    if (type === 'message' && message?.role === 'assistant') usage = message.usage;
    else if (type !== 'usage') return;
    const sum = (tokens) => ({
      input: count(tokens?.input) + count(tokens?.cacheRead) + count(tokens?.cacheWrite),
      output: count(tokens?.output),
      cache: count(tokens?.cacheRead),
      cacheWrite: count(tokens?.cacheWrite),
    });
    let spent = sum(total ?? usage);
    if (total) {
      const before = this.#total ?? (this.#partial ? undefined : sum());
      this.#total = spent;
      if (!before || Object.keys(spent).some((key) => spent[key] < before[key])) return;
      spent = Object.fromEntries(Object.entries(spent).map(([key, n]) => [key, n - before[key]]));
    }
    const cost = Number.isFinite(usage?.cost?.total) && usage.cost.total > 0 ? usage.cost.total : undefined;
    if (spent.input || spent.output || cost) this.#reply = this.#add('usage', at, undefined, {
      ...spent, runtime: this.#who.runtime ?? 'omp', cost,
    });
  }

  // The agent fetched a saved original again. Whether Oracle had shortened it is the
  // journal's to know, and the tokens are those this read returned.
  #recover(message, at, action) {
    if (message?.role === 'assistant') {
      for (const [id, read] of this.#originals) if (!read.running) this.#originals.delete(id);
      for (const call of list(message.content)) {
        const file = call.type === 'toolCall' && readsBack(call);
        if (file) this.#originals.set(call.id, { file, tool: call.name });
      }
    } else if (message?.role === 'toolResult') {
      const read = this.#originals.get(message.toolCallId);
      if (!read) return;
      if (message.details?.async?.state === 'running') {
        read.running = true;
        return;
      }
      this.#originals.delete(message.toolCallId);
      if (message.isError !== false || !action?.output) return;
      const { count, texts } = action.output;
      const event = this.#make('recover', at, message.toolCallId, { tool: read.tool, outcome: 'ok', ref: hash(this.#tree, read.file) });
      if (event) this.#fetched.push([event, { count, chars: texts?.reduce((sum, text) => sum + text.length, 0) }]);
    }
  }

  // The result just read is a summary that names the saved original. Returns the
  // event to complete with shorten() once the savings are known.
  receipt(callId, text) {
    const file = savedAs(text);
    if (!file || !this.#last) return;
    const { at, tool, key } = this.#last;
    return this.#make('shorten', at, callId, { tool, key, ref: hash(this.#tree, file) });
  }
  // What shortened results saved on the reply just read, and what originals read back
  // cost it. Of `unpriced` results it isn't known.
  spare({ avoided, returned, unpriced }) {
    if (!this.#reply) return;
    if (avoided > 0) this.#reply.avoided = avoided;
    if (returned > 0) this.#reply.returned = returned;
    if (unpriced) this.#reply.unpricedSavings = unpriced;
  }
  // `avoided` and `returned` are those of replies before the savings were known.
  // `size` is how many characters Oracle Vector Agent took for a token.
  shorten(event, { saved, tokens, size, avoided, returned, category }) {
    if (!(saved > 0)) return;
    this.#out.push({ ...event, category, saved, input: tokens, output: tokens && tokens - saved, size: Number(size.toFixed(2)), avoided: avoided || undefined, returned: returned || undefined });
  }

  // Messages and waits name other workers, so they are known only when all are.
  mail(mail, now) {
    for (const { at, to } of mail) if (now - at >= mailSettles) this.#note('mail', at, to);
  }
  wait(target, at) {
    this.#note('wait', at, target);
  }
  #note(kind, at, target) {
    const name = `${kind}/${target}/${at}`;
    if (this.#noted.has(name)) return;
    if (this.#noted.size > 500) this.#noted.clear();
    this.#noted.add(name);
    if (at < this.#created) return;
    const event = this.#describe(kind, at, { target });
    event.id = hash(this.#who.id, kind, target, at);
    this.#out.push(event);
  }

  #add(...args) {
    const event = this.#make(...args),
      last = this.#out.at(-1);
    if (!event) return;
    // Another runtime may state what the last reply used after the turn's end.
    if (event.kind === 'usage' && last?.kind === 'finish' && last.at === event.at) this.#out.splice(-1, 0, event);
    else this.#out.push(event);
    return event;
  }
  #make(kind, at, callId, fields) {
    if (at < this.#created) return;
    if (at !== this.#instant) {
      this.#instant = at;
      this.#order.clear();
    }
    const name = `${kind}/${callId ?? ''}`,
      n = this.#order.get(name) ?? 0;
    this.#order.set(name, n + 1);
    return { ...this.#describe(kind, at, fields), id: hash(this.#who.id, kind, callId ?? '', at, n) };
  }
  // The model and task at hand say nothing about earlier times.
  #describe(kind, at, fields) {
    const { id, project, parent } = this.#who,
      { role, model } = this.#signals,
      now = !this.#turn || at >= this.#turn.at;
    return {
      v: version, id: '', at, worker: id, project, scope: this.#scope, parent: parent ?? undefined,
      model: (now && model) || undefined, role, kind, task: now ? this.#turn?.id : undefined, ...fields,
    };
  }

  flush() {
    if (!this.#out.length) return;
    // Unless the journal knows where this log is taken up, something is missing.
    if (this.#tail && !this.#journal.has(this.#out[0].id)) this.#journal.gap(this.#out[0].at);
    this.#tail = false;
    this.#journal.add(this.#out);
    this.#out = [];
    for (const [event, read] of this.#fetched.splice(0)) this.#journal.recover(event, read);
  }
}

export function createJournal(root, { durable = false, now = Date.now, wait = 1000, keep = keptEvents } = {}) {
  const store = durable ? storeFor(root, '-journal') : undefined,
    file = store?.file.replace(/json$/, 'jsonl');
  const boot = randomBytes(4).toString('hex'),
    since = now();
  let rows = [], // { seq, at, id, line } in the order they became known
    seq = 0,
    gapAt = 0, // Something before this is missing.
    until = Infinity, // When an earlier office last wrote
    lines = 0, // In the file
    unsaved = [],
    rewrite = false,
    swept = since,
    warned = false,
    timer;
  // Backfill older journal rows only when we see the exact original event again.
  // In particular, never infer an unknown runtime from a model or a project.
  let refreshed = 0;
  const pending = new Map();
  const ids = new Set(),
    refs = new Map(), // Results that Oracle shortened -> characters in one of their tokens
    held = []; // Reads of originals not known to be shortened
  const horizon = () => now() - keptFor;

  function warn(what, e) {
    if (!warned) console.warn(what, e.code ?? e.name);
    warned = true;
  }
  function keepRow(event, line) {
    ids.add(event.id);
    if (event.kind === 'shorten') refs.set(event.ref, event.size ?? 4);
    const row = { seq: ++seq, at: event.at, id: event.id, line };
    if ((event.kind === 'usage' && !event.runtime) || (event.kind === 'shorten' && !event.category)) pending.set(event.id, row);
    rows.push(row);
  }
  function load() {
    let text;
    try {
      until = statSync(file).mtimeMs;
      text = readFileSync(file, 'utf8');
    } catch (e) {
      until = since;
      if (e.code !== 'ENOENT') warn('Journal load:', e);
      return e.code === 'ENOENT';
    }
    const oldest = horizon();
    let last = 0;
    for (const line of text.split('\n')) {
      if (!line) continue;
      let event;
      try {
        event = JSON.parse(line);
      } catch {
        /* A crash can cut the last line short. */
      }
      if (event?.v !== version || !Number.isFinite(event.gap ?? event.at)) gapAt = Math.max(gapAt, last || until);
      else if (event.gap !== undefined) gapAt = Math.max(gapAt, event.gap);
      else {
        last = Math.max(last, event.at);
        if (event.at >= oldest && typeof event.id === 'string' && !ids.has(event.id)) keepRow(event, line);
      }
    }
    return true;
  }
  // Drops what is too old, and the oldest events once there are too many.
  function sweep() {
    swept = now();
    let from = horizon();
    if (rows.length > keep) {
      const times = Float64Array.from(rows, ({ at }) => at).sort();
      from = Math.max(from, times[times.length - keep]);
      gapAt = Math.max(gapAt, from);
    }
    const kept = rows.filter(({ at }) => at >= from);
    if (kept.length === rows.length) return;
    for (const [id, row] of pending) if (row.at < from) pending.delete(id);
    rows = kept;
    ids.clear();
    refs.clear();
    for (const { id, line } of rows) {
      ids.add(id);
      if (!line.includes('"kind":"shorten"')) continue;
      const { ref, size = 4 } = JSON.parse(line);
      refs.set(ref, size);
    }
    rewrite = true;
  }
  function save() {
    clearTimeout(timer);
    timer = undefined;
    try {
      if (rewrite || lines > keep * 2) {
        mkdirSync(store.dir, { recursive: true, mode: 0o700 });
        const draft = `${file}.${process.pid}.tmp`,
          all = rows.map(({ line }) => line);
        if (gapAt >= horizon()) all.unshift(JSON.stringify({ v: version, gap: gapAt }));
        writeFileSync(draft, all.map((line) => line + '\n').join(''), { mode: 0o600 });
        renameSync(draft, file);
        lines = all.length;
        rewrite = false;
      } else if (unsaved.length) {
        appendFileSync(file, unsaved.map((line) => line + '\n').join(''), { mode: 0o600 });
        lines += unsaved.length;
      }
      warned = false;
    } catch (e) {
      rewrite = true; // Whatever was lost goes out with the next save.
      warn('Journal save:', e);
    }
    unsaved = [];
  }
  function later(line) {
    if (!durable) return;
    if (!rewrite) unsaved.push(line);
    timer ??= setTimeout(save, wait).unref();
  }

  const journal = {
    durable,
    has: (id) => ids.has(id),
    // Whether a log last written then holds work that no office has read.
    missed: (at) => durable && at >= Math.max(until, horizon()),
    ledger: (...args) => new Ledger(journal, ...args),
    add(events) {
      const oldest = horizon(),
        found = [];
      for (const event of events) {
        if (event.at < oldest) continue;
        if (ids.has(event.id)) {
          const old = pending.get(event.id);
          if (old && (event.runtime || event.category)) {
            const fields = event.kind === 'usage' ? { runtime: event.runtime, cacheWrite: event.cacheWrite } : { category: event.category };
            old.line = JSON.stringify({ ...JSON.parse(old.line), ...fields });
            pending.delete(event.id);
            refreshed = ++seq;
            rewrite = true;
            later();
          }
          continue;
        }
        const line = JSON.stringify(event);
        keepRow(event, line);
        later(line);
        if (event.kind === 'shorten') found.push(event.ref);
      }
      if (rows.length > keep * 1.1 || now() - swept > 3600_000) {
        sweep();
        if (rewrite) later();
      }
      for (const ref of found)
        for (let i = held.length - 1; i >= 0; i--)
          if (held[i][0].ref === ref) journal.recover(...held.splice(i, 1)[0]);
    },
    // Records from before `at` are known to be missing.
    gap(at) {
      if (at <= gapAt || at < horizon()) return;
      gapAt = at;
      seq++;
      later(JSON.stringify({ v: version, gap: at }));
    },
    recover(event, read) {
      if (ids.has(event.id) || event.at < horizon()) return;
      const size = refs.get(event.ref);
      if (size) return journal.add([{ ...event, output: read.count ?? Math.ceil(read.chars / size) }]);
      held.push([event, read]);
      if (held.length > maxHeld) held.shift();
    },
    get cursor() {
      return `${boot}-${seq}`;
    },
    // Everything, or what was added after a cursor this journal gave out.
    // Returns JSON, oldest event first.
    read(from) {
      const [, start, n] = /^([0-9a-f]{8})-(\d{1,15})$/.exec(from) ?? [],
        full = start !== boot || Number(n) > seq || Number(n) < refreshed,
        oldest = horizon();
      const found = rows.filter((row) => row.at >= oldest && (full || row.seq > n)).sort((a, b) => a.at - b.at || a.seq - b.seq);
      const about = JSON.stringify({ partial: gapAt >= oldest, durable, since, full, cursor: journal.cursor });
      return `{"events":[${found.map(({ line }) => line).join(',')}],${about.slice(1)}`;
    },
    stop() {
      if (timer) save();
    },
  };
  if (durable) {
    rewrite = load();
    if (rewrite) {
      sweep();
      save();
      try {
        chmodSync(file, 0o600);
      } catch (e) {
        warn('Journal save:', e);
      }
    }
  }
  return journal;
}
