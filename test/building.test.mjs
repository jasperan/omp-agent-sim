import test from 'node:test';
import assert from 'node:assert/strict';
import { createTower, floors, whereabouts } from '../web/building/tower-model.js';

const now = 1_800_000_000_000;
const event = (artifact, outcome, at) => ({ at, tool: 'bash', state: 'running', outcome, artifact });
const worker = (id, events = [], extra) => ({ id, name: id, project: 'mail', role: 'coder', state: 'thinking', tool: '', at: now, events, ...extra });
const view = (workers, extra) => ({ workers, memory: {}, now, online: true, scene: 0, ...extra });
const where = (tower, id, scene) => floors.filter((f) => tower.on(f.id, scene).some((q) => q.id === id)).map((f) => f.id);

test('people are in the shared room of their open work, stay briefly after a result, then return to the studio', () => {
  const running = worker('a', [event('test', 'start', now)], { state: 'running', openTools: [{ tool: 'bash', at: now, background: false }] });
  assert.equal(whereabouts(running, now), 'ci');
  const done = worker('a', [event('push', 'ok', now)]);
  assert.equal(whereabouts(done, now + 14_000), 'git');
  assert.equal(whereabouts(done, now + 16_000), 'studio');
  assert.equal(whereabouts(worker('a', [event('push', 'unknown', now)]), now), 'studio', 'an unknown outcome sends nobody anywhere');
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

test('every project works in the one studio, with desks counted apart from the annex', () => {
  const tower = createTower(), crew = ['pear', 'quince', 'apple'].map((project) => worker(project, [], { project }));
  const slots = (t) => tower.on('studio', t).map((q) => [q.id, q.slot, q.off]).sort();
  tower.update(view([...crew, worker('napper', [], { project: 'fig', state: 'quiet' })]));
  tower.step(0, now);
  assert.deepEqual(slots(0), [['apple', 2, false], ['napper', 0, true], ['pear', 0, false], ['quince', 1, false]]);
  // Going off shift moves someone to the annex without an elevator ride or a shared spot.
  tower.update(view([{ ...crew[0], state: 'quiet' }, crew[1], crew[2], worker('napper', [], { project: 'fig', state: 'quiet' })]));
  tower.step(1, now);
  assert.equal(tower.lift(1).rider, undefined);
  assert.deepEqual(slots(1), [['apple', 2, false], ['napper', 0, true], ['pear', 1, true], ['quince', 1, false]]);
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
