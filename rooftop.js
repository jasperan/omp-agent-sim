// The building under the office: a roof terrace behind the walls and a brick
// facade below the floor. Room coordinates, so both stay glued to the stage.
import { box, disc, line, slab, stripe } from './workbench.js';
import { floorWidth, project } from './campus.js';
import { blend, clamp, dice, hash, ink, leaves, letter, painted, sink, wall } from './city-art.js';
import { story } from './stories.js';

const { floor, round, sin, cos, PI } = Math;
const coral = '#f0705f',
  mint = '#76dcb8',
  gold = '#ffc76e',
  paper = '#fff0cf';
// The terrace reaches this far behind both back walls.
const terrace = 120,
  top = -140,
  right = 966;
const at = (u, v) => project([u, v]).map(round);
const [signX, signY] = at(92, -92),
  [tankX, tankY] = at(20, -92),
  [mastX, mastY] = at(-105, 62),
  mastTop = mastY - 64;
const coolers = [at(335, -92), at(378, -92)];
const words = [...'AFTER HOURS'];

// ---- Facade, painted flat ----

function pane(g, x, y, w, h, pal, roll, lit, open) {
  box(g, x - 3, y - 3, w + 6, h + 6, pal.trim);
  box(g, x - 1, y - 1, w + 2, h + 2, pal.metalDark);
  if (lit) {
    // Dimmer than the office: these are other people's evenings.
    const glow = blend(pal.lamp, pal.brick, 0.3),
      shade = blend(glow, '#2f1d33', 0.66);
    box(g, x, y, w, h, glow);
    box(g, x, y, w, 8, blend(glow, '#ffe2ac', 0.28));
    box(g, x, y + h - 9, w, 9, blend(glow, shade, 0.4));
    switch (roll(6)) {
      case 0: // blinds
        for (let j = 0; j < h - 8; j += 3) box(g, x, y + j, w, 1, shade);
        break;
      case 1: // a late reader under a lamp
        line(g, x + 18, y, x + 18, y + 9, 1, shade);
        box(g, x + 14, y + 9, 9, 3, paper);
        disc(g, x + 9, y + 18, 4, 4, shade);
        box(g, x + 4, y + 22, 11, h - 22, shade);
        box(g, x + 14, y + 23, 7, 5, paper);
        break;
      case 2: // bookshelf
        for (let j = 0; j < 3; j++) {
          box(g, x + 3, y + 13 + j * 8, w - 6, 1, shade);
          for (let i = 0; i < 5; i++) box(g, x + 4 + i * 3, y + 7 + j * 8, 2, 6, [coral, shade, mint][roll(3)]);
        }
        break;
      case 3: // ferns
        box(g, x + 9, y + h - 9, 9, 8, shade);
        for (let i = -2; i <= 2; i++) line(g, x + 13, y + h - 9, x + 13 + i * 4, y + 13 + Math.abs(i) * 3, 2, '#4f8866');
        break;
      case 4: // curtains
        for (const u of [0, w - 8]) {
          box(g, x + u, y, 8, h, '#a25f5b');
          for (let i = 1; i < 8; i += 3) box(g, x + u + i, y, 1, h, '#7c4550');
        }
        break;
      default: // desk and monitor
        box(g, x + 3, y + 25, w - 6, 2, shade);
        box(g, x + 8, y + 15, 12, 8, shade);
        box(g, x + 9, y + 16, 10, 6, mint);
        box(g, x + 13, y + 23, 2, 2, shade);
    }
  } else {
    box(g, x, y, w, h, pal.glass);
    for (let i = 0; i < 9; i++) box(g, x + 4 + i, y + 15 - i, 2, 1, pal.gleam);
    if (roll(2)) box(g, x, y, w, 6 + roll(12), blend(pal.glass, pal.trim, 0.45));
  }
  box(g, x + (w >> 1) - 1, y, 2, h, pal.metalDark);
  if (open) {
    // The lower sash is up.
    box(g, x, y + 15, w, 3, pal.metalLight);
    box(g, x, y + 18, w, 2, pal.metalDark);
  } else box(g, x, y + (h >> 1), w, 2, pal.metalDark);
  box(g, x - 5, y + h + 3, w + 10, 4, pal.trim);
  box(g, x - 5, y + h + 3, w + 10, 1, pal.metalLight);
}
function bricks(g, w, h, pal, roll, front) {
  const [body, light, seam] = front
    ? [pal.brick, pal.brickLight, pal.mortar]
    : [pal.side, pal.sideLight, pal.sideMortar];
  box(g, 0, 0, w, h, body);
  for (let y = 22, row = 0; y < h; y += 6, row++) {
    box(g, 0, y, w, 1, seam);
    for (let x = row % 2 ? 6 : 0; x < w; x += 12) {
      if (roll(9) === 0) box(g, x + 1, y + 1, 11, 5, light);
      box(g, x, y, 1, 6, seam);
    }
  }
  // Cornice under the floor slab, with a rain gutter along its lip.
  box(g, 0, 0, w, 22, seam);
  box(g, 0, 12, w, 3, pal.metal);
  box(g, 0, 12, w, 1, pal.metalLight);
  box(g, 0, 15, w, 2, pal.metalDark);
  for (let x = 4; x < w; x += 16) box(g, x, 17, 6, 5, pal.trim);
}
function pipe(g, x, y, w, h, body, light, dark) {
  box(g, x, y, w, h, dark);
  if (h > w) {
    box(g, x + 1, y, w - 2, h, body);
    box(g, x + 1, y, 1, h, light);
    for (let j = y + 8; j < y + h; j += 34) box(g, x - 1, j, w + 2, 3, dark);
  } else {
    box(g, x, y + 1, w, h - 2, body);
    box(g, x, y + 1, w, 1, light);
    for (let i = x + 12; i < x + w; i += 44) box(g, i, y - 1, 3, h + 2, dark);
  }
}
// The wall under the office stays quieter than the people on top of it.
const fade = (g, w, h, { pal, light }) => sink(g, w, h, pal.mist, 40, 260, 0.4 + 0.42 * light.night);
const floors = (h) => Array.from({ length: Math.max(0, Math.ceil((h - 34) / 66)) }, (_, i) => 34 + i * 66);
function front(g, w, h, scene) {
  const { pal, season, light, depth, open } = scene,
    roll = dice(417);
  bricks(g, w, h, pal, roll, true);
  for (const y of floors(h)) {
    box(g, 0, y + 50, w, 3, pal.trim);
    for (let x = 22; x < w - 26; x += 46) {
      // Fixed appetites: a passing hour changes the light, not the furniture.
      const lit = roll(100) < 12 + pal.awake * 68;
      pane(g, x, y, 26, 34, pal, dice(roll(9999)), lit, open && roll(3) === 0);
      if (depth) box(g, x - 5, y + 37 - depth, 36, depth + 1, pal.snow);
      if (!roll(5)) {
        // Window box air conditioner.
        box(g, x + 2, y + 24, 22, 13, pal.metalDark);
        box(g, x + 3, y + 24, 20, 11, pal.metal);
        for (let i = 0; i < 4; i++) box(g, x + 5, y + 26 + i * 2, 16, 1, pal.metalDark);
        if (depth) box(g, x + 2, y + 24 - depth, 22, depth, pal.snow);
      }
    }
  }
  for (const x of [128, 436]) pipe(g, x, 16, 5, h, pal.metal, pal.metalLight, pal.metalDark);
  // Fire escape: a landing on every floor and alternating flights between them.
  let flip = false;
  for (const y of floors(h)) {
    const a = 288,
      b = y + 42;
    for (let i = 0; i <= 12; i++) {
      const x = flip ? a + 84 - i * 6 : a + 12 + i * 6;
      box(g, x, b + 2 + i * 5, 8, 2, pal.metalLight);
      box(g, x, b + 4 + i * 5, 8, 1, pal.metalDark);
      if (i % 2) box(g, x + 3, b - 12 + i * 5, 1, 14, pal.metalDark);
    }
    box(g, a, b, 104, 3, pal.metalDark);
    box(g, a, b, 104, 1, pal.metalLight);
    for (let x = a; x <= a + 102; x += 6) box(g, x, b - 15, 1, 15, pal.metalDark);
    box(g, a, b - 16, 104, 2, pal.metal);
    line(g, a + 8, b + 3, a, b + 15, 2, pal.metalDark);
    line(g, a + 96, b + 3, a + 103, b + 15, 2, pal.metalDark);
    if (depth) box(g, a, b - depth, 104, depth, pal.snow);
    flip = !flip;
  }
  // Maintenance ladder from the gutter to the first landing.
  for (const x of [404, 416]) box(g, x, 6, 2, 126, pal.metalLight);
  for (let y = 12; y < 130; y += 7) box(g, 404, y, 14, 1, pal.metalLight);
  // A creeper has claimed the sunny corner.
  const [leaf, bright, bloom] = leaves(season, light);
  for (let i = 0; i < 210; i++) {
    const x = roll(104),
      y = 20 + roll(Math.max(12, 128 - x - ((x * 7) % 23)));
    if (season === 'winter' && i % 3) box(g, x, y, 4, 1, pal.oakDark);
    else {
      box(g, x, y, 4, 3, leaf);
      box(g, x, y, 2, 1, bright);
      if (season === 'spring' && i % 6 === 0) box(g, x + 1, y, 2, 2, bloom);
    }
  }
  if (depth) box(g, 0, 12 - depth, w, depth + 1, pal.snow);
}
function flank(g, w, h, scene) {
  const { pal, depth, open } = scene,
    roll = dice(228);
  bricks(g, w, h, pal, roll, false);
  // Counted from the annex, so windows keep their place as the floor extends.
  for (const y of floors(h)) {
    box(g, 0, y + 50, w, 3, pal.trim);
    for (let x = w - 60; x > 6; x -= 50) {
      pane(g, x, y, 26, 34, pal, dice(roll(9999)), roll(100) < 8 + pal.awake * 62, open && roll(3) === 0);
      if (depth) box(g, x - 5, y + 37 - depth, 36, depth + 1, pal.snow);
    }
  }
  const x = w - 116;
  for (const [y, color] of [[28, pal.metal], [86, blend(coral, pal.side, 0.45)], [94, blend(mint, pal.side, 0.5)]])
    pipe(g, x, y, w - x, 6, color, blend(color, '#ffffff', 0.25), pal.metalDark);
  pipe(g, x, 28, 6, 200, pal.metal, pal.metalLight, pal.metalDark);
  pipe(g, x + 14, 86, 6, h, blend(coral, pal.side, 0.45), pal.metalLight, pal.metalDark);
  pipe(g, x + 24, 94, 6, h, blend(mint, pal.side, 0.5), pal.metalLight, pal.metalDark);
  if (depth) box(g, 0, 12 - depth, w, depth + 1, pal.snow);
}
// The machine wing under the server room: ribbed steel, vents and coolant.
function machine(g, w, h, { pal, depth }, lit) {
  const body = lit ? blend(pal.metal, pal.metalDark, 0.45) : pal.metalDark,
    rib = blend(body, '#0b0d1d', 0.3),
    shine = blend(body, pal.metalLight, 0.3);
  box(g, 0, 0, w, h, body);
  for (let x = 0; x < w; x += 10) {
    box(g, x, 0, 1, h, shine);
    box(g, x + 8, 0, 2, h, rib);
  }
  for (let y = 60; y < h; y += 78) {
    box(g, 0, y, w, 3, rib);
    box(g, 0, y - 1, w, 1, shine);
    for (let x = 18; x < w - 24; x += 56) {
      box(g, x - 2, y + 14, 30, 24, rib);
      for (let j = 0; j < 5; j++) box(g, x, y + 16 + j * 4, 26, 2, shine);
    }
  }
  if (lit) {
    for (const [y, color] of [[28, pal.metal], [86, blend(coral, pal.side, 0.45)], [94, blend(mint, pal.side, 0.5)]])
      pipe(g, 0, y, 54, 6, color, blend(color, '#ffffff', 0.25), pal.metalDark);
    box(g, 50, 22, 24, 84, rib);
    box(g, 52, 24, 20, 80, pal.metal);
    box(g, 56, 30, 12, 8, '#16243c');
    box(g, 58, 32, 3, 2, mint);
    box(g, 63, 32, 3, 2, gold);
  }
  if (depth) box(g, 0, 12 - depth, w, depth, pal.snow);
}

