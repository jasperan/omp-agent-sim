import { mannequin } from './gait.js';

// Paw, shadow, fur highlight/base/shadow and three jacket dyes.
export const colors = [
  'fff0ca e99865 ffca68 f68044 ac4240 9bead6 219594 24546b', // ember fox
  'c7f1a4 63ac77 c8f28c 72bf67 2e7866 ffe488 efa443 a65540', // tree frog
  'fff3d3 c89489 c5bac7 878299 504261 ffb694 e66952 923b4e', // raccoon
  'fff0de eba598 fff3e1 ffc8bd c37a86 b6b1f8 8471ca 554d90', // hare
  'ffedb4 ffbb54 95dde8 528ac1 364574 ffd282 ed7953 9f4351', // kingfisher
  'ffe4b1 d48951 efb36c bd7348 73404a c8f38d 6aba79 336969', // honey bear
  'fff2da ffad89 ffa769 d85736 862d32 ffc8db e36792 90345f', // red panda
  'fff3d4 df987c fff3d4 ffdbb8 784454 ffe3bd b69479 704153', // calico
  'ffedc7 dd976e eac198 9e6346 593440 99e9ff 4471bd 293965', // otter
  'fff1e0 e1b9a2 fff8db e9ded0 403549 fce5a4 cf4842 792a44', // panda
  'fff2de cdb7b7 d8dce6 9b9ba8 675578 d5d8ff 9784e8 5a4688', // koala
  'ffdedd f99a9d ffe1ea f9b1ce e55a81 b3efdb 61bfa9 296962', // axolotl
  'ffe6ab ef965d f7d089 b67856 5f3746 f9bd8f c36841 763939', // owl
  'fff0ce f8ac79 ffd27f e39a47 a85738 c5e2ff 6098cc 375188', // shiba
  'f7ceb4 c88b78 fff6dc f5dacb c59686 ffe7be e6b473 974b40', // lamb
  'fff4ce eab679 7686b6 324470 182844 b2c7ca 455e70 202b49', // penguin
  'f5d6c6 d29e9f e7d1dc b8a2c2 745b82 f3d3ff b360be 714382', // mouse
  'ffdfb6 e9945e f5b56d c3764e 784039 effe97 9daa44 61612b', // fawn
].map((row) => row.split(' ').map((hex) => '#' + hex));
const kits = { scout: 1, reviewer: 2, coder: 3 };
const ink = '#201d33',
  light = '#fff4cd',
  blush = '#ff977f',
  tongue = '#c34f58';

// Proportions in pixels. `head` holds the half axes of the skull, `leg` the hip
// height, `chest` the torso height, `top` and `hip` its half widths. `step` is how
// far a foot reaches ahead, `bob` how much the body rises in between.
const build = (head, leg, chest, top, hip, step, bob, shoe, walk = 'stroll') => ({
  head, leg, chest, top, hip, step, bob, shoe, walk,
});
export const builds = [
  build([14, 10], 16, 14, 8, 8, 8, 2, 'shoe'), // fox, light on its feet
  build([15, 10], 11, 14, 10, 12, 8, 4, 'web', 'spring'), // tree frog
  build([15, 11], 12, 16, 10, 12, 6, 2, 'shoe', 'sway'), // raccoon
  build([12, 11], 14, 15, 8, 11, 8, 5, 'long', 'spring'), // hare
  build([13, 11], 11, 17, 11, 8, 6, 1, 'claw', 'strut'), // kingfisher
  build([15, 12], 13, 18, 13, 13, 7, 1, 'boot', 'sway'), // honey bear
  build([15, 11], 12, 16, 9, 12, 6, 2, 'shoe', 'sway'), // red panda
  build([14, 10], 15, 14, 8, 8, 8, 1, 'shoe', 'prowl'), // calico
  build([13, 10], 9, 20, 9, 11, 6, 2, 'shoe', 'sway'), // otter, long in the body
  build([15, 12], 11, 18, 13, 14, 6, 1, 'boot', 'sway'), // panda
  build([13, 11], 11, 16, 10, 12, 6, 1, 'shoe', 'sway'), // koala
  build([15, 11], 11, 15, 8, 10, 6, 2, 'web'), // axolotl
  build([15, 12], 8, 20, 13, 11, 5, 2, 'claw', 'strut'), // tawny owl
  build([14, 11], 13, 15, 10, 9, 7, 3, 'shoe'), // shiba
  build([13, 11], 13, 16, 12, 13, 6, 2, 'hoof'), // lamb
  build([13, 12], 6, 23, 10, 14, 5, 1, 'web', 'waddle'), // penguin
  build([12, 10], 11, 13, 8, 10, 6, 1, 'shoe', 'prowl'), // mouse
  build([12, 11], 19, 14, 8, 8, 8, 3, 'hoof'), // fawn, all legs
];
const beaked = (n) => n === 4 || n === 12 || n === 15;
const whiskered = (n) => n === 7 || n === 8 || n === 16;

