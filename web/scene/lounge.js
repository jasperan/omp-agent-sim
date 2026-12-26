import { box, disc, line, sipping, slab, stripe } from './workbench.js';
import { steam } from './desks.js';
import { sprite, colors } from '../crew/workers.js';
import { glow } from './studio.js';
import { accessory } from '../crew/clothes.js';
import { drawPin } from '../building/academy-pins.js';

const ink = '#1c293c',
  cream = '#fff2c7',
  honey = '#ffc463',
  bark = '#79424a';

const { round, floor, sin, max, min } = Math;

// Clear of the clock, the curtains and the shelves on the library.
export const lamps = [[109, 14], [189, 8], [503, 8], [718, 14]].map(([x, cord]) => [
  x,
  floor(9 + Math.abs(x - 334) / 2),
  cord,
]);
export function lamplight() {
  for (const [x, y, h] of lamps) {
    glow(x, y + h + 6, 43, 42, '#ffb8549a');
    glow(x, y + 78, 64, 34, '#ffb45855');
  }
  glow(155, 181, 78, 57, '#ffad4c77');
}
const lanternsPainted = [];
function paintLantern(lit) {
  const c = document.createElement('canvas');
  c.width = 23;
  c.height = 32;
  const g = c.getContext('2d');
  g.translate(11, 6);
  box(g, -3, -4, 7, 6, bark);
  disc(g, 0, 6, 10, 10, ink);
  disc(g, 0, 6, 9, 9, lit ? '#e68739' : '#b9a383');
  disc(g, 0, 6, 8, 8, lit ? honey : '#dccba6');
  disc(g, 0, 7, 6, 7, lit ? cream : '#ebdfc0');
  for (let i = -1; i <= 1; i++) box(g, -8, 6 + i * 4, 17, 1, lit ? '#ffac4f' : '#c4b08c');
  disc(g, 0, 15, 4, 1, bark);
  box(g, 0, 17, 1, 5, '#d9604f');
  return c;
}
// Paper lanterns swing on their cords, each in its own time. They are out in full daylight.
export function lanterns(g, t, wind = 1, lit = true) {
  const lantern = (lanternsPainted[+lit] ??= paintLantern(lit));
  for (const [x, y, h] of lamps) {
    const swing = round(sin(t * 0.9 + x) * 1.4 * wind);
    line(g, x, y, x + swing, y + h - 4, 2, ink);
    g.drawImage(lantern, x + swing - 11, y + h - 6);
  }
}

// Leaves on a hanging or trailing plant. Side to side they lag along the stem.
const moss = '#2f8168', leaf = '#5cc48c', lime = '#a5e08c';
const trailing = [
  [146, 152, 3], [150, 153, 5], [154, 150, 4], // the wall pot below the prints
  [558, 137, 4], [562, 139, 6], // over the shelves
];
export function greenery(g, t, wind = 1) {
  for (const [x, y, n] of trailing) {
    for (let k = 0; k < n; k++) {
      const u = x + round(sin(t * 1.1 - k * 0.6 + x) * k * 0.22 * wind);
      box(g, u, y + k * 3, 1, 3, moss);
      box(g, u + (k % 2 ? 0 : -3), y + k * 3, 4, 3, ink);
      box(g, u + (k % 2 ? 1 : -2), y + k * 3, 2, 2, (k + x) % 3 ? leaf : lime);
    }
  }
}

