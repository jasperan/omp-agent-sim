import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../web/crew/world.js';
import { seatAt, extent } from '../web/scene/studio.js';

const now = 1_800_000_000_000;
function crew(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: `agent-${i}`,
    project: `project-${i % 4}`,
    role: 'agent',
    name: `Worker ${i}`,
    state: 'editing',
    at: now,
    events: [],
  }));
}

for (const n of [0, 1, 6, 7, 14, 20, 36, 64]) {
  test(`${n} agents share one office across projects`, () => {
    const w = createWorld();
    const workers = crew(n);
    w.sync(workers, {}, now, true);
    const rooms = w.floors(now, 0, false);
    assert.equal(rooms.length, 1);
    const { actors } = rooms[0];
    assert.deepEqual(new Set(actors.map((a) => a.id)), new Set(workers.map((a) => a.id)));
    assert.equal(actors.filter((a) => a.seat < 6).length, Math.min(n, 6));
    assert.ok(actors.every((a) => a.hasDesk && !a.walk));
    const { left, width, height } = extent(n);
    const points = new Set();
    for (const { seat } of actors) {
      const [x, y] = seatAt(seat);
      assert.ok(x - left >= 16 && x - left < width - 14 && y >= 42 && y < height - 5);
      points.add(`${x},${y}`);
    }
    assert.equal(points.size, n);
  });
}

test('brief pauses keep a desk, sustained idle yields it even with motion paused', () => {
  const w = createWorld();
  const workers = crew(7);
  w.sync(workers, {}, now, true);
  const seated = (elapsed) => w.floors(now + elapsed, elapsed / 1000, true)[0].actors;
  const desk = seated(0).find((a) => a.seat === 0).id;
  const other = seated(0).find((a) => a.seat === 6).id;
  workers.find((a) => a.id === desk).state = 'quiet';
  w.sync(workers, {}, now, false);
  assert.equal(seated(2000).find((a) => a.id === desk).seat, 0);
  assert.equal(seated(6000).find((a) => a.id === other).seat, 0);
  const rested = seated(6000).find((a) => a.id === desk);
  assert.ok(rested.seat >= 6 && Number.isInteger(rested.chill));
  assert.equal(rested.hasDesk, false);
});

test('a child brings its folder to a parent at an extra desk and stays with the company', () => {
  const w = createWorld();
  const workers = crew(18);
  w.sync(workers, {}, now, true);
  const frame = (ms) => w.floors(now + ms, ms / 1000, false)[0].actors;
  const host = frame(0).find((a) => a.seat === 15);
  const child = workers.find((a) => a.id !== host.id);
  Object.assign(child, { parent: host.id, state: 'finished' });
  w.sync(workers, {}, now);
  const [x, y] = seatAt(host.seat);
  let nearest = Infinity;
  for (let ms = 0; ms <= 18000; ms += 100) {
    const actor = frame(ms).find((a) => a.id === child.id);
    if (actor?.action === 'folder') nearest = Math.min(nearest, Math.hypot(actor.walk.x - x, actor.walk.y - y));
  }
  assert.ok(nearest < 45, `closest handoff was ${nearest} pixels away`);
  assert.equal(frame(18000).length, 18);
});
