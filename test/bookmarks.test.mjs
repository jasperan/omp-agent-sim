import test from 'node:test';
import assert from 'node:assert/strict';
import { bookmarks, leap } from '../web/panels/bookmarks.js';
import { bulletins } from '../web/panels/bulletins.js';

const event = (at, outcome, extra) => ({ at, tool: 'bash', state: 'running', outcome, ...extra });
const frame = (at, ...workers) => ({ at, workers });
const brief = (frames) => bookmarks(frames).map(({ index, kind }) => `${index}:${kind}`);

test('a moment is marked once, where it first shows, and old history is not', () => {
  const old = event(5, 'failed'),
    failure = event(120, 'failed', { cue: 'test-failed' }),
    pass = event(190, 'tests-passed');
  const lead = (...events) => ({ id: 'a', events });
  assert.deepEqual(
    brief([
      frame(100, lead(old)),
      frame(200, lead(old, failure, pass)),
      frame(300, lead(failure, pass)),
      frame(400, lead(pass), { id: 'late', parent: 'a', events: [event(50, 'failed'), event(400, 'finished')] }),
    ]),
    ['1:failure', '1:pass', '3:handoff'],
  );
});

test('a snapshot sent before a slow log line still leaves the next one to show it', () => {
  assert.deepEqual(brief([frame(100, { id: 'a', events: [] }), frame(150, { id: 'a', events: [event(90, 'input')] })]), ['1:input']);
});

test('delegation counts once OMP confirms it, on a call already shown as started', () => {
  const start = event(110, 'start', { tool: 'task' });
  assert.deepEqual(
    brief([
      frame(100, { id: 'a', events: [] }),
      frame(110, { id: 'a', events: [start] }),
      frame(120, { id: 'a', events: [{ ...start, cue: 'delegate' }, event(120, 'ok', { tool: 'task' })] }),
    ]),
    ['2:handoff'],
  );
});

test('an approval is marked each time it opens, not while it stays open or ends', () => {
  const at = (time, approval) => frame(time, { id: 'a', events: [], approval });
  assert.deepEqual(brief([at(1, false), at(2, true), at(3, true), at(4, false), at(5, true)]), ['1:approval', '4:approval']);
});

test('a message whose send is logged late is one handoff', () => {
  const mail = (...rows) => ({ id: 'a', events: [], mail: rows.map((row) => ({ from: 'a', to: 'b', ...row })) });
  assert.deepEqual(
    brief([frame(100, mail()), frame(210, mail({ at: 203, received: true })), frame(260, mail({ at: 200, received: true }, { at: 250 }))]),
    ['1:handoff', '2:handoff'],
  );
});

test('quiet stretches are shortened, busy ones and the run-up are not', () => {
  assert.equal(leap(1000, 0, 600_000), 1000);
  assert.equal(leap(8000, 0, 600_000), 599_000);
  assert.equal(leap(599_500, 0, 600_000), 599_500);
  assert.equal(leap(8000, 0, 8500), 8000);
});

test('the wall ties recorded relations only and keeps finished notes in the tray', () => {
  const lead = { id: 'a', parent: null, state: 'waiting', checklist: { at: 1, items: [{ status: 'done' }, { status: 'active' }] } };
  const child = { id: 'b', parent: 'a', state: 'editing' };
  const team = { from: 'a', to: 'b', waiting: false };
  const { pins, owners, archived, cords } = bulletins([lead, child]);
  assert.deepEqual([pins, owners, archived], [['active'], [lead], 1]);
  assert.deepEqual(cords, [team]);
  assert.deepEqual(bulletins([{ ...lead, waitingFor: ['b', 'gone'] }, child]).cords, [team, { ...team, waiting: true }]);
  assert.deepEqual(bulletins([lead, { ...child, absent: true }]).cords, []);
});