function pastries(g) {
  // A glass case with two shelves, still half full at this hour.
  slab(g, 218, 130, 13, 14, 13, ink, ink, ink);
  slab(g, 218, 131, 12, 13, 11, '#d5f3ee', '#8bbcc0', '#cfe9df');
  for (const h of [0, 5]) {
    stripe(g, 206, 145 + h, 11, 2, '#c98b63');
    stripe(g, 219, 150 + h, 11, 1, '#b5774f', -1);
  }
  for (let i = 0; i < 3; i++) {
    box(g, 206 + i * 4, 143 + i * 2, 3, 2, ['#f4b9c4', '#e0a055', '#a5543f'][i]);
    box(g, 206 + i * 4, 148 + i * 2, 3, 2, ['#e0a055', '#f3d28b', '#e0a055'][i]);
  }
  for (const [x, y, color] of [[219, 147, '#d98b45'], [223, 145, '#f4b9c4'], [227, 143, '#d98b45'], [220, 152, '#f3d28b'], [225, 149, '#a5543f']]) {
    box(g, x, y, 4, 3, bark);
    box(g, x, y, 3, 2, color);
  }
  box(g, 218, 144, 1, 8, '#ffffff');
}
function bar(g) {
  slab(g, 214, 138, 22, 70, 23, ink, ink, ink);
  slab(g, 214, 139, 21, 69, 20, '#ffd08a', '#b56341', '#87423f');
  // Polished oak: a long highlight, and the panels of the cupboards below.
  stripe(g, 150, 171, 62, 1, '#fff0c4', -1);
  for (let i = 0; i < 66; i += 4) box(g, 167 + i, 177 - i / 2, 2, 17, '#a5563f');
  stripe(g, 166, 185, 69, 2, '#ffbf6b', -1);
  for (const x of cupboards) {
    stripe(g, x, 191 - (x - 166) / 2, 12, 14, '#5e2f38', -1);
    stripe(g, x + 1, 191 - (x - 166) / 2, 10, 12, '#b86a48', -1);
    stripe(g, x + 1, 191 - (x - 166) / 2, 10, 1, '#e79a5e', -1);
    box(g, x + 9, 192 - (x - 166 >> 1), 2, 2, honey);
  }
  // Today's coffee, in chalk.
  stripe(g, 186, 176, 22, 17, ink, -1);
  stripe(g, 187, 176, 20, 15, '#c98452', -1);
  stripe(g, 188, 177, 18, 12, '#26413f', -1);
  stripe(g, 192, 177, 9, 1, '#fff2c7', -1);
  for (const [y, w, color] of [[181, 6, '#ffbfa0'], [183, 8, '#a9e5cf'], [185, 5, '#fff2c7']]) {
    stripe(g, 190, y, w, 1, color, -1);
    stripe(g, 201, y - 5, 3, 1, honey, -1);
  }
  // Espresso machine, steam wand, cup stack and amber beans under glass.
  slab(g, 192, 132, 15, 22, 19, ink, ink, ink);
  slab(g, 192, 133, 14, 21, 17, '#92d3bd', '#357578', '#2a525a');
  stripe(g, 174, 142, 17, 1, '#d2f6e4', -1);
  stripe(g, 187, 154, 18, 10, ink, -1);
  stripe(g, 187, 163, 19, 2, cream, -1);
  for (let i = 0; i < 3; i++) disc(g, 189 + i * 6, 151 - i * 3, 2, 2, i === 0 ? '#f67658' : honey);
  for (let i = 0; i < 2; i++) {
    box(g, 189 + i * 8, 157 - i * 4, 5, 5, cream);
    box(g, 190 + i * 8, 153 - i * 4, 2, 4, '#db9574');
  }
  // Cups keep warm on the lid.
  for (const [x, y, color] of [[181, 139, cream], [187, 136, '#ff9c86'], [193, 133, cream], [192, 139, '#8fdcc6']]) {
    box(g, x, y - 1, 6, 5, ink);
    box(g, x + 1, y, 4, 3, color);
    box(g, x + 1, y, 4, 1, bark);
  }
  pastries(g);
  for (let i = 0; i < 2; i++) {
    const x = 158 + i * 10,
      y = 167 - i * 5;
    box(g, x, y, 9, 12, ink);
    box(g, x + 1, y + 1, 7, 9, '#a5e5ce');
    box(g, x + 2, y + 4, 5, 6, bark);
    box(g, x + 2, y + 5, 1, 3, honey);
  }
  // One stool, out of the way of whoever is waiting.
  disc(g, 238, 154, 7, 3, '#17303a66');
  for (const d of [-4, 0, 4]) line(g, 238, 140, 238 + d, d ? 153 : 154, 2, ink);
  disc(g, 238, 139, 7, 4, ink);
  disc(g, 238, 138, 6, 3, bark);
  disc(g, 238, 137, 6, 2, '#f27f66');
  box(g, 235, 136, 4, 1, '#ffc0a4');
}
const cupboards = [168, 214];

