import test from 'node:test';
import assert from 'node:assert/strict';
import { Signals } from '../server/signals.mjs';
import { sharedWorker } from '../server/visibility.mjs';
import { createTraffic } from '../web/scene/server-room.js';

const at = 1800000000000;
const id = 'a0b1c2d3e4f56789';
function driver(s, phase, ms, extra) {
  s.push({ type: 'custom', customType: 'after-hours:oracledb', timestamp: new Date(at + ms).toISOString(),
    data: { id, action: 'rerank', phase, sql: 'PRIVATE', value: 'PRIVATE', ...extra } });
}

test('driver telemetry matches an executed operation and cannot smuggle SQL or results to either viewer', () => {
  const s = new Signals(true);
  for (const extra of [{ action: 'PRIVATE' }, { id: 'PRIVATE' }, { action: ['query'] }]) driver(s, 'running', 0, extra);
  driver(s, 'success', 0);
  assert.equal(s.oracle, undefined);
  driver(s, 'running', 1);
  driver(s, 'success', 2, { action: 'store' });
  assert.equal(s.oracle[0].phase, 'running');
  assert.equal(s.oracleExpiry(at), at + 20001);
  assert.equal(s.oracleReads(at + 20001), undefined);
  driver(s, 'success', 3);
  const row = { path: 'driver', id, phase: 'success', action: 'rerank', at: at + 3, startedAt: at + 1 };
  assert.deepEqual(s.oracle, [row]);
  const shared = sharedWorker({ id: 'a', oracle: s.oracle });
  assert.notEqual(shared.oracle[0].id, id);
  assert.deepEqual(shared.oracle, [{ ...row, id: shared.oracle[0].id }]);
  assert.deepEqual(createTraffic()([shared], at + 4).flights.map(f => f.returning), [false, true]);
  assert.equal(s.pending, false);
  assert.equal(s.events.length, 0);
});

test('a rejected operation or exited worker never produces a return flight', () => {
  const s = new Signals(true), traffic = createTraffic();
  const sample = ms => traffic([{ id: 'a', oracle: s.oracleReads(at + ms) }], at + ms);
  driver(s, 'running', 1);
  assert.equal(sample(1).active, 1);
  driver(s, 'failed', 2);
  assert.deepEqual(sample(2).flights.map((f) => f.returning), [false]);
  assert.equal(s.oracle[0].phase, 'failed');
  driver(s, 'running', 3, { id: '0123456789abcdef' });
  s.push({ type: 'custom', customType: 'session_exit', timestamp: new Date(at + 4).toISOString() });
  assert.equal(sample(5).active, 0);
  assert.ok(sample(6).flights.every((f) => !f.returning));
});

test('Oracle Vector Agent work on a tool result is a call, answered only when valid totals came back', () => {
  const s = new Signals(true), traffic = createTraffic();
  const shape = (ms, data) => s.push({ type: 'custom', customType: 'after-hours:vector-reduction', timestamp: new Date(at + ms).toISOString(), data });
  const sample = ms => traffic([{ id: 'a', oracle: s.oracleReads(at + ms) }], at + ms).flights.map((f) => f.returning);
  s.push({ type: 'session', id: 'mine', timestamp: new Date(at).toISOString() });
  shape(0, { session: 'mine', reduction: 40, saved: 5, callId: 'private' });
  traffic([{ id: 'a', oracle: s.oracleReads(at) }], at, true);
  assert.deepEqual(sample(1), [], 'history from before the page opened');
  shape(2, { session: 'another', reduction: 40, saved: 5, callId: 'copied' });
  assert.deepEqual(sample(3), [], 'copied from the log of another session');
  shape(4, { session: 'mine', reduction: null, saved: 0, callId: 'skipped' });
  assert.deepEqual(sample(5), [false]);
  shape(2000, { session: 'mine', reduction: 40, saved: 5, callId: 'private' });
  assert.deepEqual(sample(2001), [false, true]);
  s.measured('private', 42, 'test');
  assert.deepEqual([s.oracle.at(-1).savedTokens, s.oracle.at(-1).category], [42, 'test']);
  assert.equal(s.oracle[0].savedTokens, undefined);
  const shared = sharedWorker({ oracle: s.oracle }).oracle.at(-1);
  assert.deepEqual([shared.savedTokens, shared.category], [undefined, undefined]);
  assert.doesNotMatch(JSON.stringify(s.oracle), /private|skipped|mine/);
});
