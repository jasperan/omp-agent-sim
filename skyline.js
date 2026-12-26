// The city behind the rooftop, from the sky down to the neighbours' windows.
// Tiles are painted once per hour of light; only what moves is drawn live.
import { box, disc, line, slab } from './workbench.js';
import { blend, clamp, dice, hash, letter, painted, sink, wall } from './city-art.js';
import { construction, moonPhase, story, workingLate } from './stories.js';

const { floor, round, sin, cos, PI } = Math;
const paper = '#fff0cf',
  coral = '#f0705f',
  mint = '#76dcb8',
  gold = '#ffc76e';
const wrap = (v, n) => ((v % n) + n) % n;

// ---- Sky ----

function cloud(g, x, y, size, top, shade) {
  const w = 18 + size * 9;
  box(g, x + w * 0.3, y - 6, w * 0.32, 3, top);
  box(g, x + w * 0.16, y - 3, w * 0.62, 3, top);
  box(g, x, y, w, 3, top);
  box(g, x - w * 0.12, y + 3, w * 1.2, 2, shade);
  box(g, x + w * 0.2, y + 5, w * 0.7, 1, shade);
}
function moon(g, x, y, phase, pal) {
  const r = 12,
    k = cos(phase * 2 * PI);
  g.glow(x, y, 46, 46, '#b9b4ff3d');
  disc(g, x, y, r, r, blend(pal.zenith, '#8f8fc0', 0.22));
  for (let i = -r; i <= r; i++) {
    const w = r * Math.sqrt(1 - (i * i) / (r * r)),
      a = round(phase < 0.5 ? k * w : -w),
      b = round(phase < 0.5 ? w : -k * w);
    if (b > a) box(g, x + a, y + i, b - a, 1, '#f6e9cb');
  }
  for (const [u, v, n] of [[-4, -3, 2], [3, 4, 2], [5, -5, 1]]) {
    const w = r * Math.sqrt(1 - (v * v) / (r * r)),
      lit = phase < 0.5 ? u > k * w + n : u < -k * w - n;
    if (lit) disc(g, x + u, y + v, n, n, '#d9c9b3');
  }
}
function balloon(g, k, t) {
  const x = round(-120 + 1180 * k),
    y = round(34 - 26 * sin(k * PI) + 2 * sin(t * 0.6));
  disc(g, x, y, 10, 11, '#6d3d50');
  disc(g, x, y, 9, 10, coral);
  disc(g, x, y, 5, 10, gold);
  disc(g, x, y, 2, 10, coral);
  box(g, x - 4, y + 11, 1, 6, '#5b4052');
  box(g, x + 4, y + 11, 1, 6, '#5b4052');
  box(g, x - 4, y + 16, 9, 5, '#8a5a48');
  if (t % 7 < 1.6) box(g, x - 1, y + 11, 3, 3, '#ffe9a8');
}
function flock(g, k, t, color) {
  const x = 1040 - 1180 * k,
    y = 30 + 14 * sin(k * 5);
  for (let i = -4; i <= 4; i++) {
    const a = round(x + Math.abs(i) * 11),
      b = round(y + i * 5 + 2 * sin(t * 1.3 + i)),
      up = sin(t * 7 + i) > 0 ? -2 : 1;
    box(g, a, b, 3, 1, color);
    box(g, a - 2, b + up, 2, 1, color);
    box(g, a + 3, b + up, 2, 1, color);
  }
}

