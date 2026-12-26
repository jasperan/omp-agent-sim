import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { open, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { identity } from './watcher.mjs';
import { Signals } from './signals.mjs';
import { dayLimit } from '../web/panels/almanac.js';

const version = 1;
const firstTail = 64 * 1024;
const longestTail = 4 * 1024 * 1024;
const dayLength = 86_400_000;
const isoDay = (day) => new Date(day * dayLength).toISOString().slice(0, 10);

export function storeFor(root, suffix = '') {
  const dir =
    process.env.AFTER_HOURS_DATA || join(process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'after-hours');
  const key = createHash('sha256').update(resolve(root)).digest('hex').slice(0, 16);
  return { dir, file: join(dir, key + suffix + '.json') };
}
export function writeStore({ dir, file }, data) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const draft = `${file}.${process.pid}.tmp`;
  writeFileSync(draft, JSON.stringify(data), { mode: 0o600 });
  renameSync(draft, file);
}

// Only listed items are certain. OMP's own count includes dropped tasks.
const tasksDone = (checklist) => checklist?.items?.reduce((n, { status }) => n + (status === 'done'), 0) ?? 0;

// Replays the end of a session through the live rules. Returns its state, ''
// if it has no messages, its last checklist and when messages were written. A
// lead may still be waiting on jobs started long before its last turn, so it
// gets the full window at once.
async function ending(file, lead) {
  const handle = await open(file, 'r');
  try {
    const { size } = await handle.stat();
    const longest = Math.min(longestTail, size);
    for (let length = lead ? longest : Math.min(firstTail, size); ; length = Math.min(length * 8, longest)) {
      const { buffer, bytesRead } = await handle.read(Buffer.allocUnsafe(length), 0, length, size - length);
      const lines = buffer.toString('utf8', 0, bytesRead).split('\n');
      const signals = new Signals(lead),
        times = [];
      // The window may open mid-line.
      for (let i = length < size ? 1 : 0; i < lines.length; i++) {
        let record;
        try {
          record = JSON.parse(lines[i]);
        } catch {
          continue;
        }
        signals.push(record);
        if (record?.type === 'message') times.push(Date.parse(record.timestamp));
      }
      if (signals.anchored || length === longest)
        return { state: signals.state, checklist: signals.checklist, times };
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
    crews = new Map(),
    active = new Map();
  for (const { project, name, parent, completed, passed, tasks, days } of sessions.values()) {
    const stats = (memory[project] ??= {
      completed: 0,
      passed: 0,
      peak: 0,
      tasks: 0,
      days: [],
      visits: Object.create(null),
    });
    if (completed) stats.completed++;
    stats.passed += passed;
    stats.tasks += tasks;
    if (!active.has(stats)) active.set(stats, new Set());
    for (const day of days) active.get(stats).add(day);
    stats.visits[name] = (stats.visits[name] ?? 0) + 1;
    if (parent) {
      const crew = (crews.get(parent) ?? 0) + 1;
      crews.set(parent, crew);
      stats.peak = Math.max(stats.peak, crew);
    }
  }
  // Every snapshot carries these, so older dates stay in the store.
  for (const [stats, days] of active)
    stats.days = [...days]
      .sort((a, b) => a - b)
      .slice(-dayLimit)
      .map(isoDay);
  return memory;
}

// Totals are derived from one small record per session, so replaying a log
// never counts it twice. onUpdate fires only when the backfill adds history;
// remember() returns every other change directly.
export function createMemory(root, onUpdate) {
  const store = storeFor(root);
  const sessions = new Map();
  try {
    const saved = JSON.parse(readFileSync(store.file, 'utf8'));
    if (saved.version === version)
      // Rows saved before tasks and dates were kept end at passedAt.
      for (const [id, project, name, parent, completed, passed, passedAt, tasks = 0, days = []] of saved.sessions)
        sessions.set(id, { project, name, parent, completed, passed, passedAt, tasks, days });
  } catch (e) {
    if (e.code !== 'ENOENT') console.warn('Memory load:', e.code ?? e.name);
  }
  let memory = summarize(sessions);

  // `tasks` is the most items ever seen finished on one checklist. Adding up
  // changes would count reopened items again.
  function observe({ id, project, name, parent }, { completed, tasks, times, events = [] }) {
    let session = sessions.get(id),
      changed = false;
    if (!session) {
      session = { project, name, parent, completed: false, passed: 0, passedAt: 0, tasks: 0, days: [] };
      sessions.set(id, session);
      changed = true;
    }
    if (completed && !session.completed) changed = session.completed = true;
    if (tasks > session.tasks) {
      session.tasks = tasks;
      changed = true;
    }
    for (const at of times) {
      const day = Math.floor(at / dayLength);
      if (Number.isNaN(day) || session.days.includes(day)) continue;
      session.days.push(day);
      changed = true;
    }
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
      s.tasks,
      s.days,
    ]);
    try {
      writeStore(store, { version, sessions: rows });
    } catch (e) {
      console.warn('Memory save:', e.code);
    }
  }

  async function backfill() {
    let changed = false;
    for await (const file of sessionFiles(root)) {
      const who = identity(root, file);
      const known = sessions.get(who.id);
      if (known?.completed && known.days.length) continue;
      try {
        const { state, checklist, times } = await ending(file, !who.parent);
        if (state && observe(who, { completed: state === 'finished', tasks: tasksDone(checklist), times }))
          changed = true;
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
      const { state, at, checklist, events = [] } = worker;
      const seen = {
        completed: state === 'finished' || events.some((e) => e.outcome === 'finished'),
        tasks: tasksDone(checklist),
        times: [at, ...events.map((e) => e.at)],
        events,
      };
      if (observe(worker, seen)) changed = true;
    }
    if (changed) commit();
    return memory;
  };
}
