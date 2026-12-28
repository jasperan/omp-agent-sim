import { box, line, disc, slab } from '../scene/workbench.js';
import { builds, colors, drawHead, moods } from './workers.js';
import { accessory, faceware } from './clothes.js';
import { bearing } from './gait.js';
import { drawPin } from '../building/academy-pins.js';

const ink = '#211e38', cream = '#fff3cd', gold = '#ffc272', mint = '#85facd', coral = '#ff8271', oak = '#bf7851';
const { round, sin, cos, floor, min, max, abs, PI } = Math;

// Working styles by personality, and one trick per animal. All are cosmetic: they
// fill silences between recorded events and stop as soon as there is one.
const habits = ['adjust', 'sip', 'yawn', 'look', 'listen', 'swivel'];
const styles = ['stretch', 'cocoa', 'mark', 'lens', 'hello', 'tidy'];
const tricks = ['curl', 'fly', 'drawer', 'ears', 'preen', 'reach', 'startle', 'pencil', 'balance', 'bamboo', 'doze',
  'bubbles', 'owl', 'wag', 'fluff', 'flap', 'cheese', 'alert'];
const resting = new Set(['quiet', 'finished', 'stopped']);

function free(a, t) {
  return (
    t && a.keyframe === undefined && !a.action && !a.cue && !a.beacon && !a.approval && a.accept == null &&
    !a.reaction && !a.motion && !a.social
  );
}
// Everybody goes through the same slots at a pace of their own: habit, style, habit,
// trick. `share` is how much of the current one has passed.
let share = 0;
function slot(a, t, wanted, length) {
  const cycle = 11 + (a.seed % 13),
    n = floor(t / cycle),
    into = t - n * cycle;
  share = into / length;
  return into <= length && (n + a.seed) % 4 === wanted;
}
// A worker's little habits aren't a proxy for attention or model output.
export function habit(a, t) {
  if (free(a, t) && (slot(a, t, 0, 2.8) || slot(a, t, 2, 2.8))) return habits[a.personality];
}
function quirk(a, t) {
  if (!free(a, t) || a.state === 'offline' || a.walk) return;
  if (slot(a, t, 1, 4)) return styles[a.personality];
  if (!slot(a, t, 3, 5)) return;
  const trick = tricks[a.look];
  // Snacks and pranks are for breaks.
  return (trick === 'cheese' || trick === 'bamboo') && !resting.has(a.state) ? 'ears' : trick;
}
// Without a clock from the world, a reaction loops for as long as it is reported.
export const reactionAge = (a, t) => a.reactionAge ?? t % 2.4;

// The mood on somebody's face, or undefined for a neutral one.
export function mood(a, t) {
  const age = reactionAge(a, t);
  switch (a.reaction) {
    case 'success': return 'happy';
    case 'passed': return age < 1.2 ? 'cheer' : 'happy';
    case 'failed': return 'upset';
    case 'frustrated': return 'worn';
    case 'approval': return 'ask';
    case 'running': return t % 7 < 5 ? 'focus' : 'calm';
    case 'return': return scan(t);
    case 'compact': return 'focus';
    case 'finished': return age < 1.3 ? 'yawn' : 'happy';
    case 'resume': return 'wide';
  }
  if (a.cue === 'test-failed') return 'upset';
  if (a.cue === 'retry-ok' || a.accept != null) return 'happy';
  if (a.approval || a.beacon) return 'ask';
  if (a.keyframe !== undefined) return t % 9 < 6 ? 'focus' : 'calm';
  if (a.action === 'smoke' || a.state === 'error') return 'upset';
  if (a.action === 'stretch') return 'happy';
  if (a.action === 'book') return scan(t);
  if (a.action) return;
  switch (quirk(a, t)) {
    case 'stretch': case 'reach': return 'yawn';
    case 'cocoa': return share > 0.25 && share < 0.7 ? 'blink' : 'happy';
    case 'mark': case 'lens': return scan(t);
    case 'hello': case 'wag': case 'flap': return 'happy';
    case 'curl': case 'doze': case 'preen': return 'blink';
    case 'startle': case 'alert': return 'wide';
    case 'fluff': return 'worn';
    case 'fly': return share < 0.6 ? 'right' : share < 0.68 ? 'yawn' : 'happy';
    case 'pencil': return share < 0.45 ? 'focus' : share < 0.8 ? 'right' : 'happy';
    case 'balance': return share < 0.85 ? 'focus' : 'happy';
    case 'drawer': return 'focus';
    case 'cheese': case 'bamboo': return t % 0.5 < 0.25 ? 'happy' : 'blink';
  }
  if (habit(a, t) === 'yawn') return 'yawn';
  const doing = a.beat || a.state;
  if (doing === 'reading' || doing === 'planning' || doing === 'searching') return scan(t);
}
// Along a line of text from left to right, then back to the start.
function scan(t) {
  const k = (t * 0.8) % 1;
  return k < 0.3 ? 'left' : k < 0.6 ? 'calm' : 'right';
}

