import test from 'node:test';
import assert from 'node:assert/strict';
import { dependencies } from '../web/scene/threads.js';
import { handover } from '../web/panels/handover.js';
import { readScene, sceneLink, site } from '../web/panels/scene-link.js';
import { clip, createMoments } from '../web/panels/moments.js';
import { search } from '../web/panels/palette.js';
import { vital } from '../web/crew/vitals.js';

const now = Date.UTC(2026, 8, 24, 19);
const worker = (id, extra) => ({ id, name: `Name ${id}`, project: 'atlas', role: 'coder', parent: null, state: 'editing', at: now - 1000, events: [], ...extra });

test('a chain of waits reaches through others, names its end and survives a loop', () => {
  const a = worker('a', { waitingFor: ['b', 'gone'] }), b = worker('b', { waitingFor: ['c'] }), c = worker('c'),
    d = worker('d', { waitingFor: ['b'] });
  const found = dependencies([a, b, c, d], 'b');
  assert.deepEqual([found.ahead, found.behind, found.ends, found.loop], [['c'], ['a', 'd'], ['c'], false]);
  // Someone else's wait on the same agent is not part of this one's chain.
  assert.deepEqual(dependencies([a, b, c, d], 'a').links.map(({ parent, id }) => parent + id), ['ab', 'bc']);
  c.waitingFor = ['a'];
  const round = dependencies([a, b, c], 'a');
  assert.deepEqual([round.ahead, round.ends, round.loop], [['b', 'c'], [], true]);
  assert.equal(dependencies([a], 'x'), undefined);
});

test('a live scene link carries only the look, and never the address or key of a shared office', () => {
  const place = { hostname: 'office.example.net', origin: 'https://office.example.net', pathname: '/open/0123secret/' };
  const live = sceneLink({ demo: false, at: 99, scene: 'crowd', light: 'dusk', weather: 'auto', season: 'winter<', screen: 'off',
    cam: { x: 1, y: 2, w: 300 }, project: 'secret-client' }, place);
  assert.equal(live, 'http://127.0.0.1:4317/?demo&light=dusk');
  const proxied = { hostname: '127.0.0.1', origin: 'http://127.0.0.1:14320', pathname: '/open/0123secret/' };
  assert.equal(sceneLink({}, proxied), 'http://127.0.0.1:4317/?demo');
  const { hostname, origin, pathname } = new URL(site);
  assert.equal(sceneLink({}, { hostname, origin, pathname }), `${site}?demo`);
  assert.equal(sceneLink({}, { hostname, origin, pathname: '/open/0123secret/' }), 'http://127.0.0.1:4317/?demo');
});

test('a demo link returns to its place, and only the demo obeys one', () => {
  const address = new URL(sceneLink({ demo: true, at: 45.7, scene: 'crowd', cam: { x: -12.4, y: 200, w: 480 }, project: 'night-mail' },
    { hostname: 'localhost', origin: 'http://localhost:4319', pathname: '/' }));
  assert.equal(address.origin, 'http://localhost:4319');
  assert.equal(address.searchParams.get('at'), '45');
  assert.equal(address.searchParams.get('scene'), 'crowd');
  assert.deepEqual(readScene(address.search), { ambient: false, cam: { x: -12, y: 200, w: 480 }, project: 'night-mail' });
  assert.deepEqual(readScene(address.search.replace('demo&', '')), { ambient: false });
  assert.equal(readScene('?demo&cam=1_2_x').cam, undefined);
});

