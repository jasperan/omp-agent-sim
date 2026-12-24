// Weather behind the window frames, and the things that live in the room.
import { r, oval, glow, roofs, seats } from './studio.js';
import { box, disc, stripe, slab } from './workbench.js';
import { catBox } from './stories.js';

const ink = '#201c37',
  plum = '#382641',
  edge = '#e88d59',
  gold = '#ffc170',
  cream = '#ffe5a0';

// Viewer time, not the watcher clock. Cross-fade through peach skies twice a day.
const hours = { dawn: 6, day: 12, dusk: 18, night: 23 };
function fade(t, start, end) {
  const x = Math.min(1, Math.max(0, (t - start) / (end - start)));
  return x * x * (3 - 2 * x);
}
export function lighting(mode = 'local', date = new Date()) {
  const h = hours[mode] ?? date.getHours() + date.getMinutes() / 60;
  const day = fade(h, 6, 8) - fade(h, 16, 18);
  const night = 1 - fade(h, 4.5, 6) + fade(h, 18, 20);
  return { hour: h, day, night, east: h < 12, sun: Math.max(0, 1 - Math.abs(h - 12) / 7) };
}

// The office's art direction around the clock. `tint` multiplies the room, `beam` is
// what falls through the windows, `sky` and `haze` wash the view from top to bottom
// by `wash`, and `lamps` is how much the practical lights matter.
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const scenes = [
  [1, '#8484bc', '#8ea2e8', '#0b0f38', '#2a2560', 0.34, 0.4],
  [3, '#7f9cdf', '#9cc8ff', '#0c1c50', '#31528f', 0.4, 0.25],
  [5.5, '#c6c0f0', '#e3c6ff', '#7f78cf', '#e3b7e4', 0.5, 0.75],
  [8, '#fff1d6', '#ffdf83', '#7db4e6', '#ffd27e', 0.36, 0.2],
  [12, '#ffffff', '#fff8de', '#8fd0f5', '#f3fbff', 0.06, 0],
  [16, '#ffe9c0', '#ffbd55', '#8fb2d8', '#ffc46b', 0.36, 0.15],
  [18.5, '#f0bfd2', '#ff9a72', '#6a3f95', '#ff7f6b', 0.42, 0.75],
  [21, '#bdaee4', '#96a8f2', '#10164f', '#33408f', 0.32, 1],
].map(([at, tint, beam, sky, haze, wash, lamps]) => ({
  at, tint: rgb(tint), beam: rgb(beam), sky: rgb(sky), haze: rgb(haze), wash, lamps,
}));
let mooded, current;
export function mood(hour) {
  if (hour === mooded) return current;
  const after = scenes.findIndex((s) => s.at > hour);
  const b = scenes[Math.max(0, after)],
    a = scenes[after > 0 ? after - 1 : scenes.length - 1];
  const k = ((hour - a.at + 24) % 24) / ((b.at - a.at + 24) % 24);
  const mix = (x, y) => x + (y - x) * k;
  const blend = (key) => a[key].map((x, i) => mix(x, b[key][i]));
  mooded = hour;
  return (current = {
    tint: blend('tint'),
    beam: blend('beam'),
    sky: blend('sky'),
    haze: blend('haze'),
    wash: mix(a.wash, b.wash),
    lamps: mix(a.lamps, b.lamps),
  });
}

// The rainbow in studio.js follows the storm, and expects this cycle to divide 7200 s.
const forecast = [
  'clear', 'rain', 'clear', 'storm', 'clear', 'snow',
  'clear', 'fog', 'clear', 'wind', 'clear', 'heat',
];
const spell = 300;
const slot = (t) => Math.floor(t / spell) % forecast.length;
export function strength(kind, t, weather) {
  if (weather !== 'auto') return weather === kind ? 1 : 0;
  if (forecast[slot(t)] !== kind) return 0;
  const p = t % spell;
  return Math.min(1, p / 20, (spell - p) / 20);
}
// How much of the sun or moon gets past the weather.
export function clarity(t, weather) {
  return 1 - strength('rain', t, weather) - strength('storm', t, weather) -
    strength('snow', t, weather) - strength('fog', t, weather);
}
// Now and then a single cloud crosses the sun and softens the room.
const cloudEvery = 113,
  cloudStay = 16;
