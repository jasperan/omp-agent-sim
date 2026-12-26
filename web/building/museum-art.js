// The museum's rooms, seen from the front like the shared rooms in the building.
// Everything on show stands for a record; the furniture around it is only furniture.
import { box, disc, line } from '../scene/workbench.js';
import { hash } from '../crew/profiles.js';

export const width = 560, height = 240;
const ink = '#201c37', oak = '#8a4f42', oakLight = '#c07a4c', oakDark = '#5f3439', honey = '#ffc272', gold = '#ffda80', paper = '#fff3cd',
  mint = '#85facd', jade = '#3fae86', pine = '#247058', coral = '#ff8271', steel = '#7f9fc4', metal = '#3d5272', glass = '#a9e3ea';
const { floor, round, sin, min, max } = Math;
const dyes = [
  ['#a9425a', '#ffb0a0'], ['#2f7c80', '#98edcf'], ['#b5653a', '#ffd58a'],
  ['#5a5fb8', '#c3c6ff'], ['#8a4b8f', '#f2b2dc'], ['#3a709c', '#a9e0f7'],
];
export const dyeOf = (seed) => dyes[seed % dyes.length];
// The same scatter every time, so nothing shimmers between two frames.
const scatter = (seed, i) => {
  let n = Math.imul(seed * 31 + i + 1, 2654435761);
  n = Math.imul(n ^ (n >>> 15), 2246822519);
  return ((n ^ (n >>> 13)) >>> 8) % 1000 / 1000;
};

function framed(g, x, y, w, h, fill, edge = ink) {
  box(g, x, y, w, h, edge);
  box(g, x + 1, y + 1, w - 2, h - 2, fill);
}

// ——— Sky ———
const skies = {
  day: { bands: ['#5aa7cf', '#7dbfd6', '#a8d8d9', '#d5ebd8'], far: '#7fb0bd', near: '#5b8ba1', lit: '#d5ebd8', night: false },
  dusk: { bands: ['#4a4a86', '#8a5a92', '#d37a7d', '#ffb27a'], far: '#7c4f7d', near: '#533d68', lit: gold, night: true },
  night: { bands: ['#141b3a', '#1b2549', '#26345c', '#34466e'], far: '#1d2748', near: '#151b36', lit: gold, night: true },
};
export function skyAt(hour) {
  return hour >= 8 && hour < 17 ? skies.day : (hour >= 17 && hour < 20) || (hour >= 6 && hour < 8) ? skies.dusk : skies.night;
}
function sky(g, x, y, w, h, pal, p) {
  const band = h / pal.bands.length;
  pal.bands.forEach((color, i) => {
    box(g, x, y + floor(i * band), w, Math.ceil(band), color);
    // A row of broken pixels softens the step between two bands.
    if (i) for (let u = i % 2; u < w; u += 2) box(g, x + u, y + floor(i * band) - 1, 1, 1, color);
  });
  if (pal === skies.night) {
    for (let i = 0; i < w / 14; i++) {
      const u = floor(scatter(41, i) * w), v = floor(scatter(97, i) * h * 0.55);
      if (sin(p * 1.3 + i) > -0.85) box(g, x + u, y + v, 1, 1, i % 5 ? '#c3c6ff' : paper);
    }
    disc(g, x + w - 34, y + 22, 9, 9, paper);
    disc(g, x + w - 30, y + 19, 8, 8, pal.bands[0]);
  } else disc(g, x + w - 36, y + (pal === skies.day ? 24 : h - 44), 10, 10, pal === skies.day ? '#fff6d8' : gold);
}
function cloud(g, x, y, color) {
  disc(g, x, y, 9, 3, color);
  disc(g, x + 9, y - 3, 8, 5, color);
  disc(g, x + 19, y, 10, 3, color);
}
function skyline(g, x, base, w, seed, color, tall, windows) {
  for (let u = 0, i = 0; u < w; i++) {
    const wide = min(w - u, 14 + floor(scatter(seed, i) * 18)), h = floor(tall * (0.4 + 0.6 * scatter(seed, i + 50)));
    box(g, x + u, base - h, wide, h, color);
    if (i % 3 === 0) box(g, x + u + 4, base - h - 5, 1, 5, color);
    if (windows) for (let v = base - h + 4; v < base - 3; v += 6) for (let s = 3; s < wide - 3; s += 5)
      if (scatter(seed + i, v * 3 + s) > 0.72) box(g, x + u + s, v, 2, 2, windows);
    u += wide;
  }
}

