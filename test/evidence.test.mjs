import test from 'node:test';
import assert from 'node:assert/strict';
import { turnsOf } from '../web/building/economy.js';
import { deliverables } from '../web/building/evidence.js';

const now = Date.UTC(2026, 11, 24, 12), at = (s) => now - 1000_000 + s * 1000;
const event = (worker, s, kind, extra) => ({ v: 1, worker, project: 'grove', task: `${worker}-1`, at: at(s), kind, ...extra });
const edit = (worker, s, extra) => event(worker, s, 'result', { tool: 'edit', artifact: 'edit', outcome: 'ok', files: ['f'], ...extra });
const tests = (worker, s, seconds, outcome = 'tests-passed', extra) =>
  event(worker, s, 'result', { tool: 'bash', artifact: 'test', outcome, durationMs: seconds * 1000, ...extra });
const finish = (worker, s, extra) => event(worker, s, 'finish', { outcome: 'finished', ...extra });
const done = (worker, s, artifact, extra) => event(worker, s, 'result', { tool: 'bash', artifact, outcome: 'ok', ...extra });
const lead = { id: 'lead', name: 'lead', project: 'grove', parent: null, edits: [{ at: at(1), key: 'f', name: 'map.js' }] };
const kid = { id: 'kid', name: 'kid', project: 'grove', parent: 'lead' };
const open = (events, extra) => deliverables({ workers: [lead, kid], events, now, partial: false, ...extra });
const only = (events, extra) => {
  const { folders } = open(events, extra);
  assert.equal(folders.length, 1);
  return folders[0];
};

test('an edit made while the tests ran leaves them out of date', () => {
  assert.deepEqual([edit('lead', 12), edit('lead', 25)].map((e) => only([edit('lead', 1), tests('lead', 20, 10), e]).evidence), ['stale', 'stale']);
  const before = only([edit('lead', 9), tests('lead', 20, 10)]);
  assert.deepEqual([before.evidence, before.late, before.files[0].name], ['passed', 0, 'map.js']);
  assert.equal(only([edit('lead', 1)]).evidence, 'missing');
  // A test command that merely ended is neither a pass nor a failure.
  for (const outcome of ['ok', 'unknown']) {
    assert.equal(only([edit('lead', 1), tests('lead', 5, 1, outcome)]).evidence, 'missing');
    assert.equal(only([edit('lead', 1), tests('lead', 5, 1), tests('lead', 9, 1, outcome)]).evidence, 'passed');
  }
  // An edit counts even when its file was not recorded.
  assert.equal(only([tests('lead', 5, 1), edit('lead', 9, { files: undefined })]).evidence, 'stale');
  assert.equal(only([edit('lead', 1), tests('lead', 5, 1), tests('lead', 9, 1, 'failed')]).evidence, 'failed');
});

test('a clean folder has no gaps, and each missing or outdated record adds one', () => {
  const file = [edit('lead', 1), tests('lead', 5, 1), done('kid', 6, 'review'), finish('kid', 7), done('lead', 8, 'commit'),
    event('lead', 9, 'usage', { input: 10, output: 5, cost: 0.0421 }), finish('lead', 9)];
  const clean = only(file);
  assert.deepEqual([clean.gaps, clean.cost, clean.team.length], [[], 0.0421, 1]);
  const without = (n) => only(file.filter((_, i) => i !== n)).gaps;
  for (const n of [1, 2, 3, 4, 5, 6]) assert.equal(without(n).length, 1, `without ${n}: ${without(n)}`);
  assert.equal(only(file, { partial: true }).gaps.length, 1);
  assert.equal(only([...file, tests('kid', 4, 1, 'failed', { key: 'other' })]).gaps.length, 1);
  // One late edit outdates the tests, the review and the delivery.
  assert.equal(only([...file, edit('lead', 8.5)]).gaps.length, 3);
});

test('teammates go into the turn that was open when they began', () => {
  const second = { task: 'lead-2' };
  const { folders } = open([edit('lead', 1), edit('kid', 2, { files: ['g'] }), finish('lead', 3), edit('lead', 10, second), edit('kid', 11, { task: 'kid-2' }), finish('lead', 12, second)]);
  assert.deepEqual(folders.map((f) => [f.from, f.team.map((t) => t.from), f.files.length]), [[at(10), [at(11)], 1], [at(1), [at(2)], 2]]);
  assert.match(only([edit('kid', 2, { parent: 'lead' })]).gaps.join(), /own turn is not in/);
});

test('turns without an id end where a finish was recorded, and mere talk is only counted', () => {
  const bare = [edit('lead', 1), finish('lead', 2), event('lead', 2, 'usage', { cost: 1 }), edit('lead', 5), finish('lead', 6), event('lead', 8, 'usage'), finish('lead', 9)];
  const { folders, empty } = open(bare.map(({ task, ...e }) => e));
  assert.deepEqual([folders.map((f) => f.cost), empty], [[undefined, 1], 1]);
});

test('a checklist is an objective only for the turn that wrote it', () => {
  const plan = (s) => ({ workers: [{ ...lead, checklist: { at: at(s), done: 1, total: 2, items: [{ text: 'Draw the map', status: 'done' }, { text: 'Ink it', status: 'pending' }] } }] });
  const file = [edit('lead', 1), finish('lead', 5)];
  assert.equal(only(file, plan(3)).objective.length, 2);
  assert.equal(only(file, plan(-9)).objective, undefined);
});

