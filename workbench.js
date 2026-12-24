import { colors } from './workers.js';
import { project, desks } from './campus.js';
const anchors = desks.map(project);
import { habit, portrait, tail, paperwork, furnitureBits } from './life.js';
import { clothes } from './clothes.js';

// A world step projects to one pixel across and half a pixel down. Stepped
// columns keep the same stair pattern on the front, back and sides of a prop.
const ink = '#211e38',
  paper = '#f9f1ff',
  mint = '#7ff7db',
  coral = '#ff8699',
  honey = '#ffda80';
const round = Math.round,
  sin = Math.sin;
export function box(g, x, y, w, h, color) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}
export function disc(g, x, y, w, h, color) {
  g.fillStyle = color;
  for (let i = -h; i <= h; i++) {
    const dx = round(w * Math.sqrt(1 - (i * i) / (h * h)));
    g.fillRect(x - dx, y + i, 2 * dx + 1, 1);
  }
}
export function line(g, x, y, X, Y, size, color) {
  const n = Math.max(Math.abs(X - x), Math.abs(Y - y), 1),
    half = size >> 1;
  g.fillStyle = color;
  for (let i = 0; i <= n; i++)
    g.fillRect(round(x + ((X - x) * i) / n) - half, round(y + ((Y - y) * i) / n) - half, size, size);
}
// x,y is the rear corner of the top surface. u runs southeast, v southwest.
export function slab(g, x, y, u, v, h, top, front, side) {
  for (let i = -v; i <= u; i++) {
    const a = round(Math.abs(i) / 2),
      b = round(Math.min(2 * u - i, 2 * v + i) / 2);
    box(g, x + i, y + a, 1, b - a + 1, top);
    if (h) box(g, x + i, y + b + 1, 1, h, i < u - v ? front : side);
  }
}
export function stripe(g, x, y, w, h, color, dir = 1) {
  g.fillStyle = color;
  for (let i = 0; i < w; i++) g.fillRect(x + i, y + Math.floor((dir * i) / 2), 1, h);
}