// Offsets of both ears. They twitch on their own and trail behind the head.
const ears = { lx: 0, ly: 0, rx: 0, ry: 0 };
export function earsOf(a, t, trail = 0) {
  ears.lx = ears.rx = 0;
  ears.ly = ears.ry = trail;
  if (!t) return ears;
  const n = a.look;
  if (n === 11) {
    // Gills sway like water plants, one side after the other.
    ears.lx = round(sin(t * 1.1));
    ears.rx = round(sin(t * 1.1 + 0.9));
    ears.ly += round(1.5 * sin(t * 1.7));
    ears.ry += round(1.5 * sin(t * 1.7 - 1.3));
    return ears;
  }
  const lively = n === 3 || n === 17 || n === 16 || n === 0,
    beat = (a.seed % 17) * 0.4;
  const twitch = (from) => (from < 0.45 ? abs(sin(from * 14)) : 0);
  const left = twitch((t + beat) % (lively ? 5.3 : 9.7)),
    right = twitch((t + beat + 2.9) % (lively ? 7.1 : 11.3));
  ears.lx -= round(left * 2);
  ears.ly += round(left * 2);
  ears.rx += round(right * 2);
  ears.ry += round(right * 2);
  // A hare listens to whoever passes with the ear on that side.
  if (n === 3 && a.glance) {
    ears.rx += 2;
    ears.lx += 1;
    ears.ry -= 1;
  }
  const trick = quirk(a, t);
  if (trick === 'ears' || trick === 'alert') {
    ears.lx += round(2 * sin(t * 5));
    ears.rx += round(2 * sin(t * 3.4 + 1));
    ears.ly += round(sin(t * 5 + 1));
  }
  return ears;
}

const tailless = new Set([1, 10]);
const stubby = new Set([3, 5, 9, 14, 17]);
export function tail(g, a, t, y) {
  // Seen from behind, the tail hangs in front of the body. gait.js adds it later.
  if (a.walk && bearing(a, t)) return;
  brush(g, a, t, -8, a.walk ? -builds[a.look].leg - 3 : y);
}
// From its root at (x, y). Each piece repeats what the one before did a moment ago.
export function brush(g, a, t, x, y) {
  const n = a.look;
  if (tailless.has(n)) return;
  const [paw, , bright, fur, dark] = colors[n];
  const moving = a.walk?.moving,
    trick = a.walk ? undefined : quirk(a, t);
  if (stubby.has(n)) {
    const wag = round(sin(t * (moving ? 12 : 3)));
    disc(g, x - 2, y + wag, 4, 4, ink);
    disc(g, x - 2, y + wag, 3, 3, n === 9 ? dark : fur);
    disc(g, x - 3, y - 1 + wag, 2, 2, n === 9 ? '#75618a' : bright);
    return;
  }
  if (n === 4 || n === 12 || n === 15) {
    // Stiff tail feathers that open and close a little.
    const fan = round(1 + sin(t * 2)), length = n === 4 ? 13 : 7;
    for (let i = 0; i < 3; i++) {
      const dy = (i - 1) * (1 + fan);
      line(g, x + 2, y, x - length + i, y + 3 + dy, 5, ink);
      line(g, x + 2, y, x - length + i, y + 3 + dy, 3, i === 1 ? bright : i ? dark : fur);
    }
    return;
  }
  const happy = trick === 'wag' || a.reaction === 'passed' || a.reaction === 'success';
  const pace = happy ? 11 : moving ? 8 : 2.6,
    reach = happy ? 1.3 : moving ? 0.7 : 0.9,
    low = a.reaction === 'failed' || a.reaction === 'frustrated';
  const curl = trick === 'curl' ? sin(min(1, share * 4) * PI / 2) * min(1, (1 - share) * 5) : 0;
  const thin = n === 16 || n === 7,
    pieces = n === 13 ? 7 : thin ? 11 : 8;
  // All outlines first, so that the pieces run into each other.
  for (const outline of [true, false])
    for (let i = 0; i < pieces; i++) {
      const k = i / (pieces - 1),
        swing = sin(t * pace - i * 0.55) * k * 4 * reach;
      let u = x - k * (thin ? 17 : 14),
        v = y - (low ? -6 : thin ? 9 : 5) * k * k + 3 * sin(k * PI) + swing;
      if (n === 13) {
        // A shiba carries its tail rolled up over the back.
        const turn = k * 4.4;
        u = x - 3 - 4 * sin(turn) + swing * 0.3;
        v = y - 3 - 5 + 5 * cos(turn);
      } else if (n === 11) v += 2 * k;
      if (curl) {
        // The fox lays its tail around the foot of the chair.
        u += (x - 6 + 24 * k - 8 * sin(k * PI) - u) * curl;
        v += (y + 15 * sin(k * PI * 0.62) - v) * curl;
      }
      const r = thin ? 1 : n === 13 ? 3 : n === 8 ? round(4 - 2.4 * k) : n === 11 ? 3 - round(k) : 2 + round(3 * sin(0.35 + k * 2.3));
      u = round(u);
      v = round(v);
      if (outline) {
        disc(g, u, v, r + 1, r + 1, ink);
        continue;
      }
      const tip = i >= pieces - (n === 0 ? 3 : 2),
        ring = (n === 2 || n === 6) && i % 3 === 2;
      disc(g, u, v, r, r, n === 16 ? '#e6939d' : ring ? dark : tip && n !== 8 ? (n === 2 ? dark : n === 0 ? paw : bright) : fur);
      if (n === 11) box(g, u, v - r - 2, 1, 2 * r + 5, '#ff8fa9');
      else if (r > 2 && !tip && !ring) box(g, u - 1, v - r + 1, 2, 1, bright);
    }
}