export function drawSky(g, scene) {
  const { ctx } = g,
    { pal, light, sky, t, now } = scene;
  const high = Math.min(-90, scene.crest);
  const shade = ctx.createLinearGradient(0, g.oy + high * g.s, 0, g.oy + 104 * g.s);
  shade.addColorStop(0, pal.zenith);
  shade.addColorStop(1 - 97 / (104 - high), pal.sky);
  shade.addColorStop(1, pal.horizon);
  ctx.fillStyle = shade;
  // Towers and hills cover everything lower down.
  const base = clamp(g.oy + 125 * g.s, 0, g.H);
  ctx.fillRect(0, 0, g.W, base);

  const clear = 1 - sky.foul;
  if (light.night > 0.15 && clear > 0.05) {
    for (let j = floor(g.top / 30); j * 30 < Math.min(g.bottom, 110); j++) {
      for (let i = floor(g.left / 44); i * 44 < g.right; i++) {
        const h = hash(i * 7919 + j * 104729 + 17);
        g.globalAlpha = light.night * clear * (0.3 + 0.5 * h) * (h > 0.8 ? 0.65 + 0.35 * sin(t * 0.9 + h * 60) : 1);
        box(g, i * 44 + h * 42, j * 30 + ((h * 997) % 1) * 28, h > 0.93 ? 2 : 1, h > 0.93 ? 2 : 1, h > 0.5 ? '#ffe9c9' : '#c8c6f5');
      }
    }
    g.globalAlpha = light.night * clear;
    moon(g, 893, 38, moonPhase(now), pal);
    g.globalAlpha = 1;
  }
  if (light.night < 1) {
    const x = light.east ? 62 : 905,
      y = round(68 - 58 * clamp(light.sun ?? light.day));
    g.globalAlpha = (1 - light.night) * (0.25 + 0.75 * clear);
    g.glow(x, y, 74, 60, light.day > 0.5 ? '#fff0c066' : '#ffb27a80');
    disc(g, x, y, 11, 11, light.day > 0.5 ? '#f6ecc9' : '#ffd29a');
    g.globalAlpha = 1;
  }
  const at = { light, foul: sky.foul };
  const pass = story('satellite', t, at);
  if (pass !== null) {
    const x = -90 + 1100 * pass,
      y = 6 + 60 * (pass - 0.5) ** 2;
    box(g, x, y, 2, 1, '#fff7df');
    if (pass > 0.45 && pass < 0.52) g.glow(x + 1, y, 7, 7, '#fff7dfaa');
  }
  const rain = story('meteors', t, at);
  if (rain !== null) {
    const k = (t % 2.8) / 0.8,
      n = floor(t / 2.8);
    if (k < 1) {
      const x = 90 + 860 * hash(n) - 60 * k,
        y = -46 + 50 * hash(n + 91) + 26 * k;
      g.globalAlpha = sin(k * PI);
      line(g, round(x), round(y), round(x + 20), round(y - 9), 1, '#dfe0ff');
      box(g, x, y, 2, 2, '#fff8df');
      g.globalAlpha = 1;
    }
  }

  // Weather fronts bring lower, darker cloud that moves faster.
  if (sky.foul) {
    g.globalAlpha = sky.foul * 0.55;
    box(g, g.left, g.top, g.right - g.left, Math.min(g.bottom, 125) - g.top, blend(pal.sky, '#30334f', 0.6));
    g.globalAlpha = 1;
  }
  const many = 9 + round(13 * sky.cloud);
  const top = blend(pal.cloud, '#3a3a58', sky.storm * 0.6),
    under = blend(pal.cloudShade, '#232440', sky.storm * 0.6);
  for (let i = 0; i < many; i++) {
    const h = hash(i + 301);
    g.globalAlpha = i < 9 ? 0.75 : clamp(sky.cloud * 13 - (i - 9)) * 0.85;
    const x = wrap(h * 1900 + t * (1.1 + h + 5 * sky.wind), 1900) - 460;
    cloud(g, round(x), round(58 - (((i * 71) % 208) / 208) * Math.max(208, 40 - high)), 2 + (i % 4) + (i < 9 ? 0 : 5), top, under);
  }
  g.globalAlpha = 1;
  // One slow swell of light inside a distant cloud, never a flash.
  if (sky.storm && !sky.still) {
    const beat = (t % 23) - 11;
    if (beat > 0 && beat < 2.4) {
      const n = floor(t / 23),
        x = 60 + 880 * hash(n + 5);
      g.globalAlpha = sin((beat / 2.4) * PI) * 0.5 * sky.storm;
      g.glow(x, 8, 120, 46, '#b9a8f0');
      g.globalAlpha = 1;
    }
  }
  const drift = story('balloon', t, at);
  if (drift !== null) balloon(g, drift, t);
  const birds = story('flock', t, at);
  if (birds !== null) flock(g, birds, t, pal.low);
}