// ——— Plants ———
const growthHeight = [0, 9, 24, 42, 62, 82, 102, 122];
const leaves = [
  [pine, jade, '#7ddf9c', '#ffc0c4'],
  ['#8d3b34', '#d4603f', '#ffa35c', '#fff3cd'],
  ['#1f5a52', '#2f8c74', '#6fd0a0', '#ffd58a'],
];
function foliage(g, x, y, rx, ry, [dark, mid, light], seed) {
  disc(g, x, y, rx + 1, ry + 1, ink);
  disc(g, x, y, rx, ry, dark);
  disc(g, x - 1, y - 1, max(1, rx - 2), max(1, ry - 2), mid);
  for (let i = 0; i < rx * 1.6; i++) {
    const a = scatter(seed, i) * 6.28, r = Math.sqrt(scatter(seed, i + 40)) * 0.8,
      u = round(x + Math.cos(a) * rx * r), v = round(y + sin(a) * ry * r);
    box(g, u, v, 2, 1, v < y - ry * 0.1 ? light : dark);
  }
}
function dots(g, x, y, rx, ry, count, seed, draw) {
  for (let i = 0; i < count; i++) {
    const a = scatter(seed, i + 9) * 6.28, r = 0.35 + 0.6 * scatter(seed, i + 70);
    draw(round(x + Math.cos(a) * rx * r), round(y + sin(a) * ry * r));
  }
}
const blossom = (g, color) => (x, y) => {
  box(g, x - 1, y, 3, 1, color);
  box(g, x, y - 1, 1, 3, color);
  box(g, x, y, 1, 1, gold);
};
const berry = (g) => (x, y) => {
  box(g, x - 1, y - 1, 4, 4, ink);
  box(g, x, y, 2, 2, '#ff9d3c');
  box(g, x, y, 1, 1, paper);
};
const sprout = (g, x, y) => {
  box(g, x, y - 8, 2, 8, jade);
  for (const [u, v, color] of [[-4, -9, jade], [2, -11, '#7ddf9c']]) {
    box(g, x + u - 1, y + v - 1, 6, 4, ink);
    box(g, x + u, y + v, 4, 2, color);
  }
};
const species = [
  // Orchard tree and maple share their build, never their leaves.
  tree(0), tree(1),
  function sunflower(g, x, y, stage, seed, { blooms, fruit, sway }) {
    const heads = [0, 0, 1, 1, 2, 3, 3, 5][stage], tall = growthHeight[stage];
    for (let i = 0; i < heads; i++) {
      const u = x + [0, -13, 13, -22, 23][i], h = round(tall * [0.94, 0.74, 0.62, 0.46, 0.38][i]), top = y - h, lean = round(sway * (h / 60)), r = stage > 4 && !i ? 7 : 5;
      line(g, u, y, u + lean, top, 3, ink);
      line(g, u, y, u + lean, top, 1, jade);
      for (let v = 10, side = i % 2 ? 1 : -1; v < h - 10; v += 11, side = -side) {
        disc(g, u + side * 5, y - v, 4, 2, ink);
        disc(g, u + side * 5, y - v, 3, 1, side > 0 ? '#7ddf9c' : jade);
      }
      // Closed buds until something is released.
      const open = i < max(blooms, 0);
      if (!open) {
        disc(g, u + lean, top, 4, 4, ink);
        disc(g, u + lean, top, 3, 3, jade);
        box(g, u + lean - 1, top - 3, 3, 3, gold);
        continue;
      }
      disc(g, u + lean, top, r + 2, r + 2, ink);
      disc(g, u + lean, top, r + 1, r + 1, '#f2a03c');
      for (let k = 0; k < 8; k++) box(g, round(u + lean + Math.cos(k * 0.785) * r), round(top + sin(k * 0.785) * r), 2, 2, gold);
      disc(g, u + lean, top, r - 2, r - 2, '#6d4032');
      box(g, u + lean - 2, top - 2, 2, 2, '#a8663f');
    }
    for (let i = 0; i < min(fruit, 4); i++) berry(g)(x - 9 + i * 6, y - 4);
  },
  function cactus(g, x, y, stage, seed, { blooms, fruit }) {
    const h = round(growthHeight[stage] * 0.86), w = 5 + round(stage * 1.4);
    const column = (u, top, bottom, wide) => {
      box(g, u - 1, top + 2, wide + 2, bottom - top - 2, ink);
      box(g, u + 1, top, wide - 2, 2, ink);
      box(g, u, top + 2, wide, bottom - top - 2, pine);
      box(g, u + 1, top + 1, wide - 2, bottom - top - 1, jade);
      for (let i = 2; i < wide - 1; i += 3) box(g, u + i, top + 3, 1, bottom - top - 4, '#7ddf9c');
      for (let v = top + 5; v < bottom - 2; v += 5) box(g, u + (v % 2 ? 1 : wide - 2), v, 1, 1, paper);
    };
    const tips = [[x, y - h]];
    column(x - (w >> 1), y - h, y, w);
    if (stage > 3) for (const side of stage > 5 ? [-1, 1] : [1]) {
      const top = y - round(h * (side > 0 ? 0.82 : 0.68)), low = y - round(h * 0.4), u = x + side * (w + 5) - 3;
      box(g, min(x, u) , low - 6, Math.abs(u - x) + 5, 8, ink);
      box(g, min(x, u) + 1, low - 5, Math.abs(u - x) + 3, 6, jade);
      column(u, top, low, 6);
      tips.push([u + 3, top]);
    }
    tips.slice(0, blooms).forEach(([u, v]) => {
      box(g, u - 4, v - 5, 9, 6, ink);
      box(g, u - 3, v - 3, 7, 3, '#ff8fb0');
      box(g, u - 1, v - 4, 3, 3, '#ffc0d0');
      box(g, u, v - 2, 1, 1, gold);
    });
    for (let i = 0; i < min(fruit, 5); i++) berry(g)(x - (w >> 1) + (i % 2) * (w - 3), y - 12 - i * 9);
  },
  function wisteria(g, x, y, stage, seed, { blooms, fruit, sway }) {
    const h = growthHeight[stage], top = y - h, half = 8 + round(stage * 2.6);
    for (const u of [-half, half]) {
      box(g, x + u - 1, top - 3, 4, h + 3, ink);
      box(g, x + u, top - 2, 2, h + 2, oakLight);
    }
    for (let v = top; v < y - 6; v += 14) {
      box(g, x - half - 3, v - 1, half * 2 + 8, 4, ink);
      box(g, x - half - 2, v, half * 2 + 6, 2, oakLight);
    }
    // The vine winds up as far as the plant has grown.
    for (let v = 0, before = x; v < h; v += 2) {
      const u = round(x + sin(v * 0.16 + seed) * (half - 2));
      line(g, before, y - v, u, y - v - 2, 3, '#4d5a3a');
      if (v % 8 === 0) foliage(g, u, y - v - 3, 5, 3, leaves[0], seed + v);
      before = u;
    }
    foliage(g, x, top - 1, half + 2, 4 + (stage >> 1), leaves[0], seed);
    const hanging = min(6, blooms * 2);
    for (let i = 0; i < hanging; i++) {
      const u = x + round((i - (hanging - 1) / 2) * ((half * 2) / 6)), long = 9 + floor(scatter(seed, i) * 6);
      for (let v = 0; v < long; v += 2) {
        const w = max(1, round((1 - v / long) * 4)), s = round((sway * v) / 12);
        box(g, u - w + s, top + 4 + v, w * 2 + 1, 2, v % 4 ? '#8f82e8' : '#b69cff');
      }
    }
    for (let i = 0; i < min(fruit, 5); i++) berry(g)(x - 11 + i * 5, y - 5 - (i % 2) * 5);
  },
  function pineTree(g, x, y, stage, seed, { blooms, fruit, sway }) {
    const h = growthHeight[stage], tiers = max(2, stage - 1);
    box(g, x - 3, y - 9, 7, 9, ink);
    box(g, x - 2, y - 9, 5, 9, oak);
    for (let i = 0; i < tiers; i++) {
      const base = y - 6 - round((i * (h - 16)) / tiers), wide = round((7 + stage * 3) * (1 - i / (tiers + 0.7))), tall = round((h - 8) / tiers) + 7;
      for (let v = 0; v < tall; v++) {
        const w = round(wide * (1 - v / tall)), s = round(sway * (i / tiers));
        box(g, x - w - 1 + s, base - v, w * 2 + 3, 1, ink);
        if (v) box(g, x - w + s, base - v, w * 2 + 1, 1, v < 3 ? pine : v % 4 === 0 ? '#5fc08a' : '#2f8c74');
      }
      for (let k = 0; k < 2; k++) if (blooms > i * 2 + k) {
        const u = x + (k ? 1 : -1) * round(wide * 0.6);
        box(g, u - 1, base - 1, 4, 5, ink);
        box(g, u, base, 2, 3, [coral, gold, '#b69cff'][(i + k) % 3]);
      }
    }
    for (let i = 0; i < min(fruit, 5); i++) berry(g)(x - 13 + i * 6, y - 3);
  },
];
function tree(kind) {
  return (g, x, y, stage, seed, { blooms, fruit, sway }) => {
    const h = growthHeight[stage], tones = leaves[kind], r = [0, 0, 8, 13, 18, 23, 27, 31][stage], top = y - h + r,
      trunk = [0, 1, 2, 3, 4, 5, 6, 8][stage], lean = kind ? round(h * 0.09) : 0;
    line(g, x, y - (trunk >> 1), x + lean, top, trunk + 2, ink);
    line(g, x, y - (trunk >> 1), x + lean, top, trunk, '#7a4c3e');
    for (let v = 6; v < h - r; v += 7) box(g, x + round((lean * v) / h), y - v, 1, 3, '#a96f50');
    if (stage > 4) {
      for (const side of [-1, 1]) {
        const u = x + side * round(r * 0.85), v = top + round(r * 0.55);
        line(g, x + (lean >> 1), v + 9, u, v, 3, ink);
        foliage(g, u + round(sway * 0.5), v, round(r * 0.55), round(r * (kind ? 0.28 : 0.42)), tones, seed + side + 5);
      }
    }
    const ry = round(r * (kind ? 0.62 : 0.8)), u = x + lean + round(sway);
    foliage(g, u, top, r, ry, tones, seed);
    dots(g, u, top, r, ry, min(14, blooms * 4), seed, blossom(g, tones[3]));
    dots(g, u, top + 2, r, ry, min(6, fruit), seed + 31, berry(g));
  };
}
// Soil at y. Each project keeps one species, picked by its name.
export function plant(g, x, y, { seed, stage, blooms, fruit }, p) {
  if (stage < 2) return sprout(g, x, y);
  species[floor(seed / 11) % species.length](g, x, y, stage, seed % 1000, { blooms, fruit, sway: round(sin(p * 0.9 + (seed % 7)) * 1.4) });
}

