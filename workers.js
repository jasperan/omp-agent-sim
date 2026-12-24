// One pixel per cell. The same cast works at desks and in the conversation circles.
const hair = [
  `      oooooooo
    ooHHHHHHHHoo
  ooHHhhhhhhHHHHoo
 oHhhhhhhhhhHHHHHHo
 oHhhhHHHHHHHHHHHHHo
oHHHHHHHHHHHHHHHHHHo
oHHHHHHDHHHHHDHHDHDo
oHHHHHDHHHHHDHDD DD
oHHHHHDHHDHD HD   D
oDHHHHDHD  D  D
oDHHHHDD
 oDDHHHD
 oDDDHHHD
  oDDDDDD
   oDDDDD
    ooDDD`,
  `   ooooo    ooo
  oHHhhhhoooHHHoo
 oHHhhHHHHHHhhHHHo
 oHHHHHHHhhhHHHHHHo
  oDHHHHHHHHHHHHHHHo
 ooHDHHHHHHHHHHHHHHo
oHHHDHHHHHHHHHHHHHHHo
oHHDHHHHDHHHHHHHHHHHo
oHHDHHHHDHHHDHHHDHHD
oHDDHHHHDHHD DHHD DD
oDDDHHHHDHD   DD
oDDDHHHHDD
oDDDDHHHHD
oDDDDHHHHD
oDDDDHHHHD
oDDDDHHHDD
 oDDDDDHDD
 oDDDDDDDD
  oDD oDD
   o   o`,
  `       ooo  ooo
    oooHHHooHHHo
   oHHhhHHHhhHHHoo
 ooHhhhHHhhhHHHHHHo
 oHHHHHHHHHHHHHHHHoo
oHHHHHHHHHHHHHHHHHHHo
oHHHHHHHHHHHHHHHHHHHo
 oHHHDHHHHHDHHHHHHHo
oHHHHHDHHHD DHHDHHD
oHHHHHDHHD   DD DD
 oDHHHD D
 oDHHHD
 oDDHHD
  oDDDD
  oDDDD
   oDDDD`,
  `        oooooooo
     oooHHHHHHHHoo
    oHHhhhhhhhhHHHo
  ooHhhhhhhhHHHHHHHo
 oHHHHHHHHHHHHHHHHHo
 oHHHHHHHHHHHHHHHHHHoo
oHHHHHHHHHHHHHHHHHHHHHo
oDHHHHHHHHHHDHHHHHHHDD
oDHHHHHHHHHDD DDDDDD
oDDHHHHHHHD
oDDHHHHHHD
oDDHHHHHHD
oDDDDDDDHHD
 oDDDDDDHHD
 oDDDDDDHHD
 oDDDHDDHHD
 oD DD DDD
    D   D`,
];
// Skin, shadow, hair light/mid/dark, shirt light/mid/dark, accessory.
const dyes = [
  ['ffcc94', 'd98269', '595076', '362d54', '241e40', 'ffdb79', 'e8943d', 'ae4c35', 'ffd771'],
  ['ffdda0', 'de8c67', 'ffac69', 'ce583e', '7b3440', '92ece0', '389d9c', '275576', 'ffdf8d'],
  ['c57b59', '85404a', '73516a', '402943', '291e37', 'edb4e7', 'a46eb1', '604d96', '64e9ca'],
  ['ffd79b', 'd48568', '9dd6e2', '6385b2', '3d476e', 'ffae80', 'e66359', '97384c', 'ffcb64'],
  ['a75d49', '753649', '563f5d', '352944', '231e35', 'aee8ad', '5ab983', '2d686f', 'ff9763'],
  ['ffcf8f', 'c87b58', 'ffe093', 'e5954c', '914052', 'a4caff', '597fce', '394986', 'ff7c77'],
];
const headset = `       ooooo
     ooaaaaa
   ooaaaoo
  oaaoo
 oaaao
 oaaao
oaaao
oaaao
oaaao
oaaao
oaaao
ooooooo
oaaaaaao
oalllaao
oammmmao
oammmmao
oaddddao
 oaaaao
  oooo`;
const pocketLens = `  ooo
 obbbo
obgwbo
obggbo
 obbbo
  ooo`;
const kitColors = { o: '#211a34', b: '#d9a04a', g: '#b5e3df', w: '#f4ffff' };
export const colors = dyes.map((row) => row.map((color) => '#' + color));
function sprite(ctx, map, x, y, colors) {
  map.split('\n').forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      if (row[i] === ' ') continue;
      ctx.fillStyle = colors[row[i]];
      ctx.fillRect(x + i, y + j, 1, 1);
    }
  });
}

const kitOf = { scout: 1, reviewer: 2, coder: 3 };
export const castRow = ({ look, role }) => look + 6 * (kitOf[role] ?? 0);

