import { box, slab, stripe, disc } from './workbench.js';
import { displayFont } from './typeface.js';

import { floorWidth, project } from './campus.js';

// The annex starts outside the east edge of the maple floor. The two sides
// share only a wall at u = floorWidth; the door spans v = 14 to 58.
const [cornerX, cornerY] = project([floorWidth, -68]);
const ink = '#191e34', steel = '#536583', silver = '#96acc0', cream = '#fff4d6';
const neon = '#71ffff', amber = '#ffbd58', coral = '#ff6352';
const cx = cornerX - 3, base = cornerY + 65, cy = base - 73;
const flightTime = 1400;
export function inFlight(flights, now) {
  return flights.some(f => now >= f.start && now - f.start < flightTime);
}
// The neon breathes at one steady pace, busy or idle, around its resting glow.
const breath = 2.4, swell = 0.2;
export const neonPulse = (seconds, still) => still ? 1 : 1 + swell * Math.sin((seconds / breath) * 2 * Math.PI);
const burst = 300; // Calls of one worker that leave closer together share one trail.

// Names come from these lists alone, never from the text of a record.
const connections = new Map([['container', 'container'], ['dsn', 'DSN'], ['mcp', 'MCP'], ['driver', 'driver'],
  ['vector', 'Oracle Vector Agent']]);
const actions = new Set(['query', 'execute', 'rerank', 'embed', 'store', 'recall']);

// A call that names its action may write. One without was recognized as a read.
export const isRead = (op) => !op.action;
export function callName(op) {
  const name = connections.get(op.path) ?? 'unknown connection';
  return actions.has(op.action) ? `${name} ${op.action}` : name;
}
function rack(g, x, y, d) {
  g.save();
  g.translate(x, y);
  g.scale(d, 1);
  slab(g, 0, -55, 16, 16, 54, ink, ink, ink);
  slab(g, 0, -54, 15, 15, 51, silver, '#3c526a', '#252e4d');
  slab(g, 0, -54, 12, 12, 1, '#41516a', ink, ink);
  for (let i = 0; i < 6; i++) {
    const h = -45 + 8 * i;
    stripe(g, -13, h, 13, 7, ink);
    stripe(g, -12, h + 1, 10, 4, '#374361');
    stripe(g, -12, h + 1, 10, 1, steel);
    box(g, -11, h + 3, 2, 1, silver);
    stripe(g, 2, h + 7, 11, 3, ink, -1);
  }
  g.restore();
}

function cloud(g, color) {
  for (const [x, y, w] of [[-13, 3, 8], [-5, -2, 10], [6, 0, 8], [14, 4, 7]]) {
    disc(g, cx + x, cy + y, w + 2, w + 2, ink);
  }
  box(g, cx - 14, cy + 2, 29, 11, ink);
  for (const [x, y, w] of [[-13, 3, 8], [-5, -2, 10], [6, 0, 8], [14, 4, 7]]) {
    disc(g, cx + x, cy + y, w, w, color);
  }
  box(g, cx - 14, cy + 2, 29, 9, color);
  // Red racetrack O on the cloud.
  for (const [radius, paint] of [[6, '#d52e24'], [3, color]]) {
    for (const dx of [-6, 6]) disc(g, cx + dx, cy + 2, radius, radius, paint);
    box(g, cx - 6, cy + 2 - radius, 13, 2 * radius + 1, paint);
  }
}
function cylinder(g) {
  for (let i = 0; i < 3; i++) {
    const y = base - 5 - i * 13;
    disc(g, cx, y, 22, 8, ink);
    box(g, cx - 22, y - 10, 45, 11, ink);
    disc(g, cx, y - 1, 20, 7, neon);
    disc(g, cx, y - 3, 20, 7, '#14688d');
    box(g, cx - 20, y - 10, 41, 8, '#14688d');
    box(g, cx - 17, y - 9, 3, 9, '#26cce5');
    disc(g, cx, y - 10, 22, 8, ink);
    disc(g, cx, y - 10, 20, 7, neon);
    disc(g, cx, y - 9, 18, 5, '#268fc7');
  }
  disc(g, cx, base - 41, 11, 4, cream);
  disc(g, cx, base - 41, 7, 2, '#268fc7');
}
function doorway(g) {
  const [x, y] = project([floorWidth, 58]);
  // Sightline through the raised shutter: maple floor, warm light and
  // alternating brass treads, then a rubber mat on the cold side.
  slab(g, x + 44, y - 22, 21, 44, 0, ink);
  slab(g, x + 44, y - 22, 18, 43, 0, '#4e6679');
  for (let k = 3; k < 18; k += 4) stripe(g, x + k, y + Math.floor(k / 2), 44, 1, '#283d53', -1);
  for (let k = 0; k < 4; k++) stripe(g, x - 16 + k * 4, y - 8 + k * 2, 44, 2, '#f7be7366', -1);
  stripe(g, x, y - 54, 44, 53, '#ffb7591a', -1);
  stripe(g, x, y - 55, 44, 6, ink, -1);
  stripe(g, x, y - 52, 44, 2, '#ffd799', -1);
  stripe(g, x, y - 2, 44, 4, ink, -1);
  stripe(g, x, y - 1, 44, 2, amber, -1);
  for (const i of [0, 44]) {
    const h = y - i / 2;
    box(g, x + i - 4, h - 58, 9, 60, ink);
    box(g, x + i - 2, h - 55, 5, 53, steel);
    box(g, x + i - 1, h - 47, 2, 38, '#ffc477');
    box(g, x + i - 3, h - 7, 7, 6, '#314054');
  }
  box(g, x + 40, y - 56, 9, 12, ink);
  box(g, x + 42, y - 54, 5, 4, '#aadedb');
  box(g, x + 42, y - 48, 4, 2, '#c08153');
  // An enamel keycard pictogram on the lintel.
  stripe(g, x + 10, y - 71, 23, 12, ink, -1);
  for (let i = 0; i < 3; i++) stripe(g, x + 14, y - 71 + i * 3, 14, 2, cream, -1);
}

