// Light and shadow inside the room. Sunbeams and cast shadows go under the people;
// afterwards a light map darkens the room and every lamp, screen and
// server lifts its own surroundings back out of it. Masks are painted once and reused.
import { strength, clarity, overcast, swell, lighting, mood } from './atmosphere.js';
import { box, disc, line, slab, stripe } from './workbench.js';
import { door, floorDepth, floorWidth, originX, originY, project } from './campus.js';
import { neonPulse } from './server-room.js';
import { deskOwners, workstation } from './desks.js';
import { signalLight } from './signage.js';
import { lamps as lanterns } from './lounge.js';
import { W, H, seats, seatAt } from './studio.js';

const mint = '#7ff7db',
  coral = '#ff8699',
  honey = '#ffda80',
  amber = '#ffb766',
  neon = '#4ef9ff';
const { round, floor, sin, min, max, abs, hypot } = Math;
const clamp = (v) => min(1, max(0, v));

const cylinder = [831, 321];

// Glass between the mullions, measured along each back wall from the far corner.
const panes = {
  left: [[6, 16], [20, 76], [124, 166], [170, 226], [230, 286]],
  right: Array.from({ length: 7 }, (_, i) => [6 + 60 * i, 62 + 60 * i]),
};

const layers = new Map();
function layer(key, width, height, paint) {
  let canvas = layers.get(key);
  if (canvas) {
    layers.delete(key);
    layers.set(key, canvas);
    return canvas;
  }
  canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'));
  layers.set(key, canvas);
  // The sun moves on; its old masks go first.
  if (layers.size > 16) layers.delete(layers.keys().next().value);
  return canvas;
}
const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
// Writes alpha in flat bands. Only the last third of a band is dithered into the next, so
// a pool of light keeps clean shapes instead of a checkerboard all over.
const soft = 0.34;
function dither(g, width, height, [red, green, blue], steps, shade) {
  const image = g.getImageData(0, 0, width, height),
    { data } = image;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const v = shade(x, y);
      if (v <= 0) continue;
      const i = (y * width + x) * 4,
        band = floor(v * steps),
        next = (v * steps - band - 1 + soft) / soft > bayer[(y & 3) * 4 + (x & 3)];
      data[i] = red;
      data[i + 1] = green;
      data[i + 2] = blue;
      data[i + 3] = (255 * min(steps, band + next)) / steps;
    }
  g.putImageData(image, 0, 0);
}
// Shades the floor in its own coordinates: u runs down-right, v down-left.
function floorPlan(g, x, y, width, height, depth, color, shade) {
  dither(g, width, height, color, 4, (i, j) => {
    const across = (i + x - originX) / 2,
      down = j + y - originY,
      u = down + across,
      v = down - across;
    return u < 0 || v < 0 || u >= floorWidth || v >= depth ? 0 : shade(u, v);
  });
}
const stamps = new Map();
// An elliptical pool of light, `w` and `h` room pixels from its middle to its rim.
export function stamp(w, h, color) {
  const key = `${w}:${h}:${color}`;
  let canvas = stamps.get(key);
  if (canvas) return canvas;
  canvas = document.createElement('canvas');
  canvas.width = 2 * w;
  canvas.height = 2 * h;
  const paint = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  dither(canvas.getContext('2d'), 2 * w, 2 * h, paint, 7, (x, y) => {
    const d = ((x + 0.5) / w - 1) ** 2 + ((y + 0.5) / h - 1) ** 2;
    return d < 1 ? (1 - d) ** 1.4 : 0;
  });
  stamps.set(key, canvas);
  return canvas;
}

