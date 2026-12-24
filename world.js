// Turns worker snapshots into people with desks, looks and walks.
// Real events drive every action. Breaks, briefings and folders are staged around
// them. Idle workers rest in the annex, then take the elevator home. Their profiles
// and work history stay available when they are away.
import { capacity, chair, desks, door, floorDepth, lobby, originX, originY } from './campus.js';
import { chillEntry, chillSpot } from './chill.js';
import { inAnnex, inOffice, openFloor, route, sidestep } from './navigation.js';
import { choose, vacancies } from './breaks.js';
import { createBonds, teammates, visit } from './bonds.js';
import { createProfiles, hash, variants } from './profiles.js';
import { nickname } from './names.js';
import { attire } from './outfits.js';
import { rests } from './work-log.js';

const recent = 15_000,
  newborn = 30_000,
  restBeforeYielding = 5_000;
// How long somebody without work stays at the desk, plus up to `straggling` more so a
// team does not get up as one. Everybody is offline while the feed is lost, which is
// often over in a moment.
const restBeforeLeaving = 2_000,
  straggling = 1_500,
  lostBeforeLeaving = 10_000;
// Inactivity is measured from real events, never staged walks or conversations.
const idleLimit = 5 * 60_000,
  exitSpacing = 600;
// Tokens can arrive shortly before the state that explains them, or after it.
const typingGrace = 1_500;
// How long a finished subagent waits for the lead to be free to take the folder.
const deliveryPatience = 20_000;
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
// Seconds a returning subagent and the lead clap hands after that.
const applause = 0.9;
// Seconds to get out of the chair for a break, and other changes of posture.
const riseTime = 0.7,
  sitTime = 0.9,
  startTime = 0.3,
  stopTime = 0.35,
  turnTime = 0.25;
// Seconds a reaction shows. A weaker one never cuts a fresh stronger one short.
const reactions = {
  frustrated: [3, 5],
  failed: [2.4, 5],
  passed: [2.4, 5],
  return: [3.4, 4],
  compact: [2.6, 4],
  delegating: [2.6, 4],
  finished: [2.6, 3],
  resume: [1.2, 2],
  success: [1.2, 1],
};
// Milliseconds after which a command counts as a long one.
const longRunning = 12_000;
// Pixels a second on a stroll within the annex, and on the way there and back. Those far
// from the bridge walk faster instead of being away for longer.
const pace = 66,
  leaving = { speed: 80, most: 14 },
  returning = { speed: 140, most: 6 };
// Seconds of a wave, and before the same person waves again.
const waveTime = 1.1,
  waveRest = 40;
const greeting = 34;
// Seconds a visit in the annex takes, and somebody woken stays up. Milliseconds between
// two visits by the same person: at least the first, up to the sum of both.
const visits = { toast: 7, cheer: 7.5, notebook: 3.4, coffee: 1.9, wake: 1.8 + wakeTime },
  stayingUp = 12,
  visitWait = [60_000, 75_000];
// How long a lead celebrates and a gift stays with somebody.
const celebrating = 2_800,
  giftTime = 90_000;
// Milliseconds a lead talks to new subagents, and those wait for a busy lead.
const talk = 3_000,
  patience = 12_000;
// Pixels from which people look up at someone coming in.
const earshot = 90;
const pensive = (w) => w.state === 'thinking' || w.state === 'working';

const deskCount = desks.length;
const laneOf = (seat) => ((seat % deskCount) - 2) * 2;

const finished = (w) => w.state === 'finished' || w.state === 'stopped';
const active = (w) => !rests(w) && w.state !== 'waiting';
const own = (object, key) => (object && Object.hasOwn(object, key) ? object[key] : undefined);

