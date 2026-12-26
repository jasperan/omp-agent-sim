import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { showcase } from '../web/demo.js';
import { art } from '../web/panels/icons.js';
import { createJournal, createProjection, eventsOf, isolate, scopedStorage } from '../web/building/wing-feed.js';
import { wings } from '../web/building/wing-rooms.js';

const now = 1_800_000_000_000;
const worker = (id, extra) => ({ id, name: id, project: 'mail', role: 'coder', parent: null, state: 'thinking', at: now, events: [], ...extra });
const done = (at, extra) => ({ at, state: 'editing', tool: 'edit', outcome: 'ok', ...extra });

test('every room has a module, an emblem and words of its own', () => {
  assert.equal(new Set(wings.map(({ id }) => id)).size, 9);
  for (const { id, name, about } of wings) {
    assert.ok(existsSync(new URL(`../web/building/${id}.js`, import.meta.url)), id);
    assert.ok(art[id] && name && about, id);
  }
});

test('played frames can never name a live session or a demo worker, and stay consistent among themselves', () => {
  const live = '0123456789abcdef', boss = 'demo-night-mail';
  const [frame] = isolate([{ at: now, workers: [
    worker(live, { parent: boss, waitingFor: [boss], mail: [{ from: live, to: boss, at: now }], absent: true, connected: true }),
    worker(boss), worker('cart-w1'),
  ] }]);
  const [child, lead, clip] = frame.workers;
  for (const { id } of frame.workers) assert.doesNotMatch(id, /^(?:[0-9a-f]{16}|demo-.*)$/);
  assert.equal(new Set(frame.workers.map((w) => w.id)).size, 3);
  assert.equal(child.parent, lead.id);
  assert.deepEqual(child.waitingFor, [lead.id]);
  assert.deepEqual([child.mail[0].from, child.mail[0].to], [child.id, lead.id]);
  assert.equal(clip.id, 'cart-w1');
  assert.ok(!('absent' in child) && !('connected' in child));
  assert.throws(() => isolate([]));
  assert.throws(() => isolate([{ at: 'soon', workers: [] }]));
});

test('what a room stores in the demo or a replay stays out of the live settings', () => {
  const live = {};
  let mode = 'demo';
  const storage = scopedStorage(live, () => mode);
  storage.setItem('pins', 'demo');
  storage.theme = 'loud';
  assert.deepEqual([storage.getItem('pins'), storage.theme, live], ['demo', 'loud', {}]);
  mode = 'replay';
  assert.equal(storage.getItem('pins'), null);
  mode = 'live';
  assert.equal(storage.pins, undefined);
  storage.pins = 'mine';
  assert.deepEqual(live, { pins: 'mine' });
  mode = 'demo';
  delete storage.pins;
  assert.deepEqual(live, { pins: 'mine' });
});

test('a worker’s records become journal events without inventing what was not recorded', () => {
  const events = eventsOf(worker('a', {
    parent: 'b', model: 'opus', waitingFor: ['c'], usage: { input: 10, output: 2, cached: 4, mixed: true },
    events: [done(now, { outcome: 'start' }), done(now + 5, { durationMs: 5 }), { at: now + 9, tool: 'bash', state: 'running', outcome: 'tests-passed' }],
    edits: [{ at: now + 5, key: 'file-1' }, { at: now + 7, key: 'file-2' }],
    mail: [{ from: 'a', to: 'c', at: now + 6 }, { from: 'c', to: 'a', at: now + 6 }],
  }));
  const of = (kind) => events.filter((e) => e.kind === kind);
  assert.equal(new Set(events.map((e) => e.id)).size, events.length);
  assert.deepEqual(of('result').map((e) => [e.at - now, e.artifact, e.files]), [[5, 'edit', ['file-1']], [9, 'test', undefined], [7, 'edit', ['file-2']]]);
  assert.deepEqual(of('mail').map((e) => e.target), ['c']);
  assert.deepEqual(of('wait').map((e) => e.target), ['c']);
  const [usage] = of('usage');
  assert.deepEqual([usage.input, usage.output, usage.cache, 'model' in usage, 'cost' in usage], [10, 2, 4, false, false]);
  for (const e of events) assert.ok(!('key' in e) && !('task' in e) && e.v === 1 && e.parent === 'b');
});

test('events keep their array until something changes', () => {
  const p = createProjection(), { workers } = showcase(20, now);
  const first = p.demo(workers);
  assert.ok(first.length && first.every((e, i) => !i || e.at >= first[i - 1].at));
  assert.equal(p.demo(showcase(20, now).workers), first);
  assert.notEqual(p.demo(showcase(24, now + 4000).workers), first);
});

test('a replay tells everything up to the moment shown and nothing after it, in either direction', () => {
  const p = createProjection(), frames = [0, 1, 2].map((n) => ({ at: now + n * 1000, workers: [worker('a', { at: now + n * 1000, events: [done(now + n * 1000)] })] }));
  const times = (at) => p.replay(frames, now + at).map((e) => e.at - now);
  assert.deepEqual(times(0), [0]);
  assert.deepEqual(times(2500), [0, 1000, 2000]);
  assert.equal(p.replay(frames, now + 2600), p.replay(frames, now + 2700));
  assert.deepEqual(times(1200), [0, 1000]);
  assert.deepEqual(p.replay([{ at: now, workers: [] }], now), []);
});

test('the journal is read on demand, grows in place and stops where the page is not local', async () => {
  const event = (id, at) => ({ v: 1, id, at, worker: 'a', project: 'mail', scope: 's', kind: 'start' });
  const replies = [], asked = [];
  let time = 0, told = 0;
  const reply = (status, data) => ({ status, ok: status === 200, headers: new Headers({ ETag: `"${asked.length}"` }), json: async () => data });
  const journal = createJournal({ clock: () => time, changed: () => told++, load: async (url, { headers }) => (asked.push([url, headers['If-None-Match']]), replies.shift()) });
  const read = (at) => ((time = at), journal.poll(5000));
  replies.push(reply(200, { events: [event('b', 2), { id: 'odd' }], partial: false, cursor: 'c1', full: true }));
  await read(0);
  assert.deepEqual(journal.events.map((e) => e.id), ['b']);
  assert.equal(read(9000), undefined, 'nothing new was heard');
  journal.touch();
  assert.equal(read(4000), undefined, 'too soon');
  replies.push(reply(200, { events: [event('late', 1)], partial: true, cursor: 'c2', full: false }));
  await read(9000);
  assert.deepEqual(journal.events.map((e) => e.id), ['late', 'b']);
  assert.equal(journal.partial, true);
  const { events } = journal;
  journal.touch();
  replies.push(reply(304));
  await read(15000);
  assert.equal(journal.events, events);
  journal.touch();
  replies.push(reply(403));
  await read(21000);
  journal.touch();
  assert.equal(read(99000), undefined);
  journal.reconnect();
  replies.push(reply(200, { events: [event('z', 9)], cursor: 'd1', full: true }));
  await read(99000);
  assert.deepEqual(journal.events.map((e) => e.id), ['z'], 'a restarted server starts over');
  assert.deepEqual(asked.map(([url]) => url), ['./journal', './journal?since=c1', './journal?since=c2', './journal?since=c2', './journal?since=c2']);
  assert.equal(told, 3);
});
