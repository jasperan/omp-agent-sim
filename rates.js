// Adds up the output rates OMP measured, and says how much of the office they cover.
const fresh = 240; // As long as world.js keeps a stroke.
const gone = new Set(['finished', 'stopped', 'offline']);
// The model has the turn in these states, so silence is not proof of idleness.
const modelTurn = new Set(['thinking', 'error']);
const none = '— tok/s';

const agents = (n) => `${n} ${n === 1 ? 'agent' : 'agents'}`;
// A slow stream must not round down to a zero nobody measured.
const format = (rate) => `${rate < 0.1 ? '<0.1' : rate.toFixed(1)} tok/s`;

export function createMeter() {
  const latest = new Map(); // Worker id -> its newest pulse

  // Each pulse has its own request, so they can arrive out of order.
  function pulse({ id, at, seq, active, tps }, now) {
    const last = latest.get(id);
    if (last && (at < last.at || (at === last.at && seq <= last.seq))) return;
    // A sender's clock slightly ahead of ours must not extend the sample.
    latest.set(id, { at, seq, active, tps, seen: Math.min(at, now) });
  }

  // `workers` is the live feed, or null in the demo, a replay or an outage.
  function read(workers, now) {
    if (!workers) {
      latest.clear();
      return { label: none, detail: 'No live token telemetry' };
    }
    let rate = 0,
      measured = 0,
      uncounted = 0,
      silent = 0,
      paused = 0;
    for (const { id, state, at } of workers) {
      if (gone.has(state)) continue;
      const last = latest.get(id);
      if (last?.active && Math.abs(now - last.seen) < fresh) {
        if (last.tps === undefined) uncounted++;
        else {
          rate += last.tps;
          measured++;
        }
      } else if (state === 'quiet') continue;
      // A reported end holds until the session records hand the model a new turn.
      else if (last && !last.active && !(modelTurn.has(state) && at > last.at)) paused++;
      else silent++;
    }
    if (latest.size > workers.length) {
      const present = new Set(workers.map((w) => w.id));
      for (const id of latest.keys()) if (!present.has(id)) latest.delete(id);
    }

    const possible = measured + uncounted + silent;
    const notes = [
      possible
        ? `Measured ${measured} of ${agents(possible)} that may be generating`
        : paused
          ? 'No agent is generating'
          : 'No active agents',
    ];
    if (uncounted) notes.push(`${uncounted} streaming without token counts`);
    if (silent) notes.push(`${silent} without current telemetry`);
    if (paused) notes.push(`${paused} between responses`);
    return {
      label: measured ? format(rate) + (measured < possible ? ' · partial' : '') : none,
      detail: notes.join(' · '),
    };
  }

  function samples(now) {
    const rates = new Map();
    for (const [id, sample] of latest) {
      if (sample.active && sample.tps !== undefined && Math.abs(now - sample.seen) < fresh)
        rates.set(id, sample.tps);
    }
    return rates;
  }
  return { pulse, clear: () => latest.clear(), read, samples };
}
