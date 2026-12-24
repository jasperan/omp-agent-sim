import { box, line, disc, slab, stripe } from './workbench.js';
import { strength } from './atmosphere.js';
import { blend, clamp, hash } from './city-art.js';
import { catBox, construction, story } from './stories.js';

const ink = '#281e3d', gold = '#ffc76e', paper = '#fff4da', jade = '#59c799';
const { round, floor, sin, cos } = Math;
const rainbows = ['#ff887a', '#ffbf78', '#ffe8a6', '#76e5bb', '#869fe8', '#ad85d0'];
const birds = [4, 8, 11, 14];

// The rooftop's rare sights, seen small through the office windows.
function sights(g, roofs, t, light, { weather = 'auto', now = Date.now() }) {
  const foul = clamp(Math.max(...['rain', 'storm', 'snow', 'fog'].map((kind) => strength(kind, t, weather) || 0)));
  const sky = { light, foul };
  // A tower rises out of the roofs over several weeks of the calendar.
  const done = construction(now),
    x = 352,
    base = roofs.reduce((y, [a, b, w]) => (a < x + 14 && a + w > x ? Math.min(y, b) : y), 96),
    levels = Math.max(1, round(done * 7)),
    top = base - levels * 4;
  const body = light.day > 0.6 ? '#4f7690' : light.night > 0.6 ? '#29234f' : '#5a3a62';
  box(g, x, top, 14, base - top, body);
  box(g, x, top, 2, base - top, light.day > 0.6 ? '#9cc0ce' : '#8d5b80');
  // The newest storeys are still open frames.
  for (let y = top + 2; y < base; y += 6) for (let i = 4; i < 13; i += 5)
    box(g, x + i, y, 2, 3, done < 1 && y < top + 10 ? '#d98d68' : light.day > 0.6 ? '#86acbc' : '#d9a274');
  if (done < 1) {
    box(g, x + 17, top - 9, 1, base - top + 9, '#b97a62');
    box(g, x + 4, top - 9, 20, 1, '#b97a62');
    box(g, x + 6, top - 8, 1, 3 + round(sin(t * 0.3)), ink);
  }
  const pass = story('satellite', t, sky);
  if (pass !== null) box(g, round(70 + 375 * pass), round(14 + 30 * (pass - 0.5) ** 2), 2, 1, paper);
  const drift = story('balloon', t, sky);
  if (drift !== null) {
    const a = round(60 + 390 * drift), b = round(36 - 12 * sin(drift * Math.PI));
    disc(g, a, b, 6, 7, '#e2654f');
    disc(g, a, b, 3, 7, gold);
    disc(g, a, b, 1, 7, '#e2654f');
    box(g, a - 2, b + 9, 5, 3, '#7a4a3c');
  }
  const birdsong = story('flock', t, sky);
  if (birdsong !== null) for (let i = -3; i <= 3; i++) {
    const a = round(450 - 400 * birdsong + Math.abs(i) * 7), b = round(30 + i * 3 + 2 * sin(t + i));
    box(g, a, b, 3, 1, ink);
    box(g, a + (sin(t * 7 + i) > 0 ? 0 : 1), b - 1, 1, 1, ink);
  }
  if (story('meteors', t, sky) !== null && t % 2.8 < 0.8) {
    const k = t % 2.8 / 0.8, n = floor(t / 2.8);
    const a = round(110 + 300 * hash(n) - 30 * k), b = round(9 + 14 * hash(n + 91) + 12 * k);
    line(g, a, b, a + 12, b - 5, 1, '#fff8d892');
    box(g, a, b, 2, 2, paper);
  }
}

