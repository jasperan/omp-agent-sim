// Everything outside the office, painted before the transparent room. Each
// distance drifts a little differently as the camera travels.
import { strength, snowDepth } from './atmosphere.js';
import { floorDepth, floorWidth, originX, originY } from './campus.js';
import { box } from './workbench.js';
import { Pen, clamp, hash, palette } from './city-art.js';
import { drawFar, drawMiddle, drawNeighbours, drawSky } from './skyline.js';
import { drawBuilding, drawForeground } from './rooftop.js';

const { floor, max, min, round, sin } = Math;
// Where the camera rests in an uncrowded office.
const home = [458, 240];

export function outlook(time, weather) {
  const of = (kind) => clamp(strength(kind, time, weather) || 0);
  const rain = of('rain'),
    storm = of('storm'),
    snow = of('snow'),
    fog = of('fog'),
    heat = of('heat');
  return {
    rain, storm, snow, fog, heat,
    wind: max(of('wind'), 0.7 * storm, 0.12),
    wet: rain > 0 || storm > 0,
    // How much weather hides the sky, and how much cloud it brings.
    foul: max(rain, storm, 0.9 * snow, fog),
    cloud: max(storm, 0.7 * rain, 0.55 * snow, 0.5 * of('wind')),
  };
}

// Close to a desk, the room itself covers the whole picture.
export function covered({ W, H, s, ox, oy, bounds }) {
  const x0 = -ox / s - 2,
    x1 = (W - ox) / s + 2,
    y0 = -oy / s - 2,
    y1 = (H - oy) / s + 2,
    depth = floorDepth - bounds.left;
  if (x0 < 42 || x1 > originX + floorWidth) return false;
  if (y0 < 6 + max(Math.abs(x0 - originX), Math.abs(x1 - originX)) / 2) return false;
  return (
    y1 < originY + depth / 2 + (x0 - originX + depth) / 2 &&
    y1 < originY + floorWidth / 2 + (originX + floorWidth - x1) / 2
  );
}

function veil(ctx, W, H, color, k) {
  if (k < 0.01) return;
  ctx.globalAlpha = min(1, k);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;
}
function banks(g, t, fog, color, seed) {
  if (!fog) return;
  for (let i = 0; i < 7; i++) {
    const h = hash(seed + i),
      w = 260 + 240 * h,
      x = ((h * 1700 + t * (3 + 4 * h)) % 1900) - 560,
      y = -30 + i * 44 + 8 * sin(t * 0.13 + i);
    g.globalAlpha = 0.2 * fog;
    for (let j = 0; j < 4; j++) box(g, x + j * 17, y + j * 5, w - j * 34, 5, color);
    for (let j = 1; j < 3; j++) box(g, x + j * 23, y - j * 5, w - j * 46, 5, color);
  }
  g.globalAlpha = 1;
}
// Flakes and drops keep the size of a room pixel and ignore the camera.
function fall(ctx, W, H, s, t, sky) {
  const px = max(1, round(s * 1.2)),
    wet = max(sky.rain, sky.storm);
  if (wet) {
    ctx.globalAlpha = wet;
    const lean = 0.12 + 0.35 * sky.wind;
    // Near drops are long and fast, those behind them short and faint.
    for (let i = 0; i < 190 + 130 * sky.storm; i++) {
      const near = i % 5 === 0, speed = (near ? 470 : 300) + 160 * hash(i),
        y = (hash(i + 500) * H + t * speed * s) % (H + 20 * px) - 10 * px,
        x = (((hash(i + 900) * W - y * lean) % W) + W) % W,
        n = near ? 7 + (i % 4) : 3 + (i % 3);
      ctx.fillStyle = near ? '#d5e2f48c' : '#a9bfe05c';
      for (let j = 0; j < n; j++) ctx.fillRect(round(x - j * 2 * px * lean), round(y + j * 2 * px), px, 2 * px);
    }
  }
  if (sky.snow) {
    ctx.globalAlpha = sky.snow;
    for (let i = 0; i < 340; i++) {
      const h = hash(i + 40),
        y = (hash(i + 500) * H + t * (16 + 26 * h) * s) % H,
        x = (((hash(i + 900) * W + (sin(t * 0.6 + i) * 9 + t * 60 * (sky.wind - 0.12)) * s) % W) + W) % W,
        n = h > 0.72 ? 2 * px : px;
      ctx.fillStyle = i % 3 ? '#cfdcf499' : '#f1f5ffcc';
      ctx.fillRect(round(x), round(y), n, n);
    }
  }
  ctx.globalAlpha = 1;
}
const drifting = { spring: ['#f3b0b8', '#f8d0c8'], autumn: ['#d9783f', '#e8ad58'] };
function litter(g, t, sky, season) {
  const colors = drifting[season];
  if (!colors || sky.wet) return;
  const n = 14 + round(26 * sky.wind),
    speed = 10 + 70 * sky.wind;
  for (let i = 0; i < n; i++) {
    const h = hash(i + 1200),
      k = (h * 1200 + t * speed * (0.6 + h)) % 1200;
    box(g, round(k - 160), round(-40 + ((i * 83) % 330) + 0.32 * k + 9 * sin(t * 1.7 + i)), 3, 1 + (floor(t * 4 + i) % 2), colors[i % 2]);
  }
}
function gusts(g, t, sky) {
  if (sky.wind < 0.5 || sky.still) return;
  for (let i = 0; i < 9; i++) {
    const k = (t * 0.5 + hash(i)) % 1,
      x = -200 + k * 1300,
      y = -20 + i * 58 + 6 * sin(t + i);
    g.globalAlpha = 0.28 * sky.wind * sin(k * Math.PI);
    box(g, round(x), round(y), 46, 1, '#dfe6f0');
    box(g, round(x + 38), round(y - 2), 14, 1, '#dfe6f0');
    box(g, round(x + 50), round(y - 5), 2, 3, '#dfe6f0');
  }
  g.globalAlpha = 1;
}

