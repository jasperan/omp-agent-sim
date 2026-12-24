// Turns worker snapshots into people with desks, looks and walks.
// Real events drive every action. Only strolls are invented, and only for idle workers.
import { seats, seatAt } from './studio.js';

const departure = 14,
  handover = 1.6,
  restBeforeLeaving = 2.4;
const recent = 15_000,
  newborn = 30_000,
  restBeforeYielding = 5_000;
const storeKey = 'after-hours:favorites',
  storeLimit = 400;
const gestures = { phone: 6, smoke: 8, stretch: 5 };
const commands = new Set(['bash', 'eval']);
// A quick tool can start and end between two snapshots. Its worker still reacts
// for a moment, unless a more telling state has taken over.
const beatTime = 1.7,
  beatFresh = 5_000;
const beats = new Set(['reading', 'editing', 'searching', 'checking', 'running', 'planning', 'delegating', 'working']);
const pensive = (w) => w.state === 'thinking' || w.state === 'working';

const strolls = ['water', 'vending', 'train', 'arcade'];
const props = {
  vending: { at: [17, 130], dir: -1, stay: 5 },
  water: { at: [257, 12], dir: 1, stay: 6 },
  arcade: { at: [17, 45], dir: -1, stay: 11 },
};
const windows = [66, 143, 220];
const trainLoop = 94,
  trainGone = 19.5;

const finished = (w) => w.state === 'finished' || w.state === 'stopped';
const idle = (w) => w.state === 'quiet' || w.state === 'waiting';
const active = (w) => !finished(w) && !idle(w) && w.state !== 'offline';
const own = (object, key) => (object && Object.hasOwn(object, key) ? object[key] : undefined);
function hash(text) {
  let n = 2166136261;
  for (let i = 0; i < text.length; i++) n = Math.imul(n ^ text.charCodeAt(i), 16777619);
  return n >>> 0;
}

// Walks are planned on the floor and projected when shown. On screen u runs down
// to the right and v down to the left, half a pixel down for each pixel across.
const originX = 212,
  originY = 53,
  unit = Math.hypot(1, 0.5);
// The first seats are cubicles. Everyone else finds a place on the open floor.
const chairs = [];
function chair(i) {
  if (chairs[i]) return chairs[i];
  const [x, y] = seatAt(i),
    across = (x - originX) / 2,
    down = y - originY;
  return (chairs[i] = [down + across, down - across]);
}
const deskCount = seats.length,
  cubicles = seats.map((_, i) => chair(i));
const door = [6, 88];
// Aisles run along u: behind the back row, between the rows and in front. More follow
// as rows of people sitting on the floor push the room forward.
const aisles = [14, 80, 164],
  frontV = 202,
  frontStep = 60;
// Columns run along v and lead to the next aisle: beside and between the cubicles,
// between the people sitting in front of them, then between those further out.
const columns = [17, 96, 180, 266],
  frontColumns = [17, 83, 124, 165, 204, 242],
  outerColumns = [17, 61, 103, 145, 187, 229];
const columnsAfter = (aisle) => (aisle < 2 ? columns : aisle === 2 ? frontColumns : outerColumns);
const laneOf = (seat) => ((seat % deskCount) - 2) * 2;
const aisleV = (aisle, lane) => (aisles[aisle] ?? frontV + (aisle - 3) * frontStep) + (aisle === 1 ? lane : lane / 2);
// The aisles someone can walk to along v. Cubicles only open toward the next one.
function exits([u, v]) {
  for (let row = 0; row < 2; row++) {
    const seatV = cubicles[row * 3][1];
    if (v <= seatV - 34) return [row];
    if (v < seatV + 10)
      return cubicles.some(([seatU]) => u > seatU - 33 && u < seatU + 34) ? [row + 1] : [row, row + 1];
  }
  const behind = v < frontV ? 2 : 3 + Math.floor((v - frontV) / frontStep);
  return [behind, behind + 1];
}
const openFloor = ([u, v]) =>
  u > 4 &&
  u < 272 &&
  v > 4 &&
  !cubicles.some(([seatU, seatV]) => u > seatU - 33 && u < seatU + 34 && v > seatV - 34 && v < seatV + 10);