// The machine in the studio supplies the satellite coffee stations.
const uses = new WeakMap();
export function lately(g, actors, t) {
  let last = uses.get(g);
  if (!last || t < last.at) uses.set(g, (last = { at: t, coffee: -9 }));
  last.at = t;
  if (actors.some(a => a.action === 'coffee')) last.coffee = t;
  const open = 1 - min(1, max(0, (t - last.coffee - 1.6) / 0.5));
  if (open > 0) {
    // Whoever made the coffee left the cupboard open.
    const w = round(9 * open), x = 214, y = 167;
    stripe(g, x + 1, y, 10, 12, '#3a2230', -1);
    box(g, x + 3, y + 4, 3, 4, cream);
    box(g, x + 7, y + 2, 3, 4, '#8fdcc6');
    stripe(g, x + 11, y - 5, w, 14, ink, 1);
    stripe(g, x + 11, y - 4, max(0, w - 1), 12, '#d8855a', 1);
  }
}
export function barLife(g, t, brewing) {
  steam(g, 176, 138, t, brewing ? 4 : 2);
  // Pressure lamp, and a drip into the cup while somebody waits for it.
  box(g, 201, 145, 2, 2, brewing && floor(t * 4) % 2 ? '#ff6c55' : '#7ff7c8');
  if (brewing) {
    const k = floor(t * 14) % 5;
    box(g, 191, 157 - 3 + k, 1, 2, '#7a3f34');
    steam(g, 192, 154, t + 0.7, 2);
  }
}

// Hinoki rails, indigo binding and warm rice-paper panels. The low walls are
// cut away on the viewer's side so residents remain visible in both rooms.
function screen(g, x, y, w, h, dir, glass) {
  stripe(g, x, y - h, w, h + 2, ink, dir);
  stripe(g, x, y - h + 2, w, h - 4, glass ? '#53888c' : '#ffc987', dir);
  stripe(g, x, y - h + 2, w, 2, '#c17b57', dir);
  stripe(g, x, y - h + 4, w, 1, honey, dir);
  for (let i = 0; i <= w - 3; i += 9) {
    const b = y + Math.floor(dir * i / 2);
    box(g, x + i, b - h, 2, h, glass ? '#285062' : bark);
    for (let j = 7; j < h - 4; j += 8)
      stripe(g, x + i + 2, b - j + dir, Math.min(7, w - i - 2), 1, glass ? '#8dc9bd' : '#da8a5c', dir);
  }
  for (const i of [0, w - 3]) {
    const b = y + Math.floor(dir * i / 2);
    box(g, x + i, b - h - 3, 4, h + 5, ink);
    box(g, x + i + 1, b - h, 2, h - 1, bark);
    box(g, x + i, b - h - 3, 4, 2, honey);
  }
}

function quilt(g, x, y, pink) {
  // Two blankets, the lower one longer and just showing.
  slab(g, x, y - 14, 21, 24, 3, pink ? '#7c4a78' : '#2f7a78', pink ? '#5d3763' : '#245c62', pink ? '#6b3f6d' : '#296a6e');
  const base = pink ? '#a84e5a' : '#34507a', top = pink ? '#ed887d' : '#5386ae';
  slab(g, x - 1, y - 16, 20, 22, 4, base, base, base);
  slab(g, x - 1, y - 17, 19, 21, 2, top, base, base);
  // A folded linen hem and a scattering of little four-petal flowers.
  slab(g, x - 2, y - 18, 5, 21, 1, cream, '#dda083', '#eee2bc');
  for (const [u, v] of [[8, 6], [14, 11], [8, 16], [14, 2]]) {
    const a = x + u - v, b = y - 17 + (u + v >> 1);
    box(g, a - 2, b, 5, 1, cream);
    box(g, a, b - 1, 1, 3, cream);
    box(g, a, b, 1, 1, honey);
  }
}