// `W`, `H`, `s`, `ox` and `oy` are the camera's own canvas size, scale and
// offset, so a room point x lands on ox + x * s here exactly as it does there.
export function drawCity(ctx, { W, H, s, ox, oy, bounds, time, now = Date.now(), light, weather = 'auto', season = 'summer', still = false }) {
  if (covered({ W, H, s, ox, oy, bounds })) return;
  const sky = outlook(time, weather);
  sky.still = still;
  const depth = snowDepth(time, weather);
  const twelfth = (k) => round(clamp(k) * 12);
  const key = `${twelfth(light.day)}/${twelfth(light.night)}/${east(light)}/${season}/${depth}`;
  const scene = {
    pal: tones(light),
    key, light, season, sky, depth, now, bounds,
    t: time,
    floorDepth: floorDepth - bounds.left,
    heat: sky.heat > 0.4,
    open: sky.heat > 0.4 || (season === 'spring' && !sky.foul) || (season === 'summer' && !sky.foul),
  };
  // Distant layers lag behind the camera. Reduced motion pins them down.
  const dx = still ? 0 : (W / 2 - ox) / s - home[0],
    dy = still ? 0 : (H / 2 - oy) / s - home[1];
  // Made anew for each picture: a shared one would keep the last canvas, and the room around it.
  const pen = new Pen();
  const aim = (k) => pen.aim(ctx, W, H, s, ox + dx * k * s, oy + dy * k * 0.5 * s);
  // How far the picture reaches above and below the building at its widest.
  // It depends on the canvas shape alone, so zooming never repaints a layer.
  const full = max(bounds.width, (bounds.height * W) / H) * (H / W),
    spare = max(0, (full - bounds.height) / 2);
  scene.crest = -spare - 20;
  scene.drop = min(900, 180 + 120 * Math.ceil(spare / 120));
  const { haze, mist } = scene.pal;
  const thick = max(sky.fog, 0.25 * max(sky.rain, sky.storm), 0.4 * sky.snow);

  ctx.save();
  ctx.imageSmoothingEnabled = s < 1;
  ctx.imageSmoothingQuality = 'medium';
  drawSky(aim(0.34), scene);
  drawFar(aim(0.24), scene);
  veil(ctx, W, clamp(pen.oy + 150 * s, 0, H), haze, 0.8 * thick);
  banks(pen, time, sky.fog, haze, 1);
  drawMiddle(aim(0.15), scene);
  veil(ctx, W, H, haze, 0.62 * thick);
  banks(pen, time * 1.3, sky.fog, haze, 20);
  drawNeighbours(aim(0.07), scene);
  veil(ctx, W, H, haze, 0.34 * thick);
  drawBuilding(aim(0), scene);
  litter(pen, time, sky, season);
  gusts(pen, time, sky);
  drawForeground(aim(-0.06), scene);
  aim(0);
  banks(pen, time * 1.7, sky.fog * 0.6, haze, 40);
  if (sky.heat) veil(ctx, W, H, '#ff9a55', 0.07 * sky.heat);

  // The street is somewhere below, in the dark.
  const edge = pen.oy + (bounds.height + scene.drop - 170) * s,
    floorY = pen.oy + (bounds.height + scene.drop - 10) * s;
  if (edge < H) {
    const fade = ctx.createLinearGradient(0, edge, 0, floorY);
    fade.addColorStop(0, mist + '00');
    fade.addColorStop(1, mist);
    ctx.fillStyle = fade;
    ctx.fillRect(0, max(0, floor(edge)), W, H);
  }
  fall(ctx, W, H, s, time, sky);
  ctx.restore();
}

// Colors move with the same steps as the painted layers.
let toned, tone;
// Half of the day has the sun in the east. It makes no difference at noon or at night.
const east = (light) => !!light.east && light.day < 1 && light.night < 1;
function tones(light) {
  const day = round(clamp(light.day) * 12),
    night = round(clamp(light.night) * 12);
  const key = (day * 13 + night) * 2 + east(light);
  if (toned !== key) {
    toned = key;
    tone = palette({ day: day / 12, night: night / 12, dawn: east(light) });
  }
  return tone;
}