function brushes(g) {
  const box = (x, y, w, h, c) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };
  const spot = (x, y, w, h, c) => {
    for (let i = -h; i <= h; i++) {
      const a = Math.round(w * Math.sqrt(1 - (i * i) / (h * h)));
      box(x - a, y + i, 2 * a + 1, 1, c);
    }
  };
  return { box, spot };
}

// One ear, gill plume or crest. `side` is -1 for the left one, `droop` lets it hang
// and `back` hides the inside. Only the tall sheet has room for a hare's ears.
function ear({ box, spot }, n, side, { droop = false, back = false, tall = false } = {}) {
  const [paw, , bright, fur, dark] = colors[n];
  let x = side < 0 ? 11 : 27;
  if (n === 11) {
    for (let j = 0; j < 3; j++) {
      const a = x + side * (j === 1 ? 8 : 6),
        b = (droop ? 16 : 11) + (droop ? 5 : 6) * j;
      box(Math.min(a, x + 2 * side), b, 6, 3, ink);
      spot(a, b, 3, 4, ink);
      spot(a, b, 2, 3, '#ff617e');
      box(a - 1, b - 2, 2, 2, '#fff3d8');
      box(a + side, b + 1, 1, 2, '#b93766');
    }
  } else if (n === 4) {
    if (side > 0) return;
    // A ragged crest that lies flat when the mood does.
    for (const [w, y] of droop ? [[7, 16], [8, 19]] : [[7, 10], [10, 13], [8, 17]]) {
      box(14 - w, y, w, 3, ink);
      box(15 - w, y, w, 2, y === 13 ? bright : fur);
    }
  } else if (n === 15) return;
  else if (n === 17) {
    const y = droop ? 21 : 17;
    spot(x + side * 4, y, 6, 4, ink);
    spot(x + side * 4, y, 5, 3, back ? fur : paw);
    if (!back) box(x + side * 5 - 1, y, 4, 1, '#e78f78');
    box(x - 1, 7, 3, 8, ink);
    box(x + (side < 0 ? -4 : 0), 9, 5, 3, ink);
    box(x, 8, 1, 6, '#d99050');
    box(x + (side < 0 ? -3 : 1), 10, 3, 1, '#ffc887');
  } else if ([0, 6, 7, 12, 13].includes(n)) {
    if (droop) {
      for (let j = 0; j < 11; j++) {
        const h = Math.max(2, 8 - Math.floor(j * 0.6)),
          a = x + side * (j - 2);
        box(a, 14 + (j >> 1), 1, h, ink);
        if (j < 10) box(a, 15 + (j >> 1), 1, h - 2, j > 6 ? dark : fur);
      }
      return;
    }
    const small = n === 12 || n === 13 ? 2 : 0;
    for (let j = small; j < 12; j++) {
      const k = (j - small) / 2 | 0,
        a = x + side * 3 - k;
      box(a, 7 + j, k * 2 + 2, 1, ink);
      if (j > 2 + small) {
        box(a + 1, 7 + j, k * 2, 1, n === 6 ? paw : n === 0 && j < 8 ? dark : fur);
        box(side < 0 ? a + 1 : a + k * 2, 7 + j, 1, 1, n === 0 && j < 8 ? '#73324b' : bright);
      }
      if (j > 7 && !back) box(a + 3, 7 + j, Math.max(0, k * 2 - 4), 1, j < 10 ? '#e8837d' : '#ffb598');
    }
  } else if (n === 3) {
    if (droop) {
      spot(x + side * 4, 17, 6, 4, ink);
      spot(x + side * 4, 17, 5, 3, bright);
      spot(x + side * 8, 22, 4, 7, ink);
      spot(x + side * 8, 22, 3, 6, back ? fur : bright);
      if (!back) spot(x + side * 8, 23, 1, 4, '#e88d97');
      return;
    }
    const h = tall ? 10 : 7,
      y = tall ? 11 : 14;
    spot(x + side, y, 5, h, ink);
    spot(x + side, y, 4, h - 1, back ? fur : bright);
    if (back) box(x + side - 1, y - 6, 2, h, bright);
    else {
      spot(x + side, y, 2, h - 3, '#e88d97');
      box(x + side - 1, y - 2, 1, 6, '#ffc0b9');
    }
  } else if (n === 16 || n === 10) {
    const u = x + side * 2,
      y = droop ? 20 : 16;
    spot(u, y, 8, 8, ink);
    spot(u, y, 7, 7, dark);
    spot(u, y - 1, 7, 6, fur);
    if (!back) {
      spot(u, y, 5, 5, n === 16 ? '#dd7690' : '#bcb1bd');
      spot(u + 1, y + 1, 4, 4, n === 16 ? '#ff9daa' : paw);
    }
    if (n === 10) for (const v of [-6, -2, 3]) box(u + side * 7, y + v, 2, 2, bright);
  } else if (n === 14) {
    const y = droop ? 25 : 22;
    spot(x + side * 5, y, 5, droop ? 6 : 4, ink);
    spot(x + side * 5, y, 4, droop ? 5 : 3, back ? fur : '#eab392');
    if (!back) box(x + side * 5 - 1, y, 3, 2, '#d9807f');
  } else {
    const y = (n === 1 ? 14 : n === 8 ? 16 : 14) + (droop ? 3 : 0),
      patch = n === 2 || n === 9;
    if (n !== 1 && n !== 8) x += side * 2;
    spot(x, y, 6, 6, ink);
    spot(x, y, 5, 5, patch ? dark : fur);
    if (n === 1) spot(x, y - 1, 4, 3, bright);
    else {
      box(x - 3, y - 4, 4, 1, patch ? '#75618a' : bright);
      if (!back) spot(x, y + 1, 3, 3, n === 9 ? ink : '#eb946e');
      if (!back && n !== 9) box(x - 1, y + 3, 3, 1, '#b75d5a');
    }
  }
}

