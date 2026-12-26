import test from 'node:test';
import assert from 'node:assert/strict';
import { liveTail, profileOf, proof, recommend, share, turnsOf } from '../web/building/academy-record.js';
import { combine, compare, grade, review, storable } from '../web/building/academy-arena.js';
import { createStore, restore } from '../web/building/academy-store.js';
import { loadPins, pinOf, pins, tierOf, wearPin } from '../web/building/academy-pins.js';

const minute = 60_000,
  start = Date.UTC(2026, 11, 20, 9);
// A turn as the journal tells it. `steps` are [minute, artifact, outcome, more].
function work(worker, task, from, steps, { end, outcome = 'finished', cost = 0.5, ...who } = {}) {
  const base = { v: 1, worker, task, project: 'garden', scope: 's1', model: 'opus', role: 'coder', ...who };
  const at = (n) => start + (from + n) * minute;
  return [
    { ...base, at: at(0), kind: 'start', tool: 'read' },
    ...steps.map(([n, artifact, result = 'ok', more]) => ({ ...base, at: at(n), kind: 'result', tool: 'bash', artifact, outcome: result, ...more })),
    { ...base, at: at(end - 0.01), kind: 'usage', input: 100, output: 40, ...(cost !== null && { cost }) },
    ...(outcome ? [{ ...base, at: at(end), kind: 'finish', outcome }] : []),
  ];
}
const fix = [[1, 'edit', 'ok', { files: ['f1'] }], [2, 'test', 'tests-passed']];
const drill = { id: 'd', title: 'Fix it', checks: ['after', 'finish'], budget: { minutes: 10, cost: 1 }, repeats: 3 };

test('an edit is proven only by a passing test that came after it', () => {
  const [late] = turnsOf(work('a', 't', 0, [...fix, [3, 'edit']], { end: 4 }));
  const [good] = turnsOf(work('a', 't', 0, fix, { end: 4 }));
  const [red] = turnsOf(work('a', 't', 0, [...fix, [3, 'test', 'failed']], { end: 4 }));
  const [none] = turnsOf(work('a', 't', 0, [[1, 'edit']], { end: 4 }));
  assert.deepEqual([late, good, red, none].map(proof), ['stale', 'proven', 'failing', 'untested']);
});

test('a pass that began before an edit proves nothing, however the start is known', () => {
  const stand = (steps, more = []) => proof(turnsOf([...work('a', 't', 0, steps, { end: 6 }), ...more])[0]);
  const slow = [3, 'test', 'tests-passed', { durationMs: 2 * minute }];
  assert.equal(stand([[2, 'edit'], slow]), 'stale');
  assert.equal(stand([[0.5, 'edit'], slow]), 'proven');
  const began = { worker: 'a', task: 't', at: start + minute, kind: 'start', cue: 'testing', key: 'k' };
  assert.equal(stand([[2, 'edit'], [3, 'test', 'tests-passed', { key: 'k' }]], [began]), 'stale');
  // Some hunks were refused, yet a file changed after the run. A read changes nothing.
  assert.equal(stand([[1, 'edit'], [2, 'test', 'tests-passed'], [3, undefined, 'failed', { tool: 'edit', files: ['f'] }]]), 'stale');
  assert.equal(stand([[1, 'edit'], [2, 'test', 'tests-passed'], [3, 'read', 'ok', { tool: 'read', files: ['f'] }]]), 'proven');
});

test('a teammate editing during the test run keeps a run from passing', () => {
  const lead = work('lead', 't', 0, [[4, 'test', 'tests-passed', { durationMs: 2 * minute }]], { end: 9, cost: 0.1 });
  const grades = [1, 2].map((n) => {
    const turns = turnsOf([...lead, ...work('kid', 't', 1, [[n, 'edit']], { end: 5, parent: 'lead', cost: 0.1 })]);
    return grade(drill, combine(turns[0], turns)).outcome;
  });
  assert.deepEqual(grades, ['passed', 'unproven']);
});

test('without turn ids a finish ends the turn, and a late usage record does not begin another', () => {
  const events = [...work('a', undefined, 0, fix, { end: 4 }), ...work('a', undefined, 20, fix, { end: 5 })];
  events.push({ ...events[0], at: start + 4.5 * minute, kind: 'usage', output: 7 });
  const turns = turnsOf(events);
  assert.equal(turns.length, 2);
  assert.equal(turns[0].output, 47);
  assert.equal(turns[0].ended, 'finished');
});

test('live actions extend the journal without counting the ones it already has', () => {
  const events = work('a', 't', 0, fix, { end: 4, outcome: null });
  const worker = { id: 'a', project: 'garden', events: [
    { at: start + 2 * minute, tool: 'bash', artifact: 'test', outcome: 'tests-passed' },
    { at: start + 5 * minute, tool: 'bash', artifact: 'test', outcome: 'failed' },
    { at: start + 6 * minute, tool: '', outcome: 'stopped' },
  ] };
  const [turn, ...rest] = turnsOf([...events, ...liveTail([worker], events)]);
  assert.equal(rest.length, 0);
  assert.deepEqual([turn.passes, turn.fails, turn.ended], [1, 1, 'stopped']);
});

