import { box, disc, line, slab, stripe } from './workbench.js';
import { floorDepth, floorWidth, originX, project } from './campus.js';
import { barLife, greenery, lanterns, lately } from './lounge.js';

// The shell in detail: what is worn into the floor, runs along the walls or lies
// flat enough to walk over. Nothing here stands where people walk.
const ink = '#201c37',
  cream = '#fff2c7',
  copper = '#d98a5b';
const { floor, round, abs, sin } = Math;

// Plank coordinates that no rug, tile or tatami covers.
const rugs = [
  [98, 396, 25, 105],
  [88, 386, 138, 218],
];
function bare(u, v, w) {
  if (u < 96 || u + w > floorWidth - 3) return false;
  if (v > 238 && (v - 242) % 60 < 43 && u < 425) return false;
  return !rugs.some(([a, b, c, d]) => u + w > a && u < b && v > c && v < d);
}
let seed;
const roll = (n) => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return floor((seed / 4294967296) * n);
};
function planks(g, depth) {
  seed = 4177;
  for (let n = 0; n < 190 + (depth >> 1); n++) {
    const u = 96 + roll(floorWidth - 100), v = 3 + roll(depth / 10) * 10 + roll(4), kind = roll(9);
    if (v > depth - 4 || !bare(u, v, 16)) continue;
    const [x, y] = project([u, v]);
    if (kind < 2) {
      // A knot, with the grain parting round it.
      stripe(g, x - 6, floor(y) - 3, 13, 1, '#a7624a66');
      box(g, x - 2, floor(y) - 1, 5, 3, '#c08058');
      box(g, x - 3, floor(y), 7, 1, '#c08058');
      box(g, x - 1, floor(y), 3, 1, '#8d5546');
      stripe(g, x - 5, floor(y) + 1, 12, 1, '#a7624a55');
    } else if (kind < 4) {
      // Pegs at the butt of a board.
      box(g, x, floor(y) + 1, 2, 1, '#8f5746');
      box(g, x - 4, floor(y) + 3, 2, 1, '#8f5746');
    } else if (kind === 4) {
      // A chair was dragged here once.
      stripe(g, x, floor(y), 9 + roll(8), 1, '#fff0c844', roll(2) ? 1 : -1);
    } else {
      stripe(g, x, floor(y), 8 + roll(9), 1, kind === 5 ? '#ffe9bd55' : '#a4584533');
    }
  }
  // The varnish has gone from the middle of the aisles.
  for (const [u, v, w] of [[108, 113, 300], [104, 226, 300]]) {
    const [x, y] = project([u, v]);
    slab(g, x, floor(y), w, 9, 0, '#ffe7b41c');
    slab(g, x + 14, floor(y) + 8, w - 34, 4, 0, '#ffe7b41c');
  }
}

function socket(g, x, y, dir, used) {
  stripe(g, x, y, 7, 6, ink, dir);
  stripe(g, x + 1, y, 5, 5, '#f3e4c4', dir);
  box(g, x + 2, y + 1 + (dir > 0 ? 1 : -1), 1, 2, ink);
  box(g, x + 4, y + 1 + (dir > 0 ? 2 : -2), 1, 2, ink);
  if (used) {
    box(g, x + 1, y + 2, 3, 3, ink);
    line(g, x + 2, y + 5, x + 2, y + 9, 1, ink);
  }
}
const wallTop = (x) => 6 + abs(x - originX) / 2;
function walls(g) {
  const right = floorWidth, left = floorDepth;
  // Their thickness, seen from above, with a coping in cool metal.
  for (const [x, y, w, dir] of [[originX - left, 6 + left / 2, left, -1], [originX, 6, right, 1]]) {
    stripe(g, x, y - 5, w, 5, ink, dir);
    stripe(g, x, y - 4, w, 3, '#3f7c84', dir);
    stripe(g, x, y - 4, w, 1, '#a5dccd', dir);
    // Skirting: a shoe of oak, and the seam where wall meets floor.
    stripe(g, x, y + 66, w, 2, '#c07a52', dir);
    stripe(g, x, y + 66, w, 1, '#f3b676', dir);
    stripe(g, x, y + 69, w, 2, '#2a203f77', dir);
    stripe(g, x, y + 71, w, 3, '#2a203f38', dir);
    stripe(g, x, y + 74, w, 4, '#2a203f1c', dir);
  }
  // The two copings meet under a small cap.
  box(g, originX - 4, 0, 9, 7, ink);
  box(g, originX - 3, 1, 7, 5, '#3f7c84');
  box(g, originX - 3, 1, 7, 1, '#a5dccd');
  // Where the left wall is cut away you see how solid it is.
  const end = originX - left;
  box(g, end - 5, 149, 6, 71, ink);
  box(g, end - 4, 151, 4, 67, '#2b5f6a');
  box(g, end - 4, 151, 1, 67, '#5da09d');
  box(g, end - 3, 209, 3, 9, copper);
  // Conduit under the sill, on saddles, dropping to each outlet.
  for (const [x, w, dir] of [[258, 68, -1], [488, 268, 1], [104, 104, -1]]) {
    const y = wallTop(x) + 59;
    stripe(g, x, y, w, 2, '#8a4e43', dir);
    stripe(g, x, y, w, 1, '#eeb083', dir);
    for (let i = 6; i < w; i += 31) box(g, x + i, floor(y + (dir * i) / 2) - 1, 2, 4, '#5a3440');
  }
  for (const [x, dir, used] of [[121, -1], [274, -1, true], [350, 1], [500, 1, true], [548, 1], [712, 1, true]])
    socket(g, x, floor(wallTop(x)) + 61, dir, used);
}