const curls = ({ spot }, bright, shade, rows) => {
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < 5; i++) {
      const x = 8 + i * 5 + (j % 2) * 2,
        y = 12 + Math.abs(2 - i) * 2 + j * 6;
      spot(x, y, 4, 4, shade);
      spot(x - 1, y - 1, 3, 3, bright);
    }
};

function skull({ box, spot }, n) {
  const [, , bright, fur, dark] = colors[n];
  const [rx, ry] = builds[n].head;
  spot(19, 22, rx, ry, ink);
  if (n === 14) for (let i = 0; i < 5; i++) spot(8 + i * 5, 12 + Math.abs(2 - i) * 2, 5, 5, ink);
  spot(19, 22, rx - 1, ry - 1, dark);
  spot(20, 21, rx - 2, ry - 2, fur);
  spot(18, 22 - ry + 5, rx - 6, 3, bright);
  // A thin rim keeps dark fur readable in front of dark furniture.
  if (n === 15 || n === 2) box(10, 15, 3, 1, '#a9b6d9');
  if (n === 15 || n === 2) box(8, 17, 2, 3, '#a9b6d9');
}
function rump(brush, n, quarter) {
  const { box, spot } = brush;
  const [paw, , bright, fur, dark] = colors[n];
  const [rx] = builds[n].head;
  // Coming round the cheek, a snout still shows past the back of the head.
  if (quarter) {
    if (beaked(n)) {
      box(29, 23, n === 4 ? 9 : 6, 4, ink);
      box(29, 24, n === 4 ? 8 : 5, 2, '#ffbb47');
    } else {
      spot(19 + rx - 1, 26, 4, 3, ink);
      spot(19 + rx - 2, 26, 4, 2, n === 9 || n === 3 ? bright : paw);
      box(19 + rx + 2, 25, 2, 2, ink);
    }
  }
  skull(brush, n);
  const s = quarter ? -3 : 0;
  if (n === 14) return curls(brush, bright, fur, 3);
  if (n === 7) {
    spot(12 + s, 18, 6, 6, dark);
    spot(26 + s, 17, 5, 5, '#f5863e');
  }
  if (n === 12) for (const [x, y] of [[13, 17], [20, 15], [26, 18], [16, 22], [23, 23], [12, 25], [19, 28]])
    box(x + s, y, 3, 2, y % 2 ? dark : bright);
  if (n === 17) for (const x of [12, 18, 25]) box(x + s, x === 18 ? 15 : 18, 3, 2, paw);
  if (n === 2 || n === 1 || n === 6) box(18 + s, 13, 4, 14, dark);
  // Tufts of fur lie in rows down to the scarf.
  for (const [x, y] of [[14, 19], [22, 18], [17, 23], [25, 23], [12, 26], [20, 27]]) {
    box(x + s, y, 2, 1, dark);
    box(x + s + 2, y - 1, 1, 1, dark);
  }
}

