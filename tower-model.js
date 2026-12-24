// The office as a building: which floors it has, who is on them, and what the
// records say happened there. People move by elevator, a few seconds behind the
// work that sent them. Nothing here draws.
import { openWork, results, rests } from './work-log.js';

export const rooms = [
  { id: 'roof', name: 'Garden & observatory', kinds: ['cloud'], about: 'Cloud operations go out by satellite dish. The rest is for fresh air.' },
  { id: 'library', name: 'Research library', kinds: ['research'], about: 'Web research, and scouts reading and searching.' },
  { id: 'ci', name: 'Testing workshop', kinds: ['test'], about: 'Test runs on a belt. Only a recorded pass gets the stamp.' },
  { id: 'git', name: 'Git archive', kinds: ['commit', 'push', 'pr', 'review'], about: 'Commits on the shelves, pushes in the tubes, pull requests and reviews at the desk.' },
  { id: 'dock', name: 'Container dock', kinds: ['container', 'deploy'], about: 'Container work at the crane, deployments on the launch pad.' },
  { id: 'exchange', name: 'Network & model exchange', kinds: ['network'], about: 'Network calls through the switches, and a booth for each model provider in use.' },
  { id: 'operations', name: 'Operations room', kinds: [], about: 'One display for each project, and a light for the Oracle room.' },
  { id: 'archive', name: 'Context archive', kinds: ['compact'], about: 'One labelled box for every recorded compaction.' },
];
export const roomInfo = new Map(rooms.map((room) => [room.id, room]));
const podium = [['archive'], ['exchange', 'operations'], ['git', 'dock'], ['library', 'ci']];
const byKind = new Map(rooms.flatMap(({ id, kinds }) => kinds.map((kind) => [kind, id])));
const study = new Set(['read', 'search', 'research']);

export const kindWords = {
  test: ['Tests running', 'Tests passed', 'Tests failed'], commit: ['Committing', 'Commit recorded', 'Commit failed'],
  push: ['Pushing', 'Push sent', 'Push failed'], pr: ['Working on a pull request', 'Pull request delivered', 'Pull request failed'],
  review: ['Reviewing', 'Review returned', 'Review failed'], container: ['Container work', 'Container work done', 'Container work failed'],
  deploy: ['Deploying', 'Deployment confirmed', 'Deployment failed'], cloud: ['Cloud operation', 'Cloud operation done', 'Cloud operation failed'],
  network: ['Network call', 'Network reply received', 'Network call failed'], research: ['Researching the web', 'Research returned', 'Research failed'],
  compact: ['Packing context', 'Context compacted', 'Compaction failed'], read: ['Reading files', 'Files read', 'Read failed'],
  search: ['Searching', 'Search finished', 'Search failed'], edit: ['Editing', 'Edit confirmed', 'Edit failed'],
  create: ['Writing a new file', 'File created', 'File not created'], job: ['Background job', 'Background job done', 'Background job failed'],
};
export function describe(kind, result) {
  const words = kindWords[kind];
  return result === undefined ? words[0] : result === 'done' ? words[1] : result === 'failed' ? words[2] : 'Test command ended, no pass recorded';
}

// Scouts read and search in the library, reviewers at the review desk. Everyone
// off shift is in the chill annex beside the main studio.
export function roomFor(worker, kind) {
  if (study.has(kind)) {
    if (worker.role === 'reviewer') return 'git';
    if (worker.role === 'scout') return 'library';
  }
  return byKind.get(kind);
}
const dwell = 15_000; // How long someone stays after a result.
export const floorOf = (project) => `project:${project}`;
export function whereabouts(w, now) {
  if (rests(w)) return 'studio';
  let at = -Infinity, room;
  for (const c of openWork(w)) {
    const next = !c.background && c.kind && roomFor(w, c.kind);
    if (next && c.at >= at) [at, room] = [c.at, next];
  }
  if (room) return room;
  const last = results(w).findLast((r) => roomFor(w, r.kind));
  return last && now - last.at < dwell ? roomFor(w, last.kind) : floorOf(w.project);
}