// Everything both passes need to know about this moment.
function moment(ctx, p, opts) {
  const { light = lighting(), weather = 'auto', still = false, phase = 0 } = opts;
  const t = opts.t ?? (still ? 0 : p - phase);
  const scene = mood(light.hour),
    clear = clarity(t, weather) * (1 - 0.6 * overcast(t));
  // Near noon the sun stands overhead and changes sides, so its beams fade out.
  const overhead = clamp((light.sun - 0.9) / 0.1);
  return {
    t, light, weather, still, scene,
    extra: ctx.canvas.width - W || 0,
    sun: (1 - light.night) * clear * (1 - overhead),
    moon: light.night * clear,
    storm: still ? 0 : strength('storm', t, weather) * swell(p),
  };
}
// Which way the beams lie, in five-minute steps so their masks can be reused.
function beam(light, moon) {
  const step = round(light.hour * 12),
    hour = step / 12;
  const night = hour < 12 ? hour + 24 : hour;
  return {
    step,
    side: moon || !light.east ? 'right' : 'left',
    skew: moon ? (night - 25) * 0.1 : ((light.east ? 8.5 : 15.5) - hour) * 0.12,
    length: moon ? 118 : 150 - 90 * light.sun,
  };
}
function beams(ctx, m, moon, amount) {
  if (amount < 0.01) return;
  const { step, side, skew, length } = beam(m.light, moon);
  const width = W + m.extra,
    height = H + m.extra / 2;
  const mask = layer(`beam:${side}:${moon}:${step}:${m.extra}`, width, height, (g) => {
    const color = mood(step / 12).beam;
    floorPlan(g, -m.extra, 0, width, height, floorDepth + m.extra, color, (u, v) => {
      const depth = side === 'left' ? u : v;
      if (depth > length) return 0;
      const along = (side === 'left' ? v : u) - skew * depth;
      const pane = panes[side].find(([a, b]) => along >= a && along < b);
      // A slim glazing bar down each pane, another across, and the mullions between.
      if (!pane || abs(along - (pane[0] + pane[1]) / 2) < 1.5 || abs(depth - length * 0.46) < 2) return 0;
      return 1 - 0.8 * (depth / length) ** 1.6;
    });
  });
  ctx.globalAlpha = amount;
  ctx.drawImage(mask, -m.extra, 0);
  ctx.globalAlpha = 1;
}

// Where furniture meets the floor: rear corner, footprint, height, and whether it is
// already painted and must not be covered. Desks are drawn later, over their shadows.
// A function because studio.js imports this module, so `seats` is not ready at load.
const furniture = () => [
  ...seats.map(([x, y, dir]) => (dir > 0 ? [x + 6, y - 19, 60, 28, 22] : [x - 6, y - 19, 28, 60, 22])),
  [570, 191, 90, 15, 20, true],
  [214, 161, 21, 69, 23, true],
  [302, 89, 17, 26, 55, true],
  [...project([344, 2]), 18, 12, 33, true],
];
function furnitureShadows(ctx, m, dir, length, alpha) {
  const width = W + m.extra,
    height = H + m.extra / 2;
  const mask = layer(`props:${dir}:${length}:${m.extra}`, width, height, (g) => {
    const props = furniture();
    g.translate(m.extra, 0);
    for (const [x, y, u, v, h] of props) {
      const reach = max(4, round((length * h) / 40));
      for (let i = 0; i <= reach; i += 2) slab(g, x + dir * i, y - 1 + i / 2, u + 2, v + 2, 0, '#2a1c45');
    }
    g.globalCompositeOperation = 'destination-out';
    for (const [x, y, u, v, h, painted] of props) if (painted) slab(g, x, y - h, u, v, h, '#000', '#000', '#000');
    // Keep to the boards.
    g.globalCompositeOperation = 'destination-in';
    const boards = layer(`boards:${m.extra}`, width, height, (b) =>
      slab(b, originX + m.extra, originY, floorWidth, floorDepth + m.extra, 0, '#000'));
    g.drawImage(boards, -m.extra, 0);
  });
  ctx.globalAlpha = alpha;
  ctx.drawImage(mask, -m.extra, 0);
  ctx.globalAlpha = 1;
}
// Body, neck and head laid out along the floor, painted solid so it never doubles up.
function figure(dir, length) {
  return layer(`figure:${dir}:${length}`, length + 24, (length >> 1) + 12, (g) => {
    const x = dir > 0 ? 10 : length + 13;
    for (let i = 0; i <= length; i++) {
      const k = i / length,
        w = k < 0.55 ? 8 : k < 0.68 ? 4 : 7;
      disc(g, x + dir * i, 5 + (i >> 1), w, w > 4 ? 3 : 2, '#2a1c45');
    }
  });
}