// ---- Terrace ----

function crate(g, u, v, w, d, h, colors, depth, pal) {
  const [x, y] = at(u, v);
  slab(g, x, y - h, w, d, h, ...colors);
  if (depth) slab(g, x, y - h - depth, w, d, depth, pal.snow, blend(pal.snow, pal.metal, 0.3), blend(pal.snow, pal.metal, 0.45));
  return [x, y - h];
}
function railing(g, x, y, w, dir, pal, depth) {
  stripe(g, x, y - 8, w, 9, pal.trim, dir);
  stripe(g, x, y - 9, w, 2, depth ? pal.snow : pal.deckLight, dir);
  for (let i = 2; i < w; i += 20) box(g, x + i, y + floor((dir * i) / 2) - 23, 2, 15, pal.metalDark);
  stripe(g, x, y - 23, w, 1, pal.metalLight, dir);
  stripe(g, x, y - 16, w, 1, pal.metal, dir);
}
function greenhouse(g, { pal, light, depth }) {
  const [x, y] = at(-112, 82),
    u = 44,
    v = 86,
    tall = 30,
    rise = 14,
    lamp = light.night > 0.5 ? '#e9b063' : '#a9d8c0',
    end = blend(pal.gleam, lamp, 0.34),
    long = blend(pal.glass, lamp, 0.3),
    roof = blend(pal.gleam, lamp, 0.16),
    bar = pal.metalLight,
    a = x - v,
    b = y + v / 2 - tall,
    X = a + u,
    Y = b + u / 2;
  slab(g, x, y - 2, u, v, 2, pal.metalDark, pal.oak, pal.oakDark);
  for (let i = 0; i < u; i++) {
    const h = tall + round(rise * (1 - Math.abs(i - u / 2) / (u / 2)));
    box(g, a + i, y + v / 2 + (i >> 1) - h, 1, h, end);
  }
  stripe(g, X, Y, v, tall, long, -1);
  // Tomatoes on canes, seen through the glass.
  for (let i = 0; i < 8; i++) {
    const m = i < 2 ? a + 11 + i * 20 : X + 8 + (i - 2) * 14,
      n = i < 2 ? b + tall + 3 + i * 10 : Y + tall - 7 - (i - 2) * 7,
      leaf = blend('#3f8263', i < 2 ? end : long, 0.25);
    box(g, m, n - 20, 1, 20, blend(pal.oak, long, 0.3));
    disc(g, m, n - 7, 5, 7, leaf);
    disc(g, m + 1, n - 15, 3, 4, blend('#6aae7d', long, 0.25));
    box(g, m - 3, n - 7, 2, 2, coral);
    box(g, m + 2, n - 11, 2, 2, i % 2 ? coral : gold);
  }
  for (let j = 0; j <= u / 2; j++) stripe(g, a + j, b - round((j * 3) / 22), v, 2, depth ? pal.snow : blend(roof, bar, 0.25), -1);
  for (let j = 0; j <= rise + u / 4; j++) stripe(g, X - round(j * 0.88), Y - j, v, 2, depth && j > 25 - depth * 5 ? pal.snow : roof, -1);
  for (let k = 0; k <= v; k += 14) {
    const m = X + Math.min(k, v - 1),
      n = Y - k / 2;
    box(g, m, n, 1, tall, bar);
    line(g, m, n, m - 22, n - 25, 1, bar);
  }
  for (const i of [0, 14, 29, u - 1]) {
    const h = tall + round(rise * (1 - Math.abs(i - u / 2) / (u / 2)));
    box(g, a + i, y + v / 2 + (i >> 1) - h, 1, h, bar);
  }
  line(g, a, b, a + 22, b - 3, 1, bar);
  line(g, a + 22, b - 3, X, Y, 1, bar);
  stripe(g, a + 22, b - 3, v, 1, bar, -1);
  stripe(g, X, Y, v, 1, bar, -1);
  stripe(g, a, b + 14, u, 1, bar);
  stripe(g, X, Y + 14, v, 1, bar, -1);
}
function tank(g, { pal, depth }) {
  const x = tankX,
    y = tankY;
  for (const [u, v] of [[-14, 0], [0, -7], [14, 0], [0, 7]]) {
    line(g, x + u, y + v, x + u * 0.9, y + v - 26, 3, pal.metalDark);
    box(g, x + u - 1, y + v - 24, 1, 24, pal.metal);
  }
  line(g, x - 13, y - 4, x + 13, y - 18, 1, pal.metal);
  line(g, x + 13, y - 4, x - 13, y - 18, 1, pal.metal);
  disc(g, x, y - 24, 19, 7, pal.oakDark);
  box(g, x - 19, y - 48, 39, 24, pal.oakDark);
  for (let i = -18; i < 19; i += 4) box(g, x + i, y - 48, 3, 24 + round(6 * Math.sqrt(1 - (i * i) / 380)), i < 6 ? pal.oak : blend(pal.oak, pal.oakDark, 0.5));
  for (const j of [-43, -30]) box(g, x - 19, y + j, 39, 1, pal.metalDark);
  for (let i = 0; i < 12; i++) disc(g, x, y - 48 - i, 21 - round(i * 1.7), Math.max(1, 7 - round(i * 0.6)), i % 3 ? pal.metal : pal.metalLight);
  if (depth) for (let i = 4; i < 12; i++) disc(g, x, y - 48 - i - depth, 20 - round(i * 1.7), Math.max(1, 7 - round(i * 0.6)), pal.snow);
}
function sign(g, { pal, light, depth }) {
  const width = 206;
  for (let i = 0; i <= width; i += 34) {
    const x = signX + i,
      y = signY + floor(i / 2);
    box(g, x, y - 50, 2, 50, pal.metalDark);
    box(g, x, y - 50, 1, 50, pal.metal);
    if (i < width - 4) line(g, x, y - 2, x + 34, y - 4, 1, pal.metalDark);
    line(g, x, y, x + 10, y - 21, 1, pal.metalDark);
  }
  stripe(g, signX - 2, signY - 51, width + 6, 2, pal.metal);
  stripe(g, signX - 2, signY - 22, width + 6, 2, pal.metal);
  if (depth) stripe(g, signX - 2, signY - 51 - depth, width + 6, depth, pal.snow);
  const lit = clamp(1 - light.day * 1.2);
  for (let i = 0; i < words.length; i++) if (words[i] !== ' ') sentence(g, i, lit, pal);
}
const place = (i) => i * 19 - (i > 5 ? 9 : 0);
function sentence(g, i, lit, pal) {
  const x = signX + 4 + place(i),
    y = signY - 46 + floor(place(i) / 2) + 2,
    tube = i < 5 ? gold : coral;
  letter(g, words[i], x + 1, y + 1, 3, blend(tube, '#3a2036', 0.72), 1);
  letter(g, words[i], x, y, 3, blend(blend(tube, paper, 0.12), tube, lit), 1);
}
function antennas(g, { pal, depth }) {
  // Stairwell with a door that never quite closes.
  const metal = [pal.deckLight, pal.brick, pal.side];
  const [x, y] = crate(g, -114, -18, 34, 42, 32, metal, depth, pal);
  stripe(g, x - 33, y + 28, 14, 24, pal.metalDark);
  stripe(g, x - 31, y + 30, 11, 23, pal.metal);
  box(g, x - 22, y + 46, 2, 2, gold);
  // Mushroom vents.
  for (const [u, v] of [[-98, -76], [62, -104], [-70, -98]]) {
    const [a, b] = at(u, v);
    box(g, a - 3, b - 9, 7, 10, pal.metalDark);
    disc(g, a, b - 10, 7, 3, pal.metal);
    disc(g, a, b - 11, 5, 2, depth ? pal.snow : pal.metalLight);
  }
  // Dish and lattice mast.
  const [u, v] = at(-94, 40);
  line(g, u, v, u, v - 18, 3, pal.metalDark);
  line(g, u - 5, v + 2, u, v - 6, 1, pal.metal);
  disc(g, u, v - 24, 8, 10, pal.metalDark);
  disc(g, u + 1, v - 24, 7, 9, pal.metalLight);
  disc(g, u + 2, v - 24, 5, 7, pal.metal);
  line(g, u + 2, v - 24, u + 12, v - 28, 1, pal.metalDark);
  box(g, u + 11, v - 30, 3, 3, coral);
  for (const d of [-1, 1]) line(g, mastX + d * 6, mastY, mastX + d, mastTop + 6, 1, pal.metalLight);
  for (let i = 0; i < 9; i++) {
    const w = 6 - floor(i * 0.6);
    line(g, mastX - w, mastY - i * 6, mastX + w, mastY - i * 6 - 5, 1, pal.metal);
  }
  for (const [j, w] of [[2, 6], [8, 10], [14, 8]]) box(g, mastX - w, mastTop + j, w * 2 + 1, 1, pal.metalLight);
}
const beds = (depth) => Array.from({ length: Math.ceil((depth - 250) / 74) }, (_, i) => 246 + i * 74);
function garden(g, scene) {
  const { pal, season, light, depth, floorDepth, heat } = scene;
  const bench = [pal.oak, pal.oakDark, blend(pal.oakDark, ink, 0.3)];
  // Picnic corner: table, two benches and whatever the weather allows on top.
  crate(g, -114, 190, 7, 36, 6, bench, depth, pal);
  const [x, y] = crate(g, -100, 188, 18, 40, 13, bench, depth, pal);
  if (season === 'summer' || heat) {
    line(g, x - 11, y + 14, x - 11, y - 30, 2, paper);
    for (let j = 0; j < 12; j++) {
      const w = round(25 * Math.sqrt(1 - ((11 - j) / 12) ** 2));
      for (let i = 0; i < 5; i++) {
        const a = round(((i * 2) / 5 - 1) * w),
          b = round((((i + 1) * 2) / 5 - 1) * w);
        box(g, x - 10 + a, y - 40 + j, b - a, j === 11 ? 1 + (i % 2) : 1, blend(i % 2 ? paper : coral, pal.brick, 0.2));
      }
    }
    for (const [u, v] of [[-14, 14], [2, 8], [-24, 20]]) {
      box(g, x + u, y + v - 6, 4, 7, '#a8dfdc');
      box(g, x + u, y + v - 3, 4, 4, '#a55f45');
      box(g, x + u + 2, y + v - 9, 1, 4, coral);
    }
    slab(g, x - 4, y + 13, 8, 8, 0, coral);
  }
  if (season === 'autumn') for (const [u, v] of [[-104, 232], [-96, 238]]) pumpkin(g, ...at(u, v), pal, light);
  for (const v of beds(floorDepth)) {
    const [a, b] = crate(g, -114, v, 26, 54, 11, [pal.soil, pal.oak, pal.oakDark], 0, pal);
    if (depth) slab(g, a, b - depth + 1, 26, 54, depth, pal.snow, pal.snow, pal.snow);
    if (season === 'spring') for (let i = 0; i < 9; i++) slab(g, a - 8 - 5 * i + (i % 3) * 9, b + 6 + i * 2 + (i % 3) * 4, 5, 5, 2, pal.oak, pal.oakDark, pal.oakDark);
  }
  // Season's litter on the pavers.
  const [leaf, bright, bloom] = leaves(season, light);
  if (season !== 'summer' && season !== 'winter')
    for (let i = 0; i < 70; i++) {
      const [a, b] = at(-118 + floor(hash(i) * 110), -60 + floor(hash(i + 400) * (floorDepth + 50)));
      box(g, a, b, 3, 1, season === 'spring' ? bloom : i % 2 ? leaf : bright);
    }
  if (depth) {
    // One set of footprints: out to the beds and back.
    for (let i = 0; i < (floorDepth - 60) / 9; i++) {
      const [a, b] = at(-82 + (i % 2) * 5 + round(3 * sin(i * 0.7)), 44 + i * 9);
      box(g, a, b, 4, 2, blend(pal.snow, pal.deck, 0.55));
      box(g, a - 2, b + 2, 2, 1, blend(pal.snow, pal.deck, 0.4));
    }
  }
}
function pumpkin(g, x, y, pal, light) {
  const k = light ? 0.4 * clamp(light.night) : 0;
  const skin = blend('#e8843f', ink, k),
    rib = blend('#b75637', ink, k);
  disc(g, x, y - 5, 8, 6, blend('#6a3436', ink, k));
  disc(g, x, y - 5, 7, 5, skin);
  for (const u of [-4, 0, 4]) box(g, x + u, y - 9, 1, 8, rib);
  box(g, x - 5, y - 8, 2, 2, blend('#ffb765', ink, k));
  box(g, x, y - 13, 2, 3, '#4c7a55');
}

