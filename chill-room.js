// The chill annex: a glass lounge on its own building, one short bridge away from
// the office. The still parts are painted once; only screens, steam, fish, trains
// and lamps are drawn every frame.
import { box, disc, line, slab, stripe } from './workbench.js';
import { steam } from './desks.js';
import { mood, snowDepth, strength } from './atmosphere.js';
import { blend, clamp, dice, hash, leaves, painted, wall } from './city-art.js';
import { chillBounds, chillDoor, chillEntry, chillSpot } from './chill.js';
import { project } from './campus.js';

const { floor, round, sin, min, max, PI } = Math;
const ink = '#1f1a33', cream = '#fff0cc', honey = '#ffc566', brass = '#e79a5a',
  pink = '#ff7fae', rose = '#c94f7d', teal = '#3fb7ad', mint = '#86f5dc', pine = '#1f5661', bark = '#6f3b48';

// The door in the west wall, and the wall heights in pixels.
const [west] = chillEntry, gate = [chillDoor[1] - 20, chillDoor[1] + 20];
const tall = 50, low = 34, rail = 20, storeys = 200;
const { v: north, width } = chillBounds(0), east = west + width;

const at = (u, v, z = 0) => {
  const [x, y] = project([u, v]);
  return [floor(x), floor(y) - z];
};
// A front face runs along u, a flank along v. Both start at their left end, `z` up.
const front = (g, u, v, z, w, h, color) => stripe(g, ...at(u, v, z), w, h, color);
const flank = (g, u, v, z, w, h, color) => stripe(g, ...at(u, v, z), w, h, color, -1);
const plate = (g, u, v, w, d, color, z = 0) => slab(g, ...at(u, v, z), w, d, 0, color);
function block(g, u, v, w, d, h, top, face, side, z = 0) {
  const [x, y] = at(u, v, z + h);
  slab(g, x, y, w, d, h, ink, ink, ink);
  slab(g, x, y + 1, w - 1, d - 1, h - 2, top, face, side);
}
// Everything on the floor plan, given how many people are in.
function plan(count) {
  const { depth } = chillBounds(count), south = north + depth, spots = [];
  for (let slot = 0; slot < max(16, Math.ceil(count / 4) * 4); slot += 4) spots.push(chillSpot(slot));
  const left = 2 * floor((at(west, south)[0] - 12) / 2), top = at(west, north, tall)[1] - 12;
  return {
    depth, south, left, top,
    w: at(east, north)[0] + 14 - left,
    h: at(east, south)[1] + storeys + 6 - top,
    rows: spots.map(({ at: [, v], kind }, i) => ({ v, first: !i, active: kind === 'coffee' })),
  };
}

// ---- Lettering: five rows of pixels to a row of the sign ----

const letters = {
  C: [14, 17, 16, 16, 16, 17, 14], H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14], L: [16, 16, 16, 16, 16, 16, 31],
};
function lettering(g, x, y, size, dir, paint) {
  [...'CHILL'].forEach((letter, n) => letters[letter].forEach((row, j) => {
    for (let i = 0; i < 5; i++) {
      if (!(row & (16 >> i))) continue;
      const a = (n * 6 + i) * size;
      paint(x + a, y + j * size + floor((dir * a) / 2));
    }
  }));
}

// ---- Floor and shell ----

