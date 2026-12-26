// The east wing and its nine rooms in pixels: the building cut open, as the tower across
// the bridge is, and a view into each room for the head of its page.
import { box, disc, line } from '../scene/workbench.js';
import { hash } from '../crew/profiles.js';
import { colors } from '../crew/workers.js';
import { palette } from '../scene/infrastructure.js';
import { city, street } from './tower-facade.js';
import { wings } from './wing-rooms.js';

const { ink, paper, oak, honey, mint, jade, coral, steel, metal } = palette;
const { round, floor, sin, cos, min, max, abs } = Math;
const wood = '#7a4240', dark = '#4a2a33', blue = '#567fb8', plum = '#8b6fa0', glass = '#a9e9f0';
const bindings = [coral, honey, jade, blue, paper, plum];

// Walls and skirting.
const themes = {
  library: ['#7d4a48', '#54323a'], tower: ['#2f4a6b', '#1f3350'], laboratory: ['#38696c', '#264a53'],
  workshop: ['#8a5f49', '#5c3f3c'], museum: ['#5b5491', '#3d386c'], academy: ['#4c7a63', '#335348'],
  treasury: ['#4f5a7d', '#353d5c'], arcade: ['#5a3a68', '#3a2549'], utilities: ['#6a6170', '#484252'],
};

function books(g, x, y, w, h, n) {
  for (let i = 0; i < w - 1; i += 3) {
    const roll = hash(`${n} ${i}`), tall = h - (roll % 4);
    if (roll % 11) box(g, x + i, y + h - tall, 2, tall, bindings[roll % bindings.length]);
  }
}
function bookcase(g, x, b, w, rows, n) {
  const h = rows * 13 + 3;
  box(g, x, b - h, w, h, ink);
  box(g, x + 1, b - h + 1, w - 2, h - 2, dark);
  for (let j = 0; j < rows; j++) {
    books(g, x + 3, b - h + 4 + j * 13, w - 5, 9, `${n} ${j}`);
    box(g, x + 1, b - h + 13 + j * 13, w - 2, 2, oak);
  }
}
function table(g, x, b, w, h = 16, top = oak) {
  box(g, x - 1, b - h - 1, w + 2, 5, ink);
  box(g, x, b - h, w, 3, top);
  for (const d of [3, w - 6]) box(g, x + d, b - h + 4, 3, h - 4, wood);
}
function lamp(g, x, b) {
  box(g, x - 3, b - 1, 7, 1, ink);
  box(g, x, b - 8, 1, 7, honey);
  box(g, x - 4, b - 12, 9, 4, jade);
  box(g, x - 3, b - 8, 7, 1, '#fff0c0');
}
function plant(g, x, b) {
  box(g, x - 5, b - 9, 11, 9, ink);
  box(g, x - 4, b - 8, 9, 8, coral);
  for (const [dx, h] of [[-8, 18], [-4, 25], [1, 29], [5, 23], [9, 16]]) {
    line(g, x, b - 9, x + dx, b - h, 2, '#2f8d70');
    disc(g, x + dx, b - h, 2, 3, '#4fb386');
  }
}
function flask(g, x, b, color, s, i) {
  box(g, x - 1, b - 13, 4, 7, glass + '99');
  box(g, x - 2, b - 14, 6, 1, paper);
  disc(g, x + 1, b - 5, 6, 5, glass + '66');
  for (let k = 0; k < 5; k++) box(g, x - 4 + (k === 4 ? 1 : 0), b - 5 + k, k === 4 ? 9 : 11, 1, color);
  if (s.t) for (let k = 0; k < 2; k++) box(g, x - 1 + ((k * 3 + i) % 4), b - 4 - (floor(s.t * 6 + k * 5 + i * 3) % 9), 1, 1, paper);
}
function frame(g, x, y, w, h, color) {
  box(g, x, y, w, h, ink);
  box(g, x + 1, y + 1, w - 2, h - 2, honey);
  box(g, x + 3, y + 3, w - 6, h - 6, color);
}
// A cabinet with something going on behind its glass.
function cabinet(g, x, b, color, s, i) {
  box(g, x, b - 50, 26, 50, ink);
  box(g, x + 1, b - 49, 24, 48, color);
  box(g, x + 1, b - 49, 24, 8, paper);
  for (let k = 0; k < 5; k++) box(g, x + 4 + k * 4, b - 47, 2, 4, [coral, blue, jade][(k + i) % 3]);
  box(g, x + 3, b - 39, 20, 16, ink);
  box(g, x + 4, b - 38, 18, 14, '#142b45');
  const beat = floor(s.t * 5) + i * 3;
  if (i % 3 === 0) {
    for (let k = 0; k < 6; k++) box(g, x + 6 + (k % 3) * 5 + (beat >> 2) % 3, b - 36 + (k > 2 ? 4 : 0), 3, 2, mint);
    box(g, x + 9 + round(5 * sin(s.t * 1.3 + i)), b - 27, 5, 2, honey);
  } else if (i % 3 === 1) {
    for (let k = 0; k < 16; k += 2) box(g, x + 5 + k, b - 28 - (hash(`${k + beat}`) % 7), 2, 2, coral);
    box(g, x + 5 + (beat % 15), b - 35, 2, 2, paper);
  } else {
    for (let k = 0; k < 5; k++) box(g, x + 6 + k * 3, b - 37 + ((k * 5 + beat) % 12), 2, 3, [honey, mint, coral][k % 3]);
  }
  box(g, x + 1, b - 21, 24, 5, ink);
  box(g, x + 6, b - 24, 1, 4, paper);
  box(g, x + 5, b - 25, 3, 2, coral);
  for (const d of [13, 17]) box(g, x + d, b - 20, 2, 2, d === 13 ? honey : mint);
  box(g, x + 9, b - 11, 8, 6, ink);
  box(g, x + 11, b - 9, 1, 3, honey);
}
function folder(g, x, y, stamped) {
  box(g, x, y, 13, 9, ink);
  box(g, x + 1, y + 1, 5, 1, '#e7b66c');
  box(g, x + 1, y + 2, 11, 6, '#e7b66c');
  box(g, x + 3, y + 3, 7, 2, paper);
  if (stamped) box(g, x + 8, y + 5, 3, 2, '#2f8d70');
}
function window(g, x, y, w, h, s) {
  box(g, x - 2, y - 2, w + 4, h + 4, ink);
  box(g, x - 1, y - 1, w + 2, h + 2, oak);
  box(g, x, y, w, h, s.sky.sky);
  box(g, x, y + (h >> 1), w, h - (h >> 1), s.sky.horizon);
  for (let i = 0; i < w; i += 7) {
    const tall = 4 + (hash(`pane ${i} ${w}`) % max(4, h >> 1));
    box(g, x + i, y + h - tall, min(6, w - i), tall, s.sky.mid);
    if (tall > 7) box(g, x + i + 2, y + h - tall + 3, 1, 2, s.sky.lamp);
  }
}
function gear(g, x, y, r, turn, color) {
  for (let i = 0; i < 8; i++) {
    const a = turn + (i * Math.PI) / 4;
    box(g, round(x + (r + 1) * cos(a)) - 1, round(y + (r + 1) * sin(a)) - 1, 3, 3, color);
  }
  disc(g, x, y, r, r, color);
  disc(g, x, y, r >> 1, r >> 1, ink);
}
function dial(g, x, y, k, color) {
  disc(g, x, y, 8, 8, ink);
  disc(g, x, y, 7, 7, paper);
  const a = Math.PI * (1 + min(1, max(0, k)));
  line(g, x, y + 2, round(x + 5 * cos(a)), round(y + 2 + 5 * sin(a)), 1, color);
  box(g, x, y + 2, 1, 1, ink);
}

