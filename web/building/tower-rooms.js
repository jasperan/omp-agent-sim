// The special floors from the inside. Each room has furniture that never
// changes, and machinery that moves only for work the records show.
import { box, disc, line, slab, stripe } from '../scene/workbench.js';
import { drawWalker } from '../crew/gait.js';
import { pocket, tail } from '../crew/life.js';
import { crate, palette, parcel, workProp } from '../scene/infrastructure.js';
import { providerIcon } from '../crew/badges.js';

export const width = 640, height = 360;
const { ink, paper, oak, honey, mint, jade, coral, steel, metal } = palette;
const { round, floor, sin, cos, min, max, PI } = Math;
// The back corner, and the two walls running away from it: u to the right, v to the left.
const X = 288, Y = 88, U = 300, V = 236, wall = 76;
const at = (u, v) => [X + u - v, Y + (u + v) / 2];
const ease = (k) => k * k * (3 - 2 * k);
const part = (value, from, length) => max(0, min(1, (value - from) / length));

// A plank of colour on a face that runs along u (faceU) or v (faceV), `h` above the floor.
const faceU = (g, u, v, h, w, tall, color) => stripe(g, X + u - v, Y + floor((u + v) / 2) - h, w, tall, color);
const faceV = (g, u, v, h, w, tall, color) => stripe(g, X + u - v - w, Y + floor((u + v + w) / 2) - h, w, tall, color, -1);
// A block standing on the floor, with an ink outline.
function block(g, u, v, w, d, h, top, front, side, lift = 0) {
  const [x, y] = at(u, v);
  slab(g, x, y - h - lift - 1, w + 1, d + 1, h + 2, ink, ink, ink);
  slab(g, x, y - h - lift, w, d, h, top, front, side);
}
function flat(g, u, v, w, d, color) {
  slab(g, ...at(u, v), w, d, 0, color);
}
function glow(g, x, y, r, color) {
  const shade = g.createRadialGradient(x, y, 0, x, y, r);
  shade.addColorStop(0, color);
  shade.addColorStop(1, color.slice(0, 7) + '00');
  box(g, x - r, y - r, 2 * r, 2 * r, shade);
}
function lamp(g, x, y, color, lit = true) {
  disc(g, x, y, 3, 3, ink);
  disc(g, x, y, 2, 2, lit ? color : metal);
  if (lit) box(g, x - 1, y - 1, 1, 1, paper);
}
const mixed = (n) => (Math.imul(n ^ (n >>> 7), 2654435761) >>> 0) % 997;

// Night over the city, seen through a pane on either wall.
function pane(g, side, s, h, w, tall) {
  const face = side === 'u' ? (off, H, n, t, c) => faceU(g, s + off, 0, H, n, t, c) : (off, H, n, t, c) => faceV(g, 0, s + off, H, n, t, c);
  face(-3, h + 3, w + 6, tall + 6, ink);
  face(-2, h + 2, w + 4, tall + 4, oak);
  const bands = ['#2b2754', '#463a71', '#704d85', '#a86488'];
  bands.forEach((color, i) => face(0, h - round((i * tall) / 4), w, round(tall / 4) + 1, color));
  for (let i = 0; i < w - 5; i += 8) {
    const n = mixed(s * 31 + i + (side === 'u' ? 7 : 0)), up = 6 + (n % (tall - 12));
    face(i, up + h - tall, 8, up, '#2a2548');
    for (let j = 3; j < up - 2; j += 4) if ((n + j) % 3 === 0) face(i + 2 + (n % 3), h - tall + up - j, 2, 2, '#ffcf8a');
    if (n % 4 === 0) face(i + 3, h - 3 - (n % 6), 1, 1, '#ffeeda');
  }
  for (let i = 28; i < w - 6; i += 28) face(i, h, 2, tall, ink);
}
const doorV = 150;
function shell(g, { floor: tiles, seam, wallpaper, trim, band, tile = 24 }) {
  const [x, y] = at(0, 0);
  slab(g, x, y, U, V, 7, ink, '#1b3040', '#28465a');
  for (let v = 0; v < V; v += tile)
    for (let u = 0; u < U; u += tile * 2) {
      const n = mixed(u * 13 + v), w = min(tile * 2, U - u), d = min(tile, V - v);
      flat(g, u, v, w, d, seam);
      flat(g, u, v, w - 1, d - 1, tiles[n % tiles.length]);
    }
  for (const [face, long] of [[(h, t, c) => faceU(g, 0, 0, h, U, t, c), U], [(h, t, c) => faceV(g, 0, 0, h, V, t, c), V]]) {
    face(wall + 2, wall + 2, ink, long);
    face(wall, wall, wallpaper);
    face(wall, 3, trim);
    face(24, 2, trim);
    face(22, 20, band);
    face(4, 4, ink);
  }
}
// Brass elevator doors on the left wall. The gap opens for whoever comes and goes.
function elevator(g, open, u = 0) {
  const v = doorV - 22;
  faceV(g, u, v - 4, 66, 52, 66, ink);
  faceV(g, u, v - 2, 64, 48, 64, '#8a5548');
  faceV(g, u, v, 57, 44, 57, ink);
  faceV(g, u, v + 2, 55, 40, 55, '#ffe3a0');
  const leaf = 20 - round(17 * open);
  for (const from of [v + 2, v + 42 - leaf]) {
    faceV(g, u, from, 55, leaf, 55, '#d58a4f');
    faceV(g, u, from, 55, leaf, 2, honey);
    if (leaf > 8) faceV(g, u, from + 3, 48, leaf - 6, 40, '#b86f49');
  }
  faceV(g, u, v + 14, 70, 16, 8, ink);
  faceV(g, u, v + 16, 68, 12, 4, open ? mint : honey);
  if (open > 0.3) {
    const [x, y] = at(u + 4, doorV);
    slab(g, x, y - 8, 22, 30, 0, '#ffe8a540');
  }
}

const books = ['#d85f4c', '#e6a24a', '#3f9c8c', '#567fb8', '#9a64a8', '#efe0c0', '#b8495f', '#6aa35f'];
function bookcase(g, u, v, w, h) {
  block(g, u, v, w, 13, h, '#a5684a', '#5d3437', '#4a2a33');
  for (let shelf = 0; shelf < floor((h - 6) / 14); shelf++) {
    const H = h - 4 - shelf * 14;
    faceU(g, u + 2, v + 13, H, w - 4, 12, '#2c1d2f');
    for (let i = 3; i < w - 6; ) {
      const n = mixed(u * 17 + shelf * 101 + i), thick = 2 + (n % 3), tall = 7 + (n % 4);
      if (n % 9) faceU(g, u + i, v + 13, H - 12 + tall, thick, tall, books[n % books.length]);
      if (n % 9 && thick > 2) faceU(g, u + i + 1, v + 13, H - 14 + tall, 1, 3, '#ffe9b9');
      i += thick + 1;
    }
    faceU(g, u + 1, v + 13, H - 12, w - 2, 2, '#c98455');
  }
}
function plant(g, u, v, s = 1) {
  const [x, y] = at(u, v);
  disc(g, x, y, 9 * s, 3, '#17132966');
  box(g, x - 6, y - 10, 13, 10, ink);
  box(g, x - 5, y - 9, 11, 8, '#c5684f');
  box(g, x - 5, y - 9, 11, 2, '#e99266');
  for (let i = -3; i <= 3; i++) {
    const X = x + i * 4 * s, top = y - 24 * s + Math.abs(i) * 3;
    line(g, x, y - 10, X, top, 2, '#256b57');
    disc(g, X, top, 3, 4, i % 2 ? '#4fb386' : '#2f8d70');
  }
}
function deskLamp(g, x, y, shade = '#2f9c84', lit = true) {
  if (lit) glow(g, x, y - 2, 26, '#ffe29a66');
  box(g, x - 4, y - 2, 9, 3, ink);
  box(g, x, y - 13, 1, 12, honey);
  disc(g, x, y - 14, 7, 3, ink);
  disc(g, x, y - 15, 6, 2, shade);
  if (lit) box(g, x - 5, y - 13, 11, 1, '#fff0b5');
}
function screen(g, u, v, h, w, tall, color = '#1b2f45') {
  faceU(g, u - 2, v, h + 2, w + 4, tall + 4, ink);
  faceU(g, u - 1, v, h + 1, w + 2, tall + 2, steel);
  faceU(g, u, v, h, w, tall, color);
}
const count = (facts, kind, result = 'done') => facts.log.filter((r) => r.kind === kind && r.result === result).length;
const newest = (facts, kinds) => facts.log.find((r) => kinds.includes(r.kind));
const since = (r, c) => (r ? (c.still ? Infinity : max(0, (c.now - r.at) / 1000)) : Infinity);
const opened = (facts, ...kinds) => facts.open.filter((o) => kinds.includes(o.kind));

