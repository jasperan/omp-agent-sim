import test from 'node:test';
import assert from 'node:assert/strict';
import { alerts, clear, longCalls, queue, readPreferences, requests } from '../attention.js';

const now = Date.UTC(2025, 0, 6, 9),
  minute = 60_000;
const worker = (id, extra) => ({ id, name: id, project: 'grove', parent: null, state: 'running', at: now, intent: '', events: [], ...extra });
const view = (workers, extra) => ({ workers, now, online: true, demo: false, replay: false, ...extra });
const found = (list) => list.map(({ id, kind }) => `${id} ${kind}`);

test('an approval counts while its agent reports running, next to a question of its own', () => {
  const list = requests(
    view([
      worker('ivy', { approval: true, approvalAt: now - minute }),
      worker('noah', {
        state: 'blocked',
        approval: true,
        openTools: [{ tool: 'ask', intent: 'Which date?', at: now - 5 * minute, background: false }],
      }),
    ]),
  );
  // The wait of an approval without a recorded start is unknown, so it comes last.
  assert.deepEqual(found(list), ['ivy approval', 'noah approval', 'noah question']);
  assert.deepEqual(list.map((r) => r.at), [now - minute, undefined, now - 5 * minute]);
});

test('a failure settles only after a pause and outlives the quiet state', () => {
  const failed = (at, state) => worker('ivy', { state, at, events: [{ at, tool: 'bash', intent: '', outcome: 'failed' }] });
  const [fresh] = requests(view([failed(now - 5000, 'error')]));
  assert.equal(fresh.settling, true);
  const [old] = requests(view([failed(now - 3 * minute, 'error')])),
    [quiet] = requests(view([failed(now - 3 * minute, 'quiet')]));
  assert.equal(old.settling, false);
  // Clearing one clears the other.
  assert.equal(old.key, quiet.key);
  const moved = failed(now - 3 * minute, 'thinking');
  assert.deepEqual(requests(view([moved])), []);
});

test('nobody is said to wait without a feed, or after leaving', () => {
  const ivy = worker('ivy', { approval: true, state: 'blocked' });
  assert.deepEqual(requests(view([ivy], { online: false })), []);
  assert.deepEqual(requests(view([{ ...ivy, absent: true }])), []);
  assert.equal(requests(view([ivy], { online: false, replay: true })).length, 2);
});

test('only failures can be cleared by hand, one at a time, and recordings keep theirs', () => {
  const stuck = (at) => worker('rowan', { state: 'error', at, approval: true });
  const before = view([stuck(now - minute)]);
  for (const request of queue(before)) clear(request);
  assert.deepEqual(found(queue(before)), ['rowan approval']);
  assert.deepEqual(found(queue({ ...before, replay: true })), ['rowan approval', 'rowan failure']);
  assert.deepEqual(found(queue(view([stuck(now - minute + 1)]))), ['rowan approval', 'rowan failure']);
});

test('long calls leave out waits, questions and calls that still need permission', () => {
  const at = now - 11 * minute,
    open = (tool, start = at) => ({ tool, intent: '', at: start, background: false });
  const list = longCalls(
    view([
      worker('ivy', { openTools: [open('bash'), open('wait'), open('ask'), open('task'), open('bash', now), open('eval', 0)] }),
      worker('noah', { approval: true, openTools: [open('bash')] }),
    ]),
  );
  assert.deepEqual(found(list), ['ivy long']);
});

test('alerts skip fresh failures, old finishes and subagents that finish', () => {
  const done = (at) => ({ state: 'quiet', events: [{ at, tool: '', intent: '', outcome: 'finished' }] });
  const snapshot = view([
    worker('ivy', done(now - 1000)),
    worker('noah', done(now - 60 * minute)),
    worker('mae', { ...done(now - 1000), parent: 'ivy' }),
    worker('kit', { state: 'error', at: now - 1000 }),
  ]);
  assert.deepEqual(found(alerts(snapshot, queue(snapshot))), ['ivy finished']);
});

test('damaged notification settings never turn notifications on', () => {
  for (const text of [null, 'x', '7', '{"on":"yes","about":1}']) {
    const prefs = readPreferences(text);
    assert.deepEqual([prefs.on, prefs.about, prefs.approval], [false, false, true]);
  }
  assert.equal(readPreferences('{"approval":false}').approval, false);
});
