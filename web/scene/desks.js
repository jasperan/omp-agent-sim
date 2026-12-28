import { box, disc, line, slab, stripe } from './workbench.js';

// Six designs and the chairs that go with them. The origin is the seat: the front
// edge of a top runs from (-17, -31) to (41, -2), its rear edge from (5, -42).
const ink = '#211e38',
  paper = '#f9f1ff',
  cream = '#fff3cd',
  mint = '#7ff7db',
  coral = '#ff8699',
  honey = '#ffda80',
  brass = '#e0a045',
  leaf = '#5cc48c',
  moss = '#2f8168';
const { round, floor, sin, max, min } = Math;

// Surface, its light rim, front, side and grain; legs; screen casing; keyboard
// and keycaps; telephone; chair. A resident's own chair replaces the last.
export const designs = [
  {
    name: 'The Architect',
    top: ['#f0bd80', '#ffe6b4', '#ae6a43', '#844737', '#d29a5f'],
    legs: ['#8a5a37', '#f0b45c', 'cross'],
    case: ['#e6e9f2', '#a5adc6', '#7a82a0'],
    keys: ['#e8e4ee', '#9aa1bd', '#ffffff'],
    phone: ['#f6ddb0', '#b98852', brass],
    chair: [1, '#d9a45a', '#59657f', '#3a4460'],
  },
  {
    name: 'The Hacker',
    top: ['#4b4668', '#8d84b5', '#322d4d', '#262240', '#575178'],
    legs: ['#2f2b49', '#6f67a0', 'pillar'],
    case: ['#5b5580', '#38335a', '#292544'],
    keys: ['#2b2747', '#2b2747', mint],
    phone: ['#4f486f', '#2d2948', mint],
    chair: [0, '#57d6bd', '#454066', '#312d4d'],
  },
  {
    name: 'The Botanist',
    top: ['#f2d7a2', '#fff3cf', '#bd9159', '#94693f', '#dcb87d'],
    legs: ['#a5713f', '#eabf7c', 'splay'],
    case: ['#c98a55', '#96603b', '#754731'],
    keys: ['#d8a468', '#a06b42', '#fff0cd'],
    phone: ['#79c79a', '#3c7f66', cream],
    chair: [3, '#74c18e', '#c48a52', '#8a5638'],
  },
  {
    name: 'The Archivist',
    top: ['#a65c48', '#dd9364', '#6b3440', '#512839', '#8d4a40'],
    legs: ['#5a2d3a', '#a35a4b', 'pedestal'],
    case: ['#ecd9ae', '#c3a677', '#94775a'],
    keys: ['#e2cda0', '#a78a63', '#fff8df'],
    phone: ['#4a3d56', '#2f2740', brass],
    chair: [2, '#d2606a', '#9c3b50', '#6f293f'],
  },
  {
    name: 'The Gamer',
    top: ['#b7a5ec', '#e9ddff', '#6d58ab', '#524087', '#9f8bdb'],
    legs: ['#4c3c7f', '#f07bb4', 'pillar'],
    case: ['#ff9cc4', '#c45b95', '#8c3f78'],
    keys: ['#3c3166', '#3c3166', '#ffffff'],
    phone: ['#ff86ad', '#b8447c', '#8df5ff'],
    chair: [4, '#ff7fae', '#4e4384', '#372f63'],
  },
  {
    name: 'The Minimalist',
    top: ['#f5ead6', '#ffffff', '#c9b69c', '#a5907c', '#e9dac0'],
    legs: ['#a99684', '#f3e6d0', 'splay'],
    case: ['#fdf9f1', '#cfcada', '#a9a3bd'],
    keys: ['#fdf9f1', '#c5bfd2', '#dcd6e4'],
    phone: ['#fffaf0', '#c6bccb', '#a79fb8'],
    chair: [0, '#fff6e2', '#c4bccb', '#9a92ac'],
  },
];

// Every screen is a box with its glass let into the front: rear corner, width,
// depth and height of the box.
const boxes = [
  [[1, -53, 43, 4, 19]],
  [[9, -49, 33, 5, 17], [14, -68, 27, 4, 17]],
  [[9, -53, 33, 5, 21]],
  [[15, -53, 27, 11, 20]],
  [[7, -53, 35, 5, 20]],
  [[10, -55, 32, 2, 18]],
];
export const defaultMonitors = boxes.map(row => row.length);

