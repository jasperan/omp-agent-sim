import test from 'node:test';
import assert from 'node:assert/strict';
import { alerts, clear, isQuiet, longCalls, queue, readPreferences, requests, longest, tabTitle } from '../web/panels/attention.js';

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

test('the longest calls are one for each agent, without waits, requests or quick ones', () => {
  const open = (tool, ago, extra) => ({ tool, at: now - ago * 1000, ...extra });
  const list = longest([
    worker('ivy', { openTools: [open('wait', 900), open('bash', 60), open('eval', 300, { background: true })] }),
    worker('noah', { openTools: [open('bash', 500)], approval: true }),
    worker('mae', { openTools: [open('read', 3)] }),
    worker('kit', { openTools: [open('bash', 400)] }),
    worker('sol', { openTools: [open('bash', 20)] }),
    worker('ash', { openTools: [open('bash', 30)] }),
    worker('fay', { openTools: [open('bash', 800)], state: 'offline' }),
    worker('wren'),
  ], now);
  assert.deepEqual(list.map(({ id, tool }) => `${id} ${tool}`), ['kit bash', 'ivy eval', 'ash bash']);
});

test('the tab tells how many need you and how long the first has waited', () => {
  assert.equal(tabTitle([], now, 'Office'), 'Office');
  assert.equal(tabTitle([{ at: now - 20_000 }], now, 'Office'), '(1) needs you · Office');
  assert.equal(tabTitle([{ at: now - minute }, { at: now - 4.5 * minute }, {}], now, 'Office'), '(3) needs you · 4m · Office');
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

test('within a kind, whoever holds up the most agents comes first', () => {
  const asks = (id, ago) => worker(id, { approval: true, approvalAt: now - ago * minute });
  const list = requests(view([asks('ivy', 9), asks('noah', 1), worker('mae', { waitingFor: ['noah'] }), worker('kit', { waitingFor: ['mae'] })]));
  assert.deepEqual(list.map(({ id, waiting }) => [id, waiting]), [['noah', 2], ['ivy', 0]]);
});

test('quiet hours are off by default, run past midnight and ignore damaged times', () => {
  const at = (hours, minutes = 0) => new Date(2026, 0, 6, hours, minutes);
  assert.equal(isQuiet(readPreferences(null), at(23)), false);
  const night = readPreferences('{"quiet":true,"from":"25:00","until":"06:30"}');
  assert.deepEqual([night.from, night.until], ['22:00', '06:30']);
  assert.deepEqual([at(21, 59), at(22), at(3), at(6, 29), at(6, 30)].map((date) => isQuiet(night, date)), [false, true, true, true, false]);
  const lunch = { quiet: true, from: '12:00', until: '13:00' };
  assert.deepEqual([at(11), at(12, 30), at(13)].map((date) => isQuiet(lunch, date)), [false, true, false]);
  assert.equal(isQuiet({ quiet: true, from: '09:00', until: '09:00' }, at(9)), false);
});