const parquet = ['#91606a', '#9b6970', '#875662', '#a27076', '#8c5b63'];
function boards(g, depth) {
  const roll = dice(73);
  slab(g, ...at(west, north), width, depth, 10, '#623b4d', '#2d6a72', '#214d5d');
  for (let i = 0; i < width / 12; i++) for (let v = i % 2 ? -18 : 0; v < depth; v += 36) {
    const a = max(0, v), d = min(depth, v + 36) - a;
    plate(g, west + i * 12, north + a, 11, d - 1, parquet[roll(parquet.length)]);
    flank(g, west + i * 12 + 4 + roll(5), north + a + d - 3, 0, max(1, d - 8), 1, roll(2) ? '#c08d8344' : '#6b3e5144');
  }
  const south = north + depth;
  for (const [z, color] of [[0, honey], [-2, ink], [-5, brass], [-9, ink]]) {
    front(g, west, south, z, width, 1, color);
    flank(g, east, south, z, depth, 1, color);
  }
}
function rug(g, u, v, w, d, field, trim, stitch) {
  plate(g, u, v, w, d, '#3a2440');
  plate(g, u + 1, v + 1, w - 2, d - 2, trim);
  plate(g, u + 3, v + 3, w - 6, d - 6, field);
  front(g, u + 6, v + d - 6, 0, w - 12, 1, stitch);
  front(g, u + 6, v + 6, 0, w - 12, 1, stitch);
  for (let i = 1; i < d; i += 3) {
    box(g, ...at(u, v + i), 2, 1, cream);
    box(g, ...at(u + w, v + i), 2, 1, cream);
  }
}
function coverings(g, { v, active }) {
  if (active) {
    // Sea-glass tiles where drinks are spilled, an ochre rug where people read.
    for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++)
      plate(g, west + 21 + i * 11, v - 14 + j * 11, 10, 10, (i + j) % 2 ? '#3d8587' : '#7bb9ab');
    rug(g, 583, v - 9, 100, 25, '#d08a54', '#7b3f51', '#ffd894');
    return;
  }
  rug(g, 483, v - 4, 95, 34, '#3f8c8e', '#ef8a9b', '#9fe0c9');
  // Rice matting under both beds, bound in indigo.
  for (const u of [580, 631]) {
    plate(g, u, v - 14, 48, 34, '#2f4a63');
    plate(g, u + 1, v - 13, 46, 32, '#c4ae78');
    for (let i = 3; i < 32; i += 3) front(g, u + 1, v - 13 + i, 0, 46, 1, '#e2cb93');
  }
}
// Panes along the back wall, between its mullions.
const bay = width / 6;
function backWall(g) {
  front(g, west, north, tall, width, 5, ink);
  front(g, west, north, tall - 1, width, 3, teal);
  front(g, west, north, tall - 1, width, 1, '#a8f0d8');
  front(g, west, north, 14, width, 15, ink);
  front(g, west, north, 14, width, 2, honey);
  front(g, west, north, 11, width, 8, pine);
  front(g, west, north, 3, width, 3, brass);
  for (let u = 3; u < width; u += 7) front(g, west + u, north, 10, 1, 6, '#2f7379');
  for (let i = 0; i <= 6; i++) {
    const [x, y] = at(west + min(width - 4, i * bay), north, tall);
    box(g, x - 1, y, 5, tall, ink);
    box(g, x, y + 1, 3, tall - 3, '#b56a48');
    box(g, x, y + 1, 1, tall - 3, honey);
  }
  // A slim transom, so that the panes do not read as posters.
  front(g, west, north, 38, width, 1, '#7c4a4f');
}
// Glass with nothing behind it but the gap between the buildings.
function sheet(g, u, from, to, h) {
  const w = to - from;
  flank(g, u, to, h, w, h, '#8df0e526');
  for (let i = 6; i < w - 8; i += 26) for (let j = 0; j < 7; j++) {
    const [x, y] = at(u, to, h - 7 - j * 2);
    box(g, x + i + 6 - j, y - floor((i + 6 - j) / 2), 2, 2, '#e8fffa3c');
  }
  flank(g, u, to, h, w, 3, ink);
  flank(g, u, to, h, w, 1, '#9fe9d8');
  flank(g, u, to, 4, w, 5, ink);
  flank(g, u, to, 3, w, 2, brass);
  const n = max(1, round(w / 34));
  for (let i = 0; i <= n; i++) {
    const [x, y] = at(u, to - (w * i) / n, h + 1);
    box(g, x - 1, y, 4, h + 2, ink);
    box(g, x, y + 1, 2, h - 1, '#a8644a');
  }
}
function bridge(g) {
  const [door] = chillDoor, [a, b] = gate, span = west - door;
  // Two steel girders, braced back to both buildings.
  slab(g, ...at(door, a), span, b - a, 9, ink, '#33586a', '#243f55');
  front(g, door, b, 0, span, 2, honey);
  front(g, door, b, -8, span, 2, '#6d97a0');
  for (let i = 0; i < span; i += 8) {
    const [x, y] = at(door + i, b, -2);
    line(g, x, y, x + 7, y + 8, 1, '#8dbdbb');
  }
  for (let u = 0; u < span; u += 5) plate(g, door + u, a + 2, 4, b - a - 5, u % 2 ? '#c98a62' : '#dba274');
  // A teal runner carries the eye across, with a light at every step.
  plate(g, door, a + 11, span, 18, '#1f5661');
  plate(g, door, a + 12, span, 16, '#4aa69d');
  for (let u = 3; u < span; u += 8) plate(g, door + u, a + 18, 2, 4, '#a6ecd0');
  front(g, door, a, rail, span, rail, '#9ff5ea30');
  front(g, door, a, rail, span, 2, brass);
  for (const u of [1, 15, span - 2]) box(g, ...at(door + u, a, rail + 1), 2, rail + 1, ink);
}
function portal(g) {
  const [a, b] = gate, h = 56, w = b - a;
  for (const v of [b, a]) {
    const [x, y] = at(west, v, h);
    box(g, x - 4, y, 8, h + 2, ink);
    box(g, x - 3, y + 1, 6, h - 1, '#8f4a4d');
    box(g, x - 3, y + 1, 2, h - 1, brass);
    box(g, x - 1, y + 13, 2, h - 24, cream);
    box(g, x - 4, y + h - 6, 8, 6, pine);
  }
  // Enamel over the door, in the same letters as the neon.
  flank(g, west, b, h + 3, w, 15, ink);
  flank(g, west, b, h + 2, w, 12, '#51234a');
  flank(g, west, b, h + 2, w, 1, pink);
  flank(g, west, b, h - 9, w, 1, honey);
  const [x, y] = at(west, b, h - 1);
  lettering(g, x + 6, y - 3, 1, -1, (X, Y) => box(g, X, Y, 1, 1, '#fffbe8'));
  rug(g, west + 2, a + 6, 15, w - 12, '#d5705f', '#7b3f51', '#ffc79a');
}

// ---- Furniture. `v` is the line people stand on ----

