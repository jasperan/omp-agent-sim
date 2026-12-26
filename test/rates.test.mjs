import test from 'node:test';
import assert from 'node:assert/strict';
import { createMeter, tokenStats } from '../web/panels/rates.js';

const start = 1_800_000_000_000;

test('reset measures only new model usage and weighted tool savings even after a worker leaves', () => {
  const mark = { since: start, input: 800, output: 100, saved: 54, toolInput: 162 };
  const totals = { ...mark, counter: mark };
  assert.deepEqual(tokenStats(totals).tokens, { before: 162, after: 108, reduction: '−33.33%' });
  const reset = tokenStats(totals, mark);
  assert.deepEqual(reset.tokens, { before: 0, after: 0, reduction: '0%' });
  assert.equal(reset.cost.reduction, '—');
  const next = { input: 50, output: 10, saved: 10, toolInput: 20,
    counter: { since: start, input: 820, output: 104, saved: 60, toolInput: 170 } };
  const tracked = tokenStats(next, mark);
  assert.deepEqual(tracked.tokens, { before: 8, after: 2, reduction: '−75%' });
  assert.deepEqual([tracked.input, tracked.output], [20, 4]);
  assert.equal(tokenStats(next).tokens.reduction, '−35.29%');
  assert.equal(tokenStats(next, { ...mark, since: start - 1 }).tracking, false);
});

test('character and dollar savings compare sums from the same interval, never an unpriced estimate', () => {
  const mark = { since: start, chars: 100, charsSaved: 30, cost: 0.001, avoided: 0.0001, reread: 0.00005, unpriced: 1 };
  const counter = { since: start, chars: 18732, charsSaved: 73377, cost: 0.005, avoided: 0.0035, reread: 0.00105, unpriced: 1 };
  const stats = tokenStats({ counter }, mark);
  assert.deepEqual(stats.chars, { before: 91979, after: 18632, reduction: '−79.74%' });
  assert.equal(stats.cost.before.toFixed(4), '0.0074');
  assert.equal(stats.cost.after.toFixed(4), '0.0040');
  assert.equal(stats.cost.reduction, '−45.95%');
  assert.equal(stats.reread.toFixed(4), '0.0010');
  const read = (returned) => tokenStats({ counter: { ...counter, cost: 0.01, avoided: 0.002, returned, unpriced: 0 } }).cost.reduction;
  assert.deepEqual([read(0.001), read(0.004)], ['−9.09%', '+25%'], 'reading originals back can cost more than was saved');
  assert.deepEqual(tokenStats({ counter: { ...counter, avoided: 0 } }).cost,
    { before: null, after: 0.005, reduction: '—' });
});

function office() {
  const meter = createMeter();
  let seq = 0;
  return {
    ...meter,
    // Delivered at once unless `now` says otherwise.
    send: (id, tps, at = start, now = at, estimated) =>
      meter.pulse({ id, at, seq: ++seq, active: true, tps, estimated }, now),
    stop: (id, at = start, now = at) => meter.pulse({ id, at, seq: ++seq, active: false }, now),
  };
}

test('the latest samples stay separate for each agent until cleared', () => {
  const o = office();
  o.send('a', 20);
  o.send('b', 15.5, start, start, true);
  o.send('a', 12, start + 80);
  assert.deepEqual([...o.samples(start + 80)], [['a', 12], ['b', 15.5]]);
  o.clear();
  assert.equal(o.samples(start + 80).size, 0);
});

test('a rate bridges two seconds between bursts; a pulse without one neither erases nor extends it', () => {
  const o = office();
  o.send('a', 20);
  o.send('a', undefined, start + 1500);
  assert.equal(o.samples(start + 1999).get('a'), 20);
  assert.equal(o.samples(start + 2000).size, 0);
});

test('a new response does not start with the rate of the one before it', () => {
  const o = office();
  o.send('a', 20);
  o.stop('a', start + 50);
  o.send('a', undefined, start + 100);
  assert.equal(o.samples(start + 100).size, 0);
});

test('late delivery and clock differences do not prolong a sample', () => {
  const o = office();
  o.send('late', 20, start, start + 300);
  assert.equal(o.samples(start + 2000).size, 0);
  o.send('ahead', 20, start + 200, start);
  assert.equal(o.samples(start).get('ahead'), 20);
  assert.equal(o.samples(start - 60_000).size, 0);
  assert.equal(o.samples(start + 2000).size, 0);
});

test('an end takes effect at once and pulses overtaken by it are ignored', () => {
  const o = office();
  o.send('a', 20);
  o.stop('a', start + 50);
  o.send('a', 20, start + 40, start + 60);
  o.pulse({ id: 'a', at: start + 50, seq: 1, active: true, tps: 20 }, start + 60);
  assert.equal(o.samples(start + 60).size, 0);
});
