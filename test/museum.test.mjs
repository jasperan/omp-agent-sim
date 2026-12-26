import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createStore, dayLength, district, edition, emptyState, evidence, exhibits, garden, ingest, mergeState, readState, records, releaseEvidence,
  reelFor, searchRecords, webAddress,
} from '../web/building/museum-model.js';
import { demoState } from '../web/building/museum-demo.js';

const noon = Date.UTC(2026, 9, 14, 12), minute = 60_000;
let serial = 0;
const event = (at, artifact, outcome = 'ok', extra = {}) => ({ v: 1, id: `e${++serial}`, at, worker: 'w1', project: 'harbor', scope: 's1', kind: 'result', tool: 'bash', artifact, outcome, ...extra });
const told = (events, options) => {
  const state = emptyState();
  ingest(state, events, { now: noon + dayLength, ...options });
  return state;
};
const release = (at, extra) => ({ id: `r${at}`, project: 'harbor', title: 'First light', at, notes: '', link: '', video: '', deployment: '', reel: '', ...extra });

test('commits, pushes and pull requests never become exhibits', () => {
  const state = told([event(noon, 'commit'), event(noon + 1, 'push'), event(noon + 2, 'pr'), event(noon + 3, 'test', 'tests-passed')]);
  assert.deepEqual(exhibits(state), []);
  assert.equal(garden(state)[0].blooms, 0);
  assert.equal(district(state, [], noon + minute)[0].storeys.length, 0);
});

test('one rollout is one unnamed deployment until somebody names it', () => {
  const events = [event(noon, 'deploy'), event(noon + minute, 'deploy', 'ok', { worker: 'w2' }), event(noon + 90 * minute, 'deploy')];
  const state = told(events);
  assert.equal(state.deployments.length, 2);
  assert.equal(state.deployments[0].by.length, 2);
  state.releases.push(release(noon, { deployment: state.deployments[0].id }));
  assert.deepEqual(exhibits(state).map((e) => e.kind), ['deployment', 'release']);
});

test('reading the same or a trimmed journal again changes nothing', () => {
  const events = [event(noon, 'test', 'failed'), event(noon + minute, 'test', 'failed'), event(noon + 2 * minute, 'commit'),
    event(noon + 3 * minute, 'test', 'tests-passed'), event(noon + 4 * minute, 'deploy'), event(noon + 5 * minute, 'deploy')];
  const state = told(events), before = structuredClone(state);
  for (const from of [0, 1, 3, 5]) assert.equal(ingest(state, events.slice(from), { now: noon + dayLength }), false);
  assert.deepEqual(state, before);
});

test('only a pass in the same checkout ends an incident, also when the failure has left the journal', () => {
  const state = told([event(noon, 'test', 'failed'), event(noon + minute, 'test', 'tests-passed', { scope: 's2' })]);
  assert.equal(state.incidents[0].end, undefined);
  assert.equal(edition(state, '2026-10-14').incidents[0].open, true);
  ingest(state, [event(noon + dayLength, 'test', 'tests-passed')], { now: noon + dayLength });
  assert.equal(state.incidents[0].end, noon + dayLength);
  assert.equal(edition(state, '2026-10-14').incidents[0].open, true, 'yesterday’s paper keeps what was known that day');
  assert.equal(edition(state, '2026-10-15').lead.kind, 'comeback');
});

test('a release counts the work since the release before it, by the minute', () => {
  const events = [event(noon, 'commit'), event(noon + 2 * minute, 'commit'), event(noon + 3 * minute, 'test', 'tests-passed'), event(noon + 9 * minute, 'commit')];
  const state = told(events);
  state.releases.push(release(noon + minute), release(noon + 5 * minute, { title: 'Second' }));
  const [second, first] = exhibits(state);
  assert.equal(releaseEvidence(state, events, first).commits, 1);
  assert.deepEqual([releaseEvidence(state, events, second).commits, releaseEvidence(state, events, second).passes], [1, 1]);
  assert.equal(district(state, events, noon + 10 * minute)[0].since.commits, 1);
});

test('days that have left the journal still count towards a release', () => {
  const old = [event(noon - 3 * dayLength, 'commit'), event(noon - 3 * dayLength + 1, 'commit')], fresh = [event(noon, 'commit')];
  const state = told([...old, ...fresh]);
  assert.equal(evidence(state, fresh, 'harbor', -Infinity, noon + 1).commits, 3);
});

