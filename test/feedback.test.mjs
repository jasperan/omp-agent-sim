import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../web/crew/world.js';
import { Signals } from '../server/signals.mjs';
import { countStreamed, registerGeneration } from '../server/generation.mjs';
import { countText } from '../server/result-tokens.mjs';
import { sessionId } from '../server/relay.mjs';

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

test('only those without work are in the annex; work gets them back to their desks', () => {
  const { workers, frame, sync } = shift('quiet', 'quiet', 'waiting', 'blocked', 'checking', 'offline');
  const away = (ms) => frame(ms).filter((a) => a.walk).map((a) => a.state);
  for (let t = 0; t <= 60_000; t += 100) assert.deepEqual(away(t).sort(), ['offline', 'quiet', 'quiet']);
  workers[0].state = 'editing';
  workers[1].state = 'reading';
  sync(60_001);
  for (const a of frame(60_001)) if (a.state !== 'offline') assert.equal(a.action, '');
  assert.deepEqual(away(68_000), ['offline']);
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

// One agent's stream under a fake clock. Each letter counts as one token.
function stream(t, count = (text, done) => done(text.length)) {
  t.mock.timers.enable({ apis: ['Date'], now: start });
  const hooks = {},
    pulses = [];
  registerGeneration({ on: (name, fn) => (hooks[name] = fn) }, (event) => pulses.push(event), count);
  const ctx = { sessionManager: { getSessionFile: () => '/tmp/0' } };
  let timestamp = start;
  return {
    pulses,
    update: (type, delta, output) =>
      hooks.message_update(
        { message: { role: 'assistant', timestamp, usage: { output } }, assistantMessageEvent: { type, delta } },
        ctx,
      ),
    end: () => hooks.message_end({ message: { role: 'assistant', timestamp } }),
    next: () => timestamp++,
  };
}

test('only actual nonempty assistant deltas emit strokes, never text', (t) => {
  const { pulses, update, end, next } = stream(t);
  update('text_start', '');
  update('text_delta', '');
  update('tool_execution_update', 'stdout');
  assert.equal(pulses.length, 0);
  update('thinking_delta', 'sensitive', 3);
  assert.equal(pulses[0].tps, undefined);
  t.mock.timers.tick(200);
  update('toolcall_delta', 'private path', 7);
  assert.equal(pulses[1].tps, 20);
  assert.equal(pulses[1].estimated, undefined);
  assert.equal(pulses[1].id, sessionId('/tmp/0'));
  assert.doesNotMatch(JSON.stringify(pulses), /sensitive|private path/);
  end();
  assert.equal(pulses.at(-1).active, false);
  // OMP can deliver queued deltas after the end of their message.
  update('text_delta', 'late');
  assert.equal(pulses.at(-1).active, false);
  next();
  update('text_delta', 'answer');
  assert.equal(pulses.at(-1).active, true);
  assert.equal(pulses.at(-1).tps, undefined);
});

test('a count that never moves gives way to an estimate of text, thinking and tool input', (t) => {
  const { pulses, update } = stream(t);
  const kinds = ['thinking_delta', 'text_delta', 'toolcall_delta'];
  for (let i = 0; i <= 40; i++) {
    update(kinds[i % 3], 'secret', 1);
    t.mock.timers.tick(100);
  }
  const { tps, estimated } = pulses.at(-1);
  assert.equal(tps, 60);
  assert.equal(estimated, true);
  assert.doesNotMatch(JSON.stringify(pulses), /secret/);
  // Once established, the rate accompanies every burst.
  const first = pulses.findIndex((p) => p.tps);
  assert.ok(pulses[first].at <= start + 300);
  assert.ok(pulses.slice(first).every((p) => p.tps === 60));
});

test('deltas between pulses are counted, and a silence is not averaged in', (t) => {
  const { pulses, update } = stream(t);
  const burst = (ms) => {
    for (let i = 0; i < ms; i += 10) {
      update('text_delta', 'x');
      t.mock.timers.tick(10);
    }
  };
  burst(1000);
  assert.equal(pulses.at(-1).tps, 100);
  t.mock.timers.tick(10_000);
  const resumed = pulses.length;
  burst(1000);
  assert.equal(pulses[resumed].tps, undefined);
  for (const { tps } of pulses.slice(resumed)) assert.ok(tps === undefined || tps === 100);
  assert.equal(pulses.at(-1).tps, 100);
});

test('live counts replace the estimate, which returns when they stall', (t) => {
  const { pulses, update } = stream(t);
  const run = (steps, output) => {
    for (let i = 0; i < steps; i++) {
      update('text_delta', 'xx', output?.(i));
      t.mock.timers.tick(100);
    }
    const { tps, estimated } = pulses.at(-1);
    return [Math.round(tps), estimated];
  };
  assert.deepEqual(run(10), [20, true]);
  assert.deepEqual(run(10, (i) => 5 + i * 5), [50, undefined]);
  assert.deepEqual(run(30, () => 50), [20, true]);
});

test('a tokenizer reply updates the last pulse only while its message is streaming', (t) => {
  const replies = [];
  const { pulses, update, end } = stream(t, (text, done) => replies.push(() => done(text.length)));
  for (let i = 0; i < 6; i++) {
    update('text_delta', 'xxxxx');
    t.mock.timers.tick(100);
  }
  assert.equal(replies.length, 1);
  assert.ok(pulses.every((p) => p.tps === undefined));
  const last = pulses.at(-1);
  replies.shift()();
  assert.deepEqual(pulses.at(-1), { ...last, seq: last.seq + 1, tps: 50, estimated: true });
  update('text_delta', 'xxxxx');
  end();
  const sent = pulses.length;
  replies.shift()();
  assert.equal(pulses.length, sent);
});

test('the shared thread counts streamed text with the bundled vocabulary, in order', { timeout: 20_000 }, async (t) => {
  // The thread never keeps a process alive, so the test has to.
  const alive = setInterval(() => {}, 1000);
  t.after(() => clearInterval(alive));
  const texts = ['hello world', 'const answer = 42;\n'];
  const counts = await Promise.all(texts.map((text) => new Promise((done) => countStreamed(text, done))));
  assert.deepEqual(counts, texts.map(countText));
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