function worktop(g) {
  // Open oak trestles. No cubicle dividers between the two islands.
  slab(g, 6, -19, 60, 28, 0, '#22203e40');
  for (const [x, y] of [
    [11, -33],
    [-6, -26],
    [56, -11],
    [40, -3],
  ]) {
    const end = x + (x > 20 ? 4 : -4);
    line(g, x, y, end, y + 20, 6, ink);
    line(g, x, y, end, y + 18, 4, '#89494a');
    line(g, x - 1, y, end - 1, y + 17, 1, '#e48b50');
    box(g, end - 3, y + 17, 6, 2, '#345265');
  }
  stripe(g, -7, -13, 50, 3, ink);
  slab(g, 5, -42, 58, 22, 4, ink, ink, ink);
  slab(g, 5, -41, 57, 21, 2, '#ffcb86', '#c27751', '#995545');
  stripe(g, -15, -31, 57, 1, '#ffe5b1');
  slab(g, 18, -34, 18, 7, 0, '#a86652');
  slab(g, 18, -35, 15, 6, 1, '#39485e', ink, ink);
  // Graphite monitor and inset glass, three pixels deep.
  slab(g, 9, -53, 33, 5, 21, ink, ink, ink);
  slab(g, 9, -52, 32, 4, 19, '#777398', '#464362', '#34304e');
  stripe(g, 6, -50, 31, 1, '#9b95b6');
  stripe(g, 7, -47, 28, 16, ink);
  stripe(g, 8, -46, 26, 14, '#312e47');
  stripe(g, 8, -46, 26, 1, '#534764');
  slab(g, 14, -30, 20, 7, 2, ink, ink, ink);
  slab(g, 14, -30, 19, 6, 1, '#76728e', '#484161', '#494266');
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 2; j++) slab(g, 14 + i * 3 - 3 * j, -30 + round((i * 3 + j * 3) * 0.5), 2, 2, 0, '#ccc4e7');
  stripe(g, 13, -26, 8, 1, paper);
  disc(g, 34, -12, 4, 3, '#afa6ce');
  disc(g, 34, -13, 3, 2, ink);
  disc(g, 34, -13, 2, 2, paper);
}
let desk;
function furniture() {
  const c = document.createElement('canvas');
  c.width = 124;
  c.height = 108;
  const g = c.getContext('2d');
  g.translate(51, 66);
  worktop(g);
  furnitureBits(g);
  return c;
}
function mug(g, x, y, t, color) {
  disc(g, x + 4, y - 3, 3, 3, ink);
  disc(g, x + 4, y - 3, 2, 2, color);
  disc(g, x + 4, y - 3, 1, 1, '#615475');
  disc(g, x, y, 4, 2, ink);
  box(g, x - 4, y - 6, 9, 7, ink);
  box(g, x - 3, y - 5, 7, 6, color);
  box(g, x - 2, y - 5, 2, 5, paper);
  disc(g, x, y - 6, 4, 2, ink);
  disc(g, x, y - 6, 3, 1, '#7c444e');
  const heat = Math.max(0, 1 - (t % 110) / 75);
  for (let i = 0; i < 3 * heat; i++) {
    const k = Math.floor(t * 9 + i * 4) % 12;
    if (k > heat * 12) continue;
    box(g, x + round(sin(t * 4 + i) * 1.5), y - 9 - k, 2, 2, k < 8 ? '#fff9ec99' : '#fff9ec45');
  }
}
const resting = new Set(['quiet', 'offline', 'finished', 'stopped']);
function screen(g, state, t, index) {
  if (!state || resting.has(state)) return;
  const error = state === 'error',
    wait = state === 'blocked' || state === 'waiting';
  const light = error ? coral : wait ? honey : mint;
  const row = (x, y, n, h, color) => stripe(g, 8 + x, -46 + y + (x >> 1), n, h, color);
  row(0, 0, 26, 14, error ? '#4c2746' : '#191f3d');
  row(1, 1, 2, 1, coral);
  row(4, 1, 2, 1, honey);
  row(7, 1, 2, 1, mint);
  if (state === 'checking' || state === 'running') {
    const k = Math.floor(t * 12);
    for (let i = 0; i < 24; i++) {
      const dy = round(2.5 * sin((k + i) * 0.4) + sin((k + i) * 0.9));
      row(i + 1, 7 + dy, 1, 2, i > 20 ? paper : mint);
    }
  } else if (wait || error || state === 'delegating') {
    const pulse = Math.floor(t * 4) % 3;
    for (let i = 0; i < 3; i++) row(6 + i * 6, pulse === i ? 5 : 7, 3, 3, light);
    row(4, 11, 18, 1, '#66557c');
  } else {
    const step = Math.floor(t * (state === 'searching' ? 7 : 3));
    for (let k = 0; k < 4; k++) {
      const i = k + step + index,
        indent = 2 + (i % 3) * 2;
      if ((state === 'reading' || state === 'searching') && k === step % 4) row(0, 3 + k * 2, 26, 2, '#345e76');
      row(indent, 4 + k * 2, 3 + (i % 5), 1, k % 2 ? mint : '#aba7ff');
      row(indent + 8, 4 + k * 2, 3 + ((i * 7) % 8), 1, k % 2 ? honey : '#f386af');
    }
  }
  box(g, 32, -14, 2, 1, light);
  const glow = g.createRadialGradient(18, -30, 0, 18, -30, 29);
  glow.addColorStop(0, light + '30');
  glow.addColorStop(1, light + '00');
  box(g, -11, -59, 58, 58, glow);
}
function chair(g, dx) {
  disc(g, -5, 6, 18, 7, '#25203950');
  for (const [x, y] of [
    [-16, 3],
    [-13, 11],
    [1, 13],
    [10, 6],
    [3, 0],
  ]) {
    line(g, -4, 5, x, y, 2, ink);
    box(g, x - 1, y, 3, 3, ink);
  }
  box(g, -6, -5, 5, 11, ink);
  box(g, -5, -5, 1, 9, '#675e85');
  disc(g, -3 + dx, -6, 13, 7, ink);
  disc(g, -3 + dx, -7, 12, 5, '#5e537b');
  disc(g, -3 + dx, -9, 11, 3, '#837ba5');
}
function back(g, x) {
  box(g, x - 8, -10, 3, 6, ink);
  slab(g, x - 15, -22, 14, 4, 11, ink, ink, ink);
  slab(g, x - 15, -21, 13, 3, 9, '#8d86af', '#50476e', '#6d6387');
  stripe(g, x - 15, -16, 8, 1, '#8f85a9');
  stripe(g, x - 15, -14, 8, 1, '#82759f');
}
function arm(g, x, y, ex, ey, hx, hy, shade, light, skin, shadow) {
  line(g, x, y, ex, ey, 7, ink);
  line(g, ex, ey, hx, hy, 7, ink);
  line(g, x, y, ex, ey, 5, shade);
  line(g, ex, ey, hx, hy, 5, shade);
  line(g, ex, ey - 2, hx, hy - 2, 1, light);
  disc(g, hx, hy, 4, 3, ink);
  disc(g, hx, hy, 3, 2, shadow);
  disc(g, hx, hy - 1, 3, 1, skin);
  box(g, hx - 2, hy - 3, 3, 2, skin);
}
function paperWork(g, x, y, t, plan) {
  const flip = Math.max(0, Math.floor(sin(t * 3) * 4));
  stripe(g, x, y, 17, 16, ink);
  stripe(g, x + 1, y + 1, 15, 14, paper);
  for (let i = 0; i < 4; i++) stripe(g, x + 3, y + 4 + i * 3, 9 - i, 1, i === 1 ? coral : '#74769c');
  stripe(g, x + 13 - flip, y + 8 - flip, 3 + flip, 12, '#c4c6ee');
  if (plan) {
    line(g, x + 10, y + 13, x + 17, y + 7, 3, ink);
    line(g, x + 10, y + 13, x + 17, y + 7, 1, honey);
  }
}
// Gold three-point crown with a mint cabochon, anchored to the moving head.
function crown(g, x, y) {
  box(g, x - 8, y - 6, 17, 7, ink);
  for (const side of [-1, 0, 1]) {
    const tip = y - (side ? 10 : 13);
    box(g, x + 6 * side - 2, tip, 5, 6, ink);
    box(g, x + 6 * side - 1, tip + 1, 3, 5, honey);
    box(g, x + 6 * side - 1, tip + 1, 2, 2, paper);
  }
  box(g, x - 7, y - 5, 15, 5, '#d5782e');
  box(g, x - 7, y - 5, 15, 2, honey);
  box(g, x - 6, y - 1, 13, 1, honey);
  box(g, x - 2, y - 6, 5, 5, ink);
  box(g, x - 1, y - 5, 3, 3, mint);
}
function operator(g, a, state, t) {
  const [s, z] = colors[a.look];
  const [, , , , , l, m, d] = colors[a.outfit ?? a.look];
  const odd = habit(a, t);
  const phone = state === 'delegating',
    wave = state === 'blocked',
    drink = state === 'waiting' || odd === 'sip';
  const study = state === 'reading' || state === 'planning',
    search = state === 'searching';
  const stretch = state === 'stretch' || (odd === 'yawn' && t % 2.8 < 1.1),
    rest = resting.has(state),
    think = state === 'thinking';
  const type = a.keyframe !== undefined;
  const k = a.keyframe ?? Math.floor(t * 4),
    beat = k % 4;
  // Head and shoulders rise together, even between events. Key contact is
  // separate: breathing never moves a resting paw onto the keyboard.
  const breath = sin(t * ((rest ? 2.1 : 2.8) + (a.seed % 9) * 0.09)),
    slide = round(sin(t * 1.8) * (type ? 1 : odd === 'swivel' ? 5 : 2)),
    breathe = round(breath);
  const nod = round(2 * breath) + (type && beat === 1 ? 2 : study ? round(sin(t * 5)) : 0);
  const tilt = a.cue === 'test-failed' ? -6 : rest || stretch ? -3 : study || search || odd === 'adjust' ? 3 : type ? beat % 2 : 0;
  const dx = slide + tilt,
    dy = breathe + nod + (stretch ? -4 : rest ? 3 : 0);
  chair(g, slide);
  tail(g, a, t, -7);
  // Bent knees and white sneakers. One foot taps independently of the hands.
  const toe = round(Math.max(0, sin(t * (a.personality === 1 ? 12 : type ? 10 : 4))) * (a.personality === 1 ? 5 : 3));
  line(g, 2, -9, 12, -7, 9, ink);
  line(g, 12, -8, 13, 4 - toe, 8, ink);
  line(g, 1, -9, 11, -7, 6, '#4d476f');
  line(g, 11, -7, 12, 4 - toe, 6, '#443e68');
  slab(g, 16, -1 - toe, 5, 9, 2, ink, ink, ink);
  slab(g, 16, -1 - toe, 4, 8, 1, paper, '#bfc4ee', '#bfc4ee');
  // Opposite hands trade contact with the keys, not just two frames of a sleeve.
  const far = type ? [0, 3, 6, 2][beat] : 0,
    near = type ? [6, 2, 0, 3][beat] : 0;
  const fx = 13 + (type ? k % 3 : 0),
    fy = -23 - far;
  if (type && (beat === 0 || beat === 2)) {
    const x = beat === 0 ? fx : 18,
      y = beat === 0 ? -22 : -17;
    disc(g, x, y, 4, 2, '#79eff9a0');
    box(g, x - 1, y, 3, 1, paper);
    box(g, x + 3, y - 6, 1, 3, mint);
    box(g, x + 5, y - 4, 2, 1, mint);
  }
  if (stretch || wave) {
    const ax = round(5 * sin(t * 7));
    arm(g, -2, -18, -12, -30, -16 + ax, -47, d, l, s, z);
  } else if (!rest) arm(g, 0, -18, 4, -14, fx, fy, d, l, s, z);
  // Sweatshirt, hood and rim-lit collar.
  disc(g, dx, -13, 10, 9, ink);
  disc(g, dx, -13, 9, 8, d);
  disc(g, dx, -15 + breathe, 9, 7, m);
  disc(g, dx, -18 + breathe, 8, 3, l);
  box(g, dx + 2, -19 + breathe, 4, 5, d);
  box(g, dx + 4, -17 + breathe, 1, 5, l);
  clothes(g, a, dx, -13 + breathe);
  const head = (rest && a.personality === 2) || t % 3.8 < 0.16 ? 7 : wave || phone || (!type && t % 5 > 3.9) ? 8 : 6;
  const hx = dx - 2,
    hy = -29 + dy;
  portrait(g, a, t, hx, hy, head, !rest);
  if (a.role === 'lead') crown(g, hx, hy - 11);
  const reach = (x, y, elbow = 0) => arm(g, dx + 1, -16 + breathe, 6 + dx, -9 + elbow, x, y, m, l, s, z);
  if (stretch) {
    arm(g, dx + 3, -18, 11, -31, 12 + round(sin(t * 6) * 4), -48, m, l, s, z);
  } else if (a.accept != null) {
    reach(-17 + round(a.accept * 10), -17);
  } else if (odd === 'listen' || odd === 'adjust' || odd === 'yawn') {
    const lift = round(sin(t * 5) * 2);
    if (odd === 'adjust' && lift < 0) {
      sheetStack(g, 14 + lift, -21);
      reach(19 + lift, -13);
    } else reach(hx + (odd === 'listen' ? -10 : 6), hy + (odd === 'yawn' ? 6 : 1) + lift);
  } else if (phone) {
    const x = hx - 4,
      y = hy + 4;
    line(g, x - 2, y - 5, x + 4, y + 5, 5, ink);
    line(g, x - 2, y - 5, x + 4, y + 5, 3, '#ff746d');
    disc(g, x - 2, y - 5, 3, 2, '#ff746d');
    disc(g, x + 4, y + 5, 3, 2, '#ff746d');
    arm(g, dx, -15, dx - 8, -11, x, y, m, l, s, z);
    for (let i = 0; i < 1 + (k % 3); i++) line(g, hx + 14 + i * 3, hy + 1 - i, hx + 15 + i * 3, hy + 3 + i, 1, honey);
  } else if (study) {
    const y = -35 + round(2 * sin(t * 3));
    paperWork(g, 13, y, t, state === 'planning' || a.role === 'reviewer');
    reach(22 + round(sin(t * 6) * 3), y + 18, -1);
  } else if (search) {
    const x = 22 + round(sin(t * 4) * 5),
      y = -33 + round(sin(t * 3) * 4);
    line(g, x, y, x - 5, y + 13, 4, ink);
    line(g, x, y, x - 5, y + 13, 2, honey);
    disc(g, x, y, 7, 7, ink);
    disc(g, x, y, 6, 6, honey);
    disc(g, x, y, 5, 5, '#62bccc');
    line(g, x - 3, y, x, y - 3, 2, paper);
    box(g, x + 2, y + 2, 2, 1, paper);
    reach(x - 5, y + 13);
  } else if (drink) {
    const lift = round(10 * Math.max(0, sin(t * 2)));
    mug(g, 14 - (lift >> 1), -10 - lift, t, '#93e4e6');
    reach(12 - (lift >> 1), -12 - lift);
  } else if (think || state === 'error') {
    reach(9 + dx, -19 + dy, -1);
    line(g, 10 + dx, -19 + dy, 16 + dx + round(sin(5 * t) * 3), -25 + dy, 2, honey);
  } else if (wave) {
    reach(15, -15);
    disc(g, -16, -55, 6, 6, ink);
    disc(g, -16, -55, 5, 5, honey);
    box(g, -17, -59, 2, 5, ink);
    box(g, -17, -53, 2, 1, ink);
  } else if (rest) reach(9, -9);
  else if (type) reach(18 + (k % 3) * 2, -16 - near, -(near >> 1));
  else reach(26, -12);
  back(g, slide);
  paperwork(g, a, t);
}

