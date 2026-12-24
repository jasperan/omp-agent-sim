import { displayFont } from './typeface.js';

// Action receipts are independent of success ticks and assistant strokes.
// Time begins on arrival, not at the (possibly remote) emitter's wall clock.
const lifetime = 1950, savingsTime = 5000;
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
export function popupSize(g) {
  const k = Math.max(1, Math.round(2 * g.canvas.width / (g.canvas.clientWidth || g.canvas.width))) / 2;
  return { k, h: Math.round(23 * k), pad: Math.ceil(3 * k), font: displayFont(15 * k) };
}
export const popupWidth = (g, { k }, label) => Math.ceil(g.measureText(label).width + 14 * k);
// Needs the size's font, centred. `tail` is where it points down to, if it does.
export function popup(g, { k, h, pad }, x, y, w, { edge, fill, text }, label, tail) {
  const tip = tail === undefined ? undefined : Math.max(x + 2 * pad, Math.min(x + w - 2 * pad, tail));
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
    const colors = g.createLinearGradient(x + 7 * k, 0, x + w - 7 * k, 0);
    rainbow.forEach((color, i) => colors.addColorStop(i / (rainbow.length - 1), color));
    g.fillStyle = colors;
  }
  g.fillText(label, Math.round(x + w / 2), y + Math.round(16 * k));
}

export function createClouds(clock = () => performance.now()) {
  const receipts = [], settled = new Map();
  let still = false;
  // A measure that nobody took is left out, never shown as zero.
  function add({ id, output, input, elapsedMs }) {
    const parts = [];
    if (counted(input)) parts.push({ ...inks.input, label: amount(input) });
    if (counted(output)) parts.push({ ...inks.output, label: amount(output) });
    if (Number.isFinite(elapsedMs) && elapsedMs >= 0) parts.push({ ...inks.elapsed, label: elapsed(elapsedMs) });
    if (parts.length) receipts.push({ id, at: clock(), life: lifetime, parts });
  }
  // Each finished task is told once. A `quiet` look only notes what is old news.
  function settle(workers, quiet) {
    for (const { id, savings } of workers) {
      if (!savings || settled.get(id) === savings.at) continue;
      settled.set(id, savings.at);
      if (quiet) continue;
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
    const now = clock(), boxes = placed.slice();
    g.save();
    const size = popupSize(g), { k, h, pad } = size, gap = 2 * pad;
    g.font = size.font;
    g.textBaseline = 'alphabetic';
    g.textAlign = 'center';
    for (let i = receipts.length - 1; i >= 0; i--) {
      const { id, parts, at, life } = receipts[i], a = actors.find(a => a.id === id);
      if (!a) continue;
      const b = body(a), anchor = X((b.x0 + b.x1) / 2);
      if (anchor < 0 || anchor >= g.canvas.width || Y(b.feet) < 0 || Y(b.y0) > g.canvas.height) continue;
      const age = Math.max(0, (now - at) / life);
      // The popups of one action keep side by side; those of others stack.
      const widths = parts.map(({ label }) => popupWidth(g, size, label));
      const w = widths.reduce((sum, width) => sum + width + gap, -gap);
      const x = Math.max(pad, Math.min(g.canvas.width - pad - w, Math.round(anchor) - Math.round(w / 2)));
      // Leave space for the crown, pending flag and independent completion check.
      const top = Math.min(Y(b.y0) - 25 * px, Y(b.feet - 95)) - pad - k;
      let y = Math.round(top - h - (still ? 0 : 28 * k * age));
      y = Math.max(pad, y);
      const taken = () => boxes.some(r => x < r.x + r.w + pad && x + w + pad > r.x && y < r.y + r.h + pad && y + h + pad > r.y);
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
        popup(g, size, left, y, width, ink, ink.label, points ? anchor : undefined);
        left = right + gap;
      });
    }
    g.restore();
  }
  const expired = () => receipts.some((receipt) => over(receipt, clock()));
  return { add, settle, active, expired, draw, clear: () => { receipts.length = 0; }, motion: paused => { still = paused; } };
}
