import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../web/crew/world.js';
import { door, project } from '../web/scene/campus.js';
import { seatAt, extent } from '../web/scene/studio.js';

const epoch = 1_800_000_000_000,
  hour = 3_600_000;
const [doorX, doorY] = project(door);

const worker = (id, extra) => ({
  id,
  name: `Worker ${id}`,
  project: 'grove',
  role: 'agent',
  state: 'editing',
  at: epoch,
  events: [],
  ...extra,
});
const crew = (n) => Array.from({ length: n }, (_, i) => worker(`agent-${i}`));

// Desks are remembered between visits, so every test starts with empty storage.
beforeEach(() => {
  const items = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, text) => items.set(key, text),
      removeItem: (key) => items.delete(key),
    },
    configurable: true,
    writable: true,
  });
});

// An office whose wall clock and scene clock can also be moved separately.
function office(scene = 0) {
  const world = createWorld({ live: true });
  const o = {
    world,
    scene,
    now: epoch,
    sync: (workers, initial = false) => world.sync(workers, {}, o.now, initial),
    actors: (still = false) => world.floors(o.now, o.scene, still)[0].actors,
    actor: (id, still = false) => o.actors(still).find((a) => a.id === id),
    advance(seconds) {
      o.scene += seconds;
      o.now += seconds * 1000;
    },
  };
  return o;
}

const spot = ({ walk }) => [walk.x, walk.y];
const apart = ([ax, ay], [bx, by]) => Math.hypot(ax - bx, ay - by);
const fromDoor = (a) => apart(spot(a), [doorX, doorY]);

// Advances until the worker shows up, which must be on foot and at the door.
function appears(o, id) {
  for (let i = 0; i <= 150; i++) {
    const a = o.actor(id);
    if (a) {
      assert.ok(a.walk, `${id} was seated without walking in`);
      assert.ok(fromDoor(a) < 2, `${id} appeared ${fromDoor(a)} pixels from the door`);
      return;
    }
    o.advance(0.01);
  }
  assert.fail(`${id} never came through the door`);
}
// Follows a walking worker to their seat, without gaps or jumps on the way.
function sitsDown(o, id) {
  const began = o.scene;
  let last = spot(o.actor(id));
  while (o.scene - began < 30) {
    o.advance(0.05);
    const a = o.actor(id);
    assert.ok(a, `${id} vanished on the way`);
    const at = a.walk ? spot(a) : seatAt(a.seat);
    assert.ok(apart(at, last) < 20, `${id} jumped from ${last} to ${at}`);
    if (!a.walk) return o.scene - began;
    last = at;
  }
  assert.fail(`${id} never sat down`);
}

for (const scene of [0, 500])
  test(`an active worker in the first live snapshot walks from the door to a seat, scene at ${scene} s`, () => {
    const o = office(scene);
    o.sync([worker('a')], true);
    appears(o, 'a');
    const time = sitsDown(o, 'a');
    assert.ok(time > 1, `the walk took only ${time} s`);
    o.advance(5);
    assert.equal(o.actor('a').walk, null);
  });

for (const initial of [false, true])
  test(`a later arrival walks in while the others stay put or keep walking, initial=${initial}`, () => {
    const o = office();
    const a = worker('a'),
      b = worker('b'),
      c = worker('c');
    o.sync([a], true);
    appears(o, 'a');
    sitsDown(o, 'a');
    const { seat } = o.actor('a');

    o.sync([a, b], initial);
    assert.equal(o.actor('a').walk, null);
    appears(o, 'b');
    o.advance(1.5);
    const before = spot(o.actor('b'));
    assert.ok(apart(before, [doorX, doorY]) > 20, 'b should be well on the way');

    o.sync([a, b, c], initial);
    assert.equal(o.actor('a').walk, null);
    assert.equal(o.actor('a').seat, seat);
    assert.deepEqual(spot(o.actor('b')), before);
    appears(o, 'c');
    sitsDown(o, 'b');
    if (o.actor('c').walk) sitsDown(o, 'c');
    assert.equal(o.actor('a').walk, null);
    assert.equal(o.actor('a').seat, seat);
  });

test('losing the watcher and reconnecting does not restart anyone', () => {
  const o = office();
  const a = worker('a'),
    b = worker('b');
  o.sync([a], true);
  appears(o, 'a');
  sitsDown(o, 'a');
  o.sync([a, b]);
  appears(o, 'b');
  o.advance(1.5);
  const before = spot(o.actor('b')),
    { seat } = o.actor('a');

  o.sync([a, b].map((w) => ({ ...w, state: 'offline' })));
  o.now += 20_000;
  o.sync([a, b, worker('c')], true);
  assert.equal(o.actor('a').walk, null);
  assert.equal(o.actor('a').seat, seat);
  assert.deepEqual(spot(o.actor('b')), before);
  appears(o, 'c');
  sitsDown(o, 'b');
});

for (const initial of [true, false])
  test(`two workers arriving together come in one after the other, initial=${initial}`, () => {
    const o = office();
    if (!initial) o.sync([], true);
    o.sync([worker('a'), worker('b')], initial);
    const seen = new Map();
    for (let i = 0; i <= 300 && seen.size < 2; i++) {
      for (const a of o.actors()) {
        if (seen.has(a.id)) continue;
        assert.ok(a.walk, `${a.id} was seated without walking in`);
        assert.ok(fromDoor(a) < 2, `${a.id} appeared ${fromDoor(a)} pixels from the door`);
        seen.set(a.id, o.scene);
      }
      // The wait inside the elevator is scene time as well.
      if (seen.size === 1) {
        o.now += hour;
        assert.equal(o.actors().length, 1);
      }
      o.advance(0.01);
    }
    assert.equal(seen.size, 2);
    const [first, second] = seen.values();
    assert.ok(second - first >= 0.3, `only ${second - first} s apart`);
    o.advance(30);
    const actors = o.actors();
    assert.deepEqual(actors.map((a) => a.walk), [null, null]);
    assert.notEqual(actors[0].seat, actors[1].seat);
  });