export function rooms(g) {
  // Sea-green checkerboard lobby. Wide gaps align with the aisles.
  for (let i = 0; i < 5; i++) for (let j = 0; j < 14; j++) {
    slab(g, 334 + 18 * i - j * 20, 74 + 9 * i + j * 10, 18, 20, 0,
      (i + j) % 2 ? '#69988a' : '#588481');
  }
  for (const [start, end] of [[0, 10], [36, 80], [148, 220], [256, 280]])
    screen(g, 426 - end, 120 + end / 2, end - start, 14, -1, true);
  // The tailor's alcove, beyond an open shoji door.
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
    const x = 54 + i * 30 - j * 36, y = 214 + i * 15 + j * 18;
    slab(g, x, y, 30, 36, 0, '#325359');
    slab(g, x, y + 1, 28, 34, 0, '#baa468');
    for (let n = 2; n < 34; n += 3) stripe(g, x - n, y + 1 + Math.floor(n / 2), 28, 1, '#e0c387');
  }
  screen(g, -18, 250, 72, 49, -1, false);
  screen(g, 54, 214, 64, 34, 1, false);
  screen(g, -18, 250, 90, 8, 1, true);
  // Brass rail, stepped hangers, cuffs and a strip of white collar.
  for (const x of [25, 73]) {
    const y = 243 + ((x - 25) >> 1);
    disc(g, x, y, 7, 3, ink);
    line(g, x, y, x, y - 45, 4, ink);
    line(g, x, y, x, y - 45, 2, honey);
  }
  line(g, 23, 197, 75, 223, 4, ink);
  line(g, 23, 197, 75, 223, 2, honey);
  ['#528799', '#ca5656', '#eda649', '#4b9986', '#93629c'].forEach((color, i) => {
    const x = 33 + i * 8, y = 202 + i * 4;
    line(g, x, y, x, y + 6, 2, cream);
    disc(g, x, y + 9, 8, 5, ink);
    box(g, x - 6, y + 10, 13, 20, ink);
    box(g, x - 5, y + 8, 11, 20, color);
    box(g, x - 6, y + 9, 3, 10, color);
    box(g, x - 6, y + 19, 3, 2, cream);
    box(g, x - 3, y + 7, 6, 2, cream);
    box(g, x - 1, y + 9, 2, 19, '#43284570');
  });
  // A low cutting table with folded bolts of fabric.
  slab(g, 43, 252, 29, 21, 12, ink, bark, ink);
  slab(g, 43, 251, 28, 20, 2, '#ffc280', '#ba6850', '#9d4c3a');
  for (let i = 0; i < 3; i++)
    slab(g, 42, 251 - i * 3, 16, 11, 3, ['#559784', '#f6df92', '#ef8074'][i], bark, '#7b4858');
  for (const x of [51, 56]) {
    disc(g, x, 259, 2, 2, ink);
    disc(g, x, 259, 1, 1, honey);
    line(g, x, 260, 107 - x, 265, 1, cream);
  }
  // A split curtain drawn back to the end of its rail.
  stripe(g, 54, 181, 66, 2, honey, 1);
  for (let i = 0; i < 4; i++) {
    const x = 57 + i * 5, y = 184 + ((i * 5) >> 1);
    stripe(g, x, y, 5, 29 - (i % 2) * 2, ink, 1);
    stripe(g, x, y, 4, 27 - (i % 2) * 2, i % 2 ? '#3f6d9c' : '#345a86', 1);
    box(g, x + 1, y + 2, 1, 23, '#6f9cc4');
    if (i % 2) disc(g, x + 2, y + 14, 1, 1, cream);
  }
  // Slippers wait in pairs where the matting ends.
  for (const [x, y, color] of [[103, 259], [72, 275]].map((at, i) => [...at, i ? '#5f8fc0' : '#ec7a72'])) {
    for (const d of [0, 6]) {
      slab(g, x + d, y - 3 + d / 2, 5, 7, 1, ink, ink, ink);
      slab(g, x + d, y - 3 + d / 2, 4, 6, 1, color, '#7a4a62', '#7a4a62');
      box(g, x + d - 1, y - 2 + d / 2, 3, 1, cream);
    }
  }
  // Two little paper lanterns flanking the wardrobe.
  for (const [x, y] of [[13, 245], [107, 236]]) {
    disc(g, x, y, 7, 3, ink);
    box(g, x - 1, y - 22, 3, 22, ink);
    disc(g, x, y - 17, 7, 10, bark);
    disc(g, x, y - 17, 6, 9, honey);
    for (let i = -6; i <= 6; i += 3) box(g, x - 5, y - 17 + i, 11, 1, '#ffefac');
    glow(x, y - 17, 22, 23, '#ffb55688');
  }
}
function daybed(g) {
  disc(g, 128, 218, 49, 21, '#864b50');
  disc(g, 128, 217, 47, 19, '#ffca78');
  disc(g, 128, 217, 43, 17, '#de7554');
  for (const [x, y, w, h, color] of [
    [126, 210, 39, 16, ink],
    [126, 208, 38, 16, '#a34552'],
    [126, 199, 38, 17, ink],
    [126, 199, 37, 16, '#df5f51'],
    [126, 197, 36, 14, '#ff9471'],
    [126, 206, 34, 11, '#cc544f'],
    [126, 205, 32, 10, '#ffbc88'],
    [107, 199, 13, 8, bark],
    [107, 198, 12, 7, cream],
  ])
    disc(g, x, y, w, h, color);
  for (const x of [92, 160]) {
    disc(g, x, 207, 8, 10, ink);
    disc(g, x, 207, 7, 9, '#de5c58');
    disc(g, x, 204, 6, 6, '#ff9872');
    box(g, x - 3, 200, 5, 2, '#ffd6a2');
  }
  box(g, 136, 208, 15, 14, '#21626a');
  box(g, 138, 208, 11, 14, '#4ab6a0');
  box(g, 141, 209, 2, 12, cream);
}
// What stands in front of the glass: sills, oak posts and one solid bay. These
// belong here and not on the wall, as the view is painted over the wall.
const post = (g, x, w, dir) => {
  const y = 6 + Math.abs(x - 334) / 2;
  stripe(g, x, y, w, 68, ink, dir);
  stripe(g, x + 1, y + 1, w - 2, 66, '#a8623f', dir);
  stripe(g, x + 1, y + 1, 2, 66, '#e29a5c', dir);
  stripe(g, x - 2, y + 2 - dir, w + 4, 4, ink, dir);
  stripe(g, x - 1, y + 2 - dir, w + 2, 2, honey, dir);
  stripe(g, x - 1, y + 61, w + 2, 6, '#7a443c', dir);
  stripe(g, x - 1, y + 61, w + 2, 1, '#e29a5c', dir);
};
function print(g, x, y, w, h, sky, draw) {
  stripe(g, x, y, w, h, ink, -1);
  stripe(g, x + 1, y, w - 2, h - 2, '#d59456', -1);
  stripe(g, x + 3, y + 1, w - 6, h - 6, cream, -1);
  stripe(g, x + 4, y + 1, w - 8, h - 8, sky, -1);
  draw(x + 4, y + 1);
}
function piers(g) {
  // Depth in the window openings: shade under the head, light on the sill.
  for (const [x, w, dir] of [[48, 162, -1], [258, 70, -1], [340, 420, 1]]) {
    const y = 14 + Math.abs(x - 334) / 2;
    stripe(g, x, y, w, 2, '#12182c88', dir);
    stripe(g, x, y + 41, w, 5, '#8d5141', dir);
    stripe(g, x, y + 41, w, 2, '#f0b070', dir);
  }
  stripe(g, 116, 122, 43, 46, ink, -1);
  stripe(g, 117, 122, 41, 45, '#2f6f74', -1);
  stripe(g, 117, 123, 41, 1, '#5fa8a0', -1);
  for (let i = 0; i < 40; i += 8) stripe(g, 118 + i, 124 - i / 2, 1, 42, '#285f68', -1);
  print(g, 121, 129, 17, 23, '#f2a07b', (x, y) => {
    disc(g, x + 5, y + 3, 2, 2, cream);
    for (let i = 0; i < 9; i++) box(g, x + i, y + 13 - (i >> 1) - (i < 5 ? i : 8 - i), 1, 2 + (i < 5 ? i : 8 - i), '#6d4f84');
  });
  print(g, 141, 121, 14, 17, '#7cc4bd', (x, y) => {
    disc(g, x + 3, y + 4, 2, 2, '#f58b63');
    box(g, x + 1, y + 0, 1, 2, '#f58b63');
    box(g, x + 4, y - 1, 1, 2, '#f58b63');
  });
  for (const [x, w, dir] of [[101, 7, -1], [327, 8, -1], [334, 8, 1], [484, 8, 1], [757, 9, 1]]) post(g, x, w, dir);
  // A wall pot below the prints; its leaves move with the draught.
  box(g, 144, 143, 13, 9, ink);
  box(g, 145, 144, 11, 7, '#c9704e');
  box(g, 145, 144, 11, 2, '#f0a566');
  for (let i = 0; i < 6; i++) disc(g, 145 + i * 2, 142 - (i % 3), 2, 2, i % 2 ? leaf : moss);
}

