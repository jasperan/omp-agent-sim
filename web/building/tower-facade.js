// The whole building from across the street, cut open floor by floor. Windows
// are lit only where the records place someone or something at work.
import { box, disc, line } from '../scene/workbench.js';
import { colors } from '../crew/workers.js';
import { hash } from '../crew/profiles.js';
import { palette } from '../scene/infrastructure.js';
import { blend, clamp, palette as outdoors } from '../scene/city-art.js';
import { moonPhase } from '../scene/stories.js';
import { floors } from './tower-model.js';

const { ink, paper, oak, honey, mint, jade, coral, steel, metal } = palette;
const { round, floor, sin, min, max } = Math;
export const width = 640, height = 360;
const middle = 320, shaft = 13;
const tall = { roof: 58, studio: 142, podium: 35, ground: 14 }, sign = 9;
const loft = 66; // The studio has two levels, drawn at twice the size of the rooms below.
const heightOf = (f) => tall[f.id] ?? tall.podium;
const half = (f) => (f.id === 'roof' || f.type !== 'room' ? 250 : 206);

// Rows of the building, top first, standing on the street at the foot of the view.
const streetY = height - tall.ground, rows = new Map();
let top = streetY;
for (const f of floors.toReversed()) if (!rows.has(f.level)) rows.set(f.level, (top -= heightOf(f)));
const rects = floors.map((f) => {
  const w = half(f);
  return { floor: f, x: f.side > 0 ? middle + shaft : middle - w, y: rows.get(f.level), w: f.side ? w - shaft : 2 * w, h: heightOf(f) };
});

const themes = {
  library: ['#8a4f46', '#5b343a'], ci: ['#3c7a7b', '#28505c'], git: ['#75557d', '#4a3557'], dock: ['#3b6f91', '#26486a'],
  exchange: ['#466596', '#2b3f69'], operations: ['#5b5491', '#393560'], archive: ['#a5624f', '#6d3f45'], studio: ['#d29a70', '#28636a'],
};

// A dozen pixels of somebody: their fur, their jacket and which way they face.
function folk(g, x, y, a, t, dir) {
  const [face, , bright, fur] = colors[a.look], [, , , , , , dye, deep] = colors[a.outfit ?? a.look];
  const bob = t ? round(sin(t * 3 + (a.seed % 7))) : 0;
  box(g, x - 4, y - 7, 8, 7, ink);
  box(g, x - 3, y - 6, 6, 4, dye);
  box(g, x - 3, y - 2, 2, 2, deep);
  box(g, x + 1, y - 2, 2, 2, deep);
  const top = y - 14 + bob;
  box(g, x - 5, top, 10, 8, ink);
  for (const d of [-4, 2]) {
    box(g, x + d - 1, top - 2, 4, 4, ink);
    box(g, x + d, top - 1, 2, 2, bright);
  }
  box(g, x - 4, top + 1, 8, 6, fur);
  box(g, x - 4, top + 1, 8, 1, bright);
  box(g, x + (dir > 0 ? -1 : -4), top + 4, 5, 3, face);
  box(g, x + (dir > 0 ? 0 : -3), top + 3, 1, 2, ink);
  box(g, x + (dir > 0 ? 3 : 0), top + 3, 1, 2, ink);
  if (a.role === 'lead') {
    box(g, x - 3, top - 2, 6, 3, honey);
    box(g, x - 1, top - 4, 2, 2, honey);
  }
}
// Just the figure drawn above, `k` times its size, for the pointer.
const body = (x, y, worker, floor, k = 1) =>
  ({ x: x - 5 * k, y: y - 16 * k, w: 10 * k, h: 16 * k, worker, floor, plate: { x, y: y - 22 * k } });