function paint(g, scene) {
  const { pal, depth, floorDepth, left, bottom } = scene;
  g.translate(-left, -top);
  const [x, y] = at(-terrace, -terrace),
    w = floorWidth + terrace,
    d = floorDepth + terrace,
    tint = depth ? blend(pal.deck, pal.snow, 0.2 * depth) : pal.deck;
  slab(g, x, y, w, d, 0, tint);
  const seam = depth ? blend(pal.deckLine, tint, 0.2 * depth) : pal.deckLine;
  for (let v = -terrace; v < floorDepth; v += 24) stripe(g, ...at(-terrace, v), terrace, 1, seam);
  for (let v = -terrace; v < 0; v += 24) stripe(g, ...at(0, v), floorWidth, 1, seam);
  for (let u = -terrace; u < 0; u += 24) stripe(g, x + u + terrace - d, y + (u + terrace + d) / 2, d, 1, seam, -1);
  for (let u = 0; u < floorWidth; u += 24) stripe(g, x + u, y + (u + d - floorDepth + terrace) / 2, terrace, 1, seam, -1);
  railing(g, x, y, w, 1, pal, depth);
  railing(g, x - d, y + d / 2, d, -1, pal, depth);
  antennas(g, scene);
  tank(g, scene);
  sign(g, scene);
  for (const [a, b] of coolers) {
    slab(g, a, b - 26, 34, 28, 26, pal.metalDark, pal.metalDark, pal.metalDark);
    slab(g, a, b - 27, 33, 27, 24, pal.metalLight, pal.metal, pal.metalDark);
    disc(g, a + 3, b - 12, 15, 7, pal.metalDark);
    for (let i = 0; i < 4; i++) stripe(g, a - 24, b - 9 + i * 4, 28, 2, pal.metalDark);
  }
  greenhouse(g, scene);
  garden(g, scene);

  const south = floorDepth - floorWidth; // Down-left distance between the front corner and the origin.
  const height = (from) => Math.max(2, bottom - from);
  const westY = 74 + (floorDepth - terrace) / 2,
    frontX = 334 - south,
    frontY = 74 + (floorWidth + floorDepth) / 2;
  wall(g, 334 - terrace - floorDepth, westY, w, height(westY), 1, (c, a, b) => { front(c, a, b, scene); fade(c, a, b, scene); });
  wall(g, frontX, frontY, floorDepth - 72, height(frontY - floorDepth / 2), -1, (c, a, b) => { flank(c, a, b, scene); fade(c, a, b, scene); });
  wall(g, 694, 326, 108, height(326), 1, (c, a, b) => { machine(c, a, b, scene, true); fade(c, a, b, scene); });
  wall(g, 802, 380, 140, height(310), -1, (c, a, b) => { machine(c, a, b, scene, false); fade(c, a, b, scene); });
  railing(g, 334 - terrace - floorDepth, westY, terrace, 1, pal, depth);
}

