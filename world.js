// Turns worker snapshots into people with desks, looks and walks.
// Real events drive every action. Only strolls are invented, and only for idle workers.
import { chair, desks, door, floorDepth, originX, originY } from './campus.js';
import { route, openFloor } from './navigation.js';
import { createBreaks } from './breaks.js';
import { createProfiles, hash, variants } from './profiles.js';

const animalNames = ['Fox', 'Frog', 'Raccoon', 'Hare', 'Kingfisher', 'Bear'];
const departure = 14,
  handover = 1.6,
  restBeforeLeaving = 2.4;
const recent = 15_000,
  newborn = 30_000,
  restBeforeYielding = 5_000;
const gestures = { phone: 6, smoke: 8, stretch: 5 };
const commands = new Set(['bash', 'eval']);
// A quick tool can start and end between two snapshots. Its worker still reacts
// for a moment, unless a more telling state has taken over.
const beatTime = 1.7,
  beatFresh = 5_000;
const beats = new Set(['reading', 'editing', 'searching', 'checking', 'running', 'planning', 'delegating', 'working']);
const pensive = (w) => w.state === 'thinking' || w.state === 'working';

const deskCount = desks.length;
const laneOf = (seat) => ((seat % deskCount) - 2) * 2;

const finished = (w) => w.state === 'finished' || w.state === 'stopped';
const idle = (w) => w.state === 'quiet';
const active = (w) => !finished(w) && !idle(w) && w.state !== 'offline' && w.state !== 'waiting';
const own = (object, key) => (object && Object.hasOwn(object, key) ? object[key] : undefined);

// Walks are planned on the floor and projected when shown. On screen u runs down
// to the right and v down to the left, half a pixel down for each pixel across.
const unit = Math.hypot(1, 0.5);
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