function twice(g, x, y, paint) {
  g.save();
  g.translate(x, y);
  g.scale(2, 2);
  paint();
  g.restore();
}
function desk(g, x, y, lit, t) {
  box(g, x - 9, y - 7, 19, 3, ink);
  box(g, x - 8, y - 7, 17, 2, oak);
  box(g, x - 7, y - 4, 2, 4, '#7a4240');
  box(g, x + 6, y - 4, 2, 4, '#7a4240');
  box(g, x - 4, y - 16, 11, 9, ink);
  box(g, x - 3, y - 15, 9, 6, lit ? '#1b5a60' : '#262845');
  if (lit) for (let i = 0; i < 3; i++) box(g, x - 2, y - 14 + i * 2, 2 + ((floor(t * 3) + i * 5) % 6), 1, i % 2 ? honey : mint);
}
function pot(g, x, y) {
  box(g, x - 2, y - 4, 5, 4, coral);
  for (const [dx, h] of [[-3, 8], [0, 11], [3, 9]]) line(g, x, y - 4, x + dx, y - h, 2, '#4fb386');
}

// Each floor keeps its furniture in the dark.
const scenes = {
  library(g, x, y, w, b, s) {
    for (let k = 0; k < 4; k++) {
      const X = x + 5 + k * 34;
      box(g, X, b - 24, 30, 24, '#4a2a33');
      for (let j = 0; j < 3; j++) for (let i = 0; i < 9; i++) if ((i * 3 + j + k) % 7) box(g, X + 2 + i * 3, b - 22 + j * 8, 2, 6, [coral, honey, jade, '#567fb8', paper][(i + j * 2 + k) % 5]);
      for (let j = 1; j < 4; j++) box(g, X, b - 25 + j * 8, 30, 1, oak);
    }
    const u = x + 40 + (s.busy && s.t ? round(28 * sin(s.t * 0.4)) : 0);
    line(g, u, b, u + 6, b - 25, 2, honey);
    line(g, u + 7, b, u + 13, b - 25, 2, honey);
    for (let i = 1; i < 5; i++) box(g, u + i, b - i * 5, 8, 1, honey);
    disc(g, x + w - 24, b - 12, 6, 6, s.busy ? '#5cc6cb' : steel);
    box(g, x + w - 25, b - 6, 3, 6, oak);
  },
  ci(g, x, y, w, b, s) {
    box(g, x + 8, b - 9, w - 40, 3, steel);
    const step = s.busy ? floor(s.t * 10) % 8 : 0;
    for (let i = step; i < w - 42; i += 8) box(g, x + 9 + i, b - 9, 3, 1, ink);
    if (s.busy) for (let i = 0; i < 3; i++) box(g, x + 10 + ((floor(s.t * 14) + i * 22) % 62), b - 14, 7, 5, paper);
    box(g, x + 74, b - 25, 30, 25, ink);
    box(g, x + 75, b - 24, 28, 23, '#6fa3aa');
    box(g, x + 79, b - 20, 20, 8, s.busy ? '#1b5a60' : '#26344f');
    if (s.busy) for (let i = 0; i < 18; i += 2) box(g, x + 80 + i, b - 16 + round(2 * sin(i + s.t * 8)), 2, 1, mint);
    box(g, x + w - 30, b - 22, 12, 5, coral);
    for (const [d, color] of [[-30, mint], [-14, coral]]) box(g, x + w + d, b - 5, 13, 5, color);
    for (let i = 0; i < min(5, s.pass); i++) box(g, x + w - 28, b - 7 - i * 2, 9, 1, paper);
    for (let i = 0; i < min(5, s.fail); i++) box(g, x + w - 12, b - 7 - i * 2, 9, 1, paper);
  },
  git(g, x, y, w, b, s) {
    box(g, x + 5, b - 25, 88, 25, '#3a2843');
    for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) {
      box(g, x + 7 + i * 11, b - 23 + j * 12, 9, 10, ink);
      if (j * 8 + i < s.commits) {
        box(g, x + 8 + i * 11, b - 19 + j * 12, 7, 6, '#c98350');
        box(g, x + 11 + i * 11, b - 19 + j * 12, 1, 6, paper);
      }
    }
    for (let i = 0; i < 3; i++) {
      const X = x + 104 + i * 12;
      box(g, X, y, 7, b - y, '#a9e9f055');
      box(g, X + 1, y, 1, b - y, '#d8fbff');
      for (const h of [6, 20]) box(g, X - 1, b - h, 9, 2, honey);
      if (s.pushing && i === 0) box(g, X + 1, b - 12 - (floor(s.t * 12) % 12), 5, 6, oak);
    }
    box(g, x + w - 46, b - 9, 34, 3, oak);
    box(g, x + w - 44, b - 6, 2, 6, oak);
    box(g, x + w - 16, b - 6, 2, 6, oak);
    box(g, x + w - 38, b - 11, 12, 2, paper);
    line(g, x + w - 30, b - 12, x + w - 24, b - 17, 2, coral);
  },
  dock(g, x, y, w, b, s) {
    for (const [dx, h, color] of [[8, 0, '#4a6280'], [32, 0, '#566f8b'], [8, 9, '#3f5674']]) {
      box(g, x + dx, b - 9 - h, 22, 9, ink);
      box(g, x + dx + 1, b - 8 - h, 20, 7, color);
    }
    for (let i = 0; i < min(4, s.boxes); i++) {
      box(g, x + 60 + (i % 2) * 24, b - 9 - (i >> 1) * 9, 22, 9, ink);
      box(g, x + 61 + (i % 2) * 24, b - 8 - (i >> 1) * 9, 20, 7, [jade, coral, honey, '#d85f6c'][i]);
    }
    box(g, x + 50, b - 25, 74, 3, honey);
    for (const d of [52, 120]) box(g, x + d, b - 25, 2, 25, oak);
    const u = x + 84 + (s.busy ? round(18 * sin(s.t)) : 0);
    box(g, u, b - 22, 1, 6, paper);
    if (s.busy) box(g, u - 7, b - 16, 15, 7, jade);
    const X = x + w - 34;
    box(g, X - 12, b - 3, 28, 3, metal);
    box(g, X, b - 17, 6, 14, paper);
    box(g, X + 1, b - 20, 4, 4, coral);
    box(g, X - 2, b - 7, 2, 4, coral);
    box(g, X + 6, b - 7, 2, 4, coral);
  },
  exchange(g, x, y, w, b, s) {
    for (let k = 0; k < 4; k++) {
      box(g, x + 6 + k * 15, b - 25, 12, 25, ink);
      for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) box(g, x + 8 + k * 15 + i * 3, b - 23 + j * 5, 2, 2, s.busy && (floor(s.t * 6) + i + j + k) % 4 === 0 ? mint : '#53678f');
    }
    s.providers.slice(0, 3).forEach(({ provider, streaming }, i) => {
      const X = x + 78 + i * 38, hue = { anthropic: '#d9653f', deepseek: '#4a78ee', openai: '#1c9b86' }[provider] ?? '#8a7aa8';
      box(g, X, b - 10, 30, 10, hue);
      for (let j = 0; j < 5; j++) box(g, X + j * 6, b - 24, 6, 5, j % 2 ? paper : hue);
      for (const d of [0, 28]) box(g, X + d, b - 19, 2, 10, oak);
      disc(g, X + 15, b - 14, 2, 2, streaming ? mint : metal);
    });
  },
  operations(g, x, y, w, b, s) {
    for (let i = 0; i < 6; i++) {
      const X = x + 8 + (i % 3) * 36, Y = b - 26 + floor(i / 3) * 11, q = s.projects[i];
      box(g, X, Y, 32, 9, ink);
      box(g, X + 1, Y + 1, 30, 7, q?.active ? '#1b5a60' : '#23274a');
      for (let j = 0; j < min(7, q?.active ?? 0); j++) box(g, X + 3 + j * 4, Y + 3, 2, 4, mint);
    }
    disc(g, x + w - 38, b - 9, 22, 4, ink);
    disc(g, x + w - 38, b - 10, 21, 3, oak);
    box(g, x + w - 40, b - 7, 5, 7, '#7a4240');
    for (let i = 0; i < 4; i++) box(g, x + w - 42 + (i > 1 ? 1 : 0), b - 14 - i * 3, i > 1 ? 7 : 9, 2, '#7ff7e8');
  },
  archive(g, x, y, w, b, s) {
    for (let k = 0; k < 2; k++) {
      const X = x + 8 + k * 44;
      box(g, X, b - 24, 40, 24, '#4a2a33');
      for (let i = 0; i < 8; i++) {
        box(g, X + 2 + (i % 4) * 9, b - 22 + (i >> 2) * 12, 8, 10, ink);
        if (k * 8 + i < s.boxes) box(g, X + 3 + (i % 4) * 9, b - 18 + (i >> 2) * 12, 6, 6, '#d08b5c');
      }
    }
    // Card index, packing table and a stack of flat cartons.
    for (const X of [x + 112, middle + 36, middle + 82]) {
      box(g, X, b - 22, 42, 22, '#6d3c40');
      for (let i = 0; i < 12; i++) {
        box(g, X + 2 + (i % 4) * 10, b - 20 + floor(i / 4) * 7, 8, 5, '#a5684a');
        box(g, X + 5 + (i % 4) * 10, b - 18 + floor(i / 4) * 7, 2, 1, honey);
      }
    }
    box(g, x + w - 68, b - 11, 40, 3, oak);
    for (const d of [66, 32]) box(g, x + w - d, b - 8, 2, 8, '#7a4240');
    for (let i = 0; i < 3; i++) box(g, x + w - 58, b - 13 - i * 2, 20, 1, i % 2 ? '#a9623f' : '#d9a06b');
    pot(g, x + w - 12, b);
  },
  // Every project's desks in the west wing, the chill annex for everyone off shift in the east.
  studio(g, x, y, w, b, s) {
    const wing = w / 2 - shaft, X = middle + shaft, up = b - loft;
    box(g, X, y, wing, b - y, '#4a6f86');
    for (const [left, floorColor] of [[x, '#28636a'], [X, '#8a4a5c']]) for (const level of [up, b]) {
      // Tall windows with the same sky as outside.
      for (let i = 0; i < 4; i++) {
        const u = left + 10 + i * 57;
        box(g, u, level - 60, 46, 27, ink);
        box(g, u + 1, level - 59, 44, 25, s.sky.sky);
        box(g, u + 1, level - 46, 44, 12, s.sky.horizon);
        for (let j = 0; j < 6; j++) {
          const h = 5 + (hash(`pane ${u} ${level} ${j}`) % 12);
          box(g, u + 1 + j * 8, level - 34 - h, j < 5 ? 7 : 4, h, s.sky.mid);
        }
        box(g, u + 22, level - 60, 2, 27, ink);
        box(g, u - 1, level - 33, 48, 2, oak);
      }
      box(g, left, level - 6, wing, 6, floorColor);
      for (let i = 0; i < 22; i++) box(g, left + 5 + i * 11, level - 63 + (i % 3), 2, 2, [honey, mint, coral][i % 3]);
    }
    for (let i = 0; i < 12; i++) {
      const at = spot(i);
      twice(g, x + 20 + at.col * 37, at.up ? up : b, () => desk(g, 0, 0, s.desks[i], s.t + i));
    }
    // Sofas and a reading lamp downstairs; futons, books and the arcade in the loft.
    const sofa = (u, color) => twice(g, X + u, b, () => {
      box(g, 3, -13, 46, 9, color);
      box(g, 0, -9, 52, 8, color);
      box(g, 0, -9, 52, 1, paper + '88');
    });
    sofa(4, '#c55067');
    sofa(124, '#2f9c84');
    box(g, X + 115, b - 44, 2, 44, ink);
    box(g, X + 107, b - 50, 18, 10, honey);
    for (const [i, color] of [coral, jade, '#8b6fa0'].entries()) {
      box(g, X + 6 + i * 50, up - 9, 44, 7, color);
      box(g, X + 6 + i * 50, up - 12, 12, 5, paper);
    }
    box(g, X + 160, up - 32, 38, 32, '#4a2a33');
    for (let j = 0; j < 3; j++) for (let i = 0; i < 8; i++)
      box(g, X + 163 + i * 4, up - 29 + j * 10, 3, 8, [coral, honey, jade, '#567fb8', paper][(i + j * 2) % 5]);
    box(g, X + 206, up - 34, 22, 34, ink);
    box(g, X + 207, up - 33, 20, 32, '#93465c');
    box(g, X + 210, up - 29, 14, 11, s.lit ? '#1b5a60' : '#262845');
    box(g, X + 212, up - 14, 10, 2, honey);
    // The loft floor and its rail stop at the elevator.
    for (const left of [x, X]) {
      box(g, left, up, wing, 5, oak);
      box(g, left, up, wing, 1, honey);
      box(g, left, up + 5, wing, 1, ink);
    }
  },
};

