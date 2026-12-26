// Pixel art of the office's own history: frames, banners, souvenirs, the plant,
// the album, desk posts and employee photographs. Every piece stands for a record.
import { box, disc, line, slab, stripe } from '../scene/workbench.js';
import { colors, sprite } from '../crew/workers.js';
import { accessory, clothes, faceware } from '../crew/clothes.js';
import { hash } from '../crew/profiles.js';

const ink = '#201c37', oak = '#8a4f42', honey = '#ffc272', gold = '#ffda80', paper = '#fff3cd',
  mint = '#85facd', jade = '#3fae86', leafDark = '#247058', coral = '#ff8271', steel = '#7f9fc4';
const { floor, round, sin } = Math;

export const pinColors = [mint, honey, coral, '#b69cff'];
const dyes = [
  ['#db5367', '#ffb0a0'], ['#2f8c86', '#98edcf'], ['#c9743a', '#ffd58a'],
  ['#5a5fb8', '#c3c6ff'], ['#8a4b8f', '#f2b2dc'], ['#3a709c', '#a9e0f7'],
];
const ribbons = { days: jade, completed: coral, passed: '#8f82e8', tasks: '#4b7fb0' };

// A wall seen at an angle. Every column steps with the wall, so nothing jitters.
const wall = (g, X, Y, dir) => (x, y, w, h, color) => {
  g.fillStyle = color;
  for (let i = x; i < x + w; i++) g.fillRect(X + i, Y + y + floor((dir * i) / 2), 1, h);
};
// The same calls on a flat canvas, for the scrapbook.
export const flat = (g, X = 0, Y = 0) => (x, y, w, h, color) => box(g, X + x, Y + y, w, h, color);

// 11 x 14. The colored seal tells the kind of milestone, the gold dots how far it went.
export function certificate(face, x, { kind, tier }) {
  face(x, 0, 11, 14, ink);
  face(x + 1, 1, 9, 12, honey);
  face(x + 2, 2, 7, 10, paper);
  face(x + 2, 2, 7, 2, ribbons[kind]);
  face(x + 3, 5, 5, 1, '#8d7280');
  face(x + 3, 7, 3, 1, '#b79f9a');
  for (let i = 0; i < Math.min(3, tier); i++) face(x + 3, 9 + i, 1 + (i === 1), 1, '#d0703c');
  face(x + 6, 8, 2, 2, ribbons[kind]);
  face(x + 6, 10, 1, 1, ribbons[kind]);
}

const emblems = [
  ['..#..', '.###.', '#####', '.###.', '..#..'],
  ['#...#', '##.##', '#####', '.###.', '..#..'],
  ['.###.', '#...#', '#.#.#', '#...#', '.###.'],
  ['..#..', '..##.', '..###', '#####', '.###.'],
  ['..#..', '.#.#.', '#####', '.#.#.', '#...#'],
  ['.#.#.', '#####', '#####', '.###.', '..#..'],
];
// A swallow-tailed project banner, 13 x 26. Its colors follow the project's name.
export function banner(face, x, { seed, tier }) {
  const [deep, light] = dyes[seed % dyes.length],
    rows = emblems[floor(seed / 7) % emblems.length];
  face(x - 1, 0, 15, 2, ink);
  face(x, 0, 13, 1, honey);
  for (let i = 0; i < 13; i++) {
    const h = 23 - Math.min(i, 12 - i) / 2;
    face(x + i, 2, 1, floor(h) + 1, ink);
    if (i && i < 12) face(x + i, 2, 1, floor(h), i === 1 || i === 11 ? light : deep);
  }
  rows.forEach((row, y) => [...row].forEach((c, i) => c === '#' && face(x + 4 + i, 6 + y, 1, 1, light)));
  for (let i = 0; i <= tier; i++) face(x + 2, 14 + i * 2, 9, 1, i ? gold : light);
}

