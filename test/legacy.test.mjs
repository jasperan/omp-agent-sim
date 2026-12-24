import test from 'node:test';
import assert from 'node:assert/strict';
import { createLegacy } from '../legacy.js';
import { anniversary, dayLength, dayOf } from '../legacy-book.js';

const now = 1_800_000_000_000;
const use = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
function storage() {
  const items = new Map();
  use('localStorage', { getItem: (key) => items.get(key) ?? null, setItem: (key, text) => items.set(key, text) });
  use('location', { pathname: '/office/' });
  return items;
}
const seeds = { Lead: 11, Ada: 12, Bea: 13 };
const worker = (id, name, extra) => ({
  id, name, project: 'grove', role: 'agent', parent: null, state: 'editing', at: now, events: [], ...extra,
});
// Actors carry the OMP name; the workers handed to the legacy go by nickname.
function sync(legacy, workers, extra = {}) {
  const actors = workers.map((w, i) => ({
    ...w, seed: seeds[w.name], nickname: `Nick ${w.name}`, seat: i, visits: 0,
    look: 1, outfit: 2, garment: 0, accessory: 0, pastime: 'any', ...w.actor,
  }));
  legacy.update({
    workers: workers.map((w) => ({ ...w, name: `Nick ${w.name}` })), actors,
    memory: {}, online: true, demo: false, replay: false, now, ...extra,
  });
}
const crew = (n, extra) => [worker('lead', 'Lead'), worker(`ada-${n}`, 'Ada', { parent: 'lead', ...extra })];
const rows = (items) => JSON.parse([...items.values()][0] ?? '{"residents":[]}').residents;

test('three separate shared shifts make lunch companions, repeated snapshots and reloads do not', () => {
  storage();
  let legacy = createLegacy();
  for (let i = 0; i < 5; i++) sync(legacy, crew(1));
  legacy = createLegacy();
  sync(legacy, crew(1));
  sync(legacy, crew(2));
  assert.deepEqual(legacy.get('lead').friends, []);
  sync(legacy, crew(3));
  assert.deepEqual(legacy.get('lead').friends, ['ada-3']);
  assert.deepEqual(legacy.get('ada-3').friends, ['lead']);
  legacy = createLegacy();
  sync(legacy, crew(3));
  assert.deepEqual(legacy.get('lead').friends, ['ada-3']);
});

test('two open tabs count the same shifts once', () => {
  const items = storage();
  const tabs = [createLegacy(), createLegacy()];
  for (let n = 1; n < 3; n++) for (const tab of tabs) sync(tab, crew(n));
  const lead = rows(items).find((row) => row.alias === 'Nick Lead');
  assert.equal(Object.values(lead.mates)[0].n, 2);
});

test('a trophy needs a confirmed test pass, not just a successful command', () => {
  storage();
  const legacy = createLegacy();
  const event = (outcome) => [{ at: now, tool: 'bash', state: 'checking', outcome }];
  sync(legacy, [worker('a', 'Ada', { events: event('ok') })]);
  assert.equal(legacy.get('a').trophy, false);
  sync(legacy, [worker('a', 'Ada', { events: event('tests-passed') })]);
  assert.equal(legacy.get('a').trophy, true);
});

test('replay and demo leave the real book alone, and offline snapshots add nothing', () => {
  const items = storage();
  const legacy = createLegacy();
  sync(legacy, crew(1), { replay: true });
  assert.deepEqual(legacy.get('lead').friends, []);
  sync(legacy, crew(1), { online: false });
  sync(legacy, [worker('demo-a', 'Ada')], { demo: true });
  assert.equal(items.size, 0);
  assert.equal(legacy.get('demo-a').days, 1);
  // The first live snapshot may still come with the actors of the demo.
  sync(legacy, [worker('demo-a', 'Ada')]);
  assert.equal(items.size, 0);
});

test('nothing of a session but nicknames, projects, looks and counts is stored', () => {
  const items = storage();
  const secret = { intent: 'secret', tool: 'secret', events: [{ at: now, intent: 'secret', outcome: 'ok' }] };
  sync(createLegacy(), [
    worker('id-secret', 'Ada', {
      ...secret, edits: [{ at: now, name: 'secret', key: 'secret' }],
      actor: { lookExtras: { bag: 2, mug: 4, note: 'secret' } },
    }),
  ], { memory: { grove: { completed: 1, passed: 0, tasks: 0, days: [], visits: { Ada: 1, secret: 2 } } } });
  assert.equal(rows(items).length, 1);
  assert.deepEqual(rows(items)[0].worn[0].extras, { bag: 2 });
  assert.doesNotMatch([...items.values()].join() + [...items.keys()].join(), /secret|"Ada"|\/office/);
});

test('days away, wardrobe changes and damaged storage', () => {
  const items = storage();
  sync(createLegacy(), [worker('a', 'Ada')]);
  const later = now + 9 * dayLength,
    legacy = createLegacy();
  sync(legacy, [worker('b', 'Ada', { at: later, actor: { outfit: 5 } })], { now: later });
  assert.equal(legacy.get('b').back, 9);
  assert.equal(legacy.get('b').days, 2);
  assert.equal(legacy.get('b').pins, 1);
  // Trying things on keeps only the last outfit of the day.
  legacy.wear('b', { bag: 1 }, later);
  legacy.wear('b', { bag: 2 }, later);
  assert.deepEqual(rows(items)[0].worn.map((o) => [o.outfit, o.extras.bag]), [[2, undefined], [5, 2]]);

  const [key] = items.keys();
  for (const text of ['{', 'null', '{"version":1,"residents":[{"key":"c","alias":"x","first":1,"last":2,"worn":[{"look":99}]},null]}']) {
    items.set(key, text);
    const fresh = createLegacy();
    sync(fresh, [worker('a', 'Ada')]);
    assert.equal(fresh.get('a').days, 1);
  }
});

test('a desk keeps the mementos of whoever left it, on the shared floor only', () => {
  storage();
  sync(createLegacy(), [worker('a', 'Ada', { events: [{ at: now, outcome: 'tests-passed' }] })]);
  const legacy = createLegacy();
  sync(legacy, [], { online: false });
  const drawn = (index, opts) => {
    let n = 0;
    legacy.desk({ fillRect: () => n++ }, index, undefined, 0, opts);
    return n;
  };
  assert.ok(drawn(0) > 0);
  assert.equal(drawn(1), 0);
  assert.equal(drawn(0, { project: 'grove' }), 0);
  sync(legacy, [], { replay: true });
  assert.equal(drawn(0), 0);
});

test('anniversaries are calendar dates', () => {
  const day = (text) => dayOf(Date.parse(text));
  assert.equal(anniversary(day('2024-02-29'), day('2025-03-01')), '1 year');
  assert.equal(anniversary(day('2024-02-29'), day('2028-02-29')), '4 years');
  assert.equal(anniversary(day('2026-01-01'), day('2026-01-31')), '30 days');
  assert.equal(anniversary(day('2026-01-01'), day('2026-01-01')), '');
});
