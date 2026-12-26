import { waitLinks } from '../scene/threads.js';

const nobody = { direct: new Set(), all: new Set(), circular: false };

// Who holds up whom, from recorded wait targets only. `behind(id)` gives everyone
// who waits for a worker, directly or through others. It is a count of workers
// held up, not a promise that they can all go on once this one is done.
export function waitGraph(workers) {
  const people = new Map(), waiters = new Map(), targets = new Map();
  for (const w of workers) if (!w.absent && w.state !== 'offline') people.set(w.id, w);
  for (const { parent, id } of waitLinks(workers)) {
    if (!people.has(id)) continue;
    if (!waiters.has(id)) waiters.set(id, new Set());
    waiters.get(id).add(parent);
    if (!targets.has(parent)) targets.set(parent, new Set());
    targets.get(parent).add(id);
  }
  const reached = new Map();
  for (const [id, direct] of waiters) {
    const all = new Set(direct);
    // A set also visits what is added to it on the way.
    for (const other of all) for (const next of waiters.get(other) ?? []) all.add(next);
    const circular = all.delete(id);
    reached.set(id, { direct, all, circular });
  }
  const behind = (id) => reached.get(id) ?? nobody;
  const cycles = [], placed = new Set();
  for (const [id, { all, circular }] of reached) {
    if (!circular || placed.has(id)) continue;
    const circle = [id, ...[...all].filter((other) => behind(other).all.has(id))];
    for (const member of circle) placed.add(member);
    cycles.push(circle);
  }
  return { people, targets, behind, cycles, held: reached };
}
