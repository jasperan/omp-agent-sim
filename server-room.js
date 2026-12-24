import { box, line, slab, stripe, disc } from './workbench.js';
import { displayFont } from './typeface.js';
import { popup, popupSize, popupWidth } from './clouds.js';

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
const burst = 300; // Packets of one worker that leave closer together travel as one.

// Names come from these lists alone, never from the text of a record.
const connections = new Map([['container', 'container'], ['dsn', 'DSN'], ['mcp', 'MCP'], ['driver', 'driver']]);
const actions = new Set(['query', 'execute', 'rerank', 'embed', 'store', 'recall']);

// A call that names its action may write. One without was recognized as a read.
export const isRead = (op) => !op.action;
export function callName(op) {
  const name = connections.get(op.path) ?? 'unknown connection';
  return actions.has(op.action) ? `${name} ${op.action}` : name;
}
// What a call set out to do, and what came of it once it succeeded.
const messages = {
  read: ['Reading Oracle', 'Oracle answered'],
  query: ['Querying Oracle', 'Query answered'],
  execute: ['Running SQL', 'SQL finished'],
  rerank: ['Ranking results', 'Results ranked'],
  embed: ['Making embeddings', 'Embeddings ready'],
  store: ['Saving to Oracle', 'Saved to Oracle'],
  recall: ['Recalling memories', 'Memories recalled'],
  call: ['Calling Oracle', 'Oracle replied'],
};
const calling = { edge: '#4d2a12', fill: '#ffd28a', text: '#4d2a12' },
  replying = { edge: '#0a3a49', fill: '#93f6ff', text: '#0a3a49' };
const purpose = (op) => (isRead(op) ? 'read' : actions.has(op.action) ? op.action : 'call');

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

// The activity count comes from this snapshot. Flights are edges, never timers
// that manufacture a successful result when an operation stops or disappears.
export function createTraffic() {
  let previous = new Map(), flights = [];
  function launch(route, start, returning) {
    const near = flights.find((f) => f.worker === route.worker && f.returning === returning && Math.abs(f.start - start) < burst);
    flights.push({ ...route, start: near?.start ?? start, returning });
  }
  return (workers, now, reset = false) => {
    const next = new Map();
    let active = 0, calls = 0;
    flights = reset ? [] : flights.filter((f) => now - f.start < flightTime);
    for (const worker of workers) {
      if (worker.state === 'offline' || worker.absent) continue;
      for (const op of worker.oracle ?? []) {
        const key = `${worker.id}:${op.id}`;
        next.set(key, op.phase);
        if (op.phase === 'running') {
          active++;
          if (!isRead(op)) calls++;
        }
        if (reset || previous.get(key) === op.phase || op.at > now || now - op.at > 5000) continue;
        const route = { key, worker: worker.id, path: op.path, action: op.action };
        if (op.phase === 'running' || (!previous.has(key) && op.phase === 'success' && op.startedAt)) {
          launch(route, now, false);
        }
        if (op.phase === 'success') {
          const outbound = flights.find((f) => f.key === key && !f.returning);
          launch(route, outbound ? outbound.start + flightTime : now, true);
        }
      }
    }
    // A fast read can finish before the request reaches the cloud. Finish the
    // trip in order, without extending the count past the recorded result.
    flights = flights.filter((f) => next.get(f.key) === 'success' || (!f.returning && next.get(f.key) === 'running'));
    previous = next;
    return { active, calls, flights };
  };
}

function burstLabel(group) {
  const [{ returning }] = group, what = purpose(group[0]), count = group.length;
  if (group.some((f) => purpose(f) !== what)) return `${count} ${returning ? 'Oracle replies' : 'calls to Oracle'}`;
  return messages[what][Number(returning)] + (count > 1 ? ` ×${count}` : '');
}

// Coalesce acknowledged saves until the first walking frame out of a desk.
// A turn ending, an idle snapshot or a move between lounge seats isn't a trip.
export function restUploads() {
  const shown = new Map();
  let flights = [];
  return (actors, workers, database, now) => {
    if (flights.length) flights = flights.filter(f => now - f.start < flightTime);
    for (const actor of actors) {
      if (!actor.leavingDesk || actor.absent || actor.state === 'offline') continue;
      const saved = workers.find(w => w.id === actor.id)?.savedAt;
      if (!saved || saved <= (shown.get(actor.id) ?? 0)) continue;
      shown.set(actor.id, saved);
      flights.push({ worker: actor.id, start: now, path: 'driver', action: 'store', returning: false });
    }
    return flights.length ? { ...database, flights: database.flights.concat(flights) } : database;
  };
}

// Ease at the endpoints but cruise through the middle. Sampling earlier
// times on this same path makes the wake shorten naturally at touchdown.
function travel(t) {
  const ramp = 0.18;
  if (t < ramp) return t * t / (2 * ramp * (1 - ramp));
  if (t > 1 - ramp) return 1 - (1 - t) ** 2 / (2 * ramp * (1 - ramp));
  return (t - ramp / 2) / (1 - ramp);
}