function planter(g, x, y, w) {
  framed(g, x - (w >> 1), y - 3, w, 5, oakLight);
  framed(g, x - (w >> 1) + 2, y + 1, w - 4, 15, oak);
  box(g, x - (w >> 1) + 3, y - 2, w - 6, 2, '#4a2f2c');
  for (let i = 5; i < w - 8; i += 7) box(g, x - (w >> 1) + i, y - 2, 2, 1, '#7a5140');
  box(g, x - (w >> 1) + 3, y + 8, w - 6, 1, oakDark);
}
export const bedsPerPage = 7;
const bedX = (i) => 48 + i * 77;
export function paintGarden(g, { beds, hour }, p) {
  const pal = skyAt(hour), ground = 188;
  sky(g, 0, 0, width, ground, pal, p);
  for (let i = 0; i < 3; i++) cloud(g, round((60 + i * 210 + p * 2) % (width + 60)) - 40, 38 + (i % 2) * 22, pal.night ? '#ffffff16' : '#ffffff70');
  skyline(g, 0, ground, width, 5, pal.far, 62, pal.night && pal.lit + '88');
  // Panes in an iron frame, with a lean-to roof overhead.
  box(g, 0, 0, width, ground, '#a9e3ea18');
  for (let i = 0; i <= 8; i++) {
    const x = min(width - 4, i * 70);
    box(g, x, 0, 4, ground, '#1d3b3f');
    box(g, x + 1, 0, 1, ground, '#4d8a80');
  }
  for (const y of [22, 96]) {
    box(g, 0, y, width, 4, '#1d3b3f');
    box(g, 0, y, width, 1, '#4d8a80');
  }
  for (let i = 0; i < 8; i++) line(g, i * 70 + 14, 88, i * 70 + 40, 34, 2, '#ffffff1f');
  for (let i = 0; i < 4; i++) {
    const x = 105 + i * 140;
    box(g, x, 26, 1, 12, ink);
    framed(g, x - 7, 38, 15, 6, metal);
    box(g, x - 4, 43, 9, 2, pal.night ? gold : '#d9cfae');
  }
  // Wet terracotta tiles.
  box(g, 0, ground, width, height - ground, '#7d4a45');
  for (let y = ground, h = 6; y < height; y += h, h += 4) {
    box(g, 0, y, width, 1, '#5f3439');
    for (let x = (h % 8) * 5 - 20; x < width; x += h * 5) box(g, x, y, 1, h, '#5f3439');
    for (let x = (h % 8) * 5 - 14; x < width; x += h * 5) box(g, x, y + 2, h * 2, 1, '#96605a');
  }
  beds.forEach((bed, i) => {
    const x = bedX(i);
    disc(g, x, ground + 20, 32, 4, '#201c3755');
    planter(g, x, ground + 3, 58);
    plant(g, x, ground + 1, bed, p);
  });
  for (let i = beds.length; i < bedsPerPage; i++) {
    disc(g, bedX(i), ground + 20, 32, 4, '#201c3733');
    planter(g, bedX(i), ground + 3, 58);
  }
  // Two butterflies when anything is in flower.
  if (beds.some((b) => b.blooms)) for (let i = 0; i < 2; i++) {
    const x = round(150 + i * 230 + 46 * sin(p * 0.5 + i * 2)), y = round(120 + 18 * sin(p * 1.1 + i)), open = floor(p * 6 + i) % 2;
    box(g, x, y, 1, 3, ink);
    box(g, x - 2 - open, y - 1, 2 + open, 3, i ? gold : coral);
    box(g, x + 1, y - 1, 2 + open, 3, i ? gold : coral);
  }
}