// How many people sitting on the open floor a path would walk over.
function bumps(path, crowd) {
  let n = 0;
  for (const [u, v] of crowd)
    for (let i = 1; i < path.length; i++) {
      const [au, av] = path[i - 1],
        [bu, bv] = path[i];
      if (
        u > Math.min(au, bu) - 6 &&
        u < Math.max(au, bu) + 6 &&
        v > Math.min(av, bv) - 6 &&
        v < Math.max(av, bv) + 6
      ) {
        n++;
        break;
      }
    }
  return n;
}
// A short way, with a fair detour around anyone sitting in it.
const detour = 60;
function route(a, b, lane, crowd) {
  const from = exits(a),
    to = exits(b);
  if (a[0] === b[0] && from.some((i) => to.includes(i))) return [a, b];
  let best,
    least = Infinity;
  for (const i of from)
    for (const j of to) {
      const path = [a, [a[0], aisleV(i, lane)]],
        step = Math.sign(j - i);
      let u = a[0];
      for (let k = i; k !== j; k += step) {
        const v0 = aisleV(k, lane),
          v1 = aisleV(k + step, lane);
        u = nearestColumn(columnsAfter(Math.min(k, k + step)), u, b[0], v0, v1, crowd);
        path.push([u, v0], [u, v1]);
      }
      path.push([b[0], aisleV(j, lane)], b);
      const cost = distance(path) + detour * bumps(path, crowd);
      if (cost < least) {
        best = path;
        least = cost;
      }
    }
  return best;
}
function nearestColumn(choices, from, to, v0, v1, crowd) {
  let best,
    least = Infinity;
  for (const u of choices) {
    const across = Math.abs(from - u) + Math.abs(to - u);
    const cost =
      across * unit +
      detour *
        bumps(
          [
            [u, v0],
            [u, v1],
          ],
          crowd,
        );
    if (cost < least) {
      best = u;
      least = cost;
    }
  }
  return best;
}
// Screen pixels along a path. Every step follows u or v, and both project alike.
const span = (a, b) => (Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1])) * unit;
function distance(path) {
  let n = 0;
  for (let i = 1; i < path.length; i++) n += span(path[i - 1], path[i]);
  return n;
}
// A leg runs from..to seconds into a trip. Before a `hide` leg the worker is
// inside the elevator; before any other leg they are still at their desk.
const leg = (path, from, to, extra) => ({ path, from, to, length: distance(path), ...extra });
const legAt = (trip, age) => trip.legs.find((l) => age < l.to);
function place(out, l, age) {
  const { path } = l;
  let left = (l.length * (age - l.from)) / (l.to - l.from);
  out.dir = l.dir ?? 1;
  out.moving = l.length > 0;
  [out.u, out.v] = path[path.length - 1];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      size = span(a, b);
    if (!size) continue;
    const du = b[0] - a[0],
      dv = b[1] - a[1];
    out.dir = Math.sign(du - dv);
    if (left <= size) {
      out.u = a[0] + (du * left) / size;
      out.v = a[1] + (dv * left) / size;
      break;
    }
    left -= size;
  }
  out.x = originX + out.u - out.v;
  out.y = originY + (out.u + out.v) / 2;
}

function loadFavorites() {
  try {
    return new Map(JSON.parse(localStorage.getItem(storeKey)) ?? []);
  } catch {
    return new Map();
  } // Storage may be blocked or damaged. Desks still work.
}

