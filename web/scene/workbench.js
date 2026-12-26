import { colors } from '../crew/workers.js';
import { project, desks } from './campus.js';
import { projectTape } from '../panels/bulletins.js';
import { drawEmblem } from './emblems.js';
const anchors = desks.map(project);
import { habit, gesture, portrait, tail, paperwork } from '../crew/life.js';
import { clothes, bag } from '../crew/clothes.js';
import { chairBack, chairOf, chairSeat, deskLife, drawDesk, houseplant, screens, steam } from './desks.js';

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
  // Measured half a row further out, or the first and last row would be a single pixel.
  const reach = (h + 0.5) ** 2;
  for (let i = -h; i <= h; i++) {
    const dx = round(w * Math.sqrt(1 - (i * i) / reach));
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

// Body and trim of the mugs a resident can pick. The first belongs to the office.
const mugs = [
  ['#93e4e6', paper],
  ['#ff8f7c', '#ffd0bd'],
  ['#ffe3a0', '#e59a3c'],
  ['#52b996', '#b4f0cb'],
  ['#cdb4f5', '#8e72cc'],
  ['#35407a', honey],
];
function mug(g, x, y, t, color, kind = 0) {
  const trim = mugs[kind]?.[1] ?? paper;
  disc(g, x + 4, y - 3, 3, 3, ink);
  disc(g, x + 4, y - 3, 2, 2, color);
  disc(g, x + 4, y - 3, 1, 1, '#615475');
  disc(g, x, y, 4, 2, ink);
  box(g, x - 4, y - 6, 9, 7, ink);
  box(g, x - 3, y - 5, 7, 6, color);
  if (kind === 2) for (let i = -4; i <= 0; i += 2) box(g, x - 3, y + i, 7, 1, trim);
  else if (kind === 4) for (let i = 0; i < 6; i++) box(g, x - 3 + (i % 3) * 2 + (i > 2), y - 4 + (i > 2 ? 2 : 0), 1, 2, trim);
  else if (kind === 5) {
    box(g, x - 1, y - 4, 3, 4, trim);
    box(g, x, y - 4, 2, 2, color);
  } else box(g, x - 2, y - 5, 2, 5, trim);
  disc(g, x, y - 6, 4, 2, ink);
  disc(g, x, y - 6, 3, 1, '#7c444e');
  if (t % 110 < 75) steam(g, x - 1, y - 9, t);
}

const resting = new Set(['quiet', 'offline', 'finished', 'stopped']);
const { floor, min, max, abs, hypot } = Math;
const clamp = (x) => min(1, max(0, x));
const ease = (x) => ((x = clamp(x)), x * x * (3 - 2 * x));

// Pick up, raise, sip, lower, let go: how far the mug is lifted at `k` (0 to 1)
// of a drink, and whether a hand is on it.
export function sipping(k) {
  const lift = ease((k - 0.14) / 0.2) - ease((k - 0.62) / 0.2);
  return { lift, held: k > 0.12 && k < 0.86, reach: ease(k / 0.12) - ease((k - 0.88) / 0.12), sip: k > 0.36 && k < 0.6 };
}

const themes = [
  [mint, '#9fc9ff', honey, '#f7b27a'],
  ['#8bff9d', '#4fd8a4', '#ff7fd0', '#fff27e'],
  [mint, '#c8f29a', honey, '#f7a58c'],
  ['#ffc05e', '#e8953f', '#ffe0a0', '#ffc05e'],
  ['#8df5ff', '#c9a6ff', '#ffe27a', '#ff8fc8'],
  ['#d8e6f0', '#9fb6d8', '#d8e6f0', mint],
];
function glass(g, [X, Y, w, h], state, t, index, style, second) {
  if (state === 'passed') {
    stripe(g, X, Y, w, h, '#1d7a55');
    stripe(g, X, Y, w, 1, '#a6ffdc');
    const x = X + (w >> 1), y = Y + (w >> 2) + (h >> 1);
    line(g, x - 5, y - 1, x - 1, y + 3, 3, paper);
    line(g, x - 1, y + 3, x + 6, y - 2, 3, paper);
    return mint;
  }
  const error = state === 'error',
    wait = state === 'blocked' || state === 'waiting';
  const light = error ? coral : wait ? honey : mint;
  const [a, b, c, d] = themes[style];
  const row = (x, y, n, k, color) => {
    n = min(n, w - x);
    if (n > 0 && y < h) stripe(g, X + x, Y + y + (x >> 1), n, min(k, h - y), color);
  };
  row(0, 0, w, h, error ? '#4c2746' : style === 3 ? '#3b2430' : '#191f3d');
  row(1, 1, 2, 1, coral);
  row(4, 1, 2, 1, honey);
  row(7, 1, 2, 1, mint);
  if (second) {
    // Decoration: bars coloured by the worker's state, not a measurement.
    for (let i = 0; i < w >> 1; i++) {
      const n = 1 + floor((1 + sin(i * 1.9 + floor(t * 3) * 0.7)) * (error || wait ? 1 : 2));
      row(1 + i * 2, h - 1 - n, 1, n, i % 3 ? b : light);
    }
  } else if (state === 'checking' || state === 'running') {
    const k = floor(t * 12);
    for (let i = 0; i < w - 2; i++) {
      const dy = round(2.5 * sin((k + i) * 0.4) + sin((k + i) * 0.9));
      row(i + 1, (h >> 1) + dy, 1, 2, i > w - 6 ? paper : a);
    }
  } else if (wait || error || state === 'delegating') {
    const pulse = floor(t * 4) % 3, x = (w >> 1) - 7;
    for (let i = 0; i < 3; i++) row(x + i * 6, pulse === i ? 5 : 7, 3, 3, light);
    row(4, h - 3, w - 8, 1, '#66557c');
  } else {
    const step = floor(t * (state === 'searching' ? 7 : 3));
    for (let k = 0; k * 2 + 5 < h; k++) {
      const i = k + step + index,
        indent = 2 + (i % 3) * 2;
      if ((state === 'reading' || state === 'searching') && k === step % 4) row(0, 3 + k * 2, w, 2, style === 3 ? '#74432f' : '#345e76');
      row(indent, 4 + k * 2, 3 + (i % 5), 1, k % 2 ? a : b);
      row(indent + 8, 4 + k * 2, 3 + ((i * 7) % 8), 1, k % 2 ? c : d);
      if (w > 30) row(24, 4 + k * 2, 2 + ((i * 3) % 7), 1, k % 2 ? b : '#5c6f9c');
    }
  }
  return light;
}
function screen(g, state, t, index, style) {
  if (!state || resting.has(state)) return;
  const [first, second] = screens[style];
  const light = glass(g, first, state, t, index, style);
  if (second) glass(g, second, state, t, index, style, true);
  box(g, 32, -14, 2, 1, light);
  // The picture changes, and so does the light it throws.
  const strength = ['26', '30', '2a', '34'][floor(t * 3 + index) % 4];
  const glow = g.createRadialGradient(18, -30, 0, 18, -30, 29);
  glow.addColorStop(0, light + strength);
  glow.addColorStop(1, light + '00');
  box(g, -11, -59, 58, 58, glow);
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
function pencil(g, x, y, X, Y, color) {
  line(g, x, y, X, Y, 3, ink);
  line(g, x, y, X, Y, 1, color);
  box(g, x, y, 1, 1, paper);
}
// Four lines, then the page turns. `scan` runs along the line being read.
const lineTime = 1.15,
  pageTime = lineTime * 4 + 0.6;
function reading(t) {
  const k = t % pageTime,
    n = min(3, floor(k / lineTime));
  return { n, scan: k < lineTime * 4 ? (k / lineTime) % 1 : 1, turn: clamp((k - lineTime * 4) / 0.6) };
}
function page(g, x, y, t, plan, red) {
  const { n, scan, turn } = reading(t);
  stripe(g, x, y, 17, 16, ink);
  stripe(g, x + 1, y + 1, 15, 14, paper);
  for (let i = 0; i < 4; i++) {
    stripe(g, x + 3, y + 4 + i * 3, 10 - i, 1, i === n ? '#4f5684' : i === 1 ? coral : '#a5a3c4');
    // Remarks stay on the lines already checked.
    if (red && i < n && (i + floor(t / pageTime)) % 2) stripe(g, x + 3, y + 5 + i * 3, 7, 1, '#e2404e');
  }
  if (turn) {
    // The sheet stands up, narrows and falls to the other side.
    const w = round(15 * Math.cos(turn * Math.PI)), u = w < 0 ? x + 1 + w : x + 1, h = round(4 * sin(turn * Math.PI));
    stripe(g, u - 1, y - h + ((u - x) >> 1), abs(w) + 2, 16, ink);
    stripe(g, u, y + 1 - h + ((u - x) >> 1), abs(w), 14, w < 0 ? '#d9d6f3' : '#fffaf0');
  } else if (plan || red) {
    const u = x + 3 + round(scan * (10 - n)), v = y + 5 + n * 3 + ((u - x) >> 1) - (floor(t * 9) & 1);
    pencil(g, u, v, u + 7, v - 7, red ? '#ff5f62' : honey);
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
// What the six temperaments keep at hand, on the quiet side of the desk:
// reviewer, night owl, engineer, detective, and the social butterfly. The
// minimalist has headphones and nothing else.
function belongings(g, a, t) {
  switch (a.personality) {
    case 0:
      sheetStack(g, -6, -38);
      pencil(g, -10, -31, -1, -34, '#ff5f62');
      break;
    case 1:
      // A lamp for the small hours, and the evening so far in cups.
      line(g, -13, -31, -15, -54, 3, ink);
      line(g, -13, -31, -15, -54, 1, honey);
      disc(g, -12, -56, 7, 4, ink);
      disc(g, -12, -57, 6, 3, '#e8695c');
      box(g, -17, -53, 11, 2, '#fff3cd');
      for (let i = 0; i < 4; i++) box(g, -17 - i, -51 + i * 5, 11 + i * 2, 5, '#ffe9a01c');
      mug(g, -10, -30, 76, '#ff8f7c', 1);
      mug(g, -1, -28, 76, '#cdb4f5', 4);
      break;
    case 2:
      // Sharpened, sorted, squared up.
      box(g, -12, -40, 9, 11, ink);
      box(g, -11, -36, 7, 6, '#5aa7a4');
      for (let i = 0; i < 3; i++) box(g, -11 + i * 3, -43 + i, 1, 7, [honey, coral, mint][i]);
      stripe(g, -3, -34, 11, 3, ink);
      stripe(g, -2, -33, 9, 1, honey);
      break;
    case 3:
      for (let i = 0; i < 2; i++) {
        slab(g, -4, -36 - i * 4, 11, 8, 4, ink, ink, ink);
        slab(g, -4, -36 - i * 4, 10, 7, 3, i ? '#c0564e' : '#4f7f8c', paper, paper);
      }
      line(g, 5, -31, 9, -28, 3, ink);
      disc(g, 2, -34, 5, 4, ink);
      disc(g, 2, -34, 4, 3, honey);
      disc(g, 2, -34, 3, 2, '#8fdce4');
      break;
    case 5:
      // A snapshot of everybody, and a card somebody sent.
      box(g, -13, -45, 13, 14, ink);
      box(g, -12, -44, 11, 12, '#d99a4a');
      box(g, -11, -43, 9, 9, '#bfe7ef');
      for (let i = 0; i < 3; i++) disc(g, -10 + i * 3, -36, 1, 2, [coral, '#7d6bc4', '#3f9d83'][i]);
      slab(g, 6, -34, 8, 5, 0, paper);
      box(g, 4, -31, 3, 2, '#ff5f7a');
  }
}

// One set of keys per hand, struck in uneven runs. Zero is a key going down.
const left = [0, 3, 0, 4, 2, 0, 5, 3, 0, 0, 4, 2, 6, 0, 3, 4],
  right = [4, 0, 3, 0, 5, 2, 0, 0, 4, 3, 0, 6, 0, 2, 5, 0, 0, 3, 5];

// Where the hips are between the chair and standing, and how far the chair has
// rolled out. Undefined unless the resident is sitting down or getting up.
function stance({ keyframe, motion }) {
  if (keyframe !== undefined || !motion) return;
  const { sit, rise } = motion;
  if (sit !== undefined)
    return {
      up: 1 - ease((sit - 0.2) / 0.45) + 0.07 * sin(clamp((sit - 0.65) / 0.2) * Math.PI),
      roll: 1 - ease((sit - 0.6) / 0.3) - 0.2 * sin(clamp((sit - 0.85) / 0.15) * Math.PI),
      turned: sit < 0.14,
      lean: round(3 * sin(clamp((sit - 0.15) / 0.55) * Math.PI)),
      desk: sit > 0.7,
    };
  if (rise !== undefined)
    return {
      up: ease((rise - 0.28) / 0.5),
      roll: ease((rise - 0.15) / 0.45),
      turned: rise > 0.88,
      lean: round(5 * sin(clamp(rise / 0.7) * Math.PI)),
      desk: rise < 0.55,
    };
}

function operator(g, a, state, t, index, chair) {
  const [s, z] = colors[a.look];
  const [, , , , , l, m, d] = colors[a.outfit ?? a.look];
  const move = stance(a),
    odd = move ? undefined : habit(a, t),
    pose = move ? null : gesture(a, t),
    far = pose?.far,
    close = pose?.near,
    lean = pose?.lean ?? move?.lean ?? 0,
    lift = pose?.lift ?? 0;
  const phone = state === 'delegating',
    wave = state === 'blocked',
    drink = state === 'waiting' || odd === 'sip';
  const study = state === 'reading' || state === 'planning',
    search = state === 'searching',
    scan = study && !move ? reading(t) : null;
  const yawn = odd === 'yawn' && t % 2.8 < 1.1,
    stretch = state === 'stretch' || yawn,
    rest = resting.has(state),
    think = state === 'thinking';
  const type = a.keyframe !== undefined;
  const k = a.keyframe ?? floor(t * 4);
  const farKey = left[k % left.length],
    nearKey = right[k % right.length];
  // Up, hold, and slowly down again.
  const arms = yawn
    ? sin(((t % 2.8) / 1.1) * Math.PI)
    : ease((a.action === 'stretch' ? a.actionAge : 1) / 0.6) - (a.action === 'stretch' ? ease((a.actionAge - 4.2) / 0.8) : 0);
  // A sip now and then while waiting, a single one out of habit.
  const cup = drink ? sipping(odd === 'sip' ? (t % (11 + (a.seed % 13))) / 2.8 : (t % 7.4) / 4.6) : null;
  // Head and shoulders rise together, even between events. Key contact is
  // separate: breathing never moves a resting paw onto the keyboard.
  const breath = sin(t * ((rest ? 2.1 : 2.8) + (a.seed % 9) * 0.09)),
    slide = move ? 0 : round(sin(t * 1.8) * (type ? 1 : odd === 'swivel' ? 5 : 2)),
    breathe = round(breath);
  const nod = round(2 * breath) + (type && !nearKey ? 1 : scan ? scan.n >> 1 : 0);
  const tilt =
    a.cue === 'test-failed' ? -6 : cup?.sip ? -3 : rest || stretch ? -3 : study || search || odd === 'adjust' ? 3 : type ? k & 1 : 0;
  const dx = slide + (move ? 0 : tilt) + lean,
    dy = breathe + (move ? 0 : nod) + (stretch ? round(-4 * arms) : rest && !move ? 3 : 0) - lift;
  const up = move?.up ?? 0,
    roll = move?.roll ?? 0,
    height = round(14 * up);
  g.save();
  g.translate(round(-9 * roll), round(4 * roll));
  chairSeat(g, chair, slide, up < 0.5 ? 1 : 0, round(roll * 5));
  g.restore();
  // Standing, the feet are beside the chair and not on its castors.
  g.save();
  if (move) g.translate(round(-9 * roll * (1 - up)), round(4 * roll * (1 - up)));
  tail(g, a, t, -7 - round(height * 0.8));
  // Bent knees and white sneakers. One foot taps independently of the hands.
  const toe = move ? 0 : round(max(0, sin(t * (a.personality === 1 ? 12 : type ? 10 : 4))) * (a.personality === 1 ? 5 : 3));
  const hip = -9 - round(9 * up),
    kneeX = round(12 - 8 * up),
    kneeY = -7 - round(2 * up),
    foot = round(13 - 9 * up),
    sole = 4 - toe - round(6 * up);
  const leg = (x, y) => {
    line(g, 2 + x, hip, kneeX + x, kneeY + y, 9, ink);
    line(g, kneeX + x, kneeY - 1 + y, foot + x, sole + y, 8, ink);
    line(g, 1 + x, hip, kneeX - 1 + x, kneeY + y, 6, '#4d476f');
    line(g, kneeX - 1 + x, kneeY + y, foot - 1 + x, sole + y, 6, '#443e68');
    slab(g, foot + 3 + x, sole - 5 + y, 5, 9, 2, ink, ink, ink);
    slab(g, foot + 3 + x, sole - 5 + y, 4, 8, 1, paper, '#bfc4ee', '#bfc4ee');
  };
  if (up > 0.15) leg(-7, 2);
  leg(0, 0);
  // Opposite hands trade contact with the keys, not just two frames of a sleeve.
  const fx = 12 + (type ? [0, 3, 1, 4, 2][k % 5] : 0),
    nx = 18 + (type ? [0, 2, 1, 5, 3, 1, 7][k % 7] : 0);
  if (type) for (const [key, x, y] of [[farKey, fx, -22], [nearKey, nx, -17]]) {
    if (key) continue;
    disc(g, x, y, 4, 2, '#79eff9a0');
    box(g, x - 1, y, 3, 1, paper);
    box(g, x + 3, y - 6, 1, 3, mint);
    box(g, x + 5, y - 4, 2, 1, mint);
  }
  const shoulder = -18 - height;
  if (move) {
    // Push off from the desk going up, feel for the seat going down.
    const hy = move.desk ? -21 : up > 0.8 ? shoulder + 14 : -12 - round(height * 0.6);
    arm(g, dx - 1, shoulder, move.desk ? 6 : -9, (shoulder + hy) >> 1, move.desk ? 10 : -11, hy, d, l, s, z);
  } else if (far) arm(g, 0, -18, far[0], far[1], far[2], far[3], d, l, s, z);
  else if (wave || stretch) {
    const ax = round(5 * sin(t * 7)), h = stretch ? arms : 1;
    arm(g, -2, -18, round(4 - 16 * h), round(-14 - 16 * h), round(13 - 29 * h) + ax, round(-23 - 24 * h), d, l, s, z);
  } else if (!rest) arm(g, 0, -18, 4, -14, fx, -23 - (type ? farKey : 0), d, l, s, z);
  // Sweatshirt, hood and rim-lit collar.
  g.save();
  g.translate(0, -height);
  disc(g, dx, -13, 10, 9, ink);
  disc(g, dx, -13, 9, 8, d);
  disc(g, dx, -15 + breathe, 9, 7, m);
  disc(g, dx, -18 + breathe, 8, 3, l);
  box(g, dx + 2, -19 + breathe, 4, 5, d);
  box(g, dx + 4, -17 + breathe, 1, 5, l);
  clothes(g, a, dx, -13 + breathe);
  const head = (rest && a.personality === 2) || t % 3.8 < 0.16 || cup?.sip ? 7 : wave || phone || move?.turned || (!type && !scan && t % 5 > 3.9) ? 8 : 6;
  // Eyes go along the line and jump back to the start of the next.
  const hx = dx - 2 + (scan ? round(2 * scan.scan) : 0),
    hy = -29 + dy;
  portrait(g, a, t, hx, hy, head, !rest && !move);
  if (a.role === 'lead') crown(g, hx, hy - 11);
  g.restore();
  const reach = (x, y, elbow = 0) => arm(g, dx + 1, -16 + breathe, 6 + dx, -9 + elbow, x, y, m, l, s, z);
  const [glaze] = mugs[a.lookExtras?.mug] ?? mugs[0];
  const own = a.lookExtras?.mug || 0;
  if (!cup || close) mug(g, ...cupAt, t, glaze, own);
  if (move) {
    const hy = move.desk ? -15 : up > 0.8 ? shoulder + 16 : -10 - round(height * 0.7);
    arm(g, dx + 1, shoulder + 2, dx + 7, (shoulder + hy) >> 1, move.desk ? 19 : up > 0.8 ? dx + 6 : -7, hy, m, l, s, z);
  } else if (close) {
    arm(g, dx + 1, -16 + breathe, close[0], close[1], close[2], close[3], m, l, s, z);
  } else if (stretch) {
    arm(g, dx + 3, -18, round(7 + 4 * arms), round(-9 - 22 * arms), round(20 - 8 * arms) + round(sin(t * 6) * 4 * arms), round(-14 - 34 * arms), m, l, s, z);
  } else if (a.accept != null) {
    reach(-17 + round(a.accept * 10), -17);
  } else if (odd === 'listen' || odd === 'adjust' || odd === 'yawn') {
    const wag = round(sin(t * 5) * 2);
    if (odd === 'adjust' && wag < 0) {
      sheetStack(g, 14 + wag, -21);
      reach(19 + wag, -13);
    } else reach(hx + (odd === 'listen' ? -10 : 6), hy + (odd === 'yawn' ? 6 : 1) + wag);
  } else if (phone) {
    const x = hx - 4,
      y = hy + 4;
    line(g, x - 2, y - 5, x + 4, y + 5, 5, ink);
    line(g, x - 2, y - 5, x + 4, y + 5, 3, '#ff746d');
    disc(g, x - 2, y - 5, 3, 2, '#ff746d');
    disc(g, x + 4, y + 5, 3, 2, '#ff746d');
    arm(g, dx, -15, dx - 8, -11, x, y, m, l, s, z);
    for (let i = 0; i < 1 + (k % 3); i++) line(g, hx + 14 + i * 3, hy + 1 - i, hx + 15 + i * 3, hy + 3 + i, 1, honey);
  } else if (scan) {
    const y = -34 + round(sin(t * 1.4)),
      red = a.role === 'reviewer' || (a.personality === 0 && state === 'reading');
    page(g, 13, y, t, state === 'planning', red);
    // The free hand holds the sheet, writes on it, or takes the corner over.
    if (scan.turn) {
      const swing = Math.cos(scan.turn * Math.PI);
      reach(21 + round(8 * swing), y + 16 - round(6 * sin(scan.turn * Math.PI)), -1);
    } else if (red || state === 'planning') reach(24 + round(scan.scan * (10 - scan.n)), y + 9 + scan.n * 3, -1);
    else reach(24, y + 19, -1);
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
  } else if (cup) {
    const [mx, my] = cupAt,
      x = round(mx - (mx - dx - 9) * cup.lift),
      y = round(my - (my + 21 - dy) * cup.lift);
    mug(g, x, y, t, glaze, own);
    reach(round(13 + (x - 15) * cup.reach), round(-11 + (y + 8) * cup.reach), round(-3 * cup.lift));
  } else if (think && t % 13 < 5) {
    // Jotting it down: the tip moves in strokes, the hand follows the line.
    const w = (t % 1.7) / 1.7, x = 14 + round(9 * w), y = -20 + (x >> 1) - 7;
    slab(g, 16, -23, 14, 8, 0, ink);
    slab(g, 16, -23, 13, 7, 0, paper);
    stripe(g, 12, -19, 9, 1, '#a5a3c4');
    stripe(g, 14, -20, round(9 * w), 1, '#4f5684');
    pencil(g, x, y + (floor(t * 11) & 1) + 5, x + 5, y - 4, honey);
    reach(x + 5, y + 3);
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
  else if (type) reach(nx, -16 - nearKey, -(nearKey >> 1));
  else reach(31, -14);
  g.restore();
  g.save();
  g.translate(round(-9 * roll), round(4 * roll));
  chairBack(g, chair, slide);
  bag(g, a.lookExtras?.bag, slide - 11, -17);
  g.restore();
  paperwork(g, a, t);
}
const cupAt = [26, -11];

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
  const move = stance(a),
    pose = move ? null : gesture(a, t, true),
    up = move?.up ?? 0,
    height = round(16 * up);
  const k = a.keyframe,
    tap = k !== undefined,
    idle = resting.has(state);
  const scan = !move && (state === 'reading' || state === 'planning') ? reading(t) : null,
    cup = !move && state === 'waiting' ? sipping((t % 7.4) / 4.6) : null;
  const farKey = tap ? left[k % left.length] : 2,
    nearKey = tap ? right[k % right.length] : 2;
  const breath = sin(t * (idle ? 2.2 : 3.2));
  const nod = round(breath * (scan ? 1 : 3)) + (tap && !nearKey ? 1 : 0) - (pose?.lift ?? 0);
  const rock = round(sin(t * 2) * 2) + (pose?.lean ?? move?.lean ?? 0);
  disc(g, 0, 3, 18, 6, '#33274766');
  if (a.seat % 4 !== 1) {
    // The cushion gives under a sitter and swells again once they are up.
    const puff = round(2 * up), squash = !up && breath > 0.6 ? 1 : 0;
    disc(g, -1, 1, 16 + squash, 6, ink);
    disc(g, -1, 1, 15 + squash, 5, a.seat % 2 ? '#864665' : '#386278');
    disc(g, -1, -1 - puff + squash, 15, 5, a.seat % 2 ? '#eb8b98' : '#59c5bb');
    for (const [x, y] of [[-10, 1], [9, 0], [0, 2]]) box(g, x, y - puff + squash, 3, 1, paper);
  }
  const legs = () => {
    for (const side of [-1, 1]) {
      const x = side * round(9 - 5 * up), end = side * round(3 + up);
      line(g, 0, -4 - height, x, -4 - (height >> 1), 8, ink);
      line(g, x, -4 - (height >> 1), end, 0, 7, ink);
      line(g, 0, -4 - height, x, -4 - (height >> 1), 6, '#534970');
      line(g, x, -4 - (height >> 1), end, 0, 5, '#625986');
      box(g, end - 2, -1, 5, 3, paper);
    }
  };
  if (up > 0.15) legs();
  g.save();
  g.translate(0, -height);
  tail(g, a, t, -4);
  disc(g, 0, -8, 9, 10, ink);
  disc(g, 0, -8, 8, 9, d);
  disc(g, 0, -11, 8, 6, m);
  clothes(g, a, 0, -8);
  const head = idle || t % 4 < 0.18 || cup?.sip ? 7 : state === 'delegating' || move?.turned || (!scan && t % 4 > 3) ? 8 : 6;
  const hx = rock - 2 + (scan ? round(2 * scan.scan) : 0);
  portrait(g, a, t, hx, nod - 23, head, !idle && !move);
  if (a.role === 'lead') crown(g, hx, nod - 34);
  g.restore();
  if (up <= 0.15) legs();
  if (move) {
    // Arms out for balance on the way down, a push off the floor on the way up.
    for (const side of [-1, 1])
      arm(g, side * 6, -12 - height, side * 11, -8 - height, side * (up > 0.8 ? 9 : 13), -3 - round(height * 0.9), side < 0 ? m : d, l, s, z);
    return paperwork(g, a, t, true);
  }
  const phone = state === 'delegating';
  const ask = state === 'blocked';
  if (pose?.far) arm(g, 5, -12, ...pose.far, d, l, s, z);
  if (pose?.near) arm(g, -5, -11, ...pose.near, m, l, s, z);
  else if (ask || phone) {
    arm(g, -6, -12, -12, -11, -13 + rock, phone ? -21 : -32 + nod, m, l, s, z);
    if (phone) line(g, -16 + rock, -27, -12 + rock, -18, 4, coral);
    else {
      box(g, -14, -44, 3, 6, honey);
      box(g, -14, -36, 3, 2, honey);
    }
  } else if (cup) {
    const own = a.lookExtras?.mug || 0,
      x = round(15 - 8 * cup.lift),
      y = round(3 - 14 * cup.lift) + (cup.lift ? nod : 0);
    mug(g, x, y, t, (mugs[own] ?? mugs[0])[0], own);
    arm(g, -5, -11, -3, -5, round(4 + (x - 8) * cup.reach), round(-5 + (y + 2) * cup.reach), m, l, s, z);
  } else if (scan) {
    const red = a.role === 'reviewer';
    page(g, 5, -21 + nod, t, state === 'planning', red);
    arm(g, -5, -11, -3, -5, scan.turn ? 18 - round(14 * scan.turn) : 7, -8 + nod - round(5 * sin(scan.turn * Math.PI)), m, l, s, z);
  } else if (!idle) {
    slab(g, 11, -11, 10, 11, 1, '#b1b1dc', ink, ink);
    if (!pose?.far) arm(g, 4, -12, 8, -9, 12, -8 - (tap ? farKey : 0), d, l, s, z);
    arm(g, -6, -12, -5, -6, 4, -7 - (tap ? nearKey : 0), m, l, s, z);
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
// The drawers a regular earns. The top one opens for whatever is being filed.
const filed = new Set(['large-read', 'compact', 'commit', 'edit']);
function cabinet(g, a) {
  slab(g, 36, 3, 9, 5, 8, ink, '#ac625d', '#794a5b');
  stripe(g, 32, 10, 8, 1, '#794a5b');
  const open = a && (a.accept != null || filed.has(a.cue)) ? round(5 * sin(clamp(a.accept ?? a.cueAge / 2) * Math.PI)) : 0;
  if (open) {
    slab(g, 36 - open, 4 + (open >> 1), 8, 3 + open, 3, paper, '#c9786c', '#794a5b');
    stripe(g, 31 - open, 8 + (open >> 1), 3, 2, honey);
  } else stripe(g, 34, 8, 3, 2, honey);
  stripe(g, 34, 12, 3, 1, honey);
}

// Three sheets out of a folder that has just been handed over. They rock down to the desk
// and lie still.
function landing(g, age) {
  for (let i = 0; i < 3; i++) {
    const k = clamp((age - i * 0.16) / 0.85),
      fade = clamp((1.5 - age) * 4);
    if (!k) continue;
    const swing = round(sin(k * 9 + i) * 7 * (1 - k)),
      x = 16 + i * 7 + swing, y = round(-52 + 32 * k * k) + i * 3;
    g.save();
    g.globalAlpha = fade;
    slab(g, x, y - 1, 12, 8, 0, ink);
    slab(g, x, y, 10, 6, 0, k < 1 ? paper : '#e6dcef');
    stripe(g, x - 3, y + 3, 6, 1, '#9394ba');
    g.restore();
  }
}
// `index` is the place on the floor; the layout decides which desk stands there.
export function drawStation(g, index, a, owner, clock, { still = false, layout, light, effect } = {}) {
  const style = layout?.desks[index] ?? index;
  const t = still ? 0 : clock + ((owner?.seed ?? index) % 401) * 0.13;
  let state = a?.beat || a?.state;
  if (a?.state !== 'blocked' && a?.action)
    state = { smoke: 'error', stretch: 'stretch' }[a.action] ?? state;
  if (a?.keyframe !== undefined) state = 'generating';
  drawDesk(g, style, light?.night);
  const [[left, top, across]] = screens[style];
  if (owner?.project) {
    // The project's flag, on a pole at the monitor's far corner, clear of whoever sits there.
    const x = left + across - 2, y = top + (across >> 1) - 5;
    line(g, x, y, x, y - 20, 3, ink);
    line(g, x, y, x, y - 19, 1, honey);
    box(g, x + 1, y - 21, 11, 11, ink);
    box(g, x + 2, y - 20, 9, 9, projectTape(owner.project));
    drawEmblem(g, owner.project, x + 3, y - 19, ink);
    const tape = projectTape(owner.project);
    stripe(g, 5, -27, 28, 2, tape);
    stripe(g, 6, -26, 5, 1, paper);
  }
  const told = !still && a && effect?.id === a.id ? effect : null;
  // The result itself: a green screen, or one that cuts out twice.
  if (told?.kind === 'passed') screen(g, 'passed', t, index, style);
  else if (told?.kind !== 'failed' || floor(told.k * 6) % 2 === 0) screen(g, told?.kind === 'failed' ? 'error' : state, t, index, style);
  if (owner?.report?.outcome === 'failed') {
    // It stays on until this worker's tests pass.
    const x = left + 4, y = top - 5;
    disc(g, x, y, 5, 4, '#ff829955');
    box(g, x - 2, y - 2, 5, 6, ink);
    box(g, x - 1, y - 1, 3, 3, coral);
    box(g, x - 1, y - 1, 1, 1, paper);
  }
  deskLife(g, style, t, state && !resting.has(state));
  if (owner) belongings(g, owner, t);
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
  if (owner?.visits >= 10) cabinet(g, a);
  houseplant(g, owner?.lookExtras?.plant, t, owner?.visits);
  const chair = chairOf(owner?.lookExtras, style);
  if (a) {
    operator(g, a, state, t, index, chair);
    if (!still && a.reaction === 'return' && a.reactionAge < 1.5) landing(g, a.reactionAge);
  } else {
    const [x, y] = anchors[index];
    // Pushed under the desk while its owner is out, left rolled back beside them.
    const near = owner?.walk ? 1 - min(1, hypot(owner.walk.x - x, owner.walk.y - y) / 32) : 0;
    const out = round(-5 + 14 * near);
    // It goes on turning for a moment, less with every step they take.
    const away = owner?.walk && !still ? hypot(owner.walk.x - x, owner.walk.y - y) : Infinity,
      spin = away < 90 ? round(6 * sin(away * 0.16) * Math.exp(-away / 34)) : 0;
    if (owner) mug(g, ...cupAt, 76, (mugs[owner.lookExtras?.mug] ?? mugs[0])[0], owner.lookExtras?.mug || 0);
    g.save();
    g.translate(-out, out >> 1);
    chairSeat(g, chair, spin, 0, out);
    chairBack(g, chair, -spin);
    bag(g, owner?.lookExtras?.bag, -11 - spin, -17);
    g.restore();
  }
}
