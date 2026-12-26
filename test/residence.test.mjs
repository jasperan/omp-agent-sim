import test from 'node:test';
import assert from 'node:assert/strict';
import { createResidence } from '../web/crew/residence.js';

const now = 1_800_000_000_000;
const id = (n) => n.toString(16).padStart(16, '0');
const worker = (n, extra) => ({
  id: id(n),
  name: `Worker ${n}`,
  project: 'grove',
  role: 'agent',
  parent: null,
  state: 'editing',
  at: now,
  events: [],
  ...extra,
});
const use = (name, value) =>
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
const visit = (pathname) => use('location', { pathname });
function storage() {
  const box = { items: new Map(), writes: 0, full: false };
  use('localStorage', {
    getItem: (key) => box.items.get(key) ?? null,
    setItem(key, text) {
      if (box.full) throw new Error('quota');
      box.writes++;
      box.items.set(key, text);
    },
  });
  visit('/');
  return box;
}
const restoredIds = (workers = []) =>
  createResidence()
    .restore(workers)
    .filter((w) => w.absent)
    .map((w) => w.id);

test('workers who are gone after a reload follow the real ones', () => {
  storage();
  createResidence().remember([
    worker(1, { at: now - 10 }),
    worker(2, { state: 'finished', parent: id(1), role: 'coder' }),
    worker(3, { state: 'stopped', at: now - 20 }),
    worker(4),
  ]);
  const real = worker(4, { state: 'reading' });
  const all = createResidence().restore([real]);
  assert.equal(all[0], real);
  assert.deepEqual(all.slice(1), [
    { id: id(2), name: 'Worker 2', project: 'grove', role: 'coder', parent: id(1), at: now, state: 'finished', absent: true, events: [] },
    { id: id(1), name: 'Worker 1', project: 'grove', role: 'agent', parent: null, at: now - 10, state: 'quiet', absent: true, events: [] },
    { id: id(3), name: 'Worker 3', project: 'grove', role: 'agent', parent: null, at: now - 20, state: 'stopped', absent: true, events: [] },
  ]);
});

test('neither activity nor the address is saved', () => {
  const box = storage();
  const key = 'c0ffee'.repeat(8);
  visit(`/open/${key}/`);
  createResidence().remember([
    worker(1, {
      tool: 'bash',
      intent: 'SECRET',
      events: [{ at: now, tool: 'bash', intent: 'SECRET' }],
      openTools: [{ tool: 'bash', intent: 'SECRET' }],
      checklist: { items: [{ text: 'SECRET' }] },
      edits: [{ name: 'SECRET' }],
      mail: [{ from: 'SECRET' }],
      report: { text: 'SECRET' },
    }),
  ]);
  const [[store, text]] = box.items;
  assert.ok(!store.includes(key) && !store.includes('/'));
  assert.deepEqual(Object.keys(JSON.parse(text)[0]).sort(), ['at', 'id', 'name', 'parent', 'project', 'role', 'state']);
  assert.ok(!text.includes('SECRET'));
});

test('each shared address has its own residents', () => {
  storage();
  visit('/open/one/');
  createResidence().remember([worker(1)]);
  visit('/open/two/');
  assert.deepEqual(restoredIds(), []);
  visit('/open/one/index.html');
  assert.deepEqual(restoredIds(), [id(1)]);
});

test('ordinary activity is not written, but the last time seen is', () => {
  const box = storage();
  const residence = createResidence();
  residence.remember([worker(1)]);
  assert.equal(box.writes, 1);
  residence.remember([worker(1, { state: 'reading', at: now + 5_000 })]);
  residence.remember([worker(1, { state: 'quiet', at: now + 9_000 })]);
  assert.equal(box.writes, 1);
  residence.remember([]);
  residence.remember([]);
  assert.equal(box.writes, 2);
  assert.equal(createResidence().restore([])[0].at, now + 9_000);
  createResidence().remember([worker(1, { at: now + 9_000 })]);
  assert.equal(box.writes, 2);
});

test('a role, an ending or a minute of work is written', () => {
  const box = storage();
  const residence = createResidence();
  residence.remember([worker(1)]);
  residence.remember([worker(1, { role: 'coder' })]);
  residence.remember([worker(1, { role: 'coder', at: now + 60_000 })]);
  residence.remember([worker(1, { role: 'coder', at: now + 60_001, state: 'finished' })]);
  assert.equal(box.writes, 4);
  assert.equal(createResidence().restore([])[0].state, 'finished');
});

test('damaged storage never invents a worker', () => {
  const box = storage();
  createResidence().remember([worker(1)]);
  const [store] = box.items.keys();
  const [good] = JSON.parse(box.items.get(store));
  const bad = [
    null,
    5,
    [],
    {},
    { ...good, id: 'demo-grove-Ada' },
    { ...good, id: 1234567890123456 },
    { ...good, id: id(2), name: '' },
    { ...good, id: id(2), project: { name: 'grove' } },
    { ...good, id: id(2), role: 'ghost' },
    { ...good, id: id(2), parent: id(2) },
    { ...good, id: id(2), parent: undefined },
    { ...good, id: id(2), at: 'today' },
    { ...good, id: id(2), at: Number.MAX_SAFE_INTEGER },
    { ...good, id: id(2), state: 'editing' },
  ];
  for (const text of ['{', 'null', '{}', '"x"', JSON.stringify(bad)]) {
    box.items.set(store, text);
    assert.deepEqual(restoredIds(), [], text);
  }
  box.items.set(store, JSON.stringify([...bad, good, good]));
  assert.deepEqual(restoredIds(), [id(1)]);
});

test('two tabs keep the workers each of them saw', () => {
  storage();
  const one = createResidence(),
    two = createResidence();
  one.remember([worker(1)]);
  two.remember([worker(2)]);
  one.remember([worker(1), worker(3)]);
  assert.deepEqual(restoredIds().sort(), [id(1), id(2), id(3)]);
});

test('long-running crews retain their earliest workers across reloads', () => {
  storage();
  const residence = createResidence();
  const lead = worker(1);
  for (let n = 2; n <= 251; n++) residence.remember([lead, worker(n)]);
  const kept = new Set(restoredIds());
  assert.equal(kept.size, 251);
  assert.ok(kept.has(id(1)) && kept.has(id(251)) && kept.has(id(2)));
});

test('what storage refuses lasts for the page and is saved once there is room', () => {
  const box = storage();
  const residence = createResidence();
  box.full = true;
  residence.remember([worker(1)]);
  residence.remember([]);
  assert.deepEqual(residence.restore([]).map((w) => w.id), [id(1)]);
  assert.deepEqual(restoredIds(), []);
  box.full = false;
  residence.remember([worker(2)]);
  assert.deepEqual(restoredIds().sort(), [id(1), id(2)]);
});

test('blocked storage is harmless', () => {
  storage();
  Object.defineProperty(globalThis, 'localStorage', {
    get() {
      throw new Error('blocked');
    },
    configurable: true,
  });
  const residence = createResidence();
  residence.remember([worker(1)]);
  assert.deepEqual(residence.restore([]).map((w) => w.id), [id(1)]);
});