// From behind only the headphones show. Glasses are never drawn on a reviewer.
const masked = { role: 'reviewer', lookExtras: undefined };
// Glasses, headphones and the like sit on the head and shake a little later than it.
export function wear(g, a, face, t, bounce = 0) {
  const turned = face >= moods.away,
    s = face >= moods.front ? -4 : 0,
    odd = a.walk ? undefined : habit(a, t),
    style = a.walk ? undefined : quirk(a, t);
  const chosen = a.lookExtras;
  accessory(g, a.accessory, 0, 0);
  if (a.pin) drawPin(g, a.pin, 0, 0);
  if (a.personality === 4 && !chosen?.headphones) {
    const lift = (odd === 'listen' ? 2 : 0) + bounce;
    line(g, -12, -3 - lift, -9, -11 - lift, 3, ink);
    line(g, -9, -11 - lift, 6, -11 - lift, 3, ink);
    line(g, -8, -11 - lift, 5, -11 - lift, 1, '#8187ae');
    disc(g, -11, 2 - lift, 6, 7, ink);
    disc(g, -11, 2 - lift, 4, 5, '#465379');
    box(g, -13, -1 - lift, 2, 5, mint);
  }
  if (turned) {
    masked.lookExtras = chosen;
    return faceware(g, masked, 0, -bounce, odd);
  }
  const reading = style === 'mark' || style === 'lens';
  if ((a.personality === 0 || reading) && a.role !== 'reviewer' && !chosen?.glasses) {
    // Reading glasses slide down the nose.
    const h = (odd === 'adjust' ? -4 : a.personality === 0 ? -3 : 0) - bounce,
      rim = a.personality === 0 ? ink : '#a83f4d';
    for (const u of [-5 + s, 5 + s]) {
      box(g, u, h, 9, 1, rim);
      box(g, u, h + 6, 9, 1, rim);
      box(g, u, h, 1, 6, rim);
      box(g, u + 8, h, 1, 6, rim);
    }
  }
  faceware(g, a, s && -3, -bounce, odd);
}