// `s` moves the features towards the viewer: 0 is three quarters to the right and
// -4 straight ahead.
function markings(brush, n, s) {
  const { box, spot } = brush;
  const [paw, , bright, fur, dark] = colors[n];
  const both = s < 0;
  if (n === 3) {
    spot(19, 19, 10, 6, bright);
    spot(21 + s / 2, 24, 9, 7, paw);
  }
  if (n === 4) {
    box(7, 18, 7, 3, dark);
    spot(13 + s / 2, 25, 4, 3, paw);
    if (both) spot(28, 25, 3, 3, paw);
    spot(24 + s, 28, 6, 3, '#ffa75c');
  }
  if (n === 0 || n === 2) {
    spot(16 + s / 2, 26, 6, 4, paw);
    spot(28 + s / 2, 26, 4, 4, paw);
    spot(23 + s, 28, 6, 3, paw);
    if (n === 0) {
      // The ruff steps out past the cheeks.
      for (const d of both ? [-1, 1] : [-1]) {
        box(19 + d * 14 - 1, 24, 3, 4, ink);
        box(19 + d * 13 - 1, 25, 3, 2, paw);
        box(19 + d * 12 - 1, 28, 3, 1, paw);
      }
      box(19 + s, 13, 3, 6, bright);
    } else box(21 + s, 13, 4, 9, dark);
  }
  if (n === 5) {
    spot(24 + s, 27, 6, 4, '#e8ac75');
    spot(24 + s, 26, 5, 3, paw);
  }
  if (n === 1) {
    spot(21 + s / 2, 28, 10, 3, paw);
    box(8, 19, 3, 2, '#4f9954');
    box(11, 22, 2, 2, '#4f9954');
    box(19 + s, 14, 2, 2, '#4f9954');
  }
  if (n === 6 || n === 13) {
    for (const x of [15, 29]) {
      spot(x + s, 26, 5, 4, paw);
      box(x + s - 1, 15, 5, 3, paw);
      if (n === 6) box(x + s - 2, 21, 4, 6, dark);
    }
    spot(23 + s, 28, 8, 3, paw);
  }
  if (n === 7) {
    spot(12 + s / 2, 18, 5, 5, dark);
    spot(26 + s / 2, 16, 5, 4, '#f5863e');
    for (const x of [18, 21]) box(x + s, 13, 1, 4, '#c56b45');
    spot(24 + s, 27, 8, 4, paw);
  }
  if (n === 8) {
    spot(20 + s / 2, 26, 10, 5, paw);
    spot(13, 26, 5, 4, paw);
    spot(29 + s, 26, 4, 4, paw);
  }
  if (n === 10) {
    spot(23 + s, 25, 3, 4, ink);
    box(22 + s, 22, 1, 4, '#75617f');
  }
  if (n === 11) {
    for (const x of [11, 14, 30]) box(x + s / 2, 24, 2, 1, dark);
    box(18 + s, 14, 2, 2, '#fff3ec');
    box(25 + s, 15, 2, 1, dark);
  }
  if (n === 12 || n === 15) {
    spot(21 + s, 27, 9, 5, paw);
    for (const x of [16, 27]) {
      spot(x + s, 21, 7, 7, n === 12 ? dark : fur);
      spot(x + s, 22, 6, 6, paw);
    }
    if (n === 12) {
      box(20 + s, 13, 4, 5, dark);
      box(21 + s, 14, 2, 5, bright);
    }
  }
  if (n === 14) {
    curls(brush, bright, fur, 1);
    spot(21 + s / 2, 24, 9, 7, '#ecb494');
    spot(23 + s, 26, 5, 4, '#ffd2ad');
  }
  if (n === 16) spot(23 + s, 27, 6, 4, paw);
  if (n === 17) {
    spot(24 + s, 27, 6, 4, paw);
    for (const x of [12, 18, 25]) box(x + s / 2, x === 18 ? 14 : 16, 3, 2, paw);
  }
}

