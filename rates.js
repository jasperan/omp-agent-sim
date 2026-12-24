// Keep fresh per-agent samples for the Shift report and provider rooms.
const recent = (at, now) => Math.abs(now - at) < 2000;
const current = ({ active, rate }, now) => active && rate.tps !== undefined && recent(rate.seen, now);

export function createMeter() {
  const latest = new Map(); // Worker id -> its newest pulse and rate

  // Each pulse has its own request, so they can arrive out of order.
  function pulse({ id, at, seq, active, tps, estimated }, now) {
    const last = latest.get(id);
    if (last && (at < last.at || (at === last.at && seq <= last.seq))) return;
    // A sender's clock slightly ahead of ours must not extend the sample.
    const seen = Math.min(at, now);
    // A burst without a rate neither erases nor extends the one before it.
    const rate = active && tps === undefined && last?.active ? last.rate : { tps, estimated, seen };
    latest.set(id, { at, seq, active, rate });
  }

  function samples(now) {
    const rates = new Map();
    for (const [id, last] of latest) {
      if (current(last, now)) rates.set(id, last.rate.tps);
      if (now - last.at >= 2000) latest.delete(id);
    }
    return rates;
  }
  return { pulse, clear: () => latest.clear(), samples };
}