const screens = { error: '#ffa09b', blocked: '#ffe19a', waiting: '#ffe19a', running: '#a4ffd2', checking: '#a4ffd2', editing: '#d2c6ff' };
// Heads turn through the front, and need the last direction for it.
const turns = new WeakMap();
function turning(a, t, turned) {
  let last = turns.get(a);
  if (!last) turns.set(a, (last = { turned, at: -1 }));
  if (last.turned !== turned) {
    last.turned = turned;
    last.at = t;
  }
  const since = t - last.at;
  return since >= 0 && since < 0.14;
}
// While a list is given, every head painted in the room is noted there with its place.
let gathered = null;
export function gatherHeads(list) {
  gathered = list;
}
// The snout, glasses and headphones all turn together. Mirror locally inside
// the desk transform so that a glance still points in screen coordinates.
export function portrait(g, a, t, x, y, pose, lit) {
  const odd = habit(a, t), trick = quirk(a, t), part = share;
  // On a sofa there is no desk to tell the direction.
  const mirror = a.walk ? a.walk.dir : a.seat < 3 ? 1 : -1;
  let turn = a.glance ? a.glance !== mirror
    : odd === 'look' || trick === 'preen' || (trick === 'hello' && part < 0.8) || (a.personality === 3 && t % 94 > 8 && t % 94 < 13);
  let feeling = mood(a, t);
  if (pose === 7 && feeling !== 'happy' && feeling !== 'worn' && feeling !== 'yawn' && feeling !== 'cheer') feeling = 'blink';
  let face = moods[feeling] ?? (pose === 7 ? moods.blink : pose === 8 ? moods.aside : moods.calm);
  const passing = turning(a, t, turn) || (a.look === 12 && a.glance && t % 2.6 < 0.5);
  if (passing) face = face === moods.blink ? moods.frontBlink : face === moods.happy ? moods.cheer : moods.front;
  if (trick === 'owl') {
    // All the way round, a quarter at a time, with a pause at the back.
    const step = floor(part * 10);
    turn = step === 2 || step === 3 || step === 4;
    face = [moods.calm, moods.front, moods.calm, moods.calm, moods.away, moods.back, moods.back, moods.away, moods.frontBlink, moods.calm][min(9, step)];
  }
  const { lx, ly, rx, ry } = earsOf(a, t);
  g.save();
  g.translate(x, y);
  if (turn) g.scale(-1, 1);
  // The cell is centred where the cropped faces of the sprite sheet used to be.
  g.translate(0, 1);
  const droop = feeling === 'upset' || feeling === 'worn' || trick === 'doze';
  drawHead(g, a, face, 0, 0, droop, lx, ly, rx, ry);
  gathered?.push({ a, matrix: g.getTransform(), mood: face, droop, lx, ly, rx, ry });
  g.translate(0, -1);
  wear(g, a, face, t);
  if (lit && face < moods.away) {
    const doing = a.beat || a.state,
      shine = screens[doing] ?? '#b5fffd',
      glow = floor(t * (doing === 'searching' ? 5 : 1.5)) % 4 ? '58' : '38';
    box(g, 11, -3, 2, 8, shine + glow);
    box(g, 9, 4, 3, 2, shine + '65');
    box(g, 2, -9, 6, 1, shine + '48');
    if (a.personality === 0 || a.role === 'reviewer') {
      const shift = floor(t * 2) % 5;
      for (const u of [-4, 6]) line(g, u + shift, 1, u + shift + 1, -1, 1, shine);
    }
  }
  antics(g, a, t, trick, part);
  if (a.reaction === 'frustrated' || a.reaction === 'failed') {
    const k = floor(t * 4) % 3;
    for (let i = 0; i < 2; i++) box(g, 12 + i * 3, -14 - k + i * 2, 2, 3, i ? '#9be4ff' : '#d9f5ff');
  }
  g.restore();
}
// What happens at the head itself during a trick.
function antics(g, a, t, trick, k) {
  if (trick === 'fly') {
    const u = round(20 - 5 * sin(k * 19)), v = round(-9 + 6 * sin(k * 27));
    if (k < 0.65) {
      if (k > 0.6) {
        line(g, 6, 5, u, v, 3, ink);
        line(g, 6, 5, u, v, 1, '#ff7f91');
      }
      box(g, u - 1, v, 3, 2, ink);
      box(g, u - 2 + (floor(t * 18) % 2) * 3, v - 2, 2, 2, '#e4f5ff');
    }
  } else if (trick === 'balance') {
    // A sea-green pebble on the tip of the nose.
    const slip = k > 0.85 ? round((k - 0.85) * 60) : 0,
      u = 5 + round(1.6 * sin(t * 4)) + slip, v = -14 + slip * 2;
    disc(g, u, v, 4, 4, ink);
    disc(g, u, v, 3, 3, '#66b9a3');
    box(g, u - 1, v - 2, 2, 1, '#c5ffe1');
  } else if (trick === 'cheese') {
    const left = 7 - floor(k * 5);
    box(g, 6, 5, left + 2, 6, ink);
    box(g, 7, 6, left, 4, '#ffd25c');
    box(g, 7, 6, left, 1, '#fff0a6');
    if (left > 3) box(g, 9, 8, 2, 1, '#d1913a');
  } else if (trick === 'bamboo') {
    const left = 14 - floor(k * 9);
    line(g, 5, 7, 5 + left, 2, 4, ink);
    line(g, 5, 7, 5 + left, 2, 2, '#8acb58');
    box(g, 5 + left, -1, 4, 3, '#4d9d52');
  } else if (trick === 'bubbles') {
    for (let i = 0; i < 3; i++) {
      const rise = (t * 0.7 + i / 3) % 1, u = 14 + round(2 * sin(t * 3 + i * 2)), v = 2 - round(rise * 24);
      disc(g, u, v, 2, 2, '#bff4ff');
      box(g, u, v, 1, 1, '#5d8fb8');
    }
  } else if (trick === 'fluff') {
    for (let i = 0; i < 4; i++) disc(g, round((i - 1.5) * (6 + k * 9)), -13 + round(k * 16) - (i % 2) * 5, 2, 1, cream);
  }
}