function rooftop(g, x, b, s) {
  box(g, x, b - 5, 320, 5, '#8b5a68');
  box(g, x, b - 6, 320, 1, honey);
  box(g, x + 12, b - 8, 122, 3, '#4c9b69');
  // Greenhouse, beds, fairy lights, telescope.
  box(g, x + 18, b - 30, 48, 23, '#8fe8d044');
  for (let i = 0; i <= 48; i += 12) box(g, x + 18 + i, b - 30, 1, 23, '#e8fff4');
  for (let i = 0; i < 24; i++) for (const d of [i, 47 - i]) box(g, x + 18 + d, b - 31 - (i >> 1), 1, 1, '#e8fff4');
  for (let i = 0; i < 7; i++) {
    line(g, x + 22 + i * 6, b - 8, x + 22 + i * 6, b - 15 - (i % 3) * 3, 1, '#2f8d70');
    disc(g, x + 22 + i * 6, b - 16 - (i % 3) * 3, 2, 2, i % 2 ? '#4fb386' : '#6fcf8e');
  }
  for (let i = 0; i < 6; i++) disc(g, x + 78 + i * 8, b - 12 + (i % 2), 2, 2, [coral, honey, paper][i % 3]);
  for (const X of [74, 138]) box(g, x + X, b - 34, 2, 28, ink);
  for (let i = 0; i <= 16; i++) box(g, x + 75 + i * 4, b - 33 + round(7 * sin((i / 16) * Math.PI)), 2, 2, s.t && sin(s.t * 1.5 + i) < -0.5 ? '#6d5a6e' : [honey, mint, coral][i % 3]);
  line(g, x + 146, b - 6, x + 151, b - 18, 1, ink);
  line(g, x + 156, b - 6, x + 151, b - 18, 1, ink);
  line(g, x + 144, b - 16, x + 158, b - 26, 4, coral);
  // Head house of the elevator.
  box(g, middle - 17, b - 36, 34, 32, ink);
  box(g, middle - 16, b - 35, 32, 30, '#8b5a68');
  box(g, middle - 16, b - 35, 32, 3, '#e0a08a');
  box(g, middle - 1, b - 49, 2, 14, ink);
  box(g, middle - 1, b - 51, 2, 3, s.t && floor(s.t * 0.8) % 2 ? coral : '#7a3f4c');
  // Dish and dome.
  const X = x + 204;
  box(g, X - 1, b - 20, 3, 15, steel);
  for (let i = 0; i < 9; i++) line(g, X - 8 + i, b - 30 + i, X - 3 + i, b - 18 + (i >> 1), 2, i % 2 ? '#d5e6ea' : '#a7c2cc');
  line(g, X, b - 24, X + 8, b - 33, 1, honey);
  if (s.busy) for (let i = 0; i < 3; i++) {
    const k = s.t ? (s.t * 0.6 + i / 3) % 1 : i / 3;
    line(g, X + 11 + round(12 * k), b - 38 - round(12 * k), X + 15 + round(12 * k), b - 33 - round(12 * k), 1, honey);
  }
  const D = x + 268;
  box(g, D - 27, b - 20, 54, 15, '#a86a62');
  for (const d of [-20, -6, 10]) box(g, D + d, b - 15, 7, 7, s.lit ? '#ffe3a0' : '#4a3a5f');
  for (let i = 0; i < 25; i++) {
    const w = round(27 * Math.sqrt(1 - (i / 25) ** 2));
    box(g, D - w, b - 20 - i, 2 * w, 1, '#5b8f9c');
    box(g, D - w, b - 20 - i, round(w * 0.7), 1, '#8fc9cc');
  }
  line(g, D + 4, b - 22, D + 15, b - 48, 5, ink);
  line(g, D + 4, b - 22, D + 15, b - 48, 3, '#e0a267');
}

