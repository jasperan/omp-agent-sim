// The whole building from across the street, cut open floor by floor. Windows
// are lit only where the records place someone or something at work.
import { box, disc, line } from './workbench.js';
import { colors } from './workers.js';
import { hash } from './profiles.js';
import { palette } from './infrastructure.js';

const { ink, paper, oak, honey, mint, jade, coral, steel, metal } = palette;
const { round, floor, sin, min, max } = Math;
export const width = 640, height = 360;
const middle = 320, shaft = 13;
const tall = { roof: 58, studio: 38, project: 35, podium: 35, ground: 14 }, sign = 9;
const heightOf = (f) => (f.id === 'roof' ? tall.roof : f.type === 'studio' ? tall.studio : f.type === 'project' ? tall.project : tall.podium);
const half = (f) => (f.id === 'roof' || f.type !== 'room' ? 160 : 206);

// Rows of the building, top first, in facade pixels from the top of the roof.
export function layout(floors) {
  const rows = new Map();
  let y = 6;
  for (const f of floors) if (!rows.has(f.level)) {
    rows.set(f.level, y);
    y += heightOf(f);
  }
  const rects = floors.map((f) => {
    const w = half(f), h = heightOf(f), top = rows.get(f.level);
    return { floor: f, x: f.side > 0 ? middle + shaft : middle - w, y: top, w: f.side ? w - shaft : 2 * w, h };
  });
  return { rects, rows, total: y + tall.ground };
}

const themes = {
  library: ['#8a4f46', '#5b343a'], ci: ['#3c7a7b', '#28505c'], git: ['#75557d', '#4a3557'], dock: ['#3b6f91', '#26486a'],
  exchange: ['#466596', '#2b3f69'], operations: ['#5b5491', '#393560'], archive: ['#a5624f', '#6d3f45'], studio: ['#d29a70', '#28636a'],
};
const walls = [['#a86a5c', '#6d4350'], ['#4d8780', '#2d5663'], ['#8b6fa0', '#54436f'], ['#b98652', '#74504a'], ['#5c86a8', '#38557a']];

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
// Just the figure drawn above, for the pointer.
const body = (x, y, worker, floor) => ({ x: x - 5, y: y - 16, w: 10, h: 16, worker, floor, plate: { x, y: y - 22 } });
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
function cup(g, x, y, color) {
  box(g, x - 2, y - 6, 5, 3, color);
  box(g, x, y - 3, 1, 2, color);
  box(g, x - 1, y - 1, 3, 1, color);
}

// Each floor keeps its furniture in the dark, so an idle project is still itself.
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
  // Desks in the west wing, the chill annex for everyone off shift in the east.
  studio(g, x, y, w, b, s) {
    for (let i = 0; i < 6; i++) desk(g, x + 13 + i * 23, b, s.desks[i], s.t + i);
    for (let i = 0; i < 14; i++) box(g, x + 6 + i * 10, y + 2 + (i % 3), 2, 2, [honey, mint, coral][i % 3]);
    const X = middle + shaft;
    box(g, X, y, 160, b - y, '#4a6f86');
    box(g, X, b - 5, 160, 5, '#8a4a5c');
    for (const [d, color] of [[14, '#c55067'], [78, '#2f9c84']]) {
      box(g, X + d, b - 13, 46, 9, color);
      box(g, X + d - 3, b - 9, 52, 8, color);
      box(g, X + d - 3, b - 9, 52, 1, paper + '88');
    }
    box(g, X + 68, b - 22, 1, 22, ink);
    box(g, X + 64, b - 25, 9, 5, honey);
    box(g, X + 28, y + 4, 20, 10, ink);
    box(g, X + 29, y + 5, 18, 8, '#8b6fa0');
    disc(g, X + 41, y + 8, 2, 2, honey);
    pot(g, x + w - 8, b);
  },
};
function projectScene(g, x, y, w, b, s) {
  const n = s.seed, art = x + 33 + (n % 2) * 36;
  box(g, art, y + 4, 18, 12, ink);
  box(g, art + 1, y + 5, 16, 10, ['#e8a45c', '#7fb8c9', '#d9738a', '#8fc48a'][n % 4]);
  box(g, art + 3 + (n % 7), y + 8, 6, 4, paper);
  box(g, x + 8 + (n % 3) * 4, y + 3, 10, 4, [coral, mint, honey][(n >> 4) % 3]);
  box(g, x + w - 44, y + 12, 38, 2, oak);
  for (let i = 0; i < min(5, s.trophies); i++) cup(g, x + w - 38 + i * 7, y + 12, honey);
  if (n % 3) pot(g, x + w - 9, b);
  else {
    box(g, x + w - 15, b - 15, 11, 15, '#5d3437');
    for (let i = 0; i < 6; i++) box(g, x + w - 13 + (i % 3) * 3, b - 13 + (i > 2 ? 7 : 0), 2, 5, [coral, honey, mint][i % 3]);
  }
  for (let i = 0; i < 3; i++) desk(g, x + 24 + i * 36, b, i < s.active, s.t + i);
}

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

