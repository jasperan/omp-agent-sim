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
const sheets = [];
const ink = '#201d33',
  light = '#fff4cd';

// The snout points to the right. Desks on the opposite island mirror the sheet.
function portrait(g, n, kit, pose, scarf) {
  const [paw, , bright, fur, dark] = colors[n];
  const box = (x, y, w, h, c) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };
  function spot(x, y, w, h, c) {
    for (let i = -h; i <= h; i++) {
      const a = Math.round(w * Math.sqrt(1 - (i * i) / (h * h)));
      box(x - a, y + i, 2 * a + 1, 1, c);
    }
  }
  for (const x of [11, 27]) {
    if (n === 11) {
      const d = x === 11 ? -1 : 1;
      for (let j = 0; j < 3; j++) {
        const a = x + d * (j === 1 ? 8 : 6), b = 11 + 6 * j;
        spot(a, b, 3, 4, ink);
        spot(a, b, 2, 3, '#ff617e');
        box(a - 1, b - 2, 2, 2, '#fff3d8');
      }
    } else if (n === 17) {
      const d = x === 11 ? -1 : 1;
      spot(x + d * 4, 17, 6, 4, ink);
      spot(x + d * 4, 17, 5, 3, paw);
      box(x - 1, 7, 3, 8, ink);
      box(x + (d < 0 ? -4 : 0), 9, 5, 3, ink);
      box(x, 8, 1, 5, '#d99050');
    } else if ([0, 6, 7, 12, 13].includes(n)) {
      for (let j = 0; j < 12; j++) {
        const k = Math.floor(j / 2),
          dx = x === 11 ? -3 : 3;
        box(x + dx - k, 7 + j, k * 2 + 2, 1, ink);
        if (j > 2) box(x + dx - k + 1, 7 + j, k * 2, 1, n === 6 ? paw : j < 6 ? dark : fur);
        if (j > 7) box(x + dx - k + 3, 7 + j, k * 2 - 4, 1, '#ffb598');
      }
    } else if (n === 3) {
      const i = x === 11 ? -1 : 1;
      spot(x + i, 14, 5, 7, ink);
      spot(x + i, 14, 4, 6, bright);
      spot(x + i, 14, 2, 4, '#e88d97');
    } else if (n === 16 || n === 10) {
      const u = x + (x < 19 ? -2 : 2);
      spot(u, 16, 8, 8, ink);
      spot(u, 16, 7, 7, fur);
      spot(u, 16, 5, 5, n === 16 ? '#ff9daa' : paw);
    } else if (n === 14) {
      spot(x + (x < 19 ? -5 : 5), 22, 5, 5, ink);
      spot(x + (x < 19 ? -5 : 5), 22, 4, 4, '#eab392');
    } else if (n !== 4 && n !== 15) {
      const y = n === 1 ? 15 : 16;
      spot(x, y, 6, 6, ink);
      spot(x, y, 5, 5, n === 2 || n === 9 ? dark : fur);
      spot(x, y, 3, 3, n === 1 ? bright : n === 9 ? ink : '#eb946e');
    }
  }
  spot(19, 22, 14, 11, ink);
  spot(19, 22, 13, 10, dark);
  spot(20, 21, 12, 9, fur);
  spot(18, 16, 8, 3, bright);
  if (n === 3) {
    spot(19, 19, 12, 6, bright);
    spot(21, 23, 11, 8, paw);
  }
  if (n === 4) {
    box(8, 11, 7, 3, ink);
    box(11, 10, 6, 2, ink);
    box(10, 12, 6, 3, bright);
    box(7, 17, 7, 3, dark);
  }
  if (n === 0 || n === 2 || n === 4) {
    spot(16, 26, 6, 4, paw);
    spot(28, 26, 4, 4, paw);
    spot(23, 28, 6, 3, paw);
    if (n === 0) {
      box(10, 23, 4, 2, paw);
      box(13, 17, 4, 2, bright);
    }
  }
  if (n === 5) spot(24, 27, 6, 4, paw);
  if (n === 1) {
    spot(21, 28, 10, 3, paw);
    box(9, 19, 3, 2, '#4f9954');
  }
  if (n === 6 || n === 13) {
    for (const x of [15, 29]) {
      spot(x, 26, 5, 4, paw);
      box(x - 1, 15, 5, 3, paw);
      if (n === 6) box(x - 2, 21, 4, 5, dark);
    }
    spot(23, 28, 8, 3, paw);
  }
  if (n === 7) {
    spot(12, 18, 6, 6, dark);
    spot(26, 16, 6, 4, '#f5863e');
    spot(24, 27, 8, 4, paw);
  }
  if (n === 8) {
    spot(20, 26, 11, 6, paw);
    spot(13, 26, 6, 4, paw);
    spot(29, 26, 5, 4, paw);
  }
  if (n === 10) spot(23, 25, 4, 5, ink);
  if (n === 11) {
    for (const x of [11, 14, 30]) box(x, 24, 2, 1, dark);
    box(18, 14, 2, 2, '#fff3ec');
  }
  if (n === 12 || n === 15) {
    spot(21, 27, 9, 5, paw);
    for (const x of [16, 27]) {
      spot(x, 21, 7, 7, n === 12 ? dark : fur);
      spot(x, 22, 6, 6, paw);
    }
  }
  if (n === 14) {
    for (let i = 0; i < 5; i++) {
      const x = 8 + i * 5, y = 12 + Math.abs(2 - i) * 2;
      spot(x, y, 5, 5, ink);
      spot(x, y + 1, 5, 5, bright);
    }
    spot(21, 24, 9, 7, '#ecb494');
  }
  if (n === 17) {
    spot(24, 27, 6, 4, paw);
    for (const x of [12, 18, 25]) box(x, x === 18 ? 14 : 16, 3, 2, paw);
  }
  const blink = pose === 7,
    look = pose === 8 ? -2 : 0;
  for (const x of [18, 28]) {
    const y = n === 1 ? 19 : 21;
    if (n === 2 || n === 9) spot(x - 1, y + 1, 5, n === 9 ? 6 : 4, dark);
    if (n === 1 || n === 4) spot(x, y, 4, 4, light);
    if (blink) {
      box(x - 2, y + 2, 5, 1, ink);
      box(x - 3, y + 1, 1, 1, ink);
    } else {
      box(x + look - 1, y - 1, 4, 5, ink);
      box(x + look, y - 1, 1, 2, light);
    }
    box(x - 3, 26, 3, 2, '#ff977f');
  }
  if (n === 7 || n === 8 || n === 16) for (const x of [6, 30]) {
    box(x, 26, 7, 1, ink);
    box(x + 1, 29, 5, 1, dark);
  }
  if (n === 4 || n === 12 || n === 15) {
    box(21, 24, 7, 4, ink);
    box(22, 24, 5, 3, '#ffbb47');
    box(23, 27, 3, 2, '#ed803b');
  } else if (n === 1 || n === 11) {
    box(19, 25, 9, 1, ink);
    box(18, 24, 1, 1, ink);
    box(28, 24, 1, 1, ink);
  } else {
    box(22, 25, 4, 2, ink);
    box(23, 27, 2, 1, ink);
    box(24, 28, 3, 1, dark);
  }
  // Neck kerchief and role pins: field lens, reading specs or engineer's pencil.
  box(11, 31, 16, 3, ink);
  box(12, 31, 14, 2, scarf);
  box(13, 31, 4, 1, light);
  if (kit === 1) {
    spot(9, 24, 4, 4, ink);
    spot(9, 24, 3, 3, '#ffbc58');
    spot(9, 24, 2, 2, '#59aea5');
    box(8, 22, 2, 1, light);
  }
  if (kit === 2) {
    box(11, 20, 21, 1, ink);
    for (const x of [14, 24]) {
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

// Walk, stand, carry, then three cropped faces for independently articulated arms.
export function sprite({ look: n, role, outfit = n }) {
  const kit = kits[role] ?? 0;
  const key = (kit * colors.length + n) * colors.length + outfit;
  if (sheets[key]) return sheets[key];
  const canvas = document.createElement('canvas');
  canvas.width = 360;
  canvas.height = 64;
  const g = canvas.getContext('2d');
  const box = (x, y, w, h, c) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };
  const [paw] = colors[n];
  const [, , , , , l, m, d] = colors[outfit];
  for (let pose = 0; pose < 9; pose++) {
    g.save();
    g.translate(pose * 40, 0);
    if (pose < 6) {
      const step = [1, -1, 0][pose % 3],
        bob = step === 1 ? 1 : 0;
      for (const side of [-1, 1]) {
        const x = 14 + side * 5,
          dx = x + step * side * 4;
        box(x - 1, 45, 9, 10, ink);
        box(x, 45, 7, 9, '#445069');
        box(dx - 1, 52, 9, 10, ink);
        box(dx, 52, 7, 8, '#35435f');
        box(dx - 1, 58, 11, 6, ink);
        box(dx, 59, 9, 3, m);
        box(dx, 62, 9, 1, light);
      }
      g.translate(0, bob);
      box(7, 30, 22, 18, ink);
      box(8, 32, 20, 15, d);
      box(12, 33, 16, 12, m);
      box(19, 34, 2, 11, l);
      box(9, 45, 18, 1, l);
      box(23, 39, 4, 3, d);
      if (pose < 3) {
        const swing = step * 4;
        box(9, 34, 9, 11, ink);
        box(10, 35, 7, 9, m);
        box(9 + swing, 41, 9, 9, ink);
        box(10 + swing, 42, 7, 5, m);
        box(11 + swing, 46, 5, 3, paw);
      } else {
        box(10, 34, 26, 9, ink);
        box(11, 35, 20, 7, m);
        box(12, 35, 17, 1, l);
        box(31, 35, 6, 5, paw);
      }
      g.translate(step, -2);
    }
    portrait(g, n, kit, pose, d);
    g.restore();
  }
  return (sheets[key] = canvas);
}