// Columns 0–5: walking, carrying and standing. Columns 6–8: head, blink, glance.
// Seated arms are articulated at runtime, so the fingers can land on individual keys.
export function paintCast(canvas) {
  canvas.width = 40 * 9;
  canvas.height = 24 * 64;
  const ctx = canvas.getContext('2d');
  const r = (x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const o = '#211a34',
    w = '#fff2be';
  for (let row = 0; row < 24; row++) {
    const n = row % 6,
      kit = Math.floor(row / 6);
    const [s, t, h, H, D, l, m, d, a] = colors[n];
    const palette = { s, t, h, H, D, l, m, d, a, o, w };
    for (let pose = 0; pose < 9; pose++) {
      ctx.save();
      ctx.translate(pose * 40, row * 64);
      if (pose < 6) {
        const step = [1, -1, 0][pose % 3];
        for (const dir of [-1, 1]) {
          const x = 14 + dir * 4,
            dx = x + step * dir * 5;
          r(x - 1, 41, 9, 13, o);
          r(x, 42, 7, 10, dir === 1 ? '#62597e' : '#433756');
          r(dx - 1, 50, 9, 11, o);
          r(dx, 50, 7, 9, '#433756');
          r(dx - 1, 58, 11, 6, o);
          r(dx, 59, 8, 3, d);
          r(dx, 62, 10, 1, w);
        }
        ctx.translate(step, -3 + (step === 1 ? 2 : 0));
        r(8, 31, 18, 16, o);
        r(9, 32, 16, 13, d);
        r(11, 32, 14, 10, m);
        r(12, 32, 12, 2, l);
        r(16, 30, 7, 4, t);
        if (pose < 3) {
          r(10, 35, 8, 12, o);
          r(11, 35, 6, 10, m);
          r(10 + step * 4, 42, 8, 8, o);
          r(11 + step * 4, 43, 6, 4, d);
          r(12 + step * 4, 47, 5, 3, s);
        } else {
          r(13, 35, 10, 10, o);
          r(14, 35, 8, 9, m);
          r(18, 37, 18, 7, o);
          r(18, 38, 12, 5, m);
          r(18, 38, 12, 1, l);
          r(31, 38, 6, 4, s);
        }
        if (kit === 1) sprite(ctx, pocketLens, 5, 38, kitColors);
      } else {
        // A broad crown and a short chin seen from above.
        ctx.translate(0, 1);
        r(12, 9, 14, 6, o);
        r(13, 8, 12, 6, H);
        r(14, 8, 8, 1, h);
      }
      r(10, 17, 19, 12, o);
      r(14, 22, 17, 7, o);
      r(14, 28, 14, 4, o);
      r(18, 31, 8, 2, o);
      r(11, 18, 17, 10, t);
      r(16, 19, 13, 11, s);
      r(18, 28, 9, 3, t);
      r(18, 28, 8, 2, s);
      r(28, 24, 2, 3, s);
      sprite(ctx, hair[[0, 1, 2, 3, 1, 0][n]], 7, 9, palette);
      r(13, 23, 4, 5, t);
      r(14, 23, 3, 3, s);
      const eye = pose === 8 ? 20 : 21;
      r(18, 19, 10, 2, s);
      r(19, 21, 4, 1, D);
      r(26, 21, 3, 1, D);
      r(eye, 23, 2, pose === 7 ? 1 : 3, o);
      r(eye + 6, 23, 2, pose === 7 ? 1 : 3, o);
      r(18, 26, 3, 1, t);
      r(23, 28, 3, 1, D);
      if (kit === 2 || n === 2 || n === 5) {
        r(16, 22, 15, 1, o);
        for (const x of [18, 25]) {
          r(x, 23, 1, 4, o);
          r(x + 5, 23, 1, 4, o);
          r(x + 1, 27, 4, 1, o);
          r(x + 1, 23, 1, 1, w);
        }
      }
      if (kit === 2) {
        for (let k = 0; k < 11; k++) r(8 + k, 20 - Math.floor(k * 0.4), 2, 3, o);
        for (let k = 1; k < 11; k++) r(8 + k, 21 - Math.floor(k * 0.4), 1, 1, k === 10 ? w : '#ff7a62');
      }
      if (kit === 3 || n === 0 || n === 3 || n === 4) {
        sprite(ctx, headset, 9, 10, { ...palette, a: kit === 3 ? '#34487c' : a });
        r(11, 22, 4, 1, w);
        r(10, 23, 1, 4, w);
        r(15, 23, 1, 4, w);
        r(11, 27, 4, 1, w);
      } else if (n === 1) {
        r(9, 14, 4, 2, a);
        r(8, 15, 2, 4, a);
        r(9, 15, 2, 1, w);
      }
      ctx.restore();
    }
  }
  return canvas;
}