export function drawShadows(ctx, actors, p, opts) {
  const m = moment(ctx, p, opts),
    { light, scene } = m;
  beams(ctx, m, false, m.sun * 0.36);
  beams(ctx, m, true, m.moon * 0.22 + m.storm * 0.1);
  const sunny = m.sun > 0.1,
    lamps = scene.lamps * light.night;
  const length = 4 * round((sunny ? 40 - 26 * light.sun : 24) / 4),
    side = sunny && light.east ? 1 : -1,
    dark = sunny ? 0.1 + 0.18 * m.sun : 0.12 + 0.1 * max(m.moon, lamps);
  furnitureShadows(ctx, m, side, length, dark);
  // Folding desks all face the same way. Their shadows come and go without
  // rebuilding the full-room mask whenever one worker arrives or leaves.
  if (opts.owners.length > seats.length) {
    const shadow = layer(`desk:${side}:${length}`, 140, 62, g => {
      for (let i = 0; i <= round(length * 22 / 40); i += 2)
        slab(g, 84 + side * i, i / 2, 30, 62, 0, '#2a1c45');
    });
    ctx.globalAlpha = dark;
    for (let i = seats.length; i < opts.owners.length; i++) {
      if (!opts.owners[i]) continue;
      const [x, y] = seatAt(i);
      ctx.drawImage(shadow, x - 90, y - 20);
    }
    ctx.globalAlpha = 1;
  }
  for (const a of actors) {
    if (a.action === 'nap') continue;
    const [x, y] = a.walk ? [a.walk.x, a.walk.y] : seatAt(a.seat);
    // Indoors at night the nearest wall of pendants decides.
    const dir = sunny ? side : x < 300 ? 1 : -1;
    ctx.globalAlpha = dark;
    ctx.drawImage(figure(dir, length), round(x) - (dir > 0 ? 10 : length + 13), round(y) - 5);
  }
  // Pendants glimmer in the varnish.
  const gleam = scene.lamps * (1 - 0.7 * light.day) * 0.42;
  if (gleam > 0.02) {
    ctx.globalAlpha = gleam;
    for (const [x, y] of lanterns) {
      if (x > 150 && x < 240) continue; // The coffee bar stands under this one.
      for (let i = 0; i < 7; i++) {
        const w = 4 - abs(i - 3);
        box(ctx, x - w + round(sin(i * 2)), y + 82 + i * 3, 2 * w, 1, '#ffe6ad');
      }
    }
  }
  ctx.globalAlpha = 1;
}

// A pool of light on the floor in the color of what someone is doing, under the people.
export function drawSignals(ctx, actors) {
  ctx.globalAlpha = 0.45;
  for (const a of actors) {
    const color = a.action !== 'nap' && signalLight(a);
    if (!color || (a.walk && a.walk.u >= floorWidth)) continue;
    const [x, y] = a.walk ? [a.walk.x, a.walk.y] : seatAt(a.seat);
    ctx.drawImage(stamp(29, 13, color), round(x) - 29, round(y) - 11);
  }
  ctx.globalAlpha = 1;
}

// Matches what workbench.js puts on the glass, so a dark monitor casts nothing.
const asleep = new Set(['quiet', 'offline', 'finished', 'stopped']);
function emission(state) {
  if (!state || asleep.has(state)) return '';
  return state === 'error' ? coral : state === 'blocked' || state === 'waiting' ? honey : mint;
}
function stationState(a) {
  if (a.keyframe !== undefined) return 'generating';
  return a.action === 'smoke' && a.state !== 'blocked' ? 'error' : a.beat || a.state;
}
export function createScreens() {
  return { at: -Infinity, level: seats.map(() => 0), color: seats.map(() => mint) };
}
// Each workstation lights up on its own and dies away slowly once it is left.
export function updateScreens(screens, actors, p, still, owners = deskOwners(actors)) {
  const elapsed = p - screens.at,
    jump = still || elapsed < 0 || elapsed > 3;
  screens.at = p;
  screens.level.length = screens.color.length = owners.length;
  for (let i = 0; i < owners.length; i++) {
    const a = owners[i];
    if (a?.lightsOut || (!a && i >= seats.length)) {
      screens.level[i] = 0;
      continue;
    }
    const color = a && !a.walk && emission(stationState(a)),
      goal = color ? 1 : 0;
    if (color) screens.color[i] = color;
    const level = screens.level[i] ?? 0;
    screens.level[i] = jump ? goal : goal ? min(1, level + elapsed * 3) : max(0, level - elapsed / 7);
  }
  return screens;
}

