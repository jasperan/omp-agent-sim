import test from 'node:test';
import assert from 'node:assert/strict';
import { digest, models, savingsLedger, savingsTrend } from '../shift.js';
import { waitLinks } from '../threads.js';
import { showcase } from '../demo.js';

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

test('daily savings credit only what one server counted between looks, and compare sums', () => {
  const day = 86400000, count = (since, k) => ({ since, saved: 10 * k, toolInput: 20 * k, charsSaved: 30 * k, chars: 70 * k, avoided: k, cost: 3 * k });
  const first = savingsLedger();
  first.observe(count(1, 5), now - day);
  assert.deepEqual(first.days, {}, 'history from before the first look has no known day');
  first.observe(count(1, 7), now - day);
  // Another visit picks up from the stored mark; a restarted server starts over.
  const next = savingsLedger(JSON.parse(JSON.stringify(first)));
  next.observe({ ...count(1, 7), saved: 71, toolInput: 180 }, now);
  next.observe(count(2, 99), now);
  assert.equal(next.observe(count(2, 99), now), false);
  const { total, days } = savingsTrend(next.days, now);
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