// Arms and posture of someone seated, in the coordinates of their desk. `lift` counts
// upwards. Returns one object that is reused, or null to leave them to their work.
const posture = { lean: 0, lift: 0, near: null, far: null };
const nearArm = [0, 0, 0, 0], farArm = [0, 0, 0, 0];
function near(ex, ey, hx, hy) {
  nearArm[0] = ex;
  nearArm[1] = ey;
  nearArm[2] = round(hx);
  nearArm[3] = round(hy);
  posture.near = nearArm;
}
function far(ex, ey, hx, hy) {
  farArm[0] = ex;
  farArm[1] = ey;
  farArm[2] = round(hx);
  farArm[3] = round(hy);
  posture.far = farArm;
}
export function gesture(a, t, floorSeat = false) {
  // Paused people hold the pose of what is going on, but no habits.
  if (a.keyframe !== undefined || a.accept != null) return null;
  posture.lean = posture.lift = 0;
  posture.near = posture.far = null;
  if (!(a.reaction ? react(a, t) : perform(a, t))) return null;
  if (floorSeat)
    for (const arm of [posture.near, posture.far]) {
      if (!arm) continue;
      arm[0] -= 6;
      arm[1] += 6;
      arm[2] -= 6;
      arm[3] += 6;
    }
  return posture;
}
function react(a, t) {
  const age = reactionAge(a, t);
  switch (a.reaction) {
    case 'success':
      posture.lift = age < 0.9 ? -round(3 * abs(sin(age * 7))) : 0;
      return true;
    case 'failed':
      posture.lean = -3;
      posture.lift = -3;
      near(8, -9, 13, -9);
      return true;
    case 'frustrated':
      posture.lean = 2;
      posture.lift = -2;
      // The arm goes up beside the face and leaves it visible.
      near(17, -20, 11 + 2 * sin(t * 7), -34);
      return true;
    case 'passed': {
      const pump = abs(sin(age * 8));
      posture.lift = round(3 * pump);
      // A retry that worked already raises a paw of its own.
      if (a.cue !== 'retry-ok') near(12, -26, 13, -42 - 6 * pump);
      far(-10, -20, -9, -27 - 3 * pump);
      return true;
    }
    case 'approval':
      far(-12, -30, -15 + 2 * sin(t * 3), -47);
      near(10, -9, 14, -14);
      return true;
    case 'running':
      posture.lean = -5;
      far(-8, -23, -13, -29);
      near(7, -9, 9, -7);
      return true;
    case 'delegating':
      posture.lean = 2;
      near(14, -17, 26 + 2 * sin(t * 4), -27);
      return true;
    case 'return':
      posture.lean = 1;
      near(10, -9, 17, -15);
      return true;
    case 'compact':
      near(12, -12, 22, -30 + 14 * min(1, (age * 1.3) % 1.3));
      return true;
    case 'finished':
      if (age < 1.3) {
        const wide = a.look === 5 ? 5 : 0;
        posture.lift = 3;
        near(12, -31, 13 + wide + 2 * sin(age * 6), -47);
        far(-12, -30, -15 - wide, -46);
      } else near(12, -14, 21, -23 + 9 * min(1, (age - 1.3) * 2));
      return true;
    case 'resume':
      posture.lift = round(age < 0.15 ? -3 : 3 * max(0, 1 - age * 1.4));
      near(9, -11, 17, -15);
      return true;
  }
  return false;
}
function perform(a, t) {
  const trick = quirk(a, t);
  // Reach out, stay and let go, rather than jump there and back.
  const k = share, ease = min(1, k * 7, (1 - k) * 7);
  const to = (from, end) => from + (end - from) * ease;
  switch (trick) {
    case 'stretch':
    case 'reach': {
      const wide = trick === 'reach' ? 6 : 0;
      posture.lift = round(3 * ease);
      near(12, round(to(-10, -31)), to(20, 13 + wide + 2 * sin(t * 3)), to(-12, -46 - wide / 2));
      far(-11, round(to(-12, -30)), to(-6, -14 - wide), to(-9, -46 - wide / 2));
      return true;
    }
    case 'cocoa':
      near(10, -11, to(18, 11), to(-12, k > 0.2 && k < 0.75 ? -24 : -16));
      return true;
    case 'mark':
    case 'lens':
      posture.lean = 2;
      near(13, -11, to(17, 23 + 4 * sin(t * (trick === 'mark' ? 9 : 1.6))), to(-12, trick === 'mark' ? -15 : -18));
      return true;
    case 'hello':
      near(12, -26, to(12, 15 + 3 * sin(t * 9)), to(-14, -42));
      return true;
    case 'tidy':
      near(13, -11, to(16, 22 + 3 * sin(t * 4)), -14);
      return true;
    case 'drawer':
      posture.lean = 4;
      posture.lift = -3;
      near(15, -10, 21 + 3 * sin(t * 8), -3 + 2 * sin(t * 11));
      return true;
    case 'preen':
      posture.lift = -3;
      far(-11, -21, -15, -13 + sin(t * 9) * 2);
      return true;
    case 'startle':
      posture.lift = round(3 * ease);
      near(11, -25, 13, to(-15, -39));
      far(-11, -25, -14, to(-13, -39));
      return true;
    case 'pencil':
      if (k > 0.45) return false;
      near(13, -13, 19 + (floor(t * 4) % 2) * 3, -18);
      return true;
    case 'balance':
      near(10, -13, 17, to(-12, -20 + sin(t * 4)));
      far(-9, -18, -14, to(-10, -22 - sin(t * 4)));
      return true;
    case 'bamboo':
    case 'cheese':
      near(9, -13, 8, to(-11, -21 + (floor(t * 4) % 2)));
      return true;
    case 'doze':
      posture.lift = -round(3 * abs(sin(k * PI * 2)));
      return true;
    case 'wag':
      posture.lift = round(abs(sin(t * 6)) * 2);
      return true;
    case 'fluff':
      posture.lean = round(2 * sin(t * 22) * ease);
      return true;
    case 'flap': {
      const beat = 5 * sin(t * 14);
      posture.lift = round(abs(sin(t * 7)) * 2);
      near(11, -19, 17, -22 + beat);
      far(-11, -19, -17, -22 + beat);
      return true;
    }
    case 'alert':
      posture.lift = round(3 * ease);
      return true;
  }
  return false;
}