// ---- Far towers, cranes and hills ----

const farWidth = 1152,
  farTop = -90,
  farHeight = 330,
  farX = -200;
let twinkles = [];
function paintFar(g, pal) {
  g.translate(0, -farTop);
  const roll = dice(71),
    bottom = farTop + farHeight;
  twinkles = [];
  for (let x = 0; x < farWidth; x += 2) {
    const a = (x / farWidth) * 2 * PI,
      y = round(70 - 16 * sin(a * 2) - 8 * sin(a * 5 + 1));
    box(g, x, y, 2, bottom - y, pal.hill);
  }
  for (let z = 0; z < 2; z++) {
    const body = blend(pal.far, pal.haze, z ? 0 : 0.4),
      edge = blend(pal.farEdge, pal.haze, z ? 0 : 0.4),
      lit = blend(pal.lamp, body, z ? 0.25 : 0.5);
    for (let x = 0; x < farWidth; ) {
      const w = Math.min(farWidth - x, 12 + roll(22)),
        y = 28 + z * 24 + roll(34) - (roll(6) ? 0 : 34);
      box(g, x, y, w, bottom - y, body);
      box(g, x, y, 2, bottom - y, edge);
      const crown = roll(6);
      if (crown === 0) box(g, x + 4, y - 5, Math.max(2, w - 8), 5, body);
      if (crown === 1) box(g, x + (w >> 1), y - 15, 1, 15, body);
      if (crown === 2) {
        box(g, x + 3, y - 3, Math.max(2, w - 6), 3, edge);
        box(g, x + (w >> 1) - 1, y - 10, 2, 8, body);
      }
      if (crown === 3 && w > 12) disc(g, x + (w >> 1), y, (w >> 1) - 3, 5, body);
      for (let j = y + 5; j < 150; j += 6)
        for (let i = x + 4; i < x + w - 3; i += 4)
          if (roll(100) < pal.awake * 100) {
            box(g, i, j, 2, 2, lit);
            if (z && j < 110 && roll(9) === 0) twinkles.push([i, j]);
          } else if (roll(3) === 0) box(g, i, j, 2, 2, edge);
      x += w + roll(3);
    }
  }
  // Two harbour cranes stand idle beyond the towers.
  for (const x of [262, 540]) {
    line(g, x, 60, x, 8, 2, pal.farEdge);
    line(g, x - 14, 12, x + 38, 12, 2, pal.farEdge);
    line(g, x, 4, x + 34, 11, 1, pal.farEdge);
    line(g, x, 4, x - 12, 11, 1, pal.farEdge);
    box(g, x - 15, 12, 6, 5, pal.far);
  }
}
function site(g, pal, t, now, night) {
  const x = 748,
    base = 122,
    done = construction(now),
    floors = Math.max(1, round(done * 13)),
    top = base - floors * 7;
  const body = blend(pal.far, pal.mid, 0.35);
  for (let i = 0; i < floors; i++) {
    const y = base - (i + 1) * 7,
      bare = done < 1 && i >= floors - 3;
    if (bare) {
      box(g, x, y, 34, 1, pal.farEdge);
      for (let u = 0; u <= 32; u += 8) box(g, x + u, y, 2, 7, pal.farEdge);
    } else {
      box(g, x, y, 34, 7, body);
      box(g, x, y, 2, 7, pal.farEdge);
      for (let u = 5; u < 32; u += 5)
        box(g, x + u, y + 2, 3, 3, done === 1 && hash(i * 9 + u) < pal.awake ? pal.lamp : pal.farEdge);
    }
  }
  if (done === 1) {
    box(g, x + 8, top - 5, 18, 5, body);
    box(g, x + 16, top - 18, 2, 14, pal.farEdge);
    if (night) box(g, x + 15, top - 19, 4, 2, mint);
    return;
  }
  const head = top - 16,
    reach = round(30 * sin(t * 0.05 + 1)); // Never end on in a still picture.
  line(g, x + 42, base, x + 42, head, 2, gold + '99');
  line(g, x + 42 - reach, head, x + 42 + round(reach * 0.4), head, 2, gold + '99');
  box(g, x + 42 - reach, head, 1, 9 + round(4 * sin(t * 0.21)), pal.farEdge);
  if (t % 3 < 1.5) box(g, x + 41, head - 3, 3, 2, coral);
}
export function drawFar(g, scene) {
  const { pal, key, t, now, light, sky } = scene;
  const art = painted('far', key, farWidth, farHeight, (c) => paintFar(c, pal));
  const first = floor((g.left - farX) / farWidth),
    last = floor((g.right - farX) / farWidth);
  for (let n = first; n <= last; n++) g.image(art, farX + n * farWidth, farTop);
  box(g, g.left, farTop + farHeight, g.right - g.left, Math.max(0, g.bottom - farTop - farHeight), pal.far);
  const sparkle = (1 - clamp(light.day)) * (1 - sky.foul);
  if (sparkle > 0.1)
    for (let i = 0; i < twinkles.length; i++) {
      const k = sin(t * (0.5 + (i % 5) * 0.17) + i * 2.4);
      if (k < 0.55) continue;
      g.globalAlpha = sparkle * (k - 0.5) * 1.6;
      box(g, farX + twinkles[i][0], twinkles[i][1], 2, 2, '#ffe0a0');
    }
  g.globalAlpha = 1;
  site(g, pal, t, now, light.night > 0.3);
}