export function serverRoom(g) {
  const x = cornerX, y = cornerY;
  slab(g, x, y, 108, 140, 11, ink, '#25334e', '#324866');
  for (const [a, b, w, dir] of [[x - 140, y + 70, 108, 1], [x - 32, y + 124, 140, -1]]) {
    stripe(g, a, b + 4, w, 2, '#779abc', dir);
    stripe(g, a, b + 9, w, 2, ink, dir);
  }
  for (let i = 0; i < 6; i++) for (let j = 0; j < 7; j++) {
    const a = x + 18 * i - 20 * j, b = y + 9 * i + 10 * j;
    slab(g, a, b + 1, 17, 19, 0, (i + j) % 2 ? '#465b72' : '#526982');
    stripe(g, a - 18, b + 10, 17, 1, '#72869b');
    if (i === 5 || j === 6) for (let k = 0; k < 3; k++) stripe(g, a - 3 + 3 * k, b + 7 + k, 9, 1, '#293e58', -1);
  }
  // Louvered walls stop at either jamb; no partition across the opening.
  for (const [a, b, w, dir] of [[x - 140, y + 70, 14, -1], [x - 82, y + 41, 82, -1], [x, y, 108, 1]]) {
    stripe(g, a, b - 68, w, 69, ink, dir);
    stripe(g, a, b - 67, w, 3, silver, dir);
    stripe(g, a, b - 62, w, 58, '#2b3b56', dir);
    stripe(g, a, b - 5, w, 2, '#587998', dir);
    for (let j = 2; j < w - 3; j += 6) stripe(g, a + j, b - 60 + dir * j / 2, 3, 53, '#354b66', dir);
  }
  stripe(g, x - 126, y - 5, 44, 14, '#29384f', -1);
  stripe(g, x - 126, y - 4, 44, 3, silver, -1);
  doorway(g);
  // Copper cable tray branching out to the two equipment banks.
  for (const dx of [-5, 5]) {
    box(g, cx + dx - 2, cy + 10, 4, 34, ink);
    box(g, cx + dx, cy + 10, 1, 34, coral);
  }
  for (const [a, b, dir] of [[cx - 50, base - 33, 1], [cx + 56, base - 35, -1]]) {
    rack(g, a + dir * 16, b - 9, dir);
    rack(g, a, b, dir);
    rack(g, a - dir * 16, b + 9, dir);
  }
  disc(g, cx, base + 3, 35, 15, ink);
  disc(g, cx, base, 33, 14, steel);
  // Cache the illuminated room with the furniture, even when no calls run.
  const halo = g.createRadialGradient(cx, base - 23, 4, cx, base - 23, 66);
  halo.addColorStop(0, '#4ef9ffbd');
  halo.addColorStop(1, '#18afff00');
  box(g, cx - 66, base - 89, 132, 132, halo);
  disc(g, cx, base, 30, 12, neon);
  cylinder(g);
  cloud(g, '#eaffff');
  for (const [a, b, w, dir] of [[x - 140, y + 70, 108, 1], [x - 32, y + 124, 140, -1]]) {
    stripe(g, a, b - 20, w, 19, '#8adfff30', dir);
    stripe(g, a, b - 21, w, 2, silver, dir);
    stripe(g, a, b - 2, w, 2, ink, dir);
    for (let i = 0; i <= w; i += w / 4) {
      box(g, a + i - 1, b + Math.floor(dir * i / 2) - 21, 3, 22, '#344662');
      if (i < w) stripe(g, a + i + 4, b + Math.floor(dir * (i + 4) / 2) - 17, 12, 2, '#c4eaff70', dir);
    }
  }
}

