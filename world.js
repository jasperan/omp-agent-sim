// Turns worker snapshots into people with desks, looks and walks.
// Real events drive every action. Breaks, briefings and folders are staged around
// them. Nobody leaves: whoever is done, or no longer in the feed, takes breaks.
import { chair, desks, door, floorDepth, lobby, originX, originY } from './campus.js';
import { inOffice, openFloor, route, sidestep } from './navigation.js';
import { createBreaks } from './breaks.js';
import { createProfiles, hash, variants } from './profiles.js';
import { nickname } from './names.js';

const recent = 15_000,
  newborn = 30_000,
  restBeforeYielding = 5_000;
const gestures = { smoke: 8, stretch: 5 };
const commands = new Set(['bash', 'eval']);
// A quick tool can start and end between two snapshots. Its worker still reacts
// for a moment, unless a more telling state has taken over.
const beatTime = 1.7,
  beatFresh = 5_000;
const beats = new Set(['reading', 'editing', 'searching', 'checking', 'running', 'planning', 'delegating', 'working']);
// The same for a cue. A delegation is confirmed some time after it started.
const cueTime = 2,
  cueFresh = 10_000;
const personalities = 6;
// Seconds to pack up a folder, to hand it over and to get out of bed.
const packing = 1.2,
  handover = 1.6,
  wakeTime = 0.9;
// Milliseconds a lead talks to new subagents, and those wait for a busy lead.
const talk = 3_000,
  patience = 12_000;
// Pixels from which people look up at someone coming in.
const earshot = 90;
const pensive = (w) => w.state === 'thinking' || w.state === 'working';

const deskCount = desks.length;
const laneOf = (seat) => ((seat % deskCount) - 2) * 2;

const finished = (w) => w.state === 'finished' || w.state === 'stopped';
const idle = (w) => (w.state === 'quiet' || finished(w)) && !w.approval;
const active = (w) => !idle(w) && w.state !== 'offline' && w.state !== 'waiting';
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
  out.hu = out.hv = 0;
  [out.u, out.v] = path[path.length - 1];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      size = span(a, b);
    if (!size) continue;
    const du = b[0] - a[0],
      dv = b[1] - a[1];
    out.dir = Math.sign(du - dv);
    out.hu = Math.sign(du);
    out.hv = Math.sign(dv);
    if (left <= size) {
      out.u = a[0] + (du * left) / size;
      out.v = a[1] + (dv * left) / size;
      break;
    }
    left -= size;
  }
  project(out);
}
function project(out) {
  out.x = originX + out.u - out.v;
  out.y = originY + (out.u + out.v) / 2;
}