// A brass floor box under each desk and the flat lead that feeds it.
function wiring(g) {
  for (const [u, v, w] of [[118, 23, 250], [96, 219, 262]]) {
    const [x, y] = project([u, v]);
    stripe(g, x, floor(y), w, 2, '#5a3c48');
    stripe(g, x, floor(y), w, 1, '#c79a84');
    for (let i = 24; i < w; i += 104) {
      const a = x + i, b = floor(y) + (i >> 1);
      slab(g, a, b - 2, 9, 7, 0, ink);
      slab(g, a, b - 1, 7, 5, 0, '#e0a55c');
      slab(g, a, b, 4, 3, 0, '#7a4f44');
      box(g, a + 1, b + 1, 1, 1, '#7ff7c8');
    }
  }
}

// Shadows that tie down the furniture painted over this floor.
function contact(g) {
  for (const [x, y, u, v] of [
    [213, 160, 27, 74], // coffee bar
    [302, 88, 22, 31], // arcade
    [569, 190, 95, 21], // library
    [548, 185, 12, 16], // ladder
  ]) {
    slab(g, x, y, u, v, 0, '#1f1b3a33');
    slab(g, x, y, u - 3, v - 3, 0, '#1f1b3a33');
  }
  disc(g, 128, 221, 52, 22, '#1f1b3a3a');
  disc(g, 13, 246, 10, 4, '#1f1b3a44');
  disc(g, 107, 237, 10, 4, '#1f1b3a44');
}

// The lobby is where a lead meets new people: a round rug marks the circle.
function lobby(g) {
  const [x, y] = project([70, 112]).map(floor);
  disc(g, x, y + 1, 38, 19, '#1f3f4a88');
  disc(g, x, y, 37, 18, '#263c55');
  disc(g, x, y, 35, 17, '#f0b26b');
  disc(g, x, y, 33, 16, '#c85f57');
  disc(g, x, y, 26, 12, '#ffdb98');
  disc(g, x, y, 24, 11, '#3e8b86');
  disc(g, x, y, 14, 6, '#ffdb98');
  disc(g, x, y, 12, 5, '#c85f57');
  // Twelve stitched marks, one for each seat at a round table.
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    box(g, x + round(29 * Math.cos(a)) - 1, y + round(14 * sin(a)), 3, 1, cream);
    if (i % 3 === 0) box(g, x + round(19 * Math.cos(a)) - 1, y + round(8.5 * sin(a)), 3, 2, '#9fd8bd');
  }
  disc(g, x, y, 3, 1, cream);
  // Bristle mat in front of the elevator.
  const [a, b] = project([14, 86]).map(floor);
  slab(g, a, b, 19, 28, 0, ink);
  slab(g, a, b + 1, 17, 26, 0, '#7a5a4c');
  for (let i = 3; i < 26; i += 3) stripe(g, a - i, b + 1 + ((i + 1) >> 1), 17, 1, '#a07a5e');
}

// Fringes and worn patches on the long wool runners.
function textiles(g, depth) {
  for (const [u, v, w, h] of [[100, 27, 294, 76], [90, 140, 294, 76]]) {
    for (let i = 2; i < h; i += 4) {
      const [x, y] = project([u, v + i]).map(floor), [X, Y] = project([u + w, v + i]).map(floor);
      box(g, x - 3, y - 1, 3, 1, '#ecdcb6');
      box(g, X, Y, 3, 1, '#ecdcb6');
    }
  }
  for (let v = 262; v + 20 <= depth; v += 60) for (let i = 2; i < 40; i += 4) {
    const [x, y] = project([92, v - 20 + i]).map(floor), [X, Y] = project([423, v - 20 + i]).map(floor);
    box(g, x - 3, y - 1, 3, 1, '#ffd9a0');
    box(g, X, Y, 3, 1, '#ffd9a0');
  }
}

// Once, at the end of the static room. `extra` is how far the floor reaches
// beyond its usual depth.
export function drawInterior(g, extra = 0) {
  const depth = floorDepth + extra;
  planks(g, depth);
  textiles(g, depth);
  wiring(g);
  lobby(g);
  contact(g);
  walls(g);
}

const gusts = { storm: 2.4, wind: 2.4, rain: 1.4, snow: 1.3 };
// Every frame, behind the people. `t` is 0 while motion is paused.
export function animateInterior(g, actors, t, { weather, light } = {}) {
  const wind = gusts[weather] ?? 1;
  lanterns(g, t, wind, !(light?.day === 1));
  greenery(g, t, wind);
  barLife(g, t, actors.some((a) => a.action === 'coffee'));
  lately(g, actors, t);
}