export function skylineLife(g, roofs, t, light, shower, opts = {}) {
  for (let i = 0; i < roofs.length; i++) {
    const [x, y, w] = roofs[i];
    if (y > 75 || Math.abs(x - 199) < 14) continue;
    const u = x + 3 + 4 * (i % Math.max(1, floor((w - 4) / 4)));
    const on = (floor(t / (7 + i % 16)) + i * 5) % 4;
    box(g, u, y + 4, 2, 2, on ? (light.day > 0.6 ? '#9cbed4' : '#654674') : '#ffdf9a');
  }
  sights(g, roofs, t, light, opts);
  for (const i of birds) {
    const [x, y] = roofs[i];
    const flutter = (t + i * 2) % 46;
    const lift = flutter < 5 ? round(16 * sin(flutter * 0.63)) : 0;
    const a = x + 6 + (lift ? round(sin(flutter * 1.26) * 12) : 0);
    box(g, a, y - 2 - lift, 4, 2, '#473f66');
    box(g, a + 2, y - (t % 4 > 3.5 ? 2 : 4) - lift, 2, 2, '#ece6ef');
    if (lift) line(g, a + 1, y - 1 - lift, a - 2, y - lift + round(3 * sin(t * 17)), 1, ink);
  }
  for (let i = 0; i < 10; i++) {
    const x = (floor((14 + i % 4) * t) + i * 157) % 359;
    box(g, i % 2 ? 80 + x : 437 - x, 88 + (i % 2) * 2, 4, 1, i % 2 ? '#f49a81' : '#fff49e');
  }
  if (t % 167 < 28) {
    const x = floor(72 + t % 167 * 14), y = 33 - floor(t % 167 / 2);
    box(g, x - 29, y + 1, 23, 1, '#fff0ed58');
    line(g, x - 4, y - 3, x + 1, y + 2, 2, paper);
    box(g, x - 6, y, 13, 2, paper);
    if (t % 1.4 < 0.3) box(g, x - 7, y, 2, 2, '#ff6850');
  }
  const wash = t % 778;
  if (wash > 321 && wash < 384) {
    const y = round(95 - 56 * sin((wash - 321) * 0.05));
    for (const x of [259, 280]) box(g, x, 0, 1, y, ink);
    box(g, 257, y, 26, 4, '#362c54');
    box(g, 258, y, 24, 1, gold);
    box(g, 265, y - 8, 6, 8, '#38768b');
    disc(g, 268, y - 10, 4, 4, gold);
    line(g, 270, y - 7, 276, y - 13 + round(sin(t * 3) * 5), 2, paper);
  }
  if (light.night && t % 491 < 1.6) {
    const x = round(356 - (t % 491) * 60), y = round(10 + (t % 491) * 20);
    line(g, x, y, x + 21, y - 7, 1, '#fff8d892');
    box(g, x, y, 2, 2, paper);
  }
  if (shower) {
    g.globalAlpha = shower * 0.7;
    for (let i = 0; i < rainbows.length; i++) for (let x = -67; x < 68; x++) {
      box(g, 328 + x, round(20 + i * 2 + x * x / 94), 1, 3, rainbows[i]);
    }
    g.globalAlpha = 1;
  }
}

// ---- How residents live through the seasons ----

const sill = (x) => 60 + floor(Math.abs(x - 334) / 2);
const windowTop = (x) => 14 + floor(Math.abs(x - 334) / 2);

