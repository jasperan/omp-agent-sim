// What became of the results Oracle shortened: which originals were opened again, what
// that took back from the savings, and what else happened in the same turns.
// Rates here describe records. None of them says that shortening caused anything.
import { ordered, turnsIn } from './economy.js';

import { categoryName } from '../categories.js';
const known = (n) => Number.isFinite(n) && n >= 0;
const tally = (tool) => ({
  tool, shortened: 0, matchable: 0, opened: 0, readBacks: 0, gross: 0, returned: 0, elapsedMs: 0,
  sized: 0, original: 0, sizedSaved: 0, unmeasured: 0, unsized: 0, costly: 0,
});

// Follows each shortened result from `since` on. A read-back counts only if it opened
// the very original a receipt names.
export function recovery(events, since = 0) {
  events = ordered(events);
  const all = tally(''), tools = new Map(), categories = new Map(), originals = new Map(), delays = [];
  function bucket(map, name) {
    if (!map.has(name)) map.set(name, tally(name));
    return map.get(name);
  }
  let unmatched = 0, failed = 0;
  for (const e of events) {
    if (e.kind === 'shorten') {
      const item = { tool: e.tool ?? '', at: e.at, saved: known(e.saved) ? e.saved : undefined, times: 0, returned: 0, counted: e.at >= since };
      if (e.ref) originals.set(e.ref, item);
      if (!item.counted) continue;
      const category = categoryName(e.category) ?? (item.tool ? `${item.tool} · unclassified` : 'Unclassified');
      item.rows = [all, bucket(tools, item.tool), bucket(categories, category)];
      for (const sum of item.rows) {
        sum.shortened++;
        if (e.ref) sum.matchable++;
        if (item.saved === undefined) sum.unsized++;
        else sum.gross += item.saved;
        if (item.saved !== undefined && known(e.input) && e.input >= item.saved) {
          sum.sized++;
          sum.original += e.input;
          sum.sizedSaved += item.saved;
        }
      }
    } else if (e.kind === 'recover') {
      const item = e.ref && originals.get(e.ref);
      if (!item) {
        if (e.at >= since) unmatched++;
        continue;
      }
      if (!item.counted) continue; // Its savings are outside the period as well.
      if (e.outcome === 'failed') {
        failed++;
        continue;
      }
      const before = item.returned;
      if (known(e.output)) item.returned += e.output;
      for (const sum of item.rows) {
        sum.readBacks++;
        if (!item.times) sum.opened++;
        if (known(e.output)) sum.returned += e.output;
        else sum.unmeasured++;
        if (known(e.durationMs)) sum.elapsedMs += e.durationMs;
        if (item.saved !== undefined && before <= item.saved && item.returned > item.saved) sum.costly++;
      }
      if (!item.times++) delays.push(e.at - item.at);
    }
  }
  delays.sort((a, b) => a - b);
  const ranked = map => [...map.values()].sort((a, b) => b.gross - a.gross || b.shortened - a.shortened);
  return { all, tools: ranked(tools), categories: ranked(categories), unmatched, failed, delay: median(delays) };
}
export function median(sorted) {
  const n = sorted.length;
  if (n) return n % 2 ? sorted[n >> 1] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
}

// Wilson's 95% interval, which stays sensible for few cases and for rates near 0 and 1.
export function interval(k, n) {
  if (!n) return;
  const z = 1.96, p = k / n, d = 1 + (z * z) / n, mid = p + (z * z) / (2 * n), half = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, (mid - half) / d), Math.min(1, (mid + half) / d)];
}

// Whether the same action came up again later in the same worker's turn. Only tools
// that had some result shortened are compared, each with its own unshortened results.
export function repeats(events, since = 0) {
  events = ordered(events);
  const receipts = new Map(), marked = new Set(), results = [], later = new Map();
  for (const e of events) {
    if (!e.key || !e.task) continue;
    const id = `${e.worker} ${e.task} ${e.key}`;
    if (e.kind === 'shorten') {
      const list = receipts.get(id) ?? [];
      receipts.set(id, list);
      list.push(e.at);
    } else if (e.kind === 'result') {
      results.push({ id, e });
      later.set(id, (later.get(id) ?? 0) + 1);
    }
  }
  // A receipt goes to the nearest result of the same action.
  const same = new Map();
  for (const r of results) if (receipts.has(r.id)) (same.get(r.id) ?? same.set(r.id, []).get(r.id)).push(r);
  for (const [id, times] of receipts) for (const at of times) {
    let best;
    for (const r of same.get(id) ?? []) if (!marked.has(r) && !(best && Math.abs(best.e.at - at) <= Math.abs(r.e.at - at))) best = r;
    if (best) marked.add(best);
  }
  const rows = new Map();
  for (const r of results) {
    const left = later.get(r.id) - 1;
    later.set(r.id, left);
    if (r.e.at < since) continue;
    const tool = r.e.tool ?? '';
    let row = rows.get(tool);
    if (!row) rows.set(tool, (row = { tool, shortened: { n: 0, k: 0 }, whole: { n: 0, k: 0 } }));
    const side = marked.has(r) ? row.shortened : row.whole;
    side.n++;
    if (left) side.k++;
  }
  return [...rows.values()].filter((row) => row.shortened.n).sort((a, b) => b.shortened.n - a.shortened.n);
}