// The scarf end that flutters behind a walker, over everything gait.js drew.
export function pocket(g, a, p, walking) {
  if (a.walk && bearing(a, p)) return;
  const { leg, chest } = builds[a.look],
    y = -leg - chest + 5;
  const gust = walking ? round(2 * sin(p * 12 - 1.4)) : 0;
  const dye = colors[a.outfit ?? a.look];
  line(g, -7, y - 1, -13 - gust, y + 3 + gust, 4, ink);
  line(g, -7, y - 1, -13 - gust, y + 3 + gust, 2, dye[7]);
}

function sheet(g, x, y, h, tint = cream) {
  box(g, x, y, 14, h, ink);
  box(g, x + 1, y + 1, 12, h - 2, tint);
  for (let i = 3; i < h - 2; i += 3) box(g, x + 3, y + i, 8 - i % 4, 1, '#88778a');
}
// A plan that unrolls to the right between two brass rods.
export function plan(g, x, y, k) {
  const w = 3 + round(19 * k);
  box(g, x, y, w + 2, 17, ink);
  box(g, x + 1, y + 1, w, 15, '#5f8fb4');
  if (w > 14) {
    box(g, x + 4, y + 4, 6, 4, cream);
    box(g, x + 5, y + 5, 4, 2, '#5f8fb4');
    line(g, x + 10, y + 6, x + 15, y + 6, 1, cream);
    box(g, x + 14, y + 9, 5, 4, gold);
    line(g, x + 7, y + 8, x + 7, y + 12, 1, cream);
  }
  for (const u of [x - 1, x + w]) {
    box(g, u, y - 2, 4, 21, ink);
    box(g, u + 1, y - 1, 2, 19, gold);
  }
}
export function dossier(g, x, y, t) {
  box(g, x, y, 21, 14, ink);
  box(g, x + 1, y + 1, 19, 12, '#d59b38');
  box(g, x + 1, y + 1, 7, 2, gold);
  for (const u of [2, 11]) {
    box(g, x + u, y - 1, 8, 12, cream);
    for (let i = 2; i < 9; i += 3) box(g, x + u + 1, y + i, 5 - (i % 2), 1, '#88778a');
  }
  const flip = t % 3.2;
  if (flip < 0.5) box(g, x + 17 - round(flip * 24), y - 3, 3, 12, '#fffaf0');
}
export function carton(g, x, y, open) {
  box(g, x, y, 22, 14, ink);
  box(g, x + 1, y + 1, 20, 12, oak);
  box(g, x + 1, y + 1, 20, 2, '#de9a63');
  box(g, x + 6, y + 5, 10, 4, cream);
  box(g, x + 8, y + 6, 6, 1, '#88778a');
  box(g, x - 1, y - 3 - open, 24, 4, ink);
  box(g, x, y - 2 - open, 22, 2, gold);
}

