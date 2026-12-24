import { box, disc, line, slab, stripe } from './workbench.js';
import { sprite, colors } from './workers.js';
import { glow } from './studio.js';
import { accessory } from './clothes.js';

const ink = '#1c293c',
  cream = '#fff2c7',
  honey = '#ffc463',
  bark = '#79424a';

const lamps = [109, 193, 493, 563].map((x) => [
  x,
  Math.round(9 + Math.abs(x - 334) / 2),
  x % 3 === 0 ? 22 : 14,
]);
export function lamplight() {
  for (const [x, y, h] of lamps) {
    glow(x, y + h + 6, 43, 42, '#ffb8549a');
    glow(x, y + 78, 64, 34, '#ffb45855');
  }
  glow(155, 181, 78, 57, '#ffad4c77');
}
function pendant(g, x, y, h) {
  const b = y + h;
  line(g, x, y, x, b, 2, ink);
  box(g, x - 3, b - 4, 7, 6, bark);
  glow(x, b + 6, 38, 32, '#ffaf5299');
  disc(g, x, b + 6, 10, 10, ink);
  disc(g, x, b + 6, 9, 9, '#e68739');
  disc(g, x, b + 6, 8, 8, honey);
  disc(g, x, b + 7, 6, 7, cream);
  for (let i = -1; i <= 1; i++) box(g, x - 8, b + 6 + i * 4, 17, 1, '#ffac4f');
  disc(g, x, b + 15, 4, 1, bark);
  glow(x, b + 15, 18, 14, '#ffde8177');
}
function bar(g) {
  slab(g, 214, 138, 22, 70, 23, ink, ink, ink);
  slab(g, 214, 139, 21, 69, 20, honey, '#b56341', '#87423f');
  for (let i = 0; i < 66; i += 4) box(g, 167 + i, 177 - i / 2, 2, 17, '#d8894f');
  stripe(g, 166, 185, 69, 2, '#ffbf6b', -1);
  // Espresso machine, steam wand, cup stack and amber beans under glass.
  slab(g, 192, 132, 15, 22, 19, ink, ink, ink);
  slab(g, 192, 133, 14, 21, 17, '#92d3bd', '#357578', '#2a525a');
  stripe(g, 187, 154, 18, 10, ink, -1);
  stripe(g, 187, 163, 19, 2, cream, -1);
  for (let i = 0; i < 3; i++) disc(g, 189 + i * 6, 151 - i * 3, 2, 2, i === 0 ? '#f67658' : honey);
  for (let i = 0; i < 2; i++) {
    box(g, 189 + i * 8, 157 - i * 4, 5, 5, cream);
    box(g, 190 + i * 8, 153 - i * 4, 2, 4, '#db9574');
  }
  for (let i = 0; i < 3; i++) {
    box(g, 211, 141 - i * 4, 8, 5, ink);
    box(g, 212, 142 - i * 4, 6, 3, cream);
  }
  for (let i = 0; i < 2; i++) {
    const x = 158 + i * 10,
      y = 167 - i * 5;
    box(g, x, y, 9, 12, ink);
    box(g, x + 1, y + 1, 7, 9, '#a5e5ce');
    box(g, x + 2, y + 4, 5, 6, bark);
    box(g, x + 2, y + 5, 1, 3, honey);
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
  // Sea-green checkerboard recreation room. Wide gaps align with the aisles.
  for (let i = 0; i < 5; i++) for (let j = 0; j < 14; j++) {
    slab(g, 334 + 18 * i - j * 20, 74 + 9 * i + j * 10, 18, 20, 0,
      (i + j) % 2 ? '#69988a' : '#588481');
  }
  for (const [start, end] of [[0, 10], [36, 80], [148, 220], [256, 280]])
    screen(g, 426 - end, 120 + end / 2, end - start, 14, -1, true);
  // Tatami below the cushion sofa, beyond an open shoji door.
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
    const x = 54 + i * 30 - j * 36, y = 214 + i * 15 + j * 18;
    slab(g, x, y, 30, 36, 0, '#325359');
    slab(g, x, y + 1, 28, 34, 0, '#baa468');
    for (let n = 2; n < 34; n += 3) stripe(g, x - n, y + 1 + Math.floor(n / 2), 28, 1, '#e0c387');
  }
  screen(g, -18, 250, 72, 49, -1, false);
  screen(g, 54, 214, 64, 34, 1, false);
  screen(g, -18, 250, 90, 8, 1, true);
  for (const [x, y] of [[80, 253], [50, 268]]) {
    slab(g, x - 7, y - 18, 38, 25, 4, ink, '#814952', ink);
    slab(g, x - 7, y - 19, 37, 24, 3, cream, '#dda083', '#f7be97');
    slab(g, x - 7, y - 20, 10, 20, 3, '#fff3de', '#dbb4a1', '#e7caad');
    quilt(g, x + 7, y + 2, x === 80);
  }
  // Two little paper lanterns flanking the cushions.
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
  for (const [x, y, h] of lamps) pendant(g, x, y, h);
  // A low library and the ledge where the office cat sleeps.
  slab(g, 570, 171, 91, 16, 20, ink, ink, ink);
  slab(g, 570, 171, 90, 15, 17, '#f2a35d', '#693e42', '#ae5842');
  stripe(g, 555, 179, 90, 2, '#ffcf89');
  stripe(g, 555, 196, 90, 2, '#ed9150');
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
    breath = Math.round(Math.sin(age * 2) * 1.5);
  g.save();
  g.translate(x - 12, y - 18 + breath);
  g.rotate(-Math.PI / 6);
  g.drawImage(sprite(a), 280, 7, 40, 28, -20, -14, 40, 28);
  accessory(g, a.accessory, 0, 0);
  g.restore();
  quilt(g, x + 7, y + 1 + breath, x === 80);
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
  const lift = Math.round(Math.max(0, Math.sin(a.actionAge * 2)) * 10),
    x = a.walk.x - 17 + Math.floor(lift / 2),
    y = a.walk.y - 28 - lift;
  box(g, x - 6, y - 9, 13, 11, ink);
  box(g, x - 5, y - 8, 11, 9, cream);
  disc(g, x, y - 8, 5, 2, bark);
  reach(g, a, x + 5, y, 0);
  for (let i = 0; i < 3; i++) {
    const k = Math.floor(a.actionAge * 10 + i * 4) % 12;
    box(g, x - 3 + i * 2, y - 12 - k, 2, 3, '#fff5cd99');
  }
}
