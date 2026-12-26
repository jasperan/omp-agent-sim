import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../web/crew/world.js';
import { lobby, project } from '../web/scene/campus.js';

const epoch = 1_800_000_000_000;
const worker = (id, extra) => ({
  id,
  name: id,
  parent: null,
  project: 'grove',
  role: 'agent',
  state: 'thinking',
  at: epoch,
  events: [],
  ...extra,
});
function office(workers, options) {
  const world = createWorld(options);
  const o = {
    world,
    ms: 0,
    sync: (initial = false) => world.sync(workers, {}, epoch + o.ms, initial),
    actors: (still = false) => world.floors(epoch + o.ms, o.ms / 1000, still)[0].actors,
    actor: (id) => o.actors().find((a) => a.id === id),
    // Draws frames for a while, or until `seen` returns something.
    run(seconds, seen = () => undefined) {
      for (const end = o.ms + seconds * 1000; o.ms < end; o.ms += 50) {
        const found = seen(o.actors());
        if (found) return found;
      }
    },
  };
  o.sync(true);
  return o;
}
const find = (actors, id) => actors.find((a) => a.id === id);

test('finished and missing workers stay, without open work, also after a reconnect', () => {
  const [lead, done, gone] = [
    worker('lead'),
    worker('done'),
    worker('gone', {
      state: 'blocked',
      tool: 'ask',
      intent: 'Asking',
      openTools: [{ tool: 'ask' }],
      checklist: { total: 1 },
      approval: true,
    }),
  ];
  const workers = [lead, done, gone],
    o = office(workers);
  assert.ok(o.actor('gone').beacon);
  done.state = 'finished';
  workers.pop();
  o.sync();
  o.run(60);
  workers.pop();
  o.sync(true);
  o.run(60, (actors) => assert.equal(actors.length, 3));
  const actor = o.actor('gone');
  assert.deepEqual([actor.state, actor.tool, actor.intent, actor.approval, actor.beacon], ['quiet', '', '', false, false]);
  assert.equal(actor.openTools, undefined);
  assert.equal(actor.checklist, undefined);
  assert.deepEqual(o.world.residents().map((w) => [w.id, w.state]).sort(), [['done', 'finished'], ['gone', 'quiet']]);

  workers.push(Object.assign(gone, { state: 'editing' }));
  o.sync();
  assert.equal(o.actor('gone').absent, false);
  assert.deepEqual(o.world.residents().map((w) => w.id), ['done']);
});

test('restored residents are in the annex from the start and never show old work', () => {
  const old = worker('old', { state: 'finished', absent: true, parent: 'lead' }),
    busy = worker('busy', { state: 'editing', absent: true, parent: 'lead' });
  const workers = [worker('lead'), old, busy],
    o = office(workers, { live: true });
  for (const id of ['old', 'busy']) {
    const actor = o.actor(id);
    assert.equal(actor.walk.moving, false);
    assert.ok(actor.walk.u > 464);
    assert.equal(actor.absent, true);
  }
  assert.equal(o.actor('busy').state, 'quiet');
  assert.equal(o.world.residents().length, 2);
  workers[2] = worker('busy', { state: 'editing', parent: 'lead' });
  o.sync();
  const actor = o.actor('busy');
  assert.deepEqual([actor.absent, actor.state], [false, 'editing']);
  assert.deepEqual(o.world.residents().map((w) => w.id), ['old']);
});

for (const live of [false, true])
  test(`a lead walks over to new subagents and talks to all of them before anyone sits down, live=${live}`, () => {
    const workers = [worker('lead')],
      o = office(workers, { live });
    o.run(10);
    const hires = ['a', 'b'].map((id) => worker(id, { parent: 'lead', at: epoch + o.ms }));
    workers.push(hires[0]);
    o.sync();
    o.run(0.5);
    workers.push(hires[1]);
    o.sync();
    const met = o.run(20, (actors) => actors.some((a) => a.briefing) && actors.map((a) => ({ ...a, walk: { ...a.walk } })));
    assert.equal(met.length, 3);
    assert.ok(met.every((a) => a.briefing && !a.walk.moving && a.state === 'thinking' && a.keyframe === undefined));
    const [x, y] = project(lobby.lead),
      lead = find(met, 'lead');
    assert.ok(Math.hypot(lead.walk.x - x, lead.walk.y - y) < 1);
    const began = o.ms;
    o.run(20, (actors) => !actors.some((a) => a.briefing));
    assert.ok(o.ms - began >= 2_900 && o.ms - began <= 3_100, `talked for ${o.ms - began} ms`);
    o.run(8);
    const seated = o.actors();
    assert.ok(seated.every((a) => a.walk === null));
    assert.equal(new Set(seated.map((a) => a.seat)).size, 3);
  });

test('nobody is briefed in a first snapshot, after a reconnect or long after they started', () => {
  const none = (o) => o.run(30, (actors) => assert.ok(actors.every((a) => !a.briefing && (a.id !== 'lead' || !a.walk))));
  const workers = [worker('lead'), worker('a', { parent: 'lead' })],
    o = office(workers, { live: true });
  // In a live office, those already at work first walk to their desks.
  o.run(12, (actors) => assert.ok(actors.every((a) => !a.briefing)));
  none(o);
  workers.push(worker('b', { parent: 'lead', at: epoch + o.ms }));
  o.sync(true);
  none(o);
  workers.push(worker('c', { parent: 'lead', at: epoch + o.ms, events: [{ at: epoch - 60_000, state: 'reading', tool: 'read', outcome: 'ok' }] }));
  o.sync();
  none(o);
});