test('the garden grows by milestones, not by volume', () => {
  const busy = told(Array.from({ length: 200 }, (_, i) => event(noon + i, 'read')));
  assert.deepEqual(garden(busy)[0].earned, ['started']);
  const steady = told([], { memory: { harbor: { passed: 30, days: ['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05', '2026-10-06', '2026-10-07'] } } });
  assert.deepEqual(garden(steady)[0].earned, ['started', 'passed', 'week', 'passes25']);
  assert.equal(garden(steady)[0].marks.week, '2026-10-07');
  assert.equal(garden(steady)[0].marks.passed, '', 'a pass without a recorded date stays undated');
});

test('taking a release down takes its milestone and trophy along', () => {
  const state = told([event(noon, 'commit')]);
  state.releases.push(release(noon));
  ingest(state, [], { now: noon });
  assert.ok(garden(state)[0].earned.includes('released') && state.trophies.star);
  state.releases = [];
  ingest(state, [], { now: noon });
  assert.ok(!garden(state)[0].earned.includes('released') && !state.trophies.star);
});

test('old days fold into a total without losing milestones', () => {
  const state = emptyState();
  for (let i = 0; i < 3100; i++) (state.days.harbor ??= {})[new Date(Date.UTC(2015, 0, 1) + i * dayLength).toISOString().slice(0, 10)] = { passes: 1 };
  ingest(state, [], { now: noon });
  assert.equal(Object.keys(state.days.harbor).length, 3000);
  assert.deepEqual([state.carry.harbor.days, state.carry.harbor.passes], [100, 100]);
  assert.ok(garden(state)[0].earned.includes('quarter'));
  const again = structuredClone(state);
  ingest(state, [], { now: noon, memory: { harbor: { days: ['2015-01-02'] } } });
  assert.deepEqual(state, again);
});

test('a second tab’s changes survive ours, and full storage is reported', () => {
  const storage = {}, ours = createStore({ storage, key: 'm' }), theirs = createStore({ storage, key: 'm' });
  theirs.change((s) => { s.releases.push(release(noon)); });
  ours.change((s) => { s.awards.push({ id: 'a', title: 'Kindness', at: noon, project: '', reason: '' }); });
  const kept = readState(JSON.parse(storage.m));
  assert.deepEqual([kept.releases.length, kept.awards.length], [1, 1]);
  const full = createStore({ key: 'm', storage: new Proxy({}, { set() { throw new Error('full'); } }) });
  full.change((s) => { s.awards.push({ id: 'b', title: 'Patience', at: noon, project: '', reason: '' }); });
  assert.ok(full.failed && full.state.awards.length === 1);
});

test('imported archives are checked and joined', () => {
  const hostile = JSON.parse('{"v":1,"days":{"__proto__":{"2026-10-14":{"commits":2,"work":-1}},"x":{"nonsense":{}}},"releases":[{"id":"r","project":"p","title":"T","at":1,"link":"javascript:alert(1)"},{"title":"no id"}],"awards":"none","trophies":{"green":{"day":"soon"}}}');
  const state = readState(hostile);
  assert.deepEqual(Object.keys(state.days), ['__proto__', 'x']);
  assert.equal(state.days.x['nonsense'], undefined);
  assert.deepEqual([state.releases.length, state.releases[0].link, state.awards.length, state.trophies.green], [1, '', 0, undefined]);
  assert.equal({}.commits, undefined);
  const mine = told([event(noon, 'commit')]);
  mergeState(mine, state);
  mergeState(mine, state);
  assert.equal(mine.releases.length, 1);
  assert.equal(webAddress('https://user:secret@example.com/'), '');
});

test('the archive can be searched by word, kind and month', () => {
  const state = told([event(noon, 'test', 'failed'), event(noon + 1, 'test', 'tests-passed')]);
  state.releases.push(release(noon, { notes: 'Lamp oil' }));
  const all = records(state);
  assert.deepEqual(searchRecords(all, { query: 'LAMP harbor' }).filter((r) => r.kind === 'release').map((r) => r.title), ['First light']);
  assert.ok(searchRecords(all, { kind: 'incident', month: '2026-10' }).length === 1 && !searchRecords(all, { month: '2026-09' }).length);
});

test('a recording belongs to the main session, and the demo’s past is complete', () => {
  assert.equal(reelFor([event(noon, 'edit', 'ok', { worker: 'child', parent: 'boss' })], 'harbor', noon + 1), 'boss');
  const state = demoState(noon);
  ingest(state, [], { now: noon });
  assert.deepEqual(readState(JSON.parse(JSON.stringify(state))), state);
  assert.ok(exhibits(state).some((e) => e.kind === 'deployment') && exhibits(state).some((e) => e.kind === 'release'));
});
