import test from 'node:test';
import assert from 'node:assert/strict';
import { covered, outlook } from '../web/scene/city.js';
import { catBox, construction, moonPhase, story, workingLate } from '../web/scene/stories.js';

const W = 1600, H = 900;
const calm = { left: -60, width: 1036, height: 480 }, crowd = { left: -240, width: 1216, height: 570 };
const looking = (x, y, w, bounds = calm) => {
  const s = W / w;
  return covered({ W, H, s, ox: W / 2 - x * s, oy: H / 2 - y * s, bounds });
};

test('the city is skipped only while the room fills the whole picture', () => {
  assert.equal(looking(400, 260, 240), true, 'between the desks');
  assert.equal(looking(458, 240, 1036), false, 'the whole room');
  // Each of these puts one corner of the picture just outside the office.
  assert.equal(looking(150, 240, 240), false, 'the tatami corner has no full-height wall');
  assert.equal(looking(334, 70, 240), false, 'above both walls');
  assert.equal(looking(560, 170, 240), false, 'above the east wall');
  assert.equal(looking(700, 290, 205), false, 'beside the server room');
  assert.equal(looking(414, 420, 205), false, 'below the front corner');
  // A crowd extends the floor down and to the left, never to the right.
  assert.equal(looking(200, 400, 205), false);
  assert.equal(looking(200, 400, 205, crowd), true);
  assert.equal(looking(620, 390, 205, crowd), false);
});

test('rare sights wait for the right sky, whatever the clock says', () => {
  const night = { day: 0, night: 1, east: false }, dawn = { day: 0, night: 0, east: true }, dusk = { ...dawn, east: false };
  const seen = (name, light, foul) => {
    let n = 0;
    for (let t = 0; t < 12000; t++) if (story(name, t, { light, foul }) !== null) n++;
    return n;
  };
  assert.ok(seen('meteors', night, 0) > 0);
  assert.equal(seen('meteors', night, 1), 0);
  assert.equal(seen('meteors', dawn, 0), 0);
  assert.ok(seen('balloon', dawn, 0) > 0);
  assert.equal(seen('balloon', dusk, 0), 0);
  assert.ok(seen('flock', dusk, 0) > 0);
  assert.equal(seen('flock', dawn, 0), 0);
  for (const name of ['party', 'satellite']) assert.ok(seen(name, night, 0) < 1200, `${name} stays rare`);
  assert.equal(catBox(0), null, 'nothing rare greets a new visitor');
});

test('calendar scenes hold still between paints and stay within bounds', () => {
  const day = 86400000, start = 56 * day * 370;
  let last = 0;
  for (let i = 0; i < 56; i++) {
    const done = construction(start + i * day);
    assert.ok(done >= last && done <= 1);
    last = done;
  }
  assert.equal(last, 1);
  assert.ok(construction(start + 21 * day) < 0.6, 'the tower takes weeks');
  assert.ok(Math.abs(moonPhase(Date.UTC(2024, 3, 8, 18, 21)) - 0.5) > 0.47, 'new moon at the 2024 eclipse');
  assert.ok(Math.abs(moonPhase(Date.UTC(2025, 2, 14, 6, 55)) - 0.5) < 0.03, 'full moon at the 2025 eclipse');
  assert.ok(moonPhase(0) >= 0 && moonPhase(0) < 1);
  assert.ok(workingLate(0) > workingLate(900) && workingLate(2000) === workingLate(3000));
});

test('chosen weather reaches the rooftop and clear skies hide nothing', () => {
  const clear = outlook(100, 'clear');
  assert.equal(clear.foul, 0);
  assert.equal(clear.wet, false);
  for (const kind of ['rain', 'storm', 'snow']) assert.equal(outlook(100, kind)[kind], 1);
  assert.ok(outlook(100, 'storm').wet && !outlook(100, 'snow').wet);
});