export function paperwork(g, a, t, floorSeat = false) {
  if (a.approval) {
    const x = floorSeat ? -20 : 39;
    box(g, x, -47, 2, 27, ink);
    for (let i = 0; i < 13; i++) box(g, x + 2 + i, -47 + (i >> 2), 1, 10 - (i >> 1), gold);
    box(g, x + 4, -45, 2, 5, ink);
  }
  if (!a.cue && a.accept == null) {
    if (a.walk) return;
    g.save();
    if (floorSeat) g.translate(-6, 6);
    props(g, a, t);
    g.restore();
    return;
  }
  const age = a.cueAge ?? 0, drop = Math.min(1, age * 1.5);
  g.save();
  if (floorSeat) g.translate(-7, 9);
  if (a.accept != null || a.cue === 'delegate') {
    const k = a.accept ?? drop;
    const x = a.accept != null ? -30 + round(23 * k) : 33;
    const y = -24 - round(10 * sin(k * Math.PI));
    box(g, x, y, 20, 14, ink);
    box(g, x + 1, y + 1, 18, 12, '#d77f4b');
    if (a.accept == null) {
      box(g, x - 2, y + 7, 23, 10, ink);
      box(g, x, y + 9, 19, 6, '#7587a0');
      box(g, x + 1, y + 11, 4, 2, mint);
    }
    sheet(g, x + 3, y - round(6 * k), 14);
    box(g, x + 1, y + 5, 18, 8, gold);
    box(g, x + 3, y + 6, 6, 2, cream);
  } else if (a.cue === 'large-read') {
    const h = 12 + round(drop * 23);
    sheet(g, 14, -38, h);
    box(g, 12, -40, 18, 4, ink);
    box(g, 13, -39, 16, 2, cream);
    box(g, 13, -39 + h, 16, 2, gold);
  } else if (a.cue === 'edit' || a.cue === 'commit') {
    const stamp = a.cue === 'commit', x = 33 - round((1 - drop) * 16), y = -12 - round((1 - drop) * 24);
    sheet(g, x, y, 12);
    if (stamp) {
      const lift = round(Math.min(1, Math.abs(age - 0.78) * 4) * 9);
      box(g, 33, y - lift, 14, 4, ink);
      disc(g, 40, y - lift - 3, 4, 4, coral);
      if (age >= 0.78) disc(g, 41, y + 5, 3, 3, coral);
    }
  } else if (a.cue === 'compact') {
    // Two bundles go in before the lid closes.
    if (age < 1.3) sheet(g, 19, -34 + round(((age * 1.6) % 1) * 15), 13);
    carton(g, 14, -18, age < 1.3 ? 5 : max(0, round((1.6 - age) * 15)));
  } else if (a.cue === 'testing' || a.cue === 'test-failed') {
    box(g, 21, -28, 22, 14, ink);
    box(g, 22, -27, 20, 12, '#365068');
    for (let i = 0; i < 3; i++) disc(g, 26 + i * 6, -21, 2, 3, a.cue === 'test-failed' ? coral : floor(t * 5) % 3 === i ? mint : ink);
  }
  if (a.cue === 'retry-ok') {
    const y = -31 - round(8 * Math.max(0, sin(age * 5)));
    line(g, 8, -14, 17, y, 7, ink);
    line(g, 8, -14, 17, y, 5, colors[a.outfit ?? a.look][6]);
    disc(g, 17, y, 5, 5, ink);
    disc(g, 17, y, 4, 4, colors[a.look][0]);
    for (let i = -1; i < 2; i++) line(g, 17 + 6 * i, y - 7, 17 + 9 * i, y - 10, 2, gold);
  }
  g.restore();
}