const paint = {
  library: {
    fixed(g) {
      shell(g, { floor: ['#7d4b41', '#88533f', '#744340', '#91594a'], seam: '#5b343a', wallpaper: '#27464c', trim: '#c98455', band: '#4b2b38' });
      flat(g, 66, 62, 176, 142, '#33253f');
      flat(g, 68, 64, 172, 138, '#b04f4c');
      flat(g, 74, 70, 160, 126, '#d9875a');
      flat(g, 77, 73, 154, 120, '#7d3548');
      for (const u of [8, 80, 152, 224]) bookcase(g, u, 3, 66, 68);
      // An atlas page, pinned where the voyages went.
      faceV(g, 0, 26, 68, 78, 44, ink);
      faceV(g, 0, 28, 66, 74, 40, '#d6b27c');
      faceV(g, 0, 30, 64, 70, 36, '#6fb0ae');
      for (const [v, h, w, t] of [[34, 58, 18, 12], [42, 47, 10, 14], [60, 60, 22, 9], [66, 52, 12, 16], [84, 56, 12, 8], [88, 44, 9, 7]])
        faceV(g, 0, v, h, w, t, '#ecd59a');
      for (const [v, h] of [[40, 54], [68, 57], [90, 53]]) faceV(g, 0, v, h, 3, 3, coral);
      block(g, 10, 30, 22, 70, 20, '#c98455', '#74433f', '#5d3437');
      for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) faceV(g, 32, 33 + i * 11, 17 - j * 8, 9, 6, j ? '#a5684a' : '#b97650');
      for (let i = 0; i < 6; i++) faceV(g, 32, 36 + i * 11, 14, 3, 1, honey);
      const [gx, gy] = at(20, 50);
      deskLamp(g, gx + 2, gy - 20, '#d8654f');
      // Reading table with green lamps.
      block(g, 104, 82, 108, 34, 4, '#c47f52', '#8d5145', '#6d3c40', 16);
      for (const [u, v] of [[106, 112], [208, 112], [208, 84]]) block(g, u, v, 3, 3, 16, '#8d5145', '#6d3c40', '#5b343a');
      for (const u of [126, 186]) {
        const [x, y] = at(u, 92);
        deskLamp(g, x, y - 20);
      }
      for (const [u, n] of [[112, 3], [156, 2], [198, 4]]) for (let i = 0; i < n; i++)
        block(g, u + (i % 2), 98, 12, 9, 3, books[(u + i) % books.length], paper, books[(u + i) % books.length], 20 + i * 4);
      plant(g, 282, 40, 1.1);
      // Floor cushions and a card trolley by the way out.
      for (const [u, v, color] of [[18, 196, '#3f9c8c'], [30, 220, honey]]) {
        const [x, y] = at(u, v);
        disc(g, x, y, 15, 7, ink);
        disc(g, x, y - 2, 14, 6, color);
        disc(g, x, y - 3, 9, 3, '#ffffff33');
      }
      block(g, 274, 168, 18, 40, 16, oak, '#8d5145', '#6d3c40');
      for (let i = 0; i < 6; i++) block(g, 276, 171 + i * 6, 13, 4, 8 + (i % 3) * 2, paper, books[i], books[i], 17);
    },
    live(g, facts, c) {
      const open = opened(facts, 'research', 'read', 'search'), web = opened(facts, 'research').length;
      // The rolling ladder follows the readers; otherwise it stays put.
      const u = 120 + (open.length && c.p ? round(54 * sin(c.p * 0.35)) : 0);
      const [x, y] = at(u, 20);
      for (const d of [0, 11]) {
        line(g, x + d, y + (d >> 1), x + d + 7, y - 66 + (d >> 1), 4, ink);
        line(g, x + d, y + (d >> 1), x + d + 7, y - 66 + (d >> 1), 2, oak);
      }
      for (let i = 1; i < 8; i++) stripe(g, x + i, y - i * 8, 11, 2, honey);
      const [tx, ty] = at(262, 92);
      block(g, 246, 80, 34, 30, 18, oak, '#8d5145', '#6d3c40');
      if (web) glow(g, tx, ty - 34, 44, '#7deef088');
      g.save();
      g.translate(tx + 2, ty - 16);
      g.scale(1.25, 1.25);
      workProp(g, 'research', web ? 'open' : null, 0, c.p);
      g.restore();
      if (!web) {
        box(g, tx - 11, ty - 50, 28, 23, ink);
        box(g, tx - 9, ty - 48, 24, 19, '#8d5145');
        box(g, tx - 7, ty - 46, 20, 14, '#172537');
      }
      // One folded paper for every web result still on record.
      const papers = min(8, count(facts, 'research')), age = since(newest(facts, ['research']), c);
      for (let i = 0; i < papers; i++) {
        const drop = i === papers - 1 ? round(26 * (1 - ease(part(age, 0, 0.7)))) : 0;
        block(g, 214, 128, 18, 14, 2, i % 2 ? paper : '#e8d8bd', '#c9a68c', '#a98774', i * 3 + drop);
      }
      if (open.length) {
        const [mx, my] = at(150, 100), k = c.p ? round(5 * sin(c.p * 2)) : 0;
        glow(g, mx, my - 24, 40, '#fff0b555');
        disc(g, mx + k, my - 27, 8, 6, ink);
        disc(g, mx + k, my - 27, 7, 5, honey);
        disc(g, mx + k, my - 27, 5, 3, '#a4e4e6');
      }
    },
  },

  ci: {
    fixed(g) {
      shell(g, { floor: ['#4d6b78', '#53727f', '#486471'], seam: '#3a5262', wallpaper: '#2b4d58', trim: '#7fb7b2', band: '#213847' });
      pane(g, 'u', 26, 66, 96, 34);
      for (let i = 0; i < 16; i++) flat(g, 18 + i * 17, 118, 9, 6, i % 2 ? honey : ink);
      // Pipes and a pressure gauge.
      for (const h of [68, 60]) {
        faceU(g, 136, 0, h, 158, 5, ink);
        faceU(g, 136, 0, h - 1, 158, 3, h > 60 ? '#d98f55' : steel);
      }
      for (const u of [170, 230, 276]) faceU(g, u, 0, 69, 5, 46, '#b86f49');
      const [gx, gy] = at(204, 0);
      disc(g, gx, gy - 46, 9, 9, ink);
      disc(g, gx, gy - 46, 8, 8, paper);
      line(g, gx, gy - 46, gx + 4, gy - 50, 1, coral);
      for (const [a, b] of [[-6, 0], [-4, -4], [0, -6], [5, 0]]) box(g, gx + a, gy - 46 + b, 1, 1, ink);
      // Conveyor frame.
      block(g, 18, 62, 262, 26, 4, '#2a3550', '#6d87a3', '#4d6785', 16);
      for (let u = 24; u < 276; u += 34) block(g, u, 84, 4, 3, 16, steel, metal, ink);
      for (let u = 22; u < 276; u += 10) faceU(g, u, 88, 18, 4, 2, '#c4d6e2');
      plant(g, 14, 112, 0.9);
      // Tool chest and a coil of hose.
      block(g, 272, 176, 20, 44, 20, '#ef8576', '#c55067', '#8a3d52');
      for (let i = 0; i < 3; i++) faceU(g, 274, 220, 17 - i * 6, 16, 1, paper);
      const [cx, cy] = at(18, 212);
      for (const [r, color] of [[14, ink], [12, honey], [9, ink], [7, honey], [4, '#53727f']]) disc(g, cx, cy, r, r >> 1, color);
    },
    live(g, facts, c) {
      const open = opened(facts, 'test'), last = newest(facts, ['test']), age = since(last, c), run = open.length > 0;
      const step = c.still || !run ? 0 : floor(c.p * 14) % 12;
      for (let u = 22 + step; u < 278; u += 12) {
        const [x, y] = at(u, 63);
        stripe(g, x - 23, y - 9, 1, 1, '#53678a');
        line(g, x, y - 20, x - 24, y - 8, 1, '#40506e');
      }
      const sheetAt = (u, tint) => {
        const [x, y] = at(u, 74);
        slab(g, x, y - 27, 15, 12, 1, ink, ink, ink);
        slab(g, x, y - 28, 14, 11, 1, paper, '#c9a68c', '#c9a68c');
        for (let i = 0; i < 3; i++) stripe(g, x - 5 + i, y - 24 + i * 3, 8, 1, tint ?? '#8d7b93');
      };
      // Papers go in while the command runs. They only come out with a result.
      open.slice(0, 3).forEach((o, i) => sheetAt(c.still ? 78 - i * 24 : 22 + ((c.p * 26 + i * 30) % 84)));
      const leaving = last && age < 5;
      if (leaving) sheetAt(150 + 100 * ease(part(age, 0, 1.2)) + 30 * ease(part(age, 2.6, 1)), last.result === 'done' && age > 1.9 ? jade : undefined);
      block(g, 112, 52, 66, 46, 58, '#8fb7bd', '#4f8191', '#386475');
      faceU(g, 118, 98, 50, 54, 24, ink);
      faceU(g, 120, 98, 48, 50, 20, run ? '#1b5a60' : '#1c2c42');
      if (run) for (let i = 0; i < 46; i += 2) faceU(g, 122 + i, 98, 38 + round(6 * sin(i * 0.45 + c.p * 8) + 2 * sin(i + c.p * 3)), 2, 2, mint);
      faceU(g, 118, 98, 22, 12, 12, ink);
      faceV(g, 178, 60, 34, 28, 22, ink);
      const [lx, ly] = at(146, 70);
      for (const d of [-14, 0, 14]) lamp(g, lx + d, ly - 62 + (d >> 1), run ? honey : last?.result === 'failed' ? coral : last?.result === 'done' ? mint : honey,
        run ? c.still || floor(c.p * 5 + d) % 3 === 0 : !!last && last.result !== 'ended');
      const [wx, wy] = at(178, 98), turn = run ? c.p * 2.4 : 0;
      for (const [dx, r, dir] of [[-52, 8, 1], [-37, 6, -1]]) {
        const x = wx + dx, y = wy - 14 + (dx >> 1);
        disc(g, x, y, r, r, ink);
        disc(g, x, y, r - 1, r - 1, honey);
        for (let i = 0; i < 3; i++) {
          const a = dir * turn + (i * PI) / 1.5;
          line(g, x, y, round(x + (r - 1) * cos(a)), round(y + (r - 1) * sin(a)), 2, '#9c5a34');
        }
      }
      // The mechanical stamp comes down for a recorded pass, and for nothing else.
      const [sx, sy] = at(236, 74), fall = last?.result === 'done' ? ease(part(age, 1.4, 0.4)) - ease(part(age, 2.1, 0.5)) : 0;
      block(g, 226, 48, 26, 10, 62, '#d98f55', '#9c5a44', '#7a4240');
      block(g, 226, 48, 26, 34, 8, honey, '#c7744d', '#9c5a44', 56);
      const press = round(18 * fall);
      box(g, sx - 3, sy - 56, 7, 12 + press, ink);
      box(g, sx - 1, sy - 56, 3, 12 + press, steel);
      box(g, sx - 9, sy - 46 + press, 19, 8, ink);
      box(g, sx - 8, sy - 45 + press, 17, 5, coral);
      // Trays: approved, and returned to sender.
      for (const [u, v, color, result] of [[262, 66, mint, 'done'], [262, 112, coral, 'failed']]) {
        block(g, u, v, 30, 26, 5, '#352a48', color, color, 6);
        const n = min(7, count(facts, 'test', result));
        for (let i = 0; i < n; i++) block(g, u + 5, v + 4, 18, 15, 1, i % 2 ? paper : '#eadac0', '#c9a68c', '#a98774', 9 + i * 3);
        if (!n) continue;
        const [x, y] = at(u + 14, v + 12);
        if (color === mint) {
          line(g, x - 5, y - 13 - n * 3, x - 1, y - 10 - n * 3, 3, jade);
          line(g, x - 1, y - 10 - n * 3, x + 6, y - 16 - n * 3, 3, jade);
        } else {
          line(g, x - 5, y - 16 - n * 3, x + 5, y - 10 - n * 3, 2, coral);
          line(g, x + 5, y - 16 - n * 3, x - 5, y - 10 - n * 3, 2, coral);
        }
      }
      // The board on the left keeps the last results, newest first.
      faceV(g, 0, 14, 68, 92, 42, ink);
      faceV(g, 0, 16, 66, 88, 38, '#c08a62');
      faceV(g, 0, 18, 64, 84, 34, '#1f3b45');
      const runs = facts.log.filter((r) => r.kind === 'test').slice(0, 15);
      for (let i = 0; i < 15; i++)
        faceV(g, 0, 22 + (i % 5) * 16, 60 - floor(i / 5) * 11, 11, 7, { done: mint, failed: coral, ended: '#a4b4c9' }[runs[i]?.result] ?? '#2d5360');
      if (run && c.p) for (let i = 0; i < 3; i++) {
        const k = (c.p * 0.5 + i / 3) % 1;
        disc(g, lx - 24 + round(3 * sin(c.p + i)), ly - 62 - round(24 * k), 2 + round(4 * k), 2 + round(3 * k), k < 0.6 ? '#e5eef255' : '#e5eef222');
      }
    },
  },

  git: {
    fixed(g) {
      shell(g, { floor: ['#8a5e55', '#946657', '#7f5550'], seam: '#5e3f48', wallpaper: '#433650', trim: '#d98f55', band: '#33293f' });
      // Pigeonholes, empty until something is committed.
      block(g, 8, 3, 196, 16, 68, '#c98455', '#7a4a45', '#5d3437');
      for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) faceU(g, 11 + i * 21, 19, 64 - j * 21, 18, 18, '#2a2036');
      // A copper mural of branches leaving the trunk and joining it again.
      faceV(g, 0, 12, 70, 98, 46, ink);
      faceV(g, 0, 14, 68, 94, 42, '#22364a');
      faceV(g, 0, 18, 46, 86, 2, honey);
      for (const [v, w, h] of [[30, 34, 58], [58, 40, 36]]) {
        faceV(g, 0, v, h, w, 2, h > 50 ? mint : coral);
        faceV(g, 0, v, max(h, 46), 2, Math.abs(h - 46) + 2, h > 50 ? mint : coral);
        faceV(g, 0, v + w, max(h, 46), 2, Math.abs(h - 46) + 2, h > 50 ? mint : coral);
      }
      for (const [v, h] of [[22, 47], [38, 59], [54, 59], [66, 37], [84, 37], [102, 47]]) faceV(g, 0, v, h, 4, 4, paper);
      // Rails: one trunk and a siding for the review desk.
      const rail = (u, v, w, d) => {
        const [x, y] = at(u, v);
        if (w) for (let i = 0; i < w; i += 8) line(g, x + i - 1, y + (i >> 1) - 1, x + i - 12, y + (i >> 1) + 5, 3, '#4d303a');
        else for (let i = 0; i < d; i += 8) line(g, x - i, y + (i >> 1), x - i + 11, y + (i >> 1) + 6, 3, '#4d303a');
        for (const o of [2, 9]) w ? stripe(g, x - o, y + (o >> 1) - 1, w, 2, '#c9d5de') : stripe(g, x + o - d, y + ((d + o) >> 1) - 1, d, 2, '#c9d5de', -1);
      };
      rail(20, 52, 226, 0);
      rail(150, 58, 0, 48);
      // Three glass tubes to the outside world.
      block(g, 214, 6, 78, 30, 12, metal, '#2f4260', '#26344f');
      // Review desk under a hanging lamp.
      block(g, 108, 110, 74, 28, 4, '#dba067', '#9c5a44', '#7a4240', 18);
      for (const [u, v] of [[110, 134], [178, 134], [178, 112]]) block(g, u, v, 3, 3, 18, '#9c5a44', '#7a4240', ink);
      plant(g, 286, 60);
      // Weighing scales and rolls of twine for the parcels.
      block(g, 268, 168, 24, 42, 16, '#dba067', '#9c5a44', '#7a4240');
      const [wx, wy] = at(282, 180);
      box(g, wx - 9, wy - 23, 19, 7, ink);
      box(g, wx - 8, wy - 22, 17, 4, steel);
      disc(g, wx, wy - 29, 7, 6, ink);
      disc(g, wx, wy - 29, 6, 5, paper);
      line(g, wx, wy - 29, wx - 3, wy - 32, 1, coral);
      for (const [v, color] of [[196, honey], [204, mint]]) {
        const [x, y] = at(280, v);
        disc(g, x, y - 18, 4, 3, ink);
        disc(g, x, y - 19, 3, 2, color);
      }
    },
    live(g, facts, c) {
      const commits = facts.log.filter((r) => r.kind === 'commit' && r.result === 'done');
      commits.slice(0, 27).forEach((r, i) => {
        const [x, y] = at(20 + (i % 9) * 21, 19);
        g.save();
        g.translate(x, y - 47 + floor(i / 9) * 21);
        g.scale(0.72, 0.72);
        parcel(g, 0, 0, { seal: [coral, mint, honey][mixed(r.at % 9973) % 3] });
        g.restore();
      });
      // The cart brings a fresh commit to the shelves and carries requests to the desk.
      const moved = newest(facts, ['commit', 'pr']), age = since(moved, c), busy = opened(facts, 'commit', 'pr').length;
      let u = 30, v = 57, load = busy ? 'open' : null;
      if (moved?.result === 'done' && age < 5) {
        const k = ease(part(age, 0.2, 2.6));
        load = age < 3.4 ? 'done' : null;
        if (moved.kind === 'commit') u = 30 + round(176 * k);
        else if (k < 0.6) u = 30 + round(200 * k);
        else [u, v] = [150, 57 + round((k - 0.6) * 100)];
      }
      const [x, y] = at(u, v);
      disc(g, x - 6, y + 3, 4, 3, ink);
      disc(g, x + 9, y + 4, 4, 3, ink);
      slab(g, x, y - 14, 20, 14, 7, ink, ink, ink);
      slab(g, x, y - 13, 19, 13, 5, '#5e7896', coral, '#a33f48');
      if (load) {
        g.save();
        g.translate(x + 2, y - 7);
        load === 'done' ? parcel(g, 0, 0, { ribbon: moved.kind === 'pr' ? mint : paper }) : workProp(g, 'commit', 'open');
        g.restore();
      }
      const pushes = facts.log.filter((r) => r.kind === 'push' && r.result === 'done'), waiting = opened(facts, 'push').length;
      for (let i = 0; i < 3; i++) {
        const [tx, ty] = at(230 + i * 22, 22), sent = since(pushes[i], c), k = ease(part(sent, 0.3, 1.6));
        box(g, tx - 7, ty - 96, 15, 86, ink);
        box(g, tx - 6, ty - 95, 13, 84, '#30506a');
        const rising = sent < 1.9;
        if (rising || i < waiting) {
          const h = rising ? round(68 * k) : c.still ? 0 : round(Math.abs(sin(c.p * 4 + i)) * 2);
          box(g, tx - 4, ty - 24 - h, 9, 11, ink);
          box(g, tx - 3, ty - 23 - h, 7, 9, rising ? oak : '#8d7b93');
          box(g, tx - 3, ty - 20 - h, 7, 2, paper);
        }
        box(g, tx - 5, ty - 94, 2, 82, '#d8fbff88');
        for (const h of [96, 56, 16]) {
          box(g, tx - 8, ty - h, 17, 4, ink);
          box(g, tx - 7, ty - h + 1, 15, 2, honey);
        }
        lamp(g, tx, ty - 6, pushes[i] ? mint : honey, !!pushes[i] || i < waiting);
      }
      // On the desk: requests delivered, and the page under the red pencil.
      const reading = facts.open.some((o) => o.kind === 'review' || o.worker.role === 'reviewer'), review = newest(facts, ['review']);
      const [dx, dy] = at(140, 124);
      if (reading) glow(g, dx, dy - 28, 48, '#ffe8a077');
      g.save();
      g.translate(dx - 6, dy - 19);
      if (reading) workProp(g, 'review', 'open', 0, c.p);
      else if (review) workProp(g, 'review', review.result);
      g.restore();
      const inbox = min(4, count(facts, 'pr'));
      for (let i = 0; i < inbox; i++) {
        const [px, py] = at(168, 122);
        block(g, 162, 114, 14, 12, 3, i % 2 ? mint : paper, oak, '#a9623f', 22 + i * 4);
        if (i === inbox - 1) disc(g, px, py - 28 - i * 4, 2, 2, coral);
      }
    },
  },

  dock: {
    fixed(g) {
      shell(g, { floor: ['#5b7280', '#637b88', '#546a79'], seam: '#43586a', wallpaper: '#29485f', trim: '#7ea7bd', band: '#20384c' });
      // The bay stands open on the harbour.
      faceU(g, 96, 0, 72, 196, 72, ink);
      ['#2b2754', '#463a71', '#704d85', '#a86488', '#d08484'].forEach((color, i) => faceU(g, 99, 0, 69 - i * 9, 190, 10, color));
      faceU(g, 99, 0, 25, 190, 25, '#274f73');
      for (let i = 0; i < 46; i++) {
        const n = mixed(i * 7 + 3);
        faceU(g, 101 + (n % 184), 0, 22 - (n % 19), 5 + (n % 9), 1, i % 4 ? '#4f86a3' : '#ffd195');
      }
      for (let i = 0; i < 18; i++) {
        const n = mixed(i * 5 + 11), h = 4 + (n % 15);
        faceU(g, 101 + i * 10, 0, 24 + h, 9, h, '#2a2548');
        faceU(g, 103 + i * 10, 0, 21 + h, 2, 2, '#ffcf8a');
      }
      flat(g, 98, 0, 192, 34, '#2b5f80');
      for (let i = 0; i < 24; i++) flat(g, 102 + (mixed(i) % 172), 3 + (mixed(i * 3) % 25), 12, 2, i % 5 ? '#4b8ba5' : '#ffd195');
      block(g, 98, 34, 194, 5, 5, honey, '#c7744d', ink);
      for (let i = 0; i < 12; i++) faceU(g, 102 + i * 16, 39, 5, 8, 5, ink);
      // Steel boxes nobody has touched tonight.
      for (const [u, v, h, color] of [[10, 12, 0, '#4a6280'], [10, 34, 0, '#3f5674'], [10, 12, 17, '#566f8b'], [38, 12, 0, '#4a5b78'], [38, 34, 0, '#51688a'], [14, 70, 0, '#445a77']]) {
        block(g, u, v, 26, 20, 16, '#6d87a3', color, '#334764', h);
        for (let i = 3; i < 24; i += 4) faceU(g, u + i, v + 20, 14 + h, 1, 12, '#26344f');
      }
      // Mooring bollard, rope and a stack of pallets.
      for (let i = 0; i < 4; i++) block(g, 10, 186, 36, 30, 2, oak, '#9c5a44', '#7a4240', i * 4);
      const [bx, by] = at(280, 160);
      disc(g, bx, by, 11, 5, ink);
      box(g, bx - 5, by - 12, 11, 12, ink);
      disc(g, bx, by - 13, 7, 3, ink);
      disc(g, bx, by - 14, 6, 2, steel);
      for (const r of [10, 7]) disc(g, bx - 24, by + 14, r + 3, r >> 1, r > 8 ? '#9c5a44' : '#e0a267');
      // Launch pad with its warning ring.
      const [px, py] = at(248, 92);
      disc(g, px, py, 37, 18, ink);
      disc(g, px, py - 2, 36, 17, metal);
      disc(g, px, py - 2, 29, 13, honey);
      disc(g, px, py - 2, 26, 11, '#33425f');
    },
    live(g, facts, c) {
      const done = facts.log.filter((r) => r.kind === 'container' && r.result === 'done'), open = opened(facts, 'container').length;
      const hues = ['#38a893', '#e98a4e', '#d85f6c', '#e6b64a'], age = since(done[0], c), swing = done.length && age < 4;
      // A painted box for every container operation on record.
      const kept = min(6, done.length);
      for (let i = kept - 1; i >= (swing ? 1 : 0); i--) {
        const n = kept - 1 - i, u = 78 + (n % 3) * 32, h = floor(n / 3) * 17;
        block(g, u, 62, 28, 20, 16, ['#5fd0b4', '#ffb27c', '#f28e96', '#ffdb85'][n % 4], hues[n % 4], '#4a3a58', h);
        for (let j = 3; j < 26; j += 4) faceU(g, u + j, 82, 14 + h, 1, 12, '#201c3766');
      }
      // The gantry crane spans the quay.
      for (const u of [70, 190]) {
        block(g, u, 50, 5, 5, 92, honey, '#d9814b', '#9c5a44');
        block(g, u, 92, 5, 5, 92, honey, '#d9814b', '#9c5a44');
      }
      const n = kept - 1, goal = 78 + (max(0, n) % 3) * 32 + 14, k = swing ? ease(part(age, 0.2, 1.7)) : 0;
      const u = swing ? 178 + round((goal - 178) * k) : open ? (c.still ? 150 : 150 + round(22 * sin(c.p * 0.8))) : 178;
      const drop = swing ? round(30 + 26 * ease(part(age, 1.9, 1.2)) - 40 * ease(part(age, 3.2, 0.6))) : open ? 26 + (c.still ? 0 : round(4 * sin(c.p * 1.7))) : 12;
      const [x, y] = at(u, 72), top = y - 94;
      line(g, x, top, x, top + drop, 2, ink);
      if (swing || open) crate(g, x - 4, top + drop + 22 + (swing && age > 3.2 ? 40 : 0), swing ? hues[n % 4] : steel);
      box(g, x - 5, top + drop - 3, 11, 5, ink);
      box(g, x - 4, top + drop - 2, 9, 2, honey);
      block(g, 68, 68, 130, 9, 7, honey, '#e98a4e', '#9c5a44', 90);
      block(g, u - 6, 64, 14, 16, 8, steel, coral, '#a33f48', 97);
      const launch = newest(facts, ['deploy']), gone = launch?.result === 'done' ? since(launch, c) : Infinity,
        ready = opened(facts, 'deploy').length;
      const [px, py] = at(248, 92);
      g.save();
      g.translate(px, py - 1);
      g.scale(1.7, 1.7);
      if (gone < 3) workProp(g, 'deploy', 'done', gone, c.p);
      else if (ready) workProp(g, 'deploy', 'open', 0, c.p);
      else if (launch?.result === 'failed') workProp(g, 'deploy', 'failed');
      g.restore();
      lamp(g, px + 34, py - 3, launch?.result === 'done' ? mint : honey, !!ready || launch?.result === 'done');
      if (c.p) for (let i = 0; i < 5; i++) flat(g, 110 + ((i * 41 + floor(c.p * 5)) % 160), 6 + i * 5, 9, 1, '#a9e9f0');
    },
  },

  exchange: {
    fixed(g) {
      shell(g, { floor: ['#40597a', '#465f81', '#3b5372'], seam: '#2e4360', wallpaper: '#2a3a5c', trim: '#6d9bc0', band: '#202e4b' });
      for (let i = 0; i < 9; i++) faceU(g, 8 + i * 34, 0, 70, 2, 44, '#354a72');
      // Switch cabinets along the left wall.
      for (let k = 0; k < 3; k++) {
        const v = 10 + k * 34;
        block(g, 4, v, 24, 28, 62, '#96acc0', '#2f4260', '#26344f');
        faceV(g, 28, v + 2, 59, 24, 8, paper);
        for (let j = 0; j < 5; j++) faceV(g, 28, v + 2, 48 - j * 9, 24, 7, '#17223a');
      }
      // Cable trays across the floor to the booths.
      for (let k = 0; k < 3; k++) {
        flat(g, 30, 22 + k * 34, 70, 4, ink);
        flat(g, 30, 23 + k * 34, 70, 2, [coral, honey, mint][k]);
      }
      flat(g, 98, 20, 5, 78, ink);
      flat(g, 100, 21, 2, 76, '#8fb3d2');
      flat(g, 100, 78, 190, 5, ink);
      flat(g, 100, 80, 190, 2, '#8fb3d2');
      screen(g, 104, 0, 72, 184, 22, '#141d36');
      // Spare cable on drums.
      for (const [u, v, color] of [[24, 200, coral], [276, 170, mint]]) {
        const [x, y] = at(u, v);
        disc(g, x, y, 15, 7, ink);
        box(g, x - 9, y - 13, 19, 12, color);
        for (let i = 0; i < 4; i++) box(g, x - 9, y - 12 + i * 3, 19, 1, '#201c3755');
        disc(g, x, y - 14, 15, 7, ink);
        disc(g, x, y - 15, 14, 6, oak);
        disc(g, x, y - 15, 4, 2, ink);
      }
    },
    live(g, facts, c) {
      const open = opened(facts, 'network'), last = newest(facts, ['network']), age = since(last, c);
      for (let k = 0; k < 3; k++) for (let j = 0; j < 5; j++) for (let i = 0; i < 7; i++) {
        const busy = open.length > 0 && k === 0, on = busy && (c.still ? i % 2 : (i * 3 + j * 5 + floor(c.p * 7)) % 5 === 0);
        faceV(g, 28, 14 + k * 34 + i * 3 - 1, 46 - j * 9, 2, 3, on ? mint : '#3e5679');
      }
      // Packets only while a call is open, and one mint reply for a recorded result.
      const travel = (k, color) => {
        const s = k * 330, [u, v] = s < 70 ? [30 + s, 23] : s < 128 ? [100, 23 + s - 70] : [100 + min(186, s - 128), 80];
        const [x, y] = at(round(u), round(v));
        glow(g, x, y - 5, 12, color + '99');
        box(g, x - 4, y - 9, 9, 7, ink);
        box(g, x - 3, y - 8, 7, 5, color);
        box(g, x - 2, y - 7, 5, 1, ink);
      };
      if (open.length) for (let i = 0; i < 3; i++) travel(c.still ? 0.2 + i * 0.28 : (c.p * 0.22 + i / 3) % 1, honey);
      if (last?.result === 'done' && age < 3) travel(1 - age / 3, mint);
      const [bx, by] = at(104, 0);
      const total = c.providers.reduce((sum, q) => sum + q.tps, 0);
      c.labels.push({ text: total ? `${total.toFixed(1)} tok/s measured` : 'no measured stream', x: bx + 92, y: by - 15, size: 8, color: total ? mint : '#a9c4e0', bg: '#141d36' });
      // A booth for each provider the crew is using. The lamp means a reply is streaming now.
      const booths = c.providers.slice(0, 3);
      booths.forEach(({ provider, workers, streaming, tps }, i) => {
        const u = 112 + i * 62, hue = { anthropic: '#d9653f', deepseek: '#4a78ee', openai: '#1c9b86' }[provider] ?? '#8a7aa8';
        block(g, u, 14, 48, 26, 26, oak, '#8d5145', '#6d3c40');
        faceU(g, u + 3, 40, 22, 42, 17, hue);
        faceU(g, u + 3, 40, 22, 42, 2, paper);
        for (const d of [0, 45]) block(g, u + d, 38, 2, 2, 52, honey, oak, '#8d5145');
        for (let j = 0; j < 6; j++) block(g, u + j * 8 - 1, 12, 8, 31, 4, j % 2 ? paper : hue, j % 2 ? '#e6cfae' : hue, '#5d3437', 52);
        const [x, y] = at(u + 24, 40), icon = providerIcon(provider);
        if (icon) g.drawImage(icon.canvas, x - 8, y - 21, 16, 16);
        else box(g, x - 6, y - 14, 12, 2, paper);
        const [lx, ly] = at(u + 12, 24);
        if (streaming) glow(g, lx, ly - 34, 22, '#7ff7c899');
        box(g, lx - 1, ly - 34, 3, 9, ink);
        disc(g, lx, ly - 36, 5, 5, ink);
        disc(g, lx, ly - 36, 4, 4, streaming ? mint : metal);
        if (streaming) for (let j = 0; j < 4; j++) box(g, lx + 8 + ((j * 7 + floor(c.p * 16)) % 22), ly - 33 + j * 2, 4, 1, mint);
        c.labels.push({ text: tps ? `${tps.toFixed(1)} tok/s` : `${workers} ${workers === 1 ? 'agent' : 'agents'}`, x, y: y + 6, size: 6, color: paper, bg: ink });
      });
    },
  },

  operations: {
    fixed(g) {
      shell(g, { floor: ['#453f63', '#4b456b', '#3f3a5b'], seam: '#322e4c', wallpaper: '#2f3154', trim: '#8c82bd', band: '#24253f' });
      flat(g, 74, 54, 156, 100, ink);
      flat(g, 76, 56, 152, 96, '#2c5663');
      flat(g, 82, 62, 140, 84, '#367584');
      // The round table that carries a model of the building.
      const [x, y] = at(150, 98);
      disc(g, x, y + 4, 34, 13, '#17132988');
      disc(g, x, y + 3, 15, 6, ink);
      box(g, x - 9, y - 24, 19, 28, ink);
      box(g, x - 7, y - 24, 15, 26, '#7a4240');
      box(g, x - 7, y - 24, 4, 26, '#9c5a44');
      disc(g, x, y - 26, 44, 16, ink);
      disc(g, x, y - 28, 43, 15, '#8d5145');
      disc(g, x, y - 30, 43, 15, oak);
      disc(g, x, y - 30, 32, 10, '#1b2f45');
      // A pocket projector casts the tower model onto the centre of the table.
      box(g, x - 30, y - 32, 14, 8, ink);
      box(g, x - 29, y - 33, 12, 6, metal);
      box(g, x - 28, y - 32, 6, 2, steel);
      disc(g, x - 18, y - 31, 4, 4, ink);
      disc(g, x - 18, y - 31, 2, 2, mint);
      for (const u of [18, 252]) block(g, u, 24, 30, 26, 24, '#7f78ad', '#4b456b', '#38335a');
    },
    live(g, facts, c) {
      // One display per project: a bar for each person at work, a lamp for its last test.
      const shown = c.projects.slice(0, 8);
      for (let i = 0; i < 8; i++) {
        const q = shown[i], u = 10 + (i % 4) * 72, h = i < 4 ? 72 : 44;
        screen(g, u, 0, h, 64, 22, q?.active ? '#17404d' : '#1a2038');
        if (!q) continue;
        for (let j = 0; j < min(8, q.active); j++) {
          const tall = c.still ? 5 : 4 + round(2 * sin(c.p * 3 + j * 1.7 + i));
          faceU(g, u + 4 + j * 6, 0, h - 18 + tall, 4, tall, mint);
        }
        if (q.test) faceU(g, u + 56, 0, h - 14, 4, 4, q.test === 'passed' ? mint : coral);
        const [x, y] = at(u + 28, 0);
        c.labels.push({ text: q.name, x, y: y - h + 6, size: 6, color: q.active ? paper : '#8f8bb0', width: 54 });
      }
      // The Oracle annex reports only reads that are running.
      screenV(g, 14, 66, 74, 40, c.oracle ? '#5b1f2c' : '#1a2038');
      const [ox, oy] = at(0, 51), hue = c.oracle ? '#ff6352' : '#74525e';
      for (const [r, color] of [[8, hue], [4, c.oracle ? '#5b1f2c' : '#1a2038']]) {
        for (const d of [-8, 8]) disc(g, ox + d, oy - 52, r, r, color);
        box(g, ox - 8, oy - 52 - r, 17, 2 * r + 1, color);
      }
      c.labels.push({ text: c.oracle ? `${c.oracle} running` : 'no reads running', x: ox, y: oy - 35, size: 6, color: c.oracle ? paper : '#a99bb8', bg: ink });
      // A light model of the tower, lit where people are.
      const [x, y] = at(150, 98), hum = c.p ? round(sin(c.p * 1.3)) : 0;
      for (let j = 0; j < 3; j++) {
        const pull = c.still ? 0 : round(5 * max(0, sin(c.p * 0.6 - j * 2)) ** 4);
        const [a, b] = j === 0 ? at(86 - pull, 150) : j === 1 ? at(228 + pull, 92) : at(214, 156 + pull);
        disc(g, a, b, 11, 4, '#17132966');
        for (const d of [-6, 6]) {
          line(g, a, b - 4, a + d, b - 1, 2, steel);
          disc(g, a + d, b, 2, 2, ink);
        }
        box(g, a - 1, b - 10, 3, 8, ink);
        disc(g, a, b - 11, 9, 4, ink);
        disc(g, a, b - 12, 8, 3, coral);
        box(g, a + (j ? 4 : -10), b - 22, 7, 11, ink);
        box(g, a + (j ? 5 : -9), b - 21, 5, 8, oak);
      }
      for (let j = 0; j < 18; j++)
        box(g, x - 18 + j, y - 31 - j * 2, 1, j + 1, '#86ffeb39');
      glow(g, x, y - 50, 52, '#7ff7e855');
      c.floors.forEach((f) => {
        const w = f.side ? 11 : 20, left = f.side < 0 ? -13 : f.side > 0 ? 2 : -11;
        box(g, x + left, y - 32 - f.level * 5 + hum, w, 4, f.lit ? '#ffe6a0' : '#5fd0cfa0');
      });
      for (const u of [18, 252]) for (let i = 0; i < 5; i++) faceU(g, u + 3 + i * 5, 50, 18, 3, 3, c.projects[i]?.active ? mint : '#6a639a');
    },
  },

  archive: {
    fixed(g) {
      shell(g, { floor: ['#a9694f', '#b47456', '#9d604c'], seam: '#7a4844', wallpaper: '#4a3150', trim: '#e0a267', band: '#6f3f46' });
      pane(g, 'v', 26, 66, 74, 34);
      flat(g, 40, 128, 240, 98, '#4b2b3c');
      flat(g, 42, 130, 236, 94, '#2f7d78');
      flat(g, 50, 138, 220, 78, '#58b09b');
      flat(g, 53, 141, 214, 72, '#2a6a6b');
      block(g, 8, 3, 132, 16, 62, '#c98455', '#7a4a45', '#5d3437');
      for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) faceU(g, 11 + i * 21, 19, 58 - j * 19, 18, 16, '#2c1d2f');
      // Card index: brass-handled drawers, with ledgers on top.
      block(g, 152, 3, 138, 20, 44, '#c98455', '#8d5145', '#6d3c40');
      for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) {
        faceU(g, 155 + i * 15, 23, 40 - j * 13, 13, 11, '#a5684a');
        faceU(g, 155 + i * 15, 23, 40 - j * 13, 13, 1, '#e0a267');
        faceU(g, 159 + i * 15, 23, 36 - j * 13, 5, 3, j === (i * 2) % 3 ? mint : honey);
      }
      for (const [u, n] of [[160, 3], [190, 2], [262, 4]]) for (let i = 0; i < n; i++)
        block(g, u + (i % 2) * 2, 6, 18, 12, 3, books[(u + i) % books.length], paper, books[(u + i) % books.length], 45 + i * 4);
      const [ix, iy] = at(232, 14);
      deskLamp(g, ix, iy - 45);
      // Flat cartons waiting to be folded, and twine for the lids.
      block(g, 8, 34, 26, 80, 18, oak, '#8d5145', '#6d3c40');
      for (let i = 0; i < 5; i++) block(g, 10, 38 + (i % 2), 21, 32, 1, i % 2 ? '#d9a06b' : '#c98a5b', '#a9623f', '#8d5145', 19 + i * 2);
      for (const [v, color] of [[84, coral], [94, mint], [104, honey]]) {
        const [x, y] = at(22, v);
        box(g, x - 4, y - 27, 9, 8, ink);
        box(g, x - 3, y - 26, 7, 6, color);
        disc(g, x, y - 27, 4, 2, ink);
        disc(g, x, y - 27, 3, 1, paper);
      }
      // Packing table.
      block(g, 138, 78, 74, 40, 4, '#dba067', '#9c5a44', '#7a4240', 16);
      for (const [u, v] of [[140, 114], [208, 114], [208, 80]]) block(g, u, v, 3, 3, 16, '#9c5a44', '#7a4240', ink);
      const [lx, ly] = at(288, 104);
      box(g, lx - 1, ly - 56, 3, 56, ink);
      disc(g, lx, ly, 7, 3, ink);
      disc(g, lx, ly - 58, 11, 6, ink);
      disc(g, lx, ly - 59, 10, 5, honey);
      // Sack truck by the way out.
      block(g, 268, 176, 22, 30, 3, steel, metal, '#26344f', 5);
      const [sx, sy] = at(270, 178);
      for (const d of [-22, 0]) line(g, sx + d, sy + (d ? 8 : -3), sx + d, sy - (d ? 32 : 43), 2, coral);
      line(g, sx - 22, sy - 32, sx, sy - 43, 2, coral);
      for (const [u, v] of [[290, 180], [290, 202]]) disc(g, at(u, v)[0], at(u, v)[1] - 2, 3, 3, ink);
    },
    live(g, facts, c) {
      // A box on the shelf for every recorded compaction.
      const boxes = facts.log.filter((r) => r.kind === 'compact' && r.result === 'done'), age = since(boxes[0], c);
      const packing = age < 3;
      boxes.slice(0, 18).forEach((r, i) => {
        if (packing && !i) return;
        const h = 57 - floor(i / 6) * 19, u = 13 + (i % 6) * 21;
        faceU(g, u, 19, h - 2, 14, 12, '#d08b5c');
        faceU(g, u, 19, h - 2, 14, 3, honey);
        faceU(g, u + 3, 19, h - 8, 7, 3, paper);
      });
      const [x, y] = at(178, 100);
      glow(g, x, y - 24, 46, '#ffe29a55');
      if (packing) {
        // The newest one is closed on the table before it joins the others.
        g.save();
        g.translate(x, y - 20);
        g.scale(1.4, 1.4);
        workProp(g, 'compact', 'done', age, c.p);
        g.restore();
      }
      const [lx, ly] = at(288, 104);
      glow(g, lx, ly - 52, 50, '#ffe29a66');
    },
  },

  roof: {
    door: 14,
    fixed(g) {
      const sky = g.createLinearGradient(0, 0, 0, 230);
      for (const [k, color] of [[0, '#1f1c42'], [0.45, '#443a75'], [0.8, '#a3608a'], [1, '#e09a86']]) sky.addColorStop(k, color);
      box(g, 0, 0, width, height, sky);
      for (let i = 0; i < 130; i++) box(g, mixed(i * 7) % 640 | 0, mixed(i * 11 + 5) % 118, 1 + (i % 9 === 0), 1 + (i % 9 === 0), i % 4 ? '#bcaee0' : '#fff0d2');
      disc(g, 540, 46, 19, 19, '#ffe9b5');
      disc(g, 548, 40, 17, 17, '#2b2653');
      for (let z = 0; z < 2; z++) for (let i = 0; i < 40; i++) {
        const n = mixed(i * 13 + z * 57), x = i * 17 - 10 + z * 6, top = 150 + z * 26 - (n % 50);
        box(g, x, top, 15, height - top, z ? '#28224a' : '#4b3a6b');
        for (let j = top + 5; j < 350; j += 7) for (let k = 3; k < 12; k += 4) if ((n + j * 3 + k) % 5 < 2) box(g, x + k, j, 2, 2, z ? '#ffcf8a' : '#b27a94');
      }
      // The street is far below, so the lower windows sink into the haze.
      const haze = g.createLinearGradient(0, 210, 0, height);
      haze.addColorStop(0, '#1a183600');
      haze.addColorStop(1, '#1a1836f0');
      box(g, 0, 210, width, height - 210, haze);
      const [x, y] = at(0, 0);
      slab(g, x, y, U, V, 12, ink, '#5d3f55', '#76505a');
      for (let v = 0; v < V; v += 20) for (let u = 0; u < U; u += 20) flat(g, u, v, 19, 19, ['#8e8296', '#988c9e', '#85798e'][mixed(u * 3 + v) % 3]);
      // Lawn, beds and stepping stones on the garden side.
      flat(g, 8, 8, 146, 112, '#2f6b52');
      flat(g, 11, 11, 140, 106, '#4c9b69');
      for (let i = 0; i < 70; i++) flat(g, 14 + (mixed(i * 3) % 132), 14 + (mixed(i * 5) % 98), 3, 1, i % 3 ? '#66b87c' : '#3b8259');
      for (const [face, long] of [['u', U], ['v', V]]) {
        if (face === 'u') { faceU(g, 0, 0, 16, long, 16, ink); faceU(g, 0, 0, 15, long, 3, '#e0a08a'); faceU(g, 0, 0, 12, long, 11, '#8b5a68'); }
        else { faceV(g, 0, 0, 16, 122, 16, ink); faceV(g, 0, 0, 15, 122, 3, '#e0a08a'); faceV(g, 0, 0, 12, 122, 11, '#6f4a60'); }
      }
      // Greenhouse: beds first, then glass over them.
      block(g, 22, 20, 76, 44, 10, '#5d3437', '#8d5145', '#6d3c40');
      for (let i = 0; i < 11; i++) {
        const [px, py] = at(28 + (i * 23) % 66, 26 + ((i * 17) % 32));
        line(g, px, py - 10, px, py - 20 - (i % 4) * 3, 2, '#2f8d70');
        disc(g, px, py - 21 - (i % 4) * 3, 4, 3, ['#4fb386', '#6fcf8e', '#2f8d70'][i % 3]);
        if (i % 2) disc(g, px + 1, py - 22 - (i % 4) * 3, 1, 1, [coral, honey, paper][i % 3]);
      }
      faceU(g, 22, 64, 46, 76, 46, '#bdf5ec38');
      faceV(g, 98, 20, 46, 44, 46, '#8fd8d844');
      for (let i = 0; i <= 76; i += 19) faceU(g, 22 + min(i, 74), 64, 46, 2, 46, '#e8fff4');
      for (let i = 0; i <= 44; i += 22) faceV(g, 98, 20 + min(i, 42), 46, 2, 46, '#e8fff4');
      const [rx, ry] = at(22, 20);
      slab(g, rx, ry - 48, 76, 44, 2, '#d3fff13a', '#e8fff4', '#e8fff4');
      for (const v of [20, 42]) faceU(g, 22, v, 48, 76, 1, '#e8fff4');
      for (const u of [22, 60]) faceV(g, u, 20, 48, 44, 1, '#e8fff4');
      // Flower beds, bench and the watering can.
      for (const [u, v] of [[14, 84], [58, 92]]) {
        block(g, u, v, 36, 16, 8, '#4b2f38', oak, '#8d5145');
        for (let i = 0; i < 7; i++) {
          const [px, py] = at(u + 4 + i * 5, v + 4 + (i % 2) * 6);
          line(g, px, py - 8, px, py - 15, 1, '#2f8d70');
          disc(g, px, py - 16 - (i % 3), 2, 2, [coral, honey, '#e3a5e8', paper][i % 4]);
        }
      }
      const [wx, wy] = at(122, 60);
      box(g, wx - 7, wy - 12, 14, 13, ink);
      box(g, wx - 6, wy - 11, 12, 11, '#5fa9b8');
      line(g, wx + 6, wy - 4, wx + 15, wy - 13, 3, ink);
      line(g, wx + 6, wy - 5, wx + 14, wy - 13, 1, '#a9e9f0');
      line(g, wx - 7, wy - 9, wx - 12, wy - 13, 2, ink);
      block(g, 118, 84, 14, 42, 4, oak, '#9c5a44', '#7a4240', 10);
      // Observatory drum, dome and slit.
      const [dx, dy] = at(254, 60);
      disc(g, dx, dy + 2, 47, 21, '#17132966');
      box(g, dx - 43, dy - 26, 87, 27, ink);
      disc(g, dx, dy, 43, 18, ink);
      disc(g, dx, dy - 1, 42, 17, '#a86a62');
      box(g, dx - 42, dy - 26, 85, 25, '#a86a62');
      for (const d of [-30, -10, 12, 32]) box(g, dx + d - 3, dy - 14, 7, 11, '#ffe3a0');
      for (let i = 0; i <= 40; i++) {
        const w = round(43 * Math.sqrt(1 - (i / 41) ** 2));
        box(g, dx - w - 1, dy - 26 - i, 2 * w + 3, 1, ink);
        box(g, dx - w, dy - 26 - i, 2 * w + 1, 1, '#5b8f9c');
        box(g, dx - w, dy - 26 - i, round(w * 0.6), 1, '#8fc9cc');
      }
      disc(g, dx, dy - 26, 43, 8, ink);
      disc(g, dx, dy - 27, 42, 7, '#406b7c');
      line(g, dx + 6, dy - 30, dx + 12, dy - 62, 11, ink);
      line(g, dx + 8, dy - 33, dx + 22, dy - 70, 9, ink);
      line(g, dx + 8, dy - 33, dx + 22, dy - 70, 7, '#e0a267');
      line(g, dx + 7, dy - 34, dx + 20, dy - 70, 2, '#ffe3a0');
      disc(g, dx + 23, dy - 72, 5, 4, ink);
      disc(g, dx + 23, dy - 72, 3, 2, '#a9e9f0');
      // A telescope for anyone on a break.
      const [sx, sy] = at(200, 116);
      for (const d of [-9, 0, 9]) line(g, sx, sy - 24, sx + d, sy + (d ? 0 : 3), 2, ink);
      line(g, sx - 10, sy - 20, sx + 14, sy - 38, 8, ink);
      line(g, sx - 10, sy - 20, sx + 14, sy - 38, 6, coral);
      line(g, sx - 10, sy - 22, sx + 12, sy - 39, 1, paper);
      disc(g, sx + 15, sy - 39, 4, 4, honey);
      // A picnic blanket, left out for the late shift.
      flat(g, 214, 172, 62, 46, ink);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) flat(g, 215 + i * 10, 173 + j * 11, 10, 11, (i + j) % 2 ? '#e9675f' : paper);
      const [bx, by] = at(250, 184);
      box(g, bx - 8, by - 11, 17, 12, ink);
      box(g, bx - 7, by - 9, 15, 9, oak);
      box(g, bx - 8, by - 12, 17, 3, honey);
      // The elevator's head house.
      block(g, 0, doorV - 28, 14, 58, 70, '#e0a08a', '#8b5a68', '#6f4a60');
      const [hx, hy] = at(2, doorV - 24);
      box(g, hx, hy - 84, 3, 14, ink);
      disc(g, hx + 1, hy - 86, 2, 2, coral);
    },
    live(g, facts, c) {
      // Fairy lights on two lines, blinking slowly out of step.
      for (const [a, b, sag] of [[[12, 124], [150, 124], 10], [[150, 124], [150, 8], 9]]) {
        const [x0, y0] = at(...a), [x1, y1] = at(...b);
        for (const [x, y] of [[x0, y0], [x1, y1]]) box(g, x - 1, y - 58, 3, 58, ink);
        for (let i = 0; i <= 24; i++) {
          const k = i / 24, x = round(x0 + (x1 - x0) * k), y = round(y0 + (y1 - y0) * k - 56 + sag * 4 * k * (1 - k));
          box(g, x - 2, y, 5, 1, ink);
          if (i % 3) continue;
          const on = c.still || sin(c.p * 1.4 + i) > -0.6;
          if (on) glow(g, x, y + 3, 9, '#ffd98a77');
          box(g, x - 1, y + 1, 3, 4, on ? [honey, mint, coral][(i / 3) % 3] : '#6d5a6e');
        }
      }
      const open = opened(facts, 'cloud'), last = newest(facts, ['cloud']), age = since(last, c);
      const [x, y] = at(196, 36);
      for (const d of [-10, 1, 11]) line(g, x, y - 20, x + d, y + (d === 1 ? 4 : 0), 3, ink);
      // The dish leans to the sky; rings leave it only while a call is open.
      disc(g, x + 1, y - 34, 18, 17, ink);
      disc(g, x + 1, y - 34, 17, 16, '#7f9cad');
      disc(g, x + 4, y - 37, 14, 13, ink);
      disc(g, x + 4, y - 37, 13, 12, '#d5e6ea');
      disc(g, x + 6, y - 39, 9, 8, '#b4ccd5');
      line(g, x + 2, y - 35, x + 17, y - 50, 2, ink);
      lamp(g, x + 18, y - 51, open.length ? honey : last?.result === 'failed' ? coral : mint, open.length > 0 || !!last);
      const ring = (k, color) => {
        const r = 6 + round(22 * k), cx = x + 18 + round(70 * k), cy = y - 52 - round(48 * k);
        for (let i = -6; i <= 6; i++) {
          const a = -0.72 + i * 0.13;
          box(g, round(cx + r * cos(a)), round(cy + r * sin(a)), 2, 2, color);
        }
      };
      if (open.length) for (let i = 0; i < 3; i++) ring(c.still ? i / 3 : (c.p * 0.45 + i / 3) % 1, honey);
      if (last?.result === 'done' && age < 4) {
        ring(1 - part(age, 0.4, 2.4), mint);
        const k = part(age, 0, 4), bx = 360 + round(200 * k), by = 34 - round(18 * sin(k * PI));
        box(g, bx - 12, by - 1, 25, 4, '#6fa8d8');
        box(g, bx - 4, by - 4, 9, 10, ink);
        box(g, bx - 3, by - 3, 7, 8, paper);
      }
    },
  },
};
function screenV(g, v, h, w, tall, color) {
  faceV(g, 0, v - 2, h + 2, w + 4, tall + 4, ink);
  faceV(g, 0, v - 1, h + 1, w + 2, tall + 2, steel);
  faceV(g, 0, v, h, w, tall, color);
}

