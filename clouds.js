// Result receipts are independent of success ticks, assistant strokes and tok/s.
// Time begins on arrival, not at the (possibly remote) emitter's wall clock.
const lifetime = 1950;
export function createClouds(clock = () => performance.now()) {
  const receipts = [];
  let still = false;
  function add({ id, tokens }) {
    if (!Number.isSafeInteger(tokens) || tokens < 0) return;
    receipts.push({ id, at: clock(), label: `+${tokens.toLocaleString('en-US')} tokens` });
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
    const h = Math.round(21 * k), pad = Math.ceil(3 * k);
    g.font = `bold ${Math.round(12 * k)}px monospace`;
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    for (let i = receipts.length - 1; i >= 0; i--) {
      const { id, label, at } = receipts[i], a = actors.find(a => a.id === id);
      if (!a) continue;
      const b = body(a), anchor = X((b.x0 + b.x1) / 2);
      if (anchor < 0 || anchor >= g.canvas.width || Y(b.feet) < 0 || Y(b.y0) > g.canvas.height) continue;
      const age = Math.max(0, (now - at) / lifetime);
      const w = Math.ceil(g.measureText(label).width + 18 * k);
      const x = Math.max(pad, Math.min(g.canvas.width - pad - w, Math.round(anchor) - Math.round(w / 2)));
      // Leave space for the crown, pending flag and independent completion check.
      const top = Math.min(Y(b.y0) - 25 * px, Y(b.feet - 95));
      let y = Math.round(top - h - (still ? 0 : 28 * k * age));
      y = Math.max(pad, y);
      while (boxes.some(r => x < r.x + r.w + pad && x + w + pad > r.x && y < r.y + r.h + pad && y + h + pad > r.y)) {
        y -= h + pad * 2;
        if (y < pad) {
          y = pad;
          while (boxes.some(r => x < r.x + r.w + pad && x + w + pad > r.x && y < r.y + r.h + pad && y + h + pad > r.y)) y += h + pad * 2;
          break;
        }
      }
      boxes.push({ x, y, w, h });
      g.globalAlpha = still ? 1 : Math.min(1, (1 - age) * 4);
      const tail = Math.max(x + 8, Math.min(x + w - 8, anchor));
      g.fillStyle = '#0a372f';
      g.fillRect(x - k, y + pad - k, w + 2 * k, h - 2 * pad + 2 * k);
      g.fillRect(x + pad - k, y - k, w - 2 * pad + 2 * k, h + 2 * k);
      g.fillRect(tail - pad - k, y + h, 2 * pad + 2 * k, pad + k);
      g.fillStyle = '#91f6ae';
      g.fillRect(x, y + pad, w, h - 2 * pad);
      g.fillRect(x + pad, y, w - 2 * pad, h);
      g.fillRect(tail - pad, y + h, pad * 2, pad);
      g.fillStyle = '#153929';
      g.fillText(label, Math.round(x + w / 2), Math.round(y + h / 2));
    }
    g.restore();
  }
  const expired = () => receipts.length > 0 && receipts[0].at <= clock() - lifetime;
  return { add, active, expired, draw, clear: () => { receipts.length = 0; }, motion: paused => { still = paused; } };
}
