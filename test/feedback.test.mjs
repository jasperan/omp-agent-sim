import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../world.js';
import { Signals } from '../signals.mjs';
import { registerGeneration } from '../generation.mjs';
import { sessionId } from '../relay.mjs';

const start = 1_800_000_000_000;
function shift(...states) {
  const world = createWorld();
  const workers = states.map((state, i) => ({
    id: sessionId(`/tmp/${i}`),
    role: 'lead',
    project: 'grove',
    name: `worker${i}`,
    state,
    events: [],
    at: start,
  }));
  const sync = (ms, initial = false) => world.sync(workers, {}, start + ms, initial);
  const frame = (ms, still = false) => world.floors(start + ms, ms / 1000, still)[0].actors;
  sync(0, true);
  return { world, workers, sync, frame };
}

test('only quiet workers take breaks; work interrupts play and sleep', () => {
  const { workers, frame, sync } = shift('quiet', 'quiet', 'waiting', 'blocked', 'checking', 'offline');
  for (let t = 0; t <= 21000; t += 100) assert.equal(frame(t).filter((a) => a.state !== 'quiet' && a.walk).length, 0);
  assert.deepEqual(
    frame(21000)
      .filter((a) => a.walk)
      .map((a) => a.action)
      .sort(),
    ['arcade', 'nap'],
  );
  workers[0].state = 'editing';
  workers[1].state = 'reading';
  sync(21001);
  for (const a of frame(21001)) assert.equal(a.action, '');
  for (const a of frame(33000)) assert.equal(a.walk, null);
});

test('completion check lasts 500 ms, does not replay a snapshot, and skips failures and starts', () => {
  const { workers, frame, sync } = shift('running');
  const event = (outcome, ms) => {
    workers[0].events = [...workers[0].events, { at: start + ms, state: 'running', tool: 'bash', outcome }];
    sync(ms);
    return frame(ms)[0].check;
  };
  assert.equal(event('start', 10), undefined);
  assert.equal(event('failed', 20), undefined);
  assert.equal(event('ok', 30), 0);
  sync(330);
  assert.equal(frame(529)[0].check, 0.998);
  assert.equal(frame(530)[0].check, undefined);
  assert.equal(event('tests-passed', 700), 0);
  sync(710, true);
  assert.equal(frame(710)[0].check, undefined);
  assert.equal(event('unknown', 900), undefined);
});

test('command exits and cancellations are not successes', () => {
  const signals = new Signals(true);
  for (const [details, outcome] of [
    [{ exitCode: 1 }, 'failed'],
    [{ status: 'aborted' }, 'unknown'],
    [{ exitCode: 0 }, 'ok'],
  ]) {
    signals.push({
      timestamp: new Date(start).toISOString(),
      type: 'message',
      message: { role: 'toolResult', toolName: 'bash', toolCallId: 'x', isError: false, details },
    });
    assert.equal(signals.events.at(-1).outcome, outcome);
  }
});

test('only actual nonempty assistant deltas emit strokes, never text or guessed speed', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: start });
  const hooks = {},
    pulses = [];
  registerGeneration({ on: (name, fn) => (hooks[name] = fn) }, (event) => pulses.push(event));
  const ctx = { sessionManager: { getSessionFile: () => '/tmp/0' } };
  const update = (type, delta, output) =>
    hooks.message_update(
      { message: { role: 'assistant', usage: { output } }, assistantMessageEvent: { type, delta } },
      ctx,
    );
  update('text_start', '');
  update('text_delta', '');
  update('tool_execution_update', 'stdout');
  assert.equal(pulses.length, 0);
  update('thinking_delta', 'sensitive', 3);
  assert.equal(pulses[0].tps, undefined);
  t.mock.timers.tick(200);
  update('toolcall_delta', 'private path', 7);
  assert.equal(pulses[1].tps, 20);
  assert.equal(pulses[1].id, sessionId('/tmp/0'));
  assert.doesNotMatch(JSON.stringify(pulses), /sensitive|private path/);
  hooks.message_end({ message: { role: 'assistant' } });
  assert.equal(pulses.at(-1).active, false);
  update('text_delta', 'answer');
  assert.equal(pulses.at(-1).tps, undefined);
});

test('desk and floor keyframes follow rate; no stream, end, pause or stale stream means no typing', () => {
  const { world, frame } = shift('editing', 'running', 'working', 'checking', 'reading', 'waiting', 'thinking');
  for (const a of frame(0)) assert.equal(a.keyframe, undefined);
  const pulses = [frame(0).find((a) => a.seat === 0).id, frame(0).find((a) => a.seat === 6).id];
  for (const [i, id] of pulses.entries())
    world.generation({ id, at: start, seq: 1, active: true, tps: i ? 36 : 4 }, start);
  const key = (i, t, still = false) => frame(t, still).find((a) => a.id === pulses[i]).keyframe;
  assert.ok(key(1, 200) > key(0, 200));
  assert.equal(key(1, 201, true), undefined);
  world.generation({ id: pulses[1], at: start + 202, seq: 2, active: false }, start + 202);
  assert.equal(key(1, 202), undefined);
  assert.equal(key(0, 241), undefined);
});
