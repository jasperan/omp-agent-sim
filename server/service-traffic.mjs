// One request to a database worker, told as it is sent and again as it ends. What it carried
// is told in sizes and counts alone, never in its words, names or IDs.
import { randomBytes } from 'node:crypto';

// Nobody saw how these ended: Oracle may have done the work all the same.
const unseen = new Set(['timeout', 'worker-lost', 'bad-reply', 'stopped', 'unconfirmed']);

// A worker's answer is not trusted to hold numbers where numbers belong.
const numbers = (facts) => Object.fromEntries(Object.entries(facts).filter(([, value]) => Number.isFinite(value) && value >= 0));

export const count = (list) => (Array.isArray(list) ? list.length : undefined);

// `kind` holds fixed words of our own, and the office ID of the worker it is about, if any.
// Call the result once, with a reason unless the request succeeded.
export function begin(traffic, kind, sent) {
  const startedAt = Date.now(), clock = performance.now();
  const row = { id: randomBytes(8).toString('hex'), ...kind, startedAt, ...numbers(sent) };
  const tell = (facts) => {
    try {
      traffic({ ...row, ...facts });
    } catch (error) {
      // Whoever watches must not hold up the request.
      console.warn('After Hours: database traffic could not be shown:', error?.code ?? error?.name);
    }
  };
  tell({ phase: 'running', at: startedAt });
  return (reason, got = {}) => {
    const durationMs = Math.round(performance.now() - clock);
    tell({ ...numbers(got), phase: !reason ? 'success' : unseen.has(reason) ? 'unknown' : 'failed',
      ...(reason && { reason }), at: startedAt + durationMs, durationMs });
  };
}
