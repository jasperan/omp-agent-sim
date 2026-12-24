// Paw, shadow, fur highlight/base/shadow and three jacket dyes.
export const colors = [
  'fff0ca e99865 ffca68 f68044 ac4240 9bead6 219594 24546b', // ember fox
  'c7f1a4 63ac77 c8f28c 72bf67 2e7866 ffe488 efa443 a65540', // tree frog
  'fff3d3 c89489 c5bac7 878299 504261 ffb694 e66952 923b4e', // raccoon
  'fff0de eba598 fff3e1 ffc8bd c37a86 b6b1f8 8471ca 554d90', // hare
  'ffedb4 ffbb54 95dde8 528ac1 364574 ffd282 ed7953 9f4351', // kingfisher
  'ffe4b1 d48951 efb36c bd7348 73404a c8f38d 6aba79 336969', // honey bear
].map((row) => row.split(' ').map((hex) => '#' + hex));
const kits = { scout: 1, reviewer: 2, coder: 3 };
export const castRow = ({ look, role }) => look + 6 * (kits[role] ?? 0);
const ink = '#201d33',
  light = '#fff4cd';

// The snout points to the right. Desks on the opposite island mirror the sheet.
function portrait(g, n, kit, pose) {
  const [paw, , bright, fur, dark, , , scarf] = colors[n];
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
    if (n === 0) {
      for (let j = 0; j < 12; j++) {
        const k = Math.floor(j / 2),
          dx = x === 11 ? -3 : 3;
        box(x + dx - k, 7 + j, k * 2 + 2, 1, ink);
        if (j > 2) box(x + dx - k + 1, 7 + j, k * 2, 1, j < 6 ? dark : fur);
        if (j > 7) box(x + dx - k + 3, 7 + j, k * 2 - 4, 1, '#ffb598');
      }
    } else if (n === 3) {
      const i = x === 11 ? -1 : 1;
      spot(x + i, 14, 5, 7, ink);
      spot(x + i, 14, 4, 6, bright);
      spot(x + i, 14, 2, 4, '#e88d97');
    } else if (n !== 4) {
      const y = n === 1 ? 15 : 16;
      spot(x, y, 6, 6, ink);
      spot(x, y, 5, 5, n === 2 ? dark : fur);
      spot(x, y, 3, 3, n === 1 ? bright : '#eb946e');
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
  const blink = pose === 7,
    look = pose === 8 ? -2 : 0;
  for (const x of [18, 28]) {
    const y = n === 1 ? 19 : 21;
    if (n === 2) spot(x - 1, y + 1, 5, 4, dark);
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
  if (n === 4) {
    box(21, 24, 7, 4, ink);
    box(22, 24, 5, 3, '#ffbb47');
    box(23, 27, 3, 2, '#ed803b');
  } else if (n === 1) {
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
export function paintCast(canvas) {
  canvas.width = 360;
  canvas.height = 24 * 64;
  const g = canvas.getContext('2d');
  const box = (x, y, w, h, c) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };
  for (let row = 0; row < 24; row++) {
    const n = row % 6,
      kit = Math.floor(row / 6);
    const [paw, , , , , l, m, d] = colors[n];
    for (let pose = 0; pose < 9; pose++) {
      g.save();
      g.translate(pose * 40, row * 64);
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
      portrait(g, n, kit, pose);
      g.restore();
    }
  }
  return canvas;
}