// x is the left edge of the pupil. Brows and lids carry most of a mood.
function eye({ box, spot }, n, x, y, mood, left) {
  const dark = colors[n][4];
  const brow = n === 15 || n === 2 || n === 9 ? light : ink;
  if (n === 2 || n === 9) spot(x, y + 1, n === 9 ? 4 : 5, n === 9 ? 5 : 4, dark);
  if (n === 1 || n === 4) spot(x + 1, y, 4, 4, light);
  if (mood === 'blink' || mood === 'yawn') {
    const lid = n === 2 || n === 9 ? light : ink;
    box(x - 1, y + 2, 5, 1, lid);
    box(x - 2, y + 1, 1, 1, lid);
    return;
  }
  if (mood === 'happy') {
    const lid = n === 2 || n === 9 ? light : ink;
    box(x - 2, y + 1, 2, 2, lid);
    box(x - 1, y - 1, 2, 2, lid);
    box(x, y - 2, 2, 2, lid);
    box(x + 1, y - 1, 2, 2, lid);
    box(x + 2, y + 1, 2, 2, lid);
    return;
  }
  if (mood === 'worn') {
    const lid = n === 2 || n === 9 ? light : ink;
    for (let i = 0; i < 3; i++) {
      const u = left ? x + i : x + 2 - i;
      box(u, y - 2 + i, 2, 1, lid);
      box(u, y + 2 - i, 2, 1, lid);
    }
    return;
  }
  if (mood === 'wide' || mood === 'ask') {
    box(x - 1, y - 2, 5, 6, ink);
    box(x, y - 2, 2, 2, light);
    box(x + 2, y + 2, 1, 1, '#a9a2ce');
    const lift = mood === 'ask' ? (left ? 6 : 5) : 5;
    box(x - 1, y - lift, 4, 1, brow);
    return;
  }
  if (mood === 'focus') {
    box(x - 1, y + 1, 4, 3, ink);
    box(x, y + 1, 1, 1, light);
    box(x - 2, y, 6, 1, dark);
    return;
  }
  const look = { aside: -2, left: -1, right: 1 }[mood] ?? 0,
    down = mood === 'left' || mood === 'right' ? 1 : 0;
  box(x + look - 1, y - 1 + down, 4, 5 - down, ink);
  box(x + look, y - 1 + down, 1, 2 - down, light);
  box(x + look + 1, y + 2, 1, 1, n === 2 || n === 9 ? '#c9c2e2' : '#77709b');
  if (mood === 'upset') {
    // Raised in the middle: sorry, not angry.
    for (let i = 0; i < 3; i++) box(left ? x - 2 + i * 2 : x + 3 - i * 2, y - 3 - i, 2, 1, brow);
  }
}
function snout({ box, spot }, n, s, mood) {
  const dark = colors[n][4];
  const open = mood === 'happy' || mood === 'yawn' || mood === 'wide';
  if (beaked(n)) {
    const long = n === 4 && s === 0 ? 8 : 0,
      x = 21 + s;
    box(x, 24, 7 + long, 4, ink);
    if (long) box(x + 13, 26, 2, 2, colors[n][3]);
    if (open) {
      box(x + 1, 27, 6 + (long >> 1), 4, ink);
      box(x + 2, 28, 4 + (long >> 1), 2, tongue);
    }
    box(x + 1, 24, 5 + long, 2, '#ffbb47');
    box(x + 1, 24, 2 + (long >> 1), 1, '#ffe79a');
    box(x + 1, 26, 4 + (long >> 1), 1, '#ed803b');
    if (!open && !long) box(x + 2, 27, 3, 2, '#ed803b');
    return;
  }
  if (n === 1 || n === 11) {
    const u = 19 + s;
    if (mood === 'upset' || mood === 'worn') {
      box(u + 1, 25, 7, 1, ink);
      box(u, 26, 1, 2, ink);
      box(u + 8, 26, 1, 2, ink);
    } else {
      box(u, 25, 9, 1, ink);
      box(u - 1, 24, 1, 1, ink);
      box(u + 9, 24, 1, 1, ink);
      if (open) {
        box(u + 1, 26, 7, 3, ink);
        box(u + 2, 26, 5, 2, tongue);
      }
    }
    return;
  }
  const x = 22 + s;
  box(x, 24, 4, 3, ink);
  box(x + 1, 24, 1, 1, '#8d7f9f');
  box(x + 1, 27, 2, 1, ink);
  if (mood === 'yawn') {
    spot(x + 2, 29, 3, 2, ink);
    box(x + 1, 29, 3, 2, tongue);
  } else if (open) {
    box(x - 1, 28, 6, 1, ink);
    box(x, 29, 4, 2, ink);
    box(x + 1, 29, 2, 1, tongue);
  } else if (mood === 'upset' || mood === 'worn') {
    box(x, 28, 4, 1, ink);
    box(x - 1, 29, 1, 1, ink);
    box(x + 4, 29, 1, 1, ink);
  } else {
    box(x - 1, 28, 2, 1, dark);
    box(x + 2, 28, 3, 1, dark);
  }
}

