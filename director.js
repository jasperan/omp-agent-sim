// Decides whom the camera follows: a lead handing out work, the new hire walking
// in, and a folder on its way back. Snapshots announce these moments; what the
// office then shows decides when each one starts and ends.

// The same limits the world uses for walking people in and out.
const newborn = 30_000,
  departure = 14_000;
const recent = 5_000;
// How long a cue may wait or play. A lead alone is worth less time than a walk.
const lifetime = { task: 7_000, arrival: 20_000, return: 18_000 };
const shortest = 4_500,
  longest = 24_000,
  linger = 1_600,
  rest = 6_000;

const here = (w) => !['finished', 'stopped', 'offline'].includes(w.state);

export function createDirector() {
  let known = new Map(),
    cues = [],
    shot = null,
    restUntil = 0;

  function cancel() {
    cues = [];
    shot = null;
    restUntil = 0;
  }

  // `now` is the clock of the workers' events, `time` the clock of follow(). An
  // initial snapshot only records where everyone stands.
  function cue(workers, now, time, initial = false) {
    const before = known,
      present = new Map(workers.map((w) => [w.id, w]));
    known = new Map();
    if (initial) cancel();
    const add = (kind, host, child) => {
      cues = cues.filter((c) => c.kind !== kind || c.host !== host || c.child !== child);
      cues.push({ kind, host, child, at: time, seen: false });
    };
    for (const w of workers) {
      const was = before.get(w.id),
        seen = was?.seen ?? 0;
      known.set(w.id, { state: w.state, seen: Math.max(seen, w.events.at(-1)?.at ?? 0) });
      if (initial || w.state === 'offline' || was?.state === 'offline') continue;
      const delegated = w.events.some(
        (e) => e.state === 'delegating' && e.outcome === 'start' && e.at > seen && now - e.at < recent,
      );
      if (delegated && here(w)) add('task', w.id);
      const host = present.get(w.parent);
      if (!host || !here(host)) continue;
      if (!was && w.state !== 'stopped' && now - (w.events[0]?.at ?? w.at) < newborn) add('arrival', host.id, w.id);
      if (w.state === 'finished' && (!was || here(was)) && now - w.at < departure) add('return', host.id, w.id);
    }
    // Once somebody answers the call, the walk is the story.
    cues = cues.filter(
      (c) => c.kind !== 'task' || !cues.some((o) => o.kind === 'arrival' && o.host === c.host && o.at >= c.at),
    );
  }

  function running(c, find, time) {
    if (time - c.at > lifetime[c.kind]) return false;
    const child = c.child && find(c.child);
    if (find(c.host)?.state === 'offline' || child?.state === 'offline') return false;
    if (c.kind === 'arrival') {
      // New hires wait inside the elevator, unseen, until it is their turn.
      c.seen ||= !!child;
      return !c.seen || !!child?.walk;
    }
    if (c.kind === 'return') {
      if (child && child.state !== 'finished') return false;
      const carrying = child?.action === 'folder';
      c.seen ||= carrying;
      return carrying || !c.seen;
    }
    return true;
  }
  const open = (host, time, second) => ({
    host,
    second,
    until: time + shortest,
    limit: time + longest,
    cast: new Set(),
  });

  // Who belongs in the picture: actors, and the desk a new hire is heading for.
  // An empty list holds the last picture; null means the whole office.
  function follow(actors, time) {
    if (!shot && !cues.length) return null;
    const find = (id) => actors.find((a) => a.id === id);
    cues = cues.filter((c) => running(c, find, time));
    const ready = (c) => find(c.host) && (c.kind !== 'return' || c.seen);
    if (shot) {
      if (time < shot.limit && cues.some((c) => c.host === shot.host && ready(c)))
        shot.until = Math.max(shot.until, time + linger);
      if (time >= shot.until) {
        // One other team may follow directly. After that the office gets a rest.
        const next = !shot.second && cues.find((c) => c.host !== shot.host && ready(c));
        shot = next ? open(next.host, time, true) : null;
        if (!shot) restUntil = time + rest;
      }
    } else if (time >= restUntil) {
      const next = cues.find(ready);
      if (next) shot = open(next.host, time, false);
    }
    if (!shot) return null;

    const live = cues.filter((c) => c.host === shot.host && ready(c));
    if (!live.length) return [];
    const marks = [find(shot.host)];
    for (const { kind, child } of live) {
      const a = child && find(child);
      if (!a) continue;
      marks.push(a);
      if (kind === 'arrival') {
        shot.cast.add(child);
        marks.push({ seat: a.seat });
      }
    }
    // Those who have just sat down stay in the picture while others walk in.
    for (const id of shot.cast) {
      const a = find(id);
      if (a && !a.walk) marks.push(a);
    }
    return marks;
  }

  return { cue, follow, cancel };
}

// Carries a view { x, y, w } toward a moving target. Three equal lags in a row start
// and stop softly, never overshoot, and take any frame rate. Position and width move
// in step, so a zoom between two views inside the room stays inside it.
const lag = 0.38;
export function createDolly({ x, y, w }) {
  const stages = Array.from({ length: 3 }, () => ({ x, y, w }));
  return {
    // The returned view is updated in place by the next step.
    step(to, seconds) {
      const k = 1 - Math.exp(-seconds / lag);
      let ahead = to;
      for (const stage of stages) {
        for (const key of ['x', 'y', 'w']) stage[key] += (ahead[key] - stage[key]) * k;
        ahead = stage;
      }
      return ahead;
    },
    near: (to) => stages.every((stage) => ['x', 'y', 'w'].every((key) => Math.abs(stage[key] - to[key]) < 0.1)),
  };
}
