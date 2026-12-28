import test from 'node:test';
import assert from 'node:assert/strict';
import { createTraffic } from '../server/traffic.mjs';
import { describe, groupsOf, inWindow, measures, savingsOf } from '../web/building/traffic.js';

test('a backfill cannot push out newer calls; a later reply replaces the pending call even across scans', () => {
  const traffic = createTraffic(1), row = { path: 'driver', id: 'one', worker: 'a', at: 20, phase: 'running' };
  traffic.record({ ...row, phase: 'success' });
  traffic.record({ ...row, worker: 'b', at: 0 });
  for (let at = 1; at < 20; at++) traffic.record({ ...row, id: String(at), at, phase: 'success' });
  const { rows, cursor, trimmed } = traffic.read();
  assert.ok(trimmed);
  assert.deepEqual(rows.map(r => r.worker), ['a', 'b']);
  assert.equal(traffic.read(cursor), undefined);
  traffic.record({ ...row, worker: 'b', phase: 'success', at: 23 });
  traffic.record({ ...row, worker: 'b' });
  assert.deepEqual(traffic.read(cursor).rows.map(r => [r.worker, r.phase]), [['b', 'success']]);
  assert.notEqual(createTraffic().read(cursor)?.cursor, cursor);
});

test('a saved result is counted once, not again for each totals lookup, and missing timings are not zero', () => {
  const traffic = createTraffic();
  const row = { id: 'shape', path: 'vector', action: 'shape', at: 10, phase: 'success' };
  traffic.record(row);
  traffic.record({ ...row, savedTokens: 300 });
  const more = [
    { path: 'reports', action: 'savings', phase: 'success', durationMs: 42, sessionSavedTokens: 900 },
    { path: 'reports', action: 'savings', phase: 'success', durationMs: 0, sessionSavedTokens: 900 },
    { path: 'driver', phase: 'running', at: 100 }, { path: 'dsn', phase: 'unknown', at: 91, startedAt: 12 },
    { path: 'mcp', phase: 'failed', at: 20, startedAt: 10, errorCode: 'ORA-00942' },
  ];
  const rows = [...traffic.read().rows, ...more].map(r => describe(r, new Map()));
  assert.deepEqual(measures(rows), { running: 1, success: 3, failed: 1, refused: 0, saved: 300, measured: 1, median: 10, timed: 3, p95: 42, slowest: 42 });
  assert.match(rows.at(-1).text, /ora-00942/);
});

test('one receipt deducts only later reads of that exact original, including teammate reads', () => {
  const op = { at: 10, deliveredAt: 9, ref: 'a', savedTokens: 60, originalTokens: 120 };
  const read = { at: 11, kind: 'recover', ref: 'a', output: 37 };
  assert.deepEqual(savingsOf(op, [read, { ...read, worker: 'other' }, { ...read, at: 8 }, { ...read, ref: 'b' }, { ...read, outcome: 'failed' }]),
    { saved: 60, input: 120, output: 60, count: 2, returned: 74, net: -14 });
  assert.ok(Number.isNaN(savingsOf(op, [{ ...read, output: undefined }]).net));
  assert.equal(savingsOf({ sessionSavedTokens: 900 }, []), undefined);
});

test('long-running requests stay visible and rank by time without skewing completed percentiles', () => {
  const query = fields => describe({ path: 'driver', action: 'query', phase: 'success', at: 600000, ...fields }, new Map());
  const open = query({ phase: 'running', at: 0 });
  const rows = [...Array.from({ length: 20 }, (_, i) => query({ durationMs: i + 1 })),
    open, query({ reason: 'refused', phase: 'unknown' }), query({ at: 1 })];
  const recent = inWindow(rows, 300000, '', 600000);
  assert.equal(recent.length, 22);
  assert.equal(recent[0], open);
  assert.equal(inWindow(rows, 300000, 'slow', 600000)[0], open);
  const [group] = groupsOf(recent);
  assert.deepEqual([group.timed, group.refused, group.running, group.median, group.p95, group.slowest], [20, 1, 1, 10.5, 19, 20]);
});

test('the journal can supersede same-agent read-backs without counting them twice', () => {
  const op = { savedTokens: 100, deliveredAt: 10, ref: 'a', readBacks: 1, returnedTokens: 40 };
  assert.equal(savingsOf(op, []).net, 60);
  const read = { ref: 'a', at: 11, kind: 'recover', output: 37 };
  assert.equal(savingsOf(op, [read, read, { ...read, kind: 'shorten' }, read]).net, 26);
});