test('a record belongs to a session until the viewer links another, whatever their names', () => {
  const turns = turnsOf([...work('a', '1', 0, fix, { end: 4 }), ...work('b', '1', 60 * 24, fix, { end: 4, scope: 's2', project: 'pond' })]);
  const workers = [{ id: 'a', name: 'Ivy' }, { id: 'b', name: 'Ivy' }];
  const alone = profileOf(['a'], turns, workers),
    linked = profileOf(['a', 'b'], turns, workers);
  assert.deepEqual([alone.turns, alone.days, alone.projects], [1, 1, ['garden']]);
  assert.deepEqual([linked.turns, linked.days, linked.projects], [2, 2, ['garden', 'pond']]);
  // They edited the same file, which is no collaboration with oneself.
  assert.equal(linked.colleagues.size, 0);
  assert.deepEqual([...alone.colleagues], [['b', new Set(['files'])]]);
});

test('a short record names no specialty, and an interval shows how little it says', () => {
  const few = profileOf(['a'], turnsOf(work('a', '1', 0, fix, { end: 4 })));
  assert.equal(few.specialty, undefined);
  const many = profileOf(['a'], turnsOf(work('a', '1', 0, Array.from({ length: 9 }, (_, i) => [i / 10, 'edit']), { end: 4 })));
  assert.equal(many.specialty, 'build');
  assert.ok(share(3, 3).low < 0.5 && share(300, 300).low > 0.98);
});

test('repeating a failed action until it works is one repair', () => {
  const key = { key: 'k' };
  const [turn] = turnsOf(work('a', 't', 0, [[1, undefined, 'failed', key], [2, undefined, 'failed', key], [3, undefined, 'ok', key], [3.5, undefined, 'ok', key]], { end: 4 }));
  assert.deepEqual([turn.retried, turn.recovered], [1, 1]);
});

test('a run is graded with its whole team and stays open while a subagent works', () => {
  const lead = work('lead', 't', 0, [], { end: 9, role: 'lead', cost: 0.2 });
  const child = work('kid', 't', 1, fix, { end: 5, parent: 'lead', cost: 0.3 });
  const other = work('kid2', 't', 30, fix, { end: 5, parent: 'lead' }); // Another turn's subagent
  const turns = turnsOf([...lead, ...child, ...other]);
  const run = combine(turns[0], turns);
  assert.deepEqual([run.team, run.crew, run.edits, run.cost], [1, { coder: 1 }, 1, 0.5]);
  assert.equal(grade(drill, run).outcome, 'passed');
  const busy = turnsOf([...lead, ...child.slice(0, -1)]);
  assert.equal(grade(drill, combine(busy[0], busy)).outcome, 'running');
});

test('missing evidence is neither a pass nor a failure', () => {
  const outcome = (steps, options) => {
    const turns = turnsOf(work('a', 't', 0, steps, options));
    return grade(drill, combine(turns[0], turns)).outcome;
  };
  assert.equal(outcome(fix, { end: 4 }), 'passed');
  assert.equal(outcome([[1, 'edit']], { end: 4 }), 'unproven');
  assert.equal(outcome(fix, { end: 4, cost: null }), 'unproven');
  assert.equal(outcome(fix, { end: 4, cost: 1.5 }), 'failed');
  assert.equal(outcome(fix, { end: 14 }), 'failed');
  assert.equal(outcome(fix, { end: 4, outcome: 'stopped' }), 'failed');
});

test('an entry takes the first turn begun after it, and a settled grade outlives the journal', () => {
  const turns = turnsOf([...work('a', '1', 0, fix, { end: 4 }), ...work('a', '2', 10, fix, { end: 4 }), ...work('a', '3', 20, fix, { end: 4 })]);
  const armed = { id: 'r', drill: 'd', worker: 'a', armed: start + 5 * minute };
  assert.equal(review(drill, [armed], turns.slice(0, 1), { now: start + 6 * minute }).rows[0].outcome, 'waiting');
  const { rows: [run], changed } = review(drill, [armed], turns, { now: start + 60 * minute });
  assert.equal(changed, true);
  assert.equal(run.turn, 'a 2');
  const kept = restore({ drills: [drill], runs: [storable(run)] }).runs;
  const later = review(drill, kept, [], { now: start + 90 * minute });
  assert.deepEqual([later.changed, later.rows[0].outcome, later.rows[0].cost], [false, 'passed', 0.5]);
  // Two entries for one worker never share a turn.
  const both = review(drill, [armed, { ...armed, id: 'q' }], turns, { now: start + 60 * minute });
  assert.deepEqual(both.rows.map((r) => r.turn), ['a 2', 'a 3']);
});