// Lights land in the map as `pool` and glow softly over the finished room as `bloom`.
let shift = 0,
  strengthOf = 1;
function pool(g, x, y, w, h, color, level) {
  g.globalAlpha = clamp(level);
  g.drawImage(stamp(w, h, color), round(x + shift - w), round(y - h));
}
function bloom(g, x, y, w, h, color, level) {
  g.globalAlpha = clamp(level * strengthOf);
  g.drawImage(stamp(w, h, color), round(x - w), round(y - h));
}
function shine(g, paint, m, actors, screens, p, opts) {
  const { lamps } = m.scene;
  if (lamps) {
    for (const [x, y, cord] of lanterns) {
      paint(g, x, y + cord + 6, 66, 58, amber, lamps * 0.6);
      paint(g, x, y + 92, 84, 44, amber, lamps * 0.5);
    }
    paint(g, 155, 185, 88, 62, amber, lamps * 0.4);
    for (const [x, y] of [[13, 231], [107, 219]]) paint(g, x, y, 42, 40, amber, lamps * 0.6);
  }
  // Near people the map may reveal widely, since it never exceeds the painted color.
  // Bloom adds to it, so that stays on the glass and off their faces.
  const wide = paint === pool;
  // Keeps the pools of drawSignals from sinking into the dark. They need no bloom.
  if (wide && opts.light?.night)
    for (const a of actors) {
      const color = signalLight(a);
      if (!color || a.action === 'nap' || (a.walk && a.walk.u >= floorWidth)) continue;
      const [x, y] = a.walk ? [a.walk.x, a.walk.y] : seatAt(a.seat);
      paint(g, x, y + 2, 46, 20, color, 0.5);
    }
  if (opts.result) {
    const { seat, color, level } = opts.result,
      [x, y, dir] = seatAt(seat);
    paint(g, x + 18 * dir, y - 24, 150, 104, color, level);
    paint(g, x + 24 * dir, y - 36, 52, 44, color, level);
  }
  for (let i = 0; i < screens.level.length; i++) {
    const level = screens.level[i];
    if (!level) continue;
    const [x, y, dir] = seatAt(i);
    const rig = workstation(i, opts.owners[i], opts.layout);
    if (wide) {
      paint(g, x + 24 * dir, y - 36, 72, 54, screens.color[i], level * 0.55);
      paint(g, x + 14 * dir, y - 16, 124, 88, '#ffd9a4', level * (0.2 + 0.62 * lamps));
    } else {
      const [a, b, w, slope] = rig.lamp;
      paint(g, x + (a + w / 2) * dir, y + b + (slope * w) / 4 + 4, 22, 13, amber, level * lamps * 1.6);
      for (const [left, top, width, height] of rig.screens)
        paint(g, x + (left + width / 2) * dir, y + top + width / 4 + height / 2, 17, 19, screens.color[i], level * 0.55);
    }
  }
  for (const a of actors) {
    if (a.walk) {
      if (wide && a.walk.u < floorWidth) paint(g, a.walk.x, a.walk.y - 22, 62, 52, '#ffd9a4', 0.5 * lamps);
      continue;
    }
    if (a.decor === 5 && screens.level[a.seat]) {
      const [x, y, dir] = seatAt(a.seat);
      paint(g, x + 44 * dir, y - 32, 40, 30, amber, 0.7 * screens.level[a.seat]);
    }
  }
  const playing = !m.still && actors.some((a) => a.action === 'arcade');
  paint(g, 310, 78, 50, 46, '#7ef6ce', playing ? 0.65 : 0.28);
  paint(g, 831, 290, 116, 84, '#5a9ad8', 0.2 + 0.14 * (opts.power ?? 0));
  const pulse = neonPulse(p, m.still);
  const { power = 0 } = opts;
  paint(g, 831, 300, 176, 122, neon, (0.2 + 0.6 * power) * pulse);
  paint(g, 726, 306, 74, 46, neon, (0.08 + 0.3 * power) * pulse);
  if (opts.gap) {
    const open = opts.gap / 16;
    paint(g, 234, 112, 54, 56, '#ffd79a', 0.8 * open);
    paint(g, 272, 142, 70, 40, '#ffd79a', 0.6 * open);
  }
  // The viaduct runs at half the room's scale behind the glass; see windows() in studio.js.
  if (!m.still && m.light.night && m.t % 94 < 22) {
    const lead = 48 + 2 * (floor((m.t % 94) * 26) - 110 + 182 - 76);
    for (let i = 0; i < 4; i++) {
      const x = lead - i * 92;
      if (x < 48 || x > 760 || (x > 204 && x < 340)) continue;
      const lift = m.light.night * (i ? 0.4 : 0.7),
        away = x < originX ? 1 : -1;
      paint(g, x, 52 + abs(x - originX) / 2, 40, 30, '#ffcf83', lift);
      paint(g, x + away * 40, 94 + abs(x - originX) / 2, 48, 26, '#ffcf83', lift * 0.7);
    }
  }
}