const cloudAge = (t) => ((t + 40) % cloudEvery) / cloudStay;
export function overcast(t) {
  const k = cloudAge(t);
  return k < 1 ? Math.sin(k * Math.PI) ** 2 : 0;
}
// One slow swell of light inside a single cloud, never a flash.
const swellEvery = 41;
export function swell(p) {
  const beat = (p % swellEvery) - 20;
  return beat < 0 || beat > 2.4 ? 0 : Math.sin((beat / 2.4) * Math.PI);
}

let chosen,
  since = 0;
export function snowDepth(t, weather) {
  if (weather !== chosen) {
    chosen = weather;
    since = t;
  }
  if (weather === 'snow') return 1 + Math.min(3, Math.floor(Math.max(0, t - since) / 60));
  if (weather !== 'auto') return 0;
  const now = slot(t),
    p = t % spell;
  if (forecast[now] === 'snow') return Math.min(4, Math.floor(p / 60));
  return now > 0 && forecast[now - 1] === 'snow' ? Math.max(0, 4 - Math.floor(p / 50)) : 0;
}

// Roof edges still in view once nearer buildings and the radio tower cover them.
let ledges;
function findLedges() {
  const found = [];
  roofs.forEach(([x, y, w], i) => {
    if (y >= 72) return; // Trains pass in front of anything lower.
    let start = -1;
    for (let u = x; u <= x + w; u++) {
      const open =
        u < x + w &&
        Math.abs(u - 199) > 2 + (y - 32) ** 2 / 243 &&
        !roofs.some(([a, b, n], j) => j > i && b <= y && u >= a && u < a + n);
      if (open && start < 0) start = u;
      if (!open && start >= 0) {
        found.push([start, y, u - start]);
        start = -1;
      }
    }
  });
  return found;
}

const rgba = (color, alpha) => `rgba(${color.map(Math.round)},${alpha})`;
function wash(ctx, light) {
  const { sky, haze, wash: amount } = mood(light.hour);
  const g = ctx.createLinearGradient(0, 0, 0, 97);
  g.addColorStop(0, rgba(sky, amount));
  g.addColorStop(0.58, rgba(haze, amount));
  g.addColorStop(1, rgba(haze, amount * 0.35));
  box(ctx, 74, 0, 364, 97, g);
}
// Lamps along the viaduct come on at dusk and go out one by one at sunrise.
function streetlights(ctx, hour) {
  for (let i = 0; i < 8; i++) {
    const x = 98 + 46 * i,
      off = 5 + ((i * 5) % 8) * 0.18;
    const on = hour < 12 ? 1 - fade(hour, off, off + 0.25) : fade(hour, 18 + i * 0.1, 18.3 + i * 0.1);
    box(ctx, x, 80, 1, 8, ink);
    box(ctx, x - 1, 79, 3, 1, ink);
    if (!on) continue;
    ctx.globalAlpha = on;
    glow(x, 81, 8, 9, '#ffc76d73');
    box(ctx, x - 1, 80, 3, 2, cream);
    ctx.globalAlpha = 1;
  }
}
function moonlitRoofs(ctx, amount) {
  if (amount <= 0) return;
  for (const [x, y, w] of ledges) {
    const near = 1 - Math.abs(x + w / 2 - 327) / 100;
    if (near <= 0) continue;
    ctx.globalAlpha = amount * near * 0.7;
    box(ctx, x, y, w, 1, '#d5dcff');
    box(ctx, x + (w >> 1), y + 2, 1, 5, '#aebcf2');
  }
  ctx.globalAlpha = 1;
}
// One small cloud over the sun, in step with the room dimming.
function passingCloud(ctx, t, light) {
  const k = cloudAge(t);
  if (k >= 1) return;
  const x = Math.round(257 + 140 * k);
  ctx.globalAlpha = Math.sin(k * Math.PI) * 0.85;
  for (const [dx, dy, w, h] of [[-13, 3, 13, 4], [2, -1, 13, 7], [15, 3, 11, 4]]) {
    disc(ctx, x + dx, 33 + dy, w, h, light.night > 0.5 ? '#4d487d' : '#f5dccb');
    box(ctx, x + dx - (w >> 1), 33 + dy - h, w, 1, light.night > 0.5 ? '#8780b7' : '#fff6df');
  }
  ctx.globalAlpha = 1;
}
const bankWidth = 440;
let banks;
function paintBanks() {
  const sheet = document.createElement('canvas');
  sheet.width = bankWidth;
  sheet.height = 44;
  const g = sheet.getContext('2d');
  for (let i = 0; i < 48; i++) {
    const w = 18 + ((i * 7) % 19),
      x = (i * 67) % bankWidth,
      y = 5 + ((i * 11) % 25),
      color = ['#332d55', '#413865', '#514574'][i % 3];
    // Repeat across the seam, since the strip scrolls forever.
    for (const u of [x - bankWidth, x, x + bankWidth]) {
      disc(g, u, y, w, 5 + (i % 4), color);
      if (i % 3 === 2) box(g, u - (w >> 1), y - 5 - (i % 4), w, 1, '#7b6b9a');
    }
  }
  return sheet;
}
function cloudCover(ctx, p, amount) {
  banks ??= paintBanks();
  const x = 74 - (Math.floor(p * 3) % bankWidth);
  ctx.globalAlpha = amount * 0.78;
  ctx.drawImage(banks, x, -5);
  ctx.drawImage(banks, x + bankWidth, -5);
  ctx.globalAlpha = 1;
}

