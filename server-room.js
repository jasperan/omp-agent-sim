import { box, line, slab, stripe, disc } from './workbench.js';

import { floorWidth, project } from './campus.js';

// The annex starts outside the east edge of the maple floor. The two sides
// share only a wall at u = floorWidth; the door spans v = 14 to 58.
const [cornerX, cornerY] = project([floorWidth, -68]);
const ink = '#191e34', steel = '#536583', silver = '#96acc0', cream = '#fff4d6';
const neon = '#71ffff', amber = '#ffbd58', coral = '#ff6352';
const cx = cornerX - 3, base = cornerY + 65, cy = base - 73;
const flightTime = 1400;
const savingsTime = 4000;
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
function packetLabel(op) {
  if (op.path === 'container') return 'LOCAL';
  if (!connections.has(op.path)) return 'ORACLE';
  return `${callName(op)}${op.path === 'driver' && isRead(op) ? ' read' : ''}`.toUpperCase();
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
  // Red racetrack O, on the cloud even when the servers are dark.
  for (const [radius, paint] of [[6, '#d52e24'], [3, color]]) {
    for (const dx of [-6, 6]) disc(g, cx + dx, cy + 2, radius, radius, paint);
    box(g, cx - 6, cy + 2 - radius, 13, 2 * radius + 1, paint);
  }
}
function cylinder(g, active, t) {
  for (let i = 0; i < 3; i++) {
    const y = base - 5 - i * 13;
    disc(g, cx, y, 22, 8, ink);
    box(g, cx - 22, y - 10, 45, 11, ink);
    disc(g, cx, y - 1, 20, 7, active ? neon : steel);
    disc(g, cx, y - 3, 20, 7, active ? '#14688d' : '#35425f');
    box(g, cx - 20, y - 10, 41, 8, active ? '#14688d' : '#35425f');
    box(g, cx - 17, y - 9, 3, 9, active ? '#26cce5' : '#586987');
    for (let j = 0; j < 3; j++) box(g, cx + 5 + j * 4, y - 3, 2, 3,
      !active ? silver : (Math.floor(t * 6) + i) % 3 === j ? cream : neon);
    disc(g, cx, y - 10, 22, 8, ink);
    disc(g, cx, y - 10, 20, 7, active ? neon : silver);
    disc(g, cx, y - 9, 18, 5, active ? '#268fc7' : steel);
  }
  disc(g, cx, base - 41, 11, 4, active ? cream : '#ce4239');
  disc(g, cx, base - 41, 7, 2, active ? '#268fc7' : steel);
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
  cloud(g, '#b8ccdc');
  for (const [a, b, dir] of [[cx - 50, base - 33, 1], [cx + 56, base - 35, -1]]) {
    rack(g, a + dir * 16, b - 9, dir);
    rack(g, a, b, dir);
    rack(g, a - dir * 16, b + 9, dir);
  }
  disc(g, cx, base + 3, 35, 15, ink);
  disc(g, cx, base, 33, 14, steel);
  disc(g, cx, base - 1, 29, 11, ink);
  cylinder(g, false, 0);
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

// `calls` is how many of the `count` running operations may not be reads.
export function databaseLights(g, t, count, calls = 0) {
  const halo = g.createRadialGradient(cx, base - 23, 4, cx, base - 23, 66);
  halo.addColorStop(0, '#4ef9ffbd');
  halo.addColorStop(1, '#18afff00');
  box(g, cx - 66, base - 89, 132, 132, halo);
  disc(g, cx, base, 30, 12, neon);
  cylinder(g, true, t);
  cloud(g, '#eaffff');
  for (let j = 0; j < 3; j++) box(g, cx - 1, cy + 14 + (Math.floor(t * 27) + j * 4) % 10, 3, 2, neon);
  for (const [x, y] of [[cx - 77, base - 66], [cx + 81, base - 68]]) for (let i = 0; i < 6; i++)
    box(g, x, y + i * 8, 3, 2, (i + Math.floor(t * 5)) % 3 === 1 ? cream : neon);
  box(g, cx - 27, base + 14, 55, 12, ink);
  g.fillStyle = neon;
  g.font = 'bold 9px monospace';
  g.textAlign = 'center';
  g.fillText(`${count} ${calls ? 'CALL' : 'READ'}${count > 1 ? 'S' : ''}`, cx, base + 23);
}

// The neon is a level from this snapshot. Flights are edges, never timers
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
    // trip in order, without extending the neon past the recorded result.
    flights = flights.filter((f) => next.get(f.key) === 'success' || (!f.returning && next.get(f.key) === 'running'));
    previous = next;
    return { active, calls, flights };
  };
}