let backdrop;
function city(g, scroll) {
  if (!backdrop) {
    backdrop = document.createElement('canvas');
    backdrop.width = width;
    backdrop.height = height + 80;
    const c = backdrop.getContext('2d'), sky = c.createLinearGradient(0, 0, 0, height + 80);
    for (const [k, color] of [[0, '#191737'], [0.45, '#383068'], [0.78, '#8a5385'], [1, '#d98a83']]) sky.addColorStop(k, color);
    box(c, 0, 0, width, height + 80, sky);
    const roll = (n) => hash(`star ${n}`);
    for (let i = 0; i < 160; i++) box(c, roll(i) % width, roll(i + 500) % 250, 1 + (i % 11 === 0), 1, i % 3 ? '#a99ddb' : '#fff0d2');
    disc(c, 72, 62, 21, 21, '#ffe9b5');
    disc(c, 81, 56, 19, 19, '#24204c');
    for (let z = 0; z < 3; z++) for (let i = 0; i < 30; i++) {
      const n = roll(i * 31 + z), w = 17 + (n % 11), x = i * 23 - 12 + z * 7, top = 235 + z * 34 - ((n >> 5) % (110 - z * 28));
      box(c, x, top, w, 440 - top, ['#57427a', '#3a2f5d', '#262148'][z]);
      box(c, x, top, 1, 440 - top, ['#7b5a93', '#4f3f77', '#352c5c'][z]);
      for (let j = top + 5; j < 430; j += 7) for (let k = 3; k < w - 3; k += 5) if ((n + j * 5 + k * 3) % 7 < 2) box(c, x + k, j, 2, 3, z ? '#ffc983' : '#c98fa2');
    }
  }
  g.drawImage(backdrop, 0, -min(80, round(scroll * 0.25)));
}