function pot(g, x, y, color = '#c56c50') {
  box(g, x - 4, y - 6, 9, 7, ink);
  box(g, x - 3, y - 5, 7, 5, color);
  box(g, x - 3, y - 5, 7, 1, '#eba077');
}
function seedlings(g, x, t, wind) {
  const y = sill(x);
  pot(g, x, y);
  const lean = round(sin(t * 1.4 + x) * (0.4 + 2 * wind));
  line(g, x, y - 6, x + lean, y - 11, 1, '#3f8b62');
  box(g, x + lean - 3, y - 12, 3, 2, '#83cf7e');
  box(g, x + lean + 1, y - 13, 3, 2, '#a5df85');
}
function bouquet(g, x, y, t) {
  box(g, x - 4, y - 9, 9, 10, ink);
  box(g, x - 3, y - 8, 7, 8, '#6fb7b4');
  box(g, x - 2, y - 8, 1, 7, '#c4ece0');
  for (const [u, v, color] of [[-6, -15, '#ffb0ba'], [0, -19, paper], [6, -15, '#ffd078'], [-2, -13, '#f27d79'], [4, -11, '#ffb0ba']]) {
    line(g, x, y - 8, x + u, y + v + 2, 1, '#3f8b62');
    const sway = round(0.7 * sin(t + u));
    disc(g, x + u + sway, y + v, 3, 2, ink);
    disc(g, x + u + sway, y + v, 2, 2, color);
    box(g, x + u + sway, y + v, 1, 1, '#c9793f');
  }
}
// A pedestal fan sweeps from side to side; its grille narrows as it turns.
function fan(g, x, y, t, fast, tall = 34) {
  disc(g, x, y, 9, 3, '#3b1d3355');
  disc(g, x, y - 1, 7, 2, ink);
  box(g, x - 1, y - tall + 6, 3, tall - 7, ink);
  box(g, x, y - tall + 6, 1, tall - 8, '#9fc9c4');
  const turn = sin(t * 0.7), w = 11 - round(Math.abs(turn) * 4), cx = x + round(turn * 4), cy = y - tall;
  disc(g, cx, cy, w + 1, 12, ink);
  disc(g, cx, cy, w, 11, '#88bdb6');
  disc(g, cx, cy, w - 1, 10, '#355a66');
  for (let i = 0; i < 3; i++) {
    const a = t * (fast ? 17 : 11) + i * Math.PI * 2 / 3;
    line(g, cx, cy, cx + round((w - 3) * cos(a)), cy + round(7 * sin(a)), 3, '#d9f0dd');
  }
  disc(g, cx, cy, 2, 2, '#ef7d63');
  // Ribbons show which way the air is going.
  for (const v of [-3, 4]) for (let i = 0; i < 9; i++)
    box(g, cx + round(turn * 3) + i, cy + v + round(1.5 * sin(t * 9 + i * 0.8)), 1, 1, v < 0 ? '#ff9b85' : gold);
}
function icedCoffee(g, x, y) {
  box(g, x - 4, y - 11, 8, 12, ink);
  box(g, x - 3, y - 10, 6, 10, '#c98d62');
  box(g, x - 3, y - 10, 6, 3, '#f2d6ae');
  box(g, x - 2, y - 7, 2, 2, '#e9faf6');
  box(g, x + 1, y - 5, 2, 2, '#e9faf6');
  box(g, x - 3, y - 10, 1, 10, '#ffffff66');
  line(g, x + 1, y - 10, x + 3, y - 15, 1, '#ff7f6f');
}
function hotDrink(g, x, y, t, color) {
  box(g, x - 4, y - 7, 9, 8, ink);
  box(g, x - 3, y - 6, 7, 6, color);
  box(g, x - 3, y - 6, 7, 1, '#6a3f3d');
  box(g, x + 5, y - 5, 2, 4, ink);
  for (let i = 0; i < 3; i++) {
    const k = (t * 0.45 + i / 3) % 1;
    box(g, x + round(2 * sin(t * 1.6 + i * 2)), y - 9 - round(k * 13), 2, 2, k < 0.5 ? '#fff6e299' : '#fff6e244');
  }
}
function pumpkin(g, x, y, r = 8) {
  disc(g, x, y, r + 2, 3, '#3b1d3355');
  disc(g, x, y - r + 2, r, r - 2, ink);
  disc(g, x, y - r + 2, r - 1, r - 3, '#ee8f45');
  for (const u of [-3, 0, 3]) box(g, x + u, y - 2 * r + 6, 1, 2 * r - 8, '#bd5b37');
  box(g, x - r + 3, y - r - 1, 2, 2, '#ffc887');
  box(g, x, y - 2 * r + 2, 2, 4, '#4f8a60');
}
// A tartan throw over the arm of the round sofa.
function throwBlanket(g, colors) {
  const [field, band, bright] = colors;
  for (let i = 0; i < 19; i++) {
    const x = 150 + i, y = 196 + round((i - 9) ** 2 / 26);
    box(g, x, y - 1, 1, 28, ink);
    box(g, x, y, 1, 25, i % 7 === 3 ? bright : field);
    for (const v of [5, 14, 22]) box(g, x, y + v, 1, 3, i % 7 === 3 ? paper : band);
    if (i % 3 === 0) box(g, x, y + 25, 1, 3, bright);
  }
}
// Thick knitted eiderdowns across the two beds.
function bedding(g, winter) {
  for (const [x, y, field, knot] of [[80, 253, '#c65b58', '#ffd9b4'], [50, 268, '#3f7f86', '#d8eee0']]) {
    const h = winter ? 7 : 3;
    slab(g, x + 11, y - 15 - h, 15, 23, h + 1, ink, ink, ink);
    slab(g, x + 11, y - 16 - h, 14, 22, h, field, blend(field, ink, 0.25), blend(field, ink, 0.4));
    for (let i = 1; i < 4; i++) stripe(g, x + 11 - i * 5, y - 15 - h + floor(i * 2.5), 13, 1, knot);
    if (winter) for (let i = 0; i < 3; i++) stripe(g, x + 13 + i * 4, y - 14 - h + i * 2, 18, 1, blend(field, '#ffffff', 0.25), -1);
  }
}
function curtain(g, x, dir, t, wind, color) {
  const top = windowTop(x) - 1, shade = blend(color, ink, 0.3), gust = 1 + 9 * wind;
  // The server room's lintel stands in front of the last one.
  const drop = x > 708 ? 264 - ((x - 708) >> 1) - top : 46;
  for (let j = 0; j < drop; j++) {
    const k = j / 46, out = round(k * k * gust * (0.65 + 0.5 * sin(t * (1.2 + 2 * wind) - j * 0.09 + x)));
    const w = 8 + round(k * 2);
    const a = dir > 0 ? x : x - w - out;
    box(g, a, top + j, w + out, 1, color);
    box(g, a + 2 + (out >> 1), top + j, 1, 1, shade);
    box(g, a + 6 + (out >> 1), top + j, 1, 1, shade);
    box(g, dir > 0 ? a + w + out - 1 : a, top + j, 1, 1, j > 42 ? gold : shade);
  }
  box(g, x - (dir > 0 ? 2 : 11), top - 2, 13, 2, '#7c4b46');
}
// One raised sash. The gap underneath is open night air.
function openSash(g, x, w, t, wind) {
  const dir = x < 334 ? -1 : 1, top = 14 + floor(Math.abs(x - 334) / 2);
  stripe(g, x, top + 1, w, 21, '#c9efed2b', dir);
  stripe(g, x, top + 21, w, 4, ink, dir);
  stripe(g, x, top + 21, w, 2, '#6d9ca0', dir);
  stripe(g, x, top + 41, w, 2, '#ffe3a9', dir);
  // Paper tag on the latch.
  const sway = round(sin(t * 3) * (1 + 3 * wind)), u = x + (w >> 1), v = top + 25 + floor(dir * w / 4);
  line(g, u, v, u + sway, v + 6, 1, paper);
  box(g, u + sway - 1, v + 6, 4, 6, '#ff9580');
}
const panes = [[48, 53, -1], [159, 50, -1], [258, 28, -1], [493, 60, 1], [597, 158, 1]];
function condensation(g, t) {
  for (const [start, w, dir] of panes) for (let i = 1; i < w; i += 2) {
    const x = start + i, bottom = windowTop(start) + floor(dir * i / 2) + 43, h = hash(x);
    const rise = 4 + floor(5 * h) + (i % 60 < 8 || i % 60 > 50 ? 6 : 0);
    box(g, x, bottom - rise, 2, rise, '#dcecf344');
    if (h > 0.6) box(g, x, bottom - rise - 2, 1, 1, '#eef8fb77');
    if (h > 0.93) {
      const k = (t * 0.035 + h * 40) % 1;
      box(g, x, bottom - 26 + round(k * 24), 1, 3, '#f0fbff99');
    }
  }
}
function umbrellas(g, t) {
  const x = 271, y = 116;
  disc(g, x, y, 8, 3, '#3b1d3355');
  for (const [u, color] of [[-3, '#de6b5a'], [1, '#69c3a7'], [4, gold]]) {
    line(g, x + u, y - 4, x + u + 2, y - 24, 3, ink);
    line(g, x + u, y - 5, x + u + 2, y - 21, 2, color);
    box(g, x + u + 1, y - 26, 3, 2, '#8d5547');
  }
  box(g, x - 6, y - 12, 13, 13, ink);
  box(g, x - 5, y - 11, 11, 11, '#4b7480');
  box(g, x - 5, y - 11, 11, 1, '#9cc9c4');
  if (t % 4 < 0.4) box(g, x + 8, y - 8 + round(t % 4 * 20), 1, 2, '#bfe0ea');
}
function cardboard(g, { x, y }) {
  disc(g, x, y + 1, 19, 6, '#3b1d3355');
  slab(g, x, y - 17, 19, 17, 11, ink, ink, ink);
  slab(g, x, y - 16, 18, 16, 9, '#6d4238', '#d79a62', '#b97a4e');
  for (const [a, b, c, d] of [[-16, -9, -24, -5], [17, -8, 25, -5], [1, 0, 7, 7]]) line(g, x + a, y + b, x + c, y + d, 4, '#e8b479');
  stripe(g, x - 11, y - 1, 7, 2, '#8a5540');
  box(g, x + 8, y - 3, 4, 5, '#c0604d');
}
function amber(g, dark) {
  if (dark < 0.1) return;
  g.save();
  g.globalAlpha = 0.5 * dark;
  for (const [x, y, r] of [[128, 196, 96], [420, 168, 120], [600, 236, 110]]) {
    const halo = g.createRadialGradient(x, y, 6, x, y, r);
    halo.addColorStop(0, '#ff9b3f4d');
    halo.addColorStop(1, '#ff9b3f00');
    box(g, x - r, y - r, 2 * r, 2 * r, halo);
  }
  g.restore();
}
const linen = { spring: '#f5c3b4', summer: '#bfe3d2', autumn: '#d98a4e', winter: '#a34a52' };
function household(g, t, season, snow, { weather = 'auto', light, time = t }) {
  const of = (kind) => clamp(strength(kind, time, weather) || 0);
  const wet = Math.max(of('rain'), of('storm')), heat = of('heat');
  const wind = Math.max(of('wind'), 0.5 * of('storm'));
  const mild = season === 'spring' || season === 'summer' || heat > 0.3;
  const open = (mild || wind > 0.4) && wet < 0.3 && !snow;
  const cold = season === 'winter' || snow > 0;
  if (cold) condensation(g, t);
  if (open) {
    openSash(g, 60, 40, t, wind);
    openSash(g, 642, 50, t, wind);
  }
  const breeze = wind + (open ? 0.14 : 0);
  for (const [x, dir] of [[50, 1], [208, -1], [258, 1], [745, -1]]) curtain(g, x, dir, t, breeze, linen[season]);
  if (season === 'spring') {
    for (const x of [72, 86, 653]) seedlings(g, x, t, breeze);
    bouquet(g, 635, 208, t);
  }
  if (season === 'summer' || heat > 0.3) {
    fan(g, 357, 102, t, heat > 0.3, 28);
    if (heat > 0.3) fan(g, 645, 213, t + 2, true, 20);
    icedCoffee(g, 152, 175);
    icedCoffee(g, 631, 206);
  } else if (season === 'autumn') {
    pumpkin(g, 358, 103);
    pumpkin(g, 372, 106, 6);
    pumpkin(g, 636, 209, 6);
    throwBlanket(g, ['#a34a43', '#4f6d6a', '#e8a854']);
    bedding(g, false);
    amber(g, light ? 1 - light.day : 0.5);
  } else if (cold) {
    hotDrink(g, 152, 175, t, '#e06a5b');
    hotDrink(g, 634, 207, t + 1, '#73bfa8');
    throwBlanket(g, ['#466f87', '#d9675c', '#f3dcb6']);
    bedding(g, true);
  }
  if (wet > 0.2) umbrellas(g, t);
}

