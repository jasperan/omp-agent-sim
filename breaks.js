// Decides when an inactive worker takes a break, where, and with whom. Walking there
// is up to the world.
import { breaks, sofa } from './campus.js';

const firstWait = [3_000, 10_000],
  nextWait = [15_000, 35_000],
  retry = 1_000;
// Joining someone is worth it only for this many seconds together.
const together = 8;
// Seconds into the train's loop: when to be at the window, and when it has passed.
const trainLoop = 94,
  trainSoon = 6,
  trainLate = 11,
  trainGone = 19.5;

const resting = new Set(['quiet', 'finished', 'stopped']);
const spots = Object.fromEntries([...breaks, sofa].map((b) => [b.kind, b]));
const company = [sofa.kind, 'arcade', 'coffee'];
const visitors = (kind, places) =>
  places.filter((q) => q?.trip?.kind === 'stroll' && q.trip.activity === kind);
const rotate = (list, n) => list.map((_, i) => list[(i + n) % list.length]);

const first = (kind, order) => [kind, ...order.filter((k) => k !== kind)];
const roundOf = ({ hash, outings }) => hash + Math.floor(outings / 2);

// Every other break is the arcade or a nap. The rest are what a worker falls back on.
// A favorite takes over its half of the breaks and leaves room for everything else.
function preferences(p) {
  const { outings, eager } = p,
    { pastime } = p.actor,
    round = roundOf(p),
    pausing = outings % 2 === 1;
  const play = rotate(['arcade', 'nap'], round % 2),
    pause = ['train', ...rotate(['coffee', 'book'], round % 2)];
  const order = [...(pausing ? [...pause, ...play] : [...play, ...pause]), sofa.kind];
  if (!spots[pastime]) return order;
  const player = play.includes(pastime);
  // Trains are rare, so after a first break their fans go whenever one is due.
  if (eager || pausing !== player || (pastime === 'train' && outings)) return first(pastime, order);
  // The other kind of play would otherwise never get a turn.
  if (player && round % 3 === 2) return first(pastime === 'nap' ? 'arcade' : 'nap', order);
  return order;
}
// Two of three pauses are spent with someone, unless there is a favorite to be alone with.
const sociable = (p) =>
  p.outings % 2 === 1 && !p.eager && roundOf(p) % 3 < 2 && !['train', 'book'].includes(p.actor.pastime);

export function createBreaks() {
  function schedule(p, now, first) {
    // Someone who has just gone quiet starts with the arcade or a nap, unless eager for a favorite.
    if (first) p.outings += p.outings % 2;
    const [soonest, latest] = first ? firstWait : nextWait;
    const wait = soonest + ((p.hash + p.outings * 9973) % (latest - soonest + 1));
    // From `open` on they would come along if somebody asked. A first break is their own.
    p.outing = { at: now + wait, by: now + latest, open: first ? Infinity : now + soonest };
  }

  function leave(p, kind) {
    p.outings++;
    if (kind === p.actor.pastime) p.eager = false;
  }
  // The place of a station that is still free, or undefined. The first one is slot 0.
  function vacancy(kind, places) {
    const spot = spots[kind],
      slots = visitors(kind, places).map((q) => q.trip.slot ?? 0);
    if (!slots.includes(0)) return { ...spot, slot: 0 };
    if (spot.beside && !slots.includes(1)) return { ...spot, ...spot.beside, slot: 1 };
  }

  // Joins someone who is staying a while, or takes a colleague along to an empty station.
  function meet(p, now, places, duration, willing) {
    const kinds = rotate(company, roundOf(p) % company.length);
    for (const kind of kinds) {
      const others = visitors(kind, places);
      if (others.length !== 1 || others[0] === p) continue;
      const place = vacancy(kind, places),
        stay = (others[0].trip.until - now) / 1000 - duration(place.at);
      if (stay >= together) return { ...place, stay };
    }
    const partner = places.find((q) => q && q !== p && now >= q.outing?.open && willing(q));
    const kind = partner && kinds.find((k) => !visitors(k, places).length);
    if (!kind) return;
    partner.outing.at = now;
    leave(partner, kind);
    const spot = spots[kind];
    return { ...spot, slot: 0, partner: { person: partner, ...spot.beside, slot: 1 } };
  }

  // `duration` tells how many seconds the walk to a spot takes, `willing` who could
  // come along. In the result, `partner` sets off at the same time.
  function choose(p, now, seconds, places, duration, willing) {
    const { outing } = p;
    if (!resting.has(p.actor.state) || now < outing.at) return null;
    const meeting = willing && sociable(p) && meet(p, now, places, duration, willing);
    if (meeting) {
      leave(p, meeting.kind);
      return meeting;
    }
    const order = preferences(p);
    for (const kind of order) {
      if (visitors(kind, places).length) continue;
      let spot = { ...spots[kind], slot: 0 };
      if (kind === 'train') {
        const arrival = (seconds + duration(spot.at)) % trainLoop;
        if (arrival < trainSoon || arrival > trainLate) {
          // Worth waiting for only if this break would still start in time.
          const lead = Math.ceil(((trainSoon - arrival + trainLoop) % trainLoop) * 1000);
          if (now + lead > outing.by) continue;
          outing.at = now + lead;
          return null;
        }
        spot.stay = trainGone - arrival;
      }
      leave(p, kind);
      return spot;
    }
    // Everything is in use, so share. Nobody moves over to the other place of a station.
    for (const kind of order) {
      const place = visitors(kind, places).includes(p) ? undefined : vacancy(kind, places);
      if (!place || kind === 'train') continue;
      leave(p, kind);
      return place;
    }
    outing.at = now + retry;
    return null;
  }

  return { schedule, choose };
}