export function createWorld() {
  const favorites = loadFavorites(),
    people = new Map();
  // Every project shares one office. Places run past the cubicles for as long as needed.
  const floor = {
    id: 'office',
    project: 'After Hours',
    number: 1,
    phase: 0,
    actors: [],
    stats: { completed: 0, passed: 0, peak: 0 },
  };
  const places = Array(deskCount).fill(null);
  let lastEntry = 0,
    unsaved = false;

  function way(a, b, seat) {
    const crowd = [];
    for (let i = deskCount; i < places.length; i++) {
      const spot = chair(i);
      if (places[i] && String(spot) !== String(a) && String(spot) !== String(b)) crowd.push(spot);
    }
    return route(a, b, laneOf(seat), crowd);
  }

  function settle(p) {
    const { actor } = p;
    const favorite = p.key && favorites.get(p.key);
    const wanted = actor.seat ?? favorite?.[0],
      free = places.indexOf(null);
    const seat = wanted < deskCount && places[wanted] === null ? wanted : free < 0 ? places.length : free;
    // Nobody needs a double until all six looks are in the office.
    const worn = Array(6).fill(0);
    for (const q of places) if (q) worn[q.actor.look]++;
    const fewest = Math.min(...worn);
    let look = actor.look ?? favorite?.[1] ?? p.hash % 6;
    for (let i = 0; i < 6 && worn[look] !== fewest; i++) look = (look + 1) % 6;
    p.inside = true;
    actor.seat = seat;
    actor.look = look;
    places[seat] = p;
    remember(p);
  }
  // A namesake working at the same time never replaces the first one's desk.
  // A place on the open floor is nobody's regular one.
  function remember({ key, actor }) {
    if (!key || actor.seat >= deskCount || favorites.has(key)) return;
    favorites.set(key, [actor.seat, actor.look]);
    if (favorites.size > storeLimit) favorites.delete(favorites.keys().next().value);
    unsaved = true;
  }
  function vacate(seat) {
    places[seat] = null;
    while (places.length > deskCount && !places.at(-1)) places.pop();
  }
  function release(p) {
    if (!p.inside) return;
    vacate(p.actor.seat);
    p.inside = false;
    p.trip = null;
    p.gesture = null;
    p.beat = null;
  }

  // People at work get the cubicles. Someone resting gives theirs up only when
  // it is needed, and nobody moves while a visitor is on the way to them.
  function awaited(p) {
    for (const q of people.values()) if (q.trip?.host === p) return true;
    return false;
  }
  function openDesk(busy, now) {
    let best = -1,
      since = now - restBeforeYielding;
    for (let i = 0; i < deskCount; i++) {
      const q = places[i];
      if (!q) return i;
      if (busy && !q.leaving && q.restingSince <= since && !awaited(q)) {
        best = i;
        since = q.restingSince;
      }
    }
    return best;
  }
  function balance(now) {
    for (const busy of [true, false])
      for (let from = deskCount; from < places.length; from++) {
        const p = places[from];
        if (!p || p.leaving || finished(p.actor) || active(p.actor) !== busy || awaited(p)) continue;
        const to = openDesk(busy, now);
        if (to < 0) break;
        const q = places[to];
        places[to] = p;
        places[from] = q;
        relocate(p, to, now);
        if (q) relocate(q, from, now);
      }
    if (places.length > deskCount && !places.at(-1)) vacate(places.length - 1);
  }
  function relocate(p, seat, now) {
    const back = homeward(p, now),
      here = back?.path[0] ?? chair(p.actor.seat),
      strolling = p.trip?.kind === 'stroll';
    p.actor.seat = seat;
    remember(p);
    const path = way(here, chair(seat), seat);
    p.trip = {
      kind: 'return',
      start: now,
      legs: [leg(path, 0, Math.min(5, distance(path) / 90), { hide: back?.hide })],
    };
    if (strolling) planNextStroll(p, now);
    else if (p.outing) aim(p);
  }

  function enter(p, now) {
    const { seat } = p.actor;
    // Several new hires step out of the elevator one at a time.
    lastEntry = Math.max(now, lastEntry + 700);
    const from = (lastEntry - now) / 1000,
      path = way(door, chair(seat), seat);
    p.trip = {
      kind: 'enter',
      start: now,
      legs: [leg(path, from, from + Math.max(4, distance(path) / 110), { hide: true })],
    };
  }
  // The leg that brings someone back to their chair, or nothing if they are in it.
  function homeward(p, now) {
    if (!p.trip) return;
    const age = (now - p.trip.start) / 1000,
      l = legAt(p.trip, age),
      { seat } = p.actor;
    if (!l || (age < l.from && !l.hide)) return;
    if (age < l.from) return leg(way(door, chair(seat), seat), 0, 2, { hide: true });
    place(p.walk, l, age);
    const path = way([p.walk.u, p.walk.v], chair(seat), seat);
    return leg(path, 0, Math.min(2, distance(path) / 90));
  }
  function goHome(p, now) {
    const back = homeward(p, now);
    if (p.trip?.kind === 'stroll') planNextStroll(p, now);
    p.trip = back ? { kind: 'return', start: now, legs: [back] } : null;
  }
  // Where a visitor stands. Beside a cubicle: behind the chair first, then past the
  // end of the desk, then a step further out. On the open floor: any free side.
  function visitorSpot(host) {
    const { seat } = host.actor,
      [u, v] = chair(seat);
    const steps =
      seat < deskCount
        ? [
            [-20, 20],
            [42, 22],
            [-20, 29],
            [42, 31],
            [-20, 38],
            [42, 40],
          ]
        : [
            [-24, 0],
            [0, 24],
            [24, 0],
            [0, -24],
            [-34, 0],
            [0, 34],
          ];
    // The floor may end just in front of the row the host sits in.
    const edge = Math.max(184, v);
    const spots = steps.map(([du, dv]) => [u + du, v + dv]).filter((spot) => spot[1] <= edge && openFloor(spot));
    const apart = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
    const free = (spot) => {
      for (const q of people.values())
        if (q.inside && ((q.trip?.spot && apart(q.trip.spot, spot) < 9) || apart(chair(q.actor.seat), spot) < 14))
          return false;
      return true;
    };
    return spots.find(free) ?? spots[0] ?? [u, v];
  }
  function leave(p, now, deliver) {
    const back = homeward(p, now),
      { seat, parent } = p.actor,
      desk = chair(seat);
    const host = deliver && p.actor.state === 'finished' ? people.get(parent) : undefined;
    const legs = back ? [back] : [];
    p.leaving = true;
    if (!host?.inside || host.leaving) {
      const path = way(desk, door, seat),
        time = Math.min(6, distance(path) / 75);
      legs.push(leg(path, departure - time, departure));
      p.trip = { kind: 'leave', start: now, legs };
      return;
    }
    if (host.trip?.kind === 'stroll') goHome(host, now);
    const spot = visitorSpot(host),
      [u, v] = chair(host.actor.seat);
    const there = way(desk, spot, seat),
      out = way(spot, door, seat);
    const travel = distance(there) + distance(out),
      speed = Math.max(75, travel / (departure - restBeforeLeaving - handover));
    const start = departure - handover - travel / speed,
      arrival = start + distance(there) / speed;
    const folder = { action: 'folder', since: start };
    legs.push(leg(there, start, arrival, folder));
    // Facing the host, whichever side that is on screen.
    const dir = spot[0] - u > spot[1] - v ? -1 : 1;
    legs.push(leg([spot], arrival, arrival + handover, { ...folder, dir }));
    legs.push(leg(out, arrival + handover, departure));
    p.trip = { kind: 'leave', start: now, host, spot, legs };
  }

  function planStroll(p, now, soonest, spread) {
    const kind = strolls[(p.hash + p.outings++) % strolls.length];
    const target = props[kind] ?? { at: [windows[p.actor.seat % 3], 10], dir: 1 };
    const from = now + soonest,
      at = from + ((p.hash + p.outings * 9973) % (spread + 1));
    p.outing = { kind, target, path: null, time: 0, from, at, by: from + spread };
    aim(p);
  }
  // An outing starts from the current chair.
  function aim({ actor: { seat }, outing }) {
    outing.path = way(chair(seat), outing.target.at, seat);
    outing.time = distance(outing.path) / 48;
  }
  function planNextStroll(p, now) {
    planStroll(p, now, 45_000, 40_000);
  }
  function stroll(p, now, clock) {
    const { kind, target, path, time, from, at, by } = p.outing;
    if (now < (kind === 'train' ? from : at) || p.gesture) return;
    // One person at a time per attraction.
    if (places.some((q) => q?.trip?.kind === 'stroll' && q.outing.kind === kind)) return;
    let { stay } = target;
    if (kind === 'train') {
      const arrival = (clock + time) % trainLoop;
      if (arrival < 6 || arrival > 11) {
        // No train during this break, so do the next thing instead.
        if (now >= by) planStroll(p, now, 0, 0);
        return;
      }
      stay = trainGone - arrival;
    }
    p.trip = {
      kind: 'stroll',
      start: now,
      legs: [
        leg(path, 0, time),
        leg([path[path.length - 1]], time, time + stay, { action: kind, since: time, dir: target.dir }),
        leg(path.toReversed(), time + stay, time * 2 + stay),
      ],
    };
  }

  function sync(workers, memory, now, initial = false) {
    const shelf = memory ?? {};
    const present = new Set(workers.map((w) => w.id));
    for (const [id, p] of people) {
      if (present.has(id)) continue;
      if (initial || !p.inside) {
        release(p);
        people.delete(id);
      } else if (!p.leaving) leave(p, now, false);
    }

    const arrivals = [],
      exits = [];
    for (const w of workers) {
      let p = people.get(w.id);
      const fresh = !p,
        done = finished(w);
      if (fresh) {
        const key = JSON.stringify([w.project, w.role, w.name]);
        p = {
          actor: { walk: null, action: '', actionAge: 0, beat: '', beatAge: 0 },
          key: w.id.startsWith('demo-') ? null : key,
          hash: hash(key),
          inside: false,
          restingSince: undefined,
          trip: null,
          gesture: null,
          beat: null,
          outing: null,
          outings: 0,
          leaving: false,
          seen: 0,
          walk: { x: 0, y: 0, u: 0, v: 0, dir: 1, moving: true },
        };
        people.set(w.id, p);
      } else if (p.key && p.actor.role !== w.role) {
        // An agent becomes a coder at its first edit. Its desk follows the new role.
        p.key = JSON.stringify([w.project, w.role, w.name]);
        if (p.inside) remember(p);
      }
      const wasIdle = !fresh && idle(p.actor);
      let gesture, beat;
      if (!fresh && !initial)
        for (const e of w.events) {
          if (e.at <= p.seen || now - e.at > recent) continue;
          if (e.outcome === 'failed' && commands.has(e.tool)) gesture = 'smoke';
          if (e.outcome === 'tests-passed') gesture = 'stretch';
          if (beats.has(e.state) && e.outcome !== 'unknown' && now - e.at <= beatFresh) beat = e.state;
        }
      Object.assign(p.actor, w);
      p.seen = Math.max(p.seen, w.events.at(-1)?.at ?? 0);
      if (gesture && p.inside) p.gesture = { name: gesture, at: now };
      if (initial || !pensive(w)) p.beat = null;
      else if (beat && p.inside) p.beat = { name: beat, at: now };

      p.restingSince = active(w) ? undefined : (p.restingSince ?? now);
      p.startsIdle = idle(w) && (!wasIdle || !p.inside);
      if (!p.inside) {
        // Someone who had already left before we looked does not walk through again.
        if (done && (!fresh || initial || now - w.at > departure * 1000)) p.leaving = true;
        else {
          p.leaving = false;
          arrivals.push(p);
        }
      } else if (p.leaving && !done) {
        p.leaving = false;
        goHome(p, now);
      } else if (p.trip?.kind === 'stroll' && !idle(w)) goHome(p, now);
      if (done && !p.leaving) exits.push(p);
      p.newborn = fresh && !initial && now - (w.events[0]?.at ?? w.at) < newborn;
    }

    // People at work choose first, and among them regulars claim their own desks.
    arrivals.sort((a, b) => active(b.actor) - active(a.actor) || favorites.has(b.key) - favorites.has(a.key));
    for (const p of arrivals) settle(p);
    balance(now);
    for (const p of arrivals) {
      if (initial) p.trip = null;
      else enter(p, now);
    }
    for (const p of people.values()) {
      if (p.startsIdle && p.inside) planStroll(p, now, 9_000, 15_000);
      p.startsIdle = false;
    }
    for (const p of arrivals) {
      const parent = p.newborn && people.get(p.actor.parent);
      if (!parent?.inside || parent.leaving) continue;
      if (parent.trip?.kind === 'stroll') goHome(parent, now);
      parent.gesture = { name: 'phone', at: now };
    }
    for (const p of exits) leave(p, now, !initial);

    const { stats } = floor;
    stats.completed = stats.passed = stats.peak = 0;
    for (const { completed, passed, peak } of Object.values(shelf)) {
      stats.completed += completed;
      stats.passed += passed;
      stats.peak = Math.max(stats.peak, peak);
    }
    for (const { actor } of people.values()) actor.visits = own(own(shelf, actor.project)?.visits, actor.name) ?? 0;
    if (unsaved) {
      unsaved = false;
      try {
        localStorage.setItem(storeKey, JSON.stringify([...favorites]));
      } catch {
        /* Blocked or full storage only costs the memory of desks. */
      }
    }
  }

  // The floor and its actors are reused between frames.
  const view = [floor];
  function floors(now, seconds, still) {
    floor.actors.length = 0;
    balance(now);
    for (const p of people.values()) {
      if (!p.inside) continue;
      const a = p.actor;
      a.walk = null;
      a.action = '';
      a.actionAge = 0;
      a.beat = '';
      a.beatAge = 0;
      if (!still && !p.trip && !p.leaving && idle(a)) stroll(p, now, seconds);
      let age = 0,
        l;
      if (p.trip) {
        age = (now - p.trip.start) / 1000;
        l = legAt(p.trip, age);
        if (!l || (still && p.trip.kind === 'stroll')) {
          if (p.trip.kind === 'leave') {
            release(p);
            continue;
          }
          if (p.trip.kind === 'stroll') planNextStroll(p, now);
          p.trip = null;
          l = undefined;
        }
      }
      if (still) l = undefined;
      if (l && age < l.from) {
        if (l.hide) continue;
        l = undefined;
      }
      if (l) {
        place(p.walk, l, age);
        a.walk = p.walk;
        if (l.action) {
          a.action = l.action;
          a.actionAge = age - l.since;
        }
      } else if (p.gesture && !still) {
        const since = (now - p.gesture.at) / 1000;
        if (since < gestures[p.gesture.name]) {
          a.action = p.gesture.name;
          a.actionAge = since;
        } else p.gesture = null;
      }
      if (p.beat && !still && !l && !a.action && !p.leaving) {
        const since = Math.max(0, (now - p.beat.at) / 1000);
        if (since < beatTime) {
          a.beat = p.beat.name;
          a.beatAge = since;
        } else p.beat = null;
      }
      floor.actors.push(a);
    }
    return view;
  }
  return { sync, floors };
}
