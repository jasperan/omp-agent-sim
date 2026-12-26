import test from 'node:test';
import assert from 'node:assert/strict';
import { briefing, digest, models, savingsTrend } from '../web/panels/shift.js';
import { waitLinks } from '../web/scene/threads.js';
import { showcase } from '../web/demo.js';

const now = Date.UTC(2026, 11, 24);

test('overlapping tails count equal-time results once and distinguish a later pass from a mere success', () => {
  const days = {}, report = digest(now, days);
  const failure = { at: now + 1, outcome: 'failed', state: 'checking', tool: 'bash' };
  const a = { id: 'a', name: 'Lead', project: 'garden', events: [{ at: now, outcome: 'finished' }, failure], edits: [{ at: now + 2, key: 'secret' }] };
  report.observe([a]);
  a.events.push(failure, { at: now + 2, outcome: 'ok', tool: 'bash' });
  const b = { ...a, id: 'b', name: 'Partner', events: [] };
  report.observe([a, b]);
  report.observe([a, b]);
  assert.equal(report.people.get('a').recovered, false);
  assert.equal(report.files.get('secret').size, 2);
  assert.equal(report.projects.size, 1);
  a.events.push({ at: now + 3, outcome: 'tests-passed' }, { at: now + 4, outcome: 'finished' });
  report.observe([a, b]);
  assert.equal(report.people.get('a').recovered, true);
  assert.deepEqual(days, { '2026-12-24': { finished: 1, failed: 2, passed: 1, edits: 2 } });
  assert.equal(report.partial, false);
  report.gap();
  assert.equal(report.partial, true);
});

test('the savings trend compares sums and leaves unmeasured days blank', () => {
  const none = { charsSaved: 0, chars: 0, avoided: 0, cost: 0 };
  const { total, days } = savingsTrend({
    '2026-12-23': { saved: 20, toolInput: 40, charsSaved: 60, chars: 140, avoided: 3, returned: 1, cost: 6 },
    '2026-12-24': { ...none, saved: 1, toolInput: 40 },
  }, now);
  assert.equal(days.length, 14);
  assert.deepEqual(days.at(-2), { date: '2026-12-23', tokens: 50, chars: 30, cost: 25 });
  assert.deepEqual(days.at(-1), { date: '2026-12-24', tokens: 2.5, chars: undefined, cost: undefined });
  assert.equal(total.tokens, 100 * 21 / 80);
  assert.deepEqual(days[0], { date: '2026-12-11' });
});

test('measured throughput covers only current streams; wait arrows require explicit targets', () => {
  const workers = [{ id: 'a', model: 'one', state: 'waiting' }, { id: 'b', model: 'one', parent: 'a', usage: { input: 99, output: 54 } }];
  assert.deepEqual(waitLinks(workers), []);
  workers[0].waitingFor = ['b'];
  assert.deepEqual(waitLinks(workers, 'b'), [{ parent: 'a', id: 'b', wait: true }]);
  assert.deepEqual(waitLinks(workers, 'c'), []);
  assert.deepEqual(models(workers, new Map([['b', 12.5]])), [
    { model: 'one', count: 2, rate: 12.5, measured: 1, coverage: 1, input: 99, output: 54 },
  ]);
});

test('crowd, quiet, failure and server fixtures have deterministic and distinct workloads', () => {
  const crowd = showcase(10, now, 'crowd').workers;
  assert.equal(new Set(crowd.map(w => w.id)).size, 50);
  assert.equal(crowd.filter(w => w.approval).length, 3);
  assert.deepEqual(crowd, showcase(10, now, 'crowd').workers);
  assert.ok(showcase(10, now, 'sleep').workers.every(w => w.state === 'quiet' && w.events.length === 0));
  const at = seconds => showcase(seconds, now + seconds * 1000, 'changeover').workers;
  assert.equal(at(12).filter(w => w.state === 'quiet').length, 16);
  const visitors = at(45);
  assert.equal(visitors.length, 50);
  assert.ok(visitors.every(w => w.state === 'quiet' && !w.openTools && !w.approval));
  assert.deepEqual(at(83).filter(w => w.openTools).map(w => w.id), visitors.map(w => w.id));
  const first = showcase(0, now, 'incident').workers.find(w => w.name === 'Dispatch0');
  assert.equal(first.report.outcome, 'failed');
  const next = showcase(9, now + 9000, 'incident').workers.find(w => w.id === first.id);
  assert.equal(next.report.outcome, 'passed');
  assert.ok(showcase(3, now, 'server').workers.some(w => w.oracle?.[0].phase === 'running'));
});

test('the briefing puts whoever waits for you first and names each worker once', () => {
  const at = now + 60000, w = (id, extra) => ({ id, name: id, project: 'garden', state: 'finished', at, events: [], ...extra });
  const done = { at: at + 9, outcome: 'finished' }, edits = [{ at: at + 5, key: 'f' }];
  const pass = { at: at + 7, outcome: 'tests-passed', durationMs: 1 }, fail = { at: at + 1, outcome: 'failed', state: 'checking', tool: 'bash' };
  const workers = [
    w('fine', { events: [pass, done], edits: [{ at: at + 5, key: 'g' }] }),
    w('untested', { events: [done], edits: [{ at: at + 5, key: 'h' }] }),
    w('during', { events: [{ ...pass, durationMs: 4 }, done], edits: [{ at: at + 5, key: 'i' }] }),
    w('red', { events: [fail, done], edits: [{ at: at + 5, key: 'j' }] }),
    w('asks', { state: 'blocked', events: [fail] }),
    w('waits', { state: 'waiting', waitingFor: ['asks'] }),
  ];
  const data = digest(now);
  data.observe(workers);
  const list = briefing({ workers, now: at + 60000, online: true, demo: false, replay: false }, data);
  assert.deepEqual(list.map(({ kind, id }) => `${kind} ${id}`), ['you asks', 'red red', 'check untested', 'check during', 'good fine']);
  assert.match(list[0].text, /1 agent waits behind this/);
});