export function createWorld({ replay = false, live = false } = {}) {
  const regulars = createProfiles(),
    people = new Map(),
    movers = new Set(),
    breaks = createBreaks();
  // All projects share one office, including the open seating beyond the desks.
  const floor = {
    id: 'office',
    project: 'After Hours',
    number: 1,
    phase: 0,
    actors: [],
    stats: { completed: 0, passed: 0, peak: 0 },
  };
  const places = Array(deskCount).fill(null);
  // Wall time can jump after a server tick or a suspended tab. Only live
  // entrances use visible scene time; event freshness stays on the feed clock.
  let visibleMs = 0,
    lastEntry = -Infinity;
  function nextEntry(at) {
    lastEntry = Math.max(at, lastEntry + 700);
    return lastEntry;
  }
  function tripAge(trip, now) {
    if (trip.start === undefined) return 0;
    return ((live && trip.kind === 'enter' ? visibleMs : now) - trip.start) / 1000;
  }

  function way(a, b, seat) {
    const crowd = [];
    for (let i = deskCount; i < places.length; i++) {
      const spot = chair(i);
      if (places[i] && String(spot) !== String(a) && String(spot) !== String(b)) crowd.push(spot);
    }
    return route(a, b, laneOf(seat), crowd);
  }

  function introduce(p) {
    const worn = Array(variants).fill(0);
    for (const q of people.values()) if (q !== p && q.profile && (q.inside || !q.leaving)) worn[q.profile.look]++;
    p.profile = regulars.claim(p.actor, worn);
    p.hash = hash(p.profile.key);
    dress(p);
  }
  function dress({ actor, profile }) {
    if (actor.look !== profile.look) {
      const animal = animalNames[profile.look];
      const taken = new Set();
      for (const p of people.values()) if (p.actor !== actor && (p.inside || !p.leaving)) taken.add(p.actor.nickname);
      actor.nickname = animal;
      for (let n = 2; taken.has(actor.nickname); n++) actor.nickname = `${animal} ${n}`;
    }
    actor.look = profile.look;
    actor.outfit = profile.outfit;
    actor.decor = profile.decor;
    actor.pastime = profile.pastime;
  }

  // The desk chosen for a regular, else the one they are used to, else -1.
  const wantedDesk = ({ profile }) => (profile.seat >= 0 ? profile.seat : profile.desk);
  function expected(seat, p) {
    for (const q of people.values())
      if (q !== p && !q.inside && !q.leaving && q.profile && wantedDesk(q) === seat) return true;
    return false;
  }
  function settle(p) {
    let seat = wantedDesk(p);
    if (places[seat] !== null) {
      // Leave the desks of others who are just coming in, if there is a choice.
      seat = places.findIndex((q, i) => i < deskCount && !q && !expected(i, p));
      if (seat < 0) seat = places.indexOf(null);
      if (seat < 0) seat = places.length;
    }
    p.inside = true;
    p.actor.seat = seat;
    places[seat] = p;
    movers.add(p);
    remember(p);
  }
  // A place on the open floor is nobody's regular one.
  function remember({ profile, actor }) {
    if (actor.seat < deskCount) regulars.settleAt(profile, actor.seat);
  }
  function vacate(seat) {
    places[seat] = null;
    while (places.length > deskCount && !places.at(-1)) places.pop();
  }
  function release(p) {
    if (!p.inside) return;
    regulars.release(p.profile, p.actor.id);
    vacate(p.actor.seat);
    p.inside = false;
    p.trip = null;
    p.gesture = null;
    p.beat = null;
  }

  // People at work get the desks. Someone resting gives theirs up only when
  // it is needed, and nobody moves while a visitor is on the way to them.
  function awaited(p) {
    for (const q of people.values()) if (q.trip?.host === p) return true;
    return false;
  }
  function openDesk(p, busy, now) {
    const wanted = wantedDesk(p);
    if (places[wanted] === null) return wanted;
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
  // Someone away from the desk chosen for them moves once it is free. Those
  // resting on the open floor have to wait until nobody at work needs it.
  function moveChosen(now) {
    for (const p of movers) {
      const to = p.profile.seat,
        from = p.actor.seat;
      if (!p.inside || p.leaving || to < 0 || to === from) {
        movers.delete(p);
        continue;
      }
      if (places[to] || finished(p.actor) || awaited(p) || (from >= deskCount && !active(p.actor))) continue;
      movers.delete(p);
      places[to] = p;
      vacate(from);
      relocate(p, to, now);
    }
  }
  function balance(now) {
    moveChosen(now);
    for (const busy of [true, false])
      for (let from = deskCount; from < places.length; from++) {
        const p = places[from];
        if (!p || p.leaving || finished(p.actor) || active(p.actor) !== busy || awaited(p)) continue;
        const to = openDesk(p, busy, now);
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
    movers.add(p);
    remember(p);
    const path = way(here, chair(seat), seat);
    p.trip = {
      kind: 'return',
      start: now,
      legs: [leg(path, 0, Math.min(5, distance(path) / 90), { hide: back?.hide })],
    };
    if (strolling) breaks.schedule(p, now, false);
  }

  function enter(p, now) {
    const { seat } = p.actor;
    const path = way(door, chair(seat), seat);
    p.trip = {
      kind: 'enter',
      // A live arrival starts on its first draw, not the preceding frame.
      start: live ? undefined : nextEntry(now),
      legs: [leg(path, 0, Math.max(4, distance(path) / 110), { hide: true })],
    };
  }
  // The leg that brings someone back to their chair, or nothing if they are in it.
  function homeward(p, now) {
    if (!p.trip) return;
    const age = tripAge(p.trip, now),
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
    if (p.trip?.kind === 'stroll') breaks.schedule(p, now, false);
    p.trip = back ? { kind: 'return', start: now, legs: [back] } : null;
  }
  // Where a visitor stands. Beside a desk: behind the chair first, then past the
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
    const edge = Math.max(floorDepth - 8, v);
    const mirrored = seat >= 3 && seat < deskCount;
    const spots = steps
      .map(([du, dv]) => (mirrored ? [u + dv, v + du] : [u + du, v + dv]))
      .filter((spot) => spot[1] <= edge && openFloor(spot));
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
    regulars.release(p.profile, p.actor.id);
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

  function stroll(p, now, clock) {
    if (p.gesture) return;
    const { seat } = p.actor;
    if (now < p.outing.at) return;
    let planned, plannedTo;
    const target = breaks.choose(p, now, clock, places, (at) => {
      plannedTo = at;
      planned = way(chair(seat), at, seat);
      return distance(planned) / 66;
    });
    if (!target) return;
    const { kind, at, stay, dir } = target;
    const path = plannedTo === at ? planned : way(chair(seat), at, seat);
    const time = distance(path) / 66;
    p.trip = {
      kind: 'stroll',
      activity: kind,
      start: now,
      legs: [
        leg(path, 0, time),
        leg([at], time, time + stay, { action: kind, since: time, dir }),
        leg(path.toReversed(), time + stay, time * 2 + stay),
      ],
    };
  }

  function generation({ id, at, seq, active, tps }, now) {
    const p = people.get(id);
    if (!p?.inside || p.leaving || p.actor.state === 'offline') return;
    if (at < p.pulseAt || (at === p.pulseAt && seq <= p.seq)) return;
    p.seq = seq;
    p.pulseAt = at;
    if (!active || now - at > 240) {
      p.stroke = null;
      return;
    }
    if (p.trip?.kind === 'stroll') goHome(p, now);
    const previous = p.stroke;
    // A burst without a token count gives one key contact, not a synthetic rate.
    const phase =
      previous && at - previous.at < 240 ? previous.phase + (tps ? ((at - previous.at) * keyRate(tps)) / 1000 : 2) : 0;
    p.stroke = { at, phase, tps };
  }
  // Compress measured output into the range the 20 fps pixel animation can show.
  const keyRate = (tps) => Math.min(16, 2 * Math.sqrt(tps));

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
        p = {
          actor: { walk: null, action: '', actionAge: 0, beat: '', beatAge: 0 },
          profile: undefined,
          hash: 0,
          eager: false,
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
      }
      const wasIdle = !fresh && idle(p.actor);
      if (initial || w.state === 'offline') {
        p.successAt = undefined;
        p.stroke = null;
      } else if (!fresh) {
        // Several events can share a millisecond. Count completions at that time,
        // not every packet carrying the same tail of history.
        const last = w.events.findLast((e) => e.tool && (e.outcome === 'ok' || e.outcome === 'tests-passed'));
        if (last && last.at >= p.seen && now - last.at < 2000) {
          const count = (events) =>
            events.filter((e) => e.at === last.at && e.tool && (e.outcome === 'ok' || e.outcome === 'tests-passed'))
              .length;
          if (last.at > p.seen || count(w.events) > count(p.actor.events)) p.successAt = now;
        }
      }
      if (!pensive(w) && !idle(w)) p.stroke = null;
      let gesture, beat;
      if (!fresh && !initial)
        for (const e of w.events) {
          if (e.at <= p.seen || now - e.at > recent) continue;
          if (e.outcome === 'failed' && commands.has(e.tool)) gesture = 'smoke';
          if (e.outcome === 'tests-passed') gesture = 'stretch';
          if (beats.has(e.state) && e.outcome !== 'unknown' && now - e.at <= beatFresh) beat = e.state;
        }
      Object.assign(p.actor, w);
      p.actor.beacon = w.state === 'blocked' && !!w.openTools?.some((call) => call.tool === 'ask');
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
        introduce(p);
        goHome(p, now);
      } else if (p.trip?.kind === 'stroll' && !idle(w)) goHome(p, now);
      if (done && !p.leaving) exits.push(p);
      p.newborn = fresh && !initial && now - (w.events[0]?.at ?? w.at) < newborn;
    }

    // Returning sessions take their own profiles before namesakes and newcomers do.
    for (const p of arrivals.toSorted((a, b) => regulars.familiarity(b.actor) - regulars.familiarity(a.actor)))
      introduce(p);
    // People at work choose first, and among them those with a desk of their own.
    const claimOf = ({ profile }) => (profile.seat >= 0 ? 2 : Number(profile.desk >= 0));
    arrivals.sort((a, b) => active(b.actor) - active(a.actor) || claimOf(b) - claimOf(a));
    for (const p of arrivals) settle(p);
    balance(now);
    for (const p of arrivals) {
      // An initial feed suppresses historical cues, not the walk into a live
      // office. Already-present workers aren't in arrivals on reconnect.
      if (initial && (!live || idle(p.actor) || p.actor.state === 'offline')) p.trip = null;
      else enter(p, now);
    }
    for (const p of people.values()) {
      if (p.startsIdle && p.inside) {
        p.eager = p.profile.customized;
        breaks.schedule(p, now, true);
      }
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
    if (!replay) regulars.save();
  }

  // A copy of someone's traits, or null for those who left before we looked.
  // `seat` is the desk chosen for them, or -1 when they pick one themselves.
  function profile(id) {
    const known = people.get(id)?.profile;
    if (!known) return null;
    const { look, outfit, decor, pastime, seat } = known;
    return { look, outfit, decor, pastime, seat };
  }
  // Applies the valid traits in `patch` at once and saves them. A new desk is
  // taken as soon as it is free, now or on a later visit.
  function customize(id, patch, now) {
    const p = people.get(id);
    if (!p?.profile) return null;
    const accepted = regulars.customize(p.profile, patch);
    for (const q of people.values()) if (q.profile === p.profile) dress(q);
    if (accepted.includes('pastime')) p.eager = true;
    if (accepted.includes('seat')) {
      movers.add(p);
      balance(now);
    }
    regulars.save();
    return profile(id);
  }

  // The floor and its actors are reused between frames.
  const view = [floor];
  function floors(now, seconds, still) {
    visibleMs = seconds * 1000;
    if (still) lastEntry = -Infinity;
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
      const stroke = p.stroke;
      a.keyframe = undefined;
      if (stroke && !still && now - stroke.at < 240) {
        const elapsed = Math.max(0, now - stroke.at);
        a.keyframe = Math.floor(
          stroke.phase + (stroke.tps ? (keyRate(stroke.tps) * elapsed) / 1000 : Number(elapsed >= 80)),
        );
      }
      const successAge = now - p.successAt;
      a.check = successAge >= 0 && successAge < 500 ? successAge / 500 : undefined;
      if (!still && !p.trip && !p.leaving && idle(a) && a.keyframe === undefined) stroll(p, now, seconds);
      let age = 0,
        l;
      if (p.trip) {
        if (!still && p.trip.start === undefined) p.trip.start = nextEntry(visibleMs);
        age = tripAge(p.trip, now);
        l = legAt(p.trip, age);
        // Paused arrivals are already drawn seated. Never rewind them to
        // the elevator on resume. Departures still expire on schedule.
        if (!l || (still && p.trip.kind !== 'leave')) {
          if (p.trip.kind === 'leave') {
            release(p);
            continue;
          }
          if (p.trip.kind === 'stroll') breaks.schedule(p, now, false);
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
  // Only rename the presentation copy. Profiles, history and routing use OMP identity.
  function display(worker) {
    const { nickname, visits } = people.get(worker.id).actor;
    return { ...worker, name: nickname ?? animalNames[hash(worker.id) % variants], visits };
  }
  return { sync, floors, generation, profile, customize, display };
}