// Nine pixels tall, standing on y. One per long-running project, by its name.
const souvenirs = [
  // Ship in a bottle.
  (g, x, y) => {
    box(g, x - 5, y - 6, 9, 6, ink);
    box(g, x + 4, y - 4, 2, 3, '#c98c5a');
    box(g, x - 4, y - 5, 8, 4, '#a9e3ea');
    box(g, x - 3, y - 2, 5, 1, oak);
    box(g, x - 1, y - 5, 2, 3, paper);
  },
  // Snow globe.
  (g, x, y) => {
    disc(g, x, y - 5, 4, 4, ink);
    disc(g, x, y - 5, 3, 3, '#6fb4d6');
    box(g, x - 1, y - 5, 3, 3, coral);
    box(g, x - 2, y - 7, 1, 1, paper);
    box(g, x + 2, y - 6, 1, 1, paper);
    box(g, x - 3, y - 2, 7, 2, oak);
  },
  // Brass telescope.
  (g, x, y) => {
    line(g, x, y - 4, x - 3, y - 1, 1, honey);
    line(g, x, y - 4, x + 3, y - 1, 1, honey);
    line(g, x - 4, y - 5, x + 3, y - 8, 3, ink);
    line(g, x - 4, y - 5, x + 3, y - 8, 1, gold);
    box(g, x + 4, y - 10, 2, 3, mint);
  },
  // Paper crane.
  (g, x, y) => {
    line(g, x - 4, y - 7, x, y - 3, 2, paper);
    line(g, x + 4, y - 8, x, y - 3, 2, '#d8d6f2');
    box(g, x - 2, y - 4, 5, 3, paper);
    box(g, x + 4, y - 9, 2, 1, coral);
    box(g, x - 1, y - 1, 3, 1, ink);
  },
  // Railway lantern.
  (g, x, y) => {
    box(g, x - 1, y - 9, 3, 1, steel);
    box(g, x - 3, y - 8, 7, 8, ink);
    box(g, x - 2, y - 6, 5, 4, gold);
    box(g, x, y - 5, 1, 3, paper);
    box(g, x - 2, y - 1, 5, 1, steel);
  },
  // Little globe.
  (g, x, y) => {
    disc(g, x, y - 5, 4, 4, ink);
    disc(g, x, y - 5, 3, 3, '#3d7fb0');
    box(g, x - 2, y - 7, 3, 2, mint);
    box(g, x, y - 4, 3, 2, jade);
    box(g, x - 2, y - 1, 5, 1, honey);
  },
];
export const souvenir = (g, seed, x, y) => souvenirs[floor(seed / 43) % souvenirs.length](g, x, y);

// Grows from a sprout to a flowering tree. `stage` runs from 1 to 7.
export function plant(g, x, y, stage, p) {
  const height = [0, 5, 8, 12, 16, 20, 24, 28][stage],
    sway = (h) => round(sin(p * 0.9 + h * 0.08) * (h / 20)),
    top = y - 7;
  disc(g, x, y, 8, 3, '#30213c70');
  for (let i = 0; i < height; i += 2) box(g, x + sway(i) - (stage > 4), top - i - 1, stage > 4 ? 3 : 2, 3, i % 4 ? leafDark : '#6b5a40');
  const leaf = (h, side, size) => {
    const u = x + sway(h) + side * (size + 1),
      v = top - h;
    disc(g, u, v, size + 1, floor(size / 2) + 1, ink);
    disc(g, u, v, size, floor(size / 2), side < 0 ? jade : leafDark);
    box(g, u - (size >> 1), v - (size >> 2), size, 1, side < 0 ? mint : jade);
  };
  for (let i = 0; i < stage; i++) leaf(4 + i * 3.6 | 0, i % 2 ? 1 : -1, stage < 3 ? 2 : i > stage - 2 ? 3 : 4);
  const crown = x + sway(height);
  if (stage > 4) {
    disc(g, crown, top - height, 7, 5, ink);
    disc(g, crown, top - height, 6, 4, jade);
    disc(g, crown - 2, top - height - 1, 3, 2, '#7ddf9c');
  } else {
    box(g, crown - 1, top - height - 2, 3, 3, ink);
    box(g, crown, top - height - 1, 2, 2, mint);
  }
  if (stage > 5)
    for (const [dx, dy] of stage > 6 ? [[-5, 1], [1, -4], [5, 0], [0, 2], [-8, 9]] : [[-3, -2], [4, 1]]) {
      box(g, crown + dx - 1, top - height + dy, 3, 1, '#ffc0c4');
      box(g, crown + dx, top - height + dy - 1, 1, 3, '#ffc0c4');
      box(g, crown + dx, top - height + dy, 1, 1, gold);
    }
  box(g, x - 6, y - 8, 13, 3, ink);
  box(g, x - 5, y - 6, 11, 7, ink);
  box(g, x - 5, y - 7, 11, 1, '#ffad85');
  box(g, x - 4, y - 5, 9, 5, '#d46a55');
  box(g, x - 4, y - 5, 2, 5, coral);
}

// The photo album on the filing cabinet: thicker with every new face in it.
function album(g, x, y, size) {
  const h = 2 + size;
  slab(g, x, y - h - 1, 12, 9, h + 1, ink, ink, ink);
  slab(g, x, y - h, 11, 8, h - 1, '#b1485a', paper, '#d8bf9d');
  slab(g, x + 1, y - h + 2, 5, 4, 0, paper);
  box(g, x, y - h + 3, 3, 2, steel);
}