// ——— The release hall ———
// One model per release, picked by its name. Each stands on y and is about 48 high.
const models = [
  function ship(g, x, y) {
    for (const [u, h] of [[-9, 34], [8, 40]]) {
      box(g, x + u, y - h - 6, 3, h, ink);
      box(g, x + u + 1, y - h - 5, 1, h, oakLight);
      for (let i = 0; i < 2; i++) {
        framed(g, x + u - 9 + i * 2, y - h - 2 + i * 14, 20 - i * 2, 12, paper);
        box(g, x + u - 7 + i * 2, y - h + 6 + i * 14, 15, 2, '#d8bf9d');
      }
    }
    box(g, x + 9, y - 50, 9, 4, coral);
    for (let i = 0; i < 11; i++) {
      box(g, x - 25 + i, y - 11 + i, 51 - i * 2, 1, ink);
      if (i < 10) box(g, x - 23 + i, y - 11 + i, 47 - i * 2, 1, i < 2 ? honey : oak);
    }
    for (let i = 0; i < 6; i++) box(g, x - 13 + i * 5, y - 7, 2, 2, gold);
  },
  function rocket(g, x, y) {
    for (const side of [-1, 1]) for (let i = 0; i < 12; i++) box(g, side > 0 ? x + 8 : x - 9 - round(i * 0.7), y - 14 + i, 2 + round(i * 0.7), 1, i % 11 ? coral : ink);
    disc(g, x, y - 38, 9, 14, ink);
    box(g, x - 9, y - 38, 19, 34, ink);
    disc(g, x, y - 38, 8, 13, paper);
    box(g, x - 8, y - 38, 17, 33, paper);
    box(g, x + 4, y - 40, 5, 35, '#d8bf9d');
    box(g, x - 8, y - 13, 17, 3, coral);
    disc(g, x, y - 50, 4, 3, coral);
    disc(g, x, y - 32, 5, 5, ink);
    disc(g, x, y - 32, 4, 4, '#4d9fc0');
    box(g, x - 2, y - 34, 2, 2, paper);
    framed(g, x - 5, y - 5, 11, 5, metal);
  },
  function lighthouse(g, x, y, p) {
    for (let i = 0; i < 34; i++) {
      const w = 7 + floor(i / 6);
      box(g, x - w - 1, y - 38 + i, w * 2 + 3, 1, ink);
      box(g, x - w, y - 38 + i, w * 2 + 1, 1, floor(i / 7) % 2 ? coral : paper);
      box(g, x + w - 3, y - 38 + i, 3, 1, '#201c3733');
    }
    framed(g, x - 9, y - 41, 19, 4, metal);
    framed(g, x - 6, y - 50, 13, 10, gold);
    box(g, x - 2, y - 49, 5, 8, paper);
    for (let i = 0; i < 5; i++) box(g, x - 7 + i, y - 51 - i, 15 - i * 2, 1, i ? coral : ink);
    if (sin(p * 1.2) > 0) for (let i = 0; i < 12; i++) box(g, x + 8 + i, y - 46 - (i >> 2), 1, 3 + (i >> 1), '#ffda8055');
    framed(g, x - 3, y - 12, 7, 8, oak);
    disc(g, x, y - 1, 21, 3, ink);
    disc(g, x, y - 2, 20, 2, steel);
  },
  function locomotive(g, x, y, p) {
    framed(g, x - 25, y - 32, 17, 24, '#2f7c80');
    box(g, x - 27, y - 35, 21, 4, ink);
    box(g, x - 26, y - 34, 19, 2, honey);
    framed(g, x - 21, y - 28, 9, 9, gold);
    framed(g, x - 9, y - 26, 32, 17, pine);
    box(g, x - 8, y - 24, 30, 2, jade);
    for (const u of [0, 10]) box(g, x + u, y - 25, 2, 15, gold);
    framed(g, x + 13, y - 38, 7, 13, ink);
    box(g, x + 11, y - 41, 11, 4, honey);
    disc(g, x + 2, y - 28, 4, 4, gold);
    framed(g, x + 21, y - 21, 5, 6, paper);
    box(g, x - 27, y - 10, 54, 3, ink);
    for (const [u, r] of [[-17, 6], [0, 5], [14, 5]]) {
      disc(g, x + u, y - 6, r, r, ink);
      disc(g, x + u, y - 6, r - 1, r - 1, coral);
      disc(g, x + u, y - 6, 1, 1, paper);
    }
    for (let i = 0; i < 2; i++) disc(g, x + 17 + round(i * 6 + sin(p + i)), y - 46 - i * 5, 4 - i, 3 - i, '#fff3cd66');
  },
  function airship(g, x, y, p) {
    const dy = round(sin(p * 0.9) * 1.5);
    box(g, x, y - 18, 1, 18, steel);
    disc(g, x, y - 34 + dy, 27, 13, ink);
    disc(g, x, y - 34 + dy, 26, 12, '#d4603f');
    disc(g, x - 2, y - 37 + dy, 22, 7, coral);
    for (const u of [-13, 0, 13]) box(g, x + u, y - 45 + dy, 1, 22, '#8d3b34');
    disc(g, x - 5, y - 41 + dy, 11, 1, '#ffd0bd');
    framed(g, x - 32, y - 41 + dy, 9, 14, gold);
    framed(g, x - 9, y - 20 + dy, 19, 7, oak);
    for (let i = 0; i < 4; i++) box(g, x - 7 + i * 4, y - 18 + dy, 2, 2, gold);
    disc(g, x, y - 1, 10, 2, metal);
  },
  function clockTower(g, x, y, p) {
    framed(g, x - 11, y - 40, 23, 40, '#b5653a');
    for (let v = 4; v < 38; v += 6) for (let u = v % 4; u < 18; u += 8) box(g, x - 9 + u, y - v, 5, 1, '#8a4f42');
    for (let i = 0; i < 12; i++) box(g, x - 13 + i, y - 41 - i, 27 - i * 2, 1, i ? '#2f7c80' : ink);
    box(g, x, y - 57, 1, 6, gold);
    disc(g, x, y - 29, 8, 8, ink);
    disc(g, x, y - 29, 7, 7, paper);
    line(g, x, y - 29, round(x + 5 * sin(p * 0.2)), round(y - 29 - 5 * Math.cos(p * 0.2)), 1, ink);
    line(g, x, y - 29, x + 3, y - 29, 1, coral);
    framed(g, x - 4, y - 12, 9, 12, oakDark);
    box(g, x - 2, y - 10, 5, 10, gold);
  },
];
export const modelOf = (item) => floor(hash(`${item.project}/${item.title}`) / 13) % models.length;
export function monument(g, x, y, item, p) {
  if (item.kind === 'release') return models[modelOf(item)](g, x, y, p);
  // Nobody has opened this crate yet.
  framed(g, x - 21, y - 30, 43, 30, oakLight);
  for (const v of [0, 13, 26]) box(g, x - 20, y - 29 + v, 41, 3, oak);
  for (const u of [-20, 18]) box(g, x + u, y - 29, 3, 28, oakDark);
  framed(g, x - 8, y - 24, 17, 13, paper);
  box(g, x - 1, y - 21, 3, 5, coral);
  box(g, x - 1, y - 14, 3, 2, coral);
  for (let i = 0; i < 9; i++) box(g, x - 24 + i * 5 + (i % 2), y - 32 - (i % 3), 5, 3, '#e0b36e');
}
function parquet(g, y, a, b) {
  box(g, 0, y, width, height - y, a);
  for (let v = y, h = 5, i = 0; v < height; v += h, h += 3, i++) {
    box(g, 0, v, width, 1, b);
    for (let x = (i % 2) * 24 - 10; x < width; x += 48) box(g, x, v, 1, h, b);
  }
}
function panelled(g, floorY, wall, seam) {
  box(g, 0, 0, width, floorY, wall);
  for (let x = 0; x < width; x += 20) box(g, x, 12, 1, floorY - 50, seam);
  box(g, 0, 0, width, 10, ink);
  box(g, 0, 7, width, 2, honey);
  box(g, 0, floorY - 38, width, 38, oakDark);
  box(g, 0, floorY - 39, width, 3, oakLight);
  for (let x = 6; x < width; x += 46) {
    framed(g, x, floorY - 32, 36, 24, oak, '#4a2c33');
    box(g, x + 2, floorY - 30, 32, 1, oakLight);
  }
  box(g, 0, floorY - 5, width, 5, ink);
}
function rope(g, x, X, y) {
  for (const u of [x, X]) {
    box(g, u - 1, y - 24, 4, 24, ink);
    box(g, u, y - 23, 2, 22, gold);
    disc(g, u, y - 25, 3, 3, ink);
    disc(g, u, y - 25, 2, 2, gold);
    disc(g, u, y, 5, 2, ink);
  }
  for (let u = x + 2; u < X; u++) {
    const k = (u - x) / (X - x);
    box(g, u, y - 21 + round(36 * k * (1 - k)), 1, 3, '#a9425a');
  }
}
export const plinthsPerPage = 4;
const plinthX = (i) => 70 + i * 140;
export function paintReleases(g, { items, selected }, p) {
  const ground = 192;
  panelled(g, ground, '#264654', '#223d4b');
  parquet(g, ground, '#6d4438', '#54322f');
  for (let i = 0; i < plinthsPerPage; i++) {
    const x = plinthX(i), item = items[i], y = 142;
    // A picture lamp and its cone over whatever is there.
    framed(g, x - 14, 12, 29, 6, gold);
    if (item) for (let v = 0; v < 120; v += 2) box(g, x - 16 - round(v / 5), 19 + v, 33 + round(v / 2.5), 2, '#ffda8012');
    disc(g, x, ground + 10, 40, 5, '#201c3766');
    framed(g, x - 31, y, 63, 8, paper);
    framed(g, x - 27, y + 7, 55, 52, '#e2cba0');
    box(g, x + 14, y + 8, 13, 50, '#c9a97a');
    framed(g, x - 33, y + 58, 67, 7, paper);
    framed(g, x - 16, y + 22, 33, 14, item?.kind === 'release' ? honey : '#b79f8a');
    if (item) for (const [u, w] of [[-12, 24], [-12, 16]].map(([u, w], n) => [u, w, n])) box(g, x + u, y + 26 + (w === 16 ? 4 : 0), w, 1, oakDark);
    if (!item) continue;
    const named = item.kind === 'release';
    if (named) {
      framed(g, x - 24, y - 3, 49, 4, '#a9425a');
      box(g, x - 22, y - 2, 45, 1, coral);
    }
    monument(g, x, y - (named ? 3 : 0), item, p);
    if (named) {
      // Glass only for what has a name.
      box(g, x - 36, y - 68, 73, 1, '#d9fbff');
      for (const u of [-36, 36]) box(g, x + u, y - 68, 1, 68, '#d9fbffaa');
      line(g, x - 30, y - 34, x - 14, y - 62, 2, '#ffffff40');
      line(g, x - 30, y - 24, x - 24, y - 34, 1, '#ffffff40');
    }
    if (item.id === selected) for (let k = 0; k < 4; k++) box(g, x - 3 + k, y - 80 + k + round(sin(p * 3)), 7 - 2 * k, 1, mint);
  }
  rope(g, 10, 130, 230);
  rope(g, 220, 340, 230);
  rope(g, 430, 550, 230);
}