// `fill` is what the middle of a room holds, 192 pixels wide and at most 62 high.
// `side` stands along the rest of the wall, 64 pixels at a time.
const rooms = {
  library: {
    side(g, x, b, s, i) {
      bookcase(g, x + 3, b, 58, 4, `side ${i}`);
    },
    fill(g, x, b, s) {
      bookcase(g, x + 2, b, 52, 4, 'west');
      bookcase(g, x + 138, b, 52, 4, 'east');
      // The way to the shelves up high.
      const u = x + 20 + (s.t ? round(10 * sin(s.t * 0.25)) : 0);
      for (const d of [0, 9]) line(g, u + d, b, u + d + 5, b - 56, 2, honey);
      for (let i = 1; i < 8; i++) box(g, u + 1 + (i >> 1), b - i * 7, 9, 1, honey);
      // Oracle keeps the catalogue, under glass.
      box(g, x + 78, b - 58, 36, 58, ink);
      box(g, x + 79, b - 57, 34, 48, '#173a48');
      box(g, x + 79, b - 9, 34, 9, oak);
      for (let i = 0; i < 3; i++) {
        const y = b - 18 - i * 12, on = s.t ? floor(s.t * 1.2) % 3 === i : i === 1;
        disc(g, x + 96, y, 12, 3, '#8f2f35');
        box(g, x + 84, y - 7, 25, 7, '#d8483f');
        disc(g, x + 96, y - 7, 12, 3, '#ff8271');
        box(g, x + 103, y - 3, 3, 2, on ? mint : '#7a2a30');
      }
      box(g, x + 81, b - 55, 2, 42, '#ffffff33');
      table(g, x + 118, b, 18, 15);
      box(g, x + 122, b - 18, 10, 2, paper);
      table(g, x + 57, b, 18, 15);
      lamp(g, x + 66, b - 16);
    },
  },
  tower: {
    side(g, x, b, s) {
      window(g, x + 3, b - 52, 58, 30, s);
      box(g, x + 6, b - 14, 52, 14, ink);
      box(g, x + 7, b - 13, 50, 12, '#44617f');
      for (let i = 0; i < 9; i++) box(g, x + 10 + i * 5, b - 10, 3, 2, (floor(s.t * 2) + i * 3) % 7 ? '#26344f' : honey);
    },
    fill(g, x, b, s) {
      window(g, x + 4, b - 58, 58, 32, s);
      window(g, x + 130, b - 58, 58, 32, s);
      // Runway lights lead away from the glass.
      for (const left of [x + 4, x + 130]) for (let i = 0; i < 6; i++)
        box(g, left + 8 + i * 8, b - 29, 2, 1, s.t && floor(s.t * 5) % 6 === i ? paper : honey);
      // One blip for everybody at work, in the color of their jacket.
      const X = x + 96, Y = b - 34, turn = s.t * 0.9;
      disc(g, X, Y, 26, 26, ink);
      disc(g, X, Y, 24, 24, '#123f3e');
      for (const r of [16, 8]) for (let i = 0; i < 40; i++) box(g, round(X + r * cos(i * 0.157)), round(Y + r * sin(i * 0.157)), 1, 1, '#2f7d6c');
      box(g, X - 24, Y, 49, 1, '#2f7d6c');
      box(g, X, Y - 24, 1, 49, '#2f7d6c');
      for (let i = 0; i < 7; i++) line(g, X, Y, round(X + 23 * cos(turn - i * 0.07)), round(Y + 23 * sin(turn - i * 0.07)), 1, mint + ['ff', 'aa', '77', '55', '44', '33', '22'][i]);
      s.crew.slice(0, 24).forEach(({ id, look, held }, i) => {
        const n = hash(id), r = 6 + (n % 15), a = (n % 63) / 10 + i;
        const px = round(X + r * cos(a)), py = round(Y + r * sin(a));
        box(g, px - 2, py - 2, 5, 5, ink);
        box(g, px - 1, py - 1, 3, 3, held ? coral : colors[look]?.[6] ?? mint);
      });
      // Consoles under it, and the lamp that says something is up.
      for (const left of [x + 6, x + 130]) {
        box(g, left, b - 17, 56, 17, ink);
        box(g, left + 1, b - 16, 54, 15, '#44617f');
        box(g, left + 1, b - 16, 54, 2, metal);
        for (let i = 0; i < 10; i++) box(g, left + 5 + i * 5, b - 11, 3, 2, (floor(s.t * 2) + i * 3) % 7 ? '#26344f' : [honey, mint][i % 2]);
      }
      box(g, X - 16, b - 6, 33, 6, ink);
      box(g, X - 3, b - 62, 7, 3, ink);
      box(g, X - 2, b - 61, 5, 3, s.alerts ? (s.t && floor(s.t * 2) % 2 ? '#ffb3a5' : coral) : '#2f8d70');
    },
  },
  laboratory: {
    side(g, x, b, s, i) {
      table(g, x + 4, b, 56, 18, paper);
      flask(g, x + 16, b - 18, [coral, honey, plum][i % 3], s, i);
      flask(g, x + 44, b - 18, [jade, blue][i % 2], s, i + 2);
      box(g, x + 8, b - 46, 46, 3, oak);
      for (let k = 0; k < 5; k++) box(g, x + 11 + k * 9, b - 52, 5, 6, bindings[(k + i) % 6]);
    },
    fill(g, x, b, s) {
      // Before and after, side by side: the same column, shorter on the right.
      for (const [d, level, color] of [[70, 44, '#d8483f'], [102, 17, mint]]) {
        box(g, x + d - 1, b - 60, 21, 60, ink);
        box(g, x + d, b - 59, 19, 52, '#173a48');
        box(g, x + d + 2, b - 8 - level, 15, level, color);
        box(g, x + d + 2, b - 8 - level, 15, 1, paper);
        for (let i = 0; i < 9; i++) box(g, x + d, b - 14 - i * 5, i % 2 ? 3 : 5, 1, '#ffffff88');
        for (let i = 0; i < 3; i++) box(g, x + d + 4 + i * 4, b - 9 - ((floor(s.t * 5) + i * 7) % level), 2, 2, '#ffffff66');
        box(g, x + d - 3, b - 7, 25, 7, metal);
      }
      line(g, x + 91, b - 52, x + 101, b - 52, 1, honey);
      box(g, x + 97, b - 54, 2, 5, honey);
      // A bench on either side: glassware, and the scales.
      table(g, x + 3, b, 60, 18, paper);
      flask(g, x + 14, b - 18, coral, s, 0);
      flask(g, x + 32, b - 18, honey, s, 1);
      flask(g, x + 50, b - 18, jade, s, 2);
      frame(g, x + 12, b - 58, 40, 24, '#1f4a42');
      for (let i = 0; i < 7; i++) box(g, x + 17 + i * 4, b - 40 - [3, 5, 4, 8, 7, 11, 13][i], 2, [3, 5, 4, 8, 7, 11, 13][i], mint);
      table(g, x + 129, b, 60, 18, paper);
      const tilt = round(2 * sin(s.t * 0.7));
      box(g, x + 158, b - 48, 2, 30, honey);
      box(g, x + 153, b - 20, 12, 2, honey);
      line(g, x + 143, b - 44 + tilt, x + 175, b - 44 - tilt, 2, honey);
      for (const [d, k] of [[143, tilt], [175, -tilt]]) {
        box(g, x + d, b - 43 + k, 1, 10, paper);
        box(g, x + d - 7, b - 33 + k, 15, 2, honey);
        box(g, x + d - 4, b - 37 + k, 8, 4, d === 143 ? '#d8483f' : mint);
      }
    },
  },
  workshop: {
    side(g, x, b, s, i) {
      box(g, x + 4, b - 50, 56, 50, ink);
      for (let j = 0; j < 3; j++) {
        box(g, x + 5, b - 49 + j * 16, 54, 14, dark);
        for (let k = 0; k < 4; k++) if (hash(`${i} ${j} ${k}`) % 5) folder(g, x + 7 + k * 13, b - 45 + j * 16, hash(`${k} ${j}`) % 2);
      }
    },
    fill(g, x, b, s) {
      gear(g, x + 22, b - 48, 9, s.t * 0.5, '#b98a5a');
      gear(g, x + 40, b - 40, 6, -s.t * 0.72, steel);
      // Folders ride the belt, and only leave the press with a stamp.
      const shift = floor(s.t * 9) % 32;
      for (let i = -1; i < 6; i++) {
        const u = x + 4 + i * 32 + shift;
        if (u > x + 2 && u < x + 172) folder(g, u, b - 24, u > x + 92);
      }
      box(g, x + 2, b - 15, 188, 7, ink);
      box(g, x + 3, b - 14, 186, 2, steel);
      for (let i = floor(s.t * 9) % 8; i < 186; i += 8) box(g, x + 3 + i, b - 14, 2, 1, ink);
      for (let i = 0; i < 12; i++) disc(g, x + 10 + i * 16, b - 10, 2, 2, metal);
      for (const d of [12, 90, 172]) box(g, x + d, b - 8, 5, 8, '#5c3f3c');
      const down = s.t ? max(0, sin(((shift + 8) / 32) * Math.PI * 2)) : 0;
      box(g, x + 74, b - 62, 40, 24, ink);
      box(g, x + 75, b - 61, 38, 22, '#a8563f');
      box(g, x + 75, b - 61, 38, 3, coral);
      box(g, x + 81, b - 53, 26, 9, paper);
      for (let i = 0; i < 4; i++) box(g, x + 84 + i * 5, b - 50, 3, 3, i < 3 ? '#2f8d70' : '#c9a97a');
      box(g, x + 91, b - 38, 6, 3 + round(down * 7), metal);
      box(g, x + 85, b - 35 + round(down * 7), 18, 4, steel);
      for (const d of [71, 114]) box(g, x + d, b - 62, 4, 62, '#5c3f3c');
      // Done, and still missing something.
      for (const [d, color] of [[126, jade], [156, coral]]) {
        box(g, x + d, b - 48, 28, 16, ink);
        box(g, x + d + 1, b - 47, 26, 14, color);
        for (let i = 0; i < 2; i++) box(g, x + d + 5 + i * 10, b - 44 + i, 8, 9, paper);
      }
    },
  },
  museum: {
    side(g, x, b, s, i) {
      frame(g, x + 10, b - 56, 42, 28, [blue, '#c9775a', jade][i % 3]);
      disc(g, x + 22, b - 46, 3, 3, honey);
      for (let k = 0; k < 34; k++) box(g, x + 14 + k, b - 33 - round(4 + 4 * sin(k * 0.3 + i)), 1, round(5 + 4 * sin(k * 0.3 + i)), '#2f6d63');
      box(g, x + 21, b - 14, 20, 14, ink);
      box(g, x + 22, b - 13, 18, 13, paper);
      disc(g, x + 31, b - 19, 4, 5, [honey, coral, mint][i % 3]);
    },
    fill(g, x, b, s) {
      frame(g, x + 6, b - 60, 46, 30, '#7fb0c9');
      disc(g, x + 40, b - 50, 4, 4, honey);
      for (let i = 0; i < 38; i++) box(g, x + 10 + i, b - 35 - round(6 + 5 * sin(i * 0.22)), 1, round(7 + 5 * sin(i * 0.22)), '#3f7a5d');
      // The latest launch, in the round.
      box(g, x + 76, b - 13, 40, 13, ink);
      box(g, x + 77, b - 12, 38, 12, paper);
      box(g, x + 86, b - 8, 20, 4, honey);
      for (let i = 0; i < 40; i++) {
        const r = i < 12 ? round(1 + i * 0.5) : 7;
        box(g, x + 96 - r, b - 58 + i, 2 * r, 1, i < 9 ? coral : paper);
        box(g, x + 96 - r, b - 58 + i, 2, 1, i < 9 ? '#ffb3a5' : '#ffffff');
      }
      disc(g, x + 95, b - 40, 3, 3, blue);
      for (const d of [-13, 7]) box(g, x + 96 + d, b - 28, 6, 12, coral);
      box(g, x + 91, b - 18, 10, 4, steel);
      box(g, x + 74, b - 62, 1, 49, '#ffffff44');
      box(g, x + 117, b - 62, 1, 49, '#ffffff44');
      box(g, x + 74, b - 62, 44, 1, '#ffffff44');
      // A garden that grows under glass, and the rope before it.
      box(g, x + 132, b - 14, 54, 14, ink);
      box(g, x + 133, b - 13, 52, 13, oak);
      box(g, x + 134, b - 15, 50, 3, '#4b3a3a');
      for (let i = 0; i < 7; i++) {
        const h = 10 + ((i * 7) % 18), sway = s.t ? round(sin(s.t + i)) : 0, X = x + 138 + i * 7;
        line(g, X, b - 15, X + sway, b - 15 - h, 1, '#4fb386');
        disc(g, X + sway, b - 16 - h, 2, 2, [coral, honey, paper, plum][i % 4]);
        box(g, X + 1, b - 18 - (h >> 1), 3, 1, jade);
      }
      for (const d of [58, 70, 122]) {
        box(g, x + d, b - 17, 2, 17, honey);
        disc(g, x + d, b - 18, 2, 2, honey);
      }
      for (let i = 0; i <= 12; i++) box(g, x + 58 + i, b - 15 + round(4 * sin((i / 12) * Math.PI)), 1, 2, '#b3405a');
    },
  },
  academy: {
    side(g, x, b, s, i) {
      for (let k = 0; k < 2; k++) frame(g, x + 6 + k * 27, b - 54, 23, 18, paper);
      for (let k = 0; k < 2; k++) disc(g, x + 17 + k * 27, b - 42, 2, 2, [coral, blue][(k + i) % 2]);
      table(g, x + 6, b, 50, 15);
      books(g, x + 12, b - 23, 16, 7, `desk ${i}`);
      box(g, x + 38, b - 18, 11, 2, paper);
    },
    fill(g, x, b, s) {
      // Tonight's lesson is a rising line.
      box(g, x + 52, b - 62, 88, 42, ink);
      box(g, x + 53, b - 61, 86, 40, oak);
      box(g, x + 56, b - 58, 80, 34, '#24524a');
      const drawn = s.t ? min(9, floor(s.t * 1.5) % 14) : 9, heights = [6, 9, 8, 13, 12, 17, 16, 21, 24, 26];
      for (let i = 0; i < drawn; i++) line(g, x + 62 + i * 7, b - 27 - heights[i], x + 69 + i * 7, b - 27 - heights[i + 1], 1, honey);
      box(g, x + 60, b - 27, 70, 1, paper);
      box(g, x + 60, b - 55, 1, 29, paper);
      box(g, x + 54, b - 20, 84, 2, wood);
      for (const [d, color] of [[60, paper], [68, coral], [120, honey]]) box(g, x + d, b - 22, 6, 2, color);
      // Certificates to the left, pins on cushions to the right.
      for (let i = 0; i < 2; i++) {
        frame(g, x + 6, b - 60 + i * 24, 38, 20, paper);
        for (let k = 0; k < 3; k++) box(g, x + 12, b - 55 + i * 24 + k * 3, 18 - k * 4, 1, '#8c7360');
        disc(g, x + 36, b - 48 + i * 24, 2, 2, i ? blue : coral);
      }
      box(g, x + 148, b - 60, 38, 46, ink);
      box(g, x + 149, b - 59, 36, 44, '#93465c');
      for (let i = 0; i < 9; i++) {
        const X = x + 156 + (i % 3) * 11, Y = b - 51 + floor(i / 3) * 13;
        disc(g, X, Y, 3, 3, ink);
        disc(g, X, Y, 2, 2, [honey, mint, coral, metal, paper][i % 5]);
        if (s.t && floor(s.t * 3) % 27 === i) box(g, X, Y - 1, 1, 1, '#ffffff');
      }
      for (const d of [62, 108]) {
        table(g, x + d, b, 24, 11);
        box(g, x + d + 6, b - 14, 11, 2, paper);
      }
      disc(g, x + 97, b - 5, 5, 5, blue);
      for (let i = 0; i < 6; i++) box(g, x + 93 + i, b - 8 + (i % 3), 3, 2, '#4fb386');
      table(g, x + 4, b, 42, 9);
    },
  },
  treasury: {
    side(g, x, b, s, i) {
      box(g, x + 4, b - 52, 56, 52, ink);
      for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) {
        box(g, x + 6 + k * 13, b - 50 + j * 12, 12, 11, '#8a94ad');
        box(g, x + 6 + k * 13, b - 50 + j * 12, 12, 1, '#c4cede');
        box(g, x + 11 + k * 13, b - 45 + j * 12, 2, 3, (i + j * 4 + k) % 5 ? ink : honey);
      }
    },
    fill(g, x, b, s) {
      // The turbine runs as fast as the office is busy.
      const pace = min(4, s.active / 3), turn = s.t * (0.4 + pace);
      box(g, x + 4, b - 12, 58, 12, ink);
      box(g, x + 5, b - 11, 56, 11, steel);
      disc(g, x + 32, b - 31, 22, 22, ink);
      disc(g, x + 32, b - 31, 20, 20, '#c98350');
      disc(g, x + 32, b - 31, 15, 15, '#1b2f45');
      for (let i = 0; i < 6; i++) {
        const a = (s.active ? turn : 0) + (i * Math.PI) / 3;
        line(g, x + 32, b - 31, round(x + 32 + 13 * cos(a)), round(b - 31 + 13 * sin(a)), 2, metal);
      }
      disc(g, x + 32, b - 31, 4, 4, honey);
      // One bulb for each person at work, up to twelve.
      line(g, x + 54, b - 31, x + 68, b - 31, 2, honey);
      box(g, x + 68, b - 62, 52, 40, ink);
      box(g, x + 69, b - 61, 50, 38, '#2b3350');
      for (let i = 0; i < 12; i++) {
        const X = x + 76 + (i % 4) * 12, Y = b - 55 + floor(i / 4) * 12;
        disc(g, X, Y, 4, 4, ink);
        disc(g, X, Y, 3, 3, i < s.active ? '#ffe3a0' : '#48506f');
        if (i < s.active) box(g, X - 1, Y - 2, 2, 2, '#ffffff');
      }
      dial(g, x + 80, b - 11, s.active / 12, '#2f8d70');
      dial(g, x + 107, b - 11, s.warned ? 0.95 : 0.3, coral);
      box(g, x + 92, b - 16, 4, 6, s.warned ? coral : jade);
      // The vault, and the change left on the counter.
      disc(g, x + 158, b - 32, 29, 29, ink);
      disc(g, x + 158, b - 32, 27, 27, '#8a94ad');
      disc(g, x + 158, b - 32, 21, 21, '#606b89');
      for (let i = 0; i < 10; i++) disc(g, round(x + 158 + 24 * cos(i * 0.628)), round(b - 32 + 24 * sin(i * 0.628)), 1, 1, paper);
      for (let i = 0; i < 3; i++) {
        const a = s.t * 0.15 + (i * Math.PI) / 3;
        line(g, round(x + 158 - 13 * cos(a)), round(b - 32 - 13 * sin(a)), round(x + 158 + 13 * cos(a)), round(b - 32 + 13 * sin(a)), 2, honey);
      }
      disc(g, x + 158, b - 32, 5, 5, honey);
      for (let k = 0; k < 3; k++) for (let i = 0; i < 2 + k * 2; i++) {
        box(g, x + 124 + k * 8 - 1, b - 3 - i * 2, 8, 3, ink);
        box(g, x + 124 + k * 8, b - 2 - i * 2, 6, 1, honey);
      }
    },
  },
  arcade: {
    side(g, x, b, s, i) {
      cabinet(g, x + 4, b, bindings[(i + 1) % 4], s, i);
      cabinet(g, x + 34, b, bindings[(i + 3) % 4], s, i + 1);
    },
    fill(g, x, b, s) {
      cabinet(g, x + 3, b, '#b3405a', s, 0);
      cabinet(g, x + 32, b, '#2f7d8c', s, 1);
      cabinet(g, x + 134, b, '#d08a3f', s, 2);
      cabinet(g, x + 163, b, '#5b5491', s, 3);
      // The machine in the middle takes cartridges.
      box(g, x + 64, b - 60, 64, 60, ink);
      box(g, x + 65, b - 59, 62, 58, '#d9cdb4');
      box(g, x + 65, b - 59, 62, 2, '#fff6df');
      box(g, x + 69, b - 55, 54, 32, ink);
      box(g, x + 71, b - 53, 50, 28, '#14344a');
      for (let i = 0; i < 5; i++) {
        const X = x + 75 + i * 9, up = s.t ? round(abs(sin(s.t * 3 + i)) * 3) : i % 2;
        box(g, X, b - 36 - up, 5, 8, [coral, honey, mint, plum, blue][i]);
        box(g, X + 1, b - 39 - up, 3, 3, paper);
      }
      box(g, x + 71, b - 28, 50, 1, mint);
      for (let i = 0; i < 28; i += 3) box(g, x + 71, b - 53 + i, 50, 1, '#ffffff0c');
      box(g, x + 76, b - 19, 26, 6, ink);
      box(g, x + 80, b - 22, 18, 6, coral);
      box(g, x + 83, b - 21, 12, 3, paper);
      for (const [d, color] of [[108, coral], [115, jade]]) disc(g, x + d, b - 16, 2, 2, color);
      box(g, x + 70, b - 8, 52, 2, '#b3a68c');
      box(g, x + 70, b - 5, 52, 2, '#b3a68c');
    },
  },
  utilities: {
    side(g, x, b, s, i) {
      for (const [y, color] of [[62, steel], [55, '#b8704a']]) {
        box(g, x, b - y, 64, 5, ink);
        box(g, x, b - y + 1, 64, 3, color);
        box(g, x + 12 + (i % 2) * 24, b - y - 1, 5, 7, metal);
      }
      box(g, x + 10, b - 34, 44, 34, ink);
      box(g, x + 11, b - 33, 42, 33, '#5b7285');
      for (let k = 0; k < 8; k++) {
        box(g, x + 15 + (k % 4) * 9, b - 28 + (k >> 2) * 13, 6, 9, ink);
        box(g, x + 16 + (k % 4) * 9, b - 27 + (k >> 2) * 13 + ((k + i) % 3 ? 0 : 4), 4, 3, (k + i) % 3 ? mint : coral);
      }
    },
    fill(g, x, b, s) {
      for (const [y, color] of [[62, steel], [55, '#b8704a']]) {
        box(g, x, b - y, 192, 5, ink);
        box(g, x, b - y + 1, 192, 3, color);
        for (const d of [30, 96, 160]) box(g, x + d, b - y - 1, 5, 7, metal);
      }
      // Spare screens, each on another corner of the office.
      box(g, x + 66, b - 47, 62, 33, ink);
      for (let i = 0; i < 6; i++) {
        const X = x + 68 + (i % 3) * 20, Y = b - 45 + (i > 2 ? 15 : 0);
        box(g, X, Y, 18, 13, '#1b3f55');
        box(g, X, Y + 9, 18, 4, '#28636a');
        for (let k = 0; k < 3; k++) box(g, X + 2 + k * 5, Y + 6, 3, 4, i * 3 + k < s.active ? honey : '#345a6b');
        box(g, X + 1 + (floor(s.t * 4 + i * 5) % 16), Y + 1, 1, 7, '#ffffff33');
      }
      table(g, x + 62, b, 70, 13);
      // Tools on their pegs, and the fuse board.
      box(g, x + 4, b - 46, 50, 30, ink);
      box(g, x + 5, b - 45, 48, 28, '#a8805a');
      for (let i = 0; i < 5; i++) {
        box(g, x + 10 + i * 9, b - 40, 2, 16, i % 2 ? steel : wood);
        box(g, x + 8 + i * 9, b - 42, 6, 4, [coral, metal, honey, metal, jade][i]);
      }
      table(g, x + 3, b, 52, 12);
      box(g, x + 12, b - 17, 14, 5, coral);
      box(g, x + 16, b - 19, 6, 2, ink);
      box(g, x + 140, b - 47, 46, 47, ink);
      box(g, x + 141, b - 46, 44, 46, '#5b7285');
      for (let i = 0; i < 8; i++) {
        const X = x + 146 + (i % 4) * 9, Y = b - 41 + (i >> 2) * 14, on = i !== 5;
        box(g, X, Y, 6, 10, ink);
        box(g, X + 1, Y + (on ? 1 : 6), 4, 3, on ? mint : coral);
      }
      dial(g, x + 163, b - 10, 0.45 + 0.08 * sin(s.t * 1.7), coral);
    },
  },
};
const span = 192;
// Everything between the walls: paper, skirting, furniture and the light from above.
function interior(g, id, x, y, w, h, s) {
  const b = y + h, [wall, skirting] = themes[id], left = x + ((w - span) >> 1);
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  box(g, x, y, w, h, wall);
  for (let i = left - 192 * 4; i < x + w; i += 16) if (i >= x) box(g, i, y, 1, h, '#ffffff0b');
  box(g, x, b - 7, w, 7, skirting);
  box(g, x, b - 8, w, 1, '#00000033');
  for (let i = 1; left - i * 64 > x - 64; i++) {
    rooms[id].side(g, left - i * 64, b - 2, s, i);
    rooms[id].side(g, left + span + (i - 1) * 64, b - 2, s, i + 2);
  }
  rooms[id].fill(g, left, b - 2, s);
  const shine = g.createLinearGradient(0, y, 0, b);
  shine.addColorStop(0, '#ffe8a04d');
  shine.addColorStop(1, '#ffe8a000');
  box(g, x, y, w, h, shine);
  g.restore();
}

