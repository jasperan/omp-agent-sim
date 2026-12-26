import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRecap, recapTime } from '../web/panels/recap.js';
import { lengthOf, makeCartridge } from '../web/building/cartridge.js';
import { showcase } from '../web/demo.js';

const epoch = 1_800_000_000_000;
const worker = (events = [], extra) => ({
  id: 'a', name: 'a', project: 'p', parent: null, role: 'lead', state: 'thinking', at: epoch, events, ...extra,
});
const event = (at, outcome, extra) => ({ at: epoch + at, state: 'checking', tool: 'bash', intent: '', outcome, ...extra });

test('a long shift becomes fifteen seconds that never run backwards, and a cartridge can hold it', () => {
  const frames = Array.from({ length: 160 }, (_, s) => ({ at: epoch + s * 1000, workers: showcase(s, epoch + s * 1000).workers }));
  const { frames: shown, notes } = makeRecap(frames);
  assert.equal(shown[0].at, epoch);
  assert.equal(shown.at(-1).at - epoch, recapTime);
  assert.ok(notes.length > 1 && notes.length <= 5);
  assert.ok(notes.some(({ text }) => text === 'A failing test run was fixed'));
  const seen = new Map();
  shown.forEach((frame, i) => {
    assert.ok(!i || frame.at >= shown[i - 1].at);
    for (const w of frame.workers)
      for (const e of w.events) assert.ok(e.at <= frame.at, 'nothing is shown before it happens');
    for (const w of frame.workers) {
      const last = w.events.at(-1)?.at ?? 0;
      assert.ok(last >= (seen.get(w.id) ?? 0), 'nothing happens twice');
      seen.set(w.id, last);
    }
  });
  const cartridge = makeCartridge(shown, { mode: 'educational', title: 'End of shift', tags: ['recap'], notes });
  assert.equal(lengthOf(cartridge), recapTime);
  assert.equal(cartridge.notes.length, notes.length);
  // The recording itself stays as it was.
  assert.equal(frames[60].at, epoch + 60_000);
});

test('one moment is enough for a recap, and none makes no recap', () => {
  const failed = event(1000, 'failed', { cue: 'test-failed' });
  const at = (ms, events) => ({ at: epoch + ms, workers: [worker(events)] });
  assert.equal(makeRecap([at(0, [])]), undefined);
  assert.equal(makeRecap([at(0, []), at(2000, [failed])]), undefined, 'a failure alone is no highlight');
  const { frames, notes } = makeRecap([at(0, []), at(2000, [failed]), at(600_000, [failed, event(599_000, 'tests-passed')])]);
  assert.deepEqual(notes.map(({ text }) => text), ['A failing test run was fixed']);
  assert.ok(notes[0].at <= epoch + 1000);
  assert.equal(frames.at(-1).at, epoch + recapTime);
});
