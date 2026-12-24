import test from 'node:test';
import assert from 'node:assert/strict';
import { createTower, floorOf, whereabouts } from '../tower-model.js';

const now = 1_800_000_000_000;
const event = (artifact, outcome, at) => ({ at, tool: 'bash', state: 'running', outcome, artifact });
const worker = (id, events = [], extra) => ({ id, name: id, project: 'mail', role: 'coder', state: 'thinking', tool: '', at: now, events, ...extra });
const view = (workers, extra) => ({ workers, memory: {}, now, online: true, scene: 0, ...extra });
const where = (tower, id, scene) => tower.floors.filter((f) => tower.on(f.id, scene).some((q) => q.id === id)).map((f) => f.id);

test('people are on the floor of their open work, stay briefly after a result, then go home', () => {
  const running = worker('a', [event('test', 'start', now)], { state: 'running', openTools: [{ tool: 'bash', at: now, background: false }] });
  assert.equal(whereabouts(running, now), 'ci');
  const done = worker('a', [event('push', 'ok', now)]);
  assert.equal(whereabouts(done, now + 14_000), 'git');
  assert.equal(whereabouts(done, now + 16_000), floorOf('mail'));
  assert.equal(whereabouts(worker('a', [event('push', 'unknown', now)]), now), floorOf('mail'), 'an unknown outcome sends nobody anywhere');
  for (const state of ['finished', 'offline', 'quiet']) assert.equal(whereabouts({ ...running, state }, now), 'studio');
  assert.equal(whereabouts(worker('a', [], { absent: true, state: 'quiet' }), now), 'studio');
  assert.equal(whereabouts(worker('a', [event('compact', 'ok', now)]), now), 'archive', 'the archive is for compactions only');
});

test('one car carries people one at a time, and nobody is on two floors', () => {
  const tower = createTower();
  tower.update(view([worker('a'), worker('b')]));
  tower.step(0, now);
  tower.update(view([worker('a', [event('commit', 'ok', now)]), worker('b', [event('container', 'ok', now)])]));
  const riders = new Set();
  for (let t = 0; t < 14; t += 0.05) {
    tower.step(t, now + t * 1000);
    const { rider } = tower.lift(t);
    if (rider) riders.add(rider);
    for (const id of ['a', 'b']) assert.equal(where(tower, id, t).length, rider === id ? 0 : 1);
    if (Math.abs(t - 13) < 0.02) assert.deepEqual([where(tower, 'a', t), where(tower, 'b', t)], [['git'], ['dock']]);
  }
  assert.deepEqual(riders, new Set(['a', 'b']));
});

test('no rides with motion paused, on a change of source or after winding a replay', () => {
  const busy = view([worker('a', [event('test', 'tests-passed', now)])]);
  const paused = createTower();
  paused.update(view([worker('a')], { still: true }));
  paused.update({ ...busy, still: true });
  paused.step(0, now);
  assert.deepEqual(where(paused, 'a', 0), ['ci']);
  assert.equal(paused.lift(0).rider, undefined);
  const wound = createTower();
  wound.update(view([worker('a')], { replay: true, now: now + 60_000 }));
  wound.step(5, now + 60_000);
  wound.update({ ...busy, replay: true });
  wound.step(5.05, now);
  assert.deepEqual(where(wound, 'a', 5.05), ['ci']);
});

test('projects keep their floor when others move in, and idle ones are capped, not lost', () => {
  const tower = createTower(), at = (p) => tower.floor(floorOf(p))?.number;
  tower.update(view([worker('a', [], { project: 'pear' }), worker('b', [], { project: 'quince' })]));
  const before = [at('pear'), at('quince')];
  tower.update(view([worker('a', [], { project: 'pear' }), worker('b', [], { project: 'quince' }), worker('c', [], { project: 'apple' })]));
  assert.deepEqual([at('pear'), at('quince')], before);
  assert.ok(at('apple'));
  const memory = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`old-${i}`, { completed: i }]));
  tower.update(view([worker('a', [], { project: 'pear' })], { memory }));
  assert.ok(at('old-19'));
  assert.equal(tower.floors.filter((f) => f.type === 'project').length + tower.hidden, 21);
});

test('someone leaving the feed mid-ride frees the elevator for the next', () => {
  const tower = createTower();
  tower.update(view([worker('a'), worker('b')]));
  tower.step(0, now);
  tower.update(view([worker('a', [event('commit', 'ok', now)]), worker('b')]));
  tower.step(0.1, now);
  tower.update(view([worker('b', [event('network', 'ok', now)])]));
  tower.step(0.2, now);
  for (let t = 0.2; t < 9; t += 0.1) tower.step(t, now + t * 1000);
  assert.deepEqual(where(tower, 'b', 9), ['exchange']);
});
