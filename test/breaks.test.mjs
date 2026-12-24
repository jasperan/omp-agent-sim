import test from 'node:test';
import assert from 'node:assert/strict';
import { createBreaks } from '../breaks.js';

const start = 1_800_000_000_000,
  travel = 4,
  frame = 50;
const { schedule, choose } = createBreaks();
const person = (hash, state = 'quiet') => ({ actor: { state }, hash, outings: 0, outing: null, trip: null });

// Runs frames until the worker sets off, as the world would, or the time is up.
function next(p, places, { from = start, clock = 30, limit = 60_000 } = {}) {
  for (let ms = 0; ms <= limit; ms += frame) {
    const spot = choose(p, from + ms, clock + ms / 1000, places, () => travel);
    if (!spot) continue;
    p.trip = { kind: 'stroll', activity: spot.kind };
    return { ...spot, waited: ms, clock: clock + ms / 1000 };
  }
  return null;
}

test('breaks start 3-10 seconds after going quiet and 15-35 seconds after the last one', () => {
  for (let i = 0; i < 200; i++) {
    const p = person(Math.imul(i, 2654435761) >>> 0);
    schedule(p, start, true);
    const first = next(p, [p]).waited;
    assert.ok(first >= 3_000 && first <= 10_000 + frame, `first after ${first}`);
    p.trip = null;
    schedule(p, start, false);
    const second = next(p, [p], { clock: i % 94 }).waited;
    assert.ok(second >= 15_000 && second <= 35_000 + frame, `second after ${second}`);
  }
});

test('nothing is planned during the cooldown', () => {
  const p = person(7);
  p.outings = 1;
  schedule(p, start, false);
  const places = new Proxy([], { get: () => assert.fail('looked at the office') });
  assert.equal(
    choose(p, start + 14_999, 0, places, () => assert.fail('planned a path')),
    null,
  );
});

test('the first two quiet workers take the arcade and the nap', () => {
  for (const hashes of [
    [0, 1],
    [0, 2],
    [1, 3],
    [1, 0],
  ]) {
    const places = [...hashes.map((h) => person(h)), null];
    for (const p of places) if (p) schedule(p, start, true);
    const kinds = hashes.map((_, i) => next(places[i], places).kind);
    assert.deepEqual(kinds.toSorted(), ['arcade', 'nap'], `hashes ${hashes}`);
  }
});

test('stations are shared only once all are in use, and never by more people than fit', () => {
  const kinds = ['arcade', 'nap', 'coffee', 'book', 'train', 'sofa'];
  const crowd = kinds.map((_, i) => person(i)),
    places = [...crowd, null];
  for (const [i, kind] of kinds.entries()) crowd[i].trip = { kind: 'stroll', activity: kind, slot: 0 };
  const shared = [];
  for (let i = 0; i < 4; i++) {
    const p = person(6 + i);
    places.push(p);
    schedule(p, start, true);
    const spot = next(p, places);
    assert.equal(spot.slot, 1);
    p.trip.slot = 1;
    shared.push(spot.kind);
  }
  assert.deepEqual(shared.toSorted(), ['arcade', 'coffee', 'nap', 'sofa']);
  const late = person(10);
  places.push(late);
  schedule(late, start, true);
  assert.equal(next(late, places), null);
  crowd[2].trip = { kind: 'return' };
  const spot = next(late, places, { from: start + 60_000 + frame });
  assert.deepEqual([spot.kind, spot.slot], ['coffee', 0]);
});

test('a pause is spent with a willing colleague, in two different places', () => {
  const p = person(0),
    q = person(4);
  for (const one of [p, q]) {
    one.outings = 1;
    schedule(one, start, false);
  }
  const at = start + 36_000,
    ask = (willing) => choose(p, at, 30, [p, q], () => travel, willing);
  const spot = ask((one) => one === q);
  assert.equal(spot.partner.person, q);
  assert.notDeepEqual(spot.at, spot.partner.at);
  assert.equal(q.outings, 2);

  const alone = person(0);
  alone.outings = 1;
  schedule(alone, start, false);
  assert.equal(choose(alone, at, 30, [alone, q], () => travel, () => false).partner, undefined);
});

test('whoever joins a colleague leaves together with them, and does not come for a moment only', () => {
  const at = start + 36_000;
  const join = (left) => {
    const p = person(0),
      q = person(4);
    p.outings = 1;
    schedule(p, start, false);
    q.trip = { kind: 'stroll', activity: 'coffee', slot: 0, until: at + left * 1000 };
    return choose(p, at, 30, [p, q], () => travel, () => false);
  };
  const spot = join(13);
  assert.deepEqual([spot.kind, spot.slot, spot.stay], ['coffee', 1, 13 - travel]);
  assert.notEqual(join(11).kind, 'coffee');
});

test('without a train, a worker alternates play with coffee and reading', () => {
  for (const hash of [0, 1, 4_294_967_295]) {
    const p = person(hash),
      kinds = [];
    schedule(p, start, true);
    for (let i = 0; i < 8; i++) {
      // The train is far away the whole time.
      kinds.push(next(p, [p], { clock: 30 }).kind);
      p.trip = null;
      schedule(p, start, false);
    }
    const play = kinds.filter((_, i) => i % 2 === 0),
      other = kinds.filter((_, i) => i % 2);
    for (const [list, pair] of [
      [play, ['arcade', 'nap']],
      [other, ['book', 'coffee']],
    ]) {
      assert.deepEqual(list.slice(0, 2).toSorted(), pair);
      assert.deepEqual(list.slice(2), list.slice(0, 2));
    }
  }
});

test('going quiet again starts with play, and not the same as last time', () => {
  const p = person(0);
  schedule(p, start, true);
  const before = next(p, [p]).kind;
  p.trip = null;
  schedule(p, start, true);
  assert.deepEqual([before, next(p, [p]).kind].toSorted(), ['arcade', 'nap']);
});

test('train watchers arrive ahead of the train and leave once it has passed', () => {
  let trains = 0;
  for (let clock = 0; clock < 94; clock++) {
    const p = person(clock * 7919);
    p.outings = 1;
    schedule(p, start, false);
    const spot = next(p, [p], { clock });
    if (spot.kind !== 'train') continue;
    trains++;
    const arrival = (spot.clock + travel) % 94;
    assert.ok(arrival >= 6 && arrival <= 11, `arrived at ${arrival}`);
    assert.ok(Math.abs(arrival + spot.stay - 19.5) < 1e-9);
    assert.ok(spot.waited <= 35_000 + frame);
  }
  assert.ok(trains > 0 && trains < 94, `${trains} trains`);
});

test('only inactive workers take breaks', () => {
  for (const state of ['quiet', 'finished', 'stopped']) {
    const p = person(3, state);
    schedule(p, start, true);
    assert.ok(next(p, [p]), state);
  }
  for (const state of [
    'waiting',
    'blocked',
    'thinking',
    'working',
    'editing',
    'running',
    'offline',
  ]) {
    const p = person(3, state);
    schedule(p, start, true);
    assert.equal(next(p, [p]), null, state);
    assert.equal(p.outings, 0, state);
  }
});