// ——— The trophy cabinet ———
// 15 x 15, one letter per color. Unearned ones show only their outline.
const inks = { k: ink, g: gold, h: honey, o: '#c9743a', w: paper, r: coral, m: mint, j: jade, s: steel, b: '#4d9fc0', v: '#b69cff', d: oak };
const figures = {
  green: ['.....kkkkk.....', '....kmmmmmk....', '...kmmwwmmmk...', '...kmwwmmmmk...', '...kmmmmmjmk...', '...kmmmmjjmk...', '....kmmmmmk....', '.....kjjjk.....', '....kgggggk....', '.....kkkkk.....', '......khk......', '......khk......', '......khk......', '....kkgggkk....', '...kgggggggk...'],
  phoenix: ['.......k.......', '..k...krk...k..', '.krk..krk..krk.', '.krrk.krk.krrk.', '.khrrkkrkkrrhk.', '..khrrrrrrrhk..', '...khrrgrrhk...', '....khgggHk....', '.....kgwgk.....', '.....khghk.....', '....kh.k.hk....', '...khk...khk...', '...kk.....kk...', '....kkkkkkk....', '...kdddddddk...'],
  door: ['...kkkkkkkkk...', '..kgggggggggk..', '..kgbbbbbkkgk..', '..kgbwbbkhkgk..', '..kgbbbbkhkgk..', '..kgbbbbkhkgk..', '..kgbbbbkhkgk..', '..kgjjbbkwkgk..', '..kgjjjbkhkgk..', '..kgjjjjkhkgk..', '..kgjjjjkhkgk..', '..kgjjjjkhkgk..', '..kgkkkkkkkgk..', '.kkkkkkkkkkkkk.', '.kdddddddddddk.'],
  glass: ['....kkkkk......', '...kgggggk.....', '..kgbbbbbgk....', '.kgbwwbbbbgk...', '.kgbwbbbbbgk...', '.kgbbbbbbbgk...', '.kgbbbbbbbgk...', '..kgbbbbbgk....', '...kgggggkk....', '....kkkkkkok...', '.........kook..', '..........kook.', '...........kok.', '...kkkkkkkkkk..', '..kddddddddddk.'],
  rocket: ['.......k.......', '......krk......', '.....krrrk.....', '.....kwwwk.....', '....kwwwwwk....', '....kwbbwwk....', '....kwbbwwk....', '....kwwwwwk....', '...kkwwwwwkk...', '..krkwwwwwkrk..', '..krrkkkkkrrk..', '..krk.kgk.krk..', '...k..krk..k...', '....kkkkkkk....', '...kdddddddk...'],
  star: ['.......k.......', '......kgk......', '......kgk......', '.....kgggk.....', 'kkkkkkggwkkkkkk', '.kgggggwwggggk.', '..kggggggggGk..', '...kggggggk....', '...kgggggggk...', '..kggggkggggk..', '..kggkk.kkggk..', '..kkk..k..kkk..', '......khk......', '....kkkkkkk....', '...kdddddddk...'],
  crew: ['...kk.....kk...', '..krrk...kjjk..', '..krrk...kjjk..', '...kk.kkk.kk...', '..krrkgggkjjk..', '.krrrkgggkjjjk.', '.krrrrkkkjjjjk.', '.krrkkgggkkjjk.', '.kkkkgggggkkkk.', 'kbbkkgggggkvvk.', 'kbbbkgggggkvvvk', '.kkkkkkkkkkkkk.', 'kddddddddddddk.', 'kooooooooooook.', '.kkkkkkkkkkkk..'],
  shield: ['..kkkkkkkkkkk..', '..kssssswwwwk..', '..kssssswwwwk..', '..ksssssjwwwk..', '..kssssjjwwwk..', '..ksjssjwwwwk..', '..kjjjjwwwwwk..', '..ksjjswwwwwk..', '...ksjswwwwk...', '...kssswwwwk...', '....ksswwwk....', '.....kswwk.....', '......kkk......', '....kkkkkkk....', '...kdddddddk...'],
  week: ['kkkkkkkkkkkkkkk', '.k..k..k..k..k.', '.r..g..m..v..b.', 'krkkgkkmkkvkkbk', 'kwkkwkkwkkwkkwk', 'krkkgkkmkkvkkbk', '.k..k..k..k..k.', '....k.....k....', '...kgk...krk...', '...kwk...kwk...', '...kgk...krk...', '....k.....k....', '......khk......', '....kkkkkkk....', '...kdddddddk...'],
  moon: ['.....kkkkk.....', '...kkgggggkk...', '..kggggwwgggk..', '..kggggwwgggk..', '.kgghhgggggggk.', '.kgghhggggghgk.', '.kggggggggggGk.', '.kgggggghhgggk.', '.kghggggHhgggk.', '..kggggggggGk..', '..kgggghggggk..', '...kkgggggkk...', '.....kkkkk.....', '....kkkkkkk....', '...kdddddddk...'],
  laurel: ['..kk.......kk..', '.kjk.......kjk.', 'kjjk.kkkkk.kjjk', 'kmjkkgggggkkjmk', '.kjkkgwgggkkjk.', 'kjjkkgwgggkkjjk', 'kmjkkgwgggkkjmk', '.kjk.kgggk.kjk.', 'kjjk..kgk..kjjk', '.kmjk.kgk.kjmk.', '..kjjkkgkkjjk..', '...kkjkgkjkk...', '.....kgggk.....', '....kkkkkkk....', '...kdddddddk...'],
  city: ['......kkk......', '......kvk......', '.....kkvkk.....', '.....kvvvk.....', '.kkk.kvgvk.....', '.krk.kvvvkkkkk.', 'krrrkkvgvkbbbk.', 'krgrkkvvvkbgbk.', 'krrrkkvgvkbbbk.', 'krgrkkvvvkbgbk.', 'krrrkkvgvkbbbk.', 'krkrkkvkvkbkbk.', 'krkrkkvkvkbkbk.', 'kkkkkkkkkkkkkkk', 'kdddddddddddddk'],
  award: ['.kkkkkkkkkkkkk.', '.kgggggggggggk.', 'kkkgwggggggkkk.', 'kgkgwggggghkgk.', 'kgkgwggggghkgk.', '.kkgwggggghkk..', '..kkgggggghk...', '...kgggggk.....', '....kgghk......', '.....khk.......', '.....khk.......', '....kgghk......', '...kgggghk.....', '..kkkkkkkkk....', '..kdddddddk....'],
};
export function figure(g, kind, x, y, earned = true, scale = 1) {
  (figures[kind] ?? figures.award).forEach((row, v) => {
    for (let u = 0; u < row.length; u++) {
      const c = row[u].toLowerCase();
      if (c !== '.') box(g, x + u * scale, y + v * scale, scale, scale, earned ? inks[c] : c === 'k' ? '#5d4a5e' : '#3f3049');
    }
  });
}
export const awardsPerPage = 6;
const cellX = (i) => 55 + (i % 6) * 76, shelfY = [76, 132, 188];
export function paintTrophies(g, { awards, trophies, selected }, p) {
  const ground = 210;
  panelled(g, ground, '#3d2c50', '#372848');
  parquet(g, ground, '#54424f', '#42333f');
  disc(g, 280, ground + 8, 268, 7, '#201c3766');
  framed(g, 28, 14, 504, 196, oak);
  box(g, 30, 16, 500, 3, oakLight);
  framed(g, 40, 24, 480, 174, '#2a2038');
  for (let i = 0; i < 6; i++) {
    const x = 40 + i * 80;
    if (i) box(g, x, 25, 1, 172, '#352848');
    // A slow glint travels over the glass.
    const k = (p * 14 + i * 97) % 700;
    if (k < 60) line(g, x + round(k), 26, x + round(k) - 18, 60, 2, '#ffffff14');
  }
  for (const [n, y] of shelfY.entries()) {
    box(g, 41, y, 478, 1, n ? '#3b2d4d' : '#4b3448');
    framed(g, 38, y, 484, 6, oakLight);
    box(g, 40, y + 4, 480, 1, oakDark);
  }
  const show = (kind, i, shelf, earned, id) => {
    const x = cellX(i) + 13, y = shelfY[shelf] - 45;
    if (earned) {
      for (let v = 0; v < 20; v++) box(g, x + 14 - v, y - 1 + v * 2, 18 + v * 2, 2, '#ffda800d');
      disc(g, x + 22, shelfY[shelf] - 1, 24, 1, '#ffda8055');
    }
    figure(g, kind, x, y, earned, 3);
    if (id === selected) box(g, x + 2, shelfY[shelf] + 1, 41, 3, mint);
  };
  awards.forEach((a, i) => show('award', i, 0, true, a.id));
  trophies.forEach((t, i) => show(t.kind, i, 1 + floor(i / 6), t.earned, t.kind));
  for (const x of [34, 278, 522]) {
    framed(g, x, 20, 6, 180, oakLight);
    box(g, x + 1, 100, 4, 12, gold);
  }
}

