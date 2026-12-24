import { box, line, disc, stripe } from './workbench.js';

const ink = '#281e3d', gold = '#ffc76e', paper = '#fff4da', jade = '#59c799';
const { round, floor, sin, cos } = Math;
const rainbows = ['#ff887a', '#ffbf78', '#ffe8a6', '#76e5bb', '#869fe8', '#ad85d0'];
const birds = [4, 8, 11, 14];

export function skylineLife(g, roofs, t, light, shower) {
  for (let i = 0; i < roofs.length; i++) {
    const [x, y, w] = roofs[i];
    if (y > 75 || Math.abs(x - 199) < 14) continue;
    const u = x + 3 + 4 * (i % Math.max(1, floor((w - 4) / 4)));
    const on = (floor(t / (7 + i % 16)) + i * 5) % 4;
    box(g, u, y + 4, 2, 2, on ? (light.day > 0.6 ? '#9cbed4' : '#654674') : '#ffdf9a');
  }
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

const foliage = { spring: '#ffb1b2', summer: '#a2df6f', autumn: '#ff974d', winter: '#e9fcff' };
const garland = [84, 146, 202, 270, 335, 395, 460, 531, 601];
export function indoor(g, t, season, snow) {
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
