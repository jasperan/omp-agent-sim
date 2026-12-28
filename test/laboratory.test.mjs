import test from 'node:test';
import assert from 'node:assert/strict';
import { turnsOf } from '../web/building/economy.js';
import { interval, measure, mismatch, outcomes, readPairs, recovery, repeats, summarize, writePairs } from '../web/building/recovery.js';

const start = Date.UTC(2026, 11, 24);
let at = 0;
const event = (kind, more) => ({ v: 1, id: `${++at}`, at: start + at * 1000, worker: 'a', project: 'mail', scope: 's', role: 'lead', task: 't1', kind, ...more });
const shorten = (ref, saved, more) => event('shorten', { ref, saved, tool: 'bash', ...more });
const recover = (ref, output, more) => event('recover', { ref, output, tool: 'read', outcome: 'ok', ...more });
const usage = (more) => event('usage', { model: 'opus', input: 100, output: 10, cost: 1, ...more });

test('input categories span tools and retain read-backs against their exact receipts', () => {
  const { categories } = recovery([
    shorten('a', 200, { category: 'source' }), shorten('b', 100, { tool: 'read', category: 'source' }),
    shorten('c', 170, { category: 'test' }), shorten('d', 50), recover('c', 190), recover('a', 40), recover('a', 10),
  ]);
  assert.deepEqual(categories.map(r => [r.tool, r.shortened, r.gross, r.returned, r.opened]), [
    ['Source code', 2, 300, 50, 1], ['Tests', 1, 170, 190, 1], ['bash · unclassified', 1, 50, 0, 0],
  ]);
});

test('an original counts once however often it is read, while every read takes tokens back', () => {
  const { all, tools, unmatched, failed, delay } = recovery([
    shorten('1', 1000, { input: 1600 }), shorten('2', 100), shorten('3', 50, { tool: 'grep' }), shorten(undefined, 10),
    recover('1', 300), recover('1', 200, { worker: 'teammate' }), recover('2', 160), recover('2', undefined),
    recover('1', undefined, { outcome: 'failed' }), recover('unknown', 900),
  ]);
  assert.deepEqual([all.shortened, all.matchable, all.opened, all.readBacks], [4, 3, 2, 4]);
  assert.deepEqual([all.gross, all.returned, all.costly, all.unmeasured], [1160, 660, 1, 1]);
  assert.deepEqual([all.sizedSaved, all.original, all.sized], [1000, 1600, 1]);
  assert.deepEqual([unmatched, failed, delay], [1, 1, 4500]);
  assert.deepEqual(tools.map((t) => [t.tool, t.shortened, t.opened, t.returned]), [['bash', 3, 2, 660], ['grep', 1, 0, 0]]);
});

test('nothing recorded gives no rate, and a period follows the results shortened in it', () => {
  const none = recovery([]);
  assert.deepEqual([none.all.shortened, none.tools, none.delay], [0, [], undefined]);
  assert.equal(interval(0, 0), undefined);
  const events = [shorten('1', 100), shorten('2', 200), recover('1', 90), recover('2', 20)];
  const { all, unmatched } = recovery(events, events[1].at);
  assert.deepEqual([all.shortened, all.gross, all.returned, unmatched], [1, 200, 20, 0]);
});

test('the interval stays within bounds at the extremes', () => {
  const [low, high] = interval(0, 5), [from, to] = interval(5, 5);
  assert.equal(low, 0);
  assert.ok(high > 0.4 && high < 0.45);
  assert.ok(from > 0.55 && to === 1);
});

test('repeats compare the same tool within one turn, and a receipt marks only its own result', () => {
  const result = (key, more) => event('result', { tool: 'bash', key, outcome: 'ok', ...more });
  const events = [
    result('x'), shorten('1', 10, { key: 'x' }), result('x'),
    result('y'), result('y', { task: 't2' }), result('y', { worker: 'b' }),
    result('z', { tool: 'grep' }), result('z', { tool: 'grep' }), result(undefined),
  ];
  assert.deepEqual(repeats(events), [{ tool: 'bash', shortened: { n: 1, k: 1 }, whole: { n: 4, k: 0 } }]);
  assert.deepEqual(repeats([]), []);
});

test('turns are grouped by whose original was opened, and those without an end are left out', () => {
  const finish = (more) => event('finish', { outcome: 'finished', ...more });
  const groups = outcomes([
    shorten('1', 10), finish(),
    shorten('2', 10, { worker: 'b' }), event('result', { worker: 'b', tool: 'bash', artifact: 'test', outcome: 'tests-passed' }),
    recover('2', 5, { worker: 'c' }), finish({ worker: 'b' }), finish({ worker: 'c', outcome: 'stopped' }),
    usage({ worker: 'open' }),
  ]);
  assert.deepEqual(groups, {
    whole: { n: 1, finished: 0, tested: 0, passed: 0 }, untouched: { n: 1, finished: 1, tested: 0, passed: 0 }, opened: { n: 1, finished: 1, tested: 1, passed: 1 },
  });
});

test('only a turn without shortening and a like one with it can be paired', () => {
  const run = (task, shaped, more) => [usage({ task, ...more }), ...(shaped ? [shorten(`r${task}`, 10, { task, ...more })] : []), event('finish', { task, outcome: 'finished', ...more })];
  const one = (...args) => turnsOf(run(...args))[0], plain = one('p', false), shaped = one('q', true);
  assert.deepEqual(mismatch(plain, shaped), []);
  assert.deepEqual(mismatch(shaped, plain), ['the first already had results shortened', 'the second had nothing shortened']);
  assert.deepEqual(mismatch(plain, one('q', true, { model: 'gpt' })), ['the models differ']);
  assert.deepEqual(mismatch(plain, one('q', true, { scope: 'other' })), ['they ran in different checkouts']);
  assert.deepEqual(mismatch(plain, one('q', true, { role: 'coder' })), ['the roles differ']);
  assert.equal(measure(one('p', false, { cost: undefined })).cost, null, 'an unknown price is not a free run');
});

test('pairs are summed up by their own differences, and damaged ones are dropped', () => {
  const side = (id, cost, input) => ({ id, project: 'mail', models: 'opus', at: 1, cost, input, output: 1, calls: 0, failures: 0, elapsedMs: 1 });
  const pairs = [{ a: side('1', 1, 100), b: side('2', 0.5, 300) }, { a: side('3', 10, 100), b: side('4', 9, 90) }, { a: side('5', null, 100), b: side('6', 1, 50) }];
  const [cost, input, , calls] = summarize(pairs);
  assert.deepEqual([cost.n, cost.change, cost.lower, cost.higher], [2, -30, 2, 0]);
  assert.deepEqual([input.n, input.change, input.lower], [3, -10, 2]);
  assert.equal(calls.change, undefined, 'no percentage of zero');
  let kept = null;
  const storage = { getItem: () => kept, setItem: (_, value) => (kept = value), removeItem: () => (kept = null) };
  writePairs(storage, pairs);
  assert.deepEqual(readPairs(storage), pairs);
  kept = JSON.stringify([pairs[0], { a: side('1', 1, 1) }, { a: {}, b: {} }, null]);
  assert.equal(readPairs(storage).length, 1);
  kept = '{oops';
  assert.deepEqual(readPairs(storage), []);
});