const smears = ['#ffc073', '#7de5cc', '#ff8f86', '#b9a7ff'];
function rain(ctx, p, amount, drops) {
  ctx.globalAlpha = amount;
  box(ctx, 74, 9, 364, 88, '#4f438024');
  // Wet roofs catch the light, splash, and drip from their gutters.
  ledges.forEach(([x, y, w], i) => {
    box(ctx, x, y, w, 1, '#d3c5f070');
    box(ctx, x + ((Math.floor(p * 6 + i * 3) * 7) % w), y - 1, 1, 1, '#f1e9ffb0');
    if (i % 3 === 0) box(ctx, x + w - 1, y + 1 + (Math.floor(p * 19 + i * 13) % 17), 1, 2, '#d5caff90');
  });
  for (let i = 0; i < drops; i++) {
    const y = Math.floor(p * (92 + (i % 5) * 9) + i * 37) % 104;
    box(ctx, 76 + ((i * 53) % 361), y, 1, 4 + (i % 3), i % 3 ? '#c6b2f04d' : '#dccdff80');
  }
  // City lights waver in the water on the glass.
  ctx.globalAlpha = amount * 0.34;
  for (let i = 0; i < 11; i++)
    for (let j = 0; j < 5; j++)
      box(ctx, 86 + i * 32 + Math.round(Math.sin(p * 1.7 + i * 2 + j) * 2), 56 + ((i * 7) % 12) + j * 5,
        2, 3, smears[i % smears.length]);
  ctx.globalAlpha = amount;
  // Slower beads run down the glass itself.
  for (let i = 0; i < 26; i++) {
    const x = 78 + ((i * 83) % 357),
      y = 9 + (Math.floor(p * (3 + (i % 4)) + i * 31) % 86);
    box(ctx, x, y - 7, 1, 7, '#b9a7e33d');
    box(ctx, x, y, 1, 2, '#e6daff99');
  }
  ctx.globalAlpha = 1;
}
function lightning(ctx, p, amount) {
  const bright = swell(p);
  if (!bright) return;
  const n = Math.floor(p / swellEvery),
    x = 112 + ((n * 97) % 290);
  ctx.globalAlpha = bright * 0.32 * amount;
  glow(x, 27, 62, 26, '#cbb8ff');
  for (let i = 0; i < 24; i++) box(ctx, x + [0, 1, 2, 1, 0, -1, -2, -1][(i + n) % 8] + (i >> 2), 28 + i, 1, 1, '#e9deff');
  ctx.globalAlpha = 1;
}
function snow(ctx, p, amount) {
  ctx.globalAlpha = amount;
  for (let i = 0; i < 64; i++) {
    const x = 76 + ((i * 59 + Math.round(Math.sin(p * 0.5 + i) * 4) + 361) % 361),
      y = 5 + (Math.floor(p * (5 + (i % 4) * 2) + i * 41) % 94);
    box(ctx, x, y, i % 7 ? 1 : 2, i % 7 ? 1 : 2, i % 3 ? '#b9cdf2a6' : '#e6eeffcc');
  }
  ctx.globalAlpha = 1;
}
function settled(ctx, depth) {
  for (const [x, y, w] of ledges)
    for (let k = 0; k < depth && w > 2 * k; k++)
      box(ctx, x + k, y - k, w - 2 * k, 1, k === depth - 1 ? '#c3d4f3' : '#8ea6d4');
  box(ctx, 74, 86, 364, 1, '#9db3dd');
  // It lies on the radio tower's platforms, and someone has crossed the viaduct.
  box(ctx, 194, 30 - Math.min(2, depth), 11, Math.min(2, depth), '#c3d4f3');
  box(ctx, 191, 48 - Math.min(2, depth), 17, Math.min(2, depth), '#c3d4f3');
  if (depth > 1) for (let i = 0; i < 27; i++) box(ctx, 142 + i * 6, 86 + (i % 2), 2, 1, '#53699f');
}
// The farthest towers go first; the viaduct stays readable.
function fog(ctx, p, amount, light) {
  const lit = 0.42 + 0.58 * (1 - light.night);
  const color = mood(light.hour).haze.map((v) => (v * 0.45 + 113) * lit);
  const g = ctx.createLinearGradient(0, 0, 0, 97);
  for (const [at, alpha] of [[0, 0.4], [0.42, 0.93], [0.66, 0.78], [0.84, 0.42], [1, 0.2]])
    g.addColorStop(at, rgba(color, alpha * amount));
  box(ctx, 74, 0, 364, 97, g);
  const wisp = rgba(color, 0.24 * amount);
  for (let i = 0; i < 9; i++) {
    const x = 40 + ((i * 97 + Math.floor(p * (2 + (i % 3)))) % 432),
      y = 49 + i * 5,
      w = 25 + ((i * 11) % 23);
    disc(ctx, x, y, w, 2, wisp);
    disc(ctx, x + 13, y + 2, w - 7, 2, wisp);
  }
}
// Slack antenna cables, planters on the roofs and leaves torn past the glass.
function wind(ctx, p, amount) {
  ctx.globalAlpha = amount;
  for (const [x, y, sag] of [[158, 63, 9], [241, 59, 11]]) {
    const pull = sag + Math.sin(p * 2.7 + x) * 4;
    for (let i = 0; i <= 42; i++) {
      const k = i / 42;
      box(ctx, Math.round(199 + (x - 199) * k + Math.sin(p * 3.1 + k * 5) * 2 * k * (1 - k) * 4),
        Math.round(20 + (y - 20) * k + pull * 4 * k * (1 - k)), 1, 1, ink);
    }
  }
  for (let i = 1; i < ledges.length; i += 4) {
    const [x, y, w] = ledges[i];
    if (w < 6) continue;
    box(ctx, x + 1, y - 2, 4, 2, '#83505a');
    for (let j = 0; j < 3; j++) {
      const lean = 1 + Math.round(1 + Math.sin(p * 5 + i + j * 0.6));
      box(ctx, x + 1 + j, y - 4, 1, 2, '#377c68');
      box(ctx, x + 1 + j + lean, y - 5 - (j % 2), 2, 1, '#77cf97');
    }
  }
  for (let i = 0; i < 16; i++) {
    const x = 76 + (Math.floor(p * (62 + (i % 4) * 13) + i * 79) % 361),
      y = 14 + ((i * 23) % 70) + Math.round(Math.sin(p * 4 + i) * 4);
    if (i % 3) box(ctx, x, y, 7 + (i % 5), 1, '#e6eeff30');
    else box(ctx, x, y, 2, 1 + (i % 2), i % 2 ? '#ffb15e' : '#8fd191');
  }
  ctx.globalAlpha = 1;
}
function heat(ctx, p, amount, still) {
  if (!still)
    for (let y = 46; y < 88; y += 3) {
      const shift = Math.round(Math.sin(p * 2.3 + y * 0.31) * 1.4 * amount);
      if (shift) ctx.drawImage(ctx.canvas, 74, y, 364, 3, 74 + shift, y, 364, 3);
    }
  const g = ctx.createLinearGradient(0, 30, 0, 97);
  g.addColorStop(0, 'rgba(255,196,99,0)');
  g.addColorStop(1, `rgba(255,157,78,${0.3 * amount})`);
  box(ctx, 74, 30, 364, 67, g);
}

