import { watch, readdirSync, lstatSync, openSync, readSync, closeSync, fstatSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { relative, basename, dirname, join, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { Signals } from './signals.mjs';
import { Postmarks, attachPostmarks } from './postmarks.mjs';
import { Actions } from './result-tokens.mjs';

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
export function attachWaits(workers) {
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
    const ids = new Set(worker.waits?.map((name) => roster.get(`${homes[i]}/${name}`)));
    delete worker.waits;
    for (const id of [undefined, null, worker.id]) ids.delete(id);
    if (ids.size) worker.waitingFor = [...ids];
  });
}

// Follows one append-only session. The bytes before the offset reveal a file
// that was replaced or rewritten in place.
class Session {
  offset = 0;
  mark = Buffer.alloc(0);
  ino;
  size;
  mtimeMs;
  linked = false;
  leftAt = 0; // When an open main session closed its link.
  constructor(file, { who, translator }) {
    this.file = file;
    this.who = who;
    this.translator = translator;
    this.signals = new Signals(!who.parent);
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
      if (record?.type === 'custom' && record.customType === 'after-hours:vector-reduction' &&
          this.sessionId && record.data?.session === this.sessionId) {
        const value = record.data.reduction;
        this.reduction = Number.isFinite(value) && value > 0 && value <= 100 ? value : undefined;
        const saved = record.data.saved;
        this.saved = this.reduction && Number.isSafeInteger(saved) && saved > 0 ? saved : undefined;
      }
      this.signals.push(record);
      this.marks.push(record);
      const action = this.actions.push(record);
      if (!action) return;
      const at = Date.parse(record.timestamp);
      const event = this.signals.events.findLast(e => e.at === at && e.tool && e.outcome !== 'start' && e.outcome !== 'input');
      // Keep durationMs for matching logged start/result pairs. Batches can
      // share a timestamp even though each tool reports a different wall time.
      if (event && action.elapsedMs !== undefined && action.elapsedMs !== event.durationMs) event.elapsedMs = action.elapsedMs;
      if (at > since) results.push({ ...record, action, event });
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
    for (let span = tailSize; ; span *= 4) {
      const from = Math.max(0, size - span),
        bytes = slice(fd, from, size);
      this.signals = new Signals(!this.who.parent);
      this.signals.partial = from > 0;
      this.createdAt = undefined;
      this.sessionId = this.reduction = this.saved = undefined;
      this.scope?.ids.delete(this.who.id);
      this.marks = new Postmarks(this.who);
      this.actions = new Actions();
      this.translate = this.translator?.();
      // A translator states what the header holds by itself.
      if (from && !this.translate) this.assign(fd, size);
      const results = this.advance(bytes, from, from ? bytes.indexOf(10) + 1 : 0, since);
      if (!from || this.signals.anchored) return results;
    }
  }
  header(record) {
    this.createdAt = Date.parse(record.timestamp);
    this.sessionId = record.id;
    this.reduction = this.saved = undefined;
    if (!this.scope) return;
    this.scope.ids.delete(this.who.id);
    // Session directory names are lossy; match the actual checkout, including symlinks.
    if (typeof record.cwd !== 'string' || !record.cwd.startsWith('/')) return;
    try {
      if (realpathSync(record.cwd) === this.scope.path) this.scope.ids.add(this.who.id);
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
export function watchOffice(root, publish, linked = () => [], onResult, { sources: others = [], presence = new Map(), scope } = {}) {
  const files = new Map(), // Path -> Session
    dirs = new Map(), // Path -> its listener
    pending = new Map(), // Path -> the source it belongs to
    past = new Map(); // Path of a session no longer followed -> when it was last read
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
  function forget(file) {
    if (files.delete(file)) past.set(file, Date.now());
  }
  function emit() {
    relink();
    const workers = [],
      now = Date.now(),
      kin = new Map(),
      byId = new Map(Array.from(files.values(), (session) => [session.who.id, session.who]));
    const totals = { input: 0, output: 0, saved: 0 };
    // A delegating parent writes nothing while its team works.
    for (const { who, signals } of files.values()) {
      if (!signals.state || signals.done || (now - signals.at > quietAfter && !signals.pending && !signals.approval && signals.state !== 'blocked')) continue;
      for (let up = byId.get(who.parent); up; up = byId.get(up.parent))
        kin.set(up.id, Math.max(kin.get(up.id) ?? 0, signals.at));
    }
    for (const [file, session] of files) {
      const { who, signals, mtimeMs } = session;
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
      if (model) worker.model = model;
      if (usage) {
        worker.usage = usage;
        totals.input += usage.input;
        totals.output += usage.output;
        if (usage.partial) totals.partial = true;
      }
      if (waits && !quiet) worker.waits = waits;
      const active = !quiet && !done && signals.pending;
      if (active) worker.openTools = signals.openTools;
      const oracle = signals.oracleReads(now, active);
      if (oracle) worker.oracle = oracle;
      if (session.reduction && (!scope || scope.ids.has(who.id))) {
        worker.vectorReduction = session.reduction;
        // Each measurement replaces the previous session-wide total.
        if (session.saved) totals.saved += session.saved;
        else totals.partialSavings = true;
      }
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
    attachWaits(workers);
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
        if (stale && !ancestor && !(source === sources[0] && links.size && open(identity(root, file)))) return;
        const opened = source.open(file);
        if (!opened) return; // The log doesn't say yet whose it is.
        session = new Session(file, opened);
        if (source === sources[0]) session.scope = scope;
        // Only what was logged since the office opened, or since this session
        // was last read, is news.
        results = session.read(Math.max(began, past.get(file) ?? 0));
        past.delete(file);
      } else if (session.ino === stat.ino && session.size === stat.size && session.mtimeMs === stat.mtimeMs) return;
      else results = session.read();
      files.set(file, session);
      if (source === sources[0] && session.who.parent && !session.signals.done) {
        const parent = dirname(file) + '.jsonl';
        if (!files.has(parent)) update(parent, source, true);
      }
    } catch (e) {
      if (e.code !== 'ENOENT') console.warn('Session read:', e.code ?? e.name);
      return forget(file);
    }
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
