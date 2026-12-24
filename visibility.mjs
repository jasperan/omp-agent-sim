import { createHmac, randomBytes } from 'node:crypto';

const salt = randomBytes(32);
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
export function sharedWorker(worker) {
  if (!worker.checklist?.items && !worker.edits) return worker;
  const safe = { ...worker };
  if (worker.checklist?.items) {
    const { at, total, done, items } = worker.checklist;
    safe.checklist = { at, total, done, items: items.map(({ status }) => ({ status })) };
  }
  if (worker.edits) safe.edits = worker.edits.map(({ at, key }) => ({
    at, key: createHmac('sha256', salt).update(key).digest('hex').slice(0, 16),
  }));
  return safe;
}