export function drawWeather(ctx, t, { weather = 'auto', still = false, phase = 0, light = lighting() } = {}) {
  const p = still ? 0 : t + phase;
  ledges ??= findLedges();
  const clear = clarity(t, weather);
  wash(ctx, light);
  moonlitRoofs(ctx, light.night * clear);
  if (clear === 1) passingCloud(ctx, t, light);
  streetlights(ctx, light.hour);
  const depth = snowDepth(t, weather);
  if (depth) settled(ctx, depth);
  const flakes = strength('snow', t, weather),
    wet = strength('rain', t, weather),
    storm = strength('storm', t, weather),
    mist = strength('fog', t, weather),
    gale = strength('wind', t, weather),
    swelter = strength('heat', t, weather);
  if (mist) fog(ctx, p, mist, light);
  if (flakes) snow(ctx, p, flakes);
  if (wet) rain(ctx, p, wet, 70);
  if (storm) {
    cloudCover(ctx, p, storm);
    if (!still) lightning(ctx, p, storm);
    rain(ctx, p, storm, 115);
  }
  if (gale) wind(ctx, p, gale);
  if (swelter) heat(ctx, p, swelter, still);
}

function keepsakes(ctx, { completed = 0, passed = 0, peak = 0, tasks = 0 } = {}) {
  const marks = [1, 10, 25, 50, 100, 250];
  for (let i = 0; i < marks.length && passed >= marks[i]; i++) {
    const x = 428 + 12 * i,
      y = 116 + i * 6;
    stripe(ctx, x, y, 8, 7, ink);
    stripe(ctx, x + 1, y + 1, 6, 5, i < 2 ? '#de6455' : i < 4 ? '#6bccb0' : '#b89ce8');
    oval(x + 4, y + 5, 2, 2, gold);
    r(x + 3, y + 4, 2, 1, cream);
  }
  for (let i = 0; i < Math.min(20, completed); i++) {
    const x = 557 + i * 4,
      y = 185 + i * 2;
    r(x, y, 4, 8, ['#fc9365', '#4eaeb5', '#ffe795'][i % 3]);
    r(x, y, 1, 8, ink);
    r(x + 1, y + 2, 3, 1, cream);
  }
  for (let i = 0; i < Math.min(6, Math.ceil(tasks / 4)); i++) {
    const y = 188 - 3 * i;
    r(581, y, 15, 4, ink);
    r(582, y + 1, 13, 2, i % 2 ? '#f69a59' : cream);
    r(585, y + 1, 2, 2, '#c8584f');
  }
  if (peak >= 30) {
    ctx.save();
    ctx.translate(198, 45);
    oval(432, 153, 6, 3, gold);
    r(428, 153, 9, 6, gold);
    r(430, 154, 2, 4, cream);
    r(431, 159, 3, 4, gold);
    r(427, 162, 11, 3, ink);
    ctx.restore();
  }
}
function arcade(p, playing) {
  oval(459, 189, 16, 3, '#37172c77');
  // Cherry lacquer, a striped sunset marquee and a little downhill racer.
  const hot = '#f57054',
    red = '#a33b46',
    mint = '#7ef6ce';
  r(446, 134, 26, 54, ink);
  r(448, 133, 22, 57, ink);
  r(447, 135, 24, 52, red);
  r(447, 135, 1, 48, hot);
  r(469, 136, 2, 51, '#652c42');
  r(448, 135, 21, 10, gold);
  r(449, 136, 19, 8, plum);
  for (let i = 0; i < 3; i++) {
    r(454 - i, 137 + 2 * i, 9 + 2 * i, 1, [cream, gold, hot][i]);
    r(449 + i, 140 + i, 3, 1, '#bf5771');
    r(465 - i, 140 + i, 3, 1, '#bf5771');
  }
  r(448, 146, 21, 17, ink);
  r(450, 147, 17, 14, '#483756');
  r(451, 148, 15, 12, '#293948');
  r(451, 152, 15, 1, mint);
  const step = Math.floor(p * (playing ? 10 : 2));
  for (let i = 0; i < 6; i++) {
    r(457 - i, 153 + i, 1, 1, '#eb7b83');
    r(460 + i, 153 + i, 1, 1, '#eb7b83');
    if ((i + step) % 3 === 0) r(458, 153 + i, 1, 1, cream);
  }
  const car = 455 + Math.round(Math.sin(step * 0.39) * 2);
  r(car, 157, 6, 2, hot);
  r(car + 1, 156, 4, 1, mint);
  r(car, 158, 1, 1, cream);
  r(car + 5, 158, 1, 1, cream);
  r(452, 149, 3, 1, cream);
  r(463, 150, 1, 1, cream);
  r(445, 163, 28, 8, ink);
  r(446, 164, 26, 4, hot);
  r(446, 168, 26, 1, red);
  r(451, 162, 2, 5, ink);
  r(450, 161, 4, 3, '#b22438');
  r(451, 161, 2, 1, cream);
  r(460, 165, 3, 2, red);
  r(465, 165, 3, 2, red);
  r(460, 165, 2, 1, gold);
  r(465, 165, 2, 1, mint);
  r(451, 171, 15, 16, plum);
  r(452, 172, 13, 14, '#743245');
  r(454, 174, 9, 6, ink);
  for (let i = 455; i < 462; i += 4) {
    r(i, 175, 3, 3, hot);
    r(i + 1, 175, 1, 2, ink);
  }
  r(456, 182, 5, 1, edge);
  r(454, 184, 9, 1, plum);
  glow(459, 154, 20, 16, playing ? '#7ef6ce5a' : '#7ef6ce1b');
}

