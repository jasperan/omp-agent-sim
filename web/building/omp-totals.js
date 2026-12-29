// Adds up what Oh My Pi recorded about its own replies. Another runtime's usage and
// records that don't name a runtime are counted, so they can be mentioned, never added in.
import { midnight } from './economy.js';
import { periodStart } from './ledger-dom.js';

const minute = 60_000, hour = 60 * minute;
const known = (n) => (Number.isFinite(n) && n >= 0 ? n : 0);

// `input` is everything sent. It is exactly `cached` + `written` + `fresh`.
export const emptyUse = () => ({ replies: 0, priced: 0, cost: 0, input: 0, cached: 0, written: 0, fresh: 0, output: 0, split: 0 });
function add(sum, e) {
  const input = known(e.input), cached = Math.min(known(e.cache), input), written = Math.min(known(e.cacheWrite), input - cached);
  sum.replies++;
  sum.input += input;
  sum.cached += cached;
  sum.written += written;
  sum.fresh += input - cached - written;
  sum.output += known(e.output);
  if (Number.isFinite(e.cacheWrite)) sum.split++; // Replies that say what they wrote to the cache
  if (Number.isFinite(e.cost) && e.cost >= 0) {
    sum.priced++;
    sum.cost += e.cost;
  }
}

const back = (days) => (at) => {
  const date = new Date(at);
  return date.setDate(date.getDate() - days);
};
// Where the same moment lies in the period before.
const earlier = { hour: (at) => at - hour, day: back(1), week: back(7) };

// Minutes that one bar stands for, so that any period gets some 20 to 40 of them.
const steps = [[2, 5], [6, 15], [14, 30], [36, 60], [4 * 24, 180], [8 * 24, 360]];
export const stepFor = (length) => steps.find(([hours]) => length <= hours * hour)?.[1] ?? 1440;
// Where the bars begin, on round local times. The last entry is the end of the last bar.
export function edges(from, now, step) {
  const list = [];
  if (step <= 60) {
    const size = step * minute, start = midnight(from);
    let at = start + Math.floor((from - start) / size) * size;
    for (; at <= now; at += size) list.push(at);
    list.push(at);
    return list;
  }
  const date = new Date(from), hours = step / 60;
  date.setHours(Math.floor(date.getHours() / hours) * hours, 0, 0, 0);
  // By the calendar, since a day can have 23 or 25 hours.
  for (; date.getTime() <= now; date.setHours(date.getHours() + hours)) list.push(date.getTime());
  list.push(date.getTime());
  return list;
}

export const dimensions = ['model', 'project', 'role', 'worker'];

// `filters` holds a value for each dimension that is narrowed down; '' stands for one
// that wasn't reported. `slot` is the start of a single bar to look at.
export function report(events, { period, now, by = 'model', measure = 'input', filters = {}, slot }) {
  const start = period === 'hour' ? now - hour : periodStart(period, now), shift = earlier[period], priorStart = shift?.(start), priorEnd = shift?.(now);
  const omp = [], others = new Map(), choices = Object.fromEntries(dimensions.map((dim) => [dim, new Map()]));
  let journalFrom = Infinity, first = Infinity, untagged = 0, blurred = false, recorded = 0;
  for (const e of events) {
    journalFrom = Math.min(journalFrom, e.at);
    if (e.kind !== 'usage') continue;
    const inside = e.at >= start;
    if (!e.runtime) {
      if (inside) untagged++;
      if (e.at >= priorStart) blurred = true;
    } else if (e.runtime !== 'omp') {
      if (inside) others.set(e.runtime, (others.get(e.runtime) ?? 0) + 1);
    } else {
      omp.push(e);
      if (inside) {
        recorded++;
        first = Math.min(first, e.at);
      }
      for (const dim of dimensions) {
        const key = e[dim] ?? '', seen = choices[dim].get(key);
        if (!seen || seen.at < e.at) choices[dim].set(key, { key, at: e.at, project: e.project });
      }
    }
  }
  // A change says something only when both periods are known equally well.
  const compare = !shift ? undefined : journalFrom > priorStart ? 'short' : blurred ? 'untagged' : 'ok';
  const active = Object.fromEntries(dimensions.filter((dim) => choices[dim].has(filters[dim])).map((dim) => [dim, filters[dim]]));
  const narrowed = Object.entries(active);

  // Without a record of the time before, empty bars would claim that nothing was used.
  const from = compare === 'ok' || first === Infinity ? start : Math.min(first, now), step = stepFor(now - from);
  const marks = recorded ? edges(from, now, step) : [], priorMarks = compare === 'ok' ? marks.map(shift) : [];
  const buckets = marks.slice(0, -1).map((key, i) => ({ key, from: Math.max(key, start), to: marks[i + 1], sum: emptyUse(), before: compare === 'ok' ? emptyUse() : undefined }));
  const at = (list, time) => Math.min(buckets.length - 1, list.findLastIndex((mark) => mark <= time));
  const current = [], prior = [];
  if (buckets.length) for (const e of omp) {
    if (narrowed.some(([dim, key]) => (e[dim] ?? '') !== key)) continue;
    if (e.at >= start) {
      const bucket = buckets[at(marks, e.at)];
      add(bucket.sum, e);
      current.push([e, bucket]);
    } else if (compare === 'ok' && e.at >= priorStart && e.at < priorEnd) {
      const bucket = buckets[Math.max(0, at(priorMarks, e.at))];
      add(bucket.before, e);
      prior.push([e, bucket]);
    }
  }

  const only = buckets.find((b) => b.key === slot && b.sum.replies), sum = emptyUse(), before = compare === 'ok' ? emptyUse() : undefined, rows = new Map();
  for (const [e, bucket] of current) {
    if (only && bucket !== only) continue;
    const key = e[by] ?? '';
    let row = rows.get(key);
    if (!row) rows.set(key, (row = { key, at: e.at, project: e.project, sum: emptyUse(), before: before && emptyUse() }));
    row.at = Math.max(row.at, e.at);
    add(row.sum, e);
    add(sum, e);
  }
  for (const [e, bucket] of prior) {
    if (only && bucket !== only) continue;
    add(before, e);
    const row = rows.get(e[by] ?? '');
    if (row) add(row.before, e);
  }
  return {
    sum, before, compare, buckets, step, slot: only?.key, filters: active, choices,
    rows: [...rows.values()].sort((a, b) => b.sum[measure] - a.sum[measure] || b.sum.input - a.sum.input || (a.key < b.key ? -1 : 1)),
    any: omp.length, recorded, untagged, others: [...others].sort((a, b) => b[1] - a[1]),
  };
}

export const allPriced = (sum) => sum.replies > 0 && sum.priced === sum.replies;
// In percent. Unknown without anything to compare with, or when a cost is only a lower bound.
export function changeOf(measure, sum, before) {
  if (!(before?.[measure] > 0) || (measure === 'cost' && !(allPriced(sum) && allPriced(before)))) return;
  return (100 * (sum[measure] - before[measure])) / before[measure];
}
// A round top for a scale whose half is round as well.
export function ceiling(most) {
  if (!(most > 0)) return 0;
  const size = 10 ** Math.floor(Math.log10(most));
  return ([1, 2, 3, 4, 5, 6, 8].find((n) => n * size >= most) ?? 10) * size;
}