// Places in the studio fill both levels evenly, with a gap between neighbours at first.
const spot = (slot) => {
  const n = slot >> 1, up = slot % 2;
  return { up, col: n < 3 ? 2 * n + up : 2 * n - 5 - up };
};

// The town under the office's own light: the same colors, sun, moon and share of lit
// windows as behind the rooftop. Repainted only when the light has visibly moved.
let backdrop, dressed, sky;
export function city(g, light, now) {
  const day = round(clamp(light.day) * 12) / 12, night = round(clamp(light.night) * 12) / 12;
  const key = [day, night, light.east, round(light.sun * 40), floor(now / 3_600_000)].join();
  if (dressed !== key) {
    dressed = key;
    backdrop ??= document.createElement('canvas');
    backdrop.width = width;
    backdrop.height = height;
    sky = outdoors({ day, night });
    const c = backdrop.getContext('2d'), shade = c.createLinearGradient(0, 0, 0, height);
    for (const [k, color] of [[0, sky.zenith], [0.5, sky.sky], [1, sky.horizon]]) shade.addColorStop(k, color);
    box(c, 0, 0, width, height, shade);
    const roll = (n) => hash(`star ${n}`);
    if (night) {
      c.globalAlpha = night;
      for (let i = 0; i < 160; i++) box(c, roll(i) % width, roll(i + 500) % 250, 1 + (i % 11 === 0), 1, i % 3 ? '#a99ddb' : '#fff0d2');
      const phase = moonPhase(now), k = Math.cos(phase * 2 * Math.PI), r = 14;
      disc(c, 36, 40, r, r, blend(sky.zenith, '#8f8fc0', 0.22));
      for (let i = -r; i <= r; i++) {
        const w = Math.sqrt(r * r - i * i), a = round(phase < 0.5 ? k * w : -w), b = round(phase < 0.5 ? w : -k * w);
        if (b > a) box(c, 36 + a, 40 + i, b - a, 1, '#f6e9cb');
      }
      c.globalAlpha = 1;
    }
    if (night < 1) {
      // Low in the east at dawn, high at noon, low in the west at dusk.
      const x = light.east ? 36 : 604, y = round(200 - 165 * clamp(light.sun));
      c.globalAlpha = 1 - night;
      const halo = c.createRadialGradient(x, y, 4, x, y, 60);
      halo.addColorStop(0, day > 0.5 ? '#fff0c088' : '#ffb27a99');
      halo.addColorStop(1, '#ffb27a00');
      box(c, x - 60, y - 60, 120, 120, halo);
      disc(c, x, y, 14, 14, day > 0.5 ? '#f6ecc9' : '#ffd29a');
      c.globalAlpha = 1;
    }
    for (let z = 0; z < 3; z++) for (let i = 0; i < 30; i++) {
      const n = roll(i * 31 + z), w = 17 + (n % 11), x = i * 23 - 12 + z * 7, top = 235 + z * 34 - ((n >> 5) % (110 - z * 28));
      box(c, x, top, w, height - top, [sky.far, sky.mid, sky.low][z]);
      box(c, x, top, 1, height - top, [sky.farEdge, sky.midEdge, sky.mid][z]);
      for (let j = top + 5; j < height; j += 7) for (let k = 3; k < w - 3; k += 5)
        if ((n + j * 5 + k * 3) % 100 < 60 * sky.awake) box(c, x + k, j, 2, 3, z ? sky.lamp : blend(sky.lamp, sky.far, 0.5));
    }
  }
  g.drawImage(backdrop, 0, 0);
  return sky;
}
export function street(g, sky, dusk, lamps) {
  box(g, 0, streetY, width, height, sky.low);
  box(g, 0, streetY, width, 2, sky.trim);
  for (const x of lamps) {
    box(g, x, streetY - 30, 2, 30, ink);
    disc(g, x + 1, streetY - 32, 3, 3, dusk > 0.3 ? honey : steel);
  }
}

