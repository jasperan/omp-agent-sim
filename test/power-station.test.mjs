import test from 'node:test';
import assert from 'node:assert/strict';

const whole = (...n) => {
  for (const v of n) assert.ok(Number.isInteger(v), `painted at ${n.join(', ')}`);
};
const context = () => ({ fillRect: whole, translate: whole, drawImage() {}, scale() {}, rotate() {}, beginPath() {}, rect() {}, clip() {}, save() {}, restore() {},
  createRadialGradient: () => ({ addColorStop() {} }) });
globalThis.document = { createElement: () => ({ getContext: context }) };
await import('../web/scene/studio.js');
const { bays, drawStation, plots, running, station } = await import('../web/building/power-station.js');

const now = 1_800_000_000_000;
const usage = (ago, more) => ({ kind: 'usage', at: now - ago, model: 'opus', project: 'mail', input: 100, cache: 25, output: 10, ...more });

test('only replies of the last ten minutes turn a turbine, and nothing recorded leaves the plant dark', () => {
  const empty = station([], now);
  assert.deepEqual([running(empty), empty.battery, empty.turbines, empty.lines], [false, undefined, [], []]);
  const old = station([usage(11 * 60_000)], now);
  assert.equal(running(old), false);
  assert.equal(old.turbines[0].share, 0);
  const busy = station([usage(11 * 60_000, { cache: 100 }), usage(1000), usage(-1000, { model: 'later' })], now);
  assert.deepEqual([running(busy), busy.battery, busy.turbines.length], [true, 0.25, 1]);
});

test('the plant paints on whole pixels, empty or crowded, at any time and warning', () => {
  const crowd = Array.from({ length: 9 }, (_, i) => usage(i * 90_000, { model: `m${i}`, project: `p${i}`, output: i * 37 }));
  const full = station([...crowd, { kind: 'shorten', at: now, saved: 500 }], now);
  assert.deepEqual([full.turbines.length, full.lines.length, full.more], [bays, plots, 9 - plots]);
  for (const state of [station([], now), full]) for (const alarm of [undefined, 'ok', 'warn', 'over'])
    for (const t of [0, 0.37, 5.1, 91234.567]) drawStation(context(), state, alarm, t);
});