function shade(g, u, v, w, d) {
  plate(g, u, v + 1, w + 4, d + 3, '#22163655');
}
function bar(g, u, v, d) {
  shade(g, u, v, 14, d);
  block(g, u, v, 14, d, 22, '#ffcf8f', '#a95642', '#7b3c40');
  // Panels, a brass foot rail and mugs of tomorrow's beans.
  for (let i = 3; i < d - 7; i += 10) {
    flank(g, u + 13, v + d - 2 - i, 17, 8, 11, '#58293a');
    flank(g, u + 13, v + d - 2 - i, 16, 7, 9, '#c0704d');
  }
  flank(g, u + 13, v + d - 2, 4, d - 3, 1, honey);
  // Two-group machine in mint enamel, facing whoever is waiting.
  block(g, u + 1, v + 3, 11, 17, 15, '#b6f2dc', '#3b8f8c', '#2d6f77', 22);
  flank(g, u + 11, v + 18, 33, 14, 8, ink);
  flank(g, u + 11, v + 18, 26, 14, 1, cream);
  for (const i of [3, 9]) {
    const [x, y] = at(u + 12, v + 18 - i, 30);
    box(g, x, y, 2, 3, brass);
    box(g, x - 1, y + 5, 4, 4, cream);
    box(g, x - 1, y + 5, 4, 1, pink);
  }
  for (let i = 0; i < 3; i++) {
    const [x, y] = at(u + 4, v + 6 + i * 5, 40);
    box(g, x - 3, y - 1, 6, 4, ink);
    box(g, x - 2, y - 1, 4, 3, [cream, pink, honey][i]);
  }
  // Pastries under a glass bell.
  const [x, y] = at(u + 7, v + 31, 23);
  disc(g, x, y, 7, 3, ink);
  disc(g, x, y - 1, 6, 2, cream);
  for (const [i, color] of [[-4, '#d98b45'], [0, '#f4a0b5'], [3, '#8d4d43']]) box(g, x + i, y - 5, 4, 4, color);
  disc(g, x, y - 4, 6, 6, '#d9fff44d');
  box(g, x - 1, y - 12, 3, 2, honey);
  box(g, x - 4, y - 8, 1, 4, '#ffffffb0');
}
// Away from the wall there is a coffee cart, between two aisles.
function cart(g, u, v) {
  shade(g, u, v, 20, 11);
  block(g, u, v, 20, 11, 17, '#ffcf8f', '#a95642', '#7b3c40');
  for (let i = 0; i < 18; i += 6) front(g, u + 1 + i, v + 10, 11, 3, 7, i % 12 ? '#c0704d' : cream);
  front(g, u + 1, v + 10, 13, 17, 2, pink);
  block(g, u + 9, v + 1, 10, 8, 11, '#b6f2dc', '#3b8f8c', '#2d6f77', 17);
  front(g, u + 11, v + 8, 22, 5, 4, ink);
  const [x, y] = at(u + 4, v + 6, 17);
  box(g, x - 3, y - 8, 7, 9, ink);
  box(g, x - 2, y - 7, 5, 7, '#a5e5ce');
  box(g, x - 2, y - 4, 5, 4, bark);
}
const upright = 55, cocktail = 25;
function cabinet(g, u, v, first) {
  if (!first) {
    // A cocktail cabinet, low enough to see the sofa behind it.
    shade(g, u - 42, v - 14, 20, 22);
    block(g, u - 42, v - 14, 20, 22, cocktail, '#33314f', '#d94f83', '#87345f');
    flank(g, u - 23, v + 6, cocktail - 5, 19, 2, honey);
    flank(g, u - 23, v + 6, cocktail - 12, 19, 2, mint);
    front(g, u - 40, v + 6, cocktail - 7, 14, 8, '#8f2f61');
    front(g, u - 37, v + 6, cocktail - 9, 7, 2, honey);
    return;
  }
  shade(g, u - 43, v - 16, 17, 25);
  block(g, u - 43, v - 16, 17, 25, upright, '#ef6b9b', '#a83a6d', '#33284d');
  for (let i = 0; i < 4; i++) front(g, u - 42, v + 7, 42 - i * 6, 15, 3, [honey, pink, mint, '#6a62b8'][i]);
  // Marquee, hooded glass, control deck and two coin doors.
  flank(g, u - 27, v + 7, 53, 22, 9, honey);
  flank(g, u - 27, v + 7, 52, 22, 7, '#6d2c5c');
  for (let i = 0; i < 5; i++) flank(g, u - 27, v + 3 - i * 4, 50, 2, 3, i % 2 ? mint : cream);
  flank(g, u - 27, v + 7, 42, 22, 18, ink);
  flank(g, u - 26, v + 8, 24, 24, 6, ink);
  flank(g, u - 25, v + 8, 24, 23, 4, pink);
  for (const i of [11, 15, 19]) box(g, ...at(u - 25, v + 8 - i, 23), 2, 2, i === 15 ? mint : cream);
  for (const i of [3, 12]) {
    flank(g, u - 27, v + 7 - i, 13, 7, 8, ink);
    flank(g, u - 27, v + 5 - i, 11, 3, 2, '#ff765f');
  }
}
const bindings = ['#d95f67', '#4fa69f', '#edbd63', '#7c68b0', '#ee93a8', '#efe0bd', '#3f7793'];
function shelf(g, u, v, first) {
  const h = first ? 28 : 18, y = first ? v - 27 : v - 16, w = 38, rows = first ? 2 : 1;
  shade(g, u - 18, y, w, 10);
  block(g, u - 18, y, w, 10, h, '#c97b55', '#5b2f40', '#8c4a45');
  for (let k = 0; k < rows; k++) {
    const z = h - 3 - k * 12;
    front(g, u - 16, y + 8, z, w - 4, 10, '#2f1d35');
    for (let i = 0; i < 11; i++) {
      const tallness = 6 + ((i * 5 + k * 3) % 3), a = i * 3;
      if ((i + k * 4) % 9 === 7) continue;
      front(g, u - 15 + a, y + 8, z - 10 + tallness, 2, tallness, bindings[(i * 3 + k * 2) % bindings.length]);
      if (i % 3 === 0) front(g, u - 15 + a, y + 8, z - 7, 2, 1, cream);
    }
    front(g, u - 16, y + 8, z - 10, w - 4, 1, honey);
  }
  // On top: a trailing pothos, a radio and a leaning paperback.
  const [x, z] = at(u + 13, y + 4, h);
  box(g, x - 5, z - 7, 10, 8, ink);
  box(g, x - 4, z - 6, 8, 6, '#f08a77');
  for (const [i, j] of [[-6, -9], [-2, -12], [3, -10], [6, -6], [7, -1], [6, 4]]) {
    disc(g, x + i, z + j, 3, 2, ink);
    disc(g, x + i, z + j - 1, 2, 1, j % 2 ? '#86d59a' : '#4aa57b');
  }
  block(g, u - 15, y + 2, 13, 6, 7, '#8fe0cc', '#3f9793', '#2d6f77', h);
  front(g, u - 13, y + 7, h + 5, 4, 3, ink);
  front(g, u - 7, y + 7, h + 5, 3, 1, honey);
}
// The loop of track, as a rounded box on the table top.
const loop = [[-26, -14], [22, -14], [22, -7], [-26, -7]], legs = [48, 7, 48, 7], lap = 110;
function along(d) {
  d = ((d % lap) + lap) % lap;
  for (let i = 0; ; i++) {
    if (d >= legs[i]) {
      d -= legs[i];
      continue;
    }
    const [a, b] = loop[i], [c, e] = loop[(i + 1) % 4], k = d / legs[i];
    return [a + (c - a) * k, b + (e - b) * k];
  }
}
function railway(g, u, v) {
  shade(g, u - 30, v - 17, 56, 13);
  block(g, u - 30, v - 17, 56, 13, 11, '#68a878', '#a95a45', '#7c3f42');
  front(g, u - 29, v - 5, 9, 53, 1, honey);
  for (let d = 0; d < lap; d += 2) {
    const [a, b] = along(d), [x, y] = at(u + a, v + b, 11);
    box(g, x - 1, y, 3, 2, d % 4 ? '#e8d6b4' : '#5a4152');
  }
  // A lake, two hills and a station with a pink roof.
  const [x, y] = at(u + 10, v - 11, 11);
  disc(g, x, y, 6, 2, '#4fb9c5');
  box(g, x - 2, y - 1, 4, 1, '#c4fbf2');
  for (const [a, r] of [[-15, 6], [-9, 4]]) {
    const [X, Y] = at(u + a, v - 11, 11);
    for (let i = 0; i < r; i++) box(g, X - r + i, Y - i, 2 * (r - i) + 1, 1, i < r - 2 ? '#3f8064' : cream);
  }
  block(g, u - 3, v - 13, 7, 4, 6, pink, cream, '#d9a98f', 11);
}
function couch(g, v) {
  shade(g, 483, v - 17, 92, 30);
  block(g, 484, v - 17, 92, 6, 27, '#ff9d8c', '#d85a6d', '#a63e60');
  block(g, 485, v - 13, 89, 26, 11, '#e9667a', '#b64464', '#91365a');
  front(g, 487, v + 11, 9, 85, 1, '#ff9f98');
  // Buttoned back cushions, then the two seats and their piping.
  for (let i = 0; i < 4; i++) {
    front(g, 491 + i * 20, v - 12, 24, 18, 12, '#b9455f');
    front(g, 491 + i * 20, v - 12, 24, 17, 10, '#ff8f86');
    front(g, 492 + i * 20, v - 12, 23, 15, 1, '#ffc2ac');
    box(g, ...at(499 + i * 20, v - 12, 19), 2, 2, rose);
  }
  for (const u of [490, 531]) {
    const [x, y] = at(u, v - 10, 14);
    slab(g, x, y, 40, 21, 3, '#a53d5e', '#a53d5e', '#a53d5e');
    slab(g, x, y, 39, 20, 2, '#ff9b8d', '#d85a6d', '#c14c67');
    front(g, u + 3, v + 6, 14, 32, 1, '#ffc9ae');
  }
  for (const u of [483, 571]) {
    block(g, u, v - 16, 7, 29, 17, '#ffa08e', '#d85a6d', '#a63e60');
    flank(g, u + 6, v + 10, 14, 23, 1, '#ff9b8d');
  }
  // Scatter cushions and a knitted throw over the arm.
  for (const [u, color, light] of [[495, teal, mint], [529, honey, cream], [564, '#7c68b0', '#c9b6f2']]) {
    const [x, y] = at(u, v - 9, 20);
    disc(g, x, y, 7, 7, ink);
    disc(g, x, y, 6, 6, color);
    line(g, x - 3, y - 3, x + 1, y - 4, 1, light);
    box(g, x, y, 1, 1, light);
  }
  for (let i = 0; i < 9; i++) flank(g, 578, v + 5 - i, 17 - (i % 2), 1, 13, i % 3 ? cream : teal);
}
function futon(g, [u, v], pinkish) {
  const [x, y] = project([u, v]).map(floor);
  slab(g, x - 7, y - 17, 40, 27, 4, '#22163655');
  slab(g, x - 7, y - 18, 38, 25, 4, ink, '#814952', ink);
  slab(g, x - 7, y - 19, 37, 24, 3, cream, '#dda083', '#f7be97');
  slab(g, x - 7, y - 20, 10, 20, 3, '#fff8ea', '#dbb4a1', '#e7caad');
  // The quilt lies exactly where a sleeper pulls it up.
  const [lower, dark, colour] = pinkish ? ['#7c4a78', '#a84e5a', '#ed887d'] : ['#2f7a78', '#34507a', '#5386ae'];
  slab(g, x + 7, y - 12, 21, 24, 3, lower, '#5d3763', '#6b3f6d');
  slab(g, x + 6, y - 14, 20, 22, 4, dark, dark, dark);
  slab(g, x + 6, y - 15, 19, 21, 2, colour, dark, dark);
  slab(g, x + 5, y - 16, 5, 21, 1, cream, '#dda083', '#eee2bc');
  for (const [a, b] of [[8, 6], [14, 11], [8, 16], [14, 2]]) {
    const X = x + 7 + a - b, Y = y - 15 + ((a + b) >> 1);
    box(g, X - 2, Y, 5, 1, cream);
    box(g, X, Y - 1, 1, 3, cream);
    box(g, X, Y, 1, 1, honey);
  }
}
const lampAt = (v) => at(582, v - 13);
function lamp(g, v) {
  const [x, y] = lampAt(v);
  disc(g, x, y, 6, 2, ink);
  line(g, x, y, x, y - 40, 3, ink);
  line(g, x, y - 1, x, y - 40, 1, honey);
  for (let i = 0; i < 13; i++) {
    const w = 5 + floor(i / 2);
    box(g, x - w, y - 50 + i, 2 * w + 1, 1, ink);
    box(g, x - w + 1, y - 50 + i, 2 * w - 1, 1, i === 0 || i === 12 ? brass : i % 4 ? '#ffc469' : '#ffe3a0');
  }
}
function palm(g, u, v, h) {
  const [x, y] = at(u, v), leaf = '#397c63', bright = '#62a86c';
  disc(g, x + 1, y + 1, 9, 3, '#22163655');
  for (let i = 0; i < 11; i++) {
    const w = 7 - floor(i / 4);
    box(g, x - w - 1, y - 11 + i, 2 * w + 3, 1, ink);
    box(g, x - w, y - 11 + i, 2 * w + 1, 1, i < 2 ? '#ffc38b' : i === 5 ? cream : '#e57f68');
  }
  box(g, x - 6, y - 12, 13, 2, '#4a2b3b');
  // Fronds arch out in pairs; the last ones catch the light.
  for (const [i, reach, lift] of [[0, 15, 4], [1, 13, 10], [2, 9, 16], [3, 4, 20]]) for (const side of [-1, 1]) {
    const top = y - 12 - h * 0.45 - lift * (h / 34);
    for (const [size, color] of [[4, ink], [2, i % 2 ? bright : leaf]])
      for (let k = 0; k < 1; k += 0.12) {
        const X = x + side * reach * k, Y = y - 12 + (top - y + 12) * sin(k * PI * 0.62);
        line(g, X, Y, x + side * reach * (k + 0.12), y - 12 + (top - y + 12) * sin((k + 0.12) * PI * 0.62), size, color);
      }
  }
}
// An aquarium against the back wall: an oak stand, water and a lid.
const reef = [630, north + 11], reefW = 45, reefH = 34;
function tank(g) {
  const [u, v] = reef;
  shade(g, u - 1, v - 10, reefW + 2, 11);
  block(g, u - 1, v - 10, reefW + 2, 11, reefH, '#8a5a6a', '#2c8696', '#22687c');
  for (const [paint, a, w] of [[front, u, reefW - 1], [flank, u + reefW, 9]]) {
    paint(g, a, v, 12, w, 11, '#8c4a45');
    paint(g, a, v, 12, w, 1, honey);
    paint(g, a, v, reefH - 2, w, 3, '#4b2c45');
    paint(g, a, v, reefH - 5, w, 1, '#cffff2');
    paint(g, a, v, 23, w, 8, '#25758a');
    paint(g, a, v, 15, w, 2, '#e9bd83');
  }
  for (const [i, h, color] of [[8, 6, pink], [11, 4, '#ff9d6c'], [30, 5, '#8d79cc'], [33, 7, pink]])
    box(g, ...at(u + i, v, 14 + h), 2, h, color);
}