export function databaseLights(g, t, count = 0, still = false) {
  const lift = (neonPulse(t, still) - 1) / swell;
  if (lift > 0) {
    // Above its resting glow, the light spills a little further.
    const halo = g.createRadialGradient(cx, base - 23, 8, cx, base - 23, 84);
    halo.addColorStop(0, '#4ef9ff70');
    halo.addColorStop(1, '#18afff00');
    g.save();
    g.globalAlpha = lift;
    box(g, cx - 84, base - 107, 168, 168, halo);
    g.restore();
  }
  const beat = Math.floor(t * (count ? 6 : 1));
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++)
    box(g, cx + 5 + j * 4, base - 8 - i * 13, 2, 3, (beat + i) % 3 === j ? cream : neon);
  if (count) for (let j = 0; j < 3; j++)
    box(g, cx - 1, cy + 14 + (Math.floor(t * 27) + j * 4) % 10, 3, 2, neon);
  for (let i = 0; i < 6; i++) {
    const color = (i + beat) % 3 === 1 ? cream : neon;
    box(g, cx - 77, base - 66 + i * 8, 3, 2, color);
    box(g, cx + 81, base - 68 + i * 8, 3, 2, color);
  }
}

// Every recorded exchange between a worker and Oracle sends one request to the cloud:
// calls the watcher recognized, Oracle Vector Agent's work on a tool result and saves of
// activity. A reply follows only what was confirmed. The count comes from this snapshot;
// flights are edges, never timers that manufacture a result.
const fresh = 5000; // Older news is history, however it arrives.
export function createTraffic() {
  let previous = new Map(), saves = new Map(), flights = [], looked;
  function launch(worker, key, start, returning) {
    const near = flights.find((f) => f.worker === worker && f.returning === returning && Math.abs(f.start - start) < burst);
    flights.push({ key, worker, start: near?.start ?? start, returning });
  }
  return (workers, now, reset = false) => {
    const next = new Map(), stored = new Map(), waiting = new Set();
    let active = 0, calls = 0;
    flights = reset ? [] : flights.filter((f) => now - f.start < flightTime);
    for (const worker of workers) {
      if (worker.state === 'offline' || worker.absent) continue;
      const { id, savedAt } = worker;
      for (const op of worker.oracle ?? []) {
        const key = `${id}:${op.id}`, known = previous.has(key);
        next.set(key, op.phase);
        if (op.phase === 'running') {
          active++;
          waiting.add(id);
          if (!isRead(op)) calls++;
        }
        if (reset || previous.get(key) === op.phase || op.at > now || now - op.at > fresh) continue;
        // A call can start and end between two looks, whatever came of it.
        if (op.phase === 'running' || (!known && op.startedAt)) launch(id, key, now, false);
        // A fast one can finish before its request reaches the cloud, so the reply waits.
        if (op.phase === 'success') {
          const outbound = flights.find((f) => f.key === key && !f.returning);
          launch(id, key, outbound ? outbound.start + flightTime : now, true);
        }
      }
      if (!savedAt) continue;
      stored.set(id, savedAt);
      if (reset || looked === undefined || savedAt <= (saves.get(id) ?? looked) || now - savedAt > fresh) continue;
      // Oracle confirms a save once it is done, so both ways are known at the same time.
      launch(id, `${id}:save`, now, false);
      launch(id, `${id}:save`, flights.at(-1).start + flightTime, true);
    }
    previous = next;
    saves = stored;
    looked = now;
    return { active, calls, flights, waiting };
  };
}