// Neck kerchief and role pins: field lens, reading specs or engineer's pencil.
function trimmings({ box, spot }, kit, scarf, s, back) {
  box(11, 31, 16, 3, ink);
  box(12, 31, 14, 2, scarf);
  box(13, 31, 4, 1, light);
  if (back) {
    box(17, 31, 5, 4, ink);
    box(18, 32, 3, 2, scarf);
  }
  if (kit === 1 && !back) {
    spot(9, 24, 4, 4, ink);
    spot(9, 24, 3, 3, '#ffbc58');
    spot(9, 24, 2, 2, '#59aea5');
    box(8, 22, 2, 1, light);
  }
  if (kit === 2 && !back) {
    box(11 + s, 20, 21, 1, ink);
    for (const x of [14 + s, 24 + s]) {
      box(x, 19, 9, 1, ink);
      box(x, 20, 1, 5, ink);
      box(x + 8, 20, 1, 5, ink);
      box(x + 1, 25, 7, 1, ink);
      box(x + 1, 20, 2, 1, light);
    }
  }
  if (kit === 3) {
    for (let i = 0; i < 10; i++) box(6 + i, 21 - (i >> 1), 2, 4, ink);
    for (let i = 0; i < 9; i++) box(7 + i, 22 - (i >> 1), 1, 2, i < 2 ? '#ff7379' : '#ffce53');
  }
}
function face(brush, n, kit, scarf, mood, s) {
  const { box } = brush;
  skull(brush, n);
  markings(brush, n, s);
  for (const x of [18, 28]) {
    eye(brush, n, x + s, n === 1 ? 19 : 21, mood, x === 18);
    box(x + s - 3, 26, mood === 'happy' ? 4 : 3, 2, blush);
  }
  snout(brush, n, s, mood);
  trimmings(brush, kit, scarf, s, false);
}

