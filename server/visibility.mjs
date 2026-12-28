import { createHmac, randomBytes } from 'node:crypto';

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
  if (!worker.checklist?.items && !worker.edits && !worker.oracle && !worker.model && !worker.usage) return worker;
  const { model, usage, ...safe } = worker;
  if (worker.checklist?.items) {
    const { at, total, done, items } = worker.checklist;
    safe.checklist = { at, total, done, items: items.map(({ status }) => ({ status })) };
  }
  if (worker.edits) safe.edits = worker.edits.map(({ at, key }) => ({ at, key: mask(key) }));
  if (worker.oracle) safe.oracle = worker.oracle.map(({ savedTokens, ...read }) => ({ ...read, id: mask(read.id) }));
  return safe;
}