function paintRoom(g, p) {
  const { depth, south, rows } = p;
  g.translate(-p.left, -p.top);
  for (const [a, b] of [[north, gate[0]], [gate[1], south]]) sheet(g, west, a, b, low);
  boards(g, depth);
  bridge(g);
  backWall(g);
  // A soft shadow ties the walls to the floor.
  for (const [h, color] of [[6, '#23173a33'], [3, '#23173a33']]) plate(g, west, north, width, h, color);
  rows.forEach((row) => coverings(g, row));
  portal(g);
  // A dark plate keeps the neon legible against any sky.
  const [sx, sy] = sign;
  stripe(g, sx - 5, sy - 6, 69, 23, ink);
  stripe(g, sx - 4, sy - 5, 67, 21, rose);
  stripe(g, sx - 3, sy - 4, 65, 19, '#2a1c42');
  lettering(g, sx, sy, 2, 1, (X, Y) => box(g, X - 1, Y - 1, 4, 4, ink));
  lettering(g, sx, sy, 2, 1, (X, Y) => {
    box(g, X, Y, 2, 2, pink);
    box(g, X, Y, 1, 1, '#fff2f4');
  });
  cord(g, ...at(west, north, tall - 3), width, 1);
  tank(g);
  palm(g, 684, north + 8, 34);
  for (const { v, first, active } of rows) {
    if (active) {
      if (first) bar(g, west + 3, north + 3, 44);
      else cart(g, 488, v - 16);
      shelf(g, 602, v, first);
      cabinet(g, 551, v, first);
      railway(g, 653, v);
      continue;
    }
    lamp(g, v);
    couch(g, v);
    futon(g, [602, v], true);
    futon(g, [653, v], false);
  }
}

