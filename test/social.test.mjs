import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../web/crew/world.js';
import { createBonds } from '../web/crew/bonds.js';

const epoch = 1_800_000_000_000;
const worker = (id, extra) => ({
  id, name: id, parent: 'lead', project: 'grove', role: 'coder', state: 'quiet', at: epoch - 60_000, events: [], ...extra,
});
const lead = (extra) => worker('lead', { parent: null, role: 'lead', state: 'editing', ...extra });

function office(workers, options) {
  const world = createWorld(options);
  const o = {
    world,
    ms: 0,
    sync: (initial = false) => world.sync(workers, {}, epoch + o.ms, initial),
    actors: (still = false) => world.floors(epoch + o.ms, o.ms / 1000, still)[0].actors,
    actor: (id) => o.actors().find((a) => a.id === id),
    event(w, state, tool, outcome, extra) {
      w.events = [...w.events, { at: epoch + o.ms, state, tool, outcome, ...extra }];
      w.at = epoch + o.ms;
    },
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

test('those who rest visit each other in the annex and never disturb anybody at work', () => {
  const crew = Array.from({ length: 9 }, (_, i) => worker(`w${i}`)),
    o = office([lead(), ...crew]);
  const seen = new Set(), stayed = new Set(crew.map(w => w.id));
  o.run(400, (actors) => {
    assert.equal(actors.find((a) => a.id === 'lead').walk, null);
    for (const a of actors) {
      if (a.id === 'lead') continue;
      if (o.ms > 240_000) continue; // Already a minute into the break at the start.
      assert.ok(a.walk.u > 432, `${a.id} went to the office`);
      if (a.walk.moving) stayed.delete(a.id);
      assert.notEqual(a.social?.with, 'lead');
      if (a.social?.role === 'guest' && a.social.kind !== 'chat' && a.social.kind !== 'chess') seen.add(a.social.kind);
    }
  });
  assert.ok(seen.size >= 3, [...seen].join());
  assert.ok(stayed.size > 0, 'some stay with their chosen activity throughout');
  assert.deepEqual(o.actors().map(a => a.id), ['lead']);
});

test('a visitor who gets work leaves at once, and one whose host leaves goes back to their place', () => {
  for (const called of ['guest', 'host']) {
    const crew = Array.from({ length: 7 }, (_, i) => worker(`w${i}`)),
      o = office([lead(), ...crew]);
    const guest = o.run(300, (actors) =>
      actors.map((a) => a.social?.role === 'guest' && !['chat', 'chess', 'wake', 'wave'].includes(a.social.kind) && { id: a.id, host: a.social.with, chill: a.chill }).find(Boolean));
    assert.ok(guest, 'no visit');
    crew.find((w) => w.id === (called === 'guest' ? guest.id : guest.host)).state = 'editing';
    o.sync();
    assert.equal(o.actor(guest.id).social, null);
    if (called === 'guest') {
      o.run(8);
      assert.equal(o.actor(guest.id).walk, null, 'still away from the desk');
    } else {
      o.run(12);
      assert.equal(o.actor(guest.id).chill, guest.chill);
      assert.equal(o.actor(guest.host).walk, null);
    }
  }
});

test('reactions follow new events only, and approval outranks them', () => {
  const w = lead({ state: 'thinking', events: [{ at: epoch - 100, state: 'running', tool: 'bash', outcome: 'failed' }] }),
    o = office([w]);
  const after = (...event) => {
    o.ms += 5_000;
    if (event.length) o.event(w, ...event);
    o.sync();
    return o.actor('lead').reaction;
  };
  assert.equal(o.actor('lead').reaction, '', 'history');
  assert.equal(after('running', 'bash', 'failed'), 'frustrated');
  assert.equal(after(), '', 'the same snapshot again');
  assert.equal(after('running', 'bash', 'ok'), 'success');
  assert.equal(after('running', 'bash', 'failed'), 'failed');
  assert.equal(after('running', 'bash', 'unknown'), '');
  assert.equal(after('checking', 'bash', 'tests-passed'), 'passed');
  assert.equal(after('thinking', '', 'ok', { cue: 'compact' }), 'compact');
  assert.equal(after('delegating', 'task', 'start'), '');
  w.events = [...w.events.slice(0, -1), { ...w.events.at(-1), cue: 'delegate' }];
  assert.equal(after(), 'delegating');
  w.approval = true;
  assert.equal(after('reading', 'read', 'ok'), 'approval');
  assert.equal(o.actors(true)[0].reaction, 'approval', 'with motion off');
  w.approval = false;
  w.state = 'offline';
  assert.equal(after('running', 'bash', 'failed'), '');
});

test('a lead celebrates only when everybody handed in finished work', () => {
  for (const [last, joy] of [['finished', true], ['stopped', false]]) {
    const kids = ['a', 'b'].map((id) => worker(id, { state: 'editing' })),
      o = office([lead(), ...kids]);
    const cheers = (seconds) => o.run(seconds, (actors) => actors.find((a) => a.social?.kind === 'celebrate')?.id);
    const end = (kid, state) => {
      kid.state = state;
      o.event(kid, state, '', state);
      o.sync();
    };
    end(kids[0], 'finished');
    assert.equal(cheers(25), undefined, 'one is still at work');
    end(kids[1], last);
    assert.equal(cheers(25), joy ? 'lead' : undefined);
    o.run(4);
    assert.equal(cheers(25), undefined, 'once is enough');
  }
});

test('holding the elevator does not make anyone late', () => {
  const arrive = (n) => {
    const o = office(Array.from({ length: n }, (_, i) => lead({ id: `x${i}`, name: `x${i}` })), { live: true });
    let held = false, last, seated;
    o.run(12, (actors) => {
      const a = actors.find((q) => q.id === 'x0');
      if (!a) return;
      held ||= a.social?.kind === 'door';
      if (a.walk) last = o.ms;
      else seated ??= o.ms;
    });
    assert.ok(seated >= last, 'got up again');
    return { held, seated };
  };
  const alone = arrive(1),
    pair = arrive(2);
  assert.deepEqual([alone.held, pair.held], [false, true]);
  assert.ok(pair.seated <= alone.seated + 50, `${pair.seated} instead of ${alone.seated}`);
});

test('pausing ends visits and changes of posture, and nothing resumes later', () => {
  const o = office([lead(), ...Array.from({ length: 6 }, (_, i) => worker(`w${i}`))]);
  const visiting = (actors) => actors.some((a) => a.social?.role === 'guest' && !['chat', 'chess'].includes(a.social.kind));
  assert.ok(o.run(200, visiting));
  for (const still of [true, false])
    for (const a of o.actors(still)) {
      assert.equal(a.motion, undefined);
      assert.ok(a.id === 'lead' ? !a.walk : !a.walk.moving);
      if (still) assert.equal(a.social, null);
    }
  assert.ok(!visiting(o.actors()));
});

test('bonds grow with distinct evidence, not with repeated snapshots', () => {
  const bonds = createBonds(),
    a = { id: 'a', parent: null },
    b = { id: 'b', parent: null };
  const mail = [{ at: 1, from: 'a', to: 'b' }],
    edits = [{ at: 1, key: 'k' }];
  for (let i = 0; i < 5; i++) {
    bonds.learn({ id: 'a', mail, edits });
    bonds.learn({ id: 'b', edits });
  }
  assert.equal(bonds.between(a, b), 2);
  assert.equal(bonds.between(b, a), 2);
  assert.ok(bonds.between({ ...a, legacy: { friends: ['c'] } }, { id: 'c' }) > bonds.between(a, b));
});
