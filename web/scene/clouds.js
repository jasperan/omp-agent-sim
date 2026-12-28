import { displayFont } from '../panels/typeface.js';

import { categorySuffix, rankedCategories } from '../categories.js';

// Action receipts are independent of success ticks and assistant strokes.
// Time begins on arrival, not at the (possibly remote) emitter's wall clock.
const lifetime = 1950, savingsTime = 5000, shortenedTime = 3200;
const inks = {
  output: { edge: '#0a372f', fill: '#91f6ae', text: '#153929' },
  input: { edge: '#0b2747', fill: '#8fcbff', text: '#0d2b4c' },
  elapsed: { edge: '#4b4560', fill: '#16131f', text: '#f4ead5' },
};
// What a finished task saved, each measure on a ground of its own under rainbow letters.
const measures = [
  ['tokens', 'Tool tokens', { edge: '#86a8ff', fill: '#1c2c66' }],
  ['chars', 'Tool output', { edge: '#62dba4', fill: '#0f4637' }],
  ['cost', 'Task cost', { edge: '#ff93cf', fill: '#591f4b' }],
];
const saving = { edge: '#8965bc', fill: '#251837', gilded: '#ffd27a' };
const rainbow = ['#ff9fb2', '#ffc78f', '#ffeb84', '#8dffb0', '#8fe2ff', '#cfb2ff', '#ffa8e6'];
const share = (n) => (n > 0 && n < 0.1 ? '<0.1%' : `${Number(n.toFixed(1))}%`);
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const amount = (n) => `+${n < 1e6 ? n.toLocaleString('en-US') : compact.format(n)}`;
function elapsed(ms) {
  if (ms < 1000) return `${Math.floor(ms)}ms`;
  if (ms <= 60_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${(ms / 60_000).toFixed(1)}min`;
}
const counted = (n) => Number.isSafeInteger(n) && n >= 0;

// Popups are pixel cards on the display's own grid, sharp at any distance.
function popupSize(g) {
  const k = Math.max(1, Math.round(2 * g.canvas.width / (g.canvas.clientWidth || g.canvas.width))) / 2;
  return { k, h: Math.round(23 * k), pad: Math.ceil(3 * k), font: displayFont(15 * k) };
}
const popupWidth = (g, { k }, label) => Math.ceil(g.measureText(label).width + 14 * k);
// Needs the size's font, centred. `tail` is where it points down to, if it does, and
// `turn` how many times a gilded card's rainbow has gone round.
function popup(g, { k, h, pad }, x, y, w, { edge, fill, text, gilded }, label, tail, turn) {
  const tip = tail === undefined ? undefined : Math.max(x + 2 * pad, Math.min(x + w - 2 * pad, tail));
  if (gilded) {
    g.fillStyle = gilded;
    g.fillRect(x - 2 * k, y + pad - 2 * k, w + 4 * k, h - 2 * pad + 4 * k);
    g.fillRect(x + pad - 2 * k, y - 2 * k, w - 2 * pad + 4 * k, h + 4 * k);
  }
  g.fillStyle = edge;
  g.fillRect(x - k, y + pad - k, w + 2 * k, h - 2 * pad + 2 * k);
  g.fillRect(x + pad - k, y - k, w - 2 * pad + 2 * k, h + 2 * k);
  if (tip !== undefined) g.fillRect(tip - pad - k, y + h, 2 * pad + 2 * k, pad + k);
  g.fillStyle = fill;
  g.fillRect(x, y + pad, w, h - 2 * pad);
  g.fillRect(x + pad, y, w - 2 * pad, h);
  if (tip !== undefined) g.fillRect(tip - pad, y + h, pad * 2, pad);
  if (text) g.fillStyle = text;
  else {
    const from = x + 7 * k, across = w - 14 * k, shift = gilded ? (turn % 1) * across : 0;
    const colors = g.createLinearGradient(from - shift, 0, from + across * (gilded ? 2 : 1) - shift, 0);
    // Twice around, so that it can move by a whole turn without a seam.
    const band = gilded ? [...rainbow, ...rainbow, rainbow[0]] : rainbow;
    band.forEach((color, i) => colors.addColorStop(i / (band.length - 1), color));
    g.fillStyle = colors;
  }
  g.fillText(label, Math.round(x + w / 2), y + Math.round(16 * k), Math.max(1, w - 12 * k));
  if (!gilded) return;
  for (const [i, [u, v]] of [[0, 0], [w, h], [w, 0], [0, h]].entries()) {
    const arm = Math.round(k * (2 + 2 * Math.abs(Math.sin(turn * 7 + i * 1.3))));
    g.fillStyle = i % 2 ? gilded : '#fff7df';
    g.fillRect(x + u - arm, y + v - k / 2, 2 * arm, k);
    g.fillRect(x + u - k / 2, y + v - arm, k, 2 * arm);
  }
}

export function createClouds(clock = () => performance.now()) {
  const receipts = [], settled = new Map(), pending = new Map();
  let still = false;
  // The tokenizer and the plugin can finish in either order. Never pair by
  // worker or timestamp: parallel results often arrive in the same millisecond.
  function remember(ticket, event) {
    if (pending.size >= 256) pending.delete(pending.keys().next().value);
    pending.set(ticket, event);
  }
  const badge = (saved, category) => ({ ...saving, label: `~${amount(saved).slice(1)} saved${categorySuffix(category)}` });
  function shortened({ id, ticket, saved, delivered, category }) {
    if (!counted(ticket) || !counted(saved) || !saved) return;
    const bubble = pending.get(ticket);
    if (!bubble) return remember(ticket, { id, saved, delivered, category });
    if (bubble.id !== id || !bubble.parts) return;
    pending.delete(ticket);
    const now = clock();
    if (over(bubble, now) || !receipts.includes(bubble)) {
      receipts.push({ id, at: now, life: shortenedTime, parts: [badge(saved, category)] });
      return;
    }
    bubble.rise = (now - bubble.at) / bubble.life;
    bubble.life = shortenedTime;
    bubble.at = now;
    if (counted(delivered)) bubble.parts[bubble.after - 1].label = amount(delivered);
    bubble.parts.splice(bubble.after, 0, badge(saved, category));
  }
  function add({ id, output, input, elapsedMs, ticket, saved, category }) {
    const early = pending.get(ticket);
    if (early?.id === id && early.saved) {
      pending.delete(ticket);
      saved = early.saved;
      category = early.category;
      if (counted(early.delivered)) output = early.delivered;
    }
    const parts = [], shorter = counted(saved) && saved > 0;
    if (counted(input)) parts.push({ ...inks.input, label: amount(input) });
    if (counted(output)) parts.push({ ...inks.output, label: amount(output) });
    const after = parts.length;
    if (shorter) parts.push(badge(saved, category));
    if (Number.isFinite(elapsedMs) && elapsedMs >= 0) parts.push({ ...inks.elapsed, label: elapsed(elapsedMs) });
    if (!parts.length) return;
    const bubble = { id, at: clock(), life: shorter ? shortenedTime : lifetime, parts };
    receipts.push(bubble);
    if (!shorter && counted(ticket)) {
      bubble.after = after;
      remember(ticket, bubble);
    }
  }
  // Each finished task is told once. A `quiet` look only notes what is old news.
  function settle(workers, quiet) {
    for (const { id, savings } of workers) {
      if (!savings || settled.get(id) === savings.at) continue;
      settled.set(id, savings.at);
      if (quiet) continue;
      const top = rankedCategories(savings.byCategory)[0];
      if (top) receipts.push({ id, at: clock(), life: savingsTime, parts: [{ ...saving, label: `Top: ${top[0]} · ${top[1].toLocaleString()} saved` }] });
      for (const [key, name, ink] of measures)
        if (Number.isFinite(savings[key])) receipts.push({ id, at: clock(), life: savingsTime,
          parts: [{ ...ink, label: `${name} ${savings[key] > 0 ? '−' : ''}${share(savings[key])}` }] });
    }
  }
  const over = ({ at, life }, now) => now - at >= life;
  function active() {
    const now = clock();
    let kept = 0;
    for (const receipt of receipts) if (!over(receipt, now)) receipts[kept++] = receipt;
    receipts.length = kept;
    return kept > 0;
  }
  function draw(g, actors, body, X, Y, px, time, placed = []) {
    if (!active()) return;
    const now = clock(), boxes = placed.slice(),
      heads = actors.map((a) => [a.id, body(a)]).map(([id, b]) => ({ id, x: X(b.x0), y: Y(b.y0), w: X(b.x1) - X(b.x0), h: Y(b.y0 + 26) - Y(b.y0) }));
    g.save();
    const size = popupSize(g), { k, h, pad } = size, gap = 2 * pad;
    g.font = size.font;
    g.textBaseline = 'alphabetic';
    g.textAlign = 'center';
    for (let i = receipts.length - 1; i >= 0; i--) {
      const { id, parts, at, life, rise = 0 } = receipts[i], a = actors.find(a => a.id === id);
      if (!a) continue;
      const b = body(a), anchor = X((b.x0 + b.x1) / 2);
      if (anchor < 0 || anchor >= g.canvas.width || Y(b.feet) < 0 || Y(b.y0) > g.canvas.height) continue;
      const age = Math.max(0, (now - at) / life);
      // The popups of one action keep side by side; those of others stack.
      const widths = parts.map(({ label }) => popupWidth(g, size, label));
      const total = widths.reduce((sum, width) => sum + width, 0);
      const space = g.canvas.width - 2 * pad - gap * (parts.length - 1);
      if (total > space) for (let j = 0; j < widths.length; j++) widths[j] = Math.floor(widths[j] * space / total);
      const w = widths.reduce((sum, width) => sum + width + gap, -gap);
      const x = Math.max(pad, Math.min(g.canvas.width - pad - w, Math.round(anchor) - Math.round(w / 2)));
      // Leave space for the crown, pending flag and independent completion check.
      const top = Math.min(Y(b.y0) - 25 * px, Y(b.feet - 95)) - pad - k;
      let y = Math.round(top - h - (still ? 0 : 28 * k * (rise + age * (1 - rise))));
      y = Math.max(pad, y);
      const over = r => x < r.x + r.w + pad && x + w + pad > r.x && y < r.y + r.h + pad && y + h + pad > r.y;
      const taken = () => boxes.some(over);
      // Off everybody else's face, if there is room a little higher up.
      const start = y;
      for (let i = 0; i < 4 && (taken() || heads.some(r => r.id !== id && over(r))); i++) y -= h + pad;
      if (y < pad || heads.some(r => r.id !== id && over(r))) y = start;
      while (taken()) {
        y -= h + pad * 2;
        if (y < pad) {
          y = pad;
          while (taken()) y += h + pad * 2;
          break;
        }
      }
      boxes.push({ x, y, w, h });
      g.globalAlpha = still ? 1 : Math.min(1, (1 - age) * 4);
      let left = x, pointed = false;
      parts.forEach((ink, part) => {
        const width = widths[part], right = left + width;
        // One tail, under the popup nearest to the agent.
        const points = !pointed && (anchor < right + gap / 2 || part === parts.length - 1);
        pointed ||= points;
        popup(g, size, left, y, width, ink, ink.label, points ? anchor : undefined, still ? 0 : (now - at) / 1600);
        left = right + gap;
      });
    }
    g.restore();
  }
  const expired = () => receipts.some((receipt) => over(receipt, clock()));
  return { add, settle, shortened, active, expired, draw, clear: () => { receipts.length = 0; pending.clear(); }, motion: paused => { still = paused; } };
}