// The view at the head of a room's page.
export function drawVignette(g, id, w, h, s) {
  interior(g, id, 0, 0, w, h - 4, s);
  box(g, 0, h - 4, w, 4, '#8f5b52');
  box(g, 0, h - 4, w, 1, honey);
}

// Three floors standing on the street. The bridge comes in level with the middle one.
const storeys = [[45, 98], [143, 98], [241, 105]], sign = 9;
export const plots = wings.map(({ id }, i) => {
  const [y, h] = storeys[floor(i / 3)];
  return { id, x: 24 + (i % 3) * 200, y, w: 192, h };
});

// The covered bridge between the two houses, `from` one edge of a view to its wall.
const deck = { y: 206, h: 35 };
export function drawBridge(g, x, w, chosen) {
  const { y, h } = deck;
  box(g, x, y, w, h, ink);
  box(g, x, y + 1, w, 4, '#8b5a68');
  box(g, x, y + 1, w, 1, honey);
  box(g, x, y + 5, w, h - 14, '#ffd58e');
  box(g, x, y + 5, w, 7, '#ffe8b0');
  for (let i = 0; i < w; i += 14) {
    box(g, x + i, y + 5, 2, h - 14, ink);
    box(g, x + i + 5, y + 12, 6, 1, '#e0a267');
  }
  box(g, x, y + h - 9, w, 8, '#8f5b52');
  box(g, x, y + h - 9, w, 1, honey);
  if (chosen) for (const Y of [y - 1, y + h]) box(g, x, Y, w, 1, '#ffe8a0');
  return { x, y, w, h };
}