// ---- What moves ----

function person(g, x, y, dir, coat, hat, arm) {
  box(g, x - 4, y - 8, 3, 8, '#2b2a45');
  box(g, x + 1, y - 8, 3, 8, '#2b2a45');
  box(g, x - 6, y - 20, 12, 13, ink);
  box(g, x - 5, y - 19, 10, 11, coat);
  disc(g, x, y - 26, 7, 6, ink);
  disc(g, x, y - 26, 6, 5, '#dfa27c');
  box(g, x + dir * 2, y - 27, 2, 2, ink);
  box(g, x - 7, y - 33, 14, 4, hat);
  box(g, x - (dir > 0 ? 6 : 10), y - 30, 16, 2, hat);
  line(g, x + dir * 4, y - 16, x + dir * 12, y - 14 - arm, 3, coat);
}
function plants(g, scene) {
  const { season, light, floorDepth, t, sky, depth } = scene,
    [leaf, bright, bloom] = leaves(season, light),
    gust = 0.6 + 4.5 * sky.wind;
  for (const v of beds(floorDepth)) {
    const [x, y] = at(-114, v);
    for (let i = 0; i < 14; i++) {
      const u = 5 + (i % 3) * 7,
        w = 5 + floor(i / 3) * 11,
        a = x + u - w,
        b = y - 11 + ((u + w) >> 1),
        tall = season === 'spring' ? 5 + (i % 3) : season === 'winter' ? 6 : 9 + ((i * 5) % 7);
      if (b < g.top || a < g.left - 10) continue;
      const lean = round(sin(t * (1.1 + 2 * sky.wind) + i * 0.8 + v) * gust);
      line(g, a, b, a + lean, b - tall, 1, leaf);
      if (season === 'winter' && i % 2) continue;
      box(g, a + lean - 3, b - tall, 6, 3, leaf);
      box(g, a + lean - 2, b - tall - 2, 4, 3, bright);
      if (depth) box(g, a + lean - 2, b - tall - 3, 4, 1, scene.pal.snow);
      else if (i % 3 === 0) box(g, a + lean - 1, b - tall - 3, 2, 2, bloom);
    }
  }
}
function cable(g, x, y, X, Y, sag, sway, color) {
  const n = Math.ceil(Math.abs(X - x) / 3),
    thick = Math.max(1, Math.ceil((Math.abs(Y - y) + Math.abs(sag)) / n));
  for (let i = 0; i < n; i++) {
    const k = i / n;
    box(g, round(x + (X - x) * k), round(y + (Y - y) * k + 4 * k * (1 - k) * (sag + sway * sin(k * 9))), 3, thick, color);
  }
}
function moving(g, scene) {
  const { pal, t, sky, light, season, floorDepth, depth } = scene,
    dark = clamp(1 - light.day * 1.2);
  const spin = t * (sky.heat > 0.4 ? 13 : 5);
  for (const [a, b] of coolers) {
    for (let i = 0; i < 3; i++) {
      const angle = spin + (i * 2 * PI) / 3;
      line(g, a + 3, b - 12, a + 3 + round(12 * cos(angle)), b - 12 + round(5 * sin(angle)), 2, pal.metalLight);
    }
    disc(g, a + 3, b - 12, 2, 1, pal.metalDark);
  }
  // Guy wires and the aerial lead hum in the wind.
  const sway = 5 * sky.wind * sin(t * 2.2);
  cable(g, mastX, mastTop + 4, tankX - 18, tankY - 46, 15, sway, pal.metalDark);
  cable(g, tankX + 19, tankY - 46, signX, signY - 50, 7, sway, pal.metalDark);
  if (t % 3 < 1.2) {
    box(g, mastX - 1, mastTop - 1, 3, 3, coral);
    if (dark) g.glow(mastX, mastTop, 10, 10, '#ff705f77');
  }
  // Warm bulbs across the garden once the light goes.
  if (dark > 0.2) {
    const [x, y] = at(-90, 176),
      n = floor((floorDepth - 176) / 14);
    for (let i = 0; i < n; i++) {
      const a = x - i * 14,
        b = y - 36 + i * 7 + round(5 * sin(((i % 6) / 6) * PI) + sway * 0.4 * sin(i));
      box(g, a - 13, b - 2, 14, 1, pal.metalDark);
      box(g, a, b - 1, 2, 3, i % 3 ? '#ffd58c' : season === 'winter' ? coral : gold);
      if (i % 3 === 1) g.glow(a, b, 15, 12, '#ffbf6a38');
    }
    g.globalAlpha = dark;
    g.glow(signX + 52, signY - 10, 74, 42, '#ffbf6a40');
    g.glow(signX + 150, signY + 38, 74, 42, '#f0705f48');
    // The old H sulks for a moment now and then.
    if (t % 37 < 0.35 || (t % 37 > 0.6 && t % 37 < 0.8)) sentence(g, 6, 0, pal);
    g.globalAlpha = 1;
  }
  // Kitchen steam finds its way out through the roof.
  const [vx, vy] = at(62, -104);
  for (let i = 0; i < 3; i++) {
    const k = (t * 0.24 + i / 3) % 1;
    g.globalAlpha = 0.22 * (1 - k);
    disc(g, vx + round(k * (5 + 26 * sky.wind) + 2 * sin(t + i)), vy - 15 - round(k * 26), 3 + round(k * 4), 2 + round(k * 3), pal.metalLight);
  }
  g.globalAlpha = 1;
  if (depth && sky.wind > 0.3) {
    const [x, y] = at(40, -118);
    for (let i = 0; i < 7; i++) box(g, x + round((t * 40 + i * 57) % 380), y + round(((t * 40 + i * 57) % 380) / 2) - 10 - (i % 3), 4, 1, pal.snow);
  }
}
function wet(g, { pal, t, sky, light, floorDepth }) {
  const falling = Math.max(sky.rain, sky.storm);
  g.globalAlpha = 0.5 * falling;
  // Shine and puddles on the pavers, broken by rings.
  for (let i = 0; i < 24; i++) {
    const [x, y] = i % 2 ? at(-112 + floor(hash(i) * 40), -90 + i * 17) : at(i * 17, -114 + floor(hash(i) * 34));
    box(g, x, y, 1 + (i % 3), 9, i % 5 ? pal.gleam : '#d99a6a');
  }
  for (const [u, v, w] of [[-82, 172, 13], [-80, 322, 16], [230, -112, 13], [-60, -98, 11]]) {
    if (v > floorDepth) continue;
    const [x, y] = at(u, v);
    disc(g, x, y, w, 5, pal.gleam);
    disc(g, x - 2, y, w - 5, 3, blend(pal.gleam, pal.sky, 0.5));
    const k = (t * 1.3 + hash(u)) % 1,
      r = round(k * (w - 3));
    box(g, x - r, y, 2, 1, '#cfe3ee');
    box(g, x + r, y, 2, 1, '#cfe3ee');
    box(g, x - (r >> 1), y - 1 - (r >> 2), r, 1, '#cfe3ee');
  }
  g.globalAlpha = 0.75 * falling;
  // The gutter overflows at its joints.
  const x = 334 - terrace - floorDepth,
    y = 74 + (floorDepth - terrace) / 2;
  for (let i = 0; i < 26; i++) {
    const u = 9 + i * 21,
      k = (t * (0.8 + hash(i) * 0.5) + hash(i + 60)) % 1;
    box(g, x + u, y + (u >> 1) + 16, 2, 2, '#c5dceb');
    box(g, x + u, y + (u >> 1) + 18 + round(k * k * 150), 1, 5, '#b8d2e6');
  }
  const X = 334 + floorWidth - floorDepth,
    Y = 74 + (floorWidth + floorDepth) / 2;
  for (let i = 0; i < 12; i++) {
    const u = 12 + i * 22,
      k = (t * (0.8 + hash(i + 9) * 0.5) + hash(i + 30)) % 1;
    if (u < floorDepth - 72) box(g, X + u, Y - (u >> 1) + 18 + round(k * k * 150), 1, 5, '#a9c4dc');
  }
  g.globalAlpha = 1;
}
function visitors(g, { t, light, sky, pal }) {
  const now = { light, foul: sky.foul };
  const tending = story('gardener', t, now);
  if (tending !== null) {
    const step = floor(tending * 5),
      k = clamp((tending * 5 - step) * 4),
      stops = [170, 262, 300, 284, 246, 170];
    const v = stops[step] + (stops[step + 1] - stops[step]) * k,
      [x, y] = at(-74, v),
      busy = k === 1,
      dir = busy || stops[step + 1] > stops[step] ? -1 : 1;
    person(g, x, y - (busy ? 0 : floor(t * 6) % 2), dir, '#568b74', '#e2b878', busy ? round(2 * sin(t * 3)) : 2);
    // A tin watering can, tipped over the bed.
    box(g, x + dir * 16 - 4, y - 18, 8, 7, pal.metalLight);
    if (busy) for (let i = 0; i < 4; i++) box(g, x + dir * (20 + i), y - 13 + (floor(t * 20 + i * 4) % 12), 1, 2, '#bfe2ec');
  }
  const mending = story('repair', t, now);
  if (mending !== null) {
    const climb = clamp(Math.min(mending, 1 - mending) * 8),
      y = mastY - round(30 * climb);
    for (const u of [8, 16]) line(g, mastX + u + 3, mastY + 4, mastX + u - 5, mastY - 50, 1, gold);
    for (let i = 0; i < 9; i++) box(g, mastX + 11 - floor(i * 0.9), mastY - i * 6, 8, 1, gold);
    person(g, mastX + 14, y, -1, '#c06f4e', gold, climb === 1 ? 6 + round(3 * sin(t * 6)) : 2);
    if (climb === 1 && t % 6 < 1.4)
      for (let i = 0; i < 4; i++) {
        const k = (t * 2.4 + i / 4) % 1;
        box(g, mastX + round((i - 1.5) * 7 * k), y - 22 + round(18 * k * k), 1, 2, '#fff0a8');
      }
  }
}
export function drawBuilding(g, scene) {
  const { bounds, key, pal, light, sky } = scene,
    { floorDepth } = scene;
  const left = 334 - terrace - floorDepth - 8,
    bottom = bounds.height + scene.drop;
  scene.left = left;
  scene.bottom = bottom;
  const art = painted('building', `${key}/${floorDepth}/${scene.open}/${scene.heat}/${bottom}`, right - left, bottom - top, (c) => paint(c, scene));
  g.image(art, left, top);
  plants(g, scene);
  visitors(g, scene);
  moving(g, scene);
  if (sky.wet) wet(g, scene);
  // Moonlight finds the polished edges.
  const moonlit = light.night * (1 - sky.foul);
  if (moonlit > 0.1) {
    g.globalAlpha = moonlit * 0.55;
    box(g, tankX + 11, tankY - 43, 1, 15, '#c9ccff');
    box(g, tankX + 4, tankY - 54, 5, 1, '#c9ccff');
    const [x, y] = at(-80, 322);
    disc(g, x, y, 12, 4, '#6f7bc0');
    disc(g, x + 1, y, 4, 2, '#f3ecd6');
    g.globalAlpha = 1;
  }
  if (sky.heat && !sky.still) {
    // Air shivers above the warm pavers.
    g.globalAlpha = 0.16 * sky.heat;
    for (let i = 0; i < 16; i++) {
      const [x, y] = i % 2 ? at(-104 + (i % 5) * 8, -60 + i * 25) : at(i * 24, -100);
      for (let j = 0; j < 5; j++) box(g, x + round(3 * sin(scene.t * 2.6 + i + j * 0.9)), y - 12 - j * 4, 7, 1, '#ffe6b8');
    }
    g.globalAlpha = 1;
  }
}

