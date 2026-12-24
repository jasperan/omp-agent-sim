import test from 'node:test';
import assert from 'node:assert/strict';
import { callName, createTraffic, databaseSigns, drawTrails, isRead, neonPulse, trails } from '../server-room.js';

const worker = (id, path, phase, at) => ({ id, oracle: [{ id: 'one', phase, path, at }] });
const op = (id, path, action, phase = 'running', at = 100) => ({ id, path, phase, at, ...(action && { action }) });
const seats = [[150, 260], [310, 340]];
const actors = [{ id: 'A', seat: 0 }, { id: 'B', seat: 1 }];
// Each light as its direction and where its head is.
const seen = (db, now, still) => trails(db, actors, i => seats[i], now, still)
  .map(({ returning, at, head }) => [returning ? 'reply' : 'request', ...at(head).map(Math.round)]);
const ways = (db, now) => seen(db, now).map(([way]) => way);

function signs(db) {
  const shown = [];
  const g = { fillRect() {}, save() {}, restore() {}, measureText: text => ({ width: text.length * 9 }),
    fillText: text => shown.push(text) };
  databaseSigns(g, db, { X: x => x, Y: y => y, W: 976, H: 450, px: 1 }, []);
  return shown;
}

test('the neon keeps one steady rhythm around its resting glow, and rests with motion paused', () => {
  const beat = Array.from({ length: 48 }, (_, i) => neonPulse(i / 10));
  for (let i = 0; i < 24; i++) assert.ok(Math.abs(beat[i] - beat[i + 24]) < 1e-9);
  assert.ok(Math.max(...beat) > 1.15 && Math.min(...beat) < 0.85);
  assert.equal(neonPulse(0.6, true), 1);
});

test('each confirmed save travels both ways from wherever its worker is, and an old one never does', () => {
  const sync = createTraffic(), a = { id: 'A', state: 'working', savedAt: 10 }, b = { id: 'B', state: 'finished', savedAt: 5 };
  assert.deepEqual(sync([a, b], 20, true).flights, [], 'what was saved before the page opened is history');
  assert.deepEqual(sync([a, b], 40).flights, []);
  const both = sync([{ ...a, savedAt: 50 }, { ...b, savedAt: 55 }], 60);
  assert.equal(both.active, 0);
  assert.deepEqual(seen(both, 60), [['request', 150, 216], ['request', 310, 296]]);
  assert.deepEqual(ways(both, 1500), ['reply', 'reply']);
  assert.deepEqual(ways(sync([{ ...a, savedAt: 50 }, { ...b, savedAt: 55 }], 3000), 3000), []);
  // A worker back in view brings an old save; one who saves on arrival is news.
  sync([], 9000);
  assert.deepEqual(sync([{ ...a, savedAt: 50 }], 9100).flights, []);
  assert.deepEqual(ways(sync([{ ...a, savedAt: 50 }, { ...b, savedAt: 9150 }], 9200), 9200), ['request']);
  assert.deepEqual(createTraffic()([{ ...a, savedAt: 90 }], 100).flights, []);
});

test('work that ends without a confirmation sends its request and gets no reply', () => {
  for (const phase of ['failed', 'unknown']) {
    const once = createTraffic()([{ id: 'A', oracle: [{ id: 'x', path: 'vector', action: 'shape', phase, startedAt: 90, at: 100 }] }], 110);
    assert.deepEqual([ways(once, 110), ways(once, 1510)], [['request'], []], phase);
  }
});

test('every worker who talks to Oracle at once has a light of their own', () => {
  const crew = Array.from({ length: 12 }, (_, i) => ({ id: `w${i}`, ...(i % 3 === 0 ? { savedAt: 200 } : { oracle: [i % 3 === 1
    ? { id: 'v', path: 'vector', action: 'shape', phase: 'success', startedAt: 200, at: 200 } : op('q', 'driver', 'query', 'running', 200)] }) }));
  const sync = createTraffic();
  sync(crew.map(({ id }) => ({ id })), 100, true);
  const db = sync(crew, 210), places = crew.map(({ id }, seat) => ({ id, seat }));
  const lights = (now) => trails(db, places, i => [100 + 40 * i, 300], now);
  assert.deepEqual(lights(210).map(l => l.worker), crew.map(w => w.id));
  assert.deepEqual(lights(1700).map(l => l.worker), crew.filter((_, i) => i % 3 !== 2).map(w => w.id));
});