// ---- What the back windows look out on ----

const paneTop = 46, paneH = 33;
function paintView(g, light) {
  const tone = (dusk, day, night) => blend(blend(dusk, day, clamp(light.day)), night, clamp(light.night));
  const flat = document.createElement('canvas');
  flat.width = width;
  flat.height = paneH;
  const c = flat.getContext('2d'), sky = c.createLinearGradient(0, 0, 0, paneH), roll = dice(209);
  sky.addColorStop(0, tone('#8a5fae', '#5aa9d6', '#161b4a'));
  sky.addColorStop(1, tone('#ffb27f', '#d9f2e6', '#5a3f86'));
  box(c, 0, 0, width, paneH, sky);
  const [bodies, edges, lamps] = [tone('#7c4b78', '#6d9db4', '#1f2352'), tone('#b86f86', '#a9cfd3', '#34397a'), tone('#ffc77d', '#c4e3e0', '#ffcf85')];
  for (let i = 0; i < 26; i++) box(c, roll(width), roll(12), 1, 1, tone('#ffd9d0', '#ffffff', '#cfd4ff'));
  for (let x = 0; x < width;) {
    const w = 9 + roll(13), y = 9 + roll(13);
    box(c, x, y, w, paneH, bodies);
    box(c, x, y, 1, paneH, edges);
    if (roll(3) === 0) box(c, x + (w >> 1), y - 4, 1, 4, bodies);
    for (let j = y + 3; j < paneH; j += 4) for (let i = x + 2; i < x + w - 2; i += 3) if (roll(5) < 2) box(c, i, j, 1, 2, lamps);
    x += w + roll(3);
  }
  // Pixel columns, stepping down with the wall.
  for (let i = 0; i < width; i += 2) g.drawImage(flat, i, 0, 2, paneH, i, i >> 1, 2, paneH);
  for (let k = 0; k < 6; k++) for (let j = 0; j < 10; j++)
    box(g, k * bay + 20 - j, ((k * bay + 20 - j) >> 1) + 4 + j * 2, 4, 2, '#f2fff824');
}

// ---- The building underneath ----

