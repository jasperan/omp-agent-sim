import test from 'node:test';
import assert from 'node:assert/strict';
import { createTraffic, transfers } from '../server-room.js';

const worker = (id, path, phase, at) => ({ id, oracle: [{ id: 'one', phase, path, at }] });
const seats = [[150, 260], [310, 340]];
const actors = [{ id: 'A', seat: 0 }, { id: 'B', seat: 1 }];
function packets({ flights }, now) {
  const labels = [];
  transfers({ fillRect() {}, fillText: (text, x, y) => labels.push([text, x, y]) }, flights, actors, (i) => seats[i], now);
  return labels;
}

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
  assert.deepEqual(sync([a, b], 100, true), { active: 1, flights: [] });
  assert.deepEqual(sync([], 120), { active: 0, flights: [] });
  assert.deepEqual(sync([b], 130, true).flights, []);
  sync([a], 140);
  assert.deepEqual(sync([worker('A', 'container', 'failed', 150)], 150), { active: 0, flights: [] });
  assert.deepEqual(sync([{ ...a, absent: true }, { ...b, state: 'offline' }], 160), { active: 0, flights: [] });
  assert.deepEqual(sync([b], 8000).flights, []);
});