const bindings = ['#c0564e', '#4f8f96', '#e4b45c', '#7b62a0', '#4f9a72', '#e9dcc0'];
function library(g) {
  // A low walnut case, the ledge where the office cat sleeps.
  slab(g, 570, 171, 91, 16, 20, ink, ink, ink);
  slab(g, 570, 171, 90, 15, 17, '#c98050', '#693e42', '#8c4a40');
  stripe(g, 558, 178, 84, 1, '#efb27a');
  stripe(g, 555, 179, 90, 2, '#ffcf89');
  stripe(g, 555, 196, 90, 2, '#b86848');
  // Tall shelves at the near end, a globe on top.
  slab(g, 571, 126, 24, 16, 45, ink, ink, ink);
  slab(g, 571, 127, 23, 15, 43, '#b8704a', '#8c4a40', '#5c323d');
  stripe(g, 556, 135, 22, 1, '#ffcf89');
  for (let k = 0; k < 3; k++) {
    stripe(g, 558, 137 + k * 14, 19, 12, '#33213a');
    for (let i = 0; i < 6; i++) {
      const h = 8 + ((i * 7 + k * 5) % 3), x = 558 + i * 3, y = 149 + k * 14 - h + ((i * 3) >> 1);
      if (k === 1 && i > 3) continue;
      box(g, x, y, 3, h, bindings[(i * 5 + k) % 6]);
      box(g, x, y, 1, h, ink);
      box(g, x + 1, y + 2, 2, 1, cream);
    }
  }
  // Rolled maps in the gap.
  for (const [x, y] of [[571, 164], [575, 166], [573, 161]]) {
    disc(g, x, y, 2, 2, ink);
    disc(g, x, y, 1, 1, cream);
  }
  line(g, 572, 132, 572, 126, 3, ink);
  disc(g, 572, 121, 7, 7, ink);
  disc(g, 572, 121, 6, 6, '#4e93b8');
  disc(g, 570, 119, 3, 2, '#8ed08c');
  disc(g, 574, 123, 2, 2, '#8ed08c');
  line(g, 565, 126, 579, 115, 1, honey);
  // The ladder rolls along a brass rail.
  stripe(g, 545, 136, 34, 1, honey);
  for (const [x, y] of [[543, 200], [552, 204]]) {
    line(g, x, y, x + 6, y - 63, 4, ink);
    line(g, x, y, x + 6, y - 63, 2, '#d08a52');
    disc(g, x, y, 2, 2, ink);
    box(g, x, y, 1, 1, honey);
  }
  for (let i = 0; i < 7; i++) {
    const x = 545 + ((i * 5) >> 3), y = 193 - i * 8;
    line(g, x, y, x + 8, y + 4, 3, ink);
    line(g, x, y, x + 8, y + 4, 1, '#ffc88a');
  }
}