// Loose heads on 40 pixel cells, the skull centred on (19, 22). Ears have cells of
// their own, so that they can move apart from the rest.
export const cell = 40;
const heads = [
  ['calm', 0], ['blink', 0], ['aside', 0], ['happy', 0], ['upset', 0], ['wide', 0], ['yawn', 0],
  ['left', 0], ['right', 0], ['focus', 0], ['worn', 0], ['calm', -4], ['blink', -4], ['ask', -4], ['happy', -4],
];
export const moods = {
  calm: 0, blink: 1, aside: 2, happy: 3, upset: 4, wide: 5, yawn: 6, left: 7, right: 8, focus: 9, worn: 10,
  front: 11, frontBlink: 12, ask: 13, cheer: 14, away: 15, back: 16,
};
const earCells = 17;
const loose = [];
function headSheet({ look: n, role, outfit = n }) {
  const kit = kits[role] ?? 0,
    key = (kit * colors.length + n) * colors.length + outfit;
  if (loose[key]) return loose[key];
  const canvas = document.createElement('canvas');
  canvas.width = cell * (earCells + 6);
  canvas.height = cell;
  const g = canvas.getContext('2d'),
    brush = brushes(g),
    scarf = colors[outfit][7];
  const each = (i, draw) => {
    g.save();
    g.beginPath();
    g.rect(i * cell, 0, cell, cell);
    g.clip();
    g.translate(i * cell, 0);
    draw();
    g.restore();
  };
  heads.forEach(([mood, s], i) => each(i, () => face(brush, n, kit, scarf, mood, s)));
  for (const i of [moods.away, moods.back])
    each(i, () => {
      rump(brush, n, i === moods.away);
      trimmings(brush, kit, scarf, 0, true);
    });
  for (let i = 0; i < 6; i++)
    each(earCells + i, () => ear(brush, n, i % 2 ? 1 : -1, { droop: i >> 1 === 1, back: i >> 1 === 2, tall: true }));
  return (loose[key] = canvas);
}
// Draws a head around (x, y). The ears take their own offsets: left, then right.
export function drawHead(g, a, mood, x, y, droop = false, lx = 0, ly = 0, rx = 0, ry = 0) {
  const sheet = headSheet(a),
    ears = earCells + (droop ? 2 : mood >= moods.away ? 4 : 0);
  const left = x - 19,
    top = y - 22;
  g.drawImage(sheet, ears * cell, 0, cell, cell, left + lx, top + ly, cell, cell);
  g.drawImage(sheet, (ears + 1) * cell, 0, cell, cell, left + rx, top + ry, cell, cell);
  g.drawImage(sheet, mood * cell, 0, cell, cell, left, top, cell, cell);
  if (!whiskered(a.look) || mood >= moods.away) return;
  // They fan out from the cheeks and twitch with the ears.
  const s = mood >= moods.front ? -2 : 0,
    [rim] = builds[a.look].head;
  const dark = colors[a.look][4];
  g.fillStyle = ink;
  g.fillRect(x - rim - 2 + s / 2, y + 4 + ly, 6, 1);
  g.fillRect(x + rim - 3, y + 4 + ry, 6, 1);
  g.fillStyle = dark;
  g.fillRect(x - rim - 1 + s / 2, y + 7 - ly, 5, 1);
  g.fillRect(x + rim - 3, y + 7 - ry, 5, 1);
}

