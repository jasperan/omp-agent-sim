import test from 'node:test';
import assert from 'node:assert/strict';
import { createDirector, createDolly } from '../director.js';
import { createWorld } from '../world.js';

const epoch = 1_800_000_000_000;
const worker = (id, parent = null, extra = {}) => ({
  id,
  name: id,
  parent,
  project: 'night-mail',
  role: parent ? 'agent' : 'lead',
  state: 'thinking',
  at: epoch,
  events: [],
  ...extra,
});
const call = (at) => ({ at: epoch + at, state: 'delegating', tool: 'task', intent: '', outcome: 'start' });
const ids = (marks) => marks && marks.filter((m) => m.id).map((m) => m.id);

// The real office on a clock that both the world and the director read.
function stage(workers) {
  const world = createWorld(),
    director = createDirector();
  const sync = (ms, initial = false) => {
    world.sync(workers, {}, epoch + ms, initial);
    director.cue(workers, epoch + ms, ms, initial);
  };
  const at = (ms) => director.follow(world.floors(epoch + ms, ms / 1000, false)[0].actors, ms);
  // Samples a stretch of time, as [ms, marks] pairs.
  const play = (from, to) => {
    const frames = [];
    for (let ms = from; ms <= to; ms += 50) frames.push([ms, at(ms)]);
    return frames;
  };
  sync(0, true);
  return { director, sync, at, play };
}

test('a delegation shows the lead, then the new hire, then the whole office', () => {
  const lead = worker('lead'),
    workers = [lead],
    s = stage(workers);
  assert.equal(s.at(0), null);
  lead.events = [call(1000)];
  s.sync(1000);
  assert.deepEqual(ids(s.at(1000)), ['lead']);
  workers.push(worker('child', 'lead', { at: epoch + 3000 }));
  s.sync(3000);
  const frames = s.play(3000, 30_000);
  assert.ok(frames.some(([, marks]) => ids(marks)?.join() === 'lead,child'));
  const wide = frames.findIndex(([, marks]) => !marks);
  assert.ok(wide > 0);
  assert.deepEqual(frames[wide - 1][1], [], 'holds the picture before leaving');
  assert.ok(frames.slice(wide).every(([, marks]) => !marks));
});

test('a return starts with the folder, not the finish, and ignores the walk out', () => {
  const child = worker('child', 'lead'),
    s = stage([worker('lead'), child]);
  Object.assign(child, { state: 'finished', at: epoch + 1000 });
  s.sync(1000);
  assert.equal(s.at(1000), null);
  const frames = s.play(1050, 30_000);
  const followed = frames.filter(([, marks]) => marks?.length);
  assert.ok(followed.length);
  for (const [, marks] of followed) assert.deepEqual(ids(marks), ['lead', 'child']);
  assert.equal(frames.at(-1)[1], null);
});

test('history, reconnections, offline workers and aborted children never move the camera', () => {
  const quiet = (workers, change, initial) => {
    const s = stage(workers);
    change(workers);
    s.sync(60_000, initial);
    assert.ok(s.play(60_000, 80_000).every(([, marks]) => !marks));
  };
  const family = () => [worker('lead'), worker('child', 'lead')];
  const finish = (w) => Object.assign(w, { state: 'finished', at: epoch + 60_000 });
  // Reconnecting to a lead that has just delegated and a child that has just finished.
  quiet(
    family(),
    ([lead, child]) => {
      lead.events = [call(60_000)];
      finish(child);
    },
    true,
  );
  // An old call and an old session that only now come into view.
  quiet([worker('lead')], (workers) => {
    workers[0].events = [call(40_000)];
    workers.push(worker('child', 'lead', { at: epoch + 60_000, events: [call(1000)] }));
  });
  quiet([worker('lead', null, { state: 'offline' }), worker('child', 'lead', { state: 'offline' })], ([lead, child]) => {
    Object.assign(lead, { state: 'thinking', events: [call(60_000)] });
    finish(child);
  });
  quiet(family(), ([, child]) => Object.assign(child, { state: 'stopped', at: epoch + 60_000 }));
});

test('simultaneous teams take turns, then the office rests', () => {
  const leads = ['a', 'b', 'c'].map((id) => worker(id)),
    workers = [...leads],
    s = stage(workers);
  for (const lead of leads) {
    lead.events = [call(1000)];
    for (const n of [1, 2]) workers.push(worker(`${lead.id}${n}`, lead.id, { at: epoch + 1000 }));
  }
  s.sync(1000);
  const shots = [];
  for (const [ms, marks] of s.play(1000, 40_000)) {
    const host = marks ? (ids(marks)[0] ?? shots.at(-1).host) : null;
    if (shots.at(-1)?.host !== host) shots.push({ host, ms });
  }
  assert.equal(shots[0].host, 'a');
  for (let i = 1; i < shots.length; i++) assert.ok(shots[i].ms - shots[i - 1].ms >= 4500, JSON.stringify(shots));
  const wide = shots.findIndex((shot) => !shot.host);
  assert.ok(wide > 0 && wide <= 2, JSON.stringify(shots));
  assert.equal(shots.at(-1).host, null);
});

test('cancelling drops the shot and everything waiting', () => {
  const lead = worker('lead'),
    s = stage([lead]);
  lead.events = [call(1000)];
  s.sync(1000);
  assert.ok(s.at(1000));
  s.director.cancel();
  assert.equal(s.at(1050), null);
  s.sync(1100);
  assert.equal(s.at(1100), null, 'the same call does not start again');
});

test('the camera starts softly and never overshoots, even with uneven frames', () => {
  const from = { x: 400, y: 225, w: 800 },
    to = { x: 165, y: 93, w: 330 };
  const dolly = createDolly(from);
  let last = from.w,
    first;
  for (let i = 0; i < 400; i++) {
    const { x, w } = dolly.step(to, [0.016, 0.046, 0.1][i % 3]);
    first ??= from.w - w;
    assert.ok(w <= last && w >= to.w);
    assert.ok(x - w / 2 >= -1e-6, 'stays inside the room');
    last = w;
  }
  assert.ok(first < 1);
  assert.ok(dolly.near(to));
});