// ——— The construction district ———
export const lotsPerPage = 5;
const lotX = (i) => 56 + i * 112;
const storey = 13, tallest = 9;
function building(g, x, base, lot, pal, p) {
  const [body, trim] = dyeOf(lot.seed), half = 25, shown = lot.storeys.slice(-tallest), hidden = lot.storeys.length - shown.length;
  let y = base;
  // The ground floor belongs to the first recorded day.
  framed(g, x - half - 3, y - 9, half * 2 + 7, 10, '#8b8794');
  box(g, x - half - 2, y - 8, half * 2 + 5, 1, '#b7b3bd');
  if (lot.storeys.length) {
    framed(g, x - 5, y - 9, 11, 10, oakDark);
    box(g, x - 3, y - 7, 3, 8, pal.lit);
    box(g, x + 1, y - 7, 3, 8, pal.lit);
  }
  y -= 9;
  shown.forEach((ship, i) => {
    y -= storey;
    framed(g, x - half, y, half * 2 + 1, storey + 1, body);
    box(g, x + half - 7, y + 1, 7, storey - 1, '#201c3730');
    for (let u = 0; u < 5; u++) {
      const lit = pal.night && scatter(lot.seed % 997, i * 9 + u) > 0.35;
      framed(g, x - half + 5 + u * 9, y + 4, 6, 7, lit ? pal.lit : pal.night ? '#2b3556' : glass);
    }
    // A colored cornice marks a named release.
    if (ship.kind === 'release') {
      framed(g, x - half - 2, y - 1, half * 2 + 5, 4, trim);
      if (i === shown.length - 1 && !lot.building) for (let u = 0; u < 3; u++) box(g, x - 16 + u * 15, y - 2, 3, 1, gold);
    }
  });
  if (hidden) framed(g, x - 9, base - 24, 19, 11, paper);
  const { frame, walls, hoist } = lot.stage, raising = frame || walls || hoist || !lot.storeys.length;
  if (raising) {
    const top = y - storey - 3;
    if (walls) {
      framed(g, x - half + 1, y - 9, half * 2 - 1, 10, '#b5653a');
      for (let v = 0; v < 3; v++) for (let u = 0; u < 7; u++) box(g, x - half + 3 + u * 7 + (v % 2) * 3, y - 7 + v * 3, 5, 1, '#e09a68');
    }
    if (frame || hoist) {
      for (let u = 0; u < 5; u++) {
        box(g, x - half + u * 12, top, 3, storey + 3, ink);
        box(g, x - half + 1 + u * 12, top, 1, storey + 3, '#e98a4e');
      }
      box(g, x - half - 1, top, half * 2 + 3, 3, ink);
      box(g, x - half, top + 1, half * 2 + 1, 1, '#e98a4e');
    }
    if (hoist) {
      const lift = round(4 * sin(p * 0.8));
      line(g, x + 4, top - 22, x + 4, top - 11 + lift, 1, ink);
      framed(g, x - 9, top - 11 + lift, 27, 6, steel);
    }
    // Scaffolding boards.
    for (const side of [-1, 1]) {
      const u = side < 0 ? x - half - 7 : x + half + 4;
      box(g, u, top + 2, 1, base - top - 2, '#d6a45f');
      for (let v = top + 8; v < base - 6; v += 16) box(g, u - 2, v, 7, 2, oakLight);
    }
    y = top;
  } else {
    framed(g, x - 18, y - 11, 13, 10, oakLight);
    box(g, x - 17, y - 14, 11, 3, ink);
    box(g, x + 12, y - 16, 1, 16, steel);
    box(g, x + 13, y - 16 + (sin(p * 3) > 0 ? 0 : 1), 9, 5, trim);
  }
  if (lot.building) {
    // The crane stays while work since the last opening is under a week old.
    const mast = x + half + 11, top = max(14, y - 30), reach = round(30 + 8 * sin(p * 0.35 + (lot.seed % 5)));
    box(g, mast - 1, top, 5, base - top, ink);
    for (let v = top; v < base; v += 4) box(g, mast + (v % 8 ? 0 : 1), v, 2, 2, gold);
    box(g, mast - 46, top, 66, 4, ink);
    for (let u = 0; u < 64; u += 4) box(g, mast - 45 + u, top + 1 + ((u >> 2) % 2), 3, 1, gold);
    line(g, mast + 1, top - 9, mast - 40, top, 1, gold);
    line(g, mast + 1, top - 9, mast + 17, top, 1, gold);
    framed(g, mast + 11, top + 4, 8, 7, metal);
    framed(g, mast - 6, top + 4, 8, 8, lot.busy ? gold : glass);
    line(g, mast - reach, top + 4, mast - reach, top + 12, 1, ink);
    box(g, mast - reach - 1, top + 12, 3, 3, coral);
  }
}
export function paintDistrict(g, { lots, hour }, p) {
  const pal = skyAt(hour), base = 196;
  sky(g, 0, 0, width, base, pal, p);
  for (let i = 0; i < 4; i++) cloud(g, round((30 + i * 160 + p * 3) % (width + 60)) - 40, 26 + (i % 3) * 16, pal.night ? '#ffffff14' : '#ffffff80');
  skyline(g, 0, base, width, 11, pal.far, 92, pal.night && pal.lit + '77');
  skyline(g, 0, base, width, 23, pal.near, 48, pal.night && pal.lit + '99');
  box(g, 0, base, width, 13, '#8b8794');
  for (let x = 0; x < width; x += 18) box(g, x, base, 1, 13, '#6f6b7c');
  box(g, 0, base, width, 1, '#b7b3bd');
  box(g, 0, base + 13, width, 3, '#55516a');
  box(g, 0, base + 16, width, height - base - 16, '#34304c');
  for (let x = 8; x < width; x += 34) box(g, x, base + 28, 18, 2, '#ffda8088');
  for (let i = 0; i < lotsPerPage; i++) {
    const x = lotX(i), lot = lots[i];
    if (!lot) {
      // An empty lot, waiting behind its fence.
      for (let u = -34; u < 35; u += 7) framed(g, x + u, base - 13, 6, 14, u % 2 ? oak : oakLight);
      box(g, x - 34, base - 10, 69, 1, oakDark);
      continue;
    }
    building(g, x, base, lot, pal, p);
    if (lot.since.commits) {
      // Bricks in the yard: one for each recorded commit since the last opening.
      const bricks = min(12, lot.since.commits);
      for (let k = 0; k < bricks; k++) framed(g, x - 47 + (k % 4) * 5 + (floor(k / 4) % 2) * 2, base + 6 - floor(k / 4) * 4, 6, 5, '#d4603f');
    }
    if (lot.broken) {
      for (const u of [-6, 14]) box(g, x + u, base + 5, 2, 10, ink);
      framed(g, x - 10, base + 1, 31, 7, paper);
      for (let u = 0; u < 28; u += 8) box(g, x - 9 + u, base + 2, 4, 5, coral);
      disc(g, x + 5, base - 2, 2, 2, floor(p * 2) % 2 ? gold : '#c9743a');
    }
    if (lot.busy) for (let k = 0; k < 2; k++) {
      // Helmets on the pavement while somebody is at work on this project.
      const u = x - 20 + k * 38 + round(3 * sin(p * 0.7 + k));
      box(g, u - 2, base + 3, 5, 9, ink);
      box(g, u - 1, base + 6, 3, 5, k ? '#4d9fc0' : coral);
      box(g, u - 1, base + 3, 3, 3, '#e0a878');
      box(g, u - 3, base + 1, 7, 2, gold);
    }
  }
  for (const x of [112, 336]) {
    box(g, x, base - 34, 2, 44, ink);
    box(g, x - 5, base - 35, 12, 2, ink);
    framed(g, x - 7, base - 34, 6, 5, pal.night ? gold : '#d9cfae');
    if (pal.night) for (let v = 0; v < 8; v++) box(g, x - 5 - v, base - 29 + v * 5, 2 + v * 2, 5, '#ffda800f');
  }
  const van = round((p * 16) % (width + 90)) - 60;
  if (p) {
    framed(g, van, base + 21, 30, 13, '#2f7c80');
    framed(g, van + 29, base + 24, 11, 10, paper);
    box(g, van + 34, base + 26, 4, 4, '#2b3556');
    for (const u of [7, 31]) disc(g, van + u, base + 35, 3, 3, ink);
  }
}