export function createWorld({ replay = false, live = false } = {}) {
  const regulars = createProfiles(),
    people = new Map(),
    movers = new Set(),
    breaks = createBreaks();
  // Leads and the new subagents they are about to talk to. The first has the lobby.
  const meetings = [];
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
  // Wall time can jump after a server tick or a suspended tab. Only live entrances
  // and briefings use visible scene time; event freshness stays on the feed clock.
  let visibleMs = 0,
    lastSeconds = 0,
    lastEntry = -Infinity;
  function nextEntry(at) {
    lastEntry = Math.max(at, lastEntry + 700);
    return lastEntry;
  }
  const stageClock = (now) => (live ? visibleMs : now);
  function tripAge(trip, now) {
    if (trip.start === undefined) return 0;
    const staged = trip.kind === 'enter' || trip.kind === 'brief';
    return ((staged ? stageClock(now) : now) - trip.start) / 1000;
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
    for (const q of people.values()) if (q !== p && q.profile) worn[q.profile.look]++;
    p.profile = regulars.claim(p.actor, worn);
    p.hash = hash(p.profile.key);
    p.actor.seed = p.hash;
    p.actor.personality = (p.hash >>> 12) % personalities;
    dress(p);
  }
  function dress({ actor, profile, hash }) {
    if (actor.look !== profile.look) {
      const taken = new Set();
      for (const p of people.values()) if (p.actor !== actor) taken.add(p.actor.nickname);
      actor.nickname = nickname(profile.look, hash, taken);
    }
    actor.look = profile.look;
    actor.outfit = profile.outfit;
    actor.garment = profile.garment;
    actor.accessory = profile.accessory;
    actor.decor = profile.decor;
    actor.pastime = profile.pastime;
  }

  // The desk chosen for a regular, else the one they are used to, else -1.
  const wantedDesk = ({ profile }) => (profile.seat >= 0 ? profile.seat : profile.desk);
  function expected(seat, p) {
    for (const q of people.values())
      if (q !== p && q.actor.seat === undefined && q.profile && wantedDesk(q) === seat) return true;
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
    p.actor.seat = seat;
    places[seat] = p;
    movers.add(p);
    remember(p);
  }
  // A place on the open floor is nobody's regular one.
  function remember({ profile, actor }) {
    if (actor.seat < deskCount) regulars.settleAt(profile, actor.seat);
  }

  // People at work get the desks. Someone resting gives theirs up only when it is
  // needed, and nobody moves during a briefing or while a folder is on its way.
  function engaged(p) {
    if (p.trip?.meeting || p.trip?.kind === 'handoff' || meetings.some((m) => m.host === p)) return true;
    for (const q of people.values())
      if (q.trip?.host === p || (q.delivery && q.actor.parent === p.actor.id)) return true;
    return false;
  }
  const yielding = (q, now) => q.restingSince <= now - restBeforeYielding && !engaged(q);
  function openDesk(p, busy, now) {
    const wanted = wantedDesk(p);
    if (places[wanted] === null) return wanted;
    let best = -1;
    for (let i = 0; i < deskCount; i++) {
      const q = places[i];
      if (!q) return i;
      if (busy && yielding(q, now) && !(places[best]?.restingSince <= q.restingSince)) best = i;
    }
    return best;
  }
  function trade(p, to, now) {
    const from = p.actor.seat,
      q = places[to];
    places[to] = p;
    places[from] = q;
    relocate(p, to, now);
    if (q) relocate(q, from, now);
    while (places.length > deskCount && !places.at(-1)) places.pop();
  }
  // Someone away from the desk chosen for them moves once it is free, or its user
  // rests and has not chosen it too. Those resting on the open floor have to wait
  // until nobody at work needs it.
  function moveChosen(now) {
    for (const p of movers) {
      const to = p.profile.seat,
        from = p.actor.seat,
        q = places[to];
      if (p.actor.absent || to < 0 || to === from) {
        movers.delete(p);
        continue;
      }
      if (engaged(p) || (from >= deskCount && !active(p.actor))) continue;
      if (q && !(active(p.actor) && yielding(q, now) && (q.actor.absent || q.profile.seat !== to))) continue;
      movers.delete(p);
      trade(p, to, now);
    }
  }
  function balance(now) {
    moveChosen(now);
    for (const busy of [true, false])
      for (let from = deskCount; from < places.length; from++) {
        const p = places[from];
        if (!p || active(p.actor) !== busy || engaged(p)) continue;
        const to = openDesk(p, busy, now);
        if (to < 0) break;
        trade(p, to, now);
      }
  }
  function relocate(p, seat, now) {
    // Whoever is on a break finds the new place when they come back.
    const strolling = p.trip?.kind === 'stroll',
      here = strolling ? null : (locate(p, now) ?? { at: chair(p.actor.seat) });
    p.actor.seat = seat;
    movers.add(p);
    remember(p);
    if (here) p.trip = { kind: 'return', start: now, legs: walkTo(p, here, chair(seat), { speed: 90, most: 5 }) };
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
  // Where someone is while away from their chair, or null if they are in it. `hide`
  // means still inside the elevator, and `wake` is the leg that gets them out of bed.
  function locate(p, now) {
    const { trip, walk } = p;
    if (!trip) return null;
    if (trip.kind === 'held') return { at: door, hide: true };
    const age = tripAge(trip, now),
      // A break that is over lasts until the next frame.
      l = legAt(trip, age) ?? (trip.kind === 'stroll' ? trip.legs.at(-1) : undefined);
    if (!l) return null;
    if (age < l.from) return l.hide ? { at: door, hide: true } : null;
    place(walk, l, age);
    const at = [walk.u, walk.v];
    let wake;
    if (l.action === 'nap') wake = leg([at], 0, wakeTime, { waking: true, dir: l.dir });
    else if (l.waking && age < l.to) wake = leg([at], l.from - age, l.to - age, { waking: true, dir: l.dir });
    return { at, wake };
  }
  function walkTo(p, { at, hide, wake }, to, { speed = 110, most = Infinity, pause = 0 } = {}) {
    const legs = [];
    if (wake) legs.push(wake);
    else if (pause) legs.push(leg([at], 0, pause, { dir: p.walk.dir }));
    const path = way(at, to, p.actor.seat),
      start = legs[0]?.to ?? 0;
    legs.push(leg(path, start, start + Math.min(most, distance(path) / speed), { hide }));
    return legs;
  }
  function goHome(p, now, pace = { most: 4 }) {
    const here = locate(p, now);
    if (p.trip?.kind === 'stroll') breaks.schedule(p, now, false);
    p.trip = here && { kind: 'return', start: now, legs: walkTo(p, here, chair(p.actor.seat), pace) };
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
      .filter((spot) => spot[1] <= edge && inOffice(spot) && openFloor(spot));
    const apart = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
    const free = (spot) => {
      for (const q of people.values())
        if ((q.trip?.spot && apart(q.trip.spot, spot) < 9) || apart(chair(q.actor.seat), spot) < 14) return false;
      return true;
    };
    return spots.find(free) ?? spots[0] ?? [u, v];
  }
  function deliver(p, host, now) {
    const { seat } = p.actor,
      desk = chair(seat),
      [u, v] = chair(host.actor.seat);
    const spot = visitorSpot(host),
      there = way(desk, spot, seat),
      back = way(spot, desk, seat);
    const arrival = packing + distance(there) / 85,
      done = arrival + handover;
    const folder = { action: 'folder', since: packing };
    // Facing the host, whichever side that is on screen.
    const dir = spot[0] - u > spot[1] - v ? -1 : 1;
    p.delivery = false;
    p.trip = {
      kind: 'handoff',
      start: now,
      host,
      spot,
      legs: [
        leg(there, packing, arrival, folder),
        leg([spot], arrival, done, { ...folder, dir, handing: true }),
        leg(back, done, done + distance(back) / 85),
      ],
    };
  }
  // Finished subagents bring their folder once both sides are at their desks.
  function runErrands(now) {
    for (const p of people.values()) {
      if (!p.delivery) continue;
      const host = people.get(p.actor.parent);
      if (!host || host.actor.absent || host.actor.state === 'offline') p.delivery = false;
      else if (p.trip) {
        if (p.trip.kind === 'stroll') goHome(p, now);
      } else if (host.trip) {
        if (host.trip.kind === 'stroll') goHome(host, now);
      } else deliver(p, host, now);
    }
  }

  // New subagents wait for their lead in the lobby. Those who come while the
  // others are still there join them; more than fit go straight to their desks.
  function invite(p, host, now) {
    let m = meetings.find((m) => m.host === host);
    if (m?.hires.length === lobby.hires.length) return enter(p, now);
    if (!m) meetings.push((m = { host, hires: [], asked: undefined, open: false, called: false, since: undefined }));
    m.hires.push(p);
    p.trip = { kind: 'held', meeting: m, legs: [] };
  }
  const attends = (p, m) => p.trip?.meeting === m;
  function disband(m, now, briefed = false) {
    meetings.splice(meetings.indexOf(m), 1);
    if (attends(m.host, m)) goHome(m.host, now, { speed: 90, most: 6 });
    let n = 0;
    for (const p of m.hires) {
      if (!attends(p, m)) continue;
      if (p.trip.kind === 'held') enter(p, now);
      else goHome(p, now, { speed: 95, most: 6, pause: briefed ? 0.3 * n++ : 0 });
    }
  }
  function hold(kind, m, legs, to, dir, start) {
    const arrives = legs.at(-1).to;
    legs.push(leg([to], arrives, Infinity, { dir }));
    return { kind, meeting: m, start, arrives, legs };
  }
  function convene(now) {
    const clock = stageClock(now);
    for (const m of meetings.slice(1)) {
      m.asked ??= clock;
      if (clock - m.asked > patience) disband(m, now);
    }
    const [m] = meetings;
    if (!m) return;
    if (!m.open) {
      m.open = true;
      m.asked = clock;
    }
    const { host } = m;
    m.hires = m.hires.filter((p) => attends(p, m));
    const lost = host.actor.absent || finished(host.actor) || host.actor.state === 'offline',
      late = m.called ? !attends(host, m) : clock - m.asked > patience;
    if (!m.hires.length || lost || late) return disband(m, now);

    for (const p of m.hires) {
      if (p.trip.kind !== 'held') continue;
      const spot = lobby.hires.find((spot) => !m.hires.some((q) => q.trip.lobby === spot)),
        path = way(door, spot, p.actor.seat);
      const legs = [leg(path, 0, distance(path) / 75, { hide: true })];
      p.trip = hold('enter', m, legs, spot, 1, live ? undefined : nextEntry(now));
      p.trip.lobby = spot;
      m.since = undefined;
    }
    if (!m.called) {
      const free = !host.trip || host.trip.kind === 'stroll' || host.trip.kind === 'return';
      for (const q of people.values()) if (q.trip?.host === host) return;
      if (!free) return;
      m.called = true;
      const here = locate(host, now) ?? { at: chair(host.actor.seat) };
      host.trip = hold('brief', m, walkTo(host, here, lobby.lead), lobby.lead, -1, clock);
    }
    const arrived = ({ trip }) => trip.start !== undefined && (clock - trip.start) / 1000 >= trip.arrives;
    if (!arrived(host) || !m.hires.every(arrived)) return;
    m.since ??= clock;
    if (clock - m.since >= talk) disband(m, now, true);
  }

  // Sets off for a break, from the desk or from the last one. False if there is none.
  function stroll(p, now, clock) {
    if (p.gesture || p.delivery || now < p.outing.at || engaged(p)) return false;
    const { seat } = p.actor,
      from = p.trip?.at ?? chair(seat);
    let planned, plannedTo;
    const pathTo = (at) => {
      if (plannedTo !== at) {
        plannedTo = at;
        planned = way(from, at, seat);
      }
      return planned;
    };
    const willing = (q) =>
      !q.trip && !q.gesture && !q.delivery && idle(q.actor) && q.actor.keyframe === undefined && !engaged(q);
    const target = breaks.choose(p, now, clock, places, (at) => distance(pathTo(at)) / 66, willing);
    if (!target) return false;
    const { kind, partner, stay } = target,
      path = pathTo(target.at);
    let until = distance(path) / 66;
    if (partner) {
      const { person, at } = partner,
        along = way(chair(person.actor.seat), at, person.actor.seat);
      // Whoever is there first waits, and both stay equally long after that.
      until = Math.max(until, distance(along) / 66) + stay;
      setOff(person, kind, partner, along, until, now);
    } else until += stay;
    setOff(p, kind, target, path, until, now);
    return true;
  }
  function setOff(p, kind, { at, dir, slot }, path, until, now) {
    const time = distance(path) / 66,
      legs = [leg(path, 0, time), leg([at], time, until, { action: kind, since: time, dir })];
    if (kind === 'nap') legs.push(leg([at], until, until + wakeTime, { waking: true, dir }));
    p.trip = { kind: 'stroll', activity: kind, slot, at, start: now, until: now + until * 1000, legs };
  }

  function generation({ id, at, seq, active, tps }, now) {
    const p = people.get(id);
    if (!p || p.actor.absent || p.actor.state === 'offline') return;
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

  // What is known of someone who is not in the feed, without the work they had open.
  const archive = ({ id, name, project, role, parent, provider, at, events, ...last }) => ({
    id, name, project, role, parent, provider, at, events: events ?? [],
    state: finished(last) ? last.state : 'quiet',
    tool: '',
    intent: '',
    absent: true,
  });
  function retire(p, now) {
    const { actor, last } = p,
      wasIdle = idle(actor);
    for (const key of Object.keys(last)) delete actor[key];
    p.last = archive(last);
    Object.assign(actor, p.last, { approval: false, beacon: false });
    p.successAt = undefined;
    p.stroke = p.gesture = p.beat = p.cue = null;
    p.restingSince ??= now;
    p.startsIdle = !wasIdle;
  }
  // Notes the cues of a worker. Each is shown once, and only while it is news.
  function hear(p, events, now, silent) {
    const { told } = p;
    p.told = new Set();
    if (silent) p.cue = null;
    for (const e of events) {
      if (!e.cue) continue;
      const key = `${e.at}|${e.tool}|${e.cue}`;
      p.told.add(key);
      if (!silent && !told.has(key) && now - e.at <= cueFresh) p.cue = { name: e.cue, at: now };
    }
  }
  // A message from their lead gets a subagent out of a break and back to the desk.
  function readMail(workers, now, initial) {
    for (const { mail } of workers)
      for (const { at, from, to, received } of mail ?? []) {
        if (!received) continue;
        const p = people.get(to);
        if (!p || p.actor.parent !== from || at <= p.calledAt) continue;
        p.calledAt = at;
        if (initial || now - at > recent || p.actor.state === 'offline') continue;
        if (p.trip?.kind === 'stroll') goHome(p, now);
        else if (idle(p.actor)) breaks.schedule(p, now, false);
      }
  }

  function sync(workers, memory, now, initial = false) {
    const shelf = memory ?? {};
    const present = new Set();
    for (const w of workers) if (!w.absent) present.add(w.id);
    for (const [id, p] of people) if (!present.has(id) && !p.actor.absent) retire(p, now);

    const arrivals = [];
    for (const worker of workers) {
      let p = people.get(worker.id);
      const fresh = !p;
      // An absent worker was restored from an earlier visit. We may know more by now.
      if (!fresh && worker.absent) continue;
      const w = worker.absent ? archive(worker) : worker;
      if (fresh) {
        p = {
          actor: { walk: null, action: '', actionAge: 0, beat: '', beatAge: 0, cue: '', cueAge: 0, absent: false },
          last: w,
          profile: undefined,
          hash: 0,
          eager: false,
          restingSince: undefined,
          startsIdle: false,
          newborn: false,
          trip: null,
          delivery: false,
          handing: undefined,
          gesture: null,
          beat: null,
          cue: null,
          told: new Set(),
          calledAt: -Infinity,
          outing: null,
          outings: 0,
          seen: 0,
          walk: { x: 0, y: 0, u: 0, v: 0, hu: 0, hv: 0, dir: 1, moving: true },
          aim: { u: 0, v: 0 },
          aside: { u: 0, v: 0 },
        };
        people.set(w.id, p);
        arrivals.push(p);
      }
      const wasIdle = !fresh && idle(p.actor),
        wasFinished = !fresh && finished(p.actor),
        wasOffline = p.actor.state === 'offline',
        returns = p.actor.absent;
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
      hear(p, w.events, now, fresh || initial || returns || wasOffline || w.state === 'offline');
      Object.assign(p.actor, w);
      p.last = w;
      p.actor.absent = w.absent === true;
      p.actor.approval = w.approval === true;
      p.actor.beacon = w.state === 'blocked' && !!w.openTools?.some((call) => call.tool === 'ask');
      p.seen = Math.max(p.seen, w.events.at(-1)?.at ?? 0);
      if (gesture) p.gesture = { name: gesture, at: now };
      if (initial || !pensive(w)) p.beat = null;
      else if (beat) p.beat = { name: beat, at: now };

      p.restingSince = active(w) ? undefined : (p.restingSince ?? now);
      p.startsIdle = idle(w) && !wasIdle;
      p.newborn = fresh && !initial && !w.absent && now - (w.events[0]?.at ?? w.at) < newborn;
      if (!idle(w) && (p.trip?.kind === 'stroll' || p.trip?.kind === 'handoff')) goHome(p, now);
      // Only a finish we witnessed brings a folder.
      const witnessed = fresh ? p.newborn : !wasFinished && !wasOffline && !returns;
      if (w.state !== 'finished' || !w.parent) p.delivery = false;
      else if (!initial && witnessed && now - w.at < recent) p.delivery = true;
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
      const { actor } = p,
        host = p.newborn && !finished(actor) && actor.state !== 'offline' && people.get(actor.parent);
      // An initial feed suppresses historical cues, not the walk into a live office.
      // Those who had finished long before we saw them have been here all along.
      if (actor.absent) p.trip = null;
      else if (initial ? !live || idle(actor) || actor.state === 'offline' : finished(actor) && now - actor.at > recent)
        p.trip = null;
      else if (host && !host.actor.absent && !finished(host.actor) && host.actor.state !== 'offline')
        invite(p, host, now);
      else enter(p, now);
    }
    for (const p of people.values()) {
      if (p.startsIdle) {
        p.eager = p.profile.customized;
        breaks.schedule(p, now, true);
      }
      p.startsIdle = false;
    }
    readMail(workers, now, initial);

    const { stats } = floor;
    stats.completed = stats.passed = stats.peak = stats.tasks = 0;
    for (const { completed, passed, peak, tasks = 0 } of Object.values(shelf)) {
      stats.tasks += tasks;
      stats.completed += completed;
      stats.passed += passed;
      stats.peak = Math.max(stats.peak, peak);
    }
    for (const { actor } of people.values()) actor.visits = own(own(shelf, actor.project)?.visits, actor.name) ?? 0;
    if (!replay) regulars.save();
  }

  // Workers who are no longer in the feed, as they were last seen.
  function residents() {
    const list = [];
    for (const { actor, last } of people.values()) if (actor.absent) list.push(last);
    return list;
  }

  // A copy of someone's traits, or null for those we have not seen.
  // `seat` is the desk chosen for them, or -1 when they pick one themselves.
  function profile(id) {
    const known = people.get(id)?.profile;
    if (!known) return null;
    const { look, outfit, garment, accessory, decor, pastime, seat } = known;
    return { look, outfit, garment, accessory, decor, pastime, seat };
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

  // How those who are shown react to each other: walkers make room, people look up
  // at arrivals, a lead takes the folder or turns to the subagents it waits for.
  const shown = [],
    walks = [];
  function react(seconds) {
    walks.length = 0;
    for (const p of shown) {
      const { walk, seat } = p.actor;
      if (walk) walks.push(walk);
      const [u, v] = walk ? [walk.u, walk.v] : chair(seat);
      p.x = u - v;
      p.y = (u + v) / 2;
      p.visitor = null;
    }
    const ease = 1 - Math.exp(-Math.max(0, seconds - lastSeconds) / 0.15);
    // All look first and move afterwards, so the order does not matter.
    for (const { actor, aim } of shown) if (actor.walk) sidestep(aim, actor.walk, walks);
    for (const { actor, aim, aside } of shown) {
      if (!actor.walk) {
        aside.u = aside.v = 0;
        continue;
      }
      aside.u += (aim.u - aside.u) * ease;
      aside.v += (aim.v - aside.v) * ease;
      actor.walk.u += aside.u;
      actor.walk.v += aside.v;
      project(actor.walk);
    }
    for (const p of shown) {
      if (p.handing === undefined) continue;
      const { host } = p.trip,
        a = host.actor;
      if (a.walk || a.absent || a.state === 'offline') continue;
      host.visitor = p;
      a.accept = Math.max(a.accept ?? 0, p.handing);
    }
    for (const p of shown) {
      const a = p.actor;
      const occupied = a.walk?.moving || a.briefing || a.action === 'nap' || a.waking !== undefined;
      if (occupied || a.keyframe !== undefined || a.state === 'offline') continue;
      const closest = (reach, wanted) => {
        let found = null;
        for (const q of shown) {
          if (q === p || !wanted(q)) continue;
          const away = Math.hypot(q.x - p.x, q.y - p.y);
          if (away >= reach) continue;
          reach = away;
          found = q;
        }
        return found;
      };
      const other =
        p.visitor ??
        closest(earshot, (q) => q.trip?.kind === 'enter' && q.actor.walk?.moving) ??
        (a.state === 'waiting' ? closest(Infinity, (q) => q.actor.parent === a.id) : null);
      const side = other ? other.x - p.x : 0;
      a.glance = Math.abs(side) < 6 ? 0 : Math.sign(side);
    }
  }

  // The floor and its actors are reused between frames.
  const view = [floor];
  function floors(now, seconds, still) {
    visibleMs = seconds * 1000;
    floor.actors.length = shown.length = 0;
    if (still) {
      lastEntry = -Infinity;
      meetings.length = 0;
    }
    balance(now);
    if (!still) {
      convene(now);
      runErrands(now);
    }
    for (const p of people.values()) {
      const a = p.actor;
      a.walk = null;
      a.action = '';
      a.actionAge = 0;
      a.beat = '';
      a.beatAge = 0;
      a.cue = '';
      a.cueAge = 0;
      a.glance = 0;
      a.accept = a.waking = p.handing = undefined;
      a.briefing = false;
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
      if (still) {
        // Paused people sit at their desks and stay there on resume. What they
        // were about to show is not made up for later.
        if (p.trip?.kind === 'stroll') breaks.schedule(p, now, false);
        p.trip = p.cue = null;
        p.delivery = false;
        floor.actors.push(a);
        continue;
      }
      if (!p.trip && idle(a) && a.keyframe === undefined) stroll(p, now, seconds);
      let age = 0,
        l;
      if (p.trip) {
        if (p.trip.kind === 'held') continue;
        if (p.trip.start === undefined) p.trip.start = nextEntry(visibleMs);
        age = tripAge(p.trip, now);
        l = legAt(p.trip, age);
        // One break leads to the next until there is work or no place is free.
        if (!l && p.trip.kind === 'stroll') {
          if (!stroll(p, now, seconds)) goHome(p, now, { speed: 66 });
          age = 0;
          l = p.trip && legAt(p.trip, age);
        }
        if (!l) {
          if (p.trip?.kind === 'handoff' && idle(a)) breaks.schedule(p, now, true);
          p.trip = null;
        }
      }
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
        const progress = (age - l.from) / (l.to - l.from);
        if (l.waking) a.waking = progress;
        if (l.handing) p.handing = progress;
        a.briefing = p.trip.meeting?.since !== undefined;
      } else if (p.gesture) {
        const since = (now - p.gesture.at) / 1000;
        if (since < gestures[p.gesture.name]) {
          a.action = p.gesture.name;
          a.actionAge = since;
        } else p.gesture = null;
      }
      if (p.beat && !l && !a.action) {
        const since = Math.max(0, (now - p.beat.at) / 1000);
        if (since < beatTime) {
          a.beat = p.beat.name;
          a.beatAge = since;
        } else p.beat = null;
      }
      if (p.cue) {
        const since = (now - p.cue.at) / 1000;
        if (since >= 0 && since < cueTime) {
          a.cue = p.cue.name;
          a.cueAge = since;
        } else p.cue = null;
      }
      floor.actors.push(a);
      shown.push(p);
    }
    if (!still) react(seconds);
    lastSeconds = seconds;
    return view;
  }
  // Only rename the presentation copy. Profiles, history and routing use OMP identity.
  function display(worker) {
    const { nickname, visits } = people.get(worker.id).actor;
    return { ...worker, name: nickname, visits };
  }
  return { sync, floors, generation, profile, customize, display, residents };
}