// Marmalade cat: asleep, two steps, sitting. Walking poses face right.
const fur = { x: ink, o: '#ffb55f', d: '#c6503e', c: '#ffe5ac', e: '#ff8981', b: '#804044', m: '#7bc6ab', g: gold };
const body = `.xx..........xx...xx
xccx.........xox.xox
xcx..........xeoxodx
xox.........xoododoo
xdx.........xcoooooc
xox.xxxxxxxxxcxoooxc
.xoxoodoodoodccceccx
.xdoodoodooodxccccbx
..xoooooooooommmmmx.
..xoooocccccccoocx..
..xodcccccccccodcx..
`;
const poses = [
  `.......xxxxxxx......
.....xxoooodooxx....
.x...xodoodooodoxx..
xox.xeoodooooododxx.
xexxoodooooooccododx
xoodooooccccxcccooox
xcxbocbxccxxooodoobx
xcccccccxccoodoobxx.
.xccecccccobbbxx....
..xxxxxxxxxxxx......`,
  body +
    `.xodox..bbx..xooxx..
.xobx..xbx..xoxxbx..
.xcx..xcx..xcx..xcx.
.xxx..xxx..xxx..xxx.`,
  body +
    `...xodxbbx..xodox...
....xobxx....xobx...
....xccx.....xccx...
....xxxx.....xxxx...`,
  `...xx.....xx........
...xox...xox........
...xeoxxxoex........
..xooododooox....xx.
..xcooooooocx...xccx
..xcxoooooxcx...xcx.
..xbcccecccbx..xox..
...xcccccccx...xdx..
....xmmgmmxox..xox..
....xocccxodox..xdx.
....xocccxooox..xox.
....xocccxoodoxxodx.
....xoxcxoooodoobx..
...xccxccxooobbxx...
...xxxxxxxxxxx......`,
].map((pose) => pose.split('\n'));
let cats;
function paintCats() {
  const sheet = document.createElement('canvas');
  sheet.width = 80;
  sheet.height = 16;
  const ctx = sheet.getContext('2d');
  poses.forEach((rows, n) =>
    rows.forEach((row, j) =>
      [...row].forEach((key, i) => {
        if (key !== '.') {
          ctx.fillStyle = fur[key];
          ctx.fillRect(n * 20 + i, 16 - rows.length + j, 1, 1);
        }
      }),
    ),
  );
  return sheet;
}

