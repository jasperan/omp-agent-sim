import test from 'node:test';
import assert from 'node:assert/strict';
import { almanac, dayLimit } from '../web/panels/almanac.js';
import { nickname } from '../web/crew/names.js';
import { hash } from '../web/crew/profiles.js';

function storage(items) {
  Object.defineProperty(globalThis, 'localStorage', {
    value: { getItem: (key) => items[key] ?? null },
    configurable: true,
    writable: true,
  });
}
const project = (extra) => ({ completed: 0, passed: 0, peak: 0, tasks: 0, days: [], visits: {}, ...extra });

test('projects add up, share their dates and appear by latest activity', () => {
  storage({});
  const book = almanac({
    grove: project({ completed: 3, passed: 2, peak: 4, tasks: 5, days: ['2025-01-05', '2025-01-06'] }),
    // The demo and histories saved by older versions have neither tasks nor dates.
    attic: { completed: 1, passed: 1, peak: 0, visits: {} },
    tides: project({ completed: 2, peak: 6, tasks: 1, days: ['2024-12-31', '2025-01-06', '2025-01-07'] }),
  });
  assert.deepEqual(book, {
    completed: 6,
    passed: 3,
    peak: 6,
    tasks: 6,
    days: ['2024-12-31', '2025-01-05', '2025-01-06', '2025-01-07'],
    projects: ['tides', 'grove', 'attic'],
    guests: [],
  });
  assert.deepEqual(almanac({}), { completed: 0, passed: 0, peak: 0, tasks: 0, days: [], projects: [], guests: [] });
});

test('guests go by their nickname or stay anonymous, never by OMP name', () => {
  const row = (names, look) => ({ key: JSON.stringify(names), look });
  storage({
    'after-hours:regulars': JSON.stringify([
      row(['grove', 'SecretAudit'], 0),
      row(['tides', 'SecretAudit'], 0),
      row(['grove', 'Broken'], 99),
      null,
    ]),
    'after-hours:demo-regulars': JSON.stringify([row(['grove', 'Broken'], 3)]),
  });
  const memory = {
    grove: project({ visits: { Broken: 2, SecretAudit: 7, Stranger: 1 } }),
    tides: project({ visits: { SecretAudit: 4 } }),
  };
  const seed = (...names) => hash(JSON.stringify(names)),
    first = nickname(0, seed('grove', 'SecretAudit')),
    second = nickname(0, seed('tides', 'SecretAudit'), new Set([first]));
  assert.deepEqual(almanac(memory).guests, [
    { name: first, visits: 7, project: 'grove' },
    { name: second, visits: 4, project: 'tides' },
    { name: 'Visitor 1', visits: 2, project: 'grove' },
    { name: 'Visitor 2', visits: 1, project: 'grove' },
  ]);
  assert.equal(almanac(memory, { demo: true }).guests[2].name, nickname(3, seed('grove', 'Broken')));
  storage({ 'after-hours:regulars': '{damaged' });
  assert.equal(almanac(memory).guests[0].name, 'Visitor 1');
});

test('guests in the office keep the nickname shown there, and nobody else gets it', () => {
  const key = JSON.stringify(['grove', 'Ada']);
  storage({ 'after-hours:regulars': JSON.stringify([{ key, look: 0 }]) });
  const memory = { grove: project({ visits: { Ada: 9, Bo: 3 } }) },
    usual = nickname(0, hash(key));
  const names = (...crew) => almanac(memory, { crew }).guests.map((g) => g.name);
  // Bo arrived first and took the name Ada usually has.
  assert.deepEqual(names({ project: 'grove', name: 'Bo', nickname: usual }), [
    nickname(0, hash(key), new Set([usual])),
    usual,
  ]);
  assert.deepEqual(names({ project: 'grove', name: 'Ada', nickname: 'Elsewhere' }), ['Elsewhere', 'Visitor 1']);
});

test('long histories keep the latest dates and the most frequent guests', () => {
  storage({});
  const days = Array.from({ length: dayLimit }, (_, i) => new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10));
  const visits = Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`Agent${i}`, i + 1]));
  const book = almanac({ old: project({ days: ['2020-02-02'] }), grove: project({ days, visits }) });
  assert.deepEqual(book.days, days);
  assert.equal(book.guests[0].visits, 500);
  assert.ok(book.guests.length < 100);
});