// Keep the original display on the desk. A clamp carries one wide panel or
// two smaller ones above it, clear of the keyboard, phone and keepsakes.
function rig(style, panels) {
  const screens = panels.map(([x, y, u, v, h]) => [x - v + 4, y + ((v + 4) >> 1) + 3, u - 7, h - 7]);
  const [x, y, u, v] = panels.at(-1);
  // Fixed reading lamps on the Architect and Archivist, otherwise a top light bar.
  const lamp = style === 0 ? [44, -46, 13, 0] : style === 3 ? [47, -54, 13, 0]
    : [x - v + 6, y + ((v + 6) >> 1) + 1, u - 10, 1];
  return { style, panels, screens, lamp };
}
const rigs = boxes.map(([main, upper], style) => {
  const above = (x, width) => [x, main[1] + floor((x - main[0]) / 2) - 19, width, 3, 16];
  return [
    rig(style, [main]),
    rig(style, [main, upper ?? above(8, 32)]),
    rig(style, [main, above(-6, 22), above(19, 22)]),
  ];
});

// The next six desks repeat the arranged set. A personal choice follows its owner.
export function workstation(index, owner, layout) {
  const slot = index % designs.length;
  const style = layout?.desks?.[slot] ?? slot;
  const count = owner?.monitors || layout?.monitors?.[style] || defaultMonitors[style];
  return rigs[style][count - 1];
}

// Annex visitors can share placeholder seat numbers. Only reservations build
// desks, including while their owners are walking in.
export function deskOwners(actors, owners = []) {
  owners.length = designs.length;
  owners.fill(null);
  for (const a of actors) if (a.hasDesk !== false) owners[a.seat] = a;
  return owners;
}

function legs(g, [dark, light, kind]) {
  const spots = [[11, -33], [-6, -26], [56, -11], [40, -3]];
  if (kind === 'pillar' || kind === 'pedestal') {
    // Two solid end frames instead of four trestles.
    for (const x of [-11, 41]) {
      const y = -28 + (x + 11) / 2;
      const w = kind === 'pillar' ? 5 : 12;
      slab(g, x + 11, y - 8, w, 15, 20, ink, ink, ink);
      slab(g, x + 11, y - 7, w - 1, 14, 18, light, light, dark);
      if (kind === 'pedestal') {
        for (let i = 0; i < 3; i++) {
          stripe(g, x - 2, y + 4 + i * 5, w - 4, 4, dark);
          stripe(g, x + 1, y + 7 + i * 5, 3, 1, brass);
        }
      } else stripe(g, x - 2, y + 17, w - 2, 1, light);
    }
  } else {
    if (kind === 'cross') {
      line(g, 0, -8, 47, 14, 3, ink);
      line(g, 0, -9, 47, 13, 1, light);
    }
    for (const [x, y] of spots) {
      const end = x + (kind === 'cross' ? 0 : x > 20 ? 4 : -4);
      line(g, x, y, end, y + 20, 6, ink);
      line(g, x, y, end, y + 18, 4, dark);
      line(g, x - 1, y, end - 1, y + 17, 1, light);
      box(g, end - 3, y + 17, 6, 2, kind === 'cross' ? brass : '#345265');
    }
  }
  if (kind !== 'pedestal') stripe(g, -7, -13, 50, 3, ink);
}

// A surge strip with a green lamp, two plugs and one lead coiled out of the way.
function wiring(g, i) {
  const lead = ['#8a94b4', '#e65fb2', '#7fa36b', '#7b4a4c', '#72e3ff', '#d9cfc4'][i];
  slab(g, 24, -5, 15, 4, 2, ink, ink, ink);
  slab(g, 24, -5, 14, 3, 1, paper, '#b5b1cd', '#8f8aae');
  box(g, 23, -3, 2, 1, '#48d9a0');
  for (const x of [28, 33]) {
    line(g, x, -14, x - 1, -2 + ((x - 28) >> 1), 1, lead);
    box(g, x - 2, -3 + ((x - 28) >> 1), 3, 2, ink);
  }
  if (i === 5) return; // The minimalist clips theirs to the underside.
  disc(g, 20, 1, 5, 2, ink);
  disc(g, 20, 0, 4, 2, lead);
  disc(g, 20, 0, 2, 1, '#5a5478');
  if (i === 1) {
    line(g, 31, -13, 41, -1, 1, mint);
    line(g, 36, -11, 27, 2, 1, honey);
  }
}

