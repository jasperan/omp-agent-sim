import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../world.js';
import { chair, desks, extension, floorDepth, floorWidth } from '../campus.js';
import { chillBounds, chillDoor, chillEntry, chillSpot } from '../chill.js';

const epoch = 1_800_000_000_000,
  hour = 3_600_000;
const worker = (id, state = 'editing', extra) => ({
  id, name: id, parent: null, project: 'grove', role: 'agent', state, at: epoch, events: [], ...extra,
});
const crew = (n, state, name = 'w') => Array.from({ length: n }, (_, i) => worker(`${name}${i}`, state));

// Desks and favorites are remembered between visits, so every test starts without any.
beforeEach(() => {
  const items = new Map();
  const value = {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, text) => items.set(key, text),
    removeItem: (key) => items.delete(key),
  };
  Object.defineProperty(globalThis, 'localStorage', { value, configurable: true, writable: true });
});

function office(workers, { initial = true, ...options } = {}) {
  const world = createWorld(options);
  const o = {
    world,
    workers,
    ms: 0,
    sync: (first = false) => world.sync(o.workers, {}, epoch + o.ms, first),
    actors: (still = false) => world.floors(epoch + o.ms, o.ms / 1000, still)[0].actors,
    actor: (id, still) => o.actors(still).find((a) => a.id === id),
    run(seconds, seen = () => undefined) {
      for (const end = o.ms + seconds * 1000; o.ms < end; o.ms += 50) {
        const found = seen(o.actors());
        if (found) return found;
      }
    },
  };
  o.sync(initial);
  return o;
}
// At rest, at the very place the slot stands for.
function rests(a) {
  const { at, kind, dir } = chillSpot(a.chill);
  assert.ok(a.walk, `${a.id} is at a desk`);
  assert.deepEqual([a.walk.u, a.walk.v, a.walk.dir, a.walk.moving, a.action], [...at, dir, false, kind], a.id);
}
const position = (a) => (a.walk ? [a.walk.u, a.walk.v] : chair(a.seat));
// Nobody jumps, leaves the floor or loses the part of the annex they are in.
function watch() {
  const last = new Map();
  return (actors) => {
    const most = Math.max(-1, ...actors.map((a) => a.chill ?? -1)) + 1,
      { u: west, v: north, width, depth } = chillBounds(most),
      office = floorDepth + extension(Math.max(...actors.map((a) => a.seat)) + 1);
    for (const a of actors) {
      const [u, v] = position(a),
        before = last.get(a.id);
      if (before) assert.ok(Math.hypot(u - before[0], v - before[1]) < 22, `${a.id} jumped from ${before} to ${[u, v]}`);
      last.set(a.id, [u, v]);
      if (u > west) {
        assert.ok(Number.isInteger(a.chill), `${a.id} is in the annex without a place`);
        assert.ok(u < west + width && v > north && v < north + depth, `${a.id} fell off the annex at ${[u, v]}`);
      } else if (u > floorWidth) assert.ok(Math.abs(v - chillDoor[1]) < 20, `${a.id} is beside the bridge`);
      else assert.ok(v < office, `${a.id} fell off the office at ${[u, v]}`);
    }
  };
}

for (const state of ['quiet', 'finished', 'stopped', 'offline', 'absent'])
  test(`${state}: at rest in a first snapshot, walks out when it happens, and comes back for work`, () => {
    const during = (id) => (state === 'absent' ? null : worker(id, state)),
      first = office([worker('busy'), state === 'absent' ? worker('a', 'editing', { absent: true }) : during('a')], { live: true });
    rests(first.actor('a'));
    rests(first.actor('a', true));

    const o = office([worker('busy'), worker('a')]),
      follow = watch();
    o.run(1, follow);
    assert.deepEqual([o.actor('a').walk, o.actor('a').chill], [null, undefined]);
    o.workers = [worker('busy'), during('a')].filter(Boolean);
    o.sync();
    assert.equal(o.actor('a').walk, null, 'gets up first');
    let left = 0;
    o.run(40, (actors) => {
      follow(actors);
      const a = actors.find((q) => q.id === 'a');
      if (a.walk) assert.ok(Number.isInteger(a.chill));
      if (a.walk?.moving && a.walk.u < floorWidth) left++;
    });
    assert.ok(left > 20, 'walks through the office');
    rests(o.actor('a'));
    const { chill } = o.actor('a');
    assert.equal(o.actor('busy').walk, null);

    o.workers = [worker('busy'), worker('a', 'reading')];
    o.sync();
    o.run(10, (actors) => {
      follow(actors);
      const a = actors.find((q) => q.id === 'a');
      if (a.walk?.u > chillEntry[0]) assert.equal(a.chill, chill);
      if (!a.walk || a.walk.u < chillEntry[0] - 8) assert.equal(a.chill, undefined);
    });
    assert.equal(o.actor('a').walk, null);
  });

