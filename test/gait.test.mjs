import test from 'node:test';
import assert from 'node:assert/strict';

// Records what is painted, with the translation applied.
function context(log = []) {
  let x = 0,
    y = 0;
  const saved = [];
  return {
    log,
    save: () => saved.push([x, y]),
    restore: () => ([x, y] = saved.pop()),
    translate: (u, v) => ((x += u), (y += v)),
    scale() {},
    beginPath() {},
    rect() {},
    clip() {},
    fillRect: (u, v, w, h) => log.push([x + u, y + v, w, h]),
    drawImage: (image, ...box) => log.push([...box.slice(0, 4), x + box[4], y + box[5], ...box.slice(6)]),
  };
}
globalThis.document = { createElement: () => ({ getContext: () => context() }) };
const { drawWalker, bearing } = await import('../web/crew/gait.js');
const { gesture, paperwork, pocket, portrait, tail } = await import('../web/crew/life.js');

const reactions = ['', 'success', 'failed', 'passed', 'approval', 'running', 'delegating', 'return', 'compact', 'finished', 'resume', 'frustrated'];
const looks = Array.from({ length: 18 }, (_, i) => i);
const actor = (look, extra) => ({
  look, outfit: look, garment: look % 6, accessory: look % 8, personality: look % 6, seed: look * 31, seat: look % 8,
  role: 'coder', state: 'thinking', action: '', actionAge: 0, cue: '', walk: null, ...extra,
});
const walk = (extra) => ({ u: 100, v: 100, hu: 1, hv: 0, dir: 1, moving: true, ...extra });
function paint(a, p) {
  const g = context();
  tail(g, a, p, -18);
  drawWalker(g, a, 2, p);
  pocket(g, a, p, a.walk.moving);
  return g.log;
}
// Half pixels blur, and NaN silently drops a limb.
const crisp = (log) => log.length > 0 && log.every((box) => box.every(Number.isInteger));

test('walkers stay on whole pixels in every direction, reaction and transition', () => {
  for (const look of looks) {
    for (const [hu, hv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = actor(look, { walk: walk({ hu, hv, dir: Math.sign(hu - hv) }) });
      for (let i = 0; i < 90; i++) {
        a.walk.u += hu * 3.7;
        a.walk.v += hv * 3.7;
        a.action = i > 45 ? 'folder' : '';
        assert.ok(crisp(paint(a, 10 + i * 0.05)), `${look} going ${hu},${hv}`);
      }
    }
    for (const reaction of reactions)
      for (let age = 0; age < 3; age += 0.31) {
        const a = actor(look, { reaction, reactionAge: age, walk: walk({ hu: 0, moving: false }) });
        assert.ok(crisp(paint(a, 10 + age)), `${look} ${reaction}`);
      }
    for (const key of ['start', 'stop', 'turn', 'sit', 'rise'])
      for (let k = 0; k < 1; k += 0.13)
        assert.ok(crisp(paint(actor(look, { motion: { [key]: k }, walk: walk() }), 10)), `${look} ${key}`);
  }
});

test('people at their desks stay on whole pixels through habits, tricks and reactions', () => {
  for (const look of looks)
    for (const reaction of reactions)
      for (let t = 0.3; t < (reaction ? 4 : 100); t += 0.37) {
        const a = actor(look, { reaction, reactionAge: t % 3, state: look % 2 ? 'quiet' : 'thinking' });
        const g = context();
        tail(g, a, t, -7);
        portrait(g, a, t, -2, -29, 6, true);
        for (const sofa of [false, true]) {
          paperwork(g, a, t, sofa);
          const pose = gesture(a, t, sofa);
          if (pose) g.log.push([pose.lean, pose.lift, ...(pose.near ?? []), ...(pose.far ?? [])]);
        }
        assert.ok(crisp(g.log), `${look} ${reaction} at ${t}`);
      }
});

test('a walk has eight poses, and standing on the spot does not step', () => {
  const a = actor(0, { walk: walk() });
  let p = 10;
  for (let i = 0; i < 20; i++) {
    a.walk.u += 4;
    paint(a, (p += 0.05));
  }
  const poses = new Set();
  for (let i = 0; i < 8; i++) {
    a.walk.u += 4.1;
    // The clock hardly moves, so only the distance changes the picture.
    poses.add(JSON.stringify(paint(a, (p += 0.0001))));
  }
  assert.equal(poses.size, 8);
  assert.deepEqual(paint(a, p), paint(a, p), 'a second canvas in the same frame advanced the walk');
});

test('turning away passes through both sides once, and a jump in time does not turn', () => {
  const a = actor(3, { walk: walk() });
  assert.equal(bearing(a, 10), false);
  Object.assign(a.walk, { hu: 0, hv: -1 });
  assert.equal(bearing(a, 10.05), false);
  assert.equal(bearing(a, 10.2), true);
  Object.assign(a.walk, { hu: 1, hv: 0 });
  assert.equal(bearing(a, 4), false);
});

test('real typing and receiving a folder are never replaced by a gesture', () => {
  for (const look of looks)
    for (const reaction of reactions)
      for (let t = 1; t < 100; t += 0.9) {
        assert.equal(gesture(actor(look, { reaction, reactionAge: 0.4, keyframe: 0 }), t), null);
        assert.equal(gesture(actor(look, { reaction, reactionAge: 0.4, accept: 0.5 }), t), null);
      }
  assert.notEqual(gesture(actor(0, { reaction: 'passed', reactionAge: 0.4 }), 5), null);
});

test('paused people do not perform', () => {
  for (const look of looks) assert.equal(gesture(actor(look), 0), null);
});