// Ease at the endpoints but cruise through the middle.
function travel(t) {
  const ramp = 0.18;
  if (t < ramp) return t * t / (2 * ramp * (1 - ramp));
  if (t > 1 - ramp) return 1 - (1 - t) ** 2 / (2 * ramp * (1 - ramp));
  return (t - ramp / 2) / (1 - ramp);
}

// Requests and replies as trails of light, in the room's coordinates: where each begins
// and ends along its own arc. With motion paused nothing travels, so every worker still
// waiting for Oracle has one steady line to it instead. A reply is a moment; it has none.
export function trails({ flights, waiting }, actors, seatAt, now, still = false) {
  const lights = new Map();
  if (still) for (const worker of waiting) lights.set(worker, { worker, returning: false, still });
  else for (const flight of flights) {
    if (now < flight.start || now - flight.start >= flightTime) continue;
    const key = `${flight.returning}:${flight.start}:${flight.worker}`;
    if (!lights.has(key)) lights.set(key, flight);
  }
  const found = [];
  for (const flight of lights.values()) {
    const { worker, returning } = flight, a = actors.find((a) => a.id === worker);
    if (!a || a.absent || a.state === 'offline') continue;
    // A departing worker cannot drag an upload along behind them. Results,
    // on the other hand, should land where their recipient is now.
    let x = flight.fromX, y = flight.fromY;
    if (x === undefined) {
      if (a.walk) {
        x = a.walk.x;
        y = a.walk.y - 63;
      } else {
        [x, y] = seatAt(a.seat);
        y -= 44;
      }
      if (!returning) {
        flight.fromX = x;
        flight.fromY = y;
      }
    }
    const dx = cx - x, dy = cy - y, arch = Math.min(98, 36 + Math.abs(dx) * 0.11) * (returning ? 0.58 : 1);
    // From 0, where it sets out, to 1, where it arrives.
    const at = (way) => {
      const k = returning ? 1 - way : way;
      return [x + dx * k, y + dy * k - 4 * arch * k * (1 - k)];
    };
    const t = still ? 1 : (now - flight.start) / flightTime;
    // The head arrives early and the rest of the light follows it in.
    found.push({ worker, returning, still, t, at, head: travel(Math.min(1, t / 0.66)), tail: still ? 0 : travel(Math.max(0, (t - 0.34) / 0.66)) });
  }
  return found;
}