test('waiting for something, a question or an approval is not rest', () => {
  const o = office([
    worker('waiting', 'waiting'),
    worker('blocked', 'blocked'),
    worker('approval', 'quiet', { approval: true }),
    worker('gone', 'quiet'),
  ]);
  o.run(60, (actors) => {
    for (const a of actors) if (a.id !== 'gone') assert.deepEqual([a.walk, a.chill], [null, undefined], a.id);
  });
  rests(o.actor('gone'));
});

test('typing keeps a quiet worker at the desk and gets one back from the annex', () => {
  const o = office([worker('a', 'quiet')]);
  rests(o.actor('a'));
  let seq = 0;
  o.run(12, () => {
    o.world.generation({ id: 'a', at: epoch + o.ms, seq: seq++, active: true, tps: 30 }, epoch + o.ms);
  });
  assert.deepEqual([o.actor('a').walk, o.actor('a').chill], [null, undefined]);
  o.run(30);
  rests(o.actor('a'));
});

test('a short loss of the feed sends nobody away, a long one everybody', () => {
  const o = office([worker('a'), worker('b')], { live: true });
  o.run(15);
  const all = (state) => (o.workers = o.workers.map((w) => ({ ...w, state })));
  all('offline');
  o.sync();
  o.run(8, (actors) => assert.ok(actors.every((a) => !a.walk)));
  all('editing');
  o.sync(true);
  o.run(20, (actors) => assert.ok(actors.every((a) => !a.walk)));
  all('offline');
  o.sync();
  o.run(40);
  o.actors().forEach(rests);
  const follow = watch();
  follow(o.actors());
  all('editing');
  o.sync(true);
  o.run(10, follow);
  assert.ok(o.actors().every((a) => !a.walk));
});

test('a restart finds everybody where they belong, at once and without walks', () => {
  const absent = crew(20, 'quiet', 'old').map((w) => ({ ...w, absent: true }));
  for (const options of [{}, { replay: true }, { live: true }]) {
    const o = office([worker('busy'), ...crew(3, 'finished'), ...absent], options);
    for (const a of o.actors()) if (a.id !== 'busy') rests(a);
    o.run(5, (actors) => {
      for (const a of actors) if (a.id !== 'busy') assert.equal(a.walk.moving, false);
    });
  }
});

test('a jump in a recording and motion off show no walks in either direction', () => {
  for (const how of ['jump', 'still']) {
    const o = office([worker('a'), worker('b', 'quiet')], { replay: true });
    o.run(3);
    o.workers = [worker('a', 'quiet'), worker('b')];
    if (how === 'jump') o.ms += hour;
    o.sync(how === 'jump');
    for (let i = 0; i < 3; i++) {
      const still = how === 'still';
      rests(o.actor('a', still));
      assert.deepEqual([o.actor('b', still).walk, o.actor('b', still).chill], [null, undefined]);
      o.ms += 50;
    }
    // And nothing is made up for once motion is back on.
    o.run(5, (actors) => assert.ok(actors.every((a) => !a.walk?.moving)));
  }
});