const galleryX = 56, galleryY = 153;
function paintWall(g, { frames, banners, souvenirs, album: size }) {
  if (frames.length || souvenirs.length) {
    const face = wall(g, galleryX, galleryY, -1);
    face(1, 2, 41, 42, '#10142c66');
    face(0, 0, 41, 42, ink);
    face(1, 1, 39, 40, '#6f3f41');
    face(1, 1, 39, 1, honey);
    for (let i = 1; i < 39; i += 6) face(i, 3, 1, 37, '#5f3439');
    const upper = wall(g, galleryX, galleryY + 5, -1);
    frames.forEach((frame, i) => certificate(upper, 2 + i * 13, frame));
    face(2, 36, 37, 1, honey);
    face(2, 37, 37, 2, oak);
    souvenirs.forEach((seed, i) => {
      const x = 8 + i * 12;
      souvenir(g, seed, galleryX + x, galleryY + 36 - (x >> 1));
    });
  }
  banners.forEach((flag, i) => {
    const x = 661 + i * 16;
    banner(wall(g, x, 14 + floor((x - 334) / 2), 1), 0, flag);
  });
  if (size) album(g, 675, 217, size);
}
function bunting(g, p) {
  const flags = [coral, gold, mint, steel, '#f2b2dc'];
  for (let i = 0; i < 46; i++) {
    const x = 60 + i * 15;
    if (Math.abs(x - 334) < 6 || x > 752) continue;
    const y = 8 + (Math.abs(x - 334) >> 1) + (i % 2),
      flap = sin(p * 2 + i) > 0.6 ? 1 : 0;
    for (let k = 0; k < 5; k++) box(g, x + k + (k > 2 ? flap : 0), y + 1, 1, 7 - 2 * Math.abs(k - 2), flags[i % flags.length]);
    stripe(g, x - 5, y + (x < 334 ? 2 : -2), 15, 1, paper, x < 334 ? -1 : 1);
  }
}

const painted = new WeakMap();
export function drawKeepsakes(g, exhibit, p, still) {
  let art = painted.get(exhibit);
  if (!art) {
    art = document.createElement('canvas');
    art.width = 800;
    art.height = 240;
    paintWall(art.getContext('2d'), exhibit);
    painted.set(exhibit, art);
  }
  g.drawImage(art, 0, 0);
  if (exhibit.plant) plant(g, 646, 216, exhibit.plant, still ? 0 : p);
  if (exhibit.party) bunting(g, still ? 0 : p);
}