// How the ended turns of single workers came out, by what happened to their results.
export function outcomes(events, since = 0) {
  events = ordered(events);
  const group = () => ({ n: 0, finished: 0, tested: 0, passed: 0 });
  const groups = { whole: group(), untouched: group(), opened: group() };
  // A teammate may be the one who opens an original, so its receipt tells whose it was.
  const owners = new Map(), read = new Set();
  for (const e of events) {
    if (e.kind === 'shorten' && e.ref) owners.set(e.ref, `${e.worker} ${e.task}`);
    else if (e.kind === 'recover' && e.outcome !== 'failed' && owners.has(e.ref)) read.add(owners.get(e.ref));
  }
  for (const turn of turnsIn(events, since)) for (const run of turn.runs.values()) {
    if (!run.task || !run.outcome || run.to < since) continue;
    const g = groups[!run.sum.shortened ? 'whole' : read.has(`${run.worker} ${run.task}`) ? 'opened' : 'untouched'];
    g.n++;
    if (run.outcome === 'finished') g.finished++;
    if (run.verified !== 'none') g.tested++;
    if (run.verified === 'passed') g.passed++;
  }
  return groups;
}

// ——— Pairs that someone picked ———
const modelsOf = (turn) => [...turn.models].sort().join(' + ');
export function candidates(events) {
  return turnsIn(events).filter((t) => !t.loose && t.outcome === 'finished' && t.models.size && t.sum.replies);
}
export const usesShortening = (turn) => turn.sum.shortened > 0;

// Why two turns can't be set side by side. The brief itself is never recorded, so
// that it was the same is for the person who pairs them to say.
export function mismatch(a, b) {
  const why = [];
  if (a.id === b.id) why.push('they are the same turn');
  if (a.project !== b.project || a.scope !== b.scope) why.push('they ran in different checkouts');
  if (a.role !== b.role) why.push('the roles differ');
  if (modelsOf(a) !== modelsOf(b)) why.push('the models differ');
  if (usesShortening(a)) why.push('the first already had results shortened');
  if (!usesShortening(b)) why.push('the second had nothing shortened');
  return why;
}
export function measure(turn) {
  const { sum } = turn;
  return {
    id: turn.id, project: turn.project, models: modelsOf(turn), at: turn.from,
    cost: sum.replies === sum.priced ? sum.cost : null, input: sum.input, output: sum.output,
    calls: sum.calls, failures: sum.failures, elapsedMs: turn.to - turn.from,
    verified: turn.verified, saved: sum.saved, readBack: sum.readBack,
  };
}
export const measures = [
  ['cost', 'Reported cost'], ['input', 'Tokens sent'], ['output', 'Tokens received'],
  ['calls', 'Tool results'], ['failures', 'Failed results'], ['elapsedMs', 'Elapsed time'],
];
// Differences within pairs, never between pooled averages.
export function summarize(pairs) {
  return measures.map(([key, label]) => {
    const both = pairs.filter(({ a, b }) => a[key] !== null && b[key] !== null);
    const changes = both.filter(({ a }) => a[key] > 0).map(({ a, b }) => (100 * (b[key] - a[key])) / a[key]).sort((x, y) => x - y);
    return {
      key, label, n: both.length, change: median(changes),
      lower: both.filter(({ a, b }) => b[key] < a[key]).length, higher: both.filter(({ a, b }) => b[key] > a[key]).length,
    };
  });
}

const place = 'after-hours:pairs';
export const maxPairs = 50;
const sound = (m) => m && typeof m.id === 'string' && typeof m.project === 'string' && typeof m.models === 'string' && Number.isFinite(m.at) &&
  measures.every(([key]) => known(m[key]) || (key === 'cost' && m.cost === null));
export function readPairs(storage) {
  try {
    const list = JSON.parse(storage.getItem(place));
    return Array.isArray(list) ? list.filter((p) => sound(p?.a) && sound(p?.b)).slice(0, maxPairs) : [];
  } catch {
    return [];
  }
}
export function writePairs(storage, pairs) {
  if (pairs.length) storage.setItem(place, JSON.stringify(pairs));
  else storage.removeItem(place);
}
