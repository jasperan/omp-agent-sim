import test from 'node:test';
import assert from 'node:assert/strict';
import { createMeter } from '../rates.js';

const start = 1_800_000_000_000;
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