// ---- Middle distance: shops, railway and road ----

const midWidth = 960,
  midTop = 0,
  midHeight = 380,
  midX = -180;
const rail = 110,
  road = 150;
const neon = [coral, mint, gold, '#8ba6f5'];
function paintMid(g, pal) {
  const roll = dice(523);
  function block(x, w, y, body, edge, pitch) {
    box(g, x, y, w, midHeight - y, body);
    box(g, x, y, 2, midHeight - y, edge);
    box(g, x, y, w, 2, edge);
    if (roll(2)) box(g, x + 5, y - 6, 9, 6, body);
    if (roll(3) === 0) {
      box(g, x + w - 12, y - 9, 8, 7, edge);
      box(g, x + w - 11, y - 2, 1, 2, edge);
      box(g, x + w - 6, y - 2, 1, 2, edge);
    }
    for (let j = y + 7; j < midHeight - 6; j += pitch)
      for (let i = x + 5; i < x + w - 5; i += 8)
        box(g, i, j, 4, 5, roll(100) < pal.awake * 100 ? (roll(4) ? pal.lamp : '#8fbfb4') : edge);
  }
  // The insurance office. Its lights are drawn live.
  block(20, 48, 26, pal.mid, pal.midEdge, 9);
  for (let x = 72; x < midWidth; ) {
    const w = Math.min(midWidth - x, 26 + roll(30));
    block(x, w, 64 + roll(42), pal.mid, pal.midEdge, 10);
    x += w + roll(8);
  }
  // Plain light boxes over the shops.
  for (let i = 0; i < 9; i++) {
    const x = 210 + i * 68,
      y = 84 + roll(14);
    box(g, x, y, 7, 18, pal.low);
    box(g, x + 1, y + 1, 5, 16, blend(neon[i % 4], pal.mid, 0.35));
    box(g, x + 2, y + 4, 3, 1, pal.low);
    box(g, x + 2, y + 9, 3, 1, pal.low);
  }
  // Elevated railway.
  for (let x = 14; x < midWidth; x += 48) {
    box(g, x, rail + 4, 6, 60, pal.low);
    box(g, x - 3, rail + 5, 12, 3, pal.low);
    box(g, x + 26, rail - 18, 1, 18, pal.low);
    box(g, x + 22, rail - 18, 8, 1, pal.low);
  }
  box(g, 0, rail - 16, midWidth, 1, pal.low);
  box(g, 0, rail, midWidth, 6, pal.low);
  box(g, 0, rail, midWidth, 1, pal.midEdge);
  // The flyover, then the roofs just below it.
  box(g, 0, road, midWidth, 6, pal.low);
  box(g, 0, road, midWidth, 1, pal.midEdge);
  for (let x = 0; x < midWidth; ) {
    const w = Math.min(midWidth - x, 34 + roll(26));
    block(x, w, 162 + roll(26), pal.low, blend(pal.low, pal.midEdge, 0.4), 12);
    x += w;
  }
}
// The tea house blade and the theatre marquee. The street behind repeats; there is only one of each.
function teahouse(g, pal) {
  box(g, 0, 0, 11, 31, pal.low);
  [...'TEA'].forEach((char, i) => letter(g, char, 3, 3 + i * 9, 1, blend(mint, pal.mid, (1 - pal.awake) * 0.3)));
}
function marquee(g, pal) {
  box(g, 0, 0, 54, 13, pal.low);
  box(g, 0, 0, 54, 1, coral);
  box(g, 0, 12, 54, 1, coral);
  [...'THEATRE'].forEach((char, i) => letter(g, char, 4 + i * 7, 3, 1, blend(gold, pal.mid, (1 - pal.awake) * 0.25)));
}
function train(g, x, pal) {
  for (let i = 0; i < 5; i++) {
    const a = x + i * 42;
    box(g, a, rail - 11, 40, 10, pal.low);
    box(g, a + 1, rail - 11, 38, 2, '#b8746a');
    box(g, a + 1, rail - 4, 38, 2, '#8f5561');
    for (let j = 0; j < 6; j++) box(g, a + 3 + j * 6, rail - 8, 4, 3, j === 2 ? gold : '#ffdf9f');
  }
  g.glow(x + 214, rail - 6, 16, 7, '#ffd58a88');
}
export function drawMiddle(g, scene) {
  const { pal, key, t, light, sky } = scene;
  const art = painted('middle', key, midWidth, midHeight, (c) => paintMid(c, pal));
  const first = floor((g.left - midX) / midWidth),
    last = floor((g.right - midX) / midWidth);
  for (let n = first; n <= last; n++) g.image(art, midX + n * midWidth, midTop);
  g.image(painted('teahouse', key, 11, 31, (c) => teahouse(c, pal)), midX + midWidth + 128, 62);
  g.image(painted('marquee', key, 54, 13, (c) => marquee(c, pal)), midX + 868, 74);
  box(g, g.left, midTop + midHeight, g.right - g.left, Math.max(0, g.bottom - midTop - midHeight), pal.low);

  // Across the street, one floor at a time, people go home.
  const share = light.night > 0.25 ? workingLate(t) : 0.55 * (1 - clamp(light.day)) + 0.12;
  box(g, 802, 30, 46, 118, pal.mid);
  for (let i = 0; i < 98; i++) {
    const x = 805 + (i % 7) * 6,
      y = 34 + floor(i / 7) * 8;
    box(g, x, y, 4, 5, hash(i + 40) < share ? pal.lamp : pal.midEdge);
  }
  if (t % 71 < 34) train(g, round(-330 + (t % 71) * 46), pal);
  for (let i = 0; i < 24; i++) {
    const back = i % 2,
      x = wrap(i * 173 + t * (12 + (i % 5) * 2) * (back ? -1 : 1), 2100) - 700;
    box(g, round(x), road - 3 - back, 5, 3, pal.low);
    box(g, round(x) + (back ? 0 : 4), road - 2 - back, 2, 1, back ? '#ff9b78' : '#fff0b8');
  }
  // Streetlights go out one after another as the morning brightens.
  const dark = clamp(light.night) * 0.6 + (1 - clamp(light.day)) * 0.4;
  for (let i = floor(g.left / 38); i * 38 < g.right; i++) {
    const x = i * 38,
      on = clamp((dark - hash(i + 777) * 0.9) * 12);
    box(g, x, road - 13, 1, 13, pal.low);
    box(g, x, road - 13, 5, 1, pal.low);
    if (!on) continue;
    g.globalAlpha = on;
    box(g, x + 3, road - 12, 3, 2, '#ffdf9a');
    g.globalAlpha = on * (0.55 + 0.45 * sky.fog);
    g.glow(x + 4, road - 8, 13 + 8 * sky.fog, 12, '#ffc06a55');
  }
  // One tired neon tube.
  g.globalAlpha = 1;
  if (dark > 0.4 && t % 13 > 0.5) g.glow(-180 + midWidth + 133, 77, 16, 24, '#76dcb82e');
}