// ——— The entrance hall ———
export const doors = [
  { id: 'garden', x: 6, y: 40, w: 104, h: 176 },
  { id: 'gazette', x: 116, y: 88, w: 76, h: 122 },
  { id: 'releases', x: 196, y: 30, w: 108, h: 178 },
  { id: 'trophies', x: 310, y: 60, w: 80, h: 142 },
  { id: 'district', x: 396, y: 36, w: 102, h: 134 },
  { id: 'archive', x: 502, y: 74, w: 54, h: 128 },
];
export function paintHall(g, { beds, release, trophies, lots, hour, editions, drawers }, p) {
  const pal = skyAt(hour), ground = 196;
  panelled(g, ground, '#2b4a56', '#26424e');
  box(g, 0, ground, width, height - ground, '#d9c9b4');
  // Checkered marble, in perspective toward the middle of the hall.
  for (let v = ground, row = 0, h = 6; v < height; v += h, h += 5, row++)
    for (let k = -9; k < 9; k++) if ((k + row) % 2 === 0) for (let i = 0; i < h && v + i < height; i++) {
      const wide = 34 + (v + i - ground) * 0.9;
      box(g, round(280 + k * wide), v + i, round(wide), 1, '#3b5560');
    }
  // The glasshouse, through its arch.
  const inside = (x, y, w, h, draw) => {
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    draw();
    g.restore();
  };
  disc(g, 58, 72, 51, 33, ink);
  box(g, 7, 72, 103, 125, ink);
  disc(g, 58, 72, 49, 31, honey);
  box(g, 9, 72, 99, 125, honey);
  disc(g, 58, 72, 46, 28, pal.bands[1]);
  box(g, 12, 72, 93, 124, pal.bands[2]);
  inside(12, 44, 93, 152, () => {
    skyline(g, 12, 170, 93, 5, pal.far, 44, pal.night && pal.lit + '88');
    for (let x = 12; x < 106; x += 23) box(g, x, 40, 2, 130, '#1d3b3f');
    box(g, 12, 96, 93, 2, '#1d3b3f');
    box(g, 12, 170, 93, 26, '#7d4a45');
    beds.slice(0, 3).forEach((bed, i) => {
      planter(g, 28 + i * 31, 176, 28);
      plant(g, 28 + i * 31, 174, { ...bed, stage: min(4, bed.stage) }, p);
    });
  });
  // The newsstand.
  disc(g, 154, 206, 40, 5, '#201c3755');
  for (let i = 0; i < 76; i++) box(g, 116 + i, 92, 1, 12 + (floor(i / 9) % 2), ink);
  for (let i = 0; i < 8; i++) box(g, 117 + i * 9.4 | 0, 93, 9, 11 + (i % 2), i % 2 ? paper : '#a9425a');
  for (const x of [120, 184]) box(g, x, 104, 4, 60, oak);
  framed(g, 124, 106, 60, 38, oakDark);
  for (let i = 0; i < min(6, max(editions, 1)); i++) {
    const x = 128 + (i % 3) * 18, y = 109 + floor(i / 3) * 17;
    framed(g, x, y, 15, 15, paper);
    box(g, x + 2, y + 2, 11, 2, ink);
    box(g, x + 2, y + 6, 5, 6, '#b79f8a');
    for (let k = 0; k < 3; k++) box(g, x + 8, y + 6 + k * 2, 5, 1, '#8d7280');
  }
  framed(g, 116, 160, 76, 46, oak);
  box(g, 117, 161, 74, 3, oakLight);
  for (let i = 0; i < min(5, editions); i++) framed(g, 124, 156 - i * 3, 26, 5, i % 2 ? paper : '#e2cba0');
  // The rotunda, with the newest exhibit in it.
  framed(g, 198, 30, 104, 14, honey);
  box(g, 200, 40, 100, 2, oakLight);
  for (const x of [200, 288]) {
    framed(g, x, 44, 13, 150, paper);
    box(g, x + 3, 46, 1, 146, '#d8bf9d');
    box(g, x + 8, 46, 1, 146, '#d8bf9d');
    framed(g, x - 3, 188, 19, 9, '#e2cba0');
  }
  box(g, 213, 44, 75, 152, '#1f3745');
  for (let v = 0; v < 90; v += 2) box(g, 250 - 8 - (v >> 2), 48 + v, 17 + (v >> 1), 2, '#ffda8014');
  disc(g, 250, 204, 38, 5, '#201c3766');
  framed(g, 220, 146, 61, 7, paper);
  framed(g, 225, 152, 51, 48, '#e2cba0');
  box(g, 264, 153, 11, 46, '#c9a97a');
  framed(g, 238, 166, 25, 12, honey);
  if (release) monument(g, 250, 146, release, p);
  // The cabinet.
  disc(g, 350, 200, 42, 4, '#201c3755');
  framed(g, 312, 60, 76, 140, oak);
  framed(g, 317, 67, 66, 100, '#2a2038');
  for (const y of [98, 132, 164]) framed(g, 315, y, 70, 4, oakLight);
  trophies.slice(0, 12).forEach(({ kind, earned }, i) => figure(g, kind, 319 + (i % 4) * 16, 83 + floor(i / 4) * 33, earned));
  framed(g, 317, 172, 32, 24, oakDark);
  framed(g, 351, 172, 32, 24, oakDark);
  // A window onto the building sites.
  framed(g, 396, 38, 102, 122, honey);
  inside(400, 42, 94, 114, () => {
    sky(g, 400, 42, 94, 114, pal, p);
    skyline(g, 400, 156, 94, 11, pal.far, 58, pal.night && pal.lit + '88');
    g.translate(400, 156);
    g.scale(0.5, 0.5);
    lots.slice(0, 2).forEach((lot, i) => building(g, 46 + i * 98, 0, lot, pal, p));
  });
  for (const x of [430, 462]) box(g, x, 42, 2, 114, honey);
  box(g, 400, 92, 94, 2, honey);
  framed(g, 392, 160, 110, 6, oakLight);
  // The card catalogue.
  disc(g, 529, 200, 30, 4, '#201c3755');
  framed(g, 503, 76, 52, 124, oakLight);
  for (let i = 0; i < 12; i++) {
    const x = 506 + (i % 2) * 24, y = 81 + floor(i / 2) * 19;
    framed(g, x, y, 22, 16, i < drawers ? honey : oak);
    framed(g, x + 5, y + 3, 12, 5, i < drawers ? paper : oakDark);
    box(g, x + 9, y + 11, 4, 2, ink);
  }
  // The night guard, asleep on the job.
  const breath = sin(p * 1.6) > 0 ? 1 : 0, tail = round(2 * sin(p * 0.7));
  framed(g, 404, 190, 82, 7, oakLight);
  for (const x of [410, 474]) framed(g, x, 196, 7, 14, oak);
  disc(g, 446, 184 - breath, 15, 6 + breath, ink);
  disc(g, 446, 184 - breath, 14, 5 + breath, '#e0954e');
  for (const x of [438, 445, 452]) box(g, x, 179 - breath, 2, 4, '#a9592f');
  disc(g, 430, 184, 7, 5, ink);
  disc(g, 430, 184, 6, 4, '#e0954e');
  for (const x of [424, 433]) box(g, x, 177, 4, 4, ink);
  box(g, 427, 185, 2, 1, ink);
  box(g, 432, 185, 2, 1, ink);
  line(g, 460, 187, 468, 193 + tail, 3, ink);
  line(g, 460, 187, 468, 193 + tail, 1, '#e0954e');
}

