// Local, in memory. Running operations remain until the watcher or bridge
// settles them (including timeout/disconnect). Bound the history separately.
import { randomUUID } from 'node:crypto';

export function createTraffic(limit = 400) {
  const epoch = randomUUID(), active = new Map(), history = new Map();
  let revision = 0, oldest = -Infinity, trimmed = false;
  const newest = (a, b) => b.at - a.at;
  function trim() {
    const ordered = [...history].sort((a, b) => newest(a[1], b[1]));
    oldest = ordered[limit - 1][1].at;
    for (let i = limit; i < ordered.length; i++) history.delete(ordered[i][0]);
    trimmed = true;
  }
  function record(op) {
    const key = `${op.worker ?? ''}/${op.path}/${op.id}`, done = history.get(key);
    if (op.phase === 'running') {
      if (done || active.get(key)?.at >= op.at) return;
      active.set(key, op);
    } else {
      if (op.at < oldest || done?.at > op.at) {
        if (active.delete(key)) revision++;
        return;
      }
      active.delete(key);
      history.set(key, op);
      // Trim in batches when replaying a busy log, not once per line.
      if (history.size >= limit * 2) trim();
    }
    revision++;
  }
  function read(since) {
    const cursor = `${epoch}:${revision}`;
    if (since === cursor) return;
    if (history.size > limit) trim();
    return { cursor, limit, trimmed, rows: [...active.values(), ...history.values()].sort(newest) };
  }
  return { record, read };
}