const eventKey = (e) => `${e.at}|${e.tool}|${e.outcome}|${e.cue ?? ''}`;
const failure = (e) => e.outcome === 'failed' || e.cue === 'test-failed';
const succeeded = (e) => !failure(e) && (e.outcome === 'ok' || e.outcome === 'tests-passed');
// What somebody shows of a recorded event. The second failure of the same tool
// without a success in between is a frustrating one.
function reactionTo(e, events) {
  if (e.cue === 'compact') return 'compact';
  if (failure(e)) {
    for (let i = events.indexOf(e) - 1; i >= 0; i--) {
      if (events[i].tool !== e.tool) continue;
      if (failure(events[i])) return 'frustrated';
      if (succeeded(events[i])) break;
    }
    return 'failed';
  }
  if (e.outcome === 'tests-passed') return 'passed';
  if (e.cue === 'delegate') return 'delegating';
  return e.outcome === 'ok' && e.tool ? 'success' : '';
}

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
    bonds = createBonds();
  // Leads and the new subagents they are about to talk to. The first has the lobby.
  const meetings = [];
  // All projects share one office, including the open seating beyond the desks.
  const floor = {
    id: 'office',
    project: 'After Hours',
    number: 1,
    phase: 0,
    actors: [],
    home: new Set(),
    stats: { completed: 0, passed: 0, peak: 0 },
  };
  const places = Array(deskCount).fill(null);
  // Wall time can jump after a server tick or a suspended tab. Only live entrances
  // and briefings use visible scene time; event freshness stays on the feed clock.
  let visibleMs = 0,
    lastSeconds = 0,
    lastEntry = -Infinity,
    lastExit = -Infinity;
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
    // Sets outfit, garment and lookExtras.
    Object.assign(actor, attire(profile, replay));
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
  const seated = (p) => places[p.actor.seat] === p;
  // Those who rest can have a desk nobody uses, but take up no place on the open floor.
  function settle(p, working = !rests(p.actor)) {
    let seat = wantedDesk(p);
    if (places[seat] !== null) {
      // Leave the desks of others who are just coming in, if there is a choice.
      seat = places.findIndex((q, i) => i < deskCount && !q && !expected(i, p));
      if (seat < 0 && !working) {
        p.actor.seat = spareSeat(p);
        movers.add(p);
        return;
      }
      if (seat < 0) seat = places.indexOf(null);
      if (seat < 0) seat = places.length;
    }
    p.actor.seat = seat;
    places[seat] = p;
    movers.add(p);
    remember(p);
  }
  // Stands in for a seat while somebody without one is in the annex. It is one of those
  // that are always there, so the office does not grow for people who are not in it.
  const spareSeat = ({ chill = 0 }) => deskCount + (chill % (capacity - deskCount));
  function vacate(p) {
    if (p.actor.seat < deskCount || !seated(p)) return;
    places[p.actor.seat] = null;
    trim();
  }
  function trim() {
    while (places.length > deskCount && !places.at(-1)) places.pop();
  }
  // A place on the open floor is nobody's regular one.
  function remember({ profile, actor }) {
    if (actor.seat < deskCount) regulars.settleAt(profile, actor.seat);
  }

  // People at work get the desks. Someone in the annex keeps theirs until it is needed,
  // and nobody moves during a briefing or while a folder is on its way.
  function receiving(p) {
    for (const q of people.values()) if (q.trip?.host === p) return true;
    return false;
  }
  function engaged(p) {
    if (p.trip?.meeting || p.trip?.kind === 'handoff' || meetings.some((m) => m.host === p) || receiving(p)) return true;
    for (const q of people.values()) if (q.delivery && q.actor.parent === p.actor.id) return true;
    return false;
  }
  // Whoever is just getting up has not left yet.
  const yielding = (q, now) =>
    q.trip?.kind === 'chill' &&
    tripAge(q.trip, now) >= q.trip.legs[0].from &&
    q.restingSince <= now - restBeforeYielding &&
    !engaged(q);
  function openDesk(p, now) {
    const wanted = wantedDesk(p);
    if (places[wanted] === null) return wanted;
    let best = -1;
    for (let i = 0; i < deskCount; i++) {
      const q = places[i];
      if (!q) return i;
      if (yielding(q, now) && !(places[best]?.restingSince <= q.restingSince)) best = i;
    }
    return best;
  }
  // Gives `p` a desk that is free or belongs to somebody in the annex.
  function take(p, to, now) {
    const q = places[to];
    if (seated(p)) places[p.actor.seat] = null;
    places[to] = p;
    if (q) {
      q.actor.seat = spareSeat(q);
      movers.add(q);
    }
    relocate(p, to, now);
    trim();
  }
  // Someone away from the desk chosen for them moves once it is free, or its user is in
  // the annex and has not chosen it too. Those who rest only take a free one.
  function moveChosen(now) {
    for (const p of movers) {
      const to = p.profile.seat,
        q = places[to];
      if (p.actor.absent || floor.home.has(p.actor.id) || p.trip?.kind === 'exit' || to < 0 || q === p) {
        movers.delete(p);
        continue;
      }
      if (engaged(p)) continue;
      if (q && !(active(p.actor) && yielding(q, now) && (q.actor.absent || q.profile.seat !== to))) continue;
      movers.delete(p);
      take(p, to, now);
    }
  }
  function balance(now) {
    moveChosen(now);
    for (const busy of [true, false])
      for (let from = deskCount; from < places.length; from++) {
        const p = places[from];
        if (!p || rests(p.actor) || active(p.actor) !== busy || engaged(p)) continue;
        const to = openDesk(p, now);
        if (to < 0) break;
        take(p, to, now);
      }
  }
  function relocate(p, seat, now) {
    // Whoever is in the annex finds the new place when they come back.
    const here = p.trip?.kind === 'chill' ? null : (locate(p, now) ?? { at: chair(p.actor.seat) });
    p.actor.seat = seat;
    movers.add(p);
    remember(p);
    if (!here) return;
    const speed = inAnnex(here.at) ? returning : { speed: 90, most: 5 };
    p.trip = { kind: 'return', start: now, legs: walkTo(p, here, chair(seat), speed) };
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
  // The first of two people coming in holds the elevator for the other, then hurries, so
  // that they reach the desk no later than otherwise.
  function holdDoor(p, next) {
    const { seat } = p.actor,
      [{ to: end }] = p.trip.legs,
      side = [door[0] + 34, door[1] - 10],
      out = [door, [side[0], door[1]], side],
      rest = way(side, chair(seat), seat);
    const there = distance(out) / 110,
      until = there + 0.75;
    if (distance(rest) / (end - until) > 150) return;
    p.trip.with = next;
    p.trip.legs = [
      leg(out, 0, there, { hide: true }),
      leg([side], there, until, { dir: -1, social: 'door' }),
      leg(rest, until, end),
    ];
  }
  // Where someone is while away from their chair, or null if they are in it. `hide`
  // means still inside the elevator, and `wake` is the leg that gets them out of bed.
  function locate(p, now) {
    const { trip, walk } = p;
    if (!trip) return null;
    if (trip.kind === 'held') return { at: door, hide: true };
    const age = tripAge(trip, now),
      // Whoever has handed over a folder leaves from there.
      l = legAt(trip, age) ?? (trip.kind === 'handoff' ? trip.legs.at(-1) : undefined);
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
  function backToDesk(p, now, pace = returning) {
    const here = locate(p, now);
    // Someone back from the annex may have lost their place. Whoever has not even got up
    // is still in it.
    if (!seated(p)) settle(p, true);
    p.trip = here && { kind: 'return', start: now, legs: walkTo(p, here, chair(p.actor.seat), pace) };
  }

  // Without work, and not typing either.
  const resting = (p, now) => rests(p.actor) && !(p.stroke && now - p.stroke.at < typingGrace);
  const settled = (p, now) => p.trip?.kind === 'chill' && tripAge(p.trip, now) >= p.trip.arrives;
  function takenSlots() {
    const taken = new Set();
    for (const { chill } of people.values()) if (chill !== undefined) taken.add(chill);
    return taken;
  }
  const reserve = (p) => (p.chill ??= choose(p, takenSlots()));
  function pause(p, from) {
    // Sleepers never get up to run a social errand. Some prefer a whole break
    // to themselves; use a stable trait rather than rolling again every frame.
    if (p.trip.activity === 'nap' || solitary(p)) {
      p.nextVisit = Infinity;
      return;
    }
    const [least, more] = visitWait;
    p.nextVisit = from + least + ((p.hash + p.outings * 9973) % more);
  }
  const chilling = (p, now, legs, arrives, extra) => {
    const { at, kind } = chillSpot(p.chill);
    return { kind: 'chill', slot: p.chill, activity: kind, at, start: now, arrives, legs, ...extra };
  };
  // Walks to a place in the annex from wherever somebody is, and stays there.
  function depart(p, now, here = locate(p, now)) {
    reserve(p);
    const { at, dir, kind } = chillSpot(p.chill),
      plan = journey(p, here, leaving).go(at),
      arrives = plan.time;
    p.trip = chilling(p, now, plan.stay(Infinity, { action: kind, dir }).legs, arrives, { fromDesk: !here && seated(p) });
    pause(p, now + arrives * 1000);
  }
  // Has been in the annex for a while already.
  function lounge(p, now) {
    p.delivery = false;
    if (p.trip?.kind === 'chill' && p.trip.slot === p.chill && p.trip.legs.length === 1) return;
    reserve(p);
    const { at, dir, kind } = chillSpot(p.chill);
    p.trip = chilling(p, now, [leg([at], 0, Infinity, { action: kind, dir, since: -20 - (p.hash % 60) })], 0);
    vacate(p);
    if (!seated(p)) p.actor.seat = spareSeat(p);
    pause(p, now);
  }
  function mayLeave(p, now) {
    const { trip, gesture } = p;
    if (p.delivery || trip?.kind === 'handoff' || receiving(p)) return false;
    if (gesture && now - gesture.at < gestures[gesture.name] * 1000) return false;
    const wait = p.actor.state === 'offline' ? lostBeforeLeaving : restBeforeLeaving + (p.hash % straggling);
    return now >= p.restingSince + wait;
  }
  const offShift = (p, now) => resting(p, now) && now - p.lastActivity > idleLimit;
  function arriveHome(p) {
    if (seated(p)) {
      places[p.actor.seat] = null;
      trim();
    }
    movers.delete(p);
    floor.home.add(p.actor.id);
    p.actor.seat = -1;
    p.chill = undefined;
    p.trip = p.wave = null;
    p.delivery = false;
    p.stance.now = '';
    p.aside.u = p.aside.v = 0;
  }
  function tendRest(now) {
    for (const p of people.values()) {
      const { trip, actor } = p,
        kind = trip?.kind;
      if (floor.home.has(actor.id)) {
        if (offShift(p, now)) continue;
        floor.home.delete(actor.id);
        settle(p);
        if (resting(p, now)) depart(p, now, { at: door, hide: true });
        else enter(p, now);
      } else if (!resting(p, now)) {
        if (kind === 'chill' || kind === 'handoff' || kind === 'exit') backToDesk(p, now);
      } else if (kind === 'exit') {
        if (!offShift(p, now)) depart(p, now);
        else if (tripAge(trip, now) >= trip.legs.at(-1).to) arriveHome(p);
      } else if (offShift(p, now) && !trip?.meeting && mayLeave(p, now)) {
        // Skip missed departures after a suspended tab. Stagger a team clocking
        // out together so they don't all walk through the doorway as one.
        if (now - p.lastActivity > idleLimit + 60_000) arriveHome(p);
        else if (now - lastExit >= exitSpacing) {
          const plan = journey(p, locate(p, now), leaving).go(door);
          p.trip = { kind: 'exit', start: now, legs: plan.legs };
          lastExit = now;
        }
      } else if (kind !== 'chill' && mayLeave(p, now)) depart(p, now);
    }
  }
  // With motion off, or after a jump in a recording, everybody is where they belong.
  function rearrange(now) {
    meetings.length = 0;
    lastExit = -Infinity;
    for (const p of people.values()) {
      if (offShift(p, now)) {
        if (!floor.home.has(p.actor.id)) arriveHome(p);
        continue;
      }
      floor.home.delete(p.actor.id);
      if (resting(p, now)) lounge(p, now);
      else stayPut(p);
    }
  }
  function stayPut(p) {
    p.trip = null;
    p.delivery = false;
    p.chill = undefined;
    if (!seated(p)) settle(p, true);
  }

  // Where a visitor stands. In the annex: on the aisle in front. Beside a desk: behind
  // the chair first, then past the end of the desk, then a step further out. On the open
  // floor: any free side. `full` tells that all of these are taken.
  const position = (host) => (host.trip?.kind === 'chill' ? host.trip.at : chair(host.actor.seat));
  function visitorSpot(host, guest) {
    const { seat } = host.actor,
      aside = host.trip?.kind === 'chill',
      [u, v] = position(host);
    const steps = aside
      ? [
          [-10, 16],
          [-24, 16],
          [22, 16],
        ]
      : seat < deskCount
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
    const mirrored = !aside && seat >= 3 && seat < deskCount;
    const spots = steps
      .map(([du, dv]) => (mirrored ? [u + dv, v + du] : [u + du, v + dv]))
      .filter((spot) => aside || (spot[1] <= edge && inOffice(spot) && openFloor(spot)));
    const apart = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
    const free = (spot) => {
      for (const q of people.values()) {
        if (q !== guest && q.trip?.spot && apart(q.trip.spot, spot) < 9) return false;
        if (seated(q) && apart(chair(q.actor.seat), spot) < 14) return false;
      }
      return true;
    };
    const spot = spots.find(free);
    return { spot: spot ?? spots[0] ?? [u, v], full: !spot };
  }
  // Facing the host, whichever side that is on screen.
  const facing = (spot, [u, v]) => (spot[0] - u > spot[1] - v ? -1 : 1);
  function deliver(p, host, now) {
    const { spot } = visitorSpot(host, p),
      dir = facing(spot, position(host)),
      // Folders are packed at the desk.
      plan = journey(p, locate(p, now), { speed: 85, lift: packing }),
      since = plan.time;
    const folder = { action: 'folder', since };
    plan.go(spot, folder).stay(handover, { ...folder, dir, handing: true });
    const done = plan.time;
    plan.stay(applause, { dir, social: 'highfive' });
    p.delivery = false;
    bonds.note(p.actor.id, host.actor.id, `folder ${p.actor.at}`);
    // In the annex the lead stays put for it, so there has to be a place to go to next.
    if (host.trip) reserve(p);
    p.trip = { kind: 'handoff', start: now, host, hostTrip: host.trip, with: host, spot, done, legs: plan.legs };
  }
  // Finished subagents bring their folder before they rest: to the lead's desk, or to
  // the annex if the lead is there.
  function runErrands(now) {
    for (const p of people.values()) {
      const { trip } = p;
      // The lead was called away before the folder changed hands.
      if (trip?.kind === 'handoff' && !trip.received && trip.host.trip !== trip.hostTrip) depart(p, now);
      if (!p.delivery) continue;
      const host = people.get(p.actor.parent),
        gone = !host || host.actor.absent || host.actor.state === 'offline' || floor.home.has(host.actor.id);
      if (gone || now - p.restingSince > deliveryPatience) p.delivery = false;
      else if (host.trip && (!settled(host, now) || host.trip.errand)) continue;
      else if (!p.trip) deliver(p, host, now);
      // Nobody goes back to the office for this.
      else if (p.trip.kind === 'chill' && !host.trip) p.delivery = false;
      else if (settled(p, now)) deliver(p, host, now);
    }
    for (const p of people.values()) if (p.crew.size) celebrate(p, now);
  }
  // Once everybody a lead has seen at work is done, and their folders are in, the lead
  // celebrates. Not if somebody stopped, went missing or left failing tests.
  function celebrate(host, now) {
    const a = host.actor;
    let clean = !rests(a);
    for (const id of host.crew) {
      const p = people.get(id),
        { state, absent, report } = p.actor;
      if (!finished(p.actor) && !absent) return;
      if (state !== 'finished' || report?.outcome === 'failed') clean = false;
      if (p.delivery || (p.trip?.host === host && tripAge(p.trip, now) < p.trip.done + applause)) return;
    }
    if (clean && host.thanked && host.trip) return;
    if (clean && host.thanked) host.celebration = now;
    host.crew.clear();
    host.thanked = false;
  }

  // Builds the legs of a walk with stops, from `here` or else from the chair. `since` is
  // when each one begins.
  function journey(p, here, { speed = pace, most = Infinity, lift = riseTime } = {}) {
    const { seat } = p.actor,
      legs = here?.wake ? [here.wake] : [];
    let at = here?.at ?? chair(seat),
      hide = here?.hide;
    return {
      legs,
      time: here ? (here.wake?.to ?? 0) : lift,
      go(to, extra) {
        const path = way(at, to, seat),
          { time } = this;
        this.time += Math.min(most, distance(path) / speed);
        legs.push(leg(path, time, this.time, { since: time, hide, ...extra }));
        at = to;
        hide = undefined;
        return this;
      },
      stay(seconds, extra) {
        const { time } = this;
        this.time += seconds;
        legs.push(leg([at], time, this.time, { since: time, ...extra }));
        return this;
      },
    };
  }

  // Visits within the annex. Anything that comes up for either of the two ends them.
  function visited(host) {
    for (const { trip } of people.values()) if (trip?.visiting === host || trip?.host === host) return true;
    return false;
  }
  const solitary = (p) => p.actor.personality === 4 || ((p.hash >>> 8) & 3) === 0;
  const receptive = (q, now) =>
    settled(q, now) && !solitary(q) && !q.trip.errand && !q.trip.woken && q.actor.state !== 'offline' && !q.delivery && !visited(q);
  function callOn(p, { kind, host }, now) {
    const { spot, full } = visitorSpot(host, p);
    if (full) return;
    const { at, dir, kind: pastime } = chillSpot(p.chill),
      carrying = { coffee: 'mug', toast: 'mug', notebook: 'notebook' }[kind];
    const plan = journey(p, locate(p, now)).go(spot, { action: carrying }),
      arrives = plan.time;
    plan.stay(visits[kind], { action: carrying, dir: facing(spot, host.trip.at), social: kind });
    const until = plan.time;
    plan.go(at).stay(Infinity, { action: pastime, dir });
    const extra = { errand: kind, visiting: host, with: host, spot, until: now + until * 1000 };
    p.trip = chilling(p, now, plan.legs, 0, extra);
    if (kind === 'wake') rouse(host, now + (arrives + visits.wake - wakeTime) * 1000);
  }
  // Gets a sleeper out of bed at `when`. They stay up for a while.
  function rouse({ trip, actor }, when) {
    if (trip?.kind !== 'chill' || trip.activity !== 'nap' || actor.state === 'offline') return;
    const nap = trip.legs.at(-1),
      { dir, action } = nap,
      at = [trip.at],
      up = (when - trip.start) / 1000,
      awake = up + wakeTime,
      again = awake + stayingUp;
    // They are not in bed yet.
    if (up < nap.from) return;
    trip.woken = true;
    nap.to = up;
    trip.legs.push(
      leg(at, up, awake, { dir, waking: true }),
      leg(at, awake, again, { dir }),
      leg(at, again, Infinity, { dir, action, since: again }),
    );
  }
  function tendVisits(now) {
    for (const p of people.values()) {
      const { trip } = p;
      if (trip?.kind !== 'chill') continue;
      if (trip.errand) {
        if (now >= trip.until) {
          trip.errand = trip.visiting = trip.spot = undefined;
          trip.arrives = trip.legs.at(-1).from;
          pause(p, trip.start + trip.arrives * 1000);
        } else if (!settled(trip.visiting, now)) depart(p, now);
        continue;
      }
      if (now < p.nextVisit || !settled(p, now) || p.actor.state === 'offline' || p.delivery || visited(p)) continue;
      p.outings++;
      pause(p, now);
      const plan = visit(p, [...people.values()], now, bonds, (q) => receptive(q, now));
      if (plan) callOn(p, plan, now);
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
    if (attends(m.host, m)) backToDesk(m.host, now, { speed: 90, most: 6 });
    let n = 0;
    for (const p of m.hires) {
      if (!attends(p, m)) continue;
      if (rests(p.actor) && !p.delivery) depart(p, now);
      else if (p.trip.kind === 'held') enter(p, now);
      else backToDesk(p, now, { speed: 95, most: 6, pause: briefed ? 0.3 * n++ : 0 });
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
    const lost = rests(host.actor),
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
      if ((host.trip && host.trip.kind !== 'return') || receiving(host)) return;
      m.called = true;
      const here = locate(host, now) ?? { at: chair(host.actor.seat) };
      host.trip = hold('brief', m, walkTo(host, here, lobby.lead), lobby.lead, -1, clock);
    }
    const arrived = ({ trip }) => trip.start !== undefined && (clock - trip.start) / 1000 >= trip.arrives;
    if (!arrived(host) || !m.hires.every(arrived)) return;
    m.since ??= clock;
    if (clock - m.since >= talk) disband(m, now, true);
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
    p.lastActivity = Math.max(p.lastActivity, at);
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
    const { actor, last } = p;
    for (const key of Object.keys(last)) delete actor[key];
    p.last = archive(last);
    Object.assign(actor, p.last, { approval: false, beacon: false });
    p.successAt = undefined;
    p.stroke = p.gesture = p.beat = p.cue = p.reaction = null;
    p.restingSince ??= now;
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
  // Shows `name` from now on, unless something that matters more has just begun.
  function feel(p, name, now) {
    const [, weight] = reactions[name],
      { reaction } = p;
    if (reaction) {
      const [length, other] = reactions[reaction.name];
      if (other > weight && now - reaction.at < length * 700) return;
    }
    p.reaction = { name, at: now };
  }
  // Reacts to the events that are new since `before`, the weightiest one of them.
  function respond(p, before, events, now) {
    const known = new Set(before.map(eventKey));
    let shown = '';
    for (const e of events) {
      if (now - e.at > cueFresh || known.has(eventKey(e))) continue;
      if (now - e.at > beatFresh && !e.cue) continue;
      const name = reactionTo(e, events);
      if (name && !(shown && reactions[shown][1] > reactions[name][1])) shown = name;
    }
    if (shown) feel(p, shown, now);
  }
  // A message from their lead wakes a subagent up. They get back to the desk once there is
  // something to do, and wait for it a little longer if they are still there.
  function readMail(workers, now, initial) {
    for (const { mail } of workers)
      for (const { at, from, to, received } of mail ?? []) {
        if (!received) continue;
        const p = people.get(to);
        if (!p || p.actor.parent !== from || at <= p.calledAt) continue;
        p.calledAt = at;
        p.lastActivity = Math.max(p.lastActivity, at);
        if (initial || now - at > recent || p.actor.state === 'offline') continue;
        if (p.trip?.kind === 'chill') rouse(p, now);
        else if (rests(p.actor)) p.restingSince = now;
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
          actor: {
            walk: null,
            action: '',
            actionAge: 0,
            beat: '',
            beatAge: 0,
            cue: '',
            cueAge: 0,
            absent: false,
            reaction: '',
            reactionAge: 0,
            motion: undefined,
            social: null,
            gift: '',
            lightsOut: false,
          },
          last: w,
          profile: undefined,
          hash: 0,
          // The place in the annex: from setting off until the bridge on the way back.
          chill: undefined,
          restingSince: undefined,
          lastActivity: w.at,
          newborn: false,
          trip: null,
          delivery: false,
          handing: undefined,
          gesture: null,
          beat: null,
          cue: null,
          told: new Set(),
          calledAt: -Infinity,
          nextVisit: Infinity,
          outings: 0,
          seen: 0,
          reaction: null,
          approvedAt: 0,
          // Colleagues: the subagents seen at work, and whether a folder was received.
          crew: new Set(),
          thanked: false,
          celebration: undefined,
          giftAt: -Infinity,
          wave: null,
          // Reused between frames: what the actor's `social` and `motion` refer to.
          scene: { kind: '', role: '', with: null, age: 0, progress: 0, outcome: '', count: 0 },
          posture: { sit: undefined, rise: undefined, start: undefined, stop: undefined, turn: undefined },
          stance: { now: '', since: 0, shift: '', turned: -Infinity, hu: 0, hv: 0, dir: 1 },
          walk: { x: 0, y: 0, u: 0, v: 0, hu: 0, hv: 0, dir: 1, moving: true },
          aim: { u: 0, v: 0 },
          aside: { u: 0, v: 0 },
        };
        people.set(w.id, p);
        arrivals.push(p);
      }
      const wasIdle = !fresh && rests(p.actor),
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
      if (!pensive(w) && !rests(w)) p.stroke = null;
      let gesture, beat;
      if (!fresh && !initial)
        for (const e of w.events) {
          if (e.at <= p.seen || now - e.at > recent) continue;
          if (e.outcome === 'failed' && commands.has(e.tool)) gesture = 'smoke';
          if (e.outcome === 'tests-passed') gesture = 'stretch';
          if (beats.has(e.state) && e.outcome !== 'unknown' && now - e.at <= beatFresh) beat = e.state;
        }
      const silent = fresh || initial || returns || wasOffline || w.state === 'offline';
      hear(p, w.events, now, silent);
      if (initial || w.state === 'offline') p.reaction = null;
      else if (!silent) {
        respond(p, p.actor.events, w.events, now);
        if (now - w.at < recent) {
          if (w.state === 'finished' && !wasFinished) feel(p, 'finished', now);
          else if (wasIdle && active(w)) feel(p, 'resume', now);
        }
      }
      if (w.approval && !p.actor.approval) p.approvedAt = now;
      Object.assign(p.actor, w);
      p.last = w;
      p.actor.absent = w.absent === true;
      p.actor.approval = w.approval === true;
      p.actor.beacon = w.state === 'blocked' && !!w.openTools?.some((call) => call.tool === 'ask');
      p.seen = Math.max(p.seen, w.events.at(-1)?.at ?? 0);
      if (gesture) p.gesture = { name: gesture, at: now };
      if (initial || !pensive(w)) p.beat = null;
      else if (beat) p.beat = { name: beat, at: now };

      // Losing the feed isn't evidence that a previously busy worker was idle.
      p.lastActivity = Math.max(p.lastActivity, w.state === 'offline' && !wasIdle ? now : w.at);
      p.restingSince = rests(w) ? (p.restingSince ?? now) : undefined;
      p.newborn = fresh && !initial && !w.absent && now - (w.events[0]?.at ?? w.at) < newborn;
      // Only a finish we witnessed brings a folder.
      const witnessed = fresh ? p.newborn : !wasFinished && !wasOffline && !returns;
      if (w.state !== 'finished' || !w.parent) p.delivery = false;
      else if (!initial && witnessed && now - w.at < recent) p.delivery = true;
    }

    // Returning sessions take their own profiles before namesakes and newcomers do.
    for (const p of arrivals.toSorted((a, b) => regulars.familiarity(b.actor) - regulars.familiarity(a.actor)))
      introduce(p);
    // People at work choose first, and among them those with a desk of their own.
    for (const p of people.values())
      if (p.trip?.kind === 'chill' && !resting(p, now)) backToDesk(p, now);
    const claimOf = ({ profile }) => (profile.seat >= 0 ? 2 : Number(profile.desk >= 0));
    arrivals.sort((a, b) => active(b.actor) - active(a.actor) || claimOf(b) - claimOf(a));
    for (const p of arrivals) {
      if (offShift(p, now)) arriveHome(p);
      else settle(p);
    }
    balance(now);
    const fromStart = initial && !live;
    for (const p of arrivals) {
      const { actor } = p,
        host = p.newborn && people.get(actor.parent);
      // An initial feed suppresses historical cues, not the walk into a live office.
      // Those who had finished long before we saw them have been here all along.
      if (fromStart || floor.home.has(actor.id)) continue;
      if (rests(actor) && (initial || actor.absent || now - actor.at > recent)) lounge(p, now);
      else if (rests(actor) && !p.delivery) depart(p, now, { at: door, hide: true });
      else if (host && !rests(actor) && !rests(host.actor)) invite(p, host, now);
      else enter(p, now);
    }
    if (fromStart) rearrange(now);
    // After a lost connection, those who stopped long ago are not seen leaving.
    else if (initial)
      for (const p of people.values())
        if (!p.trip && !floor.home.has(p.actor.id) && resting(p, now) && now - p.actor.at > recent) lounge(p, now);
    const entering = arrivals.filter(({ trip }) => trip?.kind === 'enter');
    for (let i = 1; i < entering.length; i += 2) holdDoor(entering[i - 1], entering[i]);
    for (const w of workers) {
      if (w.absent) continue;
      bonds.learn(w);
      if (w.parent && active(w)) people.get(w.parent)?.crew.add(w.id);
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
  // To a place for the new favorite, if one is free.
  function moveOver(p, now) {
    const { pastime } = p.profile;
    if (p.trip?.kind !== 'chill' || pastime === 'any' || p.trip.activity === pastime || receiving(p)) return;
    const [slot] = vacancies(takenSlots(), pastime);
    if (slot === undefined) return;
    const here = locate(p, now);
    p.chill = slot;
    depart(p, now, here);
  }
  // Applies the valid traits in `patch` at once and saves them. A new desk is
  // taken as soon as it is free, now or on a later visit.
  function customize(id, patch, now) {
    const p = people.get(id);
    if (!p?.profile) return null;
    const accepted = regulars.customize(p.profile, patch);
    // A team uniform touches the whole project.
    for (const q of people.values()) dress(q);
    if (accepted.includes('pastime')) moveOver(p, now);
    if (accepted.includes('seat')) {
      movers.add(p);
      balance(now);
    }
    regulars.save();
    return profile(id);
  }

  // Puts someone in a little scene, which social.js draws. `with` is the other one's id.
  function stage(p, kind, role, other, age, progress, outcome = '', count = 0) {
    const s = p.scene;
    s.kind = kind;
    s.role = role;
    s.with = other;
    s.age = age;
    s.progress = progress;
    s.outcome = outcome;
    s.count = count;
    p.actor.social = s;
  }
  // What a worker shows: a request for approval first, then the latest event, then work
  // that has been going on for a while.
  function mood(p, now, still) {
    const a = p.actor,
      { reaction } = p;
    a.reaction = '';
    a.reactionAge = 0;
    // With motion off, poses hold still at one second.
    const show = (name, since) => {
      a.reaction = name;
      a.reactionAge = still ? 1 : Math.max(0, now - since) / 1000;
    };
    if (reaction && (still || (now - reaction.at) / 1000 >= reactions[reaction.name][0])) p.reaction = null;
    if (a.state === 'offline') return;
    if (a.approval) show('approval', p.approvedAt);
    else if (p.reaction) show(reaction.name, reaction.at);
    else if (a.state === 'delegating') show('delegating', a.at);
    else if ((a.state === 'running' || a.state === 'checking') && now - a.at >= longRunning)
      show('running', a.at + longRunning);
  }
  // Notes changes of posture, for as long as each one takes. `rising` is the time left
  // until somebody leaves the chair, if they are about to.
  function pose({ actor: a, stance: s, posture: m }, seconds, rising) {
    const { walk } = a,
      now = !walk ? 'seat' : walk.moving ? 'walk' : 'stand';
    if (walk && s.now && s.now !== 'seat') {
      const corner = walk.moving && s.now === 'walk' && (s.hu !== walk.hu || s.hv !== walk.hv);
      if (corner || s.dir !== walk.dir) s.turned = seconds;
    }
    if (s.now !== now) {
      s.shift = !s.now ? '' : now === 'seat' ? 'sit' : now === 'walk' ? 'start' : s.now === 'walk' ? 'stop' : '';
      s.since = seconds;
      s.now = now;
    }
    if (walk) {
      s.hu = walk.hu;
      s.hv = walk.hv;
      s.dir = walk.dir;
    }
    const part = (since, length) => {
      const k = (seconds - since) / length;
      return k >= 0 && k < 1 ? k : undefined;
    };
    // Real typing does not wait until somebody is comfortable.
    m.sit = s.shift === 'sit' && a.keyframe === undefined ? part(s.since, sitTime) : undefined;
    m.start = s.shift === 'start' ? part(s.since, startTime) : undefined;
    m.stop = s.shift === 'stop' ? part(s.since, stopTime) : undefined;
    m.turn = walk ? part(s.turned, turnTime) : undefined;
    m.rise = rising > 0 && rising <= riseTime ? 1 - rising / riseTime : undefined;
    const changing = m.sit ?? m.start ?? m.stop ?? m.turn ?? m.rise;
    a.motion = changing === undefined ? undefined : m;
  }

  // Greetings, visits and company on the sofa among those who are shown.
  const eyeToEye = ['coffee', 'notebook', 'highfive'];
  function mingle(seconds, now) {
    const open = (p) => !p.actor.social && !p.actor.action && p.actor.keyframe === undefined;
    const rested = ({ wave }) => !wave || seconds - wave.at > waveRest || seconds < wave.at;
    for (const p of shown) {
      const { trip, scene, actor: a } = p,
        host = trip?.visiting ?? trip?.host;
      // The one visited joins in, unless typing or asking for something.
      if (host && a.social === scene) {
        const h = host.actor,
          away = h.walk && (h.walk.moving || h.action === 'nap' || h.waking !== undefined),
          occupied = away || h.approval || h.beacon || h.state === 'offline' || h.keyframe !== undefined;
        if (!occupied && !h.social) stage(host, scene.kind, 'host', a.id, scene.age, scene.progress, scene.outcome);
        if (!occupied && eyeToEye.includes(scene.kind)) host.visitor ??= p;
      }
      // Two on the same sofa keep each other company.
      if (a.action === 'sofa' && a.chill % 2 === 0 && !a.social) {
        const q = shown.find((q) => q.actor.chill === a.chill + 1 && q.actor.action === 'sofa');
        if (q && !q.actor.social && a.state !== 'offline' && q.actor.state !== 'offline') {
          const age = Math.min(a.actionAge, q.actor.actionAge),
            kind = (p.hash + q.hash) % 2 ? 'chess' : 'chat';
          stage(p, kind, 'host', q.actor.id, age, 0);
          stage(q, kind, 'guest', a.id, age, 0);
        }
      }
      if (!a.walk?.moving || !open(p) || !rested(p)) continue;
      // Someone comes the other way, or a colleague looks up as they come in.
      const near = (q, reach) => Math.hypot(q.x - p.x, q.y - p.y) < reach;
      const other = shown.find((q) => {
        if (q === p || !open(q) || !rested(q)) return false;
        const { walk, state, approval } = q.actor;
        if (walk) return walk.moving && walk.hu * a.walk.hu + walk.hv * a.walk.hv <= 0 && near(q, greeting);
        const free = !approval && (rests(q.actor) || pensive(q.actor) || state === 'waiting');
        return trip?.kind === 'enter' && free && teammates(a, q.actor) && near(q, earshot * 0.7);
      });
      if (!other) continue;
      p.wave = { with: other.actor.id, at: seconds };
      other.wave = { with: a.id, at: seconds };
    }
    // A monitor shared by neighbours in the annex. A real project test takes
    // precedence over the game; nobody is moved out of their seat to watch.
    for (const p of shown) {
      const a = p.actor;
      if (a.action !== 'book' || a.social || a.state === 'offline') continue;
      const nearby = (q) => !q.actor.social && q.actor.state !== 'offline' && q.actor.project === a.project;
      const left = shown.find(q => q.actor.chill === a.chill - 1 && q.actor.action === 'arcade' && nearby(q));
      const right = shown.find(q => q.actor.chill === a.chill + 1 && q.actor.action === 'train' && nearby(q));
      const age = (a.actionAge + p.hash % 93) % 93;
      if (left && right) {
        const run = shown.find(({ actor }) => actor.project === a.project &&
          (actor.state === 'checking' || (actor.report && now >= actor.report.at && now - actor.report.at < 4500)));
        if (run || age < 9) {
          const outcome = run && run.actor.state !== 'checking' ? run.actor.report.outcome : '';
          for (const q of [left, p, right])
            stage(q, run ? 'watch' : 'gather', 'viewer', a.id, age, 0, outcome);
          continue;
        }
      }
      // Reading nook activities happen in place and never delay a return to work.
      if (age >= 16 && age < 21) stage(p, 'plant', 'solo', null, age - 16, (age - 16) / 5);
      if (age >= 45 && age < 54) stage(p, 'review', 'solo', null, age - 45, (age - 45) / 9);
      if (age >= 72 && age < 79) stage(p, 'board', 'solo', null, age - 72, (age - 72) / 7);
    }
    for (const p of shown) {
      if (!p.wave || p.actor.social) continue;
      const age = seconds - p.wave.at;
      if (age >= 0 && age < waveTime) stage(p, 'wave', 'guest', p.wave.with, age, age / waveTime);
    }
  }

  // How those who are shown react to each other: walkers make room, people look up
  // at arrivals, a lead takes the folder or turns to the subagents it waits for.
  const shown = [],
    walks = [];
  function react(seconds, now) {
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
      if (a.walk?.moving || a.absent || a.state === 'offline') continue;
      host.visitor = p;
      a.accept = Math.max(a.accept ?? 0, p.handing);
    }
    mingle(seconds, now);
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
      rearrange(now);
    } else tendRest(now);
    balance(now);
    if (!still) {
      convene(now);
      runErrands(now);
      tendVisits(now);
    }
    for (const p of people.values()) {
      const a = p.actor;
      if (floor.home.has(a.id)) continue;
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
      a.social = null;
      a.motion = undefined;
      a.gift = now - p.giftAt < giftTime ? 'coffee' : '';
      a.chill = p.chill;
      a.lightsOut = false;
      a.leavingDesk = false;
      mood(p, now, still);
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
        // Paused people sit at their desks or rest in the annex, and stay there on
        // resume. What they were about to show is not made up for later.
        if (p.trip) {
          const [l] = p.trip.legs;
          place(p.walk, l, 0);
          a.walk = p.walk;
          a.action = l.action;
          a.actionAge = 3;
        }
        p.cue = p.wave = null;
        p.celebration = undefined;
        Object.assign(p.stance, { now: a.walk ? 'stand' : 'seat', shift: '', turned: -Infinity, dir: p.walk.dir });
        floor.actors.push(a);
        continue;
      }
      let age = 0,
        l;
      if (p.trip) {
        if (p.trip.kind === 'held') continue;
        if (p.trip.start === undefined) p.trip.start = nextEntry(visibleMs);
        age = tripAge(p.trip, now);
        l = legAt(p.trip, age);
        // After a folder is handed over the subagent rests, or gets back to new work.
        if (!l) {
          if (p.trip.kind === 'handoff') depart(p, now);
          else p.trip = null;
          age = 0;
          l = p.trip && legAt(p.trip, age);
        }
      }
      // The seat is free once its user is up. The floor under them stays until they are off it.
      if (p.trip?.kind === 'chill' && l && age >= l.from) vacate(p);
      let rising = 0;
      if (l && age < l.from) {
        if (l.hide) continue;
        rising = l.from - age;
        l = undefined;
      }
      // Whoever finished their work switches off the desk lamp on the way out.
      if (p.trip?.kind === 'chill' && a.state === 'finished' && a.seat < deskCount) {
        a.lightsOut = !!l;
        if (rising) stage(p, 'lights', 'host', null, riseTime - rising, 1 - rising / riseTime);
      }
      if (l) {
        place(p.walk, l, age);
        a.walk = p.walk;
        if (p.trip.fromDesk && p.walk.moving) {
          a.leavingDesk = true;
          p.trip.fromDesk = false;
        }
        if (inAnnex([p.walk.u])) {
          a.gift = p.walk.moving ? '' : a.gift;
          if (!seated(p)) a.seat = spareSeat(p);
        }
        if (l.action) {
          a.action = l.action;
          a.actionAge = age - l.since;
        }
        const progress = (age - l.from) / (l.to - l.from);
        if (l.waking) a.waking = progress;
        if (l.handing) p.handing = progress;
        const { trip } = p;
        if (l.handing && !trip.received) {
          trip.received = trip.host.thanked = true;
          feel(trip.host, 'return', now);
        }
        if (l.social) {
          stage(p, l.social, 'guest', trip.with?.actor.id ?? null, age - l.from, progress);
          if (l.social === 'coffee' && progress > 0.6) trip.visiting.giftAt = now;
        }
        const { meeting } = trip;
        a.briefing = meeting?.since !== undefined;
        // A large team is briefed at the whiteboard.
        if (a.briefing && meeting.host === p && meeting.hires.length > 2) {
          const since = (stageClock(now) - meeting.since) / 1000;
          stage(p, 'plan', 'host', null, since, Math.min(1, (since * 1000) / talk), '', meeting.hires.length);
        }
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
      if (p.celebration !== undefined) {
        const since = now - p.celebration;
        if (since < 0 || since >= celebrating || rests(a)) p.celebration = undefined;
        else if (!a.walk && !a.approval && !a.beacon)
          stage(p, 'celebrate', 'host', null, since / 1000, since / celebrating);
      }
      // The annex keeps its size until those going back are well on the bridge, also when
      // they step aside for somebody.
      const { kind } = p.trip ?? {};
      if (kind !== 'chill' && kind !== 'handoff' && !(l && p.walk.u > chillEntry[0] - 8)) a.chill = p.chill = undefined;
      pose(p, seconds, rising);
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
    if (!still) react(seconds, now);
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
