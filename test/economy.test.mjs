import test from 'node:test';
import assert from 'node:assert/strict';
import { byModel, byProject, spend, total, turnsOf } from '../web/building/economy.js';
import { checkBudgets, hasBudgets, readBudgets, standings, writeBudgets } from '../web/building/budgets.js';

const now = new Date(2026, 11, 24, 15).getTime(), minute = 60_000;
let at = 0;
const event = (worker, kind, more) => ({ v: 1, id: `${++at}`, at: now - 60 * minute + at * 1000, worker, project: 'mail', scope: 's', task: 't1', kind, ...more });
const usage = (worker, cost, more) => event(worker, 'usage', { model: 'opus', input: 100, cache: 60, output: 10, ...(cost !== undefined && { cost }), ...more });
const tests = (worker, outcome, more) => event(worker, 'result', { tool: 'bash', artifact: 'test', outcome, ...more });
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

test('every reported cent is in exactly one turn, and a subagent’s turn stays where it began, also for subagents, orphans and records without a turn', () => {
  const events = [
    usage('lone', 1, { task: undefined }), // Before any turn of its own is known
    usage('early', 2, { parent: 'lead', task: 'e0' }), // The lead's turn is not known yet
    usage('lead', 4),
    usage('child', 1024, { parent: 'lead', task: 'c0' }),
    usage('grandchild', 8, { parent: 'child', task: 'g1' }),
    event('lead', 'finish', { outcome: 'finished' }),
    usage('child', 16, { parent: 'lead', task: 'c0' }), // Went on in the background
    usage('child', 2048, { parent: 'lead', task: 'c1' }), // Began after the lead was done
    usage('lead', 32, { task: 't2' }),
    usage('child', 4096, { parent: 'lead', task: 'c0' }),
    usage('grandchild', 8192, { parent: 'child', task: 'g2' }),
    usage('orphan', 64, { parent: 'never-seen' }),
    usage('ring-a', 128, { parent: 'ring-b' }), usage('ring-b', 256, { parent: 'ring-a' }),
  ];
  const turns = turnsOf(events);
  const all = 2 ** 14 - 1 - 512, cost = (id) => turns.find((t) => t.id === id)?.sum.cost;
  assert.equal(total(turns).cost, all);
  assert.deepEqual(['lead t1', 'child c1', 'lead t2', 'early e0', 'orphan t1', 'lone '].map(cost), [4 + 8 + 16 + 1024 + 4096 + 8192, 2048, 32, 2, 64, 1]);
  assert.equal(byProject(turns)[0].sum.cost, all);
  assert.equal(byModel(events, turns)[0].sum.cost, all);
  assert.equal(total(turnsOf([...events].reverse())).cost, all);
});

test('failures are charged only between a failed test and a pass, by that worker, and stopped turns whole', () => {
  const sum = total(turnsOf([
    usage('a', 1), tests('a', 'failed'), usage('a', 2), usage('b', 4), tests('a', 'tests-passed'), usage('a', 8),
    tests('b', 'failed'), usage('b', 16),
    tests('c', 'failed'), usage('c', 32), event('c', 'finish', { outcome: 'stopped' }),
    event('d', 'result', { tool: 'bash', outcome: 'failed' }), usage('d', 64),
  ]));
  assert.deepEqual([sum.repair, sum.unresolved, sum.stopped], [2, 16, 32]);
  assert.equal(sum.failedTests, 3);
  assert.equal(sum.failures, 4);
});

test('a turn is verified by its newest test only, and an edit during or after it outdates that', () => {
  const edit = (more) => event('a', 'result', { tool: 'edit', artifact: 'edit', outcome: 'ok', ...more });
  const begin = (more) => event('a', 'start', { tool: 'bash', cue: 'testing', ...more });
  const state = (...events) => {
    const [turn] = turnsOf([usage('a', 1), ...events]);
    return [turn.verified, turn.runs.get('a t1').verified];
  };
  const both = (value) => [value, value];
  assert.deepEqual(state(event('a', 'result', { tool: 'bash', artifact: 'test', outcome: 'ok' })), both('none'), 'a run that proved nothing');
  assert.deepEqual(state(edit(), tests('a', 'tests-passed')), both('passed'));
  assert.deepEqual(state(tests('a', 'tests-passed'), edit()), both('changed'));
  assert.deepEqual(state(tests('a', 'tests-passed'), edit(), tests('a', 'tests-passed')), both('passed'));
  assert.deepEqual(state(tests('a', 'tests-passed'), tests('a', 'failed')), both('failed'));
  // The run's own duration tells when it began, or else its recorded start.
  assert.deepEqual(state(edit(), tests('a', 'tests-passed', { durationMs: 500 })), both('passed'));
  assert.deepEqual(state(edit(), tests('a', 'tests-passed', { durationMs: 1500 })), both('changed'));
  assert.deepEqual(state(begin(), edit(), tests('a', 'tests-passed')), both('changed'));
  assert.deepEqual(state(begin(), edit(), tests('a', 'failed'), begin(), tests('a', 'tests-passed')), both('passed'));
  // A partly refused edit fails and still names what it changed. Reading changes nothing.
  assert.deepEqual(state(tests('a', 'tests-passed'), event('a', 'result', { tool: 'edit', outcome: 'failed', files: ['f'] })), both('changed'));
  assert.deepEqual(state(tests('a', 'tests-passed'), event('a', 'result', { tool: 'edit', outcome: 'failed' })), both('passed'));
  assert.deepEqual(state(tests('a', 'tests-passed'), event('a', 'result', { tool: 'read', artifact: 'read', outcome: 'ok', files: ['f'] })), both('passed'));
});