// The building's outline, just inside its painted edge. The roof garden and city behind
// the transparent stage keep their own light.
function outline(ctx, extra) {
  const depth = floorDepth + extra;
  const shapes = [
    [[43, 153], [334, 8], [765, 223], [765, 298], [766 - depth, 298 + depth / 2], [336 - depth, 83 + depth / 2],
      [336 - depth, 74 + depth / 2], [43, 219]],
    [[695, 259], [834, 190], [941, 244], [941, 320], [802, 389], [695, 335]],
  ];
  ctx.beginPath();
  for (const points of shapes) {
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  }
}
// City light still comes through the glass, except where something hangs in front.
function glass() {
  return layer('glass', W, H, (g) => {
    for (const [start, count, dir] of [[48, 162, -1], [258, 26, -1], [322, 6, -1], [396, 2, 1], [482, 278, 1]])
      for (let i = 0; i < count; i += 2) {
        const x = start + i;
        box(g, x, round(14 + abs(x - originX) / 2), 2, 44, '#fff');
      }
  });
}
// The map is wide but changes slowly, so it is redrawn at half the pace of the room.
const mapEvery = 0.07;
let map,
  mapAt;
function lightMap(m, actors, screens, p, opts) {
  const width = W + m.extra,
    height = H + m.extra / 2;
  if (map?.width === width && map.height === height && !m.still && p >= mapAt && p - mapAt < mapEvery) return map;
  mapAt = p;
  map ??= document.createElement('canvas');
  if (map.width !== width || map.height !== height) {
    map.width = width;
    map.height = height;
  }
  const g = map.getContext('2d');
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
  g.fillStyle = `rgb(${m.tint.map(round)})`;
  g.fillRect(0, 0, width, height);
  g.globalAlpha = 0.8;
  g.drawImage(glass(), m.extra, 0);
  g.globalCompositeOperation = 'lighter';
  shift = m.extra;
  shine(g, pool, m, actors, screens, p, opts);
  // The whiteboard has a strip light of its own. Pools would show as rings on anything so pale.
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 0.85;
  stripe(g, m.extra + 399, 53, 84, 51, `rgb(${m.tint.map((v) => round(v + (255 - v) * 0.45))})`);
  g.globalAlpha = 1;
  return map;
}
const casts = [
  ['rain', [0.86, 0.9, 0.99]],
  ['storm', [0.74, 0.76, 0.93]],
  ['snow', [0.92, 0.97, 1]],
  ['fog', [0.9, 0.94, 0.96]],
  ['heat', [1, 0.96, 0.87]],
];
function ambient(m) {
  const tint = m.scene.tint.slice();
  // A cloud matters only while the sun is what lights the room.
  const cloud = 1 - 0.1 * overcast(m.t) * (1 - m.light.night) + 0.12 * m.storm;
  for (let i = 0; i < 3; i++) tint[i] *= cloud;
  for (const [kind, cast] of casts) {
    const amount = strength(kind, m.t, m.weather);
    if (amount) for (let i = 0; i < 3; i++) tint[i] *= 1 + (cast[i] - 1) * amount;
  }
  return tint.map((v) => min(255, v));
}