const lights = { false: ['255,176,72', '255,240,205'], true: ['64,226,255', '226,255,255'] };
// Soft edges come from layers, each narrower and brighter: [half width, opacity, white-hot].
const layers = [[15, 0.07], [10, 0.11], [6, 0.2], [3, 0.5], [1.2, 0.95, true]];
// Drawn on the display itself, over the pixels of the room, so the light stays smooth at
// any distance. `x` and `y` take room coordinates to canvas pixels.
export function drawTrails(g, found, { x, y, s, px }, seconds = 0) {
  if (!found.length) return;
  const unit = Math.max(s, 0.9 * px), steps = 36;
  g.save();
  const bloom = (point, radius, rgb, strength) => {
    if (strength <= 0) return;
    const X = x(point[0]), Y = y(point[1]), glow = g.createRadialGradient(X, Y, 0, X, Y, radius);
    for (const [k, a] of [[0, 1], [0.18, 0.55], [0.45, 0.16], [1, 0]]) glow.addColorStop(k, `rgba(${rgb},${a * strength})`);
    g.fillStyle = glow;
    g.fillRect(X - radius, Y - radius, 2 * radius, 2 * radius);
  };
  for (const { returning, still, t, at, head, tail } of found) {
    const [color, core] = lights[returning], tip = at(head), length = head - tail;
    if (length > 0.001) {
      const points = Array.from({ length: steps + 1 }, (_, i) => {
        const [u, v] = at(tail + length * i / steps);
        return [x(u), y(v)];
      });
      const normals = points.map((_, i) => {
        const a = points[Math.max(0, i - 1)], b = points[Math.min(steps, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
        return [-dy / d, dx / d];
      });
      // One tapering ribbon, `drift` canvas pixels beside the arc at each step.
      const ribbon = (width, fill, drift) => {
        const side = (i, dir) => {
          const k = i / steps, w = width * (still ? 0.7 : k ** 0.75) * Math.min(1, (1 - k) * steps / 3), off = drift(k) + dir * w;
          return [points[i][0] + normals[i][0] * off, points[i][1] + normals[i][1] * off];
        };
        g.beginPath();
        for (let i = 0; i <= steps; i++) g.lineTo(...side(i, 1));
        for (let i = steps; i >= 0; i--) g.lineTo(...side(i, -1));
        g.closePath();
        g.fillStyle = fill;
        g.fill();
      };
      const reach = Math.max(1, ...points.map(([u, v]) => Math.hypot(u - points[steps][0], v - points[steps][1])));
      const fading = (rgb, a) => {
        const light = g.createRadialGradient(...points[steps], 0, ...points[steps], reach);
        for (const [k, share] of [[0, 1], [0.35, 0.62], [0.7, 0.2], [1, 0]]) light.addColorStop(k, `rgba(${rgb},${a * (still ? 0.45 + 0.3 * share : share)})`);
        return light;
      };
      // Color lies on the room, so that daylight doesn't bleach it; only the core adds light.
      for (const [w, a, hot] of layers) {
        g.globalCompositeOperation = hot ? 'lighter' : 'source-over';
        ribbon(w * unit * (still ? 0.6 : 1), fading(hot ? core : color, a), () => 0);
      }
      // Two threads wind loosely around the light and close up at both ends.
      if (!still) for (const turn of [0, Math.PI])
        ribbon(0.7 * unit, fading(core, 0.6), (k) => 9 * unit * Math.sin(Math.PI * k) * Math.sin(k * 7 + seconds * 5 + turn));
    }
    g.globalCompositeOperation = 'lighter';
    const ease = (k) => Math.max(0, Math.min(1, k)) ** 2;
    // It gathers where it leaves, glows as it travels and dissolves where it arrives.
    bloom(tip, 22 * unit, color, still ? 0.4 : 0.8 * (1 - ease((t - 0.62) / 0.3)));
    bloom(tip, 6 * unit, core, still ? 0.5 : 1 - ease((t - 0.62) / 0.25));
    if (still) continue;
    bloom(at(0), (12 + 30 * t) * unit, color, 0.5 * ease(1 - t / 0.35));
    if (t > 0.6) bloom(at(1), (14 + 50 * (t - 0.6)) * unit, color, 0.7 * Math.sin(Math.PI * (t - 0.6) / 0.4));
  }
  g.restore();
}

// The sign's lettering belongs to the display, so even the wide view gets full-resolution type.
export function databaseSigns(g, { active, calls }, { X, Y, W, H, px, pulse = 1 }, placed) {
  const unit = Math.max(1, Math.round(px)), pad = Math.round(4 * px);
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  function plate(x, y, w, h, color) {
    box(g, x + unit, y, w - 2 * unit, h, ink);
    box(g, x, y + unit, w, h - 2 * unit, ink);
    box(g, x + pad, y + h - unit, w - 2 * pad, unit, color);
    placed.push({ x, y, w, h });
  }
  const x = X(cx), y = Y(base + 14);
  if (x >= 0 && x < W && y >= 0 && y < H) {
    const status = active ? `${active} ${calls ? 'CALL' : 'READ'}${active > 1 ? 'S' : ''}` : 'IDLE';
    g.save();
    g.font = displayFont(15 * px);
    const w = Math.ceil(g.measureText(status).width) + 4 * pad, h = Math.round(23 * px);
    const left = Math.max(0, Math.min(W - w, x - (w >> 1)));
    const top = Math.min(H - h, y);
    plate(left, top, w, h, neon);
    g.fillStyle = neon;
    g.shadowColor = '#41faff80';
    g.shadowBlur = (3 + 12 * (pulse - 1)) * px;
    g.fillText(status, left + (w >> 1), top + Math.round(16 * px));
    g.restore();
  }
  g.restore();
}
