// Weather behind the window frames, and the things that live in the room.
import { r, oval, glow, roofs } from './studio.js';
import { stripe, slab, pot } from './workbench.js';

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
  return { day, night, east: h < 12, sun: Math.max(0, 1 - Math.abs(h - 12) / 7) };
}

const forecast = ['clear', 'rain', 'clear', 'storm', 'clear', 'snow'],
  spell = 300;
const slot = (t) => Math.floor(t / spell) % forecast.length;
export function strength(kind, t, weather) {
  if (weather !== 'auto') return weather === kind ? 1 : 0;
  if (forecast[slot(t)] !== kind) return 0;
  const p = t % spell;
  return Math.min(1, p / 20, (spell - p) / 20);
}

let chosen,
  since = 0;
function snowDepth(t, weather) {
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

function rain(ctx, p, amount, drops) {
  ctx.globalAlpha = amount;
  r(74, 9, 364, 88, '#4f438024');
  for (let i = 0; i < drops; i++) {
    const y = Math.floor(p * (92 + (i % 5) * 9) + i * 37) % 104;
    r(76 + ((i * 53) % 361), y, 1, 4 + (i % 3), i % 3 ? '#c6b2f04d' : '#dccdff80');
  }
  // Slower beads run down the glass itself.
  for (let i = 0; i < 26; i++) {
    const x = 78 + ((i * 83) % 357),
      y = 9 + (Math.floor(p * (3 + (i % 4)) + i * 31) % 86);
    r(x, y - 7, 1, 7, '#b9a7e33d');
    r(x, y, 1, 2, '#e6daff99');
  }
  ctx.globalAlpha = 1;
}
// One slow swell of light inside a single cloud, never a flash.
function lightning(ctx, p, amount) {
  const beat = (p % 41) - 20;
  if (beat < 0 || beat > 2.4) return;
  const n = Math.floor(p / 41),
    x = 112 + ((n * 97) % 290);
  ctx.globalAlpha = Math.sin((beat / 2.4) * Math.PI) * 0.32 * amount;
  glow(x, 27, 48, 22, '#cbb8ff');
  for (let i = 0; i < 24; i++) r(x + [0, 1, 2, 1, 0, -1, -2, -1][(i + n) % 8] + (i >> 2), 28 + i, 1, 1, '#e9deff');
  ctx.globalAlpha = 1;
}
function snow(ctx, p, amount) {
  ctx.globalAlpha = amount;
  for (let i = 0; i < 64; i++) {
    const x = 76 + ((i * 59 + Math.round(Math.sin(p * 0.5 + i) * 4) + 361) % 361),
      y = 5 + (Math.floor(p * (5 + (i % 4) * 2) + i * 41) % 94);
    r(x, y, i % 7 ? 1 : 2, i % 7 ? 1 : 2, i % 3 ? '#b9cdf2a6' : '#e6eeffcc');
  }
  ctx.globalAlpha = 1;
}

export function drawWeather(ctx, t, { weather = 'auto', still = false, phase = 0 } = {}) {
  const p = still ? 0 : t + phase;
  const depth = snowDepth(t, weather);
  if (depth) {
    ledges ??= findLedges();
    for (const [x, y, w] of ledges)
      for (let k = 0; k < depth && w > 2 * k; k++)
        r(x + k, y - k, w - 2 * k, 1, k === depth - 1 ? '#c3d4f3' : '#8ea6d4');
    r(74, 86, 364, 1, '#9db3dd');
  }
  const flakes = strength('snow', t, weather),
    wet = strength('rain', t, weather),
    storm = strength('storm', t, weather);
  if (flakes) snow(ctx, p, flakes);
  if (wet) rain(ctx, p, wet, 70);
  if (storm) {
    if (!still) lightning(ctx, p, storm);
    rain(ctx, p, storm, 115);
  }
}

function sunlight(ctx, p, light, weather) {
  const clear = 1 - strength('rain', p, weather) - strength('storm', p, weather) - strength('snow', p, weather);
  const amount = (1 - light.night) * clear * (1 - fade(light.sun, 0.9, 1));
  if (!amount) return;
  ctx.globalAlpha = amount;
  const length = 126 - Math.round(63 * light.sun);
  const east = light.east;
  for (let u = 10; u < (east ? 276 : 390); u += 60) {
    if (east && u === 70) continue; // Elevator
    const x = 334 + (east ? -u : u),
      y = 74 + u / 2;
    slab(ctx, x, y, east ? length : 48, east ? 48 : length, 0, '#fff8b739');
    slab(ctx, x, y, east ? length : 4, east ? 4 : length, 0, '#fffbd934');
  }
  ctx.globalAlpha = 1;
}
function keepsakes(ctx, { completed = 0, passed = 0, peak = 0 } = {}) {
  const marks = [1, 10, 25, 50, 100, 250];
  for (let i = 0; i < marks.length && passed >= marks[i]; i++) {
    const x = 428 + 12 * i,
      y = 116 + i * 6;
    stripe(ctx, x, y, 8, 7, ink);
    stripe(ctx, x + 1, y + 1, 6, 5, i < 2 ? '#de6455' : i < 4 ? '#6bccb0' : '#b89ce8');
    oval(x + 4, y + 5, 2, 2, gold);
    r(x + 3, y + 4, 2, 1, cream);
  }
  for (let i = 0; i < Math.min(6, Math.floor(completed / 5)); i++) {
    const x = 600 + i * 4,
      y = 183 + i * 2;
    r(x, y, 4, 8, ['#fc9365', '#4eaeb5', '#ffe795'][i % 3]);
    r(x, y, 1, 8, ink);
    r(x + 1, y + 2, 3, 1, cream);
  }
  if (completed) pot(ctx, 588, 190, Math.min(5, Math.ceil(completed / 4)));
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

// The cat hops off the library and patrols the central aisle.
const round = 68,
  trail = [
    [10, 610, 201],
    [11, 584, 220],
    [18, 474, 275],
    [26, 320, 198],
    [32, 320, 198],
    [44, 474, 275],
    [51, 474, 275],
    [60, 584, 220],
    [61, 610, 201],
  ];
function cat(ctx, p) {
  cats ??= paintCats();
  const now = p % round;
  let pose = 0,
    x = 610,
    y = 201,
    flip = false;
  if (now >= trail[0][0] && now < trail[trail.length - 1][0]) {
    let i = 0;
    while (now >= trail[i + 1][0]) i++;
    const [from, x0, y0] = trail[i],
      [to, x1, y1] = trail[i + 1],
      k = (now - from) / (to - from);
    x = Math.round(x0 + (x1 - x0) * k);
    y = Math.round(y0 + (y1 - y0) * k);
    flip = x1 < x0;
    if (x0 === x1) pose = 3;
    else if (i === 0 || i === trail.length - 2) {
      pose = 1;
      y -= Math.round(Math.sin(k * Math.PI) * 9);
    } else pose = 1 + (Math.floor(p * 5) % 2);
  }
  return {
    walk: { x, y },
    draw() {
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

export function drawLife(ctx, t, { stats, weather = 'auto', still = false, phase = 0, light } = {}, actors = []) {
  const p = still ? 0 : t + phase;
  sunlight(ctx, t, light, weather);
  keepsakes(ctx, stats);
  slab(ctx, 302, 34, 17, 26, 55, ink, '#8a3956', ink);
  ctx.save();
  ctx.translate(306, 106);
  ctx.transform(1, -0.5, 0, 1, 0, 0);
  ctx.translate(-459, -189);
  arcade(p, !still && actors.some((a) => a.action === 'arcade'));
  ctx.restore();
  return cat(ctx, p);
}