test('several teams and a crowd of subagents all end up at a seat of their own', () => {
  const workers = ['x', 'y', 'z'].map((id) => worker(id)),
    o = office(workers);
  for (const [lead, n] of [['x', 9], ['y', 2], ['z', 1]])
    for (let i = 0; i < n; i++) workers.push(worker(`${lead}${i}`, { parent: lead }));
  o.sync();
  o.run(60);
  const actors = o.actors();
  assert.equal(actors.length, 15);
  assert.ok(actors.every((a) => a.walk === null));
  assert.equal(new Set(actors.map((a) => a.seat)).size, 15);
});

test('a finished subagent hands over the folder once and then goes to rest', () => {
  const child = worker('child', { parent: 'lead' }),
    o = office([worker('lead'), child]);
  Object.assign(child, { state: 'finished' });
  o.sync();
  const taken = o.run(20, (actors) => find(actors, 'lead').accept !== undefined && { ...find(actors, 'lead') });
  assert.ok(taken, 'the lead never took the folder');
  assert.ok(taken.accept >= 0 && taken.accept <= 1);
  assert.equal(taken.walk, null);
  assert.ok(o.run(25, (actors) => find(actors, 'child').walk?.u > 464 && !find(actors, 'child').walk.moving), 'the child never rested');
  // Hearing about it again is no reason to walk again.
  o.sync();
  o.run(60, (actors) => assert.notEqual(find(actors, 'child').action, 'folder'));
});

test('a message from the lead wakes a sleeper; an approval or work also gets them back to the desk', () => {
  for (const cause of ['mail', 'approval', 'work']) {
    const lead = worker('lead', { mail: [] }),
      kids = Array.from({ length: 16 }, (_, i) => worker(`k${i}`, { parent: 'lead', state: 'quiet' })),
      o = office([lead, ...kids]);
    const { id } = o.run(40, (actors) => actors.find((a) => a.action === 'nap')) ?? assert.fail('nobody slept');
    const at = () => epoch + o.ms;
    lead.mail = [{ at: at(), from: 'stranger', to: id }];
    o.sync();
    assert.equal(o.actor(id).action, 'nap', 'only the lead may wake them');
    const kid = kids.find((w) => w.id === id);
    if (cause === 'mail') {
      lead.mail = [{ at: at(), from: 'lead', to: id }];
      o.sync();
      assert.equal(o.actor(id).action, 'nap', 'a send is not a receipt');
      lead.mail[0].received = true;
    }
    else if (cause === 'approval') kid.approval = true;
    else kid.state = 'editing';
    o.sync();
    const woken = o.actor(id);
    assert.deepEqual([woken.action, woken.waking], ['', 0], cause);
    if (cause === 'mail') {
      o.run(5, (actors) => assert.equal(find(actors, id).action, ''));
      assert.ok(o.run(15, (actors) => find(actors, id).action === 'nap'), 'nothing to do after all');
      continue;
    }
    assert.ok(o.run(1.5, (actors) => find(actors, id).walk?.moving), `${cause}: never got up`);
    assert.ok(o.run(8, (actors) => !find(actors, id).walk), `${cause}: never got back`);
    o.run(10, (actors) => assert.equal(find(actors, id).walk, null, cause));
  }
});

test('a cue is shown once for two seconds, also when it is added to an earlier event', () => {
  const event = (at, cue) => ({ at: epoch + at, state: 'delegating', tool: 'task', outcome: 'start', ...(cue && { cue }) });
  const w = worker('w', { events: [event(0, 'commit')] }),
    o = office([w]);
  const shown = () => o.actor('w').cue;
  assert.equal(shown(), '', 'history');
  o.ms = 1000;
  w.events = [...w.events, event(1000)];
  o.sync();
  assert.equal(shown(), '');
  o.ms = 3000;
  w.events = [w.events[0], event(1000, 'delegate')];
  o.sync();
  assert.equal(shown(), 'delegate');
  o.ms = 4500;
  o.sync();
  const actor = o.actor('w');
  assert.deepEqual([actor.cue, actor.cueAge], ['delegate', 1.5]);
  o.ms = 5000;
  o.sync();
  assert.equal(shown(), '');

  const add = (cue) => (w.events = [...w.events, event(o.ms, cue)]);
  add('edit');
  o.sync();
  assert.equal(o.actors(true)[0].cue, '', 'paused');
  assert.equal(shown(), '', 'resumed');
  add('testing');
  o.sync(true);
  assert.equal(shown(), '', 'reconnected');
  o.ms = 20_000;
  w.events = [...w.events, event(6000, 'compact')];
  o.sync();
  assert.equal(shown(), '', 'stale');
  w.state = 'offline';
  add('commit');
  o.sync();
  w.state = 'thinking';
  o.sync();
  assert.equal(shown(), '', 'offline');
});
