import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

let items;
const use = (value) => Object.defineProperty(globalThis, 'localStorage', { value, configurable: true, writable: true });
beforeEach(() => {
  items = new Map();
  use({ getItem: (key) => items.get(key) ?? null, setItem: (key, text) => items.set(key, text) });
});
let loads = 0;
// A fresh copy of the module is a reloaded page.
const open = () => import(`../web/crew/outfits.js?${++loads}`);
const profile = (id, name, project = 'grove') => ({ id, key: JSON.stringify([project, name]), outfit: 3, garment: 1 });

test('extras return to the same regular in another session, and no session is stored', async () => {
  const page = await open();
  page.attire(profile('session-one', 'Ada'));
  assert.equal(page.wear('session-one', { bag: 3, glasses: 99, mug: '1', seat: 2 }), true);
  assert.equal(page.extrasFor('session-one').bag, 3);

  const later = await open();
  const { lookExtras } = later.attire(profile('session-two', 'Ada'));
  assert.deepEqual([lookExtras.bag, lookExtras.glasses, lookExtras.mug], [3, 0, 0]);
  assert.equal(later.attire(profile('session-three', 'Bo')).lookExtras.bag, 0);
  assert.doesNotMatch([...items.values()].join(), /session-/);
});

test('demo clothes stay in the demo, and a replay cannot take over a live session', async () => {
  const page = await open();
  page.attire(profile('demo-ada', 'Ada'));
  page.wear('demo-ada', { bag: 1 });
  assert.equal(page.attire(profile('live', 'Ada')).lookExtras.bag, 0);

  page.attire(profile('live', 'Somebody else'), true);
  page.wear('live', { bag: 2 });
  assert.equal(page.attire(profile('next', 'Ada')).lookExtras.bag, 2);

  page.attire(profile('recorded', 'Cy'), true);
  assert.equal(page.closet('recorded'), null);
  assert.equal(page.wear('recorded', { bag: 2 }), false);
});

test('a code carries the whole look and rejects typing mistakes', async () => {
  const { encode, decode } = await open();
  const traits = { look: 17, outfit: 16, garment: 5, accessory: 7, decor: 5 },
    extras = { layer: 5, bag: 3, headphones: 5, glasses: 6, badge: 3, patch: 6, mug: 5, plant: 5, chair: 4, special: 6 };
  const code = encode({ ...traits, ...extras, seat: 4, name: 'Ada', id: 'secret' });
  assert.deepEqual(decode(` ${code.toLowerCase().replaceAll('-', ' ')} `), { traits, extras });
  const swapped = code.slice(0, 4) + code[5] + code[4] + code.slice(6);
  for (const wrong of ['', 'AH1', code.slice(0, -1), code + '0', swapped, code.replace('AH1', 'AH2'), code.slice(0, -1) + (code.endsWith('0') ? '1' : '0')])
    assert.equal(decode(wrong), null, wrong);
});

test('commemorative outfits need recorded milestones and stay earned', async () => {
  const page = await open();
  page.attire(profile('a', 'Ada'));
  assert.equal(page.wear('a', { special: 1, bag: 2 }), false);
  assert.deepEqual([page.extrasFor('a').special, page.extrasFor('a').bag], [0, 2]);

  const memory = { grove: { completed: 0, passed: 25, peak: 1, days: [], visits: { Ada: 5, Bo: 50 } } };
  assert.deepEqual(page.earn('a', memory), [1, 3]);
  assert.deepEqual(page.earn('a', memory), []);
  assert.equal(page.wear('a', { special: 3 }), true);

  const later = await open();
  assert.equal(later.attire(profile('b', 'Ada')).lookExtras.special, 3);
  assert.deepEqual(later.earn('b', {}), []);
  assert.equal(later.wear('b', { special: 1 }), true);
  later.attire(profile('c', 'constructor', 'toString'));
  assert.deepEqual(later.earn('c', {}), []);
});

test('a uniform covers one project, spares those who opt out and gives clothes back', async () => {
  const page = await open();
  const ada = profile('a', 'Ada'), bo = profile('b', 'Bo'), cy = profile('c', 'Cy', 'harbor');
  for (const p of [ada, bo, cy]) page.attire(p);
  page.wear('b', { patch: 2, bag: 1 });
  page.setUniform('a', { outfit: 9, garment: 4, patch: 6 });
  const dressed = page.attire(bo);
  assert.deepEqual([dressed.outfit, dressed.garment, dressed.lookExtras.patch, dressed.lookExtras.bag], [9, 4, 6, 1]);
  assert.equal(page.attire(cy).outfit, 3);
  page.goCasual('b', true);
  assert.equal(page.attire(bo).lookExtras.patch, 2);
  page.goCasual('b', false);
  page.setUniform('a', null);
  assert.deepEqual([page.attire(bo).outfit, page.attire(bo).lookExtras.patch], [3, 2]);
});

test('damaged or refused storage never loses the clothes on screen', async () => {
  items.set('after-hours:outfits', JSON.stringify({ rows: [null, 7, { key: '["grove","Ada"]', bag: -1, mug: 2, earned: 'all' }], teams: [{ project: 'grove', outfit: 99 }], presets: ['junk', 4] }));
  const page = await open();
  const { outfit, lookExtras } = page.attire(profile('a', 'Ada'));
  assert.deepEqual([outfit, lookExtras.bag, lookExtras.mug], [3, 0, 2]);
  assert.deepEqual(page.closet('a').presets, []);

  use({ getItem: (key) => items.get(key) ?? null, setItem() { throw new Error('full'); } });
  page.wear('a', { bag: 1 });
  page.wear('a', { chair: 2 });
  assert.deepEqual([page.extrasFor('a').bag, page.extrasFor('a').chair], [1, 2]);
});

test('two tabs keep each other’s changes', async () => {
  const one = await open(), two = await open();
  one.attire(profile('a', 'Ada'));
  two.attire(profile('b', 'Bo'));
  one.wear('a', { bag: 1 });
  two.wear('b', { bag: 2 });
  one.wear('a', { mug: 3 });
  const later = await open();
  assert.equal(later.attire(profile('a', 'Ada')).lookExtras.mug, 3);
  assert.equal(later.attire(profile('b', 'Bo')).lookExtras.bag, 2);
});