// Returns the hit boxes, backmost first.
export function drawTower(g, tower, c) {
  city(g, c.light, c.now);
  const dusk = 1 - clamp(c.light.day);
  street(g, sky, dusk, [20, 572]);
  const hits = [], lift = tower.lift(c.scene);
  const yOf = (level) => {
    const low = Math.floor(level), k = level - low, y = (n) => {
      const r = rects.find((r) => r.floor.level === n);
      return r ? r.y + r.h - sign : streetY;
    };
    return round(y(low) + (y(min(low + 1, rects[0].floor.level)) - y(low)) * k);
  };

  for (const { floor: f, x, y, w, h } of rects) {
    const facts = tower.facts(f.id), here = tower.on(f.id, c.scene), lit = c.lit(f);
    const s = { t: c.p, lit, sky, busy: facts.open.length > 0 && lit, ...c.sceneFor(f, facts) };
    if (f.id === 'roof') {
      box(g, x - 3, y + h - 5, w + 6, 5, '#6a4354');
      box(g, x - 3, y + h - 6, w + 6, 1, honey);
      for (const d of [14, 40, w - 40, w - 14]) pot(g, x + d, y + h - 6);
      rooftop(g, middle - 160, y + h, s);
    } else {
      const b = y + h - sign, [wallpaper, skirting] = themes[f.id];
      box(g, x - 3, y, w + 6, h, ink);
      box(g, x, y + 1, w, h - sign, wallpaper);
      box(g, x, b - 5, w, 5, skirting);
      g.save();
      g.beginPath();
      g.rect(x, y + 1, w, h - sign);
      g.clip();
      scenes[f.id](g, x, y + 1, w, b, s);
      g.restore();
      if (!lit) {
        // Nobody in: the furniture stays, in as much daylight as there is.
        g.globalAlpha = 0.45 + 0.33 * dusk;
        box(g, x, y + 1, w, h - sign, '#171a3a');
        g.globalAlpha = 1;
        for (let i = 0; i < 9; i++) box(g, x + 10 + i * 2, y + 3 + i * 2, 14, 1, '#8fa3ea22');
      } else {
        const shine = g.createLinearGradient(0, y, 0, b);
        shine.addColorStop(0, '#ffe8a055');
        shine.addColorStop(1, '#ffe8a000');
        box(g, x, y + 1, w, h - sign, shine);
      }
      box(g, x - 3, b, w + 6, sign, ink);
      box(g, x - 3, b + 1, w + 6, sign - 2, lit ? '#8f5b52' : '#4a3a58');
      box(g, x - 3, b + 1, w + 6, 1, lit ? honey : '#7f6d92');
      if (f.type !== 'studio') for (let i = x + 48; i < x + w - 8; i += 48) if (Math.abs(i - middle) > 24) {
        box(g, i, y + 1, 2, h - sign, ink);
        box(g, i, y + 1, 1, h - sign, lit ? '#c98455' : '#4a4568');
      }
    }
    // The floor itself answers the pointer wherever nobody stands in front of it.
    hits.push({ x: x - 3, y, w: w + 6, h, floor: f.id });
    const studio = f.type === 'studio', feet = y + h - (f.id === 'roof' ? 7 : sign);
    let shown = 0;
    for (const q of here) {
      const a = c.actor(q.id);
      if (!a || q.slot >= (studio ? 12 : floor((w - 34) / 15))) continue;
      // In the studio, at a desk or in the annex. Elsewhere, spread out.
      const side = f.side || ((studio ? q.off : q.slot % 2) ? 1 : -1), wing = (f.side ? w : w / 2 - 20) - 24, n = f.side ? q.slot : q.slot >> 1;
      const seat = !studio ? (side > 0 && !f.side ? middle + 32 : x + 12) + ((30 + n * 53) % wing)
        : (q.off ? middle + shaft + 22 : x + 39) + spot(q.slot).col * 37;
      const gate = middle + 20 * side, k = q.phase === 'in' ? min(1, q.k) : q.phase === 'out' ? 1 - q.k : 1;
      const at = round(gate + (seat - gate) * k);
      const facing = (seat > gate) === (q.phase === 'in') ? 1 : -1, size = studio ? 2 : 1,
        stand = studio && spot(q.slot).up ? feet - loft : feet;
      if (studio) twice(g, at, stand, () => folk(g, 0, 0, a, lit ? c.p : 0, facing));
      else folk(g, at, stand, a, lit ? c.p : 0, facing);
      hits.push(body(at, stand, q.id, f.id, size));
      shown++;
    }
    if (here.length > shown) c.labels.push({ text: `+${here.length - shown}`, x: x + w - 14, y: y + 10, size: 6, color: paper, bg: ink });
    const chosen = c.hover === f.id;
    if (chosen) for (const [X, Y, W, H] of [[x - 4, y, w + 8, 1], [x - 4, y + h - 1, w + 8, 1], [x - 4, y, 2, h], [x + w + 2, y, 2, h]]) box(g, X, Y, W, H, '#ffe8a0');
    c.labels.push({ text: `${f.number}  ${f.name}`, x: x + 4, y: y + h - sign / 2 + 0.3, size: 6.2, color: lit || chosen || f.id === 'roof' ? '#ffedc4' : '#a99bc0', width: w - 40, align: 'left' });
  }

  // Oak braces carry the studio where it reaches past the rooms below.
  const under = rows.get(tower.floor('studio').level) + tall.studio;
  for (const side of [-1, 1]) for (const d of [0, 22]) line(g, middle + side * (209 + d), under + 26 - d, middle + side * (232 + d / 2), under, 4, oak);
  // The glass shaft runs the whole height, with one car in it.
  const above = rects[0].y + rects[0].h - 34;
  box(g, middle - shaft, above, shaft * 2, streetY - above, ink);
  box(g, middle - shaft + 2, above, shaft * 2 - 4, streetY - above, '#2c4560');
  for (let y = above; y < streetY; y += 6) box(g, middle - 9, y, 18, 1, '#3d5b78');
  for (const d of [-9, 8]) box(g, middle + d, above, 1, streetY - above, honey);
  for (const [level, y] of rows) if (level < rects[0].floor.level) box(g, middle - shaft, y - 2, shaft * 2, 2, '#8f5b52');
  const y = yOf(lift.level);
  box(g, middle, above, 1, max(0, y - 25 - above), paper);
  box(g, middle - 11, y - 25, 22, 26, ink);
  box(g, middle - 10, y - 24, 20, 24, '#ffe3a0');
  const rider = lift.rider && c.actor(lift.rider);
  if (rider) {
    folk(g, middle, y, rider, c.p, 1);
    hits.push(body(middle, y, rider.id));
  }
  const leaf = round(9 * (1 - lift.open));
  for (const X of [middle - 10, middle + 10 - leaf]) box(g, X, y - 24, leaf, 24, rider ? '#d58a4f66' : '#d58a4f');
  // Street door and awning.
  for (let i = 0; i < 8; i++) box(g, middle - 32 + i * 8, streetY - 4, 8, 5, i % 2 ? paper : coral);
  return hits;
}