function paintStoreys(g, p, light) {
  const dim = 0.5 * clamp(light.night) + 0.2 * (1 - clamp(light.day)) * (1 - clamp(light.night));
  const awake = 0.3 + 0.45 * (1 - clamp(light.day));
  const face = (seed, base) => (c, w, h) => {
    const roll = dice(seed), tone = (color, k = 0) => blend(blend(color, '#14132a', k + base), '#14132a', dim);
    box(c, 0, 0, w, h, tone('#a2566a'));
    for (let y = 18; y < h; y += 5) {
      box(c, 0, y, w, 1, tone('#7c4059'));
      for (let x = (y % 2) * 5; x < w; x += 10) {
        box(c, x, y, 1, 5, tone('#7c4059'));
        if (!roll(8)) box(c, x + 1, y + 1, 9, 4, tone('#b96a75'));
      }
    }
    // Glazed cornice on corbels, and a pier under every second bay.
    box(c, 0, 0, w, 14, tone('#2f7f86'));
    for (let x = 2; x < w; x += 8) box(c, x, 4, 5, 6, tone('#4aa8a3'));
    box(c, 0, 1, w, 1, tone(honey));
    box(c, 0, 13, w, 3, tone('#e29a6a'));
    for (let x = 6; x < w; x += 16) box(c, x, 16, 6, 5, tone('#d08a62'));
    const n = max(2, round(w / 76)), span = w / n;
    for (let i = 0; i < n; i++) for (let y = 28; y < h; y += 46) {
      for (const k of [0.32, 0.68]) {
        const x = round((i + k) * span) - 10, lit = roll(100) < awake * 100, warm = roll(4);
        const [glow, deep] = [['#ffc777', '#e98d58'], ['#ff9fb4', '#c65c86'], ['#ffd993', '#eaa55c'], ['#8feedd', '#419f9f']][warm];
        const cut = lit ? 0.18 * (1 - dim) : 0;
        box(c, x - 2, y - 2, 24, 31, tone('#f0ae7c'));
        box(c, x - 1, y - 1, 22, 28, tone('#33264a'));
        box(c, x, y, 20, 26, lit ? blend(glow, '#3a2440', 0.12 + base + cut) : tone('#4f7f92'));
        if (lit) {
          box(c, x, y + 17, 20, 9, blend(deep, '#3a2440', 0.12 + base + cut));
          const kind = roll(3), dark = blend(deep, '#2c1a35', 0.6);
          if (kind === 0) for (const a of [0, 15]) box(c, x + a, y, 5, 26, dark);
          else if (kind === 1) {
            box(c, x + 6, y + 14, 8, 12, dark);
            disc(c, x + 10, y + 11, 4, 4, dark);
          } else {
            box(c, x + 9, y, 1, 7, dark);
            box(c, x + 6, y + 7, 7, 3, cream);
            box(c, x + 3, y + 20, 14, 2, dark);
          }
        } else for (let j = 0; j < 8; j++) box(c, x + 4 + j, y + 13 - j, 2, 1, tone('#a6d0cf'));
        box(c, x + 9, y, 1, 26, tone('#33264a'));
        box(c, x, y + 11, 20, 1, tone('#33264a'));
        box(c, x - 4, y + 29, 28, 3, tone('#e29a6a'));
        if (!roll(3)) for (let j = 0; j < 6; j++) disc(c, x + j * 4, y + 27 - (j % 2), 2, 2, tone(j % 3 ? '#4aa57b' : pink));
      }
    }
    for (let i = 0; i <= n; i++) {
      const x = min(w - 7, max(0, round(i * span) - 3));
      box(c, x, 14, 7, h, tone('#5b3552'));
      box(c, x + 1, 14, 4, h, tone('#c47a72'));
      box(c, x + 1, 14, 1, h, tone('#f0ae8c'));
      box(c, x - 1, 18, 9, 4, tone(honey));
    }
  };
  // Both faces reach the same level, so the building stands instead of hanging.
  const corner = p.depth / 2, bottom = corner + storeys;
  wall(g, 0, corner - width / 2, width, storeys + width / 2, 1, face(311, 0));
  wall(g, width, corner, p.depth, bottom, -1, face(877, 0.24));
  // Toward the street it sinks into the dark, and then into the city's haze.
  g.globalCompositeOperation = 'source-atop';
  const dusk = g.createLinearGradient(0, bottom - 170, 0, bottom - 30);
  dusk.addColorStop(0, '#1a163200');
  dusk.addColorStop(1, '#1a1632e6');
  box(g, 0, bottom - 170, width + p.depth, 172, dusk);
  g.globalCompositeOperation = 'destination-out';
  const fade = g.createLinearGradient(0, bottom - 60, 0, bottom);
  fade.addColorStop(0, '#0000');
  fade.addColorStop(1, '#000');
  box(g, 0, bottom - 60, width + p.depth, 62, fade);
}

// ---- In front of everyone ----

