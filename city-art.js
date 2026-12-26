// Shared tools for everything outside the office: dusk-tinted colors, painted
// layers and a pen that works in world pixels directly on the camera's canvas.
import { box, stripe } from './workbench.js';

const { round, floor, max, min } = Math;
export const clamp = (v, a = 0, b = 1) => max(a, min(b, v));
export const warm = '#f2ae67',
  ink = '#14132a';

export function blend(a, b, k) {
  const x = parseInt(a.slice(1), 16),
    y = parseInt(b.slice(1), 16);
  let out = 0;
  for (const shift of [16, 8, 0]) {
    const u = (x >> shift) & 255;
    out = (out << 8) | round(u + (((y >> shift) & 255) - u) * k);
  }
  return '#' + out.toString(16).padStart(6, '0');
}

// Twilight, day, night. Always a little darker than the room it surrounds.
const hues = {
  zenith: ['#25264f', '#2f5a78', '#090e24'],
  sky: ['#634468', '#5d8b9d', '#181a40'],
  horizon: ['#c97f69', '#a9b7a6', '#3b2d5a'],
  cloud: ['#8b566f', '#9ab8ba', '#2a2850'],
  cloudShade: ['#5d4163', '#6d929f', '#1c1c3e'],
  haze: ['#7c5c74', '#7f9da6', '#2b2c50'],
  hill: ['#6a4869', '#66909b', '#221f48'],
  far: ['#594066', '#557c90', '#1c1e43'],
  farEdge: ['#85566f', '#789ba5', '#2a2c59'],
  mid: ['#41334f', '#40637a', '#171a3a'],
  midEdge: ['#6f4a64', '#628799', '#262b54'],
  low: ['#30283f', '#34536a', '#10132d'],
  near: ['#573c4c', '#5f6973', '#241f3c'],
  nearSide: ['#3d2f43', '#465664', '#19182f'],
  plaster: ['#4a4c5f', '#5d7d83', '#1c2a42'],
  plasterSide: ['#35384c', '#46636d', '#141f34'],
  brick: ['#6a434b', '#80594f', '#33243d'],
  brickLight: ['#7f5152', '#936b59', '#3f2b46'],
  mortar: ['#523643', '#694a49', '#281d34'],
  side: ['#4a3341', '#604746', '#231a32'],
  sideLight: ['#583c47', '#70534d', '#2c213b'],
  sideMortar: ['#3a2a39', '#4e3c40', '#1a152a'],
  trim: ['#8a6055', '#a5826a', '#4b3749'],
  glass: ['#3b3b5c', '#547d8f', '#161a37'],
  gleam: ['#7f6480', '#8fb5bb', '#2b3560'],
  deck: ['#4f4a60', '#66737a', '#25273f'],
  deckLine: ['#403c52', '#566369', '#1d1f36'],
  deckLight: ['#686075', '#7e8c90', '#33364f'],
  metal: ['#566479', '#728c98', '#2c3854'],
  metalLight: ['#8693a0', '#9fb6bb', '#475a78'],
  metalDark: ['#343d55', '#485e6c', '#1a2239'],
  oak: ['#94624e', '#a87a56', '#503748'],
  oakDark: ['#673f41', '#785346', '#352538'],
  soil: ['#4a3034', '#56403a', '#251b2a'],
  mist: ['#392e50', '#456576', '#11152f'],
  snow: ['#c5bfd6', '#d9e5ea', '#8794bd'],
};
// Sunrise is not sunset run backwards: the air is still cool and clean, the light pink
// before it is gold, and hardly anybody is up.
const dawns = {
  zenith: '#3a4d88', sky: '#8a7ab6', horizon: '#f7bd9c', cloud: '#dba0ac', cloudShade: '#8d759f',
  haze: '#a48cae', hill: '#8576a2', far: '#74699c', farEdge: '#ab92b6', mid: '#4d4b76', midEdge: '#8274a0',
  low: '#3a3a61', near: '#5c4a63', nearSide: '#45405f', glass: '#5a6796', gleam: '#b3abd0', mist: '#4a4672',
};
export function palette(light) {
  const pal = {};
  for (const key in hues) {
    const [dusk, day, night] = hues[key];
    pal[key] = blend(blend(light.dawn ? (dawns[key] ?? dusk) : dusk, day, clamp(light.day)), night, clamp(light.night));
  }
  // The share of windows lit across town, and how strongly they glow.
  pal.awake = 0.12 + (light.dawn ? 0.2 : 0.42) * (1 - clamp(light.day)) + 0.04 * clamp(light.night);
  pal.lamp = blend(warm, pal.glass, 0.2 + 0.35 * clamp(light.day));
  return pal;
}

const greens = {
  spring: ['#4f8d67', '#7ab87c', '#f0a3ae'],
  summer: ['#397c63', '#62a86c', '#f0bd68'],
  autumn: ['#95533f', '#ce7a43', '#e9ad57'],
  winter: ['#3c6660', '#5c8a7c', '#d85f5c'],
};
// Leaf, highlight and blossom, in the light of the hour.
export function leaves(season, light) {
  const dim = 0.5 * clamp(light.night) + 0.18 * (1 - clamp(light.day)) * (1 - clamp(light.night));
  return greens[season].map((c) => blend(c, ink, dim));
}