test('with motion paused, only those still waiting have a steady light', () => {
  const db = createTraffic()([{ id: 'A', oracle: [op('a', 'dsn'), op('b', 'driver', 'query')] }, { id: 'B', oracle: [op('c', 'dsn', undefined, 'success')] }], 100, true);
  const first = seen(db, 100, true);
  assert.deepEqual(first, [['request', 831, 248]]);
  assert.deepEqual(seen(db, 99_000, true), first);
});

test('lights are drawn without a word and leave the canvas as they found it', () => {
  let depth = 0, filled = 0;
  const g = { save: () => depth++, restore: () => depth--, beginPath() {}, closePath() {}, lineTo(x, y) { assert.ok(Number.isFinite(x + y)); },
    fill() { filled++; }, fillRect() { filled++; }, createRadialGradient: (...a) => { assert.ok(a.every(Number.isFinite)); return { addColorStop() {} }; },
    fillText() { assert.fail('text'); } };
  const db = createTraffic()([worker('A', 'dsn', 'running', 100)], 100);
  for (let now = 100; now < 1500; now += 100) drawTrails(g, trails(db, actors, i => seats[i], now), { x: x => x, y: y => y, s: 1, px: 1 }, now / 1000);
  assert.ok(depth === 0 && filled > 50);
});

test('concurrent Oracle requests stay with their own worker, even with matching call IDs', () => {
  const sync = createTraffic();
  const a = worker('A', 'container', 'running', 100), b = worker('B', 'dsn', 'running', 100);
  const open = sync([a, b], 100);
  assert.equal(open.active, 2);
  assert.deepEqual(seen(open, 100), [['request', 150, 216], ['request', 310, 296]]);
  assert.ok(seen(open, 700).every(([, x]) => x > 310 && x < 831));
  assert.deepEqual(seen(sync([a, b], 1600), 1600), [], 'repeated snapshots do not restart flights');
  const failed = worker('A', 'container', 'failed', 1650);
  assert.equal(sync([failed, b], 1650).active, 1);
  const completed = sync([failed, worker('B', 'dsn', 'success', 1700)], 1700);
  assert.equal(completed.active, 0);
  assert.deepEqual(seen(completed, 1700), [['reply', 831, 248]]);
  assert.deepEqual(seen(completed, 3099), [['reply', 310, 296]]);
  assert.deepEqual(seen(completed, 3100), []);
});

test('short reads clear the count immediately and animate request before the result', () => {
  const sync = createTraffic();
  sync([worker('A', 'container', 'running', 100)], 100);
  const quick = sync([worker('A', 'container', 'success', 110)], 110);
  assert.equal(quick.active, 0);
  assert.deepEqual(ways(quick, 110), ['request']);
  assert.deepEqual(ways(quick, 1500), ['reply']);
});

test('an entire read in one watcher update replays both directions with an idle count', () => {
  const sync = createTraffic();
  const a = worker('A', 'dsn', 'success', 115);
  a.oracle[0].startedAt = 101;
  const coalesced = sync([a], 120);
  assert.equal(coalesced.active, 0);
  assert.deepEqual(seen(coalesced, 120), [['request', 150, 216]]);
  assert.deepEqual(seen(coalesced, 1520), [['reply', 831, 248]]);
});