function edge(g, u, v, w, dir) {
  const [x, y] = at(u, v);
  stripe(g, x, y - rail, w, rail, '#8fece028', dir);
  stripe(g, x, y - rail - 1, w, 4, ink, dir);
  stripe(g, x, y - rail, w, 2, '#f0a869', dir);
  stripe(g, x, y - rail, w, 1, '#ffdca0', dir);
  stripe(g, x, y - 2, w, 3, ink, dir);
  const n = round(w / 38);
  for (let i = 0; i <= n; i++) {
    const a = min(w - 2, round((w * i) / n)), Y = y + floor((dir * a) / 2);
    box(g, x + a - 1, Y - rail - 2, 4, rail + 4, ink);
    box(g, x + a, Y - rail - 1, 2, rail + 1, '#b56a48');
    if (i === n) continue;
    for (let j = 0; j < 5; j++) box(g, x + a + 14 - j, Y + floor((dir * 12) / 2) - 5 - (4 - j) * -1 - 8, 2, 1, '#e9fffb70');
  }
}
// Flower boxes hang outside the glass, where nobody walks.
function flowers(g, x, y, w, dir, [leaf, bright, bloom]) {
  stripe(g, x, y - 4, w, 11, ink, dir);
  stripe(g, x + 1, y - 3, w - 2, 8, dir > 0 ? '#e07f64' : '#b45a5b', dir);
  stripe(g, x + 1, y - 3, w - 2, 1, '#ffc08e', dir);
  for (let i = 3; i < w - 2; i += 4) {
    const n = hash(x * 7 + i), X = x + i, Y = y - 4 + floor((dir * i) / 2) - floor(4 * n);
    disc(g, X, Y, 4, 3, ink);
    disc(g, X, Y, 3, 2, n < 0.5 ? leaf : bright);
    if (n > 0.6) box(g, X - 1, Y - 2, 3, 2, bloom);
    // Ivy lets itself down the wall.
    if (n > 0.75 || n < 0.15) for (let j = 0; j < 4 + 9 * n; j++) box(g, X + (j % 2), Y + 6 + j * 2, 2, 2, j % 3 ? leaf : bright);
  }
}
function paintFront(g, p, season) {
  const { south } = p, plants = leaves(season, { day: 1, night: 0 });
  g.translate(-p.left, -p.top);
  edge(g, west, south, width, 1);
  edge(g, east, south, p.depth, -1);
  cord(g, ...at(west, south, rail), width, 1);
  cord(g, ...at(east, south, rail), p.depth, -1);
  for (const u of [471, 547, 623]) flowers(g, ...at(u, south), 62, 1, plants);
  for (let v = south - 8; v > north + 40; v -= 76) flowers(g, ...at(east, v), 54, -1, plants);
  // The near side of the bridge.
  const [door] = chillDoor, span = west - door, [, b] = gate;
  front(g, door, b, 17, span, 17, '#9ff5ea2c');
  front(g, door, b, 18, span, 3, ink);
  front(g, door, b, 18, span, 1, honey);
  for (const u of [0, 15, span - 2]) box(g, ...at(door + u, b, 18), 2, 19, ink);
}

// ---- Every frame ----

const sign = at(522, north, 46);
// Once in a while the old tube stutters for half a second.
function neon(g, p) {
  if (p && p % 23 < 0.5 && floor(p * 18) % 3 === 0)
    lettering(g, ...sign, 2, 1, (X, Y) => box(g, X, Y, 2, 2, '#8c4a70'));
}
const strings = ['#ffd986', '#ff9fb9', '#8ff0dc'];
const hang = (i, dir) => floor((dir * i) / 2) + round(5 * sin(((i % 38) / 38) * PI));
function cord(g, x, y, w, dir) {
  for (let i = 0; i < w; i += 2) box(g, x + i, y + hang(i, dir), 2, 1, '#3b2540');
}
function bulbs(g, p, x, y, w, dir) {
  for (let i = 6, n = 0; i < w; i += 10, n++) {
    const resting = p && floor(p * 1.5 + hash(n + w) * 9) % 7 === 0;
    box(g, x + i, y + hang(i, dir) + 1, 2, 3, resting ? '#a76f62' : strings[n % 3]);
  }
}
function game(g, [u, v], first, p) {
  const step = floor(p * 3);
  if (first) {
    // A sunset, a road and one very small car.
    flank(g, u - 27, v + 5, 40, 18, 14, '#33285e');
    flank(g, u - 27, v + 5, 36, 18, 3, pink);
    flank(g, u - 27, v + 5, 33, 18, 2, honey);
    flank(g, u - 27, v + 5, 31, 18, 5, '#1f5661');
    for (let i = 0; i < 3; i++) flank(g, u - 27, v + 3 - ((step * 2 + i * 6) % 17), 28, 2, 1, mint);
    const [x, y] = at(u - 27, v - 4 + round(3 * sin(step * 0.6)), 29);
    box(g, x, y, 4, 2, '#ff765f');
    box(g, x + 1, y - 1, 2, 1, cream);
    return;
  }
  const z = cocktail;
  plate(g, u - 39, v - 11, 13, 15, '#101632', z);
  plate(g, u - 38, v - 10, 11, 13, '#1c4860', z);
  // Two paddles that never miss.
  const k = p * 0.7, swing = Math.abs(((k * 2) % 2) - 1), ball = Math.abs(((k * 1.37) % 2) - 1);
  box(g, ...at(u - 37 + round(7 * ball), v - 9, z), 3, 1, pink);
  box(g, ...at(u - 37 + round(7 * ball), v + 1, z), 3, 1, honey);
  box(g, ...at(u - 36 + round(7 * ball), v - 8 + round(8 * swing), z), 2, 1, cream);
}
function express(g, u, v, p, i) {
  const start = p * 13 + i * 40;
  for (let k = 3; k >= 0; k--) {
    const [a, b] = along(start - k * 5), [x, y] = at(u + a, v + b, 12);
    box(g, x - 2, y - 4, 6, 6, ink);
    box(g, x - 1, y - 3, 4, 3, k ? [teal, honey, teal][k - 1] : '#ff6c62');
    box(g, x - 1, y - 2, 4, 1, k ? cream : mint);
  }
}
function fish(g, p) {
  const [u, v] = reef;
  for (let i = 0; i < 6; i++) {
    const k = p * (0.18 + i * 0.03) + i * 1.9, swim = 21 + round(17 * sin(k)), right = Math.cos(k) > 0;
    const [x, y] = at(u + swim, v, 27 - ((i * 3) % 8) + round(sin(p + i)));
    box(g, x, y, 3, 2, [pink, honey, '#ff765f', cream][i % 4]);
    box(g, x + (right ? -1 : 3), y + (i % 2), 1, 1, cream);
  }
  // Weed sways; one string of bubbles.
  for (const i of [4, 18, 26, 40]) for (let j = 0; j < 5; j++)
    box(g, ...at(u + i + round(sin(p * 1.2 + j + i) * 0.7), v, 16 + j * 2), 1, 2, j % 2 ? '#7be0a0' : '#38a07c');
  for (let i = 0; i < 3; i++) box(g, ...at(u + 23, v, 16 + (floor(p * 6 + i * 5) % 14)), 1, 1, '#e8fffa');
}

