import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { open, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { identity } from './watcher.mjs';
import { Signals } from './signals.mjs';

const version = 1;
const firstTail = 64 * 1024;
const longestTail = 4 * 1024 * 1024;

function storeFor(root) {
  const dir =
    process.env.AFTER_HOURS_DATA || join(process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'after-hours');
  const key = createHash('sha256').update(resolve(root)).digest('hex').slice(0, 16);
  return { dir, file: join(dir, key + '.json') };
}

// Replays the end of a session through the live rules and returns its state,
// '' if it has no messages. A lead may still be waiting on jobs started long
// before its last turn, so it gets the full window at once.
async function ending(file, lead) {
  const handle = await open(file, 'r');
  try {
    const { size } = await handle.stat();
    const longest = Math.min(longestTail, size);
    for (let length = lead ? longest : Math.min(firstTail, size); ; length = Math.min(length * 8, longest)) {
      const { buffer, bytesRead } = await handle.read(Buffer.allocUnsafe(length), 0, length, size - length);
      const lines = buffer.toString('utf8', 0, bytesRead).split('\n');
      const signals = new Signals(lead);
      // The window may open mid-line.
      for (let i = length < size ? 1 : 0; i < lines.length; i++) {
        let record;
        try {
          record = JSON.parse(lines[i]);
        } catch {
          continue;
        }
        signals.push(record);
      }
      if (signals.anchored || length === longest) return signals.state;
    }
  } finally {
    await handle.close();
  }
}

async function* sessionFiles(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (e) {
    if (e.code !== 'ENOENT') console.warn('Memory scan:', e.code);
    return;
  }
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!['local', 'blobs'].includes(entry.name)) yield* sessionFiles(path);
    } else if (entry.isFile() && entry.name.endsWith('.jsonl') && entry.name !== 'changes.jsonl') yield path;
  }
}

function summarize(sessions) {
  const memory = Object.create(null),
    crews = new Map();
  for (const { project, name, parent, completed, passed } of sessions.values()) {
    const stats = (memory[project] ??= { completed: 0, passed: 0, peak: 0, visits: Object.create(null) });
    if (completed) stats.completed++;
    stats.passed += passed;
    stats.visits[name] = (stats.visits[name] ?? 0) + 1;
    if (parent) {
      const crew = (crews.get(parent) ?? 0) + 1;
      crews.set(parent, crew);
      stats.peak = Math.max(stats.peak, crew);
    }
  }
  return memory;
}

// Totals are derived from one small record per session, so replaying a log
// never counts it twice. onUpdate fires only when the backfill adds history;
// remember() returns every other change directly.
export function createMemory(root, onUpdate) {
  const { dir, file: store } = storeFor(root);
  const sessions = new Map();
  try {
    const saved = JSON.parse(readFileSync(store, 'utf8'));
    if (saved.version === version)
      for (const [id, project, name, parent, completed, passed, passedAt] of saved.sessions)
        sessions.set(id, { project, name, parent, completed, passed, passedAt });
  } catch (e) {
    if (e.code !== 'ENOENT') console.warn('Memory load:', e.code ?? e.name);
  }
  let memory = summarize(sessions);

  function observe({ id, project, name, parent }, completed, events = []) {
    let session = sessions.get(id),
      changed = false;
    if (!session) {
      session = { project, name, parent, completed: false, passed: 0, passedAt: 0 };
      sessions.set(id, session);
      changed = true;
    }
    if (completed && !session.completed) changed = session.completed = true;
    const since = session.passedAt;
    for (const { at, outcome } of events)
      if (outcome === 'tests-passed' && at > since) {
        session.passed++;
        session.passedAt = Math.max(session.passedAt, at);
        changed = true;
      }
    return changed;
  }

  function commit() {
    memory = summarize(sessions);
    const rows = Array.from(sessions, ([id, s]) => [
      id,
      s.project,
      s.name,
      s.parent,
      s.completed,
      s.passed,
      s.passedAt,
    ]);
    try {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      const draft = `${store}.${process.pid}.tmp`;
      writeFileSync(draft, JSON.stringify({ version, sessions: rows }), { mode: 0o600 });
      renameSync(draft, store);
    } catch (e) {
      console.warn('Memory save:', e.code);
    }
  }

  async function backfill() {
    let changed = false;
    for await (const file of sessionFiles(root)) {
      const who = identity(root, file);
      if (sessions.get(who.id)?.completed) continue;
      try {
        const state = await ending(file, !who.parent);
        if (state && observe(who, state === 'finished')) changed = true;
      } catch (e) {
        if (e.code !== 'ENOENT') console.warn('Memory read:', e.code);
      }
    }
    if (!changed) return;
    commit();
    onUpdate?.(memory);
  }
  backfill().catch((e) => console.warn('Memory backfill:', e.code ?? e.name));

  return function remember(workers) {
    let changed = false;
    for (const worker of workers) {
      const completed = worker.state === 'finished' || worker.events?.some((e) => e.outcome === 'finished');
      if (observe(worker, completed, worker.events)) changed = true;
    }
    if (changed) commit();
    return memory;
  };
}