// The east wing, cut open. Returns the hit boxes, backmost first.
export function drawWing(g, c) {
  const sky = city(g, c.light, c.now), dusk = 1 - min(1, max(0, c.light.day)), hits = [];
  street(g, sky, dusk, [6, 632]);
  const last = plots.at(-1), right = last.x + last.w, foot = last.y + last.h, s = { ...c.state, t: c.p, sky };
  hits.push({ ...drawBridge(g, 0, 20, c.hover === 'bridge'), w: 24, place: 'tower' });
  // Roof: planters, a water tank, and the glass cab of the control tower over its room.
  const roof = plots[0].y;
  box(g, 18, roof - 4, right - 12, 5, ink);
  box(g, 18, roof - 5, right - 12, 1, honey);
  for (const X of [40, 62, 84, 556, 580, 602]) plant(g, X, roof - 5);
  for (const d of [0, 26]) line(g, 118 + d, roof - 5, d ? 141 : 121, roof - 16, 2, ink);
  box(g, 114, roof - 33, 36, 18, ink);
  box(g, 115, roof - 32, 34, 16, '#a5624f');
  for (let i = 0; i < 6; i++) box(g, 120 + i * 5, roof - 32, 1, 16, '#7d4a48');
  for (let i = 0; i < 5; i++) box(g, 114 + i * 4, roof - 34 - i, 36 - i * 8, 1, coral);
  box(g, 276, roof - 30, 88, 26, ink);
  box(g, 278, roof - 27, 84, 17, sky.sky);
  box(g, 278, roof - 18, 84, 8, sky.horizon);
  for (let i = 0; i < 7; i++) box(g, 283 + i * 12, roof - 28, 2, 20, ink);
  box(g, 278, roof - 9, 84, 4, '#44617f');
  box(g, 272, roof - 33, 96, 5, ink);
  box(g, 273, roof - 32, 94, 2, coral);
  const sweep = round(13 * (s.t ? abs(sin(s.t * 1.1)) : 0.8));
  box(g, 319, roof - 41, 2, 8, ink);
  box(g, 320 - sweep, roof - 43, 1 + 2 * sweep, 3, paper);
  box(g, 344, roof - 41, 5, 8, ink);
  box(g, 345, roof - 40, 3, 4, s.alerts ? coral : '#2f8d70');

  box(g, 18, roof, right - 12, foot - roof, ink);
  plots.forEach(({ id, x, y, w, h }, i) => {
    const b = y + h - sign, chosen = c.hover === id;
    interior(g, id, x, y + 1, w, h - sign - 1, s);
    // Lamps hang where a page's narrow view has no room for them.
    for (const X of [x + 34, x + w - 34]) {
      box(g, X, y + 1, 1, 8, ink);
      box(g, X - 5, y + 9, 11, 3, honey);
      box(g, X - 3, y + 12, 7, 1, '#fff0c0');
    }
    box(g, x - 4, b, w + 8, sign, '#8f5b52');
    box(g, x - 4, b, w + 8, 1, honey);
    if (chosen) for (const [X, Y, W, H] of [[x - 2, y, w + 4, 1], [x - 2, y + h - 1, w + 4, 1], [x - 2, y, 2, h], [x + w, y, 2, h]]) box(g, X, Y, W, H, '#ffe8a0');
    const note = c.notes[id];
    c.labels.push({ text: wings[i].name, x: x + 3, y: b + 5, size: 6.2, color: '#ffedc4', width: note ? 110 : w - 8, align: 'left' });
    if (note) c.labels.push({ text: note.text, x: x + w - 42, y: b + 5, size: 6, color: ink, bg: coral, width: 80 });
    hits.push({ x: x - 4, y, w: w + 8, h, wing: id });
  });
  return hits;
}