const outside = (kind, p, t, weather) => (p ? strength(kind, t, weather) : 0);
export function chillRoom(g, count, p, frame) {
  const { light, weather = 'auto', t = p } = frame, spec = plan(count);
  const step = (k) => round(clamp(k) * 12) / 12, lit = { day: step(light.day), night: step(light.night) };
  const hours = `${lit.day}/${lit.night}`;
  g.drawImage(painted('chill storeys', `${spec.depth}/${hours}`, width + spec.depth, spec.depth / 2 + storeys,
    (c) => paintStoreys(c, spec, lit)), at(west, spec.south)[0], at(east, north)[1]);
  const [x, y] = at(west, north, paneTop);
  g.drawImage(painted('chill view', hours, width, paneH + width / 2 + 1, (c) => paintView(c, lit)), x, y);
  const rain = max(outside('rain', p, t, weather), outside('storm', p, t, weather)), snow = outside('snow', p, t, weather);
  for (let i = 0; i < 34 * max(rain, snow); i++) {
    const a = floor(hash(i + 31) * (width - 6)), k = (p * (snow ? 0.25 : 1.6) + hash(i)) % 1;
    box(g, x + a, y + (a >> 1) + floor(k * (paneH - 5)), snow ? 2 : 1, snow ? 2 : 5, snow ? cream : '#c4e6f2a0');
  }
  g.drawImage(painted('chill room', spec.depth, spec.w, spec.h, (c) => paintRoom(c, spec)), spec.left, spec.top);

  fish(g, p);
  bulbs(g, p, x, y - 1, width, 1);
  neon(g, p);
  spec.rows.forEach(({ v, first, active }, i) => {
    if (active) {
      const [a, b] = first ? at(west + 9, north + 14, 42) : at(501, v - 12, 31);
      steam(g, a, b, p + i, 2);
      game(g, [551, v], first, p);
      express(g, 653, v, p, i);
    }
  });
}

// Rings of light, stepped like the office's.
function pool(g, x, y, w, h, color, level) {
  g.globalAlpha = clamp(level) / 5;
  for (let i = 5; i; i--) disc(g, round(x), round(y), round((w * i) / 5), max(1, round((h * i) / 5)), color);
}
function lamps(g, spec, scale, level) {
  const put = (u, v, z, w, h, color, k) => {
    const [x, y] = at(u, v, z);
    pool(g, (x - spec.left) * scale, (y - spec.top) * scale, w * scale, h * scale, color, k * level);
  };
  put(552, north, 38, 62, 40, pink, 0.55);
  put(west + 12, chillDoor[1], 18, 46, 42, '#ffb765', 0.8);
  put(reef[0] + 22, reef[1], 22, 48, 36, '#5fe6d8', 0.8);
  for (const { v, first, active } of spec.rows) {
    if (active) {
      put(first ? west + 12 : 494, v - 6, 20, 44, 40, '#ffb765', 0.65);
      put(521, v - 2, first ? 32 : 26, 30, 28, first ? pink : mint, 0.55);
      put(602, v, 16, 46, 34, '#ffbd72', 0.4);
      put(645, v - 12, 10, 44, 28, '#ffcf8f', 0.35);
    } else {
      put(582, v - 13, 42, 30, 28, '#ffc070', 0.8);
      put(575, v + 6, 2, 88, 46, '#ffb060', 0.5);
      put(500, v + 6, 8, 40, 28, '#ff9d86', 0.25);
      put(660, v, 6, 34, 24, '#ffb98a', 0.25);
    }
  }
  g.globalAlpha = 1;
}
export function chillFront(g, count, p, frame) {
  const { light, season = 'summer', weather = 'auto', t = p } = frame, spec = plan(count), { south, depth } = spec;
  g.drawImage(painted('chill front', `${depth}/${season}`, spec.w, spec.h, (c) => paintFront(c, spec, season)), spec.left, spec.top);
  const [wx, wy] = at(west, south), [ex, ey] = at(east, south);
  bulbs(g, p, wx, wy - rail, width, 1);
  bulbs(g, p, ex, ey - rail, depth, -1);
  const snow = min(3, snowDepth(t, weather));
  if (snow) {
    stripe(g, wx, wy - rail - snow, width, snow, '#effaff');
    stripe(g, ex, ey - rail - snow, depth, snow, '#dcebf8', -1);
    stripe(g, ...at(west, north, tall + snow), width, snow, '#effaff');
  }

  // The hour colors the room and its people together; lamps lift it back out.
  const { tint, lamps: need } = mood(light.hour), color = tint.map((k) => round(k / 5) * 5), level = round(need * 12) / 12;
  const gloom = clamp(2.2 * (1 - (tint[0] + tint[1] + tint[2]) / 765));
  if (gloom < 0.02) return;
  // Lamplight over the bridge, on whatever is there but not on the gap below.
  g.save();
  g.globalCompositeOperation = 'source-atop';
  const [bx, by] = at(west - 12, chillDoor[1] + 4, 20);
  pool(g, bx, by, 34, 34, '#ffc98a', 0.4 * level);
  g.restore();
  const w = Math.ceil(spec.w / 2), h = Math.ceil((spec.h - storeys) / 2), key = `${depth}/${color}/${level}`;
  g.save();
  // Only what is solid: neither the open gap nor the storeys, which keep their own light.
  g.beginPath();
  for (const [x, y] of [at(west, north, tall), at(east, north, tall), at(east, north, -10), at(east, south, -10), at(west, south, -10), at(west, south), at(west, north)]) g.lineTo(x, y);
  g.closePath();
  g.clip();
  g.imageSmoothingEnabled = false;
  g.globalCompositeOperation = 'multiply';
  g.drawImage(painted('chill tint', key, w, h, (c) => {
    box(c, 0, 0, w, h, `rgb(${color})`);
    c.globalCompositeOperation = 'lighter';
    lamps(c, spec, 0.5, max(0.3, level));
  }), spec.left, spec.top, w * 2, h * 2);
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = 0.3 * gloom;
  g.drawImage(painted('chill glow', `${depth}/${level}`, w, h, (c) => {
    c.globalCompositeOperation = 'lighter';
    lamps(c, spec, 0.5, max(0.3, level));
  }), spec.left, spec.top, w * 2, h * 2);
  g.restore();
}