// Low sun hangs in the air between the glass and the floor.
function shafts(ctx, m, p) {
  const low = clamp((1 - m.light.sun) * 2.2) * m.sun;
  if (low < 0.05) return;
  const { step, side, skew, length } = beam(m.light, false);
  const at = (along, depth, z) => {
    const [x, y] = project(side === 'left' ? [depth, along] : [along, depth]);
    return [x, y - z];
  };
  const mask = layer(`shaft:${side}:${step}`, W, H, (g) => {
    const color = mood(step / 12).beam.map(round);
    for (const [a, b] of panes[side]) {
      const top = at(a, 0, 57),
        end = at(a + skew * length, length, 0);
      const fade = g.createLinearGradient(...top, ...end);
      fade.addColorStop(0, `rgba(${color},.55)`);
      fade.addColorStop(1, `rgba(${color},0)`);
      g.fillStyle = fade;
      g.beginPath();
      g.moveTo(...top);
      g.lineTo(...at(b, 0, 57));
      g.lineTo(...at(b + skew * length, length, 0));
      g.lineTo(...end);
      g.closePath();
      g.fill();
    }
  });
  ctx.globalAlpha = low * 0.2;
  ctx.drawImage(mask, 0, 0);
  // Dust turns over slowly, and only shows while it is in a beam.
  const list = panes[side];
  for (let i = 0; i < 34; i++) {
    const [a, b] = list[i % list.length],
      k = (i * 0.37 + p * 0.011) % 1,
      depth = k * length;
    const along = a + (b - a) * ((i * 0.618) % 1) + skew * depth + sin(p * 0.31 + i) * 4;
    const [x, y] = at(along, depth, (1 - k) * 46 + sin(p * 0.43 + i * 2) * 4);
    ctx.globalAlpha = low * sin(k * Math.PI) * (0.4 + 0.25 * sin(p * 0.9 + i * 1.7));
    box(ctx, round(x), round(y), 1 + (i % 5 === 0), 1, '#fff3c9');
  }
  ctx.globalAlpha = 1;
}
// Hallway light fans out over the boards as the gate slides back.
function doorway(ctx, gap) {
  if (!gap) return;
  const x = 190,
    y = 100,
    reach = 86;
  const mask = layer(`gate:${gap}`, 170, 90, (g) =>
    floorPlan(g, x, y, 170, 90, floorDepth, [255, 219, 153], (u, v) =>
      u > reach || abs(v - door[1]) > gap * (1 + u / 70) ? 0 : 1 - u / reach));
  ctx.globalAlpha = 0.42;
  ctx.drawImage(mask, x, y);
}
// Colored light on the fur and cloth nearest to whatever is shining.
function faces(ctx, m, actors, screens, p, gloom) {
  strengthOf = 1;
  const lift = 0.1 + 0.1 * gloom;
  for (const a of actors) {
    const seated = !a.walk;
    const [sx, sy, sdir] = seatAt(a.seat);
    const x = a.walk?.x ?? sx,
      y = a.walk?.y ?? sy,
      dir = a.walk?.dir ?? sdir;
    // Only a rim along the edge that faces the glass.
    if (seated) bloom(ctx, x + 11 * dir, y - 30, 4, 10, screens.color[a.seat], screens.level[a.seat] * lift);
    if (a.action === 'arcade' && !m.still)
      bloom(ctx, x + 8 * dir, y - 44, 10, 13, [mint, '#ff8a6b', '#ffe07a'][floor(p * 2.5) % 3], lift + 0.08);
    const near = 1 - hypot(x - cylinder[0], y - cylinder[1]) / 250;
    if (near > 0) bloom(ctx, x + (x < cylinder[0] ? 7 : -7), y - 28, 10, 18, neon, near * (0.1 + lift));
  }
}
function details(ctx, m, actors, screens, p, opts) {
  ctx.globalCompositeOperation = 'source-over';
  for (const a of actors) {
    if (a.walk || a.decor !== 5 || !(screens.level[a.seat] > 0)) continue;
    // The mushroom lamp stretches the keyboard's shadow away across the oak.
    const [x, y, dir] = seatAt(a.seat);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir, 1);
    ctx.globalAlpha = screens.level[a.seat] * (0.12 + 0.3 * m.light.night);
    stripe(ctx, 6, -26, 22, 2, '#241a3d');
    stripe(ctx, 9, -23, 17, 1, '#241a3d');
    ctx.restore();
  }
  // The lamp or light bar everyone at work has switched on, which is where their light comes from.
  const { lamps } = m.scene;
  if (lamps > 0.1)
    for (let i = 0; i < screens.level.length; i++) {
      const level = screens.level[i] * lamps;
      if (!level) continue;
      const [x, y, dir] = seatAt(i),
        [a, b, w, slope] = workstation(i, opts.owners[i], opts.layout).lamp;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(dir, 1);
      ctx.globalAlpha = level;
      stripe(ctx, a, b, w, 2, '#fff3cf', slope);
      if (slope) stripe(ctx, a - 1, b - 1, w + 2, 1, '#2b2747', slope);
      ctx.restore();
    }
  ctx.globalCompositeOperation = 'lighter';
  // Honey along the desks' polished edges late in the day.
  const { hour, east } = m.light;
  const polish = east ? 0 : m.sun * clamp(1 - abs(hour - 16.5) / 2.2);
  if (polish > 0.03)
    for (let i = 0; i < opts.owners.length; i++) {
      if (i >= seats.length && !opts.owners[i]) continue;
      const [x, y, dir] = seatAt(i);
      ctx.globalAlpha = polish * 0.6;
      const tip = dir > 0 ? x + 43 : x - 62;
      stripe(ctx, tip, dir > 0 ? y - 3 : y - 12, 19, 1, '#ffc65e', -dir);
    }
  // The glass reflects the neon as it breathes; traffic adds a travelling glint.
  if (opts.database?.active) {
    const at = m.still ? 40 : floor(p * 17) % 96;
    ctx.globalAlpha = 0.7;
    stripe(ctx, 694 + at, 310 + (at >> 1), 11, 2, '#a4fbff');
  }
  ctx.globalAlpha = 0.3 * neonPulse(p, m.still);
  stripe(ctx, 696, 312, 104, 1, neon);
  stripe(ctx, 803, 364, 136, 1, neon, -1);
  for (const dx of [-12, 0, 12]) line(ctx, 831 + dx, 352, 831 + dx, 362, 2, neon);
  ctx.globalAlpha = 1;
}

