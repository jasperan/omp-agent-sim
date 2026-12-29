import { createHmac, randomBytes } from 'node:crypto';
import { categories } from './categories.mjs';

const salt = randomBytes(32);
const mask = (value) => createHmac('sha256', salt).update(value).digest('hex').slice(0, 16);
// A proxy can rewrite Host to loopback. Never grant extra details on Host alone.
export function localPage({ headers }) {
  const origin = `http://${headers.host}`;
  return /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(headers.host) &&
    !Object.keys(headers).some((key) => key === 'forwarded' || key.startsWith('x-forwarded-')) &&
    headers['sec-fetch-site'] === 'same-origin' && headers.referer?.startsWith(origin + '/') &&
    (!headers.origin || headers.origin === origin);
}

// A reader can see *that* two workers edited the same file without being able
// to look up a predictable filename or correlate its identifier across restarts.
// Oracle reads show only their connection kind and timing. Which model is in
// use, beyond its provider, and what it consumed stay on this computer.
export function sharedWorker(worker) {
  if (!worker.checklist?.items && !worker.edits && !worker.oracle && !worker.model && !worker.usage && !worker.savings?.byCategory) return worker;
  const { model, usage, ...safe } = worker;
  if (worker.checklist?.items) {
    const { at, total, done, items } = worker.checklist;
    safe.checklist = { at, total, done, items: items.map(({ status }) => ({ status })) };
  }
  if (worker.edits) safe.edits = worker.edits.map(({ at, key }) => ({ at, key: mask(key) }));
  if (worker.oracle) safe.oracle = worker.oracle.map(({ savedTokens, category, ...read }) => ({ ...read, id: mask(read.id) }));
  if (worker.savings?.byCategory) safe.savings = publicCounts(worker.savings);
  return safe;
}

function publicCounts({ byCategory, ...counts }) {
  return counts;
}

export function sharedTotals(totals) {
  if (!totals) return;
  const daily = Object.fromEntries(Object.entries(totals.daily).map(([date, counts]) => [date, publicCounts(counts)]));
  // Only the office-wide counter can share its breakdown. Never forward a
  // command, arbitrary label, per-day series or individual receipt.
  const counter = publicCounts(totals.counter);
  const counts = totals.counter.byCategory;
  if (counts) for (const key of categories) {
    const n = counts[key];
    if (Number.isSafeInteger(n) && n > 0) (counter.byCategory ??= {})[key] = n;
  }
  return { ...totals, shared: true, counter, daily };
}