function monitor(g, [x, y, u, v, h], [light, front, side]) {
  slab(g, x, y, u, v, h, ink, ink, ink);
  slab(g, x, y + 1, u - 1, v - 1, h - 2, light, front, side);
  stripe(g, x - v + 2, y + ((v + 2) >> 1) + 1, u - 2, 1, light);
  const a = x - v + 3, b = y + ((v + 3) >> 1) + 2;
  stripe(g, a, b, u - 5, h - 5, ink);
  stripe(g, a + 1, b + 1, u - 7, h - 7, '#2c2a47');
  // The room reflected in dark glass.
  stripe(g, a + 1, b + 1, u - 7, 1, '#534f74');
  for (let i = 0; i < 5; i++) box(g, a + u - 11 - i, b + 2 + i + ((u - 11 - i) >> 1), 2, 1, '#46446a');
}
function keyboard(g, [base, front, cap], i) {
  if (i === 1 || i === 4) {
    // Neon-edged desk mats, wide enough for the mouse.
    slab(g, 16, -33, 28, 12, 0, i === 1 ? '#ff5fc0' : '#6fe9ff');
    slab(g, 16, -32, 26, 10, 0, i === 1 ? '#231f3e' : '#5b49a0');
  } else if (i === 0 || i === 3) slab(g, 17, -33, 20, 9, 0, i ? '#6b3c40' : '#9e7a5a');
  const short = i === 5 ? 4 : 0;
  slab(g, 14 + short, -30 + short / 2, 20 - short, 7, 2, ink, ink, ink);
  slab(g, 14 + short, -30 + short / 2, 19 - short, 6, 1, base, front, front);
  for (let u = short ? 1 : 0; u < 6 - (short ? 1 : 0); u++)
    for (let v = 0; v < 2; v++) slab(g, 14 + u * 3 - 3 * v, -30 + round((u * 3 + v * 3) * 0.5), 2, 2, 0, i === 1 ? '#61589a' : cap);
  if (i === 0) stripe(g, 13, -26, 8, 1, brass);
  else if (i !== 1 && i !== 4) stripe(g, 13, -26, 8, 1, paper);
  // Mouse, or a trackball for the archivist.
  disc(g, 34, -12, 4, 3, i === 1 ? ink : front);
  disc(g, 34, -13, 3, 2, ink);
  disc(g, 34, -13, 2, 2, i === 1 ? '#56507c' : i === 4 ? coral : paper);
  if (i === 3) disc(g, 34, -14, 1, 1, '#c84d55');
}
function phone(g, [body, side, dial], i) {
  slab(g, 50, -19, 12, 8, 4, ink, ink, ink);
  slab(g, 50, -19, 11, 7, 3, body, side, side);
  line(g, 50, -21, 59, -17, 4, ink);
  line(g, 50, -22, 59, -18, 2, i === 3 ? '#75648a' : body);
  disc(g, 51, -15, 3, 1, ink);
  disc(g, 51, -15, 2, 1, dial);
}
// A two-tier letter rack hooked over the front corner.
function tray(g, [, light, front, side], full) {
  for (const y of [1, -6]) {
    slab(g, 39, y - 1, 13, 8, 3, ink, ink, ink);
    slab(g, 39, y, 12, 7, 1, side, front, side);
    if (full) {
      slab(g, 39, y - 2, 11, 6, 1, cream, '#cbb79c', '#a8957f');
      stripe(g, 37, y, 7, 1, '#a795a0');
    }
    stripe(g, 32, y + 4, 12, 1, light);
  }
}
function books(g, x, y, colors, w = 12) {
  colors.forEach((color, i) => {
    const wobble = (i * 5) % 3;
    slab(g, x + wobble, y - i * 4, w, 8, 4, ink, ink, ink);
    slab(g, x + wobble, y - i * 4, w - 1, 7, 3, color, cream, color);
    stripe(g, x + wobble - 6, y - i * 4 + 5, 2, 3, color);
  });
}
function pot(g, x, y, w, color, rim) {
  disc(g, x, y, w - 1, 2, ink);
  box(g, x - w, y - 6, 2 * w + 1, 6, ink);
  box(g, x - w + 1, y - 5, 2 * w - 1, 5, color);
  box(g, x - w + 1, y - 5, 2, 5, rim);
  disc(g, x, y - 6, w, 2, ink);
  disc(g, x, y - 6, w - 1, 1, rim);
}

