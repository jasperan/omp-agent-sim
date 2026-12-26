import test from 'node:test';
import assert from 'node:assert/strict';
import { createCamera } from '../web/scene/camera.js';
import { fixtureAt } from '../web/scene/fixtures.js';
import { extent, seatAt } from '../web/scene/studio.js';

const { width, height, left } = extent(0);

const epoch = 1_800_000_000_000;

test('only the cabinet by the library opens the archive, not the arcade or nearby floor', () => {
  assert.deepEqual(fixtureAt(676, 237), { kind: 'archive' });
  assert.equal(fixtureAt(270, 92), undefined);
  assert.deepEqual(fixtureAt(695, 252), { kind: 'archive' });
  assert.equal(fixtureAt(695, 258), undefined);
});

// Just enough of a browser to run the camera. Drawing goes nowhere, except that
// each canvas remembers where the room was last placed on it, also by way of another canvas
// that is scaled down. State tiles are too small to count.
function context(canvas) {
  const paint = { addColorStop() {} };
  const own = {
    canvas,
    drawImage: (image, ...box) => {
      if (!(image.width > 100)) return;
      if (box.length < 8 || !image.placed) return void (canvas.placed = box);
      const [sx, sy, sw, sh, dx, dy, dw, dh] = box, [x, y, w, h] = image.placed;
      canvas.placed = [dx + ((x - sx) * dw) / sw, dy + ((y - sy) * dh) / sh, (w * dw) / sw, (h * dh) / sh];
    },
    fillText: (text) => canvas.text.push(text),
    measureText: (text) => ({ width: text.length * 7 }),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  };
  return new Proxy(own, { get: (target, key) => (key in target ? target[key] : () => paint) });
}
function createCanvas() {
  const canvas = { width: 0, height: 0, style: {}, text: [] };
  const ctx = context(canvas);
  canvas.getContext = () => ctx;
  return canvas;
}

function office(t, actors) {
  let clock = 1000;
  t.mock.method(performance, 'now', () => clock);
  const globals = {
    document: { createElement: createCanvas },
    devicePixelRatio: 1,
    requestAnimationFrame: () => 1,
    ResizeObserver: class {
      observe() {}
    },
  };
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  t.after(() => {
    for (const key of Object.keys(globals)) delete globalThis[key];
  });

  // The canvas shows the whole room at one canvas pixel per room pixel.
  const canvas = createCanvas(),
    heard = {},
    calls = [];
  Object.assign(canvas, {
    clientWidth: width,
    clientHeight: height,
    addEventListener: (type, listener) => (heard[type] = listener),
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
    setPointerCapture() {},
  });
  const note = (name) => (value) => calls.push([name, value]);
  const camera = createCamera(canvas, {
    onAgent: note('agent'),
    onFixture: note('fixture'),
    onManual: note('manual'),
  });
  const room = { actors, stats: {}, phase: 0 };
  return {
    camera,
    calls,
    // Returns where each frame put the room on the canvas: [x, y, width, height].
    // Without a scene time the camera moves but the room itself is never painted.
    play(options, frames = 1) {
      return Array.from({ length: frames }, () => {
        clock += 50;
        camera.draw(room, NaN, options);
        return canvas.placed;
      });
    },
    cue: (workers, initial) => camera.cue(workers, epoch, initial),
    text(options = {}) {
      canvas.text.length = 0;
      this.play(options);
      return canvas.text;
    },
    point(x, y, pointerType = 'mouse') {
      if (x == null) return heard.pointerleave();
      heard.pointermove({ pointerType, clientX: x - left, clientY: y });
    },
    click(x, y) {
      const e = { button: 0, pointerId: 1, pointerType: 'mouse', clientX: x - left, clientY: y };
      heard.pointerdown({ ...e, type: 'pointerdown' });
      heard.pointerup({ ...e, type: 'pointerup' });
    },
  };
}
const actor = (id, seat, walk = null) => ({
  id, seat, walk, nickname: id, look: 2, seed: 97, personality: 0, decor: 2, state: 'reading', action: '', events: [],
});
const worker = (events = []) => ({ id: 'a', parent: null, state: 'reading', at: epoch, events });
const call = { at: epoch, state: 'reading', tool: 'read', intent: '', outcome: 'start' };
const handout = { at: epoch, state: 'delegating', tool: 'task', intent: '', outcome: 'start' };

test('nameplates follow only the frontmost body, not selection, a desk, a touch or an old pointer hit', t => {
  const [x, y] = seatAt(1);
  const a = actor('Willow', 1), b = actor('Spruce', 3);
  b.approval = true;
  const o = office(t, [a, b]);
  const names = () => o.text({ selected: a.id }).filter(x => x === a.id || x === b.id);
  assert.deepEqual(names(), []);
  o.point(x, y - 10, 'touch');
  assert.deepEqual(names(), []);
  o.point(x, y - 10);
  assert.deepEqual(names(), [a.id]);
  b.walk = { x, y: y + 12, moving: true };
  assert.deepEqual(names(), [b.id]);
  b.walk.x += 120;
  assert.deepEqual(names(), [a.id]);
  o.point(x + 40, y - 20);
  assert.deepEqual(names(), []);
  o.point(b.walk.x, y - 10);
  assert.deepEqual(names(), [b.id]);
  o.point(null);
  assert.deepEqual(names(), []);
});