test('a crew larger than the regular floor is seen walking all the way to the extra desks', () => {
  const n = 18,
    o = office(),
    { left, width, height } = extent(n),
    walked = new Map(),
    last = new Map();
  o.sync(crew(n), true);
  for (let i = 0; i < 1200; i++) {
    for (const a of o.actors()) {
      if (!walked.has(a.id)) {
        assert.ok(a.walk, `${a.id} was seated without walking in`);
        assert.ok(fromDoor(a) < 10, `${a.id} appeared ${fromDoor(a)} pixels from the door`);
        walked.set(a.id, 0);
      }
      const at = a.walk ? spot(a) : seatAt(a.seat),
        [x, y] = at;
      assert.ok(x > left && x < left + width && y > 0 && y < height, `${a.id} is off the picture at ${at}`);
      if (last.has(a.id)) assert.ok(apart(at, last.get(a.id)) < 20, `${a.id} jumped to ${at}`);
      last.set(a.id, at);
      if (a.walk) walked.set(a.id, walked.get(a.id) + 1);
    }
    o.advance(0.05);
  }
  const actors = o.actors();
  assert.ok(actors.every((a) => a.walk === null && a.hasDesk));
  assert.deepEqual(
    actors.map((a) => a.seat).sort((a, b) => a - b),
    Array.from({ length: n }, (_, i) => i),
  );
  for (const [id, frames] of walked) assert.ok(frames > 20, `${id} was on foot for only ${frames} frames`);
});

test('only scene time moves an entrance along, whatever the wall clock does', () => {
  const o = office();
  o.sync([worker('a')], true);
  // The page was in the background before the first frame.
  o.now += hour;
  appears(o, 'a');
  o.advance(1);
  const before = spot(o.actor('a'));
  for (const jump of [hour, -2 * hour, 24 * hour]) {
    o.now += jump;
    const a = o.actor('a');
    assert.ok(a?.walk, 'the clock change ended the entrance');
    assert.deepEqual(spot(a), before);
  }
  // With the wall clock stopped, the walk still finishes.
  const { now } = o;
  for (let i = 0; i < 600 && o.actor('a').walk; i++) {
    o.advance(0.05);
    o.now = now;
  }
  assert.equal(o.actor('a').walk, null);
});

test('nobody types during or after an entrance without a generation signal', () => {
  const o = office();
  const event = { at: epoch, state: 'running', tool: 'bash', outcome: 'start' };
  o.sync([worker('a', { state: 'running', events: [event] }), worker('b')], true);
  for (let i = 0; i < 300; i++) {
    for (const a of o.actors()) assert.equal(a.keyframe, undefined);
    o.advance(0.05);
  }
  assert.equal(o.actor('a').walk, null);
  o.world.generation({ id: 'a', at: o.now, seq: 1, active: true, tps: 36 }, o.now);
  assert.ok(Number.isInteger(o.actor('a').keyframe));
  assert.equal(o.actor('b').keyframe, undefined);
});

// Null: motion was already paused when the workers came in.
for (const moment of [null, 0, 0.3, 2])
  test(`pausing seats arrivals and resuming keeps them seated, paused at ${moment ?? 'the start'}`, () => {
    const o = office();
    const workers = [worker('a'), worker('b')];
    o.sync(workers, true);
    if (moment !== null) {
      for (let i = 0; i < 100 && !o.actors().length; i++) o.advance(0.01);
      o.advance(moment);
      assert.ok(o.actors().some((a) => a.walk), 'someone should be walking before the pause');
    }
    const paused = o.actors(true);
    assert.deepEqual(paused.map((a) => a.id).sort(), ['a', 'b']);
    assert.ok(paused.every((a) => a.walk === null));
    const seats = new Map(paused.map((a) => [a.id, a.seat]));
    assert.equal(new Set(seats.values()).size, 2);

    // Scene time stands still during a pause; the wall clock does not.
    o.now += 60_000;
    assert.ok(o.actors(true).every((a) => a.walk === null));
    for (let i = 0; i < 200; i++) {
      const actors = o.actors();
      assert.equal(actors.length, 2);
      for (const a of actors) {
        assert.equal(a.walk, null, `${a.id} got up again after the pause`);
        assert.equal(a.seat, seats.get(a.id));
      }
      o.advance(0.05);
    }
    o.sync([...workers, worker('c')]);
    appears(o, 'c');
  });

for (const [name, options] of [
  ['a normal world', undefined],
  ['a world with live off', { live: false }],
  ['a replay', { replay: true }],
])
  test(`${name} seats everyone in an initial snapshot at once`, () => {
    const world = createWorld(options);
    // The second snapshot is a reconnect, or a jump within the recording.
    for (const [n, seconds] of [
      [8, 0],
      [18, 5],
    ]) {
      const now = epoch + seconds * 1000;
      world.sync(crew(n), {}, now, true);
      const { actors } = world.floors(now, seconds, false)[0];
      assert.equal(actors.length, n);
      assert.ok(actors.every((a) => a.walk === null));
      assert.equal(new Set(actors.map((a) => a.seat)).size, n);
    }
  });