// `scroll` is how far the view has moved down. Returns hit boxes and where the car is.
export function drawTower(g, tower, scroll, c) {
  city(g, scroll);
  const { rects, rows, total } = layout(tower.floors), dy = total <= height ? height - total : -scroll;
  const streetY = total - tall.ground + dy;
  box(g, 0, streetY, width, height, '#1a1a34');
  box(g, 0, streetY, width, 2, '#8a6a7f');
  for (let x = 20; x < width; x += 92) {
    if (x > 95 && x < 545) continue;
    box(g, x, streetY - 30, 2, 30, ink);
    disc(g, x + 1, streetY - 32, 3, 3, honey);
  }
  const hits = [], lift = tower.lift(c.scene);
  const yOf = (level) => {
    const low = Math.floor(level), k = level - low, y = (n) => {
      const r = rects.find((r) => r.floor.level === n);
      return r ? r.y + r.h - sign + dy : streetY;
    };
    return round(y(low) + (y(min(low + 1, rects[0].floor.level)) - y(low)) * k);
  };

  // An odd number of projects leaves one bay empty, shutters down.
  for (const { floor: f, y, h } of rects)
    if (f.type === 'project' && f.side < 0 && !rects.some((r) => r.floor.level === f.level && r.floor.side > 0)) {
      box(g, middle, y + dy, 163, h, ink);
      box(g, middle, y + dy + 1, 160, h - sign, '#3a3158');
      for (let i = 4; i < h - sign; i += 4) box(g, middle, y + dy + i, 160, 1, '#2b2546');
      box(g, middle, y + dy + h - sign + 1, 163, sign - 2, '#4a3a58');
    }
  for (const { floor: f, x, y: top, w, h } of rects) {
    const y = top + dy, facts = tower.facts(f.id), here = tower.on(f.id, c.scene), lit = c.lit(f);
    const s = { t: c.p, lit, busy: facts.open.length > 0 && lit, ...c.sceneFor(f, facts) };
    if (y > height || y + h < 0) continue;
    if (f.id === 'roof') rooftop(g, x, y + h, s);
    else {
      const b = y + h - sign, [wallpaper, skirting] = themes[f.id] ?? walls[hash(f.name) % walls.length];
      box(g, x - 3, y, w + 6, h, ink);
      box(g, x, y + 1, w, h - sign, wallpaper);
      box(g, x, b - 5, w, 5, skirting);
      g.save();
      g.beginPath();
      g.rect(x, y + 1, w, h - sign);
      g.clip();
      (scenes[f.id] ?? projectScene)(g, x, y + 1, w, b, s);
      g.restore();
      if (!lit) {
        // Moonlight: the furniture stays, the people have gone.
        box(g, x, y + 1, w, h - sign, '#171a3ac8');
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
      for (let i = x + 48; i < x + w - 8; i += 48) if (Math.abs(i - middle) > 24) {
        box(g, i, y + 1, 2, h - sign, ink);
        box(g, i, y + 1, 1, h - sign, lit ? '#c98455' : '#4a4568');
      }
    }
    // The floor itself answers the pointer wherever nobody stands in front of it.
    hits.push({ x: x - 3, y, w: w + 6, h, floor: f.id });
    const annex = f.type === 'studio', feet = y + h - (f.id === 'roof' ? 7 : sign), room = annex ? 8 : floor((w - 34) / 15);
    let shown = 0;
    for (const q of here) {
      const a = c.actor(q.id);
      if (!a || q.slot >= room) continue;
      // At a desk on a project floor, spread out along the others.
      const side = f.side || (annex || q.slot % 2 ? 1 : -1), wing = (f.side ? w : w / 2 - 20) - 24, n = f.side ? q.slot : q.slot >> 1;
      const seat = annex ? middle + 30 + q.slot * 15 : f.type === 'project' ? x + 12 + (q.slot * 36) % (w - 20) + floor(q.slot / 4) * 9
        : (side > 0 && !f.side ? middle + 32 : x + 12) + ((30 + n * 53) % wing);
      const gate = middle + 20 * side, k = q.phase === 'in' ? min(1, q.k) : q.phase === 'out' ? 1 - q.k : 1;
      const at = round(gate + (seat - gate) * k);
      folk(g, at, feet, a, lit ? c.p : 0, (seat > gate) === (q.phase === 'in') ? 1 : -1);
      hits.push(body(at, feet, q.id, f.id));
      shown++;
    }
    if (here.length > shown) c.labels.push({ text: `+${here.length - shown}`, x: x + w - 14, y: y + 10, size: 6, color: paper, bg: ink });
    const chosen = c.hover === f.id;
    if (chosen) for (const [X, Y, W, H] of [[x - 4, y, w + 8, 1], [x - 4, y + h - 1, w + 8, 1], [x - 4, y, 2, h], [x + w + 2, y, 2, h]]) box(g, X, Y, W, H, '#ffe8a0');
    c.labels.push({ text: `${f.number}  ${f.name}`, x: x + 4, y: y + h - sign / 2 + 0.3, size: 6.2, color: lit || chosen ? '#ffedc4' : '#a99bc0', width: w - 40, align: 'left' });
  }

  // The glass shaft runs the whole height, with one car in it.
  const above = rects[0].y + rects[0].h - 34 + dy;
  box(g, middle - shaft, above, shaft * 2, streetY - above, ink);
  box(g, middle - shaft + 2, above, shaft * 2 - 4, streetY - above, '#2c4560');
  for (let y = above; y < streetY; y += 6) box(g, middle - 9, y, 18, 1, '#3d5b78');
  for (const d of [-9, 8]) box(g, middle + d, above, 1, streetY - above, honey);
  for (const [level, y] of rows) if (level < rects[0].floor.level) box(g, middle - shaft, y + dy - 2, shaft * 2, 2, '#8f5b52');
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
  return { hits, total };
}