const features = [
  // Plans under a jointed brass lamp, one sheet falling over the edge.
  (g) => {
    slab(g, -1, -38, 15, 12, 0, '#26437c');
    slab(g, -1, -38, 14, 11, 0, '#4f83c7');
    stripe(g, -7, -33, 11, 1, '#cfe9ff');
    stripe(g, -4, -35, 5, 1, '#cfe9ff');
    line(g, -4, -31, 2, -34, 1, '#cfe9ff');
    line(g, 54, -18, 60, -35, 4, ink);
    line(g, 60, -35, 51, -49, 4, ink);
    line(g, 54, -18, 60, -35, 2, brass);
    line(g, 60, -35, 51, -49, 2, honey);
    disc(g, 60, -35, 2, 2, ink);
    box(g, 60, -36, 1, 2, cream);
    for (let i = 0; i < 6; i++) {
      box(g, 47 - i, -52 + i, 6 + 2 * i, 2, ink);
      if (i) box(g, 48 - i, -52 + i, 4 + 2 * i, 1, i < 3 ? honey : brass);
    }
    box(g, 43, -46, 14, 1, cream);
  },
  // An open tower with a circuit board against the glass.
  (g) => {
    slab(g, 31, -10, 9, 9, 17, ink, ink, ink);
    slab(g, 31, -9, 8, 8, 15, '#6b6394', '#252142', '#1b1833');
    stripe(g, 24, -3, 6, 13, '#1d4b4b');
    for (let i = 0; i < 4; i++) stripe(g, 25, -1 + i * 3, 2 + (i % 3), 1, i % 2 ? honey : mint);
    // Two cans, one of them flattened, and a bare board on the desk.
    slab(g, -3, -36, 11, 8, 1, '#2ba37c', '#17614f', '#17614f');
    for (let i = 0; i < 3; i++) box(g, -6 + i * 4, -31 + i, 2, 2, i === 1 ? ink : honey);
    for (const x of [51, 57]) {
      box(g, x - 3, -30 + ((x - 51) >> 1), 6, 11, ink);
      box(g, x - 2, -29 + ((x - 51) >> 1), 4, 9, x < 55 ? '#8df06c' : '#ff62b6');
      box(g, x - 2, -29 + ((x - 51) >> 1), 4, 1, paper);
    }
  },
  // Tea on a slatted board and a macrame hanger from a bent cane.
  (g) => {
    slab(g, -2, -37, 14, 9, 1, '#a86b41', '#754731', '#754731');
    disc(g, -4, -34, 5, 4, ink);
    disc(g, -4, -34, 4, 3, '#4fae98');
    box(g, -6, -36, 3, 1, '#b9f0d4');
    disc(g, -4, -38, 2, 1, honey);
    line(g, 1, -35, 4, -37, 2, '#4fae98');
    disc(g, 6, -31, 2, 2, cream);
    line(g, 57, -17, 57, -58, 3, ink);
    line(g, 57, -58, 48, -65, 3, ink);
    line(g, 57, -17, 57, -58, 1, '#e0a76a');
    line(g, 57, -58, 48, -65, 1, '#e0a76a');
    for (const d of [-4, 4]) line(g, 48, -64, 48 + d, -53, 1, cream);
    pot(g, 48, -47, 5, '#c96a4c', '#f29a6b');
  },
  // Reference volumes to the ceiling, or nearly, and a green banker's lamp.
  (g) => {
    books(g, 53, -23, ['#4f7f8c', '#c0564e', '#d99a4a', '#6c5a94', '#497c62', '#c0564e', '#e4c27c'], 10);
    books(g, -4, -38, ['#7b5a96', '#d08b4c', '#466f86'], 12);
    disc(g, 53, -46, 3, 1, brass);
    line(g, 53, -47, 53, -55, 3, ink);
    line(g, 53, -47, 53, -55, 1, honey);
    disc(g, 53, -57, 9, 4, ink);
    disc(g, 53, -57, 8, 3, '#2f9a74');
    box(g, 47, -59, 6, 1, '#a8f0c6');
    box(g, 46, -54, 15, 1, cream);
    // Ink bottle with the pen left in it.
    box(g, 25, -17, 6, 5, ink);
    box(g, 26, -16, 4, 3, '#5575b5');
    line(g, 28, -18, 32, -27, 2, ink);
    line(g, 28, -18, 32, -27, 1, brass);
  },
  // A thumb-sized arcade cabinet, a pad and three figures on the bezel.
  (g) => {
    slab(g, 56, -45, 10, 8, 26, ink, ink, ink);
    slab(g, 56, -44, 9, 7, 24, '#ffd05e', '#e94f82', '#8c2f6c');
    stripe(g, 50, -38, 7, 3, cream);
    stripe(g, 50, -33, 7, 7, ink);
    stripe(g, 49, -24, 8, 2, '#8df5ff');
    disc(g, -5, -32, 6, 3, ink);
    disc(g, -5, -33, 5, 2, '#f2ecff');
    box(g, -9, -34, 3, 1, ink);
    box(g, -8, -35, 1, 3, ink);
    box(g, -3, -34, 1, 1, coral);
    box(g, -1, -33, 1, 1, '#61d6ff');
    slab(g, 31, -9, 9, 8, 16, ink, ink, ink);
    slab(g, 31, -8, 8, 7, 14, '#fff4ff', '#e3d5ff', '#9d8bd0');
  },
  // One small bonsai. That's all.
  (g) => {
    slab(g, 53, -23, 10, 7, 4, ink, ink, ink);
    slab(g, 53, -23, 9, 6, 3, '#4c6f8c', '#35506f', '#2b4160');
    line(g, 54, -21, 50, -28, 4, ink);
    line(g, 50, -28, 57, -36, 4, ink);
    line(g, 54, -21, 50, -28, 2, '#a4694a');
    line(g, 50, -28, 57, -36, 2, '#a4694a');
    for (const [x, y, w, h] of [[46, -31, 6, 3], [59, -34, 7, 3], [54, -41, 9, 4]]) {
      disc(g, x, y, w + 1, h + 1, ink);
      disc(g, x, y, w, h, moss);
      disc(g, x - 1, y - 1, w - 2, h - 1, leaf);
      box(g, x - 3, y - h + 1, 3, 1, '#b5ec9c');
    }
  },
];