test('an unpriced reply makes the cost a minimum, never zero', () => {
  const some = only([edit('lead', 1), event('lead', 2, 'usage', { cost: 0.5 }), event('lead', 3, 'usage', { input: 5 })]);
  assert.deepEqual([some.cost, some.spend.priced, some.spend.reports], [0.5, 1, 2]);
  assert.equal(only([edit('lead', 1), event('lead', 3, 'usage', { input: 5 })]).cost, undefined);
});

test('one worker’s start is never taken for another’s run of the same command', () => {
  const start = (worker, s) => event(worker, s, 'start', { tool: 'bash', cue: 'testing', key: 'k' });
  const run = (worker, s, outcome = 'tests-passed') => tests(worker, s, 0, outcome, { key: 'k', durationMs: undefined });
  // The kid's run began last and missed nothing. The lead's own start stays the lead's.
  const both = only([start('lead', 1), edit('lead', 3), start('kid', 5), run('kid', 8), run('lead', 9)]);
  assert.deepEqual(both.tests.map((t) => [t.id, t.began]), [['kid', at(5)], ['lead', at(1)]]);
  assert.equal(both.evidence, 'passed');
  // A known duration outranks the recorded start.
  assert.equal(only([start('lead', 1), edit('lead', 3), tests('lead', 9, 4, 'tests-passed', { key: 'k' })]).evidence, 'passed');
  // The last to begin saw the newest files, even if another run ended later.
  assert.equal(only([edit('lead', 1), start('lead', 2), start('kid', 4), run('kid', 6, 'failed'), run('lead', 8)]).evidence, 'failed');
});

test('a run, a failure and a commit speak only for the checkout they happened in', () => {
  const main = { scope: 'main' }, tree = { scope: 'tree', files: ['g'] };
  const pass = (worker, s, extra) => tests(worker, s, 1, 'tests-passed', { key: 'k', ...extra });
  const story = [edit('lead', 1, main), edit('kid', 2, tree)];
  const elsewhere = only([...story, pass('lead', 9, main), done('lead', 10, 'commit', main)]);
  assert.equal(elsewhere.evidence, 'missing');
  assert.equal(elsewhere.gaps.filter((gap) => /1 working folder/.test(gap)).length, 2);
  // An edit in one checkout does not outdate the tests of the other.
  assert.equal(only([...story, pass('kid', 4, { scope: 'tree' }), pass('lead', 5, main)]).evidence, 'passed');
  assert.equal(only([...story, pass('kid', 4, { scope: 'tree' }), pass('lead', 5, main), edit('kid', 7, tree)]).evidence, 'stale');
  // The same command passing elsewhere does not settle a failure. In the same checkout it does.
  const failed = tests('kid', 4, 1, 'failed', { key: 'k', scope: 'tree' });
  assert.equal(only([...story, failed, pass('lead', 9, main)]).evidence, 'failed');
  assert.equal(only([...story, failed, pass('lead', 9, { scope: 'tree' }), pass('lead', 11, main)]).evidence, 'passed');
  // The same file changed from another folder concerns the first one, too.
  assert.equal(only([edit('lead', 1, main), pass('lead', 3, main), edit('kid', 5, { scope: 'tree' }), pass('kid', 8, { scope: 'tree' })]).evidence, 'stale');
});

test('a teammate stays with the turn that was open when it began, and one that began later stands apart', () => {
  const second = { task: 'lead-2' }, third = { task: 'lead-3' }, from = (worker, task) => ({ parent: worker, task });
  const story = [
    edit('lead', 1), edit('mate', 2, from('lead', 'mate-1')), finish('lead', 3),
    // Begun between two turns, with a helper of its own that outlasts the next one's start.
    edit('kid', 5, from('lead', 'kid-2')), edit('helper', 6, from('kid', 'helper-1')),
    edit('lead', 10, second), tests('mate', 11, 1, 'tests-passed', from('lead', 'mate-1')),
    edit('helper', 12, from('kid', 'helper-1')), edit('helper', 13, from('kid', 'helper-2')),
    // Through someone who has finished, the lead's open turn is the nearest one.
    finish('kid', 14, from('lead', 'kid-2')), edit('helper', 15, from('kid', 'helper-3')),
    // A finish that was followed by more work did not end the turn.
    finish('lead', 16, second), event('lead', 17, 'start', { ...second, tool: 'read' }), edit('kid', 18, from('lead', 'kid-3')),
    // What arrives late does not reopen one.
    finish('lead', 19, second), done('lead', 20, 'job', second), edit('kid', 21, from('lead', 'kid-4')), edit('lead', 30, third),
  ];
  const { folders } = open(story);
  const grouped = (list) => list.map((turns) => turns.sort().join()).sort();
  const mine = grouped(folders.map((f) => [...new Set(f.events.map((e) => e.task))]));
  assert.deepEqual(mine, ['helper-1,helper-2,kid-2', 'helper-3,kid-3,lead-2', 'lead-1,mate-1', 'kid-4', 'lead-3'].sort());
  // The ledger adds up the same turns.
  assert.deepEqual(grouped(turnsOf(story).map((t) => [...t.runs.values()].map((run) => run.task))), mine);
  const apart = folders.find((f) => f.from === at(5));
  assert.deepEqual([apart.lead, apart.state, apart.evidence], ['kid', 'finished', 'missing']);
  assert.match(apart.gaps.join(), /began after its lead’s turn had ended.*No verified test run/);
});
