// How well each session is being heard from. Every verdict follows from recorded times and
// results; none of them claims to know whether a session is stuck.
import { elapsed, isLong } from '../panels/attention.js';

const silence = 5 * 60_000,
  streakFrom = 3;
const resting = new Set(['finished', 'stopped', 'quiet']);
const ended = new Set(['ok', 'failed', 'tests-passed']);

export function vital(w, now) {
  const events = w.events ?? [],
    at = Math.max(w.at, events.at(-1)?.at ?? 0),
    results = events.filter((e) => ended.has(e.outcome));
  let streak = 0;
  while (results.at(-1 - streak)?.outcome === 'failed') streak++;
  const times = results.map((e) => e.durationMs).filter(Number.isFinite).sort((a, b) => a - b);
  const facts = {
    id: w.id,
    at,
    results: results.length,
    failures: results.filter((e) => e.outcome === 'failed').length,
    median: times.length ? times[Math.floor((times.length - 1) / 2)] : undefined,
    // What this session does not tell. Costs and comparisons leave it out.
    missing: ['model', 'usage'].filter((key) => !w[key]),
  };
  const say = (kind, text) => ({ ...facts, kind, text });
  if (w.absent || w.state === 'offline') return say('gone', 'Not in the feed');
  if (w.approval || w.state === 'blocked') return say('person', 'Waiting for a person');
  if (resting.has(w.state)) return say('rest', 'Nothing in progress');
  if (streak >= streakFrom) return say('trouble', `Last ${streak} results failed`);
  const long = w.openTools?.find((call) => isLong(call, now));
  if (long) return say('long', `${long.tool} open for ${elapsed(now - long.at)}`);
  if (!w.openTools?.length && now - at >= silence) return say('silent', `At work, but nothing recorded for ${elapsed(now - at)}`);
  return say('ok', 'Reporting');
}

const order = ['trouble', 'person', 'silent', 'long', 'ok', 'rest', 'gone'];
export const vitals = (workers, now) =>
  workers.map((w) => vital(w, now)).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || b.at - a.at);
