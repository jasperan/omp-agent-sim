import test from 'node:test';
import assert from 'node:assert/strict';
import { createDirector, createDolly, cinema } from '../web/scene/director.js';
import { createWorld } from '../web/crew/world.js';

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

// The screensaver, with actors placed by hand. `actors` may change between samples.
function screening(workers, actors, director = createDirector(cinema)) {
  const s = {
    director,
    sync: (ms, initial = false) => director.cue(workers, epoch + ms, ms, initial),
    at: (ms) => director.follow(actors, ms),
    play(from, to) {
      const frames = [];
      for (let ms = from; ms <= to; ms += 100) frames.push([ms, s.at(ms)]);
      return frames;
    },
  };
  s.sync(0, true);
  return s;
}
const actor = (id, seat, extra) => ({ id, seat, state: 'thinking', walk: null, action: '', ...extra });
const used = (at) => ({ at: epoch + at, state: 'reading', tool: 'read', intent: '', outcome: 'ok' });

test('the screensaver follows a hire without a lead to their seat; following does not', () => {
  for (const slow of [true, false]) {
    const workers = [],
      actors = [],
      s = screening(workers, actors, slow ? undefined : createDirector());
    workers.push(worker('solo', null, { at: epoch + 1000 }));
    s.sync(1000);
    assert.equal(s.at(1000), null, 'nobody is out of the elevator yet');
    const solo = actor('solo', 2, { walk: { x: 0, y: 0 } });
    actors.push(solo);
    const marks = s.at(1100);
    if (!slow) {
      assert.equal(marks, null);
      continue;
    }
    assert.ok(marks.includes(solo));
    assert.ok(marks.some((m) => !m.id && m.seat === 2), 'their seat is in the picture');
    solo.walk = null;
    assert.ok(s.at(6000), 'holds the picture once they sit');
    assert.equal(s.play(6000, 40_000).at(-1)[1], null);
  }
});

test('the screensaver stays for the briefing, also when the lead gets up after the hire sits down', () => {
  const lead = actor('lead', 0),
    child = actor('child', 4, { walk: { x: 0, y: 0 } });
  const workers = [worker('lead')],
    actors = [lead, child],
    s = screening(workers, actors);
  workers.push(worker('child', 'lead', { at: epoch + 1000 }));
  s.sync(1000);
  s.play(1000, 6000);
  child.walk = null;
  s.play(6100, 8000);
  lead.walk = { x: 0, y: 0 };
  for (const [ms, marks] of s.play(8100, 20_000)) {
    assert.ok(marks?.includes(lead) && marks.includes(child), `someone is out of the picture at ${ms}`);
    assert.ok(marks.some((m) => !m.id && m.seat === lead.seat), 'the way back is in the picture');
  }
  lead.walk = null;
  assert.equal(s.play(20_100, 40_000).at(-1)[1], null);
});

test('constant tool calls leave long wide holds, which a hire may interrupt', () => {
  const busy = worker('busy'),
    workers = [busy],
    actors = [actor('busy', 0)],
    s = screening(workers, actors);
  const wide = [];
  let last = 1000;
  for (let ms = 1000; ms < 120_000; ms += 1000) {
    busy.events = [used(ms)];
    s.sync(ms);
    if (s.at(ms)) {
      if (ms - last > 1000) wide.push(ms - last);
      last = ms;
    }
  }
  assert.ok(wide.length > 0);
  for (const ms of wide) assert.ok(ms >= cinema.wide, `only ${ms} ms wide`);

  s.director.cancel();
  busy.events = [used(130_000)];
  s.sync(130_000);
  assert.deepEqual(ids(s.at(130_000)), ['busy']);
  workers.push(worker('hire', null, { at: epoch + 131_000 }));
  actors.push(actor('hire', 3, { walk: { x: 0, y: 0 } }));
  s.sync(131_000);
  assert.ok(ids(s.at(131_000)).includes('hire'));
});

test('the screensaver ignores history, unknown outcomes, and workers who stop or leave', () => {
  const [lead, child, gone] = [worker('lead'), worker('child', 'lead'), worker('gone', 'lead')];
  const workers = [lead, child, gone],
    actors = ['lead', 'child', 'gone'].map((id, i) => actor(id, i)),
    s = screening(workers, actors);
  lead.events = [used(10_000), { ...used(59_900), outcome: 'unknown' }];
  Object.assign(child, { state: 'stopped', at: epoch + 60_000, events: [used(60_000)] });
  workers.pop();
  for (const a of actors.slice(1)) a.walk = { x: 0, y: 0 };
  s.sync(60_000);
  assert.ok(s.play(60_000, 90_000).every(([, marks]) => !marks));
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
