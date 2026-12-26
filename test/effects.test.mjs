import test from 'node:test';
import assert from 'node:assert/strict';
import { createStage, lengths } from '../web/scene/effects.js';

const epoch = 1_800_000_000_000;
const worker = (id, extra) => ({ id, parent: null, state: 'thinking', at: epoch, events: [], ...extra });
const passed = (at) => ({ at: epoch + at, outcome: 'passed' });

test('effects play one after the other, wait for whatever else is on show, and are dropped when late', () => {
  const stage = createStage(),
    a = worker('a'),
    b = worker('b'),
    late = worker('c');
  stage.note([a, b, late], epoch);
  a.report = passed(100);
  b.report = { at: epoch + 100, outcome: 'failed' };
  stage.note([a, b, late], epoch + 100);
  assert.equal(stage.at(epoch + 100, true), null, 'something else is playing');
  assert.equal(stage.at(epoch + 200).id, 'a');
  assert.equal(stage.at(epoch + 200 + lengths.passed - 1, true).id, 'a', 'a playing effect is not cut short');
  assert.deepEqual(stage.at(epoch + 200 + lengths.passed), { kind: 'failed', id: 'b', asked: epoch + 100, start: epoch + 200 + lengths.passed, k: 0 });
  late.report = passed(3000);
  stage.note([a, b, late], epoch + 3000);
  assert.equal(stage.at(epoch + 30_000), null);
  // The same result is not news a second time.
  stage.note([a, b, late], epoch + 30_100);
  assert.equal(stage.at(epoch + 30_100), null);
});

test('only new subagents with their lead in the room are sent a plane', () => {
  const planes = (first, next, reset = false) => {
    const stage = createStage();
    stage.note(first, epoch);
    stage.note(next, epoch + 1000, reset);
    return stage.at(epoch + 1000)?.id;
  };
  const lead = worker('lead'),
    child = worker('child', { parent: 'lead', at: epoch + 900 });
  assert.equal(planes([lead], [lead, child]), 'child');
  assert.equal(planes([], [lead, child], true), undefined, 'after a jump in a recording');
  assert.equal(planes([lead], [{ ...lead, absent: true }, child]), undefined);
  assert.equal(planes([lead], [lead, { ...child, at: epoch - 60_000 }]), undefined, 'an old session coming into view');
  assert.equal(planes([lead, child], [{ ...lead, state: 'offline' }, { ...child, state: 'offline' }]), undefined);
});

test('a lost connection is not taken for news about anybody', () => {
  const stage = createStage(),
    lead = worker('lead'),
    child = worker('child', { parent: 'lead', report: passed(-10) });
  stage.note([lead, child], epoch);
  stage.note([lead, { ...child, state: 'offline', report: undefined }], epoch + 1000);
  stage.note([lead, child], epoch + 2000);
  assert.equal(stage.at(epoch + 2000), null);
});
