import test from 'node:test';
import assert from 'node:assert/strict';
import { createMeter } from '../rates.js';

const start = 1_800_000_000_000;
const worker = (id, state = 'thinking', at = start - 1000) => ({ id, state, at });
function office() {
  const meter = createMeter();
  let seq = 0;
  return {
    ...meter,
    // Delivered at once unless `now` says otherwise.
    send: (id, tps, at = start, now = at, estimated) =>
      meter.pulse({ id, at, seq: ++seq, active: true, tps, estimated }, now),
    stop: (id, at = start, now = at) => meter.pulse({ id, at, seq: ++seq, active: false }, now),
    label: (workers, now = start) => meter.read(workers, now).label,
  };
}

test('measured rates add up once per agent, parents and subagents alike', () => {
  const o = office();
  const crew = [worker('lead'), { ...worker('child'), parent: 'lead' }];
  o.send('lead', 10);
  o.send('lead', 12.1, start + 80);
  o.send('child', 13.2, start + 80);
  assert.equal(o.label(crew, start + 80), '25.3 tok/s');
  assert.match(o.read(crew, start + 80).detail, /^Measured 2 of 2 agents/);
});

test('agents without telemetry or token counts make the total partial', () => {
  const o = office();
  o.send('a', 25.3);
  assert.equal(o.label([worker('a'), worker('subagent', 'running')]), '25.3 tok/s · partial');
  o.send('b', undefined);
  const { label, detail } = o.read([worker('a'), worker('b'), worker('c')], start);
  assert.equal(label, '25.3 tok/s · partial');
  assert.match(detail, /Measured 1 of 3 agents/);
  assert.match(detail, /1 streaming without a rate yet/);
  assert.match(detail, /1 without current telemetry/);
});

test('an estimate joins the total and marks it, until every rate is measured', () => {
  const o = office();
  const crew = [worker('a'), worker('b')];
  o.send('a', 20);
  o.send('b', 15.5, start, start, true);
  const { label, detail } = o.read(crew, start);
  assert.equal(label, '~35.5 tok/s');
  assert.equal(detail, 'Measured 1 of 2 agents that may be generating · 1 estimated from streamed text');
  assert.deepEqual([...o.samples(start)], [['a', 20], ['b', 15.5]]);
  o.send('b', 10, start + 80);
  assert.equal(o.label(crew, start + 80), '30.0 tok/s');
});

test('nothing measured is shown as unavailable, never as zero', () => {
  const o = office();
  assert.equal(o.label([]), '— tok/s');
  assert.equal(o.label([worker('a')]), '— tok/s');
  o.send('a', undefined);
  assert.equal(o.label([worker('a')]), '— tok/s');
  o.send('a', 0.03, start + 80);
  assert.equal(o.label([worker('a')], start + 80), '<0.1 tok/s');
});

test('a rate bridges two seconds between bursts; a pulse without one neither erases nor extends it', () => {
  const o = office();
  o.send('a', 20);
  o.send('a', undefined, start + 1500);
  assert.equal(o.label([worker('a')], start + 1999), '20.0 tok/s');
  assert.equal(o.label([worker('a')], start + 2000), '— tok/s');
  assert.equal(o.samples(start + 2000).size, 0);
});

test('a new response does not start with the rate of the one before it', () => {
  const o = office();
  o.send('a', 20);
  o.stop('a', start + 50);
  o.send('a', undefined, start + 100);
  assert.equal(o.label([worker('a')], start + 100), '— tok/s');
});

test('late delivery and clock differences do not prolong a sample', () => {
  const o = office();
  o.send('late', 20, start, start + 300);
  assert.equal(o.label([worker('late')], start + 2000), '— tok/s');
  o.send('ahead', 20, start + 200, start);
  assert.equal(o.label([worker('ahead')], start), '20.0 tok/s');
  assert.equal(o.label([worker('ahead')], start + 2000), '— tok/s');
  // Our own clock was set back.
  assert.equal(o.label([worker('ahead')], start - 60_000), '— tok/s');
});

test('an end takes effect at once and pulses overtaken by it are ignored', () => {
  const o = office();
  o.send('a', 20);
  o.stop('a', start + 50);
  o.send('a', 20, start + 40, start + 60);
  o.pulse({ id: 'a', at: start + 50, seq: 1, active: true, tps: 20 }, start + 60);
  assert.equal(o.label([worker('a')], start + 60), '— tok/s');
  assert.match(o.read([worker('a')], start + 60).detail, /^No agent is generating/);
});

test('an agent between responses is covered until the model has the turn again', () => {
  const o = office();
  o.stop('b', start);
  o.send('a', 20, start + 1000);
  const total = (state, at) => o.label([worker('a'), worker('b', state, at)], start + 1000);
  assert.equal(total('running', start + 10), '20.0 tok/s');
  assert.equal(total('thinking', start + 900), '20.0 tok/s · partial');
  // The model also continues after a tool error.
  assert.equal(total('error', start + 900), '20.0 tok/s · partial');
});

test('finished, stopped and offline agents never count; quiet ones only while they stream', () => {
  const o = office();
  o.send('a', 20);
  for (const state of ['finished', 'stopped', 'offline']) {
    assert.equal(o.label([worker('a', state)]), '— tok/s');
    assert.equal(o.label([worker('a'), worker('b', state)]), '20.0 tok/s');
  }
  assert.equal(o.label([worker('a'), worker('b', 'quiet')]), '20.0 tok/s');
  assert.equal(o.label([worker('a', 'quiet')]), '20.0 tok/s');
});

test('samples of agents missing from the feed are not counted', () => {
  const o = office();
  o.send('ghost', 50);
  o.send('a', 20);
  assert.equal(o.label([worker('a')]), '20.0 tok/s');
});

test('a demo, replay, outage or clear forgets every sample', () => {
  const o = office();
  const crew = [worker('a')];
  for (const forget of [() => assert.equal(o.label(null), '— tok/s'), o.clear]) {
    o.send('a', 20);
    assert.equal(o.label(crew), '20.0 tok/s');
    forget();
    assert.equal(o.label(crew), '— tok/s');
  }
});