// Things in the hands of someone seated. They go with gesture() above.
function props(g, a, t) {
  if (a.reaction) {
    const age = reactionAge(a, t);
    if (a.keyframe !== undefined) return;
    if (a.reaction === 'delegating') plan(g, 25, -44, min(1, age * 1.8));
    else if (a.reaction === 'return') dossier(g, 13, -29, t);
    else if (a.reaction === 'compact') {
      if (age % 1.3 < 0.8) sheet(g, 19, -34 + round((age % 1.3) * 18), 13);
      carton(g, 14, -18, age < 1.6 ? 5 : 0);
    } else if (a.reaction === 'finished') {
      const shut = min(1, max(0, (age - 1.3) * 2)), h = round(12 * (1 - shut));
      box(g, 13, -14, 20, 4, ink);
      box(g, 14, -13, 18, 2, '#9a9bc8');
      box(g, 14 + round(shut * 2), -14 - h, 18, h + 2, ink);
      if (h > 3) box(g, 15 + round(shut * 2), -13 - h, 16, h - 1, '#4f6d8c');
      else box(g, 15, -15, 17, 1, '#b8bce5');
    } else if (a.reaction === 'passed') {
      for (let i = 0; i < 7; i++) {
        const k = (age * 0.8 + i * 0.37) % 1;
        box(g, round((i - 3) * 7 + 3 * sin(age * 5 + i)), round(-58 + k * 34), 2, 2, [gold, mint, coral][i % 3]);
      }
    }
    return;
  }
  const trick = quirk(a, t), k = share;
  if (trick === 'mark' || trick === 'lens') {
    const x = 16, y = -28;
    if (trick === 'mark') {
      sheet(g, x, y, 17);
      for (let i = 0; i < min(3, floor(k * 5)); i++) box(g, x + 3, y + 4 + i * 4, 7, 1, '#e4475a');
      const u = 23 + round(4 * sin(t * 9));
      line(g, u, -17, u + 5, -25, 3, ink);
      line(g, u, -17, u + 5, -25, 1, '#ff5d62');
    } else {
      box(g, x - 1, y + 4, 23, 13, ink);
      for (const u of [x, x + 11]) {
        box(g, u, y + 4, 10, 11, cream);
        for (let i = 7; i < 14; i += 3) box(g, u + 2, y + i, 6, 1, '#88778a');
      }
      const u = 24 + round(4 * sin(t * 1.6));
      line(g, u, -16, u + 1, -21, 3, ink);
      disc(g, u + 1, -23, 6, 6, ink);
      disc(g, u + 1, -23, 5, 5, gold);
      disc(g, u + 1, -23, 4, 4, '#a5e6e2');
      box(g, u - 1, -26, 2, 2, cream);
    }
  } else if (trick === 'cocoa') {
    const y = k > 0.2 && k < 0.75 ? -26 : -18;
    box(g, 9, y - 4, 10, 9, ink);
    box(g, 10, y - 3, 8, 7, '#58a58f');
    box(g, 10, y - 3, 8, 1, '#7b4b45');
    box(g, 11, y, 2, 3, '#a8ecd2');
    for (let i = 0; i < 3; i++) {
      const rise = floor(t * 7 + i * 4) % 11;
      box(g, 12 + i * 2 + round(sin(t * 3 + i)), y - 6 - rise, 2, 2, rise < 7 ? '#fff5cd99' : '#fff5cd44');
    }
  } else if (trick === 'tidy') {
    for (let i = 0; i < 3; i++) {
      const off = k < 0.6 ? round((i - 1) * 3 * (1 - k / 0.6)) : 0;
      slab(g, 26 + off, -18 - i * 2, 10, 8, 1, cream, '#9394ba', ink);
    }
  } else if (trick === 'drawer') {
    slab(g, 24, -7, 13, 8, 7, ink, ink, ink);
    slab(g, 24, -6, 12, 7, 5, '#6b4247', oak, '#995545');
    box(g, 28, 5, 4, 2, gold);
    for (let i = 0; i < 2; i++) {
      const toss = (t * 1.1 + i / 2) % 1;
      box(g, 24 + round((i ? 13 : -8) * toss), -9 - round(20 * sin(toss * PI)), 6, 5, ink);
      box(g, 25 + round((i ? 13 : -8) * toss), -8 - round(20 * sin(toss * PI)), 4, 3, i ? cream : mint);
    }
  } else if (trick === 'pencil') {
    // Nudged twice, then over the edge.
    const roll = max(0, k - 0.45), fall = max(0, k - 0.68);
    const x = 23 + round(min(roll, 0.23) * 70) + (k < 0.45 ? floor(k * 9) : 0), y = min(6, round(-16 + roll * 26 + fall * fall * 500));
    const spin = floor(t * 10) % 2 && k > 0.45 && y < 6 ? 2 : 0;
    line(g, x, y + spin, x + 8, y + 3 - spin, 3, ink);
    line(g, x, y + spin, x + 7, y + 3 - spin, 1, '#ffce53');
    box(g, x, y + spin, 2, 1, '#ff7379');
  }
}