// ---- The neighbours ----

const half = 48,
  pad = 30,
  storey = 17,
  tall = 380;
const kinds = [
  ['near', 'nearSide'],
  ['plaster', 'plasterSide'],
];
// Left faces are lighter. Every lit window has something in it.
function homes(g, w, h, color, pal, roll, season) {
  box(g, 0, 0, w, h, color);
  box(g, 0, 0, w, 3, blend(color, pal.trim, 0.4));
  const seam = blend(color, '#0d0f22', 0.3);
  for (let y = 7; y < h; y += storey) {
    box(g, 0, y + 14, w, 1, seam);
    for (let x = 5; x < w - 9; x += 14) {
      const lit = roll(100) < pal.awake * 115;
      box(g, x - 1, y - 1, 11, 12, seam);
      box(g, x, y, 9, 10, lit ? pal.lamp : pal.glass);
      if (!lit) {
        box(g, x + 1, y + 1, 3, 1, pal.gleam);
        if (roll(3) === 0) box(g, x, y, 9, 4, pal.gleam);
        continue;
      }
      const inside = blend(pal.lamp, '#4a2f3d', 0.65);
      box(g, x, y, 9, 3, blend(pal.lamp, '#fff0c0', 0.35));
      switch (roll(6)) {
        case 0: // someone at the window
          box(g, x + 3, y + 3, 3, 3, inside);
          box(g, x + 2, y + 6, 5, 4, coral);
          break;
        case 1: // bookshelf
          for (let i = 0; i < 4; i++) box(g, x + 1 + i * 2, y + 5, 1, 4, i % 2 ? mint : inside);
          box(g, x, y + 9, 9, 1, inside);
          break;
        case 2: // pot plant
          box(g, x + 5, y + 7, 3, 3, inside);
          disc(g, x + 6, y + 5, 2, 2, '#4d8b6c');
          break;
        case 3: // pendant over a table
          box(g, x + 4, y, 1, 3, inside);
          box(g, x + 3, y + 3, 3, 1, paper);
          box(g, x + 1, y + 7, 7, 1, inside);
          break;
        case 4: // drawn curtains
          box(g, x, y, 3, 10, '#a35d60');
          box(g, x + 6, y, 3, 10, '#a35d60');
          break;
        default: // a cat on the sill
          box(g, x + 4, y + 7, 4, 3, inside);
          box(g, x + 3, y + 5, 3, 3, inside);
      }
    }
    if (roll(3) === 0) {
      // Balcony with whatever the season grows.
      const x = 3 + roll(2) * 14;
      box(g, x, y + 9, 27, 1, pal.metalLight);
      for (let i = 0; i < 27; i += 3) box(g, x + i, y + 9, 1, 6, pal.metal);
      box(g, x, y + 14, 27, 2, pal.metalDark);
      for (let i = 0; i < 3; i++) box(g, x + 3 + i * 8, y + 7, 4, 2, season === 'winter' ? pal.snow : ['#5b9b71', coral, '#5b9b71'][i]);
    }
  }
}
function paintHouse(g, kind, { pal, season, depth }) {
  const roll = dice(90 + kind * 37),
    [front, side] = kinds[kind];
  wall(g, 0, pad + half / 2, half, tall, 1, (c, w, h) => { homes(c, w, h, pal[front], pal, roll, season); sink(c, w, h, pal.mist, 70, 290, 0.96); });
  wall(g, half, pad + half, half, tall, -1, (c, w, h) => { homes(c, w, h, pal[side], pal, roll, season); sink(c, w, h, pal.mist, 60, 280, 1); });
  slab(g, half, pad, half, half, 0, pal.metalDark);
  slab(g, half, pad + 3, half - 6, half - 6, 0, depth ? blend(pal.deck, pal.snow, 0.25 * depth) : pal.deck);
  if (kind) {
    slab(g, half - 6, pad - 2, 18, 18, 11, pal.metalLight, pal.metal, pal.metalDark);
    line(g, half + 22, pad + 20, half + 22, pad - 14, 1, pal.metalLight);
    for (let i = 0; i < 3; i++) box(g, half + 18 + i, pad - 12 + i * 4, 9 - 2 * i, 1, pal.metalLight);
  } else {
    for (const x of [-9, 9]) box(g, half + x, pad + 6, 2, 14, pal.metalDark);
    disc(g, half + 1, pad + 7, 13, 5, pal.oakDark);
    box(g, half - 12, pad - 10, 27, 18, pal.oakDark);
    for (let i = 0; i < 27; i += 4) box(g, half - 12 + i, pad - 10, 2, 18, pal.oak);
    disc(g, half + 1, pad - 11, 14, 5, pal.metal);
    if (depth) disc(g, half + 1, pad - 11 - depth, 12, 4, pal.snow);
  }
}
function party(g, x, y, t) {
  // Three open windows on one floor, tilted with the wall.
  const colors = [coral, gold, mint, '#a98be8'];
  for (let i = 0; i < 3; i++) {
    const u = x + 5 + i * 14,
      v = y + floor((5 + i * 14) / 2);
    box(g, u, v, 9, 10, colors[floor(t * 1.4 + i) % 4]);
    for (let j = 0; j < 2; j++) {
      const hop = floor(t * 5 + i + j * 1.7) % 2;
      box(g, u + 1 + j * 4, v + 4 - hop, 3, 2, '#3a2540');
      box(g, u + 1 + j * 4, v + 6 - hop, 3, 4 + hop, j ? '#623a57' : '#3a2540');
    }
    const k = (t * 0.5 + i / 3) % 1;
    box(g, u + 4 + round(3 * sin(t * 2 + i)), v + 12 + round(k * 16), 1, 2, colors[(i + 2) % 4]);
  }
  for (let i = 0; i < 12; i++) box(g, x + i * 4, y - 4 + i * 2 + (i % 2), 2, 2, colors[(i + floor(t * 2)) % 4]);
  g.glow(x + 24, y + 16, 40, 28, '#f0a06c44');
}
function house(g, scene, index, cx, top) {
  const { pal, key, t, light, sky } = scene,
    kind = index & 1;
  if (cx - half > g.right || cx + half < g.left) return;
  const art = painted('house' + kind, key, half * 2, pad + half + tall, (c) => paintHouse(c, kind, scene));
  g.image(art, cx - half, top - pad);
  const foot = top + half + tall;
  if (foot - 24 < g.bottom) {
    // Nothing is left of it down there but the air above the street.
    box(g, cx - half, foot - 24, 2 * half, g.bottom - foot + 24, pal.mist);
  }
  // Laundry on the roof line answers the wind.
  for (let i = 0; i < 4 && !sky.wet; i++) {
    const x = cx - 38 + i * 8,
      y = top + 20 + i * 4,
      lift = round(sin(t * 2.6 + i) * 2.5 * sky.wind);
    box(g, x, y - 12, 8, 1, pal.metalLight);
    box(g, x + 1 + lift, y - 11, 5, 7, blend([paper, '#6aa6a8', coral, gold][i], pal.near, 0.45));
  }
  // An open window, hot nights only.
  if (sky.heat > 0.4)
    for (let i = 0; i < 4; i++) box(g, cx - half + 18 + i * 2, top + 24 + 24 + 9 + i + storey, 2, 5, pal.low);
  if (index) return;
  const scene2 = story('party', t, { light, foul: sky.foul });
  if (scene2 !== null) party(g, cx - half, top + half / 2 + 7 + storey, t);
}
export function drawNeighbours(g, scene) {
  // Behind the far corners of the roof, stepping down beside it as a crowd extends it.
  for (let i = 5; i >= 0; i--) if (905 + 112 * i - half < g.right) house(g, scene, i, 905 + 112 * i, 104 + [0, 38, 12][i % 3] + 34 * i);
  for (let i = floor((-36 - g.left + half) / 112); i >= 0; i--) house(g, scene, i + 1, -36 - 112 * i, 64 + 54 * i);
}