export function dice(seed) {
  return (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return floor((seed / 4294967296) * n);
  };
}
// A fixed fraction for any whole number.
export function hash(n) {
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
  n = Math.imul(n ^ (n >>> 12), 0x297a2d39);
  return ((n ^ (n >>> 15)) >>> 0) / 4294967296;
}

// One painting per name, redone only when its key changes.
const paintings = new Map();
export function painted(name, key, w, h, paint) {
  let entry = paintings.get(name);
  if (entry?.key === key) return entry.canvas;
  if (!entry) paintings.set(name, (entry = { canvas: document.createElement('canvas') }));
  entry.key = key;
  entry.canvas.width = w;
  entry.canvas.height = h;
  paint(entry.canvas.getContext('2d'), w, h);
  return entry.canvas;
}
// A flat wall fades into `air` toward the street: from `start` pixels down, over `span` more,
// until `most` of it is gone. In bands, each dithered only where it meets the next.
const grain = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5],
  bands = 9;
export function sink(g, w, h, air, start, span, most) {
  const image = g.getImageData(0, 0, w, h),
    { data } = image,
    to = [1, 3, 5].map((i) => parseInt(air.slice(i, i + 2), 16));
  for (let y = start; y < h; y++) {
    const depth = min(1, (y - start) / span) * bands,
      band = floor(depth),
      edge = (depth - band - 0.65) * 46;
    for (let x = 0; x < w; x++) {
      const k = (most * min(bands, band + (edge > grain[(y & 3) * 4 + (x & 3)]))) / bands,
        i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) data[i + c] += (to[c] - data[i + c]) * k;
    }
  }
  g.putImageData(image, 0, 0);
}
// Walls are painted flat and then sheared onto the building's 2:1 slope.
export function wall(g, x, y, w, h, dir, paint) {
  const flat = document.createElement('canvas');
  flat.width = w;
  flat.height = h;
  paint(flat.getContext('2d'), w, h);
  for (let i = 0; i < w; i += 2) g.drawImage(flat, i, 0, 2, h, x + i, y + (dir * i) / 2, 2, h);
}

const glyphs = {
  A: '01110100011000111111100011000110001',
  E: '11111100001000011110100001000011111',
  F: '11111100001000011110100001000010000',
  H: '10001100011000111111100011000110001',
  O: '01110100011000110001100011000101110',
  R: '11110100011000111110101001001010001',
  S: '01111100001000001110000010000111110',
  T: '11111001000010000100001000010000100',
  U: '10001100011000110001100011000101110',
};
// `slope` is 0 for flat lettering and 1 for a sign that follows the roof.
export function letter(g, char, x, y, size, color, slope = 0) {
  const rows = glyphs[char];
  for (let i = 0; i < 35; i++) {
    if (rows[i] === '0') continue;
    const u = (i % 5) * size,
      v = floor(i / 5) * size;
    if (slope) stripe(g, x + u, y + v + floor(u / 2), size, size, color);
    else box(g, x + u, y + v, size, size, color);
  }
}

// Speaks enough of the canvas API for box, disc, line, slab and stripe.
export class Pen {
  aim(ctx, W, H, s, ox, oy) {
    this.ctx = ctx;
    this.W = W;
    this.H = H;
    this.s = s;
    this.ox = ox;
    this.oy = oy;
    this.left = -ox / s;
    this.right = (W - ox) / s;
    this.top = -oy / s;
    this.bottom = (H - oy) / s;
    return this;
  }
  set fillStyle(color) {
    this.ctx.fillStyle = color;
  }
  set globalAlpha(k) {
    this.ctx.globalAlpha = k;
  }
  // Rounding both edges leaves no seams between neighbours.
  fillRect(x, y, w, h) {
    if (x > this.right || y > this.bottom || x + w < this.left || y + h < this.top) return;
    const { s } = this,
      a = round(this.ox + x * s),
      b = round(this.oy + y * s);
    this.ctx.fillRect(a, b, max(1, round(this.ox + (x + w) * s) - a), max(1, round(this.oy + (y + h) * s) - b));
  }
  image(art, x, y) {
    if (x > this.right || y > this.bottom || x + art.width < this.left || y + art.height < this.top) return;
    const { s } = this,
      a = round(this.ox + x * s),
      b = round(this.oy + y * s);
    this.ctx.drawImage(art, a, b, round(this.ox + (x + art.width) * s) - a, round(this.oy + (y + art.height) * s) - b);
  }
  glow(x, y, w, h, color) {
    if (x - w > this.right || y - h > this.bottom || x + w < this.left || y + h < this.top) return;
    const { ctx, s } = this;
    ctx.save();
    ctx.translate(this.ox + x * s, this.oy + y * s);
    ctx.scale(w * s, h * s);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, color);
    g.addColorStop(1, color.slice(0, 7) + '00');
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
}