// Projects keep the floor they were first given. New ones are built on top.
const mostDark = 8;
export function createFloors() {
  let order = [], hidden = 0;
  return {
    get hidden() {
      return hidden;
    },
    plan(workers, memory, reset) {
      if (reset) order = [];
      const staffed = new Set(workers.filter((w) => !w.absent).map((w) => w.project)),
        dark = new Set([...workers.map((w) => w.project), ...Object.keys(memory ?? {})].filter((p) => !staffed.has(p)));
      const rank = (p) => memory?.[p]?.completed ?? 0,
        kept = new Set([...dark].filter((p) => order.includes(p)).slice(0, mostDark));
      for (const p of [...dark].sort((a, b) => rank(b) - rank(a) || a.localeCompare(b))) if (kept.size < mostDark) kept.add(p);
      hidden = dark.size - kept.size;
      order = order.filter((p) => staffed.has(p) || kept.has(p));
      const known = new Set(order);
      order.push(...[...staffed, ...kept].filter((p) => !known.has(p)).sort((a, b) => a.localeCompare(b)));

      const floors = [];
      const add = (id, level, side, extra) => floors.push({ id, level, side, number: level + (side < 0 ? 'A' : side > 0 ? 'B' : ''), ...extra });
      podium.forEach((ids, i) => ids.forEach((id, j) => add(id, i + 1, ids.length > 1 ? j * 2 - 1 : 0, { type: 'room', name: roomInfo.get(id).name })));
      const base = podium.length + 1;
      order.forEach((project, i) => add(floorOf(project), base + (i >> 1), i % 2 ? 1 : -1, { type: 'project', name: project, project }));
      const top = base + Math.ceil(order.length / 2);
      add('studio', top, 0, { type: 'studio', name: 'Studio & chill annex' });
      add('roof', top + 1, 0, { type: 'room', name: roomInfo.get('roof').name, number: 'R' });
      return floors.sort((a, b) => b.level - a.level || a.side - b.side);
    },
  };
}