test('requests and replies coast on distinct arcs with a fixed launch point and a moving recipient', () => {
  const a = worker('A', 'dsn', 'success', 115);
  a.oracle[0].startedAt = 101;
  const trip = createTraffic()([a], 120);
  // The point halfway along the light's way, and its whole length at that moment.
  const light = (time, x) => trails(trip, [{ id: 'A', walk: { x, y: 280 }, seat: 0 }], i => seats[i], 120 + time)[0];
  const [start] = light(0, 150).at(0), [out, high] = light(700, 300).at(0.5), [end] = light(700, 300).at(1);
  const [back, low] = light(2100, 150).at(0.5);
  assert.ok(Math.abs(out - (start + end) / 2) < 1e-9 && Math.abs(out - back) < 1e-9);
  assert.ok(high < low);
  assert.equal(light(2799, 300).at(1)[0], 300);
  // It grows out of the worker, and all of it arrives.
  for (const from of [0, 1400]) {
    assert.deepEqual([light(from, 150).head, light(from, 150).tail], [0, 0]);
    assert.ok(light(from + 700, 150).head - light(from + 700, 150).tail > 0.3);
    assert.ok(light(from + 1399, 150).tail > 0.99);
  }
});

test('no traffic on initial history, reconnect, lost work, failed reads or absent workers', () => {
  const sync = createTraffic();
  const a = worker('A', 'container', 'running', 100), b = worker('B', 'dsn', 'success', 100);
  const now = (db) => [db.active, db.flights];
  assert.deepEqual(now(sync([a, b], 100, true)), [1, []]);
  assert.deepEqual(now(sync([], 120)), [0, []]);
  assert.deepEqual(now(sync([b], 130, true)), [0, []]);
  const lost = sync([a], 140);
  assert.deepEqual(ways(lost, 140), ['request']);
  assert.deepEqual(ways(sync([worker('A', 'container', 'failed', 150)], 1600), 1600), []);
  assert.deepEqual(now(sync([{ ...a, absent: true }, { ...b, state: 'offline' }], 1610)), [0, []]);
  assert.deepEqual(sync([b], 8000).flights, []);
});


test('a call is named from fixed lists, and nothing from a record is ever shown', () => {
  for (const [path, action, name, read] of [
    ['container', undefined, 'container', true],
    ['dsn', undefined, 'DSN', true],
    ['mcp', undefined, 'MCP', true],
    ['driver', 'store', 'driver store', false],
    ['vector', 'shape', 'Oracle Vector Agent', false],
    ['driver', 'PRIVATE', 'driver', false],
    ['PRIVATE', undefined, 'unknown connection', true],
    [undefined, undefined, 'unknown connection', true],
  ]) assert.deepEqual([callName(op('one', path, action)), isRead(op('one', path, action))], [name, read]);
});

test('the neon says reads only while every running operation is one', () => {
  const neon = ops => signs(createTraffic()([{ id: 'A', oracle: ops }], 100));
  assert.deepEqual(neon([]), ['IDLE']);
  assert.deepEqual(neon([op('a', 'dsn')]), ['1 READ']);
  assert.deepEqual(neon([op('a', 'dsn'), op('b', 'driver')]), ['2 READS']);
  assert.deepEqual(neon([op('a', 'dsn'), op('b', 'driver', 'store')]), ['2 CALLS']);
  assert.deepEqual(neon([op('a', 'dsn'), op('b', 'driver', 'store', 'success')]), ['1 READ']);
});

test('a burst of calls from one worker shares one light each way', () => {
  const many = (phase, at) => Array.from({ length: 20 }, (_, i) => op(`${i}`, 'driver', 'embed', phase, at));
  const sync = createTraffic(), at = (ops, now) => ways(sync([{ id: 'A', oracle: ops }], now), now);
  const first = op('a', 'driver', 'query'), second = op('b', 'driver', 'query', 'running', 300), third = op('c', 'driver', 'query', 'running', 500);
  assert.deepEqual(at([first], 100), ['request']);
  assert.deepEqual(at([first, second], 300), ['request'], 'a call soon after joins the one under way');
  assert.deepEqual(at([first, second, third], 500), ['request', 'request'], 'a later one leaves on its own');
  const failed = { ...first, phase: 'failed', at: 550 };
  assert.deepEqual(at([failed, second, third], 550), ['request', 'request'], 'a failure does not undo a request');

  const returning = createTraffic();
  assert.deepEqual(ways(returning([{ id: 'A', oracle: many() }], 100), 100), ['request']);
  assert.deepEqual(ways(returning([{ id: 'A', oracle: many('success', 2000) }], 2000), 2000), ['reply']);
});