// A memory post beside the desk, clear of whatever is on it. x runs away from the
// chair, and y = 0 is the floor under it.
export function drawPost(g, { trophy, touches, pins, photo, anniversary, back }, p, still) {
  if (!trophy && !touches && !pins) return;
  const x = 69,
    sway = (i) => (still ? 0 : round(sin(p * 1.4 + i) * 0.7));
  disc(g, x + 1, -8, 6, 2, '#20183a70');
  box(g, x - 3, -11, 8, 3, ink);
  box(g, x - 2, -11, 6, 1, '#c07a4c');
  box(g, x - 1, -49, 4, 39, ink);
  box(g, x, -48, 2, 37, oak);
  box(g, x, -48, 1, 37, '#d28f58');
  // The arm carries the hanging things.
  stripe(g, x - 9, -51, 20, 4, ink);
  stripe(g, x - 8, -50, 18, 1, gold);
  stripe(g, x - 8, -49, 18, 1, '#c07a4c');
  if (trophy) {
    const y = -48;
    box(g, x - 4, y - 11, 10, 5, ink);
    box(g, x - 2, y - 12, 6, 9, ink);
    box(g, x - 3, y - 4, 8, 4, ink);
    box(g, x - 3, y - 10, 8, 2, gold);
    box(g, x - 1, y - 11, 4, 6, honey);
    box(g, x - 1, y - 11, 1, 4, paper);
    box(g, x, y - 5, 2, 2, honey);
    box(g, x - 2, y - 3, 6, 2, oak);
  } else disc(g, x, -50, 2, 2, gold);
  if (touches > 0) {
    // Someone they work with, or themselves, in a brass frame.
    const u = x - 4, y = -44,
      [, , , fur, dark] = colors[photo.look],
      shirt = colors[photo.outfit][6];
    box(g, u, y, 10, 12, ink);
    box(g, u + 1, y + 1, 8, 10, gold);
    box(g, u + 2, y + 2, 6, 8, '#9fd8dc');
    box(g, u + 2, y + 3, 1, 2, dark);
    box(g, u + 7, y + 3, 1, 2, dark);
    box(g, u + 2, y + 4, 6, 4, fur);
    box(g, u + 3, y + 5, 1, 2, ink);
    box(g, u + 6, y + 5, 1, 2, ink);
    box(g, u + 2, y + 8, 6, 2, shirt);
  }
  // Commemorative pins go down a sash.
  if (pins) box(g, x - 1, -31, 5, pins * 4 + 1, ink);
  for (let i = 0; i < pins; i++) {
    box(g, x, -30 + i * 4, 3, 3, pinColors[i]);
    box(g, x, -30 + i * 4, 1, 1, paper);
  }
  if (touches > 1) {
    // A hanging pot of ivy.
    const u = x + 9 + sway(2);
    box(g, x + 9, -40, 1, 4, paper);
    for (const [dx, y, w] of [[-4, -33, 3], [-5, -29, 2], [3, -33, 3], [4, -30, 2], [4, -26, 2]]) {
      box(g, u + dx - 1, y - 1, w + 2, 5, ink);
      box(g, u + dx, y, w, 3, jade);
      box(g, u + dx, y, 1, 1, mint);
    }
    box(g, u - 3, -36, 7, 7, ink);
    box(g, u - 2, -35, 5, 5, coral);
    box(g, u - 3, -37, 7, 2, jade);
    box(g, u - 1, -37, 2, 1, mint);
  }
  if (touches > 2)
    for (let i = 0; i < 2; i++) {
      // Paper cranes on a thread.
      const u = x - 8 + sway(i), y = -43 + i * 7;
      box(g, x - 8, y - 5, 1, 5, '#fff3cd90');
      box(g, u - 2, y - 1, 5, 4, ink);
      box(g, u - 1, y, 3, 2, i ? mint : coral);
      box(g, u + 1, y - 1, 1, 1, paper);
    }
  if (anniversary || back) {
    // A pennant for today's anniversary, or for a return after a long absence.
    const y = -76,
      flap = still ? 0 : round(sin(p * 3));
    box(g, x, y, 2, trophy ? 16 : 25, ink);
    for (let i = 0; i < 14; i++) {
      const h = 11 - floor(i * 0.7),
        v = y + floor(i * 0.35) + (i > 6 ? flap : 0);
      box(g, x + 2 + i, v, 1, h, ink);
      box(g, x + 2 + i, v + 1, 1, Math.max(0, h - 2), anniversary ? coral : jade);
    }
    box(g, x + 4, y + 3, 3, 4, paper);
  }
}

// The employee photograph, 48 x 56 logical pixels. The backdrop is their own.
export function photograph(canvas, key, worn, role, scale = 1) {
  canvas.width = 48 * scale;
  canvas.height = 56 * scale;
  const g = canvas.getContext('2d'),
    n = hash(key);
  g.imageSmoothingEnabled = false;
  g.scale(scale, scale);
  const [deep, light] = dyes[floor(n / 5) % dyes.length];
  box(g, 0, 0, 48, 56, deep);
  if (n % 3 === 0) {
    // Evening skyline.
    disc(g, 36, 13, 6, 6, gold);
    for (let i = 0; i < 8; i++) {
      const h = 12 + (floor(n / (i + 3)) % 17);
      box(g, i * 6, 56 - h, 6, h, ink + 'b0');
      for (let y = 58 - h; y < 54; y += 4) box(g, i * 6 + 2, y, 1, 1, light);
    }
  } else if (n % 3 === 1) {
    // Library.
    for (let y = 0; y < 4; y++) {
      box(g, 0, y * 14 + 12, 48, 2, ink + '90');
      for (let i = 0; i < 12; i++) {
        const h = 7 + (floor(n / (i + 2 + y)) % 5);
        box(g, i * 4, y * 14 + 12 - h, 3, h, [light + '90', gold + '80', coral + '80'][(i + y) % 3]);
      }
    }
  } else {
    // Studio paper with a soft lamp.
    disc(g, 24, 25, 23, 22, light + '45');
    disc(g, 24, 25, 17, 16, light + '55');
    for (let i = 0; i < 48; i += 8) box(g, i, 46, 5, 1, light + '80');
  }
  // `walk` asks for the standing pose, with the bag on their back.
  const person = { ...worn, role, lookExtras: worn.extras, seat: 0, seed: n, walk: true };
  g.drawImage(sprite(person), 80, 0, 40, 64, 3, 2, 40, 64);
  clothes(g, person, 22, 42);
  accessory(g, worn.accessory, 22, 23);
  faceware(g, person, 22, 23);
  return canvas;
}
