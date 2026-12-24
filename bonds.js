// Who has worked with whom, and what a resting worker does for a colleague in the
// annex. All of it is illustration for people without work.

// The six habits of life.js, by personality. Cosmetic, whatever model is at work.
export const temperaments = ['proofreader', 'owl', 'engineer', 'detective', 'minimalist', 'butterfly'];
const favorites = { 1: 'coffee', 5: 'notebook' };
// What there is to do with somebody, by where they are.
const company = { coffee: 'toast', arcade: 'cheer', book: 'notebook', train: 'coffee', sofa: 'coffee', nap: 'wake' };
// Someone this close is a friend.
const friendly = 3;
const remembered = 12,
  mostVisits = 4;

export function createBonds() {
  // Evidence per pair, so hearing of the same letter or file again changes nothing.
  const pairs = new Map(),
    authors = new Map(),
    read = new Map();
  const keyOf = (a, b) => (a < b ? `${a}\n${b}` : `${b}\n${a}`);
  function note(a, b, evidence) {
    if (a === b) return;
    const key = keyOf(a, b);
    let known = pairs.get(key);
    if (!known) pairs.set(key, (known = new Set()));
    if (known.size < remembered) known.add(evidence);
  }
  // Letters and edits come from OMP's records. Files are known by an opaque key.
  function learn({ id, edits, mail }) {
    for (const { at, from, to } of mail ?? []) note(from, to, at);
    const seen = read.get(id) ?? -Infinity;
    let latest = seen;
    for (const { at, key } of edits ?? []) {
      if (at <= seen) continue;
      latest = Math.max(latest, at);
      let team = authors.get(key);
      if (!team) authors.set(key, (team = new Set()));
      if (team.has(id)) continue;
      for (const other of team) note(id, other, key);
      team.add(id);
    }
    if (latest > seen) read.set(id, latest);
  }
  const kin = (a, b) => (a.parent ? a.parent === b.parent || a.parent === b.id : a.id === b.parent);
  const friends = (a, b) => !!a.legacy?.friends?.includes(b.id) || !!b.legacy?.friends?.includes(a.id);
  // How close two actors are: 0 for strangers, `friendly` and up for repeat collaborators.
  const between = (a, b) =>
    (friends(a, b) ? friendly : 0) + (kin(a, b) ? 1 : 0) + (pairs.get(keyOf(a.id, b.id))?.size ?? 0);

  return { note, learn, between };
}

export const teammates = (a, b) => a.project === b.project || a.parent === b.id || b.parent === a.id;

// Whom `p` calls on next, as { kind, host }, or nothing. `free` tells who can be visited.
export function visit(p, crowd, now, bonds, free) {
  const { actor } = p;
  // The minimalist keeps to themselves.
  if (actor.personality === 4) return;
  let busy = 0,
    host,
    score = -1;
  for (const { trip } of crowd) if (trip?.errand) busy++;
  if (busy >= mostVisits) return;
  // The closest colleague. Among equals everybody gets a turn.
  for (const q of crowd) {
    if (q === p || !free(q)) continue;
    const bond = bonds.between(actor, q.actor) + Number(teammates(actor, q.actor));
    // Let them have a proper nap first, and leave strangers in bed.
    if (q.trip.activity === 'nap' && (!bond || now - q.trip.start < (q.trip.arrives + 14) * 1000)) continue;
    const close = bond + ((q.hash + p.outings * 7919) % 97) / 97;
    if (close > score) [host, score] = [q, close];
  }
  if (!host) return;
  const { activity } = host.trip;
  return { host, kind: activity === 'nap' ? company.nap : (favorites[actor.personality] ?? company[activity]) };
}
