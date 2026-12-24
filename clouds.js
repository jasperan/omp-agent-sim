import { displayFont } from './typeface.js';

// Action receipts are independent of success ticks and assistant strokes.
// Time begins on arrival, not at the (possibly remote) emitter's wall clock.
const lifetime = 1950;
const inks = {
  output: { edge: '#0a372f', fill: '#91f6ae', text: '#153929' },
  input: { edge: '#0b2747', fill: '#8fcbff', text: '#0d2b4c' },
  elapsed: { edge: '#4b4560', fill: '#16131f', text: '#f4ead5' },
};
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const amount = (n) => `+${n < 1e6 ? n.toLocaleString('en-US') : compact.format(n)}`;
function elapsed(ms) {
  if (ms < 1000) return `${Math.floor(ms)}ms`;
  if (ms <= 60_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${(ms / 60_000).toFixed(1)}min`;
}
const counted = (n) => Number.isSafeInteger(n) && n >= 0;

export function createClouds(clock = () => performance.now()) {
  const receipts = [];
  let still = false;
  // A measure that nobody took is left out, never shown as zero.
  function add({ id, output, input, elapsedMs }) {
    const parts = [];
    if (counted(input)) parts.push({ ...inks.input, label: amount(input) });
    if (counted(output)) parts.push({ ...inks.output, label: amount(output) });
    if (Number.isFinite(elapsedMs) && elapsedMs >= 0) parts.push({ ...inks.elapsed, label: elapsed(elapsedMs) });
    if (parts.length) receipts.push({ id, at: clock(), parts });
  }
  function active() {
    const cutoff = clock() - lifetime;
    let i = 0;
    while (i < receipts.length && receipts[i].at <= cutoff) i++;
    if (i) receipts.splice(0, i);
    return receipts.length > 0;
  }
  function draw(g, actors, body, X, Y, px, time, placed = []) {
    if (!active()) return;
    const now = clock(), boxes = placed.slice();
    g.save();
    const k = Math.max(1, Math.round(2 * g.canvas.width / (g.canvas.clientWidth || g.canvas.width))) / 2;
    const h = Math.round(23 * k), pad = Math.ceil(3 * k), gap = 2 * pad;
    g.font = displayFont(15 * k);
    g.textBaseline = 'alphabetic';
    g.textAlign = 'center';
    for (let i = receipts.length - 1; i >= 0; i--) {
      const { id, parts, at } = receipts[i], a = actors.find(a => a.id === id);
      if (!a) continue;
      const b = body(a), anchor = X((b.x0 + b.x1) / 2);
      if (anchor < 0 || anchor >= g.canvas.width || Y(b.feet) < 0 || Y(b.y0) > g.canvas.height) continue;
      const age = Math.max(0, (now - at) / lifetime);
      // The popups of one action keep side by side; those of others stack.
      const widths = parts.map(({ label }) => Math.ceil(g.measureText(label).width + 14 * k));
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
      parts.forEach(({ edge, fill, text, label }, part) => {
        const width = widths[part], right = left + width;
        // One tail, under the popup nearest to the agent.
        const points = !pointed && (anchor < right + gap / 2 || part === parts.length - 1);
        const tail = Math.max(left + 2 * pad, Math.min(right - 2 * pad, anchor));
        pointed ||= points;
        g.fillStyle = edge;
        g.fillRect(left - k, y + pad - k, width + 2 * k, h - 2 * pad + 2 * k);
        g.fillRect(left + pad - k, y - k, width - 2 * pad + 2 * k, h + 2 * k);
        if (points) g.fillRect(tail - pad - k, y + h, 2 * pad + 2 * k, pad + k);
        g.fillStyle = fill;
        g.fillRect(left, y + pad, width, h - 2 * pad);
        g.fillRect(left + pad, y, width - 2 * pad, h);
        if (points) g.fillRect(tail - pad, y + h, pad * 2, pad);
        g.fillStyle = text;
        g.fillText(label, Math.round(left + width / 2), y + Math.round(16 * k));
        left = right + gap;
      });
    }
    g.restore();
  }
  const expired = () => receipts.length > 0 && receipts[0].at <= clock() - lifetime;
  return { add, active, expired, draw, clear: () => { receipts.length = 0; }, motion: paused => { still = paused; } };
}