test('the aquarium never moves, even with following on', (t) => {
  const o = office(t, [actor('a', 1)]);
  const options = { screen: 'aquarium', cinematic: true };
  const [first] = o.play(options);
  o.cue([worker()], true);
  o.cue([worker([call, handout])]);
  for (const frame of o.play(options, 300)) assert.deepEqual(frame, first);
});

test('the screensaver drifts toward a tool call and stops at the first touch', (t) => {
  const o = office(t, [actor('a', 1)]);
  const options = { screen: 'cinema' };
  const [first] = o.play(options);
  o.cue([worker()], true);
  o.cue([worker([call])]);
  const widths = o.play(options, 80).map(([, , w]) => (width * width) / w);
  assert.equal(first[2], width);
  assert.ok(widths.at(-1) < 760, 'moves in');
  for (let i = 1; i < widths.length; i++) assert.ok(Math.abs(widths[i] - widths[i - 1]) < 8, 'without a jump');

  o.click(5, 5);
  assert.equal(o.calls.filter(([name]) => name === 'manual').length, 1);
  const [held, ...rest] = o.play({ screen: 'off' }, 60);
  assert.ok(held[2] > width, 'stays where it was');
  for (const frame of rest) assert.deepEqual(frame, held);
});

test('a followed group stays in one picture without zooming at every step, until the camera is taken back', (t) => {
  const [x, y] = seatAt(1);
  const near = { x: x + 30, y: y + 30, moving: true }, far = { x: x + 420, y: y + 40, moving: true };
  const actors = [actor('a', 1), actor('b', 2, near)];
  const o = office(t, actors);
  const shows = ([ox, , w], at) => { const s = w / width, u = ox + (at - left) * s; return u > 0 && u < width; };
  o.play({ still: true });
  assert.equal(o.camera.track(['a', 'b']), true);
  const [close] = o.play({ still: true });
  assert.ok(close[2] > width, 'moves in on people who are close');
  assert.ok(shows(close, x) && shows(close, near.x));
  near.x += 8;
  assert.equal(o.play({ still: true })[0][2], close[2]);
  actors[1].walk = far;
  const [wide] = o.play({ still: true });
  assert.ok(wide[2] < close[2], 'opens up when they part');
  assert.ok(shows(wide, x) && shows(wide, far.x));
  // Someone out of sight for a moment does not end it; a hand on the office does.
  actors.pop();
  o.play({ still: true });
  assert.equal(o.camera.track(['a', 'b']), true);
  o.click(5, 5);
  const [held] = o.play({ still: true });
  actors[0].walk = far;
  assert.deepEqual(o.play({ still: true })[0], held);
  assert.equal(o.camera.track(['nobody']), false);
});

test('props are clickable beside people, but never through them', (t) => {
  const board = [440, 95],
    [x, y] = seatAt(1);
  const actors = [actor('a', 1)];
  const o = office(t, actors);
  o.play({});
  const clicked = (...at) => {
    o.calls.length = 0;
    o.click(...at);
    return o.calls.filter(([name]) => name !== 'manual');
  };
  assert.ok(fixtureAt(...board, actors));
  assert.deepEqual(clicked(...board), [['fixture', fixtureAt(...board, actors)]]);
  // Across the desk, a prop comes before the occupant the desk stands in for.
  // Half pixels keep clear of the edges of hit regions.
  for (let u = x + 18.5; u < x + 60; u += 7)
    for (let v = y - 53.5; v < y + 8; v += 7) {
      const prop = fixtureAt(u, v, actors);
      assert.deepEqual(clicked(u, v), [prop ? ['fixture', prop] : ['agent', 'a']], `at ${u},${v}`);
    }
  actors.push(actor('b', 2, { x: board[0], y: board[1] + 25, u: 0, v: 0, dir: 1, moving: true }));
  assert.deepEqual(clicked(...board), [['agent', 'b']]);
});

test('Fit shows the crew, then the whole building, and makes room for whoever joins', (t) => {
  const o = office(t, [actor('a', 1)]);
  const shown = () => {
    const [, , w] = o.play({}, 20).at(-1);
    return Math.round((width * width) / w);
  };
  o.play({});
  o.camera.home();
  const crew = shown();
  assert.ok(crew < width * 0.9, 'closer than the whole room');
  assert.equal(o.camera.where(), undefined, 'the crew is where the camera rests');
  assert.equal(o.camera.fit(), true);
  const whole = shown();
  assert.ok(whole > crew);
  assert.equal(o.camera.fit(), false);
  assert.equal(shown(), crew);
  // With motion paused it arrives at once.
  assert.equal(o.camera.fit(), true);
  assert.equal(Math.round((width * width) / o.play({ still: true })[0][2]), whole);
});