// Where people stand, front rows after the back ones.
const standing = [];
for (const v of [158, 190, 222]) for (const u of [152, 222, 84, 268, 118]) standing.push([u - (v === 190 ? 24 : 0), v]);

// `k` runs from 0 to 1 over the time the elevator allows for a walk.
function walkAlong(path, k) {
  const legs = path.slice(1).map((b, i) => Math.abs(b[0] - path[i][0]) + Math.abs(b[1] - path[i][1]));
  let left = legs.reduce((a, b) => a + b, 0) * min(1, k);
  for (let i = 0; i < legs.length; i++) {
    const [a, b] = [path[i], path[i + 1]];
    if (left <= legs[i] && legs[i]) {
      const q = left / legs[i];
      const du = b[0] - a[0], dv = b[1] - a[1];
      return { u: a[0] + du * q, v: a[1] + dv * q, hu: Math.sign(du), hv: Math.sign(dv), dir: Math.sign(du - dv) || 1 };
    }
    left -= legs[i];
  }
  const [u, v] = path.at(-1);
  return { u, v, hu: 0, hv: 0, dir: 1 };
}
// The same people as in the studio, in a body of their own: the office moves
// theirs. A double lasts as long as its actor, so that a stride carries over.
const doubles = new WeakMap();
function double(actor, room) {
  let d = doubles.get(actor);
  if (d?.room !== room) doubles.set(actor, (d = { room, body: { walk: { u: 0, v: 0, hu: 0, hv: 0, dir: 1, moving: false } } }));
  const { walk } = d.body;
  return Object.assign(d.body, actor, { walk, motion: undefined, social: undefined, action: '', actionAge: 0, accept: undefined, waking: undefined, briefing: false, glance: 0 });
}
function person(g, actor, room, q, x, y, p, still) {
  g.save();
  g.translate(round(x), round(y));
  const a = double(actor, room), t = still ? 0 : p;
  Object.assign(a.walk, { u: q.u, v: q.v, hu: q.hu, hv: q.hv, dir: q.dir, moving: q.walking });
  if (q.working) a.action = carried[room] ?? '';
  a.actionAge = t;
  disc(g, 0, -1, 13, 4, '#17132966');
  g.scale(q.dir, 1);
  tail(g, a, t, -18);
  drawWalker(g, a, 2, t);
  pocket(g, a, t, q.walking);
  g.restore();
}