function paint({ style: i, panels }) {
  const c = document.createElement('canvas');
  c.width = 134;
  c.height = 124;
  const g = c.getContext('2d'),
    d = designs[i],
    [top, rim, front, side, grain] = d.top;
  g.translate(51, 84);
  // The shadow is darkest where the feet touch the rug.
  slab(g, 6, -19, 60, 28, 0, '#22203e38');
  slab(g, 8, -14, 50, 21, 0, '#22203e30');
  wiring(g, i);
  legs(g, d.legs);
  slab(g, 5, -42, 58, 22, 4, ink, ink, ink);
  slab(g, 5, -41, 57, 21, 2, top, front, side);
  for (let k = 0; k < 6; k++) {
    const v = 3 + k * 3, u = 2 + ((k * 23) % 31);
    stripe(g, 5 + u - v, -41 + ((u + v) >> 1), 11 + ((k * 7) % 13), 1, grain);
  }
  stripe(g, -15, -31, 57, 1, rim);
  if (i !== 5) {
    // Where a warm mug has been.
    disc(g, 27, -14, 3, 1, grain);
    disc(g, 27, -14, 2, 1, top);
  }
  if (panels.length > 1) {
    line(g, 20, -55, 20, -39, 4, ink);
    line(g, 20, -55, 20, -39, 2, d.case[1]);
    if (panels.length === 3) {
      stripe(g, 5, -63, 26, 4, ink);
      stripe(g, 5, -62, 26, 2, d.case[1]);
    }
  }
  panels.forEach((b, k) => {
    const [x, y, u, , h] = b;
    if (!k && i === 5) {
      box(g, 22, -33, 4, 11, ink);
      box(g, 23, -33, 2, 10, d.case[1]);
      slab(g, 24, -26, 9, 5, 1, d.case[0], d.case[1], d.case[2]);
    } else if (!k && i !== 3) slab(g, x + 8, y + h + 4, u - 14, 5, 1, ink);
    monitor(g, b, d.case);
  });
  if (i === 3) for (let k = 0; k < 3; k++) stripe(g, 6 + k * 3, -28, 2, 1, ['#b85149', brass, ink][k]);
  if (i === 1 && panels.length === 2) {
    slab(g, 25, -50, 8, 4, 2, '#6b6394', ink, ink);
    for (const [x, y, color] of [[22, -58, honey], [31, -52, coral]]) stripe(g, x, y, 4, 3, color);
  }
  keyboard(g, d.keys, i);
  features[i](g);
  phone(g, d.phone, i);
  tray(g, d.top, i !== 5);
  return c;
}
// Cache both passes on the rig, never on a seat or a worker.
function shade(image) {
  const c = document.createElement('canvas');
  c.width = 134;
  c.height = 124;
  const g = c.getContext('2d');
  g.drawImage(image, 0, 0);
  g.globalCompositeOperation = 'source-in';
  box(g, 0, 0, 134, 124, '#1b1a44');
  return c;
}
export function drawDesk(g, rig, dusk = 0) {
  g.drawImage((rig.image ??= paint(rig)), -51, -84);
  if (!dusk) return;
  g.save();
  g.globalAlpha = 0.3 * dusk;
  g.drawImage((rig.shade ??= shade(rig.image)), -51, -84);
  g.restore();
}

