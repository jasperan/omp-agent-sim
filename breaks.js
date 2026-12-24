// Decides when a quiet worker takes a break and where. Walking there is up to the world.
import { breaks } from './campus.js';

const firstWait = [3_000, 10_000],
  nextWait = [15_000, 35_000],
  retry = 1_000;
// Seconds into the train's loop: when to be at the window, and when it has passed.
const trainLoop = 94,
  trainSoon = 6,
  trainLate = 11,
  trainGone = 19.5;

const spots = Object.fromEntries(breaks.map((b) => [b.kind, b]));
const taken = (kind, places) => places.some((q) => q?.trip?.kind === 'stroll' && q.trip.activity === kind);
const rotate = (pair, n) => (n % 2 ? [pair[1], pair[0]] : pair);

const first = (kind, order) => [kind, ...order.filter((k) => k !== kind)];

// Every other break is the arcade or a nap. The rest are what a worker falls back on.
// A favorite takes over its half of the breaks and leaves room for everything else.
function preferences({ actor: { pastime }, hash, outings, eager }) {
  const round = hash + Math.floor(outings / 2),
    resting = outings % 2 === 1;
  const play = rotate(['arcade', 'nap'], round),
    pause = ['train', ...rotate(['coffee', 'water'], round)];
  const order = resting ? [...pause, ...play] : [...play, ...pause];
  if (!spots[pastime]) return order;
  const player = play.includes(pastime);
  // Trains are rare, so after a first break their fans go whenever one is due.
  if (eager || resting !== player || (pastime === 'train' && outings)) return first(pastime, order);
  // The other kind of play would otherwise never get a turn.
  if (player && round % 3 === 2) return first(pastime === 'nap' ? 'arcade' : 'nap', order);
  return order;
}

export function createBreaks() {
  function schedule(p, now, first) {
    // Someone who has just gone quiet starts with the arcade or a nap, unless eager for a favorite.
    if (first) p.outings += p.outings % 2;
    const [soonest, latest] = first ? firstWait : nextWait;
    const wait = soonest + ((p.hash + p.outings * 9973) % (latest - soonest + 1));
    p.outing = { at: now + wait, by: now + latest };
  }

  function choose(p, now, seconds, places, duration) {
    const { outing } = p;
    if (p.actor.state !== 'quiet' || now < outing.at) return null;
    for (const kind of preferences(p)) {
      if (taken(kind, places)) continue;
      let spot = spots[kind];
      if (kind === 'train') {
        const arrival = (seconds + duration(spot.at)) % trainLoop;
        if (arrival < trainSoon || arrival > trainLate) {
          // Worth waiting for only if this break would still start in time.
          const lead = Math.ceil(((trainSoon - arrival + trainLoop) % trainLoop) * 1000);
          if (now + lead > outing.by) continue;
          outing.at = now + lead;
          return null;
        }
        spot = { ...spot, stay: trainGone - arrival };
      }
      p.outings++;
      if (kind === p.actor.pastime) p.eager = false;
      return spot;
    }
    outing.at = now + retry;
    return null;
  }

  return { schedule, choose };
}