test('a teammate’s edit outdates a test that is running, but not a turn that ended with a pass', () => {
  const open = () => [usage('a', 1), usage('b', 1, { parent: 'a', task: 'b1' })];
  const mate = (more) => event('b', 'result', { parent: 'a', task: 'b1', tool: 'edit', artifact: 'edit', outcome: 'ok', ...more });
  const pair = (events) => {
    const [turn] = turnsOf(events);
    return [turn.verified, turn.runs.get('a t1').verified];
  };
  assert.deepEqual(pair([...open(), event('a', 'start', { tool: 'bash', cue: 'testing' }), mate(), tests('a', 'tests-passed')]), ['changed', 'changed']);
  assert.deepEqual(pair([...open(), tests('a', 'tests-passed'), event('a', 'finish', { outcome: 'finished' }), mate()]), ['changed', 'passed']);
  assert.deepEqual(pair([...open(), tests('a', 'tests-passed'), mate({ scope: 'worktree' })]), ['none', 'passed'], 'nothing was tested in the other checkout');
  assert.deepEqual(pair([...open(), tests('b', 'tests-passed', { parent: 'a', task: 'b1', scope: 'worktree' }), event('a', 'result', { tool: 'edit', artifact: 'edit', outcome: 'ok' })]), ['none', 'none']);
});

test('a finish counts only if the turn did not go on', () => {
  const finish = event('a', 'finish', { outcome: 'finished' });
  assert.equal(turnsOf([usage('a', 1), finish, usage('a', 1)])[0].outcome, 'finished', 'the last reply is logged with the finish');
  assert.equal(turnsOf([usage('a', 1), finish, event('a', 'start', { tool: 'read' })])[0].outcome, undefined);
});

test('missing prices make a cost a lower bound, never zero', () => {
  assert.equal(spend(total([])), '—');
  assert.equal(spend(total(turnsOf([usage('a')]))), 'Not reported');
  assert.equal(spend(total(turnsOf([usage('a'), usage('a', 2)]))), '≥ $2.00');
});

test('a period counts its own events but knows how the turn began', () => {
  const events = [usage('a', 1), tests('a', 'failed'), usage('a', 2), usage('a', 4), tests('a', 'tests-passed'), usage('old', 8, { at: 5 })];
  const turns = turnsOf(events, events[3].at);
  assert.equal(turns.length, 1);
  assert.deepEqual([turns[0].sum.cost, turns[0].sum.repair, turns[0].from], [4, 4, events[0].at]);
});

function shelf() {
  const map = new Map();
  return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => void map.set(key, value), removeItem: (key) => void map.delete(key) };
}
const limit = (more) => ({ id: 'l', scope: 'day', unit: 'usd', amount: 10, warn: 80, ...more });

test('budgets are off until set, survive damaged storage and stay silent away from live local data', () => {
  const storage = shelf(), said = [], api = { storage, announce: (text) => said.push(text) };
  const view = { now, local: true, demo: false, replay: false, events: [usage('a', 50)] };
  assert.deepEqual(checkBudgets(view, api), []);
  for (const junk of ['{', '{}', 'null', '[null,{"id":"x"},{"id":"y","scope":"day","unit":"usd","amount":-1,"warn":80}]']) {
    storage.setItem('after-hours:budgets', junk);
    assert.equal(hasBudgets(storage), false);
  }
  assert.equal(hasBudgets({ getItem() { throw new Error('denied'); } }), false);
  writeBudgets(storage, [limit()]);
  for (const mode of [{ demo: true }, { replay: true }, { local: false }]) assert.deepEqual(checkBudgets({ ...view, ...mode }, api), []);
  assert.deepEqual(said, []);
  assert.equal(checkBudgets(view, api)[0].level, 'over');
  writeBudgets(storage, []);
  assert.equal(readBudgets(storage).length, 0);
  assert.deepEqual(checkBudgets(view, api), []);
});

test('each level is announced once per day, also after a reload', () => {
  const storage = shelf(), said = [], api = { storage, announce: (text) => said.push(text) };
  writeBudgets(storage, [limit()]);
  const look = (events, time = now) => checkBudgets({ now: time, local: true, events }, api).map((w) => w.level);
  const spent = [usage('a', 7.9)];
  assert.deepEqual(look(spent), []);
  assert.deepEqual(look([...spent, usage('a', 0.1)]), ['warn']);
  assert.deepEqual(look([...spent, usage('a', 0.2)]), ['warn']);
  assert.equal(said.length, 1);
  assert.deepEqual(look([...spent, usage('a', 2.1), usage('a')]), ['over']);
  assert.equal(said.length, 2);
  assert.match(said[1], /at least \$10\.00 of \$10\.00, over your limit/);
  const tomorrow = now + 86_400_000;
  assert.deepEqual(look(spent, tomorrow), [], 'yesterday does not count');
  assert.deepEqual(look([usage('a', 12, { at: tomorrow - 1 })], tomorrow), ['over']);
  assert.equal(said.length, 3);
});

test('limits apply to their own project, unit or largest turn', () => {
  const events = [usage('a', 3), usage('b', 5, { project: 'garden' }), usage('b', 4, { project: 'garden', task: 't2' })];
  const used = (more) => standings([limit(more)], events, now)[0].used;
  close(used(), 12);
  close(used({ scope: 'project', project: 'garden' }), 9);
  close(used({ scope: 'project', project: 'gone' }), 0);
  close(used({ scope: 'turn' }), 5);
  close(used({ unit: 'tokens' }), 330);
});
