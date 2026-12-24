// Adds up the live output rates, and says how much of the office they cover.
const fresh = 2000; // Bridges the gaps between bursts. An end clears a rate at once.
const gone = new Set(['finished', 'stopped', 'offline']);
// The model has the turn in these states, so silence is not proof of idleness.
const modelTurn = new Set(['thinking', 'error']);
const none = '— tok/s';

const agents = (n) => `${n} ${n === 1 ? 'agent' : 'agents'}`;
// A slow stream must not round down to a zero nobody measured.
const format = (rate) => `${rate < 0.1 ? '<0.1' : rate.toFixed(1)} tok/s`;

const recent = (at, now) => Math.abs(now - at) < fresh;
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
    latest.set(id, { at, seq, active, seen, rate });
  }

  // `workers` is the live feed, or null in the demo, a replay or an outage.
  function read(workers, now) {
    if (!workers) {
      latest.clear();
      return { label: none, detail: 'No live token telemetry' };
    }
    let rate = 0,
      measured = 0,
      estimated = 0,
      uncounted = 0,
      silent = 0,
      paused = 0;
    for (const { id, state, at } of workers) {
      if (gone.has(state)) continue;
      const last = latest.get(id);
      if (last && current(last, now)) {
        rate += last.rate.tps;
        if (last.rate.estimated) estimated++;
        else measured++;
      } else if (last?.active && recent(last.seen, now)) uncounted++;
      else if (state === 'quiet') continue;
      // A reported end holds until the session records hand the model a new turn.
      else if (last && !last.active && !(modelTurn.has(state) && at > last.at)) paused++;
      else silent++;
    }
    if (latest.size > workers.length) {
      const present = new Set(workers.map((w) => w.id));
      for (const id of latest.keys()) if (!present.has(id)) latest.delete(id);
    }

    const counted = measured + estimated,
      possible = counted + uncounted + silent;
    const notes = [
      possible
        ? `Measured ${measured} of ${agents(possible)} that may be generating`
        : paused
          ? 'No agent is generating'
          : 'No active agents',
    ];
    if (estimated) notes.push(`${estimated} estimated from streamed text`);
    if (uncounted) notes.push(`${uncounted} streaming without a rate yet`);
    if (silent) notes.push(`${silent} without current telemetry`);
    if (paused) notes.push(`${paused} between responses`);
    return {
      label: counted ? (estimated ? '~' : '') + format(rate) + (counted < possible ? ' · partial' : '') : none,
      detail: notes.join(' · '),
    };
  }

  function samples(now) {
    const rates = new Map();
    for (const [id, last] of latest) if (current(last, now)) rates.set(id, last.rate.tps);
    return rates;
  }
  return { pulse, clear: () => latest.clear(), read, samples };
}
