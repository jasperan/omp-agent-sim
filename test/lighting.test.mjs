import test from 'node:test';
import assert from 'node:assert/strict';
import { clarity, mood, snowDepth, strength } from '../web/scene/atmosphere.js';
import { createScreens, updateScreens } from '../web/scene/lighting.js';

test('the room tint has no jump at midnight or anywhere else in the day', () => {
  for (let minute = 0; minute < 24 * 60; minute++) {
    const a = mood(minute / 60),
      b = mood(((minute + 1) % 1440) / 60);
    for (const key of ['tint', 'beam', 'sky', 'haze'])
      a[key].forEach((v, i) => {
        assert.ok(v >= 0 && v <= 255, `${key} at minute ${minute}`);
        assert.ok(Math.abs(v - b[key][i]) < 3, `${key} jumps at minute ${minute}`);
      });
  }
});

test('changing weather keeps the storm before the rainbow and melts snow gradually', () => {
  // studio.js draws a rainbow in the first 50 s of the slot at 1200 s, every 7200 s.
  for (const cycle of [0, 7200]) {
    assert.equal(strength('storm', cycle + 1050, 'auto'), 1);
    assert.equal(clarity(cycle + 1200, 'auto'), 1);
  }
  assert.equal(snowDepth(1799, 'auto'), 4);
  assert.equal(snowDepth(1801, 'auto'), 4);
  assert.equal(snowDepth(2010, 'auto'), 0);
  for (const kind of ['fog', 'wind', 'heat']) {
    assert.equal(strength(kind, 0, kind), 1);
    assert.equal(strength(kind, 0, 'clear'), 0);
  }
});

test('only reserved extra desks are lit, even when a visitor shares a seat number', () => {
  const screens = createScreens();
  const visitor = { seat: 6, state: 'quiet', hasDesk: false };
  const working = { seat: 6, state: 'editing', hasDesk: true };
  updateScreens(screens, [working, visitor], 0, true);
  assert.equal(screens.level[6], 1);
  updateScreens(screens, [visitor, { ...working, seat: 9 }], 1, false);
  assert.equal(screens.level[6], 0);
  assert.equal(screens.level[9], 1);
  updateScreens(screens, [visitor], 2, false);
  assert.equal(screens.level[9], undefined);
});

test('monitors light independently, dim after their owner leaves and stay dark for resting crew', () => {
  const busy = { seat: 0, state: 'editing' },
    resting = { seat: 1, state: 'quiet' },
    stuck = { seat: 2, state: 'waiting' };
  const screens = updateScreens(createScreens(), [busy, resting, stuck], 100, false);
  assert.deepEqual(screens.level, [1, 0, 1, 0, 0, 0]);
  assert.notEqual(screens.color[0], screens.color[2]);

  const gone = { ...busy, walk: {} };
  updateScreens(screens, [gone, resting, stuck], 101, false);
  assert.ok(screens.level[0] > 0 && screens.level[0] < 1);
  assert.equal(screens.level[2], 1);

  // Reduced motion and a replay seek show the settled state at once.
  updateScreens(screens, [gone, resting, stuck], 101, true);
  assert.equal(screens.level[0], 0);
  updateScreens(screens, [busy], 5, false);
  assert.deepEqual(screens.level, [1, 0, 0, 0, 0, 0]);
});