const foliage = { spring: '#ffb1b2', summer: '#a2df6f', autumn: '#ff974d', winter: '#e9fcff' };
const garland = [84, 146, 202, 270, 335, 395, 460, 531, 601];
// `opts` is what the studio renders with, plus `time`, the clock the weather keeps.
export function indoor(g, t, season, snow, opts = {}) {
  household(g, t, season, snow, opts);
  const parcel = catBox(t);
  if (parcel) cardboard(g, parcel);
  if (season === 'winter' || snow) for (const x of garland) {
    const y = 8 + Math.abs(x - 334) / 2;
    if (season === 'winter') {
      disc(g, x, floor(y) + 10, 4, 5, ink);
      disc(g, x, floor(y) + 10, 3, 4, x % 2 ? gold : '#f6655e');
      box(g, x - 2, floor(y) + 8, 2, 2, paper);
    }
    if (snow) stripe(g, x - 11, floor(y) + (x < 334 ? 51 : 40) - snow, 22, snow, '#effaff', x < 334 ? -1 : 1);
  }
  if (season === 'spring' || season === 'autumn') for (let i = 0; i < 12; i++) {
    const v = (t * (4 + i % 3) + i * 17) % 88;
    const x = round(72 + i * 58 + 12 * sin(v / 8 + i));
    const y = round(8 + Math.abs(x - 334) / 2 + v);
    if (v < 64 || i % 2) box(g, x, y, 2 + round(sin(v)), 2, foliage[season]);
  }
  // The visiting owl stays just long enough to survey the room.
  if ((t + 333) % 7283 < 57) {
    disc(g, 508, 131, 9, 12, ink);
    disc(g, 508, 131, 8, 11, '#b16656');
    for (const x of [504, 512]) {
      box(g, x - 2, 117, 4, 6, ink);
      disc(g, x, 127, 4, 5, paper);
      disc(g, x, 127, 2, t % 3 > 2.8 ? 1 : 3, ink);
    }
    box(g, 507, 131, 3, 3, gold);
  }
  const lap = (t + 124) % 5983;
  if (lap < 28) {
    const x = 321 + round(300 * sin(lap * Math.PI / 28)), y = 197 + round((x - 321) / 2);
    disc(g, x, y, 12, 4, '#391d3d55');
    box(g, x - 9, y - 15, 18, 14, ink);
    box(g, x - 8, y - 14, 16, 11, paper);
    box(g, x - 6, y - 12, 12, 5, ink);
    for (const i of [-4, 2]) box(g, x + i, y - 11, 2, 3, jade);
    box(g, x - 5, y - 20, 10, 5, '#d99159');
    box(g, x, y - 20, 2, 4, gold);
  }
  const gust = (t + 267) % 4351;
  if (gust < 16) {
    const x = 117 + floor(gust * 36), y = round(110 + 4 * gust + sin(gust) * 28);
    line(g, x - 8, y - 5, x + 5, y, 2, paper);
    line(g, x - 8, y + 4, x + 5, y, 2, '#a3c6eb');
    box(g, x - 5, y - 2, 8, 3, paper);
  }
}