test('a worker turned back on the way loses neither their place nor their footing', () => {
  for (const moment of [0.2, 1.5, 5, 9, 14]) {
    const o = office([worker('a'), worker('b')]),
      follow = watch();
    o.run(1, follow);
    for (const state of ['quiet', 'editing', 'finished', 'editing']) {
      o.workers = [worker('a', state), worker('b')];
      o.sync();
      o.run(moment + (state === 'editing' ? 0 : 3), follow);
    }
    o.run(12, follow);
    assert.equal(o.actor('a').walk, null);
    assert.equal(new Set(o.actors().map((a) => a.seat)).size, 2);
  }
});

test('sixty at rest each keep a place of their own and leave no gaps in the office', () => {
  const busy = crew(9, 'editing', 'busy'),
    o = office([...crew(60, 'quiet'), ...busy]);
  const slots = () => o.actors().filter((a) => a.chill !== undefined).map((a) => `${a.id} ${a.chill}`).sort();
  const before = slots();
  assert.equal(new Set(o.actors().map((a) => a.chill)).size, 61, 'sixty places, and none for those at work');
  assert.ok(o.actors().every((a) => a.chill === undefined || a.chill < 60));
  const seats = () => o.actors().filter((a) => !a.walk).map((a) => a.seat).sort((a, b) => a - b);
  o.run(20);
  assert.deepEqual(seats(), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.ok(Math.max(...o.actors().map((a) => a.seat)) < 15, 'the office grows for nobody in the annex');
  assert.deepEqual(slots(), before);

  // One gets work: everybody else stays, and the place is free for the next.
  const follow = watch();
  follow(o.actors());
  o.workers = o.workers.map((w) => (w.id === 'w59' ? worker('w59') : w));
  o.sync();
  o.run(12, follow);
  assert.deepEqual(slots(), before.filter((text) => !text.startsWith('w59 ')));
  o.workers = [...o.workers.filter((w) => w.id !== 'w59'), worker('w59', 'finished')];
  o.sync();
  o.run(45, follow);
  assert.deepEqual(slots(), before);
});

test('a crowd that stops on the open floor walks out safely and the floor follows', () => {
  const o = office(crew(26, 'editing')),
    follow = watch();
  o.run(1, follow);
  o.workers = o.workers.map((w, i) => (i % 3 ? { ...w, state: 'stopped' } : w));
  o.sync();
  o.run(60, follow);
  const atWork = o.actors().filter((a) => !a.walk);
  assert.equal(atWork.length, 9);
  assert.equal(atWork.filter((a) => a.seat < desks.length).length, 6, 'the desks go to those at work');
  o.workers = o.workers.map((w) => ({ ...w, state: 'editing' }));
  o.sync();
  o.run(20, follow);
  assert.deepEqual(o.actors().map((a) => a.seat).sort((a, b) => a - b), Array.from({ length: 26 }, (_, i) => i));
});

test('a folder follows a resting lead to the annex instead of calling them back', () => {
  const o = office([worker('lead', 'quiet'), worker('child', 'editing', { parent: 'lead' })]),
    follow = watch();
  o.run(1, follow);
  o.workers = [o.workers[0], worker('child', 'finished', { parent: 'lead' })];
  o.sync();
  let folder = false,
    taken = false;
  o.run(45, (actors) => {
    follow(actors);
    const [lead, child] = ['lead', 'child'].map((id) => actors.find((a) => a.id === id));
    assert.ok(lead.walk.u > chillEntry[0], 'the lead went back');
    folder ||= child.action === 'folder';
    taken ||= lead.accept !== undefined;
  });
  assert.ok(folder && taken);
  rests(o.actor('child'));
});

test('a newcomer without work goes straight to the annex', () => {
  const o = office([worker('a')], { live: true });
  o.run(10);
  o.workers.push(worker('late', 'quiet', { at: epoch + o.ms }), worker('old', 'finished', { at: epoch - hour }));
  o.sync();
  rests(o.actor('old'));
  const late = o.actor('late');
  assert.ok(late.walk.moving && late.walk.u < 40, 'comes in through the elevator');
  o.run(30, (actors) => assert.ok(actors.find((a) => a.id === 'late').walk, 'sat down'));
  rests(o.actor('late'));
});
