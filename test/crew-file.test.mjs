import test from 'node:test';
import assert from 'node:assert/strict';
import { matches, recentFiles, timeline } from '../web/panels/crew-file.js';

const event = (at, outcome, extra) => ({ at, tool: 'bash', intent: 'Build', outcome, ...extra });

test('a result replaces its own start, not that of a parallel call', () => {
  const rows = timeline([event(1, 'start'), event(5, 'start'), event(9, 'failed', { durationMs: 4 })]);
  assert.deepEqual(rows.map(({ at, outcome }) => [at, outcome]), [
    [9, 'failed'],
    [1, 'start'],
  ]);
});

test('a result whose start is no longer in the tail still shows', () => {
  const rows = timeline([event(5, 'ok', { durationMs: 4 }), event(6, 'finished', { tool: '', intent: '' })]);
  assert.deepEqual(rows.map((row) => row.outcome), ['finished', 'ok']);
});

test('search needs every word, in any field and any order', () => {
  const ivy = { id: 'a1', name: 'Ivy', project: 'night-mail', role: 'reviewer', model: undefined, provider: null };
  assert.equal(matches(ivy, 'REVIEW ivy'), true);
  assert.equal(matches(ivy, 'ivy tide'), false);
  assert.equal(matches(ivy, 'approval', 'Running Approval'), true);
  assert.equal(matches(ivy, 'undefined'), false);
  assert.equal(matches(ivy, '  '), true);
});

test('repeated edits of a file become one row with its latest time', () => {
  const rows = recentFiles([
    { key: 'a', name: 'a.js', at: 5 },
    { key: 'b', name: 'b.js', at: 6 },
    { key: 'a', name: 'a.js', at: 9 },
  ]);
  assert.deepEqual(rows.map(({ key, at, times }) => [key, at, times]), [
    ['a', 9, 2],
    ['b', 6, 1],
  ]);
});