export function furnishings(g) {
  // Brass elevator gate and illuminated up chevron.
  stripe(g, 212, 72, 44, 65, ink, -1);
  stripe(g, 214, 74, 40, 61, '#bf8056', -1);
  stripe(g, 217, 84, 34, 57, ink, -1);
  for (const x of [219, 235]) {
    const y = 85 - (x - 219) / 2;
    stripe(g, x, y, 14, 54, '#387380', -1);
    stripe(g, x, y, 3, 53, '#6fa396', -1);
    stripe(g, x + 4, y + 4, 7, 37, '#28566a', -1);
  }
  line(g, 230, 71, 234, 65, 2, honey);
  line(g, 234, 65, 238, 67, 2, honey);
  for (const [x, y, h] of lamps) {
    glow(x, y + h + 6, 38, 32, '#ffaf5299');
    glow(x, y + h + 15, 18, 14, '#ffde8177');
  }
  piers(g);
  library(g);
  bar(g);
  daybed(g);
  // Copper floor lamp by the reading couch.
  disc(g, 161, 205, 8, 3, ink);
  line(g, 161, 204, 161, 154, 3, ink);
  line(g, 161, 203, 161, 154, 1, honey);
  for (let i = 0; i < 13; i++) {
    const w = 6 + Math.floor(i / 2);
    box(g, 161 - w, 149 + i, 2 * w + 1, 1, ink);
    box(g, 162 - w, 150 + i, 2 * w - 1, 1, i % 4 ? '#ffbf62' : '#ffdd8f');
  }
  glow(161, 164, 26, 27, '#ffcb6877');
}
export function sleeper(g, a) {
  const { x, y } = a.walk,
    age = a.actionAge,
    breath = round(sin(age * 2) * 1.5),
    // Now and then they turn over, and the pillow goes along.
    turn = age % 11,
    shift = turn < 1.2 ? round(3 * sin((turn / 1.2) * Math.PI)) : 0;
  slab(g, x - 9 + shift, y - 21, 9, 19, 3, '#fff8ea', '#dbb4a1', '#e7caad');
  box(g, x - 16 + shift, y - 11, 6, 1, '#e7caad');
  g.save();
  g.translate(x - 12 + shift, y - 18 + breath - (shift >> 1));
  g.rotate(-Math.PI / 6);
  g.drawImage(sprite(a), 280, 7, 40, 28, -20, -14, 40, 28);
  accessory(g, a.accessory, 0, 0);
  if (a.pin) drawPin(g, a.pin, 0, 0);
  g.restore();
  quilt(g, x + 7 + (shift >> 1), y + 1 + breath, a.walk.dir > 0);
  for (let i = 0; i < 2; i++) {
    const k = (age * 0.52 + i / 2) % 1,
      u = x - 15 + Math.round(k * 14),
      v = y - 41 - Math.round(k * 19);
    g.globalAlpha = Math.min(1, k * 6, (1 - k) * 5);
    for (const [size, color] of [
      [4, ink],
      [2, cream],
    ]) {
      line(g, u, v, u + 5, v, size, color);
      line(g, u + 5, v, u, v + 5, size, color);
      line(g, u, v + 5, u + 5, v + 5, size, color);
    }
  }
  g.globalAlpha = 1;
}
function reach(g, a, x, y, bob) {
  const [skin] = colors[a.look];
  const shirt = colors[a.outfit ?? a.look][6];
  const u = a.walk.x + 5,
    v = a.walk.y - 20 + bob;
  line(g, u, v, x, y, 8, ink);
  line(g, u, v, x, y, 6, shirt);
  disc(g, x, y, 4, 4, ink);
  disc(g, x, y, 3, 3, skin);
}
export function plays(g, a, bob) {
  const { x, y } = a.walk,
    stick = Math.round(Math.sin(a.actionAge * 6) * 3);
  line(g, x - 21, y - 27, x - 21 + stick, y - 37, 3, ink);
  disc(g, x - 21 + stick, y - 37, 4, 4, '#ff625e');
  reach(g, a, x - 17 + stick, y - 34 + bob, bob);
  if (bob < 0) disc(g, x - 24, y - 31, 2, 2, honey);
}
export function espresso(g, a) {
  // Held low while it cools, then up, a sip with the elbow out, and down again.
  const age = a.actionAge, { lift, sip } = sipping((age % 5.2) / 4.4),
    x = a.walk.x - 19 + round(9 * lift),
    y = a.walk.y - 25 - round(7 * lift) + (sip ? 0 : round(sin(age * 3) * 0.6));
  if (!lift) {
    // The saucer stays in the other hand.
    disc(g, x, y + 3, 7, 2, ink);
    disc(g, x, y + 2, 6, 1, cream);
  }
  box(g, x - 6, y - 9, 13, 11, ink);
  box(g, x - 5, y - 8, 11, 9, cream);
  box(g, x - 5, y - 4, 11, 2, '#e8765f');
  if (!sip) disc(g, x, y - 8, 5, 2, bark);
  reach(g, a, x + 5, y, 0);
  if (!sip) steam(g, x - 1, y - 12, age, 3);
}
