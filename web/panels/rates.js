// Compare sums, not the mean of per-task percentages. The same cumulative
// counters drive both views so a departing worker never subtracts savings.
function comparison(before, after, partial) {
  if (before == null || !before && partial) return { before: null, after, reduction: '—' };
  const percent = before ? 100 * (before - after) / before : 0;
  const label = percent > 0 && percent < 0.01 ? '<0.01%' : `${Number(Math.abs(percent).toFixed(2))}%`;
  return { before, after, reduction: (partial ? '~' : '') + (percent > 0 ? '−' : percent < 0 ? '+' : '') + label };
}

export function tokenStats({ counter, partialSavings, pendingDetails }, baseline) {
  const tracking = baseline?.since === counter.since;
  const delta = key => (counter[key] ?? 0) - (tracking ? baseline[key] ?? 0 : 0);
  const input = delta('input'), output = delta('output'), tool = delta('toolInput');
  const chars = delta('chars'), savedChars = delta('charsSaved');
  const cost = delta('cost'), avoided = delta('avoided'), returned = delta('returned'), unpriced = delta('unpriced');
  const incomplete = pendingDetails || (!tracking && counter.partialTasks);
  const priced = cost && (avoided || !(unpriced || pendingDetails));
  return {
    input, output, tracking, avoided, returned, reread: delta('reread'),
    tokens: comparison(tool, tool - delta('saved'), partialSavings),
    chars: comparison(pendingDetails && !savedChars ? null : chars + savedChars, chars, incomplete),
    cost: comparison(priced ? cost + avoided - returned : null, cost || null, incomplete || unpriced),
  };
}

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
