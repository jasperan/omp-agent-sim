import { watch, readdirSync, lstatSync, openSync, readSync, closeSync, fstatSync } from 'node:fs';
import { relative, basename, dirname, join, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { Signals } from './signals.mjs';
import { Postmarks, attachPostmarks } from './postmarks.mjs';

const idFor = (file) => createHash('sha256').update(file).digest('hex').slice(0, 16);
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
  constructor(root, file) {
    this.file = file;
    this.who = identity(root, file);
    this.signals = new Signals(!this.who.parent);
  }

  read() {
    const fd = openSync(this.file, 'r');
    try {
      const { ino, size, mtimeMs } = fstatSync(fd);
      const from = this.offset - this.mark.length;
      let bytes;
      if (this.ino === ino && size >= this.offset) {
        bytes = slice(fd, from, size);
        if (!bytes.subarray(0, this.mark.length).equals(this.mark)) bytes = undefined;
      }
      if (bytes) this.advance(bytes, from, this.mark.length);
      else this.open(fd, size);
      this.ino = ino;
      this.size = size;
      this.mtimeMs = mtimeMs;
    } finally {
      closeSync(fd);
    }
  }
  advance(bytes, from, skip) {
    const end =
      skip +
      eachRecord(bytes.subarray(skip), (record) => {
        this.signals.push(record);
        this.marks.push(record);
      });
    this.offset = from + end;
    this.mark = Buffer.from(bytes.subarray(Math.max(0, end - 64), end));
  }
  // Long histories start near the end, widened until a whole turn is visible.
  open(fd, size) {
    for (let span = tailSize; ; span *= 4) {
      const from = Math.max(0, size - span),
        bytes = slice(fd, from, size);
      this.signals = new Signals(!this.who.parent);
      this.marks = new Postmarks(this.who);
      if (from) this.assign(fd, size);
      this.advance(bytes, from, from ? bytes.indexOf(10) + 1 : 0);
      if (!from || this.signals.anchored) return;
    }
  }
  // A tail read still needs the working directory and agent type from the header.
  assign(fd, size) {
    for (let span = headStep; span <= headLimit; span *= 2) {
      let found = false;
      eachRecord(slice(fd, 0, Math.min(span, size)), (record) => {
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
export function watchOffice(root, publish, linked = () => []) {
  const files = new Map(),
    dirs = new Map(),
    pending = new Set();
  let previous,
    timer,
    available = false,
    links = new Set(linked());
  const open = (who) => !who.parent && links.has(who.id);
  // A session that was idle before its link opened may have been skipped as old.
  function relink() {
    const before = links;
    links = new Set(linked());
    const added = [...links].filter((id) => !before.has(id));
    if (!added.length) return;
    const known = new Set(Array.from(files.values(), ({ who }) => who.id));
    if (added.some((id) => !known.has(id))) enqueue(root);
  }
  function emit() {
    relink();
    const workers = [],
      now = Date.now(),
      kin = new Map();
    // A delegating parent writes nothing while its team works.
    for (const [file, { signals }] of files) {
      if (!signals.state || signals.done) continue;
      for (let up = dirname(file) + '.jsonl'; files.has(up); up = dirname(up) + '.jsonl')
        kin.set(up, Math.max(kin.get(up) ?? 0, signals.at));
    }
    for (const [file, session] of files) {
      const { who, signals, mtimeMs } = session;
      const { state, at, role, provider, tool, intent, events, done } = signals;
      const approval = !done && signals.approval;
      const stays = open(who);
      if (session.linked && !stays) session.leftAt = now;
      session.linked = stays;
      const team = state === 'waiting' || state === 'delegating' ? (kin.get(file) ?? 0) : 0;
      const elapsed = now - Math.max(at, team);
      // Someone whose link just closed still gets the usual time to walk out.
      if (!stays && now - session.leftAt > departure) {
        if (elapsed > expireAfter && now - mtimeMs > expireAfter) {
          files.delete(file);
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
      const active = !quiet && !done && signals.pending;
      if (active) worker.openTools = signals.openTools;
      const oracle = signals.oracleReads(now, active);
      if (oracle) worker.oracle = oracle;
      if (signals.checklist) worker.checklist = signals.checklist;
      if (signals.report) worker.report = signals.report;
      if (session.marks.edits.length) worker.edits = session.marks.edits;
      if (session.marks.mail.length) worker.mail = session.marks.mail;
      workers.push(worker);
    }
    attachPostmarks(workers);
    const json = JSON.stringify({ available, workers });
    if (previous !== json) {
      previous = json;
      publish(json);
    }
  }
  function update(file) {
    if (!file.endsWith('.jsonl') || basename(file) === 'changes.jsonl') return;
    try {
      const stat = lstatSync(file, { throwIfNoEntry: false });
      if (!stat?.isFile()) {
        files.delete(file);
        return;
      }
      let session = files.get(file);
      if (!session) {
        if (Date.now() - stat.mtimeMs > expireAfter && !(links.size && open(identity(root, file)))) return;
        session = new Session(root, file);
      } else if (session.ino === stat.ino && session.size === stat.size && session.mtimeMs === stat.mtimeMs) return;
      session.read();
      files.set(file, session);
    } catch (e) {
      if (e.code !== 'ENOENT') console.warn('Session read:', e.code ?? e.name);
      files.delete(file);
    }
  }
  function enqueue(path) {
    pending.add(path);
    timer ??= setTimeout(() => {
      timer = undefined;
      for (const path of pending) {
        if (path.endsWith('.jsonl')) update(path);
        else if (lstatSync(path, { throwIfNoEntry: false })?.isDirectory()) scan(path);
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
  function scan(dir) {
    if (dir !== root && ['local', 'blobs'].includes(basename(dir))) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      unwatch(dir);
      return;
    }
    if (!dirs.has(dir)) {
      try {
        const listener = watch(dir, (_, name) => enqueue(name ? join(dir, name) : dir));
        listener.on('error', () => unwatch(dir));
        dirs.set(dir, listener);
      } catch {
        /* The reconciliation pass also covers watch limits. */
      }
    }
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) scan(path);
      else if (entry.isFile()) update(path);
    }
  }
  function reconcile() {
    for (const dir of dirs.keys()) if (!lstatSync(dir, { throwIfNoEntry: false })) unwatch(dir);
    for (const file of files.keys()) if (!lstatSync(file, { throwIfNoEntry: false })) files.delete(file);
    available = !!lstatSync(root, { throwIfNoEntry: false })?.isDirectory();
    scan(root);
    emit();
  }
  reconcile();
  const rescan = setInterval(reconcile, 30_000),
    clock = setInterval(emit, 1000);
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
