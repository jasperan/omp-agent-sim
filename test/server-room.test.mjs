import test from 'node:test';
import assert from 'node:assert/strict';
import { callName, createTraffic, databaseLights, isRead, restUploads, transfers } from '../server-room.js';

const worker = (id, path, phase, at) => ({ id, oracle: [{ id: 'one', phase, path, at }] });
const seats = [[150, 260], [310, 340]];
const actors = [{ id: 'A', seat: 0 }, { id: 'B', seat: 1 }];
function packets({ flights }, now) {
  const labels = [];
  transfers({ fillRect() {}, createLinearGradient: () => ({ addColorStop() {} }),
    fillText: (text, x, y) => labels.push([text, x, y]) }, flights, actors, (i) => seats[i], now);
  return labels;
}

test('only measured savings extend the upload to four seconds', () => {
  const upload = restUploads(), db = createTraffic()([], 0);
  const crew = actors.map(a => ({ ...a, leavingDesk: true, savedAt: 1 }));
  crew[0].vectorReduction = 70.24;
  const frame = now => packets(upload(crew, crew, db, now), now).map(([label]) => label);
  assert.deepEqual(frame(10), ['DRIVER STORE', '70.2% saved', 'DRIVER STORE']);
  assert.deepEqual(frame(4009), ['DRIVER STORE', '70.2% saved']);
  assert.deepEqual(frame(4010), []);
});

test('background saves stay silent until one outbound packet at desk departure', () => {
  const uploads = restUploads(), db = createTraffic()([], 0);
  const a = { id: 'A', state: 'finished', savedAt: 10 };
  const frame = (now, leavingDesk = false) =>
    packets(uploads([{ ...a, leavingDesk }], [a], db, now), now);
  assert.deepEqual(frame(20), []);
  a.savedAt = 30;
  assert.deepEqual(frame(40), []);
  assert.deepEqual(frame(50, true).map(([label]) => label), ['DRIVER STORE']);
  assert.deepEqual(frame(3000), []);
  assert.deepEqual(frame(4000, true), []);
  a.savedAt = 4100;
  assert.deepEqual(frame(4200), []);
  assert.equal(frame(4300, true).length, 1);
});

test('concurrent Oracle requests stay with their own worker, even with matching call IDs', () => {
  const sync = createTraffic();
  const a = worker('A', 'container', 'running', 100), b = worker('B', 'dsn', 'running', 100);
  const open = sync([a, b], 100);
  assert.equal(open.active, 2);
  assert.deepEqual(packets(open, 100), [['LOCAL', 150, 204], ['DSN', 310, 284]]);
  assert.ok(packets(open, 800).every(([, x]) => x > 310 && x < 831));
  assert.deepEqual(packets(sync([a, b], 1600), 1600), [], 'repeated snapshots do not restart flights');
  const failed = worker('A', 'container', 'failed', 1650);
  assert.equal(sync([failed, b], 1650).active, 1);
  const completed = sync([failed, worker('B', 'dsn', 'success', 1700)], 1700);
  assert.equal(completed.active, 0);
  assert.deepEqual(packets(completed, 1700), [['RESULT', 831, 236]]);
  assert.deepEqual(packets(completed, 3099), [['RESULT', 310, 284]]);
  assert.deepEqual(packets(completed, 3100), []);
});

test('short reads turn the light off immediately and animate request before the result', () => {
  const sync = createTraffic();
  sync([worker('A', 'container', 'running', 100)], 100);
  const quick = sync([worker('A', 'container', 'success', 110)], 110);
  assert.equal(quick.active, 0);
  assert.deepEqual(packets(quick, 110).map(([label]) => label), ['LOCAL']);
  assert.deepEqual(packets(quick, 1500).map(([label]) => label), ['RESULT']);
});

test('an entire observed read in one watcher update replays both directions without live neon', () => {
  const sync = createTraffic();
  const a = worker('A', 'dsn', 'success', 115);
  a.oracle[0].startedAt = 101;
  const coalesced = sync([a], 120);
  assert.equal(coalesced.active, 0);
  assert.deepEqual(packets(coalesced, 120), [['DSN', 150, 204]]);
  assert.deepEqual(packets(coalesced, 1520), [['RESULT', 831, 236]]);
});

