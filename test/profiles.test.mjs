import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../web/crew/world.js';
import { chillSpot } from '../web/scene/chill.js';

const now = 1_800_000_000_000;
const worker = (id, name, extra) => ({
  id,
  name,
  project: 'grove',
  role: 'agent',
  state: 'editing',
  at: now,
  events: [],
  ...extra,
});
function storage(saved = {}) {
  const items = new Map(Object.entries(saved));
  use({
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, text) => items.set(key, text),
    removeItem: (key) => items.delete(key),
  });
}
const use = (value) =>
  Object.defineProperty(globalThis, 'localStorage', { value, configurable: true, writable: true });
function open(...workers) {
  const world = createWorld();
  world.sync(workers, {}, now, true);
  return world;
}
const actor = (world, id, ms = 0) => world.floors(now + ms, ms / 1000, false)[0].actors.find((a) => a.id === id);
const chosen = { look: 17, outfit: 16, garment: 5, accessory: 7, decor: 5, monitors: 3, pastime: 'train', seat: 3 };

test('a regular is the same in a new session, a new role and after a reload', () => {
  storage();
  const world = open(worker('a', 'Ada'));
  assert.deepEqual(world.customize('a', chosen, now), chosen);
  assert.equal(actor(world, 'a').seat, 3);
  world.sync([worker('a', 'Ada', { role: 'coder' })], {}, now);
  assert.deepEqual(world.profile('a'), chosen);

  const later = open(worker('n', 'Newcomer'), worker('b', 'Ada', { role: 'reviewer', state: 'quiet' }));
  assert.deepEqual(later.profile('b'), chosen);
  const { look, outfit, garment, accessory, decor, monitors, pastime, seat } = actor(later, 'b');
  assert.deepEqual({ look, outfit, garment, accessory, decor, monitors, pastime, seat }, chosen);
});

test('namesakes stay apart and each gets their own profile back', () => {
  storage();
  const a = worker('a', 'Ada'),
    b = worker('b', 'Ada');
  const world = open(a, b);
  assert.notEqual(world.profile('a').look, world.profile('b').look);
  world.customize('b', { decor: 2, outfit: 0 }, now);
  world.customize('a', { decor: 3, outfit: 5 }, now);
  const later = open(b, a);
  for (const id of ['a', 'b']) assert.deepEqual(later.profile(id), world.profile(id));
});

test('a chosen desk is taken once its user rests, without pushing them out of their work', () => {
  storage();
  const a = worker('a', 'Ada'),
    b = worker('b', 'Bo');
  const world = open(a, b);
  const { seat } = actor(world, 'a');
  world.customize('b', { seat }, now);
  assert.equal(actor(world, 'a').seat, seat);
  assert.notEqual(actor(world, 'b').seat, seat);
  world.sync([b], {}, now);
  // They get up before their desk is taken.
  assert.equal(actor(world, 'a', 3_600).seat, seat);
  assert.notEqual(actor(world, 'b', 4_900).seat, seat);
  assert.equal(actor(world, 'b', 5_000).seat, seat);
  assert.notEqual(actor(world, 'a', 5_000).seat, seat);
});

test('invalid traits are ignored and strangers have no profile', () => {
  storage();
  const world = open(worker('a', 'Ada'));
  const before = world.profile('a');
  assert.deepEqual(world.customize('a', { look: 18, outfit: '1', garment: 6, accessory: 8, decor: -1, monitors: 4, pastime: 'golf', seat: 6 }, now), before);
  assert.equal(world.profile('x'), null);
  assert.equal(world.customize('x', { look: 1 }, now), null);
});

test('the demo and real workers never share a profile', () => {
  storage();
  open(worker('demo-grove-Ada', 'Ada')).customize('demo-grove-Ada', chosen, now);
  const live = open(worker('a', 'Ada'));
  assert.equal(live.profile('a').seat, -1);
  live.customize('a', { decor: 0 }, now);
  assert.deepEqual(open(worker('demo-grove-Ada', 'Ada')).profile('demo-grove-Ada'), chosen);
});

test('desks and looks saved by earlier versions carry over', () => {
  storage({ 'after-hours:favorites': JSON.stringify([['["grove","agent","Ada"]', [4, 2]], 'damaged']) });
  for (const id of ['a', 'b']) {
    const world = open(worker(id, 'Ada', { role: 'coder' }));
    const { look, outfit, seat } = actor(world, id);
    assert.deepEqual([look, outfit, seat], [2, 2, 4]);
    assert.equal(world.profile(id).seat, -1);
  }
});

test('damaged storage keeps what is readable', () => {
  const rows = [null, 5, { key: '["grove","Ada"]', look: 99, outfit: 3, seat: 'window' }];
  for (const text of ['{', 'null', '{}', JSON.stringify(rows)]) {
    storage({ 'after-hours:regulars': text });
    const { look, outfit, seat } = open(worker('a', 'Ada')).profile('a');
    assert.ok(look >= 0 && look < 18);
    assert.equal(outfit, text.startsWith('[') ? 3 : look);
    assert.equal(seat, -1);
  }
});

test('a customized regular is not forgotten among hundreds of visitors', () => {
  storage();
  open(worker('a', 'Ada')).customize('a', chosen, now);
  open(...Array.from({ length: 450 }, (_, i) => worker(`v${i}`, `Visitor ${i}`)));
  assert.deepEqual(open(worker('b', 'Ada')).profile('b'), chosen);
});

test('a new favorite is taken up at once, or not at all when none is free', () => {
  storage();
  const crew = Array.from({ length: 6 }, (_, i) => worker(`w${i}`, `Rest ${i}`, { state: 'quiet' })),
    world = open(...crew);
  // There are four beds.
  for (const { id } of crew) world.customize(id, { pastime: 'nap' }, now);
  const kinds = () => crew.map(({ id }) => chillSpot(actor(world, id, 20_000).chill).kind);
  assert.equal(kinds().filter((kind) => kind === 'nap').length, 4);
  assert.equal(new Set(crew.map(({ id }) => actor(world, id, 20_000).chill)).size, 6);
  world.customize('w0', { pastime: 'book' }, now + 20_000);
  assert.equal(actor(world, 'w0', 22_000).walk.moving, true);
  const there = actor(world, 'w0', 40_000);
  assert.deepEqual([there.action, there.walk.moving], ['book', false]);
});

// Runs last: what storage refuses is kept for as long as this module is loaded.
test('with storage blocked, choices last until the page closes', () => {
  const refuse = () => {
    throw new Error('blocked');
  };
  use({ getItem: refuse, setItem: refuse, removeItem: refuse });
  open(worker('a', 'Ada')).customize('a', chosen, now);
  assert.deepEqual(open(worker('b', 'Ada')).profile('b'), chosen);
});