// What people carry at work, by the room they are in.
const carried = { library: 'book', ci: 'papers', git: 'folder', dock: 'plan', roof: 'plan', archive: 'box' };
const cache = new Map();
// Paints one special floor and returns where its people are, for the pointer.
export function drawRoom(g, id, people, facts, c) {
  let furniture = cache.get(id);
  if (!furniture) {
    furniture = document.createElement('canvas');
    furniture.width = width;
    furniture.height = height;
    paint[id].fixed(furniture.getContext('2d'));
    cache.set(id, furniture);
  }
  g.fillStyle = '#131d33';
  g.fillRect(0, 0, width, height);
  g.drawImage(furniture, 0, 0);
  const door = paint[id].door ?? 0;
  elevator(g, c.doors, door);
  paint[id].live(g, facts, c);

  const hits = [], shown = [];
  for (const q of people) {
    if (!q.actor || q.slot >= standing.length) continue;
    const [u, v] = standing[q.slot];
    const path = [[door + 4, doorV], [u, doorV], [u, v]];
    if (q.phase === 'out') path.reverse();
    const walking = q.phase !== 'at', place = walking ? walkAlong(path, q.k) : { u, v, hu: 0, hv: 0, dir: q.slot % 2 ? -1 : 1 };
    shown.push({ ...q, ...place, walking });
  }
  shown.sort((a, b) => a.u + a.v - b.u - b.v);
  for (const q of shown) {
    const [x, y] = at(q.u, q.v).map(round);
    person(g, q.actor, id, q, x, y, c.p, c.still);
    // Head and body, without the empty corners around them.
    const who = { worker: q.id, plate: { x, y: y + 9 } };
    hits.push({ x: x - 14, y: y - 62, w: 28, h: 32, ...who }, { x: x - 10, y: y - 30, w: 20, h: 30, ...who });
  }
  const over = people.length - shown.length;
  if (over > 0) c.labels.push({ text: `+${over} more in the list`, x: 320, y: 350, size: 7, color: paper, bg: ink });
  return hits;
}