// One car, one trip at a time. All times are in scene seconds.
const perLevel = 0.42, leave = 2.2, doors = 0.8, patience = 9;
export function createTower() {
  const people = new Map(), planner = createFloors();
  let floors = [], byId = new Map(), facts = new Map(), mode, clock = -Infinity, seen = 0, workers = [], still = false;
  let trips = [], level = 1, freeAt = -Infinity;

  function slotIn(floor, person) {
    const used = new Set();
    for (const q of people.values()) if (q !== person && (q.trip?.to ?? q.floor) === floor) used.add(q.slot);
    for (let i = 0; ; i++) if (!used.has(i)) return i;
  }
  function settle(person, floor, arrived) {
    person.slot = slotIn(floor, person);
    person.floor = floor;
    person.trip = null;
    person.arrived = arrived;
  }
  function send(person, to, scene) {
    const a = byId.get(person.floor)?.level, b = byId.get(to).level;
    if (a === undefined || still) return settle(person, to);
    // Rooms on one level share a landing, and a long queue means the stairs.
    if (a === b || freeAt - scene > patience) return settle(person, to, scene);
    const start = Math.max(scene, freeAt), called = start + Math.abs(level - a) * perLevel,
      pick = Math.max(called, start + leave), ride = pick + doors, land = ride + Math.abs(b - a) * perLevel, end = land + doors;
    person.trip = { id: person.id, to, from: person.floor, slot: person.slot, a, b, rest: level, start, called, pick, ride, land, end };
    person.slot = slotIn(to, person);
    trips.push(person.trip);
    level = b;
    freeAt = end;
  }
  // Brings the building up to the given moment.
  function step(scene, now) {
    const jumped = scene < clock || Math.abs(now - seen) > 20_000;
    clock = scene;
    seen = now;
    if (jumped) reset();
    for (const w of workers) {
      const person = people.get(w.id);
      if (person.trip && scene >= person.trip.land) {
        person.floor = person.trip.to;
        person.arrived = person.trip.land + doors / 2;
        person.trip = null;
      }
      const wanted = whereabouts(w, now);
      if (!byId.has(person.floor)) settle(person, wanted);
      else if (!person.trip && wanted !== person.floor) send(person, wanted, scene);
    }
    trips = trips.filter((t) => scene < t.end);
    if (!trips.length) freeAt = Math.min(freeAt, scene);
  }
  // Everyone is simply where they belong.
  function reset() {
    trips = [];
    freeAt = -Infinity;
    people.clear();
    for (const w of workers) {
      const person = { id: w.id, floor: undefined, trip: null, slot: 0, arrived: undefined };
      people.set(w.id, person);
      settle(person, whereabouts(w, seen));
    }
    level = byId.get('studio')?.level ?? 1;
  }
  function gather(now) {
    facts = new Map(floors.map(({ id }) => [id, { open: [], log: [] }]));
    for (const w of workers) {
      for (const c of openWork(w)) {
        const room = c.kind && roomFor(w, c.kind);
        if (room) facts.get(room).open.push({ ...c, worker: w });
      }
      for (const r of results(w)) {
        const room = roomFor(w, r.kind);
        if (room && r.at <= now + 2000) facts.get(room).log.push({ ...r, worker: w });
      }
    }
    for (const { open, log } of facts.values()) {
      open.sort((a, b) => a.at - b.at);
      log.sort((a, b) => b.at - a.at);
    }
  }

  return {
    update(view) {
      const next = `${!!view.demo}|${!!view.replay}|${!!view.online}`,
        // A replay can be wound to another time between two snapshots.
        fresh = next !== mode || view.now < seen - 2000 || view.now > seen + 20_000,
        moved = next !== mode;
      mode = next;
      still = !!view.still;
      workers = view.workers ?? [];
      floors = planner.plan(workers, view.memory, moved);
      byId = new Map(floors.map((f) => [f.id, f]));
      const present = new Set(workers.map((w) => w.id));
      for (const [id, person] of people) {
        if (present.has(id)) continue;
        if (person.trip) {
          trips = trips.filter((t) => t !== person.trip);
          freeAt = trips.at(-1)?.end ?? -Infinity;
        }
        people.delete(id);
      }
      seen = view.now;
      for (const w of workers) {
        if (people.has(w.id)) continue;
        const person = { id: w.id, floor: undefined, trip: null, slot: 0, arrived: undefined };
        people.set(w.id, person);
        settle(person, whereabouts(w, view.now));
      }
      // Paused motion and a different source both start from a settled house.
      if (fresh || still) reset();
      gather(view.now);
    },
    step,
    settle: reset,
    get floors() {
      return floors;
    },
    get hidden() {
      return planner.hidden;
    },
    floor: (id) => byId.get(id),
    facts: (id) => facts.get(id),
    // Who is on a floor now: { id, slot, phase, k }, where phase is in, at or out.
    on(id, scene) {
      const list = [];
      for (const person of people.values()) {
        const { trip } = person;
        if (person.floor !== id) continue;
        if (!trip || scene < trip.start) {
          const since = person.arrived === undefined ? Infinity : scene - person.arrived;
          list.push({ id: person.id, slot: trip?.slot ?? person.slot, phase: since < leave ? 'in' : 'at', k: Math.max(0, since / leave) });
        } else if (scene < trip.ride)
          list.push({ id: person.id, slot: trip.slot, phase: 'out', k: Math.min(1, (scene - trip.pick + leave) / leave) });
      }
      return list.sort((a, b) => a.slot - b.slot);
    },
    // Where the car is, how far its doors are open, and who rides in it.
    lift(scene) {
      const t = trips.find((t) => scene < t.end);
      if (!t || scene < t.start) return { level: t?.rest ?? level, open: 0, rider: undefined };
      const along = (from, to, a, b) => (b > a ? from + (to - from) * Math.min(1, (scene - a) / (b - a)) : to);
      const wing = (a, b) => Math.min(1, 4 * Math.min((scene - a) / (b - a), (b - scene) / (b - a)));
      if (scene < t.pick) return { level: along(t.rest, t.a, t.start, t.called), open: 0, rider: undefined };
      if (scene < t.ride) return { level: t.a, open: wing(t.pick, t.ride), rider: undefined };
      if (scene < t.land) return { level: along(t.a, t.b, t.ride, t.land), open: 0, rider: t.id };
      return { level: t.b, open: wing(t.land, t.end), rider: undefined };
    },
  };
}