// Leaves on a trailing stem; the tip lags behind the root.
function vine(g, x, y, n, t, lean = 0) {
  let u = x;
  for (let k = 0; k < n; k++) {
    u = x + round(lean * k + sin(t * 1.3 - k * 0.7 + x) * k * 0.28);
    box(g, u, y + k * 3, 1, 3, moss);
    const side = k % 2 ? 1 : -2;
    box(g, u + side - 1, y + k * 3, 4, 3, ink);
    box(g, u + side, y + k * 3, 3, 2, k % 3 ? leaf : '#a5e08c');
  }
}
export function steam(g, x, y, t, n = 3) {
  for (let i = 0; i < n; i++) {
    const k = (t * 0.55 + i / n) % 1;
    // It curls more, spreads and thins out as it rises.
    box(g, x + round(sin(t * 2.2 + i * 2 + k * 4) * (0.5 + 2.5 * k)), y - round(14 * k), k > 0.6 ? 3 : 2, 2, k < 0.35 ? '#fff9ecb0' : k < 0.7 ? '#fff9ec70' : '#fff9ec38');
  }
}
const spectrum = ['#ff6fae', '#ffb86a', '#fff08a', '#7df2b5', '#6fd8ff', '#b592ff'];

// What moves on a desk whether or not somebody is there. t is 0 when paused.
export function deskLife(g, i, t, busy) {
  if (i === 0) {
    // The draught of the lamp lifts the loose sheet.
    const lift = round(sin(t * 1.7) + sin(t * 0.63));
    for (let k = 0; k < 15; k++) {
      const x = 19 + k, y = -13 + (k >> 1), h = 15 + (k > 9 ? lift : 0);
      box(g, x, y, 1, h, k === 0 || k === 14 ? '#26437c' : '#4f83c7');
      box(g, x, y + h, 1, 1, '#26437c');
      if (k > 2 && k < 12) {
        box(g, x, y + 3, 1, 1, '#cfe9ff');
        if (k < 5 || k > 9 || k === 7) box(g, x, y + 5, 1, 5, k === 7 ? '#9cc7f3' : '#cfe9ff');
      }
    }
    if (busy) for (let k = 0; k < 4; k++) box(g, 43 - k, -45 + k * 5, 14 + 2 * k, 5, '#ffe9a024');
  } else if (i === 1) {
    const pulse = sin(t * 2) > 0;
    stripe(g, -15, -28, 55, 1, pulse ? mint : '#4fc5ae');
    const spin = floor(t * 9) % 4;
    disc(g, 34, 3, 3, 4, '#ff5fc0');
    disc(g, 34, 3, 2, 3, ink);
    box(g, 34 - (spin % 2 ? 0 : 2), 3 - (spin % 2 ? 3 : 0), spin % 2 ? 1 : 5, spin % 2 ? 7 : 1, mint);
    if (busy) for (let k = 0; k < 6; k++) {
      if ((floor(t * 7) + k * 5) % 4 === 0) slab(g, 14 + k * 3 - (k % 2) * 3, -30 + round(k * 1.5 + (k % 2) * 1.5), 2, 2, 0, k % 2 ? '#ff5fc0' : mint);
    }
  } else if (i === 2) {
    vine(g, 43, -50, 5, t, -0.4);
    vine(g, 53, -50, 7, t, 0.3);
    vine(g, 48, -47, 3, t);
    for (let k = 0; k < 7; k++) {
      const h = -56 - (k % 3) * 2 + round(sin(t * 1.4 + k));
      disc(g, 43 + k * 2, h, 2, 2, k % 2 ? leaf : moss);
    }
    // Ivy along the casing and over the front edge.
    for (let k = 0; k < 6; k++) disc(g, 12 + k * 5, -53 + round(k * 2.4), 2, 1, k % 2 ? leaf : '#a5e08c');
    vine(g, 11, -48, 4, t);
    vine(g, 21, -13, 5, t);
    vine(g, 27, -9, 3, t);
    steam(g, 6, -34, t, 2);
  } else if (i === 3) {
    const warm = t && floor(t * 5) % 23 === 0 ? '18' : '26';
    if (busy) for (let k = 0; k < 4; k++) box(g, 45 - k, -53 + k * 4, 17 + 2 * k, 4, '#ffe99a' + warm);
  } else if (i === 4) {
    const shift = floor(t * 3);
    for (let k = 0; k < 11; k++) stripe(g, -15 + k * 5, -28 + floor(k * 2.5), 5, 1, spectrum[(k + shift) % 6]);
    for (let k = 0; k < 6; k++)
      for (let v = 0; v < 2; v++) slab(g, 14 + k * 3 - 3 * v, -30 + round((k * 3 + v * 3) * 0.5), 2, 2, 0, spectrum[(k + v + shift) % 6]);
    for (const h of [0, 6]) disc(g, 27, -1 + h, 2, 2, spectrum[(shift + h) % 6]);
    // The little cabinet plays to itself.
    const x = 51 + floor(t * 4) % 5;
    box(g, x, -30 + ((x - 50) >> 1), 2, 2, mint);
    box(g, 55 - (floor(t * 3) % 4), -28, 1, 1, honey);
    [[12, coral], [20, '#61d6ff'], [28, honey]].forEach(([u, color], k) => {
      const y = -52 + round(u * 0.42) - (busy && floor(t * 3) % 3 === k ? 1 : 0);
      box(g, u - 3, y - 8, 7, 9, ink);
      box(g, u - 2, y - 4, 5, 4, color);
      box(g, u - 2, y - 7, 5, 3, '#ffe2bd');
      box(g, u + 1, y - 6, 1, 1, ink);
    });
  } else {
    // Once in a while it drops a leaf.
    const k = (t % 41) / 5;
    if (t && k < 1) box(g, 60 + round(4 * sin(k * 9)), -33 + round(k * 34), 2, 1, k < 0.9 ? leaf : '#c79a4e');
  }
}