// Keep a separate, purely decorative patrol per renderer. Short steps prevent
// snapping across the office if a warm desk becomes occupied mid-nap.
const patrols = new WeakMap();
function cat(ctx, p, actors, rain) {
  cats ??= paintCats();
  let m = patrols.get(ctx);
  if (!m || p < m.at) {
    m = { x: 610, y: 201, at: p, until: p + 8, turn: 0, gx: 610, gy: 201, nap: true };
    patrols.set(ctx, m);
  }
  const elapsed = Math.min(0.1, p - m.at);
  m.at = p;
  const visitor = actors.find(a => a.walk?.moving && a.walk.u < 83 && Math.abs(a.walk.v - 100) < 25);
  if (visitor) m.follow = visitor;
  if (m.follow && (!m.follow.walk?.moving || !actors.includes(m.follow))) {
    m.follow = null;
    m.until = p;
  }
  const carton = catBox(p);
  if (carton) {
    // Nothing outranks a cardboard box. Once it is gone a new turn begins at once.
    m.gx = carton.x;
    m.gy = carton.y - 5;
    m.chair = null;
    m.pencil = false;
    m.nap = true;
    m.until = p;
  } else if (m.follow) {
    m.gx = m.follow.walk.x - m.follow.walk.dir * 18;
    m.gy = m.follow.walk.y + 4;
    m.nap = false;
  } else if (p >= m.until || (m.chair != null && actors.some(a => a.seat === m.chair && !a.walk))) {
    m.turn++;
    m.chair = null;
    m.nap = false;
    m.pencil = false;
    const vacant = seats.findIndex((_, i) => !actors.some(a => a.seat === i && !a.walk));
    const warm = actors.find(a => !a.walk && a.seat < seats.length && a.keyframe !== undefined);
    if (rain && m.turn % 2) {
      m.gx = 374; m.gy = 94;
    } else if (vacant >= 0 && m.turn % 4 === 2) {
      const [x, y] = seats[vacant];
      m.gx = x; m.gy = y - 10;
      m.chair = vacant;
      m.nap = true;
    } else if (warm || m.turn % 4 === 3) {
      const [x, y, d] = seats[warm?.seat ?? m.turn % seats.length];
      m.gx = x + d * 21; m.gy = y + 3;
      m.pencil = m.turn % 3 === 0;
    } else {
      m.nap = m.turn % 4 === 0;
      m.gx = m.nap ? 610 : 320;
      m.gy = m.nap ? 201 : 198;
    }
    m.until = p + Math.hypot(m.gx - m.x, m.gy - m.y) / 37 + (m.nap ? 26 : 11);
  }
  const dx = m.gx - m.x, dy = m.gy - m.y, dist = Math.hypot(dx, dy);
  const step = dist ? Math.min(1, elapsed * 37 / dist) : 0;
  m.x += dx * step;
  m.y += dy * step;
  if (dx) m.flip = dx < 0;
  const x = Math.round(m.x), y = Math.round(m.y), flip = m.flip;
  const pose = dist > 1 ? 1 + (Math.floor(p * 5) % 2) : m.nap ? 0 : 3;
  return {
    walk: { x, y: y + (m.chair != null ? 8 : 0) },
    draw() {
      if (m.pencil && dist < 1) {
        const k = Math.min(1, Math.max(0, p - m.until + 8));
        const u = x + Math.round(14 * k), v = y - 9 + Math.round(20 * k * k);
        r(u, v, 10, 2, gold);
        r(u + 9, v, 2, 2, ink);
      }
      oval(x, y, 10, 2, '#37172c55');
      // Asleep, only the back rises.
      const breath = pose === 0 && Math.floor(p / 2) % 2;
      ctx.save();
      ctx.translate(x, y);
      if (flip) ctx.scale(-1, 1);
      ctx.drawImage(cats, pose * 20, 0, 20, 16, -10, -16, 20, 16);
      if (breath) {
        r(-3, -11, 7, 1, ink);
        r(-3, -10, 7, 1, fur.o);
      }
      ctx.restore();
    },
  };
}

export function drawLife(ctx, t, { stats, book, weather = 'auto', still = false, phase = 0 } = {}, actors = []) {
  const p = still ? 0 : t + phase;
  keepsakes(ctx, book ?? stats);
  slab(ctx, 302, 34, 17, 26, 55, ink, '#8a3956', ink);
  ctx.save();
  ctx.translate(306, 106);
  ctx.transform(1, -0.5, 0, 1, 0, 0);
  ctx.translate(-459, -189);
  // The spectator screen in the studio mirrors the game across the bridge.
  arcade(p, !still && actors.some((a) => a.action === 'arcade'));
  ctx.restore();
  return cat(ctx, p, actors, strength('rain', t, weather) || strength('storm', t, weather));
}