// ——— The front page picture ———
export const pictureWidth = 232, pictureHeight = 104;
// Printed in four grounds of one ink, like the rest of the page.
export function paintPicture(g, story, { release, bed, lot }) {
  const w = pictureWidth, h = pictureHeight;
  box(g, 0, 0, w, h, '#a9e3ea');
  cloud(g, 24, 26, paper);
  cloud(g, 178, 18, paper);
  skyline(g, 0, h - 14, w, 17, '#7fa0b0', 46);
  box(g, 0, h - 14, w, 14, '#6d4438');
  const x = w >> 1, y = h - 14;
  if (story.kind === 'comeback') {
    // Clearing skies over the site.
    for (let i = 0; i < 14; i++) line(g, 44 + i * 5, 30 + (i % 3) * 5, 41 + i * 5, 38 + (i % 3) * 5, 1, metal);
    cloud(g, 44, 26, metal);
    cloud(g, 66, 22, metal);
    disc(g, 176, 32, 13, 13, paper);
    for (let i = 0; i < 8; i++) line(g, round(176 + 17 * Math.cos(i * 0.785)), round(32 + 17 * sin(i * 0.785)), round(176 + 24 * Math.cos(i * 0.785)), round(32 + 24 * sin(i * 0.785)), 2, paper);
    if (lot) building(g, x, y, { ...lot, storeys: lot.storeys.slice(-3), building: false }, skies.day, 0);
  } else if ((story.kind === 'release' || story.kind === 'deployment') && release) {
    framed(g, x - 34, y - 14, 69, 15, paper);
    monument(g, x, y - 14, release, 1);
    for (const u of [30, 60, w - 64, w - 34]) {
      disc(g, u, y - 13, 4, 5, ink);
      box(g, u - 6, y - 9, 13, 10, ink);
      line(g, u + 5, y - 7, u + 11, y - 20, 2, ink);
    }
  } else if (story.kind === 'trophy' || story.kind === 'award') {
    framed(g, x - 30, y - 12, 61, 13, oak);
    figure(g, story.figure ?? 'award', x - 30, y - 72, true, 4);
  } else if (story.kind === 'garden' && bed) {
    planter(g, x, y - 2, 58);
    plant(g, x, y - 4, { ...bed, stage: min(bed.stage, 4) }, 0);
  } else if (story.kind === 'quiet') {
    box(g, 0, 0, w, h - 14, '#26345c');
    disc(g, 180, 28, 14, 14, paper);
    disc(g, 187, 23, 13, 13, '#26345c');
    skyline(g, 0, y, w, 17, ink, 46, '#7fa0b0');
  } else if (lot) building(g, x, y, { ...lot, storeys: lot.storeys.slice(-4) }, skies.day, 0);
  const image = g.getImageData(0, 0, w, h), { data } = image,
    grounds = [[43, 31, 46], [112, 88, 92], [186, 160, 132], [246, 230, 196]];
  for (let i = 0; i < data.length; i += 4) {
    const px = (i >> 2) % w, py = floor((i >> 2) / w), level = (data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11) / 64,
      tone = grounds[max(0, min(3, floor(level + ((px + py) % 2 ? 0.28 : -0.12))))];
    [data[i], data[i + 1], data[i + 2]] = tone;
  }
  g.putImageData(image, 0, 0);
}

// Where the page puts its buttons, in the scenes' own pixels.
export const spots = {
  garden: (i) => ({ x: bedX(i) - 36, y: 62, w: 72, h: 170 }),
  releases: (i) => ({ x: plinthX(i) - 40, y: 66, w: 80, h: 162 }),
  awards: (i) => ({ x: cellX(i), y: shelfY[0] - 48, w: 72, h: 54 }),
  trophies: (i) => ({ x: cellX(i), y: shelfY[1 + floor(i / 6)] - 48, w: 72, h: 54 }),
  district: (i) => ({ x: lotX(i) - 42, y: 40, w: 84, h: 194 }),
};
