import { castRow } from './workers.js';
import { drawWeather, drawLife } from './atmosphere.js';
import { drawStation, drawCircleSeat, slab, stripe, pot } from './workbench.js';

// Logical pixels, back to front. The landscape and furniture are painted once.
export const W = 512,
  H = 288;
const ink = '#201c37',
  plum = '#382641',
  edge = '#e88d59',
  gold = '#ffc170',
  cream = '#ffe5a0';
let c;
export function r(x, y, w, h, color) {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}
export function oval(x, y, w, h, color) {
  for (let i = -h; i <= h; i++) {
    const dx = Math.round(w * Math.sqrt(1 - (i * i) / (h * h)));
    r(x - dx, y + i, 2 * dx + 1, 1, color);
  }
}
function band(x, y, w, h, top, bottom) {
  const g = c.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  r(x, y, w, h, g);
}
export function glow(x, y, w, h, color) {
  c.save();
  c.translate(x, y);
  c.scale(w, h);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, color);
  g.addColorStop(1, 'transparent');
  r(-1, -1, 2, 2, g);
  c.restore();
}
let seed;
function roll(max) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed / 4294967296) * max);
}
function layer(draw) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  c = canvas.getContext('2d');
  draw();
  return canvas;
}
export const roofs = [];
function skyline() {
  roofs.length = 0;
  band(0, 0, W, 68, '#594eaf', '#f38cb1');
  band(0, 47, W, 37, '#e482b8', '#ffd18a');
  for (let i = 0; i < 93; i++) r(roll(W), roll(42), 1, 1, i % 4 ? '#f7b7b9' : '#ffedd7');
  for (let i = 0; i < 20; i++) {
    const x = roll(W),
      y = 10 + roll(53);
    const col = y < 31 ? '#a981cc' : '#ffabb1';
    for (let j = 0; j < 4; j++) r(x + roll(27), y + j * 2, 9 + roll(33), 2, col);
    r(x - 3, y + 8, 40, 1, y < 31 ? '#df8ba2' : '#ffb48e');
  }
  glow(327, 32, 49, 49, '#ffd4917d');
  oval(327, 32, 12, 12, cream);
  oval(331, 28, 10, 10, '#b5739b');
  r(317, 29, 2, 2, cream);
  r(309, 25, 5, 1, cream);
  r(311, 23, 1, 5, cream);
  for (let z = 0; z < 3; z++) {
    const shade = ['#ae6286', '#754d7a', '#453962'][z];
    for (let x = 69; x < 445;) {
      const w = 8 + roll(18),
        y = 48 + z * 13 + roll(22);
      roofs.push([x, y, w]);
      r(x, y, w, 106 - y, shade);
      r(x, y, 2, 106 - y, ['#d07a90', '#98567e', '#61406b'][z]);
      if (roll(2)) r(x + 3, y - 4, w - 8, 4, shade);
      if (roll(3) === 0) r(x + w - 4, y - 12, 1, 14, shade);
      for (let j = y + 4; j < 96; j += 5)
        for (let k = x + 3; k < x + w - 2; k += 4) {
          if (roll(3)) r(k, j, 2, 2, roll(3) ? ['#db8092', '#b96c86', '#87709a'][z] : '#ffce81');
        }
      x += w + roll(4);
    }
  }
  // The old radio tower.
  for (let i = 0; i < 49; i++) {
    const d = Math.floor(2 + (i * i) / 243);
    r(199 - d, 32 + i, 2, 1, '#573556');
    r(198 + d, 32 + i, 2, 1, '#573556');
    if (i % 6 === 0) r(199 - d, 32 + i, 2 * d, 1, '#754164');
  }
  r(199, 11, 1, 25, plum);
  r(198, 20, 3, 13, plum);
  r(194, 30, 11, 4, plum);
  r(195, 31, 9, 1, gold);
  r(191, 48, 17, 3, plum);
  r(71, 86, 370, 6, '#332945');
  r(71, 86, 370, 1, '#ee9083');
  for (let i = 86; i < 440; i += 46) r(i, 92, 5, 12, ink);
}
function train(x) {
  for (let i = 0; i < 4; i++) {
    const a = x + i * 46;
    r(a, 76, 45, 10, plum);
    r(a + 2, 74, 41, 2, plum);
    r(a + 4, 73, 14, 1, plum);
    r(a + 1, 76, 43, 9, '#d67569');
    r(a + 2, 75, 41, 1, cream);
    r(a + 1, 77, 43, 5, '#533551');
    r(a + 1, 83, 43, 1, cream);
    for (let j = 0; j < 7; j++) r(a + 3 + j * 6, 78, 4, 3, j === 1 || j === 5 ? '#eb9b64' : cream);
    r(a + 2, 85, 5, 1, ink);
    r(a + 36, 85, 5, 1, ink);
  }
  r(x + 182, 80, 2, 2, '#ffffcd');
  glow(x + 184, 81, 12, 6, '#ffc47199');
}
// Orthographic cutaway: (u,v) -> (212+u-v, 53+(u+v)/2).
function roomShell(extra) {
  c.translate(extra, 0);
  const depth = 188 + extra;
  band(-extra, 0, W + extra, H + extra / 2, '#19182c', '#171626');
  glow(253, 139, 320, 165, '#635b9f4f');
  for (let y = 4; y < H + extra / 2; y += 12) for (let x = 4 - extra; x < W; x += 12) r(x, y, 1, 1, '#afa6eb1a');
  slab(c, 212, 53, 276, depth, 9, '#817ca4', '#383355', '#44436a');
  for (let i = 0; i < 276; i += 24)
    for (let j = 0; j < depth; j += 24) {
      const u = Math.min(24, 276 - i),
        v = Math.min(24, depth - j),
        x = 212 + i - j,
        y = 53 + ((i + j) >> 1);
      slab(c, x, y, u, v, 0, ['#7c789f', '#7d79a2', '#807ba4', '#827ea6'][roll(4)]);
      stripe(c, x, y, u, 1, '#69648a55');
      stripe(c, x - v, y + (v >> 1), v, 1, '#c7c3ec25', -1);
    }
  for (const [x, y, w, dir] of [
    [24 - extra, 147 + extra / 2, 276, 1],
    [300 - extra, 285 + extra / 2, depth, -1],
  ]) {
    stripe(c, x, y, w, 1, '#aeabd2', dir);
    stripe(c, x, y + 2, w, 1, '#696890', dir);
    stripe(c, x, y + 7, w, 2, '#26233f', dir);
    for (let i = 20; i < w - 14; i += 42) stripe(c, x + i, y + 4 + dir * (i >> 1), 10, 1, '#aba9ef', dir);
  }
  for (const [x, y, w, dir] of [
    [24, 96, 188, -1],
    [212, 2, 276, 1],
  ]) {
    stripe(c, x, y, w, 52, ink, dir);
    stripe(c, x + 1, y + 1, w - 2, 49, dir === 1 ? '#8f88b5' : '#76719e', dir);
    stripe(c, x + 1, y + 1, w - 2, 2, '#c4bdeb', dir);
    stripe(c, x + 1, y + 4, w - 2, 1, '#72689a', dir);
    stripe(c, x + 1, y + 46, w - 2, 4, '#625f86', dir);
    stripe(c, x + 1, y + 45, w - 2, 1, '#c0b9e2', dir);
  }
  r(210, 4, 4, 48, '#635c88');
  r(212, 5, 1, 45, '#9b95c1');
  // The elevator occupies the gap between the two stretches of left glass.
  stripe(c, 107, 19 + 42, 34, 41, '#49476c', -1);
  stripe(c, 109, 61, 30, 39, '#9c9abd', -1);
  stripe(c, 110, 62, 28, 37, '#464065', -1);
  stripe(c, 111, 63, 26, 34, '#797aa0', -1);
  r(123, 57, 2, 34, '#454469');
  r(125, 57, 1, 33, '#bbbcdc');
  stripe(c, 119, 51, 10, 3, ink, -1);
  stripe(c, 122, 50, 5, 1, '#87ffe6', -1);
  // A floor plant and a little mountain print at the far end of the glass.
  stripe(c, 455, 133, 24, 21, ink);
  stripe(c, 456, 135, 22, 18, '#fcf1ec');
  stripe(c, 458, 138, 18, 14, '#f1a0bd');
  oval(470, 149, 3, 3, cream);
  for (let i = 0; i < 18; i++)
    r(
      458 + i,
      145 + (i >> 1) - Math.floor(4 * Math.sin(i * 0.45)),
      1,
      7 + Math.floor(4 * Math.sin(i * 0.45)),
      '#544e88',
    );
  c.save();
  c.translate(458, 188);
  c.scale(1.6, 1.6);
  pot(c, 0, 0);
  c.restore();
  // Vending machine, with a recessed collection tray.
  slab(c, 94, 71, 11, 25, 40, ink, ink, ink);
  slab(c, 94, 72, 10, 24, 38, '#efa4a8', '#a95578', '#c56883');
  stripe(c, 81, 91, 22, 22, ink, -1);
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 4; i++) {
      const x = 83 + i * 5,
        y = 92 + j * 7 - i * 2.5;
      r(x, Math.floor(y), 3, 5, ['#f9b561', '#66d5be', '#ec8294', '#9484f0'][(i + j) % 4]);
      r(x, Math.floor(y) + 2, 3, 1, cream);
    }
  stripe(c, 83, 115, 13, 5, ink, -1);
  r(99, 107, 3, 4, '#95fed7');
  // Low daybed at the front left.
  slab(c, 60, 136, 35, 19, 7, ink, ink, ink);
  slab(c, 60, 135, 34, 18, 6, '#faac96', '#c07181', '#a45671');
  slab(c, 58, 128, 34, 4, 9, ink, ink, ink);
  slab(c, 58, 128, 33, 3, 8, '#ffb8a6', '#d88695', '#c66586');
  slab(c, 79, 141, 11, 7, 3, '#ffdcac', '#e9a485', '#c46c7b');
  pot(c, 40, 147, 5, '#ffb082');
}
function windows(city) {
  // Sample the continuous skyline in two-pixel strips so the train crosses
  // the corner without skewing individual building edges or smearing sprites.
  for (const [start, count, dir] of [
    [28, 78, -1],
    [144, 62, -1],
    [218, 230, 1],
  ]) {
    const top = 10 + Math.abs(start - 212) / 2;
    stripe(c, start - 2, top - 2, count + 4, 36, ink, dir);
    stripe(c, start - 1, top + 34, count + 2, 1, '#dbcdf5', dir);
    for (let i = 0; i < count; i += 2) {
      const x = start + i,
        y = top + dir * (i >> 1);
      const sx = 76 + Math.floor((x - 28) * 0.85);
      c.drawImage(city, sx, 6, 2, 89, x, y, 2, 32);
      r(x, y, 2, 32, '#6967ce21');
      const shine = i % 46;
      if (shine > 14 && shine < 38) {
        const h = 38 - shine;
        r(x, y + Math.max(0, h - 4), 2, Math.min(6, h), '#fff4ff26');
        r(x, y + 4 + h, 2, 2, '#fff4ff21');
      }
    }
    for (let i = 44; i < count - 8; i += 46) {
      const y = top + dir * (i >> 1);
      r(start + i, y - 1, 3, 34, '#403c66');
      r(start + i + 2, y, 1, 32, '#8e82ad');
    }
  }
}
function smoke(age) {
  for (let i = 0; i < 12; i++) {
    const rise = (age - i * 0.5) / 2;
    if (rise < 0 || rise >= 1) continue;
    const x = 17 + ((i % 3) - 1) * 3 + Math.round(Math.sin(age * 2 + i * 2) * 2 * rise),
      y = Math.round(-53 - rise * 27),
      size = 2 + Math.floor(rise * 4);
    c.globalAlpha = 0.85 * (1 - rise);
    oval(x, y + 1, size + 1, size, '#756b91');
    oval(x, y, size, size, i % 2 ? '#a89fbd' : '#bdb5d0');
    r(x - 1, y - size + 1, 2, 1, '#ded8ea');
  }
  c.globalAlpha = 1;
}
// What a walker holds, drawn from their feet and facing right.
function held(action, age, standing) {
  if (action === 'folder') {
    const x = standing ? 15 : 12;
    r(x, -37, 16, 12, ink);
    r(x + 1, -38, 7, 3, ink);
    r(x + 2, -37, 5, 2, '#f0bd58');
    r(x + 2, -35, 12, 2, cream);
    r(x + 1, -34, 14, 8, '#d59b38');
    r(x + 1, -34, 14, 1, '#f0bd58');
    r(x + 9, -31, 4, 1, cream);
  }
  if (action === 'vending' && age > 2.5) {
    r(13, -38, 7, 12, ink);
    r(14, -37, 5, 10, '#4c918d');
    r(14, -37, 5, 1, cream);
    r(14, -36, 1, 8, '#88ded0');
    r(14, -31, 5, 1, '#214259');
    r(15, -34, 3, 3, gold);
    r(16, -35, 1, 1, '#94d68b');
    r(17, -33, 1, 1, cream);
    r(14, -28, 5, 1, cream);
  }
  if (action === 'water') {
    r(14, -35, 11, 11, ink);
    r(15, -34, 9, 9, '#57958b');
    r(15, -34, 9, 1, cream);
    r(16, -33, 2, 7, '#9bcead');
    r(21, -33, 2, 8, '#386577');
    r(15, -26, 9, 1, edge);
    r(15, -38, 9, 1, ink);
    r(15, -37, 1, 2, ink);
    r(23, -37, 1, 2, ink);
    r(16, -38, 6, 1, gold);
    for (let i = 0; i < 4; i++) {
      r(24 + 2 * i, -30 - i, 3, 3, ink);
      r(24 + 2 * i, -29 - i, 2, 1, '#80bfb3');
    }
    r(31, -35, 2, 5, edge);
    r(31, -35, 1, 4, gold);
    for (let i = 0; i < 5; i++) {
      const drop = Math.floor(age * 16 + i * 3) % 16;
      r(33 + Math.floor(Math.sqrt(drop)) + (i % 3), -33 + drop, 1, 2, '#b5e3df');
    }
  }
}
export const seats = [
  [206, 111, 1],
  [290, 153, 1],
  [374, 195, 1],
  [122, 153, 1],
  [206, 195, 1],
  [290, 237, 1],
];
const places = seats.slice();
function social(u, v, dir) {
  places.push([212 + u - v, 53 + (u + v) / 2, dir]);
}
for (const u of [62, 104, 144, 186, 222, 262]) social(u, 178, places.length % 2 ? -1 : 1);
social(262, 76, -1);
social(262, 124, 1);
const capacity = places.length;
export function seatAt(i) {
  while (places.length <= i) {
    const n = places.length - capacity;
    social(40 + (n % 6) * 42, 232 + Math.floor(n / 6) * 60, n % 2 ? -1 : 1);
  }
  return places[i];
}
export function extent(count) {
  const extra = Math.max(0, Math.ceil((count - capacity) / 6)) * 60;
  return { left: -extra, width: W + extra, height: H + extra / 2 };
}
const depthOrder = [0, 3, 1, 4, 2, 5];
let layers;
function paintLayers() {
  seed = 39;
  const sky = layer(skyline);
  const night = layer(() => {
    r(70, 0, 370, 100, '#101143a3');
    glow(327, 32, 50, 45, '#9b93ff66');
    oval(327, 32, 12, 12, '#fff5ce');
    oval(331, 28, 10, 10, '#4e467d');
    for (let i = 0; i < 115; i++) r(77 + roll(360), 9 + roll(40), 1, 1, '#f3d9ee');
    const city = sky.getContext('2d').getImageData(0, 0, W, 100).data;
    for (let y = 48; y < 96; y++)
      for (let x = 75; x < 438; x++) {
        const i = (y * W + x) * 4;
        if (city[i] === 255 && city[i + 1] === 206) r(x, y, 1, 1, '#ffcd85');
      }
  });
  const city = layer(() => {});
  return { sky, night, city };
}
export function studio(canvas, cast) {
  const { sky, night, city } = (layers ??= paintLayers());
  const room = document.createElement('canvas');
  const out = canvas.getContext('2d');
  const view = city.getContext('2d');
  out.imageSmoothingEnabled = false;
  function person(x, y, dir, actor, pose) {
    c.save();
    c.translate(Math.round(x), Math.round(y));
    c.scale(dir, 1);
    c.drawImage(cast, pose * 40, castRow(actor) * 64, 40, 64, -18, -64, 40, 64);
    c.restore();
  }
  function station(i, actors, p, still) {
    const [x, y, dir] = seats[i],
      a = actors.find((a) => a.seat === i && !a.walk);
    const owner = a ?? actors.find((a) => a.seat === i && a.state !== 'finished' && a.state !== 'stopped');
    c.save();
    c.translate(x, y);
    c.scale(dir, 1);
    drawStation(c, cast, i, a, owner, p, still);
    if (a?.action === 'smoke') smoke(a.actionAge);
    c.restore();
  }
  function walker(a, p, still) {
    const { x, y, dir, moving } = a.walk,
      step = moving === false || still ? 2 : Math.floor(p * 8) % 2;
    const busy = a.action && a.action !== 'train',
      pose = (busy ? 3 : 0) + step;
    oval(Math.round(x), Math.round(y) - 2, 14, 4, '#32274877');
    person(x, y, dir, a, pose);
    if (!busy) return;
    const bob = step === 1 ? 1 : 0;
    c.save();
    c.translate(Math.round(x), Math.round(y) + bob);
    c.scale(dir, 1);
    held(a.action, a.actionAge, step === 2);
    c.drawImage(cast, pose * 40 + 31, castRow(a) * 64 + 34 + bob, 6, 6, 13, -30, 6, 6);
    c.restore();
  }
  return function render(actors, t, opts = {}) {
    const { still = false, phase = 0 } = opts,
      p = still ? 0 : t + phase;
    c = view;
    c.drawImage(sky, 0, 0);
    // A forty-minute loop, independent of work events.
    const dusk = (1 - Math.cos((t * Math.PI) / 1200)) * 0.5;
    c.globalAlpha = dusk;
    c.drawImage(night, 0, 0);
    c.globalAlpha = 1;
    if (t % 94 < 22) train(Math.floor((t % 94) * 26) - 110);
    if (t % 4 < 1) {
      r(199, 10, 2, 2, '#ffbd8b');
      glow(200, 11, 5, 5, '#ff8569a8');
    }
    drawWeather(c, t, opts);
    if (room.width !== canvas.width || room.height !== canvas.height) {
      room.width = canvas.width;
      room.height = canvas.height;
      c = room.getContext('2d');
      seed = 811;
      roomShell(canvas.width - W);
    }
    c = out;
    c.imageSmoothingEnabled = false;
    c.drawImage(room, 0, 0);
    c.save();
    c.translate(canvas.width - W, 0);
    windows(city);
    if (actors.some(({ walk: w }) => w && Math.abs(w.x - 124) < 19 && Math.abs(w.y - 97) < 11)) {
      stripe(c, 111, 63, 26, 34, '#403352', -1);
      stripe(c, 114, 64, 20, 30, '#ffc586', -1);
      glow(126, 91, 28, 19, '#ffbe7477');
    }
    const cat = drawLife(c, t, opts, actors);
    const free = actors.filter((a) => a.walk || a.seat >= seats.length);
    free.push(cat);
    const depth = (a) => a.walk?.y ?? seatAt(a.seat)[1];
    free.sort((a, b) => depth(a) - depth(b));
    let next = 0;
    function drawNext() {
      const a = free[next++];
      if (a === cat) a.draw();
      else if (a.walk) walker(a, p, still);
      else {
        const [x, y, dir] = seatAt(a.seat);
        c.save();
        c.translate(x, y);
        c.scale(dir, 1);
        drawCircleSeat(c, cast, a, p, still);
        if (a.action === 'smoke') smoke(a.actionAge);
        c.restore();
      }
    }
    for (const i of depthOrder) {
      while (next < free.length && depth(free[next]) < seats[i][1] - 8) drawNext();
      station(i, actors, p, still);
    }
    while (next < free.length) drawNext();
    c.restore();
    if (dusk) r(0, 0, canvas.width, canvas.height, `rgba(30,26,82,${dusk * 0.17})`);
  };
}