const rooms = new WeakMap();
export function drawLights(ctx, actors, p, opts) {
  const m = moment(ctx, p, opts);
  let screens = rooms.get(ctx);
  if (!screens) rooms.set(ctx, (screens = createScreens()));
  updateScreens(screens, actors, p, m.still, opts.owners);
  // A test result lights the desk it came from once: a green swell, or a stutter in red.
  const { effect } = opts,
    tested = !m.still && (effect?.kind === 'passed' || effect?.kind === 'failed') && actors.find((a) => a.id === effect.id);
  if (tested && !tested.walk)
    opts = {
      ...opts,
      result:
        effect.kind === 'passed'
          ? { seat: tested.seat, color: '#6dff9b', level: 0.95 * sin(Math.PI * effect.k) ** 0.6 }
          : { seat: tested.seat, color: coral, level: [0.8, 0.05, 0.7, 0.05, 0.45, 0.2][min(5, floor(effect.k * 6))] },
    };
  m.tint = ambient(m);
  const gloom = clamp(2.2 * (1 - (m.tint[0] + m.tint[1] + m.tint[2]) / 765));
  ctx.save();
  outline(ctx, m.extra);
  ctx.clip();
  ctx.imageSmoothingEnabled = false;
  if (gloom > 0.02) {
    const lights = lightMap(m, actors, screens, p, opts);
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(lights, -m.extra, 0);
  }
  ctx.globalCompositeOperation = 'lighter';
  strengthOf = 0.05 + 0.2 * gloom;
  shine(ctx, bloom, m, actors, screens, p, opts);
  shafts(ctx, m, p);
  doorway(ctx, opts.gap);
  faces(ctx, m, actors, screens, p, gloom);
  details(ctx, m, actors, screens, p, opts);
  ctx.restore();
}
