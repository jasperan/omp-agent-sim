// What Oracle saved on each of the last days, kept beside the activity totals. Every
// session's own counts are kept too, so work done while the office was closed is credited
// once, to the day it happened, and nothing is counted twice after a restart.
import { readFileSync } from 'node:fs';
import { storeFor, writeStore } from './memory.mjs';

const version = 1, dayLength = 86_400_000, keptDays = 14, keptSessions = 30 * dayLength;
// Rows are kept in this order, so a new sum goes last.
const sums = ['saved', 'toolInput', 'charsSaved', 'chars', 'avoided', 'cost', 'returned'];

export function createSavings(root, { now = Date.now, wait = 1000 } = {}) {
  const store = storeFor(root, '-savings');
  // Logs last written before `until` were read by an earlier office.
  let since = now(), until = since, days = {}, timer;
  const sessions = new Map(); // ID -> [last activity, ...counts]
  try {
    const saved = JSON.parse(readFileSync(store.file, 'utf8'));
    if (saved.version === version) {
      ({ since, until, days } = saved);
      for (const [id, ...row] of saved.sessions) sessions.set(id, row);
    }
  } catch (e) {
    if (e.code !== 'ENOENT') console.warn('Savings load:', e.code ?? e.name);
  }
  function save() {
    timer = undefined;
    const oldest = new Date(now() - (keptDays - 1) * dayLength).toISOString().slice(0, 10);
    for (const date of Object.keys(days)) if (date < oldest) delete days[date];
    for (const [id, [at]] of sessions) if (at < now() - keptSessions) sessions.delete(id);
    try {
      writeStore(store, { version, since, until: now(), days, sessions: Array.from(sessions, ([id, row]) => [id, ...row]) });
    } catch (e) {
      console.warn('Savings save:', e.code);
    }
  }
  return {
    get days() { return days; },
    missed: (at) => at >= Math.max(until, now() - keptDays * dayLength),
    // `counted` only grows, except where a long log was reread from another point (`partial`).
    observe(id, { created, at, partial, counted }) {
      const row = sessions.get(id), next = [at];
      // What a session did before this record began, or before its row was dropped, has no known day.
      const fresh = !row && created >= Math.max(since, now() - keptSessions);
      let changed = !row, day;
      for (const [i, key] of sums.entries()) {
        const value = counted[key] ?? 0, mark = row?.[i + 1] ?? (fresh ? 0 : value);
        if (value > mark) {
          day ??= days[new Date(at).toISOString().slice(0, 10)] ??= Object.fromEntries(sums.map((k) => [k, 0]));
          day[key] = (day[key] ?? 0) + value - mark;
        }
        next.push(partial ? value : Math.max(value, mark));
        changed ||= next[i + 1] !== mark;
      }
      // Append one sparse set of receipt watermarks after the numeric columns.
      // A pre-upgrade row has no category baseline: don't re-credit its history.
      const previous = row?.[sums.length + 1];
      if (counted.byCategory || previous || !row) {
        const marks = { ...previous };
        for (const [key, value] of Object.entries(counted.byCategory ?? {})) {
          const mark = previous?.[key] ?? (fresh || previous ? 0 : value);
          if (value > mark) {
            day ??= days[new Date(at).toISOString().slice(0, 10)] ??= Object.fromEntries(sums.map((k) => [k, 0]));
            const amounts = day.byCategory ??= {};
            amounts[key] = (amounts[key] ?? 0) + value - mark;
          }
          marks[key] = partial ? value : Math.max(mark, value);
          changed ||= marks[key] !== previous?.[key];
        }
        next.push(marks);
      }
      if (!changed) return;
      sessions.set(id, next);
      timer ??= setTimeout(save, wait).unref();
    },
  };
}