function packet(g, x, y, returning, t) {
  const color = returning ? neon : amber;
  const dx = cx - x, dy = cy - y;
  const arch = Math.min(98, 36 + Math.abs(dx) * 0.11) * (returning ? 0.58 : 1);
  const position = time => returning ? 1 - travel(time) : travel(time);
  const height = k => Math.round(y + dy * k - 4 * arch * k * (1 - k));
  const k = position(t), u = Math.round(x + dx * k), v = height(k);
  const alpha = g.globalAlpha;
  let px = u, py = v;
  for (let i = 1; i <= 12; i++) {
    const past = Math.max(0, t - i * 0.012);
    const p = position(past), sx = Math.round(x + dx * p), sy = height(p);
    g.globalAlpha = alpha * (13 - i) / 16;
    line(g, px, py, sx, sy, i < 5 ? 3 : 1, color);
    if (i % 3 === 0) {
      const r = i < 9 ? 2 : 1;
      disc(g, sx, sy, r, r, cream);
    }
    px = sx;
    py = sy;
    if (!past) break;
  }
  // Pixel glints fan out on departure and converge on delivery.
  const edge = Math.min(t, 1 - t) * 7;
  if (edge < 1) {
    const spread = Math.round(13 + 13 * edge);
    g.globalAlpha = alpha * (1 - edge);
    for (const dir of [-1, 1]) {
      const sx = u + dir * spread;
      box(g, sx - 3, v, 7, 1, color);
      box(g, sx, v - 3, 1, 7, cream);
      box(g, sx - dir * 4, v + 9, 2, 2, color);
    }
  }
  g.globalAlpha = alpha * 0.15;
  disc(g, u, v, 18, 12, color);
  g.globalAlpha = alpha;
  // A dark bevel and a travelling shine keep the packet legible over desks.
  box(g, u - 11, v - 7, 23, 14, ink);
  box(g, u - 9, v - 9, 19, 18, ink);
  box(g, u - 9, v - 6, 19, 12, color);
  box(g, u - 8, v - 6, 17, 1, cream);
  box(g, u + Math.round(14 * k) - 8, v - 7, 3, 2, '#ffffff');
  for (let j = -3; j < 5; j += 3) {
    box(g, u - 7, v + j, 2, 2, ink);
    box(g, u - 3, v + j, 4 - j / 3, 1, ink);
  }
  const dir = returning ? -1 : 1;
  for (let i = -3; i <= 3; i++) box(g, u + 5 + dir * (1 - Math.abs(i)), v + i, 2, 1, ink);
  return [u, v];
}

export function transfers(g, flights, actors, seatAt, now) {
  const groups = new Map(), labels = [];
  for (const flight of flights) {
    if (now < flight.start || now - flight.start >= flightTime) continue;
    const key = `${flight.returning}:${flight.start}:${flight.worker}`, group = groups.get(key);
    if (group) group.push(flight);
    else groups.set(key, [flight]);
  }
  for (const group of groups.values()) {
    const [flight] = group, t = (now - flight.start) / flightTime;
    const a = actors.find((a) => a.id === flight.worker);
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
      if (!flight.returning) {
        flight.fromX = x;
        flight.fromY = y;
      }
    }
    const [u, v] = packet(g, x, y, flight.returning, t);
    labels.push({ x: u, y: v, label: burstLabel(group), returning: flight.returning });
  }
  return labels;
}

// The pixels of the packet belong to the room. Its lettering belongs to the
// display, so even the wide view gets full-resolution type, just like speech.
export function databaseSigns(g, { active, calls }, labels, { X, Y, W, H, px, s, pulse = 1 }, placed) {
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
  // The same popups as the agents' receipts, riding above their packets.
  const size = popupSize(g), { h } = size;
  g.font = size.font;
  for (const { x, y, label, returning } of labels) {
    const u = X(x), v = Y(y);
    if (u < 0 || u >= W || v < 0 || v >= H) continue;
    const w = popupWidth(g, size, label), left = Math.max(0, Math.min(W - w, u - (w >> 1)));
    const lift = Math.ceil(9 * s) + 2 * size.pad, near = v - lift - h;
    let top = near;
    // Route around other signs, and reserve the place before token popups choose theirs.
    const taken = () => placed.some(b => left < b.x + b.w + unit && left + w + unit > b.x &&
      top < b.y + b.h + unit && top + h + unit > b.y);
    while (top >= 0 && taken()) top -= h + pad;
    if (top < 0) {
      top = v + lift;
      while (top + h <= H && taken()) top += h + pad;
      if (top + h > H) continue;
    }
    popup(g, size, left, top, w, returning ? replying : calling, label, top === near ? u : undefined);
    placed.push({ x: left, y: top, w, h });
  }
  g.restore();
}