test('a handover says where it comes from, what changed after the tests and what is unknown', () => {
  const w = worker('a', {
    approval: true, approvalAt: now - 60000, report: { at: now - 9000, outcome: 'passed' },
    edits: [{ at: now - 20000, key: 'k', name: 'map.ts' }, { at: now - 5000, key: 'k', name: 'map.ts' }],
    events: [{ at: now - 9000, tool: 'bash', intent: 'Running\n# tests', outcome: 'tests-passed' }],
  });
  const view = { workers: [w, worker('b')], now, demo: true, online: false, replay: false };
  const text = handover(view, ['a']);
  assert.match(text, /DEMO/);
  assert.match(text, /Needs your approval · for 1m 0s/);
  assert.match(text, /1 change recorded after it/);
  assert.match(text, /map\.ts · 2 changes/);
  assert.match(text, /Running # tests/, 'recorded text cannot start a heading of its own');
  assert.doesNotMatch(text, /Name b|Reported tokens/);
  const bare = handover({ ...view, demo: false }, ['b']);
  assert.match(bare, /OFFLINE/);
  assert.match(bare, /Last test result: none recorded/);
});

test('session health follows recorded times and results only', () => {
  const result = (outcome, n) => ({ at: now - 60000 + n, outcome, tool: 'bash', durationMs: 100 * (n + 1) });
  const failing = worker('a', { events: [result('ok', 0), ...[1, 2, 3].map((n) => result('failed', n))] });
  assert.equal(vital(failing, now).kind, 'trouble');
  assert.deepEqual([vital(failing, now).failures, vital(failing, now).results, vital(failing, now).median], [3, 4, 200]);
  assert.equal(vital({ ...failing, events: [...failing.events, result('ok', 4)] }, now).kind, 'ok');
  const old = { at: now - 700000 };
  assert.equal(vital(worker('a', old), now).kind, 'silent');
  assert.equal(vital(worker('a', { ...old, openTools: [{ tool: 'bash', at: now - 700000 }] }), now).kind, 'long');
  assert.equal(vital(worker('a', { ...old, openTools: [{ tool: 'wait', at: now - 700000 }] }), now).kind, 'ok');
  assert.equal(vital(worker('a', { ...old, state: 'quiet' }), now).kind, 'rest');
});

const frames = (...times) => times.map((seconds) => ({ at: now + seconds * 1000, workers: [{ id: 'a', events: [] }] }));
test('a clip starts before its moment and never claims one the recording missed', () => {
  const seen = frames(-200, -100, -20, 0, 30, 300);
  assert.deepEqual(clip(seen, now), seen.slice(1, 5));
  assert.equal(clip(frames(10, 20), now), undefined);
  assert.equal(clip(frames(-300, -200), now), undefined);
  assert.equal(clip([], now), undefined);
});

test('bookmarks keep only a time and a note, follow the source on show and pick up what came after', () => {
  const live = {}, demo = {};
  let storage = live, visit = frames(-60, 0);
  const moments = createMoments({ get storage() { return storage; }, frames: () => visit });
  moments.update({ now });
  assert.deepEqual(moments.add(now, ' login broke '), { added: true, saved: true });
  assert.equal(moments.add(now).added, false);
  assert.deepEqual(Object.values(live).map((text) => JSON.parse(text)), [[{ at: now, note: 'login broke' }]]);

  storage = demo;
  moments.update({ now: now + 90000, demo: true });
  assert.deepEqual(moments.list(), []);
  assert.deepEqual(Object.keys(demo), []);

  storage = live;
  visit = frames(-60, 0, 40);
  moments.update({ now: now + 90000 });
  visit = frames(500);
  assert.equal(moments.frames(now).length, 3);
  moments.remove(now);
  assert.deepEqual(moments.list(), []);
  live['after-hours:moments'] = '[{"at":"x"},{"at":5,"note":{}},null]';
  assert.deepEqual(moments.list(), [{ at: 5, note: '' }]);
});

test('the palette wants every word, prefers names that start with them and hides the long tail', () => {
  const list = [
    { group: 'Person', title: 'Follow Willow', words: 'atlas', deep: true },
    { group: 'Person', title: 'Willow', words: 'atlas coder' },
    { group: 'Office', title: 'Whiteboard' },
  ];
  assert.deepEqual(search(list, '').map((c) => c.title), ['Willow', 'Whiteboard']);
  assert.deepEqual(search(list, 'wil').map((c) => c.title), ['Willow', 'Follow Willow']);
  assert.deepEqual(search(list, 'follow WIL').map((c) => c.title), ['Follow Willow']);
  assert.deepEqual(search(list, 'coder board'), []);
});