const ran = (model, outcome, minutes, more) => ({ model, outcome, start: 0, end: minutes * minute, replies: 1, priced: 1, cost: minutes / 10, ...more });
test('a comparison claims a difference only where the runs settle it', () => {
  const few = compare([ran('a', 'passed', 2), ran('b', 'failed', 2)], ['model']);
  assert.equal(few.verdict.clear, false);
  const runs = [2, 3, 4].map((n) => ran('a', 'passed', n)).concat([5, 6, 7].map((n) => ran('b', 'passed', n)));
  const speed = compare(runs, ['model']).verdict;
  assert.match(speed.text, /No clear difference in how often.*with a was faster than any with b.*cheaper/);
  runs[2].end = 5.5 * minute;
  assert.doesNotMatch(compare(runs, ['model']).verdict.text, /faster/);
  const rate = [1, 2, 3, 4].flatMap((n) => [ran('a', 'passed', n), ran('b', 'failed', n)]);
  assert.match(compare(rate, ['model']).verdict.text, /a passed more often than b/);
});

test('failed attempts raise the cost of a pass, and runs left out are counted', () => {
  const { lanes: [a], picked, left } = compare([ran('a', 'passed', 2), ran('a', 'failed', 4), ran('a', 'passed', 9, { picked: false }), ran('a', 'running', 1)], ['model', 'context']);
  assert.equal(a.each.toFixed(2), '0.60');
  assert.deepEqual([a.share.k, a.share.n, picked, left], [1, 2, 1 + 1, 1]);
});

test('suggestions rank repeated proof above one lucky turn and stay within the project', () => {
  const events = [
    ...[0, 1, 2, 3].flatMap((n) => work('a', String(n), n * 10, n ? fix : [[1, 'edit']], { end: 4 })),
    ...work('b', '1', 50, fix, { end: 4, model: 'gpt' }),
    ...work('c', '1', 60, fix, { end: 4, model: 'other', scope: 's2' }),
  ];
  const { rows, similar } = recommend(turnsOf(events), { job: 'change', scope: 's1' });
  assert.equal(similar, 5);
  assert.deepEqual(rows.map((r) => [r.parts[0], r.ranked, r.share.k, r.share.n]), [['opus', true, 3, 4], ['gpt', false, 1, 1]]);
});

test('storage of any shape becomes a usable state, and a session joins one worker only', () => {
  assert.deepEqual(restore('nonsense'), { drills: [], runs: [], links: [], awards: {} });
  const state = restore({
    drills: [drill, { id: 'x', title: 'No rules', checks: [] }, 7],
    runs: [{ id: 'r', drill: 'gone', worker: 'a', turn: 'a 1' }, { id: 's', drill: 'd', worker: 'a', turn: 'a 1', receipt: { outcome: 'passed' } }],
    links: [{ id: 'l', members: ['a', 'b'] }, { id: 'm', members: ['b', 'c'] }],
    awards: { a: { seal: { tier: 9, at: 1 }, rings: { tier: 2, at: 1 } } },
  });
  assert.deepEqual(state.drills.map((d) => d.id), ['d']);
  assert.deepEqual(state.runs.map((r) => [r.id, r.receipt]), [['s', undefined]]);
  assert.deepEqual(state.links.map((l) => l.id), ['l']);
  assert.deepEqual(state.awards, { a: { rings: { tier: 2, at: 1 } } });
});

test('drills made in the demo never mix with real ones, even when storage refuses to save', () => {
  const live = {}, demo = {};
  let mode = 'live';
  const store = createStore(() => ({ place: mode === 'live' ? live : demo, mode }));
  store.read();
  mode = 'demo';
  assert.equal(store.change((s) => s.drills.push(drill)), true);
  mode = 'live';
  assert.equal(store.read().drills.length, 0);
  Object.freeze(live);
  assert.equal(store.change((s) => s.drills.push({ ...drill, id: 'mine' })), false);
  assert.deepEqual(store.read().drills.map((d) => d.id), ['mine']);
  mode = 'demo';
  assert.deepEqual(store.read().drills.map((d) => d.id), ['d']);
});

test('pins need their count, and drawing one never reads storage', () => {
  assert.deepEqual([2, 3, 30].map((n) => tierOf(pins.seal, n)), [0, 1, 3]);
  const storage = {};
  wearPin(['a', 'b'], { kind: 'seal', tier: 1, color: '#e99865' }, storage);
  storage['after-hours:pins'] = storage['after-hours:pins'].replace('"b"', '"z"').replace('}}', '},"x":{"kind":"constructor","tier":1,"color":"#ffffff"}}');
  assert.equal(pinOf('b').kind, 'seal');
  loadPins(storage);
  assert.deepEqual([pinOf('a')?.kind, pinOf('b'), pinOf('z')?.kind, pinOf('x')], ['seal', undefined, 'seal', undefined]);
  wearPin(['a'], undefined, storage);
  assert.equal(pinOf('a'), undefined);
});
