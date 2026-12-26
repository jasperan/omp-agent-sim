import test from 'node:test';
import assert from 'node:assert/strict';
import { choose, vacancies } from '../web/crew/breaks.js';
import { chillSpot } from '../web/scene/chill.js';

const person = (hash, pastime = 'any', personality = 0) => ({ hash, actor: { pastime, personality } });
const upTo = (n) => new Set(Array.from({ length: n }, (_, i) => i));

test('a favorite is taken as long as one is free, before any habit', () => {
  for (const kind of ['arcade', 'nap', 'coffee', 'book', 'train', 'sofa']) {
    const taken = new Set();
    for (let i = 0; i < 2; i++) {
      const slot = choose(person(i * 7919, kind, 4), taken);
      assert.equal(chillSpot(slot).kind, kind);
      taken.add(slot);
    }
    for (const slot of vacancies(taken, kind)) taken.add(slot);
    const other = choose(person(5, kind), taken);
    assert.ok(!taken.has(other) && other < 16, `${kind}: ${other}`);
  }
  assert.equal(chillSpot(choose(person(3, 'any', 4), new Set())).kind, 'book');
});

test('nobody shares a place, and the annex grows only when it is full', () => {
  const taken = new Set();
  for (let n = 0; n < 80; n++) {
    const slot = choose(person(Math.imul(n, 2654435761) >>> 0, n % 3 ? 'any' : 'nap', n % 6), taken);
    assert.ok(!taken.has(slot));
    assert.ok(slot < Math.max(16, n + 1), `${slot} for visitor ${n}`);
    taken.add(slot);
  }
  const gap = upTo(40);
  gap.delete(9);
  assert.equal(choose(person(12345), gap), 9);
});
