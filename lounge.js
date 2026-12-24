import { box, disc, line, pot, slab, stripe } from './workbench.js';
import { sprite, colors } from './workers.js';
import { glow } from './studio.js';

const ink = '#1c293c',
  cream = '#fff2c7',
  honey = '#ffc463',
  bark = '#79424a',
  leaf = '#35845e',
  mint = '#89d993';

// A tangerine tree in a slatted cedar tub. Paint the far branches first.
function tree(g, x, y) {
  disc(g, x, y, 27, 9, '#522e4560');
  disc(g, x, y - 3, 15, 7, ink);
  box(g, x - 15, y - 20, 31, 17, ink);
  for (let i = -13; i <= 13; i++) {
    const h = Math.round(Math.sqrt(196 - i * i) / 2);
    box(g, x + i, y - 20 + h, 1, 17, i % 4 === 0 ? bark : i < -7 ? '#ffb464' : i < 7 ? '#d57548' : '#a35740');
  }
  disc(g, x, y - 20, 16, 7, ink);
  disc(g, x, y - 20, 15, 6, honey);
  disc(g, x, y - 20, 13, 5, bark);
  for (const [a, b] of [
    [-13, -46],
    [9, -57],
    [16, -38],
  ]) {
    line(g, x, y - 22, x + a, y + b, 6, ink);
    line(g, x, y - 22, x + a, y + b, 4, bark);
    line(g, x - 1, y - 22, x + a - 1, y + b, 2, '#d08153');
  }
  for (const [dx, dy, w] of [
    [-16, -45, 15],
    [15, -42, 14],
    [12, -56, 16],
    [-6, -60, 19],
    [-21, -57, 10],
    [-5, -45, 13],
  ]) {
    const u = x + dx,
      v = y + dy;
    disc(g, u, v, w, 14, ink);
    disc(g, u, v - 1, w - 1, 12, '#185451');
    disc(g, u - 2, v - 5, w - 3, 10, leaf);
    disc(g, u - 4, v - 8, w - 5, 6, '#60af68');
    for (let i = 0; i < 8; i++) {
      const a = u - 8 + ((i * 7) % 16),
        b = v - 12 + ((i * 5) % 17);
      line(g, a, b, a + 2, b - 2, 2, i % 3 ? mint : '#b4dd72');
    }
    disc(g, u + 4, v + 3, 4, 4, '#65383d');
    disc(g, u + 4, v + 2, 3, 3, '#ff9348');
    box(g, u + 2, v, 3, 2, cream);
  }
}
const lamps = [109, 193, 377, 493, 563, 666, 724].map((x) => [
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
  pot(g, 225, 143, 4, '#f89356');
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
export function garden(g) {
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
  // Window gardens, trailing vines and strands of festoon lights.
  for (const x of [55, 72, 199, 267, 329, 353, 458, 571, 605, 685, 738]) {
    const y = 8 + Math.abs(x - 334) / 2;
    for (let i = -6; i <= 6; i += 3) {
      const h = 7 + ((x + i * 7) % 17);
      box(g, x + i, Math.floor(y), 1, h, '#145144');
      for (let j = 2; j < h; j += 4) {
        const dx = j % 8 === 2 ? 2 : -2;
        line(g, x + i, Math.floor(y) + j, x + i + dx, Math.floor(y) + j + 2, 3, j % 3 ? leaf : mint);
      }
    }
  }
  for (const [x, y, h] of lamps) pendant(g, x, y, h);
  // A low library and the ledge where the office cat sleeps.
  slab(g, 570, 171, 91, 16, 20, ink, ink, ink);
  slab(g, 570, 171, 90, 15, 17, '#f2a35d', '#693e42', '#ae5842');
  stripe(g, 555, 179, 90, 2, '#ffcf89');
  stripe(g, 555, 196, 90, 2, '#ed9150');
  for (let i = 0; i < 19; i++) {
    const x = 557 + i * 4,
      y = 197 + i * 2,
      h = 8 + ((i * 7) % 6);
    box(g, x, y - h, 3, h, ['#79cdb2', '#cc695f', '#9585ba', '#ffbc65', '#56989c'][i % 5]);
    box(g, x, y - 3, 3, 1, cream);
  }
  pot(g, 567, 180);
  pot(g, 643, 217, 4, '#f39c66');
  tree(g, 354, 108);
  tree(g, 719, 293);
  pot(g, 696, 281);
  pot(g, 733, 302, 4, '#ff8960');
  bar(g);
  tree(g, 77, 221);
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
  // Wide leaves in two raised planters framing the work islands.
  for (const [x, y] of [
    [245, 201],
    [620, 326],
    [470, 382],
    [408, 135],
  ]) {
    slab(g, x, y - 13, 17, 17, 11, ink, ink, ink);
    slab(g, x, y - 12, 16, 16, 9, bark, '#b15c4a', '#834243');
    for (let i = -1; i <= 1; i++) pot(g, x + i * 7, y - 4 + Math.abs(i) * 2, 4, leaf);
  }
}
export function sleeper(g, a) {
  const { x, y } = a.walk,
    age = a.actionAge,
    breath = Math.round(Math.sin(age * 2) * 1.5);
  g.save();
  g.translate(x - 17, y - 24 + breath);
  g.rotate(-Math.PI / 6);
  g.drawImage(sprite(a), 280, 7, 40, 28, -20, -14, 40, 28);
  g.restore();
  disc(g, x + 7, y - 15, 19, 10, ink);
  disc(g, x + 7, y - 16 + breath, 18, 9, '#247579');
  disc(g, x + 7, y - 19 + breath, 17, 6, '#4ab6a0');
  for (let i = 0; i < 3; i++)
    line(g, x - 4 + i * 8, y - 22 + breath, x - 1 + i * 8, y - 11, 2, i === 0 ? cream : '#9ee8b7');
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