// Chosen by the resident; it stands on the rug by the right leg.
export function houseplant(g, kind, t, visits = 0) {
  if (!kind) return;
  const x = 63, y = 8, sway = round(sin(t * 1.2)), grown = min(3, floor(visits / 4));
  disc(g, x, y + 1, 9, 3, '#22203e55');
  if (kind !== 4) {
    // Small ones get a stool.
    for (const d of [-5, 4]) line(g, x + d, y - 7, x + d, y, 2, ink);
    disc(g, x, y - 8, 7, 3, ink);
    disc(g, x, y - 9, 6, 2, '#d99a5b');
  }
  const b = kind === 4 ? y : y - 9;
  pot(g, x, b, 5, ['', '#d9745a', '#5b86b0', '#4c6f8c', '#e0b06a', '#c15f7a'][kind], ['', '#ffab86', '#9cc5e6', '#7fa6c4', '#ffdda0', '#f09aac'][kind]);
  const h = b - 8;
  if (kind === 1) {
    for (const [d, r] of [[-4, 0], [4, 0], [-2, 2], [2, 2], [0, 4]]) {
      disc(g, x + d, h - r, 3, 3, ink);
      disc(g, x + d, h - r, 2, 2, r ? '#a6e6b4' : leaf);
    }
    if (grown > 1) box(g, x - 1, h - 9, 3, 3, coral);
  } else if (kind === 2) {
    disc(g, x, h, 5, 2, moss);
    for (const d of [-6, 5]) vine(g, x + d, h, 3 + grown - (d > 0 ? 1 : 0), t);
    if (grown > 1) vine(g, x, h + 1, 2, t);
  } else if (kind === 3) {
    line(g, x, h + 1, x - 3, h - 5, 3, '#8c573f');
    line(g, x - 3, h - 5, x + 2, h - 10, 2, '#a4694a');
    for (const [d, e] of [[-6, -6], [4, -9], [0, -13 - grown]]) {
      disc(g, x + d + (e < -10 ? sway : 0), h + e, 6, 3, ink);
      disc(g, x + d + (e < -10 ? sway : 0), h + e, 5, 2, moss);
      disc(g, x + d + (e < -10 ? sway : 0), h + e - 1, 3, 1, leaf);
    }
  } else if (kind === 4) {
    for (const [d, e] of [[-9, -5], [9, -6], [-6, -11], [7, -12], [1, -15 - grown]]) {
      line(g, x, h + 2, x + d + sway, h + e, 3, ink);
      line(g, x, h + 1, x + d + sway, h + e - 1, 2, e < -10 ? leaf : moss);
      box(g, x + d + sway - 1, h + e - 1, 3, 2, '#a5e08c');
    }
  } else {
    box(g, x - 3, h - 11, 7, 13, ink);
    box(g, x - 2, h - 10, 5, 12, '#4fae7d');
    box(g, x - 1, h - 10, 1, 12, '#a5e8a5');
    for (const [d, e] of [[-6, -5], [5, -7]]) {
      box(g, x + d - 1, h + e - 3, 4, 6, ink);
      box(g, x + d, h + e - 2, 2, 4, '#4fae7d');
      box(g, x + min(0, d + 3), h + e + 1, max(2, d), 2, '#4fae7d');
    }
    if (grown) box(g, x - 1, h - 13, 3, 3, '#ff86ad');
  }
}