// The outline of a head on the side that faces the light: up, and toward where it looks.
// Laid out like the sheet it was taken from.
const rims = new WeakMap();
function rimSheet(a) {
  const sheet = headSheet(a);
  let rim = rims.get(sheet);
  if (rim) return rim;
  const { width, height } = sheet,
    { data } = sheet.getContext('2d').getImageData(0, 0, width, height),
    solid = (cellAt, x, y) => x >= 0 && y >= 0 && x < cell && y < cell && data[(y * width + cellAt * cell + x) * 4 + 3] > 128;
  rim = document.createElement('canvas');
  rim.width = width;
  rim.height = height;
  const g = rim.getContext('2d');
  g.fillStyle = '#d9e6ff';
  for (let i = 0; i < earCells + 6; i++) {
    // Ears end where the face begins, and the face where the ears do.
    const others = i < earCells ? [earCells, earCells + 1] : [0];
    const inside = (x, y) => solid(i, x, y) || others.some((other) => solid(other, x, y));
    for (let y = 0; y < cell; y++)
      for (let x = 0; x < cell; x++)
        if (solid(i, x, y) && (!inside(x + 1, y) || !inside(x, y - 1))) g.fillRect(i * cell + x, y, 1, 1);
  }
  rims.set(sheet, rim);
  return rim;
}
// `heads` as life.js gathered them, in the order they were painted.
export function drawRim(g, heads, amount) {
  g.save();
  g.globalAlpha = amount;
  heads.forEach(({ a, matrix, mood, droop, lx, ly, rx, ry }, i) => {
    // Whoever was painted later and stands lower covers this one.
    for (let j = i + 1; j < heads.length; j++) {
      const down = heads[j].matrix.f - matrix.f;
      if (Math.abs(heads[j].matrix.e - matrix.e) < 18 && down > -12 && down < 60) return;
    }
    const sheet = rimSheet(a),
      ears = earCells + (droop ? 2 : mood >= moods.away ? 4 : 0);
    g.setTransform(matrix);
    g.drawImage(sheet, ears * cell, 0, cell, cell, -19 + lx, -22 + ly, cell, cell);
    g.drawImage(sheet, (ears + 1) * cell, 0, cell, cell, -19 + rx, -22 + ry, cell, cell);
    g.drawImage(sheet, mood * cell, 0, cell, cell, -19, -22, cell, cell);
  });
  g.restore();
}

// Walk, stand, carry, then three cropped faces. Previews and overlays cut from this
// sheet; whoever walks through the room is drawn by gait.js.
const sheets = [];
export function sprite({ look: n, role, outfit = n }) {
  const kit = kits[role] ?? 0;
  const key = (kit * colors.length + n) * colors.length + outfit;
  if (sheets[key]) return sheets[key];
  const canvas = document.createElement('canvas');
  canvas.width = 360;
  canvas.height = 64;
  const g = canvas.getContext('2d');
  const brush = brushes(g),
    scarf = colors[outfit][7];
  for (let pose = 0; pose < 9; pose++) {
    g.save();
    g.beginPath();
    g.rect(pose * cell, 0, cell, 64);
    g.clip();
    g.translate(pose * cell, 0);
    if (pose < 6) mannequin(g, n, outfit, pose);
    for (const side of [-1, 1]) ear(brush, n, side);
    face(brush, n, kit, scarf, pose === 7 ? 'blink' : pose === 8 ? 'aside' : 'calm', 0);
    g.restore();
  }
  return (sheets[key] = canvas);
}
