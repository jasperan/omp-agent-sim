import test from 'node:test';
import assert from 'node:assert/strict';
import { createDirector, cinema } from '../web/scene/director.js';
import { extras, plain, speech, status, timer } from '../web/scene/signage.js';
import { cleanIntent } from '../server/signals.mjs';
import { sharedWorker } from '../server/visibility.mjs';

const epoch = 1_800_000_000_000;
const worker = (id, extra) => ({ id, name: id, parent: null, project: id, state: 'thinking', at: epoch, events: [], ...extra });
const event = (at, state, tool, outcome, extra) => ({ at: epoch + at, state, tool, intent: '', outcome, ...extra });
const testRun = (at, outcome, extra) => event(at, 'checking', 'bash', outcome, extra);

// Workers double as the actors at their desks.
function set(...workers) {
  const director = createDirector(cinema);
  workers.forEach((w, seat) => Object.assign(w, { seat, walk: null, action: '' }));
  const sync = (ms, initial) => director.cue(workers, epoch + ms, ms, initial);
  sync(0, true);
  return {
    director,
    workers,
    sync,
    at(ms, scene) {
      director.follow(workers, ms, scene);
      return director.shot();
    },
  };
}

test('a pending permission cuts into a lesser story, even while a tool still runs', () => {
  const [a, b] = [worker('a'), worker('b')];
  const s = set(a, b);
  a.events = [event(1000, 'delegating', 'task', 'start')];
  s.sync(1000);
  assert.equal(s.at(1000).kind, 'task');
  Object.assign(b, { state: 'running', approval: true });
  s.sync(2000);
  assert.equal(s.at(2000).kind, 'task', 'not before the first picture has settled');
  assert.deepEqual([s.at(7000).kind, s.at(7000).ids], ['input', ['b']]);
  b.approval = false;
  s.sync(8000);
  let last;
  for (let ms = 8000; ms < 30_000; ms += 500) last = s.at(ms);
  assert.equal(last, null, 'an answered request is not held on to');
});

test('a pass is a recovery only after a failure of the same worker', () => {
  const [a, b] = [worker('a'), worker('b')];
  const s = set(a, b);
  a.events = [testRun(1000, 'failed')];
  s.sync(1000);
  assert.equal(s.at(1000).kind, 'setback');
  a.events = [...a.events, event(2000, 'editing', 'edit', 'start')];
  s.sync(2000);
  s.at(2000);
  a.events = [...a.events, testRun(3000, 'start')];
  s.sync(3000);
  s.at(3000);
  a.events = [...a.events, testRun(4000, 'tests-passed')];
  s.sync(4000);
  assert.equal(s.at(4000).kind, 'recovery');

  s.director.cancel();
  b.events = [testRun(5000, 'tests-passed')];
  s.sync(5000);
  assert.deepEqual([s.at(5000).kind, s.at(5000).text], ['result', 'Tests passed']);
});

test('a deployment is news only once it is confirmed', () => {
  for (const [outcome, kind] of [['start', 'tool'], ['failed', 'tool'], ['unknown', undefined], ['ok', 'deploy']]) {
    const a = worker('a'),
      s = set(a);
    a.events = [event(1000, 'running', 'bash', outcome, { artifact: 'deploy' })];
    s.sync(1000);
    assert.equal(s.at(1000)?.kind, kind, outcome);
  }
});

test('the camera looks at someone new before it returns to the one it just filmed', () => {
  const [a, b] = [worker('a'), worker('b')];
  const s = set(a, b);
  const seen = [];
  for (let ms = 1000; ms < 100_000; ms += 1000) {
    for (const w of [a, b]) w.events = [event(ms, 'reading', 'read', 'ok')];
    s.sync(ms);
    const shot = s.at(ms);
    if (shot && shot.id !== seen.at(-1)?.id) seen.push(shot);
  }
  assert.deepEqual(seen.slice(0, 2).map((shot) => shot.ids[0]), ['a', 'b']);
});

test('a quiet office gets scenery, never the same twice, and a story ends it at once', () => {
  const a = worker('a', { state: 'quiet' }),
    s = set(a);
  const names = [];
  let ms = 0;
  for (; ms < 400_000; ms += 1000) {
    const shot = s.at(ms, { time: 50 });
    if (shot && names.at(-1)?.id !== shot.id) names.push(shot);
  }
  assert.ok(names.length > 2);
  for (let i = 1; i < names.length; i++) assert.notEqual(names[i].name, names[i - 1].name);
  while (s.at(ms, { time: 50 })?.kind !== 'scenery') ms += 1000;
  Object.assign(a, { state: 'blocked', at: epoch + ms });
  s.sync(ms);
  assert.equal(s.at(ms, { time: 50 }).kind, 'input');
});

test('a lost connection is not the end of a shift', () => {
  const a = worker('a'),
    s = set(a);
  a.state = 'offline';
  s.sync(1000);
  assert.equal(s.at(1000), null);
  a.state = 'thinking';
  s.sync(2000);
  a.state = 'quiet';
  s.sync(3000);
  assert.equal(s.at(3000).kind, 'closing');
});