const own = [
  null,
  [1, '#91a7d4', '#54617f', '#38435f'],
  [2, '#e08ba4', '#a14a72', '#6f3055'],
  [3, '#e58a62', '#b97a48', '#7e4b35'],
  [4, '#ff9152', '#454668', '#2f3050'],
];
export const chairOf = (extras, i) => own[extras?.chair] ?? designs[i].chair;

// Base, castors and seat. `turn` swivels the seat, `press` is 1 under a sitter
// and `roll` moves the castors round.
export function chairSeat(g, [kind, light, mid, dark], turn = 0, press = 0, roll = 0) {
  disc(g, -5, 6, 18, 7, '#25203950');
  disc(g, -4, 7, 11, 4, '#25203950');
  if (kind === 3) {
    for (const [x, y] of [[-13, 8], [-1, 11], [7, 5], [-6, 1]]) {
      line(g, -3 + (x >> 2), -5, x, y, 4, ink);
      line(g, -3 + (x >> 2), -5, x, y - 1, 2, mid);
    }
  } else {
    for (const [x, y] of [[-16, 3], [-13, 11], [1, 13], [10, 6], [3, 0]]) {
      line(g, -4, 5, x, y, 2, ink);
      if (kind === 2) box(g, x, y - 1, 1, 1, honey);
      box(g, x - 1, y, 3, 3, ink);
      box(g, x - 1 + (roll & 1), y + 1, 1, 1, '#8b84aa');
    }
    box(g, -6, -5, 5, 11, ink);
    box(g, -5, -5, 1, 9, kind === 2 ? honey : '#8a80a8');
  }
  const x = -3 + turn, y = -6 + press;
  disc(g, x, y, 13, 7, ink);
  disc(g, x, y - 1, 12, 5, kind === 3 ? dark : mid);
  disc(g, x, y - 3 + press, 11, 3, kind === 0 && press ? mid : light);
  if (kind === 4) stripe(g, x - 2, y - 6 + press, 7, 1, paper);
  if (kind === 2) for (const d of [-5, 3]) box(g, x + d, y - 3 + press, 2, 1, dark);
}
// The back faces the viewer, in front of whoever sits there.
export function chairBack(g, [kind, light, mid, dark], x = 0, lift = 0) {
  g.save();
  g.translate(x, lift);
  box(g, -8, -10, 3, 6, ink);
  if (kind === 1) {
    // Mesh on a bent frame, with the light coming through.
    slab(g, -15, -24, 14, 4, 13, ink, ink, ink);
    slab(g, -15, -23, 13, 3, 11, light, mid, dark);
    for (let i = 0; i < 4; i++) stripe(g, -16, -18 + i * 2, 11, 1, dark);
    for (let i = 0; i < 4; i++) box(g, -15 + i * 3, -18 + ((i * 3) >> 1), 1, 7, mid);
    stripe(g, -18, -21, 14, 1, light);
  } else if (kind === 2) {
    slab(g, -14, -25, 15, 6, 15, ink, ink, ink);
    slab(g, -14, -24, 14, 5, 13, light, mid, dark);
    disc(g, -12, -23, 6, 2, light);
    for (const [u, v] of [[-15, -15], [-9, -12], [-12, -10], [-6, -7]]) {
      box(g, u, v, 2, 2, dark);
      box(g, u, v - 1, 2, 1, light);
    }
    stripe(g, -19, -10, 14, 1, honey);
  } else if (kind === 3) {
    for (let i = 0; i < 4; i++) {
      box(g, -18 + i * 5, -20 + ((i * 5) >> 1), 3, 14, ink);
      box(g, -17 + i * 5, -20 + ((i * 5) >> 1), 1, 13, mid);
    }
    stripe(g, -20, -23, 20, 6, ink);
    stripe(g, -19, -22, 18, 3, mid);
    stripe(g, -19, -22, 18, 1, '#f0bb7c');
    stripe(g, -19, -9, 17, 4, ink);
    stripe(g, -18, -8, 15, 2, light);
  } else if (kind === 4) {
    slab(g, -15, -26, 14, 4, 15, ink, ink, ink);
    slab(g, -15, -25, 13, 3, 13, light, mid, dark);
    stripe(g, -18, -21, 3, 12, light);
    stripe(g, -9, -17, 3, 12, light);
    stripe(g, -14, -18, 4, 2, paper);
    stripe(g, -14, -14, 4, 7, dark);
  } else {
    slab(g, -15, -22, 14, 4, 11, ink, ink, ink);
    slab(g, -15, -21, 13, 3, 9, light, mid, dark);
    stripe(g, -15, -16, 8, 1, light);
    stripe(g, -15, -14, 8, 1, light);
  }
  g.restore();
}
