// Decides whom the camera follows: a lead handing out work, the new hire walking
// in, and a folder on its way back. Snapshots announce these moments; what the
// office then shows decides when each one starts and ends.

// The same limits the world uses for walking people in and out.
const newborn = 30_000,
  departure = 14_000;
const recent = 5_000;
// `lifetime` is how long a cue may wait or play. A lead alone is worth less time than a walk.
const follow = {
  lifetime: { task: 7_000, arrival: 20_000, return: 18_000 },
  shortest: 4_500,
  longest: 24_000,
  linger: 1_600,
  rest: 6_000,
};
// The screensaver holds every picture longer. It also welcomes hires without a lead,
// stays while a lead briefs them, and looks in on tool calls after a long wide hold.
export const cinema = {
  lifetime: { task: 10_000, arrival: 35_000, return: 24_000, tool: 10_000 },
  shortest: 14_000,
  longest: 45_000,
  linger: 6_000,
  rest: 8_000,
  // How long a hire and their lead may both sit still before the briefing is over.
  briefing: 3_000,
  wide: 40_000,
};

const here = (w) => !['finished', 'stopped', 'offline'].includes(w.state);
const story = (c) => c.kind !== 'tool';

export function createDirector(pace = follow) {
  let known = new Map(),
    cues = [],
    shot = null,
    restUntil = 0,
    wideUntil = 0;

  function cancel() {
    cues = [];
    shot = null;
    restUntil = wideUntil = 0;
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
      cues.push({ kind, host, child, at: time, seen: false, moved: -Infinity });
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
      const used = (e) =>
        e.tool && e.state !== 'delegating' && e.outcome !== 'unknown' && e.at > seen && now - e.at < recent;
      if (pace.wide && here(w) && w.events.some(used)) add('tool', w.id);
      const host = present.get(w.parent),
        led = host && here(host);
      if (!led && !pace.wide) continue;
      // A hire without a lead is the host of their own arrival.
      if (!was && w.state !== 'stopped' && now - (w.events[0]?.at ?? w.at) < newborn)
        add('arrival', led ? host.id : w.id, w.id);
      if (!led) continue;
      if (w.state === 'finished' && (!was || here(was)) && now - w.at < departure) add('return', host.id, w.id);
    }
    // Once somebody answers the call, the walk is the story.
    cues = cues.filter(
      (c) => c.kind !== 'task' || !cues.some((o) => o.kind === 'arrival' && o.host === c.host && o.at >= c.at),
    );
  }

  function running(c, find, time) {
    if (time - c.at > pace.lifetime[c.kind]) return false;
    const child = c.child && find(c.child),
      host = find(c.host);
    if (host?.state === 'offline' || child?.state === 'offline') return false;
    if (c.kind === 'tool') return !host || here(host);
    if (c.kind === 'arrival') {
      // New hires wait inside the elevator, unseen, until it is their turn.
      c.seen ||= !!child;
      if (!c.seen || child?.walk || (pace.briefing && host?.walk)) {
        if (c.seen) c.moved = time;
        return true;
      }
      return !!pace.briefing && time - c.moved < pace.briefing;
    }
    if (c.kind === 'return') {
      if (child && child.state !== 'finished') return false;
      const carrying = child?.action === 'folder';
      c.seen ||= carrying;
      return carrying || !c.seen;
    }
    return true;
  }
  // An `aside` shows a tool call. Any story may interrupt it.
  const open = (cue, time, second) => ({
    host: cue.host,
    aside: !story(cue),
    second,
    until: time + pace.shortest,
    limit: time + pace.longest,
    cast: new Set(),
  });

  // Who belongs in the picture: actors, and the desk a new hire is heading for.
  // An empty list holds the last picture; null means the whole office.
  function follow(actors, time) {
    if (!shot && !cues.length) return null;
    const find = (id) => actors.find((a) => a.id === id);
    cues = cues.filter((c) => running(c, find, time));
    const ready = (c) => find(c.host) && (c.kind !== 'return' || c.seen);
    const telling = (c) => story(c) && ready(c);
    if (shot?.aside) {
      const next = cues.find(telling);
      if (next) shot = open(next, time, false);
    }
    if (shot) {
      if (time < shot.limit && cues.some((c) => c.host === shot.host && telling(c)))
        shot.until = Math.max(shot.until, time + pace.linger);
      if (time >= shot.until) {
        // One other team may follow directly. After that the office gets a rest.
        const next = !shot.second && cues.find((c) => c.host !== shot.host && telling(c));
        shot = next ? open(next, time, true) : null;
        if (!shot) {
          restUntil = time + pace.rest;
          wideUntil = time + (pace.wide ?? 0);
        }
      }
    } else if (time >= restUntil) {
      const next = cues.find(telling) ?? (time >= wideUntil && cues.find(ready));
      if (next) shot = open(next, time, false);
    }
    if (!shot) return null;

    const live = cues.filter((c) => c.host === shot.host && (shot.aside || story(c)) && ready(c));
    if (!live.length) return [];
    const host = find(shot.host),
      marks = [host];
    // A lead on the way to a briefing also walks back, so their seat stays in the picture.
    if (pace.briefing && host.walk && live.some((c) => c.kind === 'arrival')) marks.push({ seat: host.seat });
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
// in step, so a zoom between two views inside the room stays inside it. `lag` is in seconds.
export function createDolly({ x, y, w }, lag = 0.38) {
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