test('speech keeps addresses, paths and keys off the screen', () => {
  const secret = 'sk-proj-a8F3kq0ZpL2mN7vX';
  const said = plain(`Fix /home/me/client/app.ts for me@corp.example via https://x.example/?k=1 with ${secret}\nnow`);
  for (const part of ['/home', 'client', 'corp', 'x.example', secret, '\n']) assert.ok(!said.includes(part), `${part}: ${said}`);
  assert.ok(said.startsWith('Fix') && said.endsWith('now'));
  assert.equal(plain('Running the night shift tests'), 'Running the night shift tests');
  assert.equal(speech({ state: 'running', intent: '/srv/secret/run.sh' }), 'Running a command');
});

test('between calls only the latest tool summary supplies the action', () => {
  const events = [
    event(1, 'reading', 'read', 'ok', { intent: 'Reviewing the plan' }),
    testRun(2, 'tests-passed', { intent: 'Checking idle departures' }),
    event(3, 'thinking', '', 'ok'),
  ];
  assert.equal(speech(worker('a', { events })), 'Checking idle departures');
  assert.equal(speech(worker('a', { events, intent: 'Updating the crew list' })), 'Updating the crew list');
  assert.equal(speech(worker('a', { events, state: 'quiet' })), 'On a break');
  assert.equal(speech(worker('a', { events, approval: true })), 'Needs permission');
  events.push(event(4, 'editing', 'edit', 'start'));
  assert.equal(speech(worker('a', { events })), 'Working hard');
  assert.equal(speech(worker('a')), 'Working hard');
});

test('shared speech uses only the scrubbed intent, including when nothing readable remains', () => {
  const latest = (intent) => sharedWorker(worker('a', {
    events: [testRun(1, 'ok', { intent: cleanIntent(intent) })],
    checklist: { at: epoch, done: 1, total: 1, items: [{ status: 'done', text: 'Private task' }] },
    edits: [{ at: epoch, key: 'secret', name: 'private.txt' }],
  }));
  assert.equal(speech(latest('Checking /private/data on https://private.test')), 'Checking … on …');
  assert.equal(speech(latest('/private/data')), 'Working hard');
  assert.equal(speech(latest('select x from private_table')), 'Working hard');
});

test('the clock overhead counts from the start of what is on show', () => {
  const now = epoch + 3_600_000, ago = (s) => now - s * 1000;
  const shows = (extra) => timer(worker('a', { at: ago(5), ...extra }), now);
  const bash = { tool: 'bash', at: ago(83) }, job = { tool: 'bash', at: ago(700), background: true };
  assert.equal(shows({ state: 'running', openTools: [bash] }), '1:23');
  assert.equal(shows({ state: 'reading', openTools: [job, bash, { tool: 'read', at: ago(9) }] }), '0:09', 'the call begun last');
  assert.equal(shows({ state: 'waiting', openTools: [job] }), '11:40');
  assert.equal(shows({ state: 'waiting', waitingAt: ago(65) }), '1:05', 'a lead whose team works');
  assert.equal(shows({ state: 'waiting' }), '', 'an unrecorded start is not guessed');
  assert.equal(shows({ state: 'running', approval: true, approvalAt: ago(30), openTools: [bash] }), '0:30');
  assert.equal(shows({ state: 'blocked', openTools: [{ tool: 'ask', at: ago(3725) }] }), '1h02m');
  assert.equal(shows({ state: 'running', openTools: [{ tool: 'bash', at: ago(100_000) }] }), '1d03h');
  assert.equal(shows({ state: 'running', openTools: [{ tool: 'bash', at: ago(1) }] }), '', 'a quick call');
  assert.equal(shows({ state: 'thinking', openTools: [job] }), '', 'an ordinary pause');
  assert.equal(shows({ state: 'thinking', at: ago(12), openTools: [job] }), '0:12');
  for (const state of ['finished', 'stopped', 'quiet', 'offline', 'error']) assert.equal(shows({ state, at: ago(60) }), '', state);
});

test('a head carries retries, those held up and open steps only while they matter', () => {
  const shows = (extra) => extras(worker('a', extra), epoch);
  const retries = { count: 3, at: epoch - 60_000 };
  assert.equal(shows({ retries }).again, 3);
  assert.equal(shows({ retries: { ...retries, at: epoch - 3_600_000 } }).again, 0);
  assert.deepEqual([1, 2].map((holds) => shows({ state: 'running', holds }).held), [0, 2]);
  assert.equal(shows({ approval: true, holds: 1 }).held, 1, 'nobody goes on before you answer');
  assert.equal(shows({ state: 'waiting', holds: 4 }).held, 0, 'only the end of a chain holds it up');
  const checklist = { done: 3, total: 7 };
  assert.equal(shows({ checklist }).steps, checklist);
  assert.equal(shows({ checklist: { done: 7, total: 7 } }).steps, undefined);
  assert.deepEqual(shows({ state: 'finished', retries, holds: 4, checklist }), {});
});

test('a permission request shows over any state it coexists with', () => {
  assert.equal(status({ state: 'running', approval: true }), 'approval');
  assert.equal(status({ state: 'error', approval: true }), 'approval');
  assert.equal(speech({ state: 'running', approval: true, intent: 'Running the tests' }), 'Needs permission');
});
