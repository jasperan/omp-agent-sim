import test from 'node:test';
import assert from 'node:assert/strict';
import { currentWork, drawParcels, jobOf, standing } from '../web/scene/infrastructure.js';
import { artifactOf, openWork, results } from '../web/crew/work-log.js';

const now = 1_800_000_000_000, approved = '#2f9c84';
const actor = (events, extra) => ({ id: 'a', seat: 0, state: 'thinking', tool: '', at: now, events, ...extra });
const event = (outcome, extra) => ({ at: now - 3000, tool: 'bash', state: 'checking', outcome, ...extra });
function inks(actors, opts) {
  const used = new Set();
  let color, depth = 0;
  const g = {
    set fillStyle(c) { color = c; }, fillRect: () => used.add(color),
    save: () => depth++, restore: () => depth--, translate() {}, scale() {},
  };
  for (const prop of standing(g, actors, 1, { now, ...opts })) prop.draw();
  drawParcels(g, actors, 1, { now, ...opts });
  assert.equal(depth, 0);
  return used;
}

test('only a recorded pass is stamped', () => {
  for (const still of [false, true]) {
    assert.ok(inks([actor([event('tests-passed')])], { still }).has(approved));
    for (const outcome of ['start', 'ok', 'failed', 'unknown'])
      assert.ok(!inks([actor([event(outcome)])], { still }).has(approved), outcome);
  }
  assert.equal(inks([actor([event('unknown')])]).size, 0);
});

test('wording never becomes an artifact, and a test that merely ended is no pass', () => {
  assert.equal(artifactOf({ tool: 'bash', state: 'running', intent: 'git push and docker deploy', outcome: 'ok' }), undefined);
  assert.equal(artifactOf({ tool: 'constructor', state: 'working', artifact: 'toString', outcome: 'ok' }), undefined);
  assert.equal(artifactOf({ tool: 'write', state: 'working', outcome: 'ok' }), undefined, 'a message is not an edit');
  assert.deepEqual(results(actor([event('ok')])).map((r) => r.result), ['ended']);
  assert.equal(artifactOf({ tool: '', state: 'editing', outcome: 'failed' }), undefined, 'a failed model turn is not a failed edit');
});

test('open work ends with its record, and background jobs are not the work at hand', () => {
  const start = { at: now - 60_000, tool: 'bash', state: 'running', outcome: 'start', artifact: 'container' };
  const job = actor([start], { state: 'waiting', openTools: [{ tool: 'bash', at: start.at, background: true }] });
  assert.deepEqual(openWork(job).map((c) => [c.kind, c.background]), [['container', true]]);
  assert.equal(currentWork(job, now), undefined);
  assert.deepEqual(openWork({ ...job, state: 'offline' }), []);
  assert.deepEqual(openWork(actor([start], { state: 'running', tool: 'bash' })).map((c) => c.kind), ['container'], 'a source without open calls');
  assert.deepEqual(openWork(actor([start, { ...start, outcome: 'ok' }], { state: 'thinking' })), []);
});

test('a machine stands for the jobs in the background, at every desk but nowhere else', () => {
  const job = (ago) => ({ tool: 'bash', at: ago && now - ago, background: true });
  const busy = actor([], { openTools: [job(5000), job(90_000), job(), { tool: 'read', at: now - 200_000 }] });
  assert.deepEqual([jobOf(busy).count, jobOf(busy).at], [3, now - 90_000]);
  assert.ok(inks([busy]).size && inks([{ ...busy, seat: 20 }]).size);
  assert.equal(jobOf({ ...busy, openTools: [job()] }).at, undefined);
  for (const extra of [{ openTools: undefined }, { openTools: [busy.openTools[3]] }, { absent: true }, { state: 'offline' }, { seat: 20, hasDesk: false }])
    assert.equal(jobOf({ ...busy, ...extra }), undefined);
});

test('finished work leaves the trolley, and people who left take theirs along', () => {
  const done = actor([event('ok', { artifact: 'commit' })]);
  assert.equal(currentWork(done, now).kind, 'commit');
  assert.equal(currentWork(done, now + 20_000), undefined);
  for (const extra of [{ absent: true }, { state: 'offline' }, { state: 'finished' }]) assert.equal(inks([{ ...done, ...extra }]).size, 0);
});