// ---- Foreground: the lower roof next door ----

const nextW = 260;
function paintNext(g, nextH, { pal, depth, season, light }) {
  const front = blend(pal.near, '#0d0f22', 0.35),
    side = blend(pal.nearSide, '#0d0f22', 0.35),
    y = 34;
  for (const [x, v, dir, color] of [[0, y + 60, 1, front], [130, y + 125, -1, side]])
    wall(g, x, v, 130, nextH - 60, dir, (c, w, h) => {
      box(c, 0, 0, w, h, color);
      box(c, 0, 4, w, 2, blend(color, pal.trim, 0.6));
      const roll = dice(w + dir * 5);
      for (let j = 26; j < h; j += 44)
        for (let i = 14; i < w - 20; i += 38) pane(c, i, j, 18, 24, pal, dice(roll(999)), roll(100) < 30, false);
    });
  slab(g, 130, y, 130, 120, 0, front);
  slab(g, 130, y + 4, 122, 112, 0, depth ? blend(pal.deck, pal.snow, 0.2 * depth) : blend(pal.deck, '#0d0f22', 0.25));
  railing(g, 130, y, 128, 1, pal, depth);
  railing(g, 12, y + 59, 118, -1, pal, depth);
  slab(g, 160, y + 8, 40, 30, 20, pal.metal, pal.metalDark, blend(pal.metalDark, '#0d0f22', 0.3));
  if (depth) slab(g, 160, y + 8 - depth, 40, 30, depth, pal.snow, pal.snow, pal.snow);
  const [leaf, bright] = leaves(season, light);
  for (const [a, b] of [[62, 60], [84, 50], [226, 70]]) {
    box(g, a - 5, y + b - 10, 11, 10, pal.oakDark);
    if (season === 'winter') line(g, a, y + b - 10, a + 3, y + b - 22, 1, pal.oak);
    else {
      disc(g, a, y + b - 16, 8, 7, leaf);
      disc(g, a - 2, y + b - 19, 5, 3, bright);
    }
  }
  for (const [a, b] of [[60, 78], [148, 120]]) line(g, a, y + b, a, y + b - 32, 2, pal.metalLight);
}
export function drawForeground(g, scene) {
  const x = 846,
    y = 412,
    nextH = 100 + scene.drop + Math.max(0, scene.bounds.height - y),
    art = painted('next door', `${scene.key}/${nextH}`, nextW, nextH, (c) => paintNext(c, nextH, scene));
  g.image(art, x, y);
  const { pal, t, sky } = scene;
  if (sky.wet) return;
  cable(g, x + 60, y + 81, x + 148, y + 123, 3, 0, pal.metalLight);
  for (let i = 0; i < 5; i++) {
    const a = x + 68 + i * 15,
      b = y + 87 + i * 7,
      tone = blend([paper, '#6aa6a8', coral, gold, '#8f86c0'][i], pal.near, 0.4);
    for (let j = 0; j < 13; j++) box(g, a + round((j / 13) * sin(t * 2.3 + i) * (1 + 7 * sky.wind)), b + j, 10, 1, tone);
  }
}