function burstLabel(group) {
  const [first] = group, label = first.returning ? 'RESULT' : packetLabel(first);
  if (group.length === 1) return label;
  if (first.returning || group.every((f) => packetLabel(f) === label)) return `${label} ×${group.length}`;
  return `${group.length} ${group.every(isRead) ? 'READS' : 'CALLS'}`;
}

// Coalesce acknowledged saves until the first walking frame out of a desk.
// A turn ending, an idle snapshot or a move between lounge seats isn't a trip.
export function restUploads() {
  const shown = new Map();
  let flights = [];
  return (actors, workers, database, now) => {
    if (flights.length) flights = flights.filter(f => now - f.start < (f.reduction ? savingsTime : flightTime));
    for (const actor of actors) {
      if (!actor.leavingDesk || actor.absent || actor.state === 'offline') continue;
      const worker = workers.find(w => w.id === actor.id);
      const saved = worker?.savedAt;
      if (!saved || saved <= (shown.get(actor.id) ?? 0)) continue;
      shown.set(actor.id, saved);
      flights.push({ worker: actor.id, start: now, path: 'driver', action: 'store', returning: false,
        reduction: worker.vectorReduction });
    }
    return flights.length ? { ...database, flights: database.flights.concat(flights) } : database;
  };
}

export function transfers(g, flights, actors, seatAt, now) {
  const groups = new Map();
  for (const flight of flights) {
    const duration = flight.reduction ? savingsTime : flightTime;
    if (now < flight.start || now - flight.start >= duration) continue;
    const key = `${flight.returning}:${flight.start}:${flight.worker}:${duration}`, group = groups.get(key);
    if (group) group.push(flight);
    else groups.set(key, [flight]);
  }
  for (const group of groups.values()) {
    const [flight] = group, t = (now - flight.start) / (flight.reduction ? savingsTime : flightTime);
    const a = actors.find((a) => a.id === flight.worker);
    if (!a || a.absent || a.state === 'offline') continue;
    const [x, y] = seatAt(a.seat);
    const startX = a.walk?.x ?? x, startY = (a.walk?.y ?? y) - (a.walk ? 63 : 44);
    const up = flight.returning, color = up ? neon : amber;
    const step = t * t * (3 - 2 * t);
    const point = (p) => {
      const k = up ? 1 - p : p;
      return [Math.round(startX + (cx - startX) * k), Math.round(startY + (cy - startY) * k - 285 * k * (1 - k))];
    };
    const [u, v] = point(step);
    for (let i = 1; i < 9 && step > i / 60; i++) {
      const [px, py] = point(step - i / 60);
      const r = i < 4 ? 4 : 2;
      box(g, px - 1, py - 1, r, r, color);
    }
    box(g, u - 11, v - 8, 23, 16, ink);
    box(g, u - 9, v - 6, 19, 12, color);
    for (let j = -4; j < 5; j += 4) {
      box(g, u - 7, v + j, 2, 2, ink);
      box(g, u - 3, v + j, 10, 2, ink);
    }
    const label = burstLabel(group), wide = Math.max(39, label.length * 6 + 3);
    box(g, u - (wide >> 1), v - 21, wide, 12, ink);
    g.fillStyle = color;
    g.font = 'bold 9px monospace';
    g.textAlign = 'center';
    g.fillText(label, u, v - 12);
    const pct = flight.reduction;
    if (Number.isFinite(pct) && pct > 0 && pct <= 100) {
      const text = pct < 0.1 ? '<0.1% saved' : `${Number(pct.toFixed(1))}% saved`;
      const half = text.length * 4 + 5;
      box(g, u - half, v - 39, half * 2, 17, ink);
      const rainbow = g.createLinearGradient(u - half, 0, u + half, 0);
      ['#ff829a', '#ffbc77', '#ffeb84', '#83ffa9', '#77dcff', '#c4a0ff', '#ff9ae3']
        .forEach((color, i) => rainbow.addColorStop(i / 6, color));
      g.fillStyle = rainbow;
      g.font = 'bold 12px monospace';
      g.fillText(text, u, v - 26);
    }
  }
}