function sheetStack(g, x, y) {
  for (let i = 2; i >= 0; i--) {
    slab(g, x + i, y + i * 2, 14, 10, 1, paper, '#9394ba', ink);
    stripe(g, x, y + i * 2 + 3, 8, 1, '#9394ba');
  }
}

// Off-desk workers face each other across low cushions. Their laptops show
// activity from the same feed as the desktop monitors, never invented jobs.
export function drawCircleSeat(g, a, clock, still) {
  const [s, z] = colors[a.look];
  const [, , , , , l, m, d] = colors[a.outfit ?? a.look];
  const state = a.keyframe !== undefined ? 'generating' : a.beat || a.state;
  const t = still ? 0 : clock + (a.seed % 401) * 0.13;
  const k = a.keyframe,
    tap = k !== undefined,
    idle = resting.has(state);
  const nod = round(sin(t * (idle ? 2.2 : 3.2)) * 3) + (tap && k % 4 === 1 ? 1 : 0);
  const rock = round(sin(t * 2) * 2);
  disc(g, 0, 3, 18, 6, '#33274766');
  if (a.seat % 4 !== 1) {
    disc(g, -1, 1, 16, 6, ink);
    disc(g, -1, 1, 15, 5, a.seat % 2 ? '#864665' : '#386278');
    disc(g, -1, -1, 15, 5, a.seat % 2 ? '#eb8b98' : '#59c5bb');
    box(g, -10, 2, 4, 1, paper);
  }
  tail(g, a, t, -4);
  disc(g, 0, -8, 9, 10, ink);
  disc(g, 0, -8, 8, 9, d);
  disc(g, 0, -11, 8, 6, m);
  clothes(g, a, 0, -8);
  const head = idle || t % 4 < 0.18 ? 7 : state === 'delegating' || t % 4 > 3 ? 8 : 6;
  portrait(g, a, t, rock - 2, nod - 23, head, !idle);
  if (a.role === 'lead') crown(g, rock - 2, nod - 34);
  for (const side of [-1, 1]) {
    line(g, 0, -4, side * 9, -4, 8, ink);
    line(g, side * 9, -4, side * 3, 0, 7, ink);
    line(g, 0, -4, side * 9, -4, 6, '#534970');
    line(g, side * 9, -4, side * 3, 0, 5, '#625986');
    box(g, side * 3 - 2, -1, 5, 3, paper);
  }
  const phone = state === 'delegating';
  const ask = state === 'blocked';
  const page = state === 'reading' || state === 'planning';
  if (ask || phone) {
    arm(g, -6, -12, -12, -11, -13 + rock, phone ? -21 : -32 + nod, m, l, s, z);
    if (phone) line(g, -16 + rock, -27, -12 + rock, -18, 4, coral);
    else {
      box(g, -14, -44, 3, 6, honey);
      box(g, -14, -36, 3, 2, honey);
    }
  } else if (state === 'waiting') {
    mug(g, 12, -10 + nod, t, '#93e4e6');
    arm(g, -5, -11, -3, -5, 9, -11 + nod, m, l, s, z);
  } else if (page) {
    paperWork(g, 5, -21 + nod, t, state === 'planning');
    arm(g, -5, -11, -3, -5, 7, -8 + nod, m, l, s, z);
  } else if (!idle) {
    slab(g, 11, -11, 10, 11, 1, '#b1b1dc', ink, ink);
    const lift = tap ? [0, 2, 5, 3][k % 4] : 0;
    arm(g, 4, -12, 8, -9, 12, -8 - lift, d, l, s, z);
    arm(g, -6, -12, -5, -6, 4, tap ? -11 + lift : -7, m, l, s, z);
    if (state === 'searching') {
      const x = 12 + 3 * rock;
      disc(g, x, -21, 5, 5, honey);
      disc(g, x, -21, 4, 4, '#67cdda');
      box(g, x - 2, -24, 2, 2, paper);
    }
    stripe(g, 8, -6, 14, 12, ink, -1);
    stripe(g, 9, -6, 12, 10, '#656792', -1);
    stripe(g, 9, -6, 12, 1, '#adb5e5', -1);
    disc(g, 15, -5, 2, 2, state === 'error' || a.action === 'smoke' ? coral : mint);
  }
  paperwork(g, a, t, true);
}
// Shared by the desk and the little wardrobe preview.
export function keepsake(g, kind, t = 0) {
  if (kind === 0) {
    // Wind-up radio with a brass tuning dial.
    line(g, 3, -9, 8, -20, 2, ink);
    box(g, -8, -13, 17, 13, ink);
    box(g, -7, -12, 15, 10, '#df704a');
    box(g, -6, -11, 13, 2, honey);
    for (let x = -6; x < 2; x += 2) box(g, x, -8, 1, 5, ink);
    disc(g, 5, -6, 2, 2, paper);
    return;
  }
  if (kind === 1) return mug(g, 0, 0, t, '#a1eeec');
  if (kind === 2) {
    for (let i = 0; i < 2; i++) {
      const y = -8 - 4 * i;
      slab(g, 0, y, 10, 9, 3, ink, ink, ink);
      slab(g, 0, y, 9, 8, 2, i ? '#fb9579' : '#87b9d1', paper, paper);
      stripe(g, -2, y + 2, 6, 1, paper);
    }
    return;
  }
  disc(g, 0, 0, 8, 3, '#4d284688');
  if (kind === 3) {
    // Tiny goldfish in a round glass bowl.
    disc(g, 0, -7, 8, 8, ink);
    disc(g, 0, -7, 7, 7, '#c6f7fc');
    disc(g, 0, -6, 6, 5, '#529dc6');
    disc(g, 0, -13, 5, 2, ink);
    disc(g, 0, -13, 4, 1, '#9edfec');
    const x = round(sin(t * 2) * 2);
    disc(g, x, -6, 3, 2, '#ff9046');
    box(g, x - 4, -7, 2, 3, honey);
    box(g, x + 1, -7, 1, 1, ink);
    box(g, -5, -10, 2, 3, paper);
  } else if (kind === 4) {
    // A brass orrery.
    disc(g, 0, -1, 7, 2, ink);
    line(g, 0, -2, 0, -10, 3, ink);
    disc(g, 0, -11, 7, 7, ink);
    disc(g, 0, -11, 6, 6, '#9583e6');
    disc(g, -2, -13, 3, 2, '#d3bfff');
    line(g, -9, -6, 9, -15, 3, ink);
    line(g, -9, -6, 9, -15, 1, honey);
    box(g, 4, -19, 2, 2, paper);
  } else {
    // A red enamel mushroom lamp.
    disc(g, 0, -2, 5, 3, ink);
    box(g, -3, -11, 7, 10, ink);
    box(g, -2, -9, 5, 8, honey);
    disc(g, 0, -12, 8, 6, ink);
    disc(g, 0, -12, 7, 5, '#e34c53');
    box(g, -7, -11, 15, 3, '#ff9e67');
    for (const x of [-4, 0, 4]) box(g, x - 1, x ? -13 : -16, 3, 2, paper);
  }
}
export function drawStation(g, index, a, owner, clock, still) {
  desk ??= furniture();
  g.drawImage(desk, -51, -66);
  const t = still ? 0 : clock + ((owner?.seed ?? index) % 401) * 0.13;
  let state = a?.beat || a?.state;
  if (a?.state !== 'blocked' && a?.action)
    state = { smoke: 'error', stretch: 'stretch' }[a.action] ?? state;
  if (a?.keyframe !== undefined) state = 'generating';
  screen(g, state, t, index);
  if (owner && !(owner.decor === 1 && state === 'waiting')) {
    g.save();
    g.translate(44, -21);
    keepsake(g, owner.decor, t);
    g.restore();
  }
  if (owner?.visits >= 2) {
    stripe(g, 38, -36, 5, 4, honey);
  }
  if (owner?.visits >= 5) {
    stripe(g, 38, -30, 5, 4, coral);
  }
  if (owner?.visits >= 10) {
    slab(g, 36, 3, 9, 5, 8, ink, '#ac625d', '#794a5b');
    stripe(g, 34, 8, 3, 2, honey);
  }
  if (a) operator(g, a, state, t);
  else {
    const [x, y] = anchors[index];
    const away = owner?.walk ? Math.min(1, Math.hypot(owner.walk.x - x, owner.walk.y - y) / 32) : 0;
    g.save();
    g.translate(-round(away * 9), round(away * 4));
    chair(g, -round(away * 3));
    back(g, -round(away * 4));
    g.restore();
  }
}
