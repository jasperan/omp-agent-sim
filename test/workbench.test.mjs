import test from 'node:test';
import assert from 'node:assert/strict';

// Records what is painted. Every pixel has to land on the grid, whatever the
// combination of desk, state and transition, and no transform may leak out.
let calls, depth;
const whole = (...n) => {
  calls++;
  for (const v of n) assert.ok(Number.isInteger(v), `painted at ${n.join(', ')}`);
};
const context = () => ({
  fillStyle: '',
  globalAlpha: 1,
  fillRect: whole,
  translate: whole,
  scale() {},
  rotate() {},
  beginPath() {},
  rect() {},
  clip() {},
  save: () => depth++,
  restore: () => depth--,
  drawImage: (image, ...n) => whole(...n),
  createRadialGradient: () => ({ addColorStop() {} }),
});
globalThis.document = { createElement: () => ({ getContext: context }) };
const { seatAt } = await import('../web/scene/studio.js');
const { workstation } = await import('../web/scene/desks.js');
const { fixtureAt } = await import('../web/scene/fixtures.js');
const { drawStation, drawCircleSeat } = await import('../web/scene/workbench.js');
const { animateInterior, drawInterior } = await import('../web/scene/interior.js');

const actor = (extra) => ({
  id: 'a', seat: 0, look: 2, outfit: 5, garment: 1, accessory: 1, decor: 2, seed: 97, personality: 0, visits: 12,
  state: 'thinking', role: 'agent', walk: null, action: '', actionAge: 0, beat: '', cue: '', events: [], ...extra,
});
function paint(draw) {
  calls = depth = 0;
  const g = context();
  draw(g);
  assert.equal(depth, 0);
  assert.ok(calls > 0);
}

test('every desk paints on whole pixels in every state, seated or in transition', () => {
  const states = ['thinking', 'reading', 'planning', 'searching', 'editing', 'running', 'delegating', 'waiting', 'blocked', 'error', 'quiet'];
  const moves = [undefined, { sit: 0 }, { sit: 0.33 }, { sit: 0.9 }, { rise: 0.21 }, { rise: 1 }];
  for (let i = 0; i < 6; i++)
    for (const [n, state] of states.entries())
      for (const motion of moves)
        for (const time of [0.37, 5.1]) {
          const a = actor({ state, motion, personality: n % 6, lookExtras: { mug: n % 6, chair: n % 5, plant: n % 6, bag: n % 4 } });
          paint((g) => drawStation(g, i, a, a, time));
          paint((g) => drawCircleSeat(g, { ...a, seat: 7 + i }, time));
        }
});

test('every screen paints the result and opens its owner, including at a repeated desk', () => {
  const layout = { desks: [5, 4, 3, 2, 1, 0], monitors: [1, 2, 3, 1, 2, 3] };
  for (let seat = 0; seat < 12; seat++) {
    const [x, y, dir] = seatAt(seat);
    for (const monitors of [0, 1, 2, 3]) {
      const a = actor({ seat, monitors, state: 'editing' });
      const { screens } = workstation(seat, a, layout);
      assert.equal(screens.length, monitors || layout.monitors[5 - seat % 6]);
      const green = new Set();
      paint(g => {
        g.fillRect = function (x, y, w, h) {
          whole(x, y, w, h);
          if (this.fillStyle === '#1d7a55') green.add(`${x},${y}`);
        };
        drawStation(g, seat, a, a, 1, { layout, effect: { kind: 'passed', id: a.id } });
      });
      for (const [left, top, width, height] of screens) {
        assert.ok(green.has(`${left},${top}`), `unlit screen at desk ${seat + 1}`);
        const hit = fixtureAt(x + dir * (left + width / 2), y + top + width / 4 + height / 2, [a], layout);
        assert.deepEqual(hit, { kind: 'monitor', id: a.id });
      }
    }
  }
});

test('a vacant desk paints for an owner who is out, on the way back, or nobody', () => {
  for (const walk of [undefined, { x: 400.3, y: 190.7 }, { x: 40.1, y: 200 }])
    for (let i = 0; i < 6; i++) paint((g) => drawStation(g, i, undefined, walk && actor({ walk }), 3.3, { layout: { desks: [5, 4, 3, 2, 1, 0] } }));
});

test('real key presses cut a sitting pose short', () => {
  const trace = (a) => {
    const log = [], g = { ...context(), fillRect: (...n) => log.push(n.join()) };
    drawStation(g, 1, a, a, 4.2);
    return log.join(';');
  };
  assert.equal(trace(actor({ keyframe: 3, motion: { sit: 0.4 } })), trace(actor({ keyframe: 3 })));
});

test('the room settles after its furniture is used, and a restart forgets it', () => {
  drawInterior(context(), 0);
  drawInterior(context(), 180);
  const g = context();
  const at = (t, actors = []) => {
    calls = 0;
    animateInterior(g, actors, t);
    return calls;
  };
  at(99); // paints the lanterns once
  const calm = at(100);
  const nap = actor({ action: 'nap', walk: { x: 80, y: 253 } }), coffee = actor({ action: 'coffee', walk: { x: 212, y: 179 } });
  at(101, [nap, coffee]);
  assert.ok(at(101.2) > calm);
  assert.equal(at(110), calm);
  at(111, [nap, coffee]);
  assert.equal(at(1), calm);
});