test('no traffic on initial history, reconnect, lost work, failed reads or absent workers', () => {
  const sync = createTraffic();
  const a = worker('A', 'container', 'running', 100), b = worker('B', 'dsn', 'success', 100);
  assert.deepEqual(sync([a, b], 100, true), { active: 1, calls: 0, flights: [] });
  assert.deepEqual(sync([], 120), { active: 0, calls: 0, flights: [] });
  assert.deepEqual(sync([b], 130, true).flights, []);
  sync([a], 140);
  assert.deepEqual(sync([worker('A', 'container', 'failed', 150)], 150), { active: 0, calls: 0, flights: [] });
  assert.deepEqual(sync([{ ...a, absent: true }, { ...b, state: 'offline' }], 160), { active: 0, calls: 0, flights: [] });
  assert.deepEqual(sync([b], 8000).flights, []);
});

const op = (id, path, action, phase = 'running', at = 100) => ({ id, path, phase, at, ...(action && { action }) });
const labelsOf = (ops, now = 100) => packets(createTraffic()([{ id: 'A', oracle: ops }], now), now).map(([label]) => label);

test('driver calls name their action, and nothing from a record is ever shown', () => {
  for (const [path, action, packet, name, read] of [
    ['container', undefined, 'LOCAL', 'container', true],
    ['dsn', undefined, 'DSN', 'DSN', true],
    ['mcp', undefined, 'MCP', 'MCP', true],
    ['driver', undefined, 'DRIVER READ', 'driver', true],
    ['driver', 'store', 'DRIVER STORE', 'driver store', false],
    ['driver', 'PRIVATE', 'DRIVER', 'driver', false],
    ['PRIVATE', undefined, 'ORACLE', 'unknown connection', true],
    [undefined, undefined, 'ORACLE', 'unknown connection', true],
  ]) {
    const call = op('one', path, action);
    assert.deepEqual([labelsOf([call]), callName(call), isRead(call)], [[packet], name, read]);
  }
});

test('the neon says reads only while every running operation is one', () => {
  const neon = (ops) => {
    const { active, calls } = createTraffic()([{ id: 'A', oracle: ops }], 100), shown = [];
    const g = { fillRect() {}, createRadialGradient: () => ({ addColorStop() {} }), fillText: (text) => shown.push(text) };
    databaseLights(g, 0, active, calls);
    return shown;
  };
  assert.deepEqual(neon([op('a', 'dsn')]), ['1 READ']);
  assert.deepEqual(neon([op('a', 'dsn'), op('b', 'driver')]), ['2 READS']);
  assert.deepEqual(neon([op('a', 'dsn'), op('b', 'driver', 'store')]), ['2 CALLS']);
  assert.deepEqual(neon([op('a', 'dsn'), op('b', 'driver', 'store', 'success')]), ['1 READ']);
});

test('a burst of calls from one worker travels as one counted packet each way', () => {
  const many = (phase, at) => Array.from({ length: 20 }, (_, i) => op(`${i}`, 'driver', 'embed', phase, at));
  assert.deepEqual(labelsOf(many()), ['DRIVER EMBED ×20']);
  assert.deepEqual(labelsOf([op('a', 'driver', 'query'), op('b', 'driver', 'store')]), ['2 CALLS']);
  assert.deepEqual(labelsOf([op('a', 'dsn'), op('b', 'driver')]), ['2 READS']);

  const sync = createTraffic(), at = (ops, now) => packets(sync([{ id: 'A', oracle: ops }], now), now).map(([label]) => label);
  const first = op('a', 'driver', 'query'), second = op('b', 'driver', 'query', 'running', 300), third = op('c', 'driver', 'query', 'running', 500);
  at([first], 100);
  assert.deepEqual(at([first, second], 300), ['DRIVER QUERY ×2'], 'a call soon after joins the packet under way');
  assert.deepEqual(at([first, second, third], 500), ['DRIVER QUERY ×2', 'DRIVER QUERY'], 'a later one leaves on its own');
  const failed = { ...first, phase: 'failed', at: 550 };
  assert.deepEqual(at([failed, second, third], 550), ['DRIVER QUERY', 'DRIVER QUERY'], 'a failure takes only itself out');

  const returning = createTraffic();
  returning([{ id: 'A', oracle: many() }], 100);
  const done = returning([{ id: 'A', oracle: many('success', 2000) }], 2000);
  assert.deepEqual(packets(done, 2000).map(([label]) => label), ['RESULT ×20']);
});
