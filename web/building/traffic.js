// An exchange is one operation as seen by After Hours, not a SQL execution.
// A single bridge call may execute several statements inside Oracle.
import { median } from './recovery.js';
import { categorySuffix } from '../categories.js';

export const states = { running: 'Running', success: 'Success', failed: 'Failed', unknown: 'Unconfirmed', refused: 'Not sent' };
const routes = { container: 'Container', dsn: 'Direct', driver: 'Driver', mcp: 'Oracle MCP', vector: 'Vector Agent', vault: 'Library', reports: 'Reports' };
const clients = { sqlplus: 'SQL*Plus', sqlcl: 'SQLcl', python: 'python-oracledb', mcp: 'Oracle MCP', plugin: 'Oracle Vector Agent' };
const methods = {
  ping: 'Connection check', vector: 'Vector similarity', newest: 'Newest first', key: 'Key lookup', checkpoint: 'Checkpoint lookup',
  graph: 'Graph thread', page: 'Paged history', aggregate: 'Session totals', expiry: 'Retention window',
};
const names = { query: 'Query', execute: 'Execute', rerank: 'Rerank', embed: 'Embed', store: 'Store', recall: 'Recall',
  shape: 'Shorten result', report: 'Read activity', append: 'Save activity', savings: 'Read savings', purge: 'Purge history', status: 'Check connection' };
const traits = { with: 'Common table expression', join: 'Join', where: 'Filter', aggregate: 'Aggregate', group: 'Grouping', order: 'Sort',
  limit: 'Row limit', union: 'Union', window: 'Window function', subquery: 'Subquery', hierarchy: 'Hierarchy', binds: 'Bind variables',
  vector: 'Vector distance', approximate: 'Approximate search', text: 'Text search', json: 'JSON', catalog: 'Data dictionary' };
export const reasons = {
  timeout: 'Timed out', exit: 'Nonzero exit', error: 'Tool error', unconfirmed: 'No confirmed result', cancelled: 'Cancelled',
  ended: 'Session ended', 'no-answer': 'No answer recorded', approval: 'Awaiting approval', refused: 'Not approved',
  invalid: 'Invalid request', missing: 'Not found', conflict: 'Conflict', unavailable: 'Unavailable', 'worker-error': 'Bridge error',
  'not-started': 'Bridge could not start', 'worker-lost': 'Bridge disconnected', 'bad-reply': 'Invalid reply', stopped: 'Bridge stopped',
};
const routeOf = op => routes[op.path] ?? 'Oracle';
export const keyOf = op => `${op.worker ?? ''}/${op.path}/${op.id}`;
export const duration = op => {
  if (!['success', 'failed'].includes(op.phase)) return;
  if (Number.isFinite(op.durationMs)) return op.durationMs;
  if (op.startedAt <= op.at && op.action !== 'shape') return op.at - op.startedAt;
};
export function describe(op, workers) {
  if (op.reason === 'refused' || op.reason === 'not-started') op = { ...op, phase: 'refused' };
  const worker = workers.get(op.worker), route = routeOf(op);
  const origin = worker?.name || (op.worker ? `Agent ${op.worker.slice(0, 6)}` : route);
  const action = op.action ?? 'query';
  const name = names[action] ?? action.replace(/[A-Z]/g, c => ' ' + c.toLowerCase()).replace(/^./, c => c.toUpperCase());
  const method = op.method === 'key' && op.access === 'write' ? 'Keyed write' : methods[op.method] ?? clients[op.client] ?? route;
  const via = op.path === 'vector' ? 'Oracle Vector Agent' : op.path === 'driver' && op.client === 'plugin' ? 'oracledb · Vector Agent'
    : op.method || (op.client && method !== route) ? `${route} · ${method}` : route;
  const features = (op.traits ?? []).map(t => traits[t] ?? t);
  const detail = (op.tool ? `${name} · ${op.tool}` : name) + categorySuffix(op.category);
  const text = [detail, origin, worker?.project, via, ...features, op.action, op.path, op.id, op.errorCode, reasons[op.reason], states[op.phase]].join(' ').toLowerCase();
  return { op, origin, project: worker?.project, route, via, features, detail, text, key: keyOf(op), ms: duration(op) };
}

// Read-backs can come from another member of the same team. The receipt's
// reference, not a similar time, command or agent name, identifies the result.
export function savingsOf(op, events) {
  if (!Number.isFinite(op.savedTokens)) return;
  const saved = op.savedTokens, input = op.originalTokens;
  const result = { saved, input, output: input >= saved ? input - saved : undefined };
  let count = 0, returned = 0;
  const start = op.deliveredAt ?? op.at;
  if (op.ref) for (const e of events) {
    if (e.ref !== op.ref || e.at < start) continue;
    if (e.kind === 'shorten' && e.at > start) break; // A reused local file number.
    if (e.kind !== 'recover' || e.outcome === 'failed') continue;
    count++;
    if (Number.isFinite(e.output)) returned += e.output;
    else returned = NaN;
  }
  // The watcher sees same-agent reads even when the journal has not caught up.
  // Never add those to the journal's potentially wider tally.
  if (op.readBacks > count) {
    count = op.readBacks;
    returned = op.returnedTokens;
  }
  return count ? { ...result, count, returned, net: saved - returned } : result;
}

// Join once per journal revision. File references can cross worker boundaries.
export function readBacks(events) {
  const refs = new Map();
  for (const e of events) {
    if (!e.ref || (e.kind !== 'recover' && e.kind !== 'shorten')) continue;
    if (!refs.has(e.ref)) refs.set(e.ref, []);
    refs.get(e.ref).push(e);
  }
  return refs;
}

export function measures(rows) {
  const times = [];
  let running = 0, success = 0, failed = 0, refused = 0, saved = 0, measured = 0;
  for (const { op, ms } of rows) {
    if (op.phase === 'running') running++;
    if (op.phase === 'success') success++;
    if (op.phase === 'failed') failed++;
    if (op.phase === 'refused') refused++;
    if (Number.isFinite(ms)) times.push(ms);
    // Never add cumulative totals returned by a report to individual savings.
    if (Number.isFinite(op.savedTokens)) { measured++; saved += op.savedTokens; }
  }
  times.sort((a, b) => a - b);
  return { running, success, failed, refused, saved, measured, median: median(times), timed: times.length,
    p95: times[Math.ceil(times.length * 0.95) - 1], slowest: times.at(-1) };
}

export const elapsedMs = ({ op, ms }, now) => op.phase === 'running' ? Math.max(0, now - (op.startedAt ?? op.at)) : ms;
export const groupName = row => `${row.route} · ${row.detail}`;
export function groupsOf(rows) {
  const groups = new Map();
  for (const row of rows) {
    const name = groupName(row);
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(row);
  }
  return Array.from(groups, ([name, group]) => ({ name, count: group.length, ...measures(group) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function inWindow(rows, since, order, now) {
  const visible = rows.filter(({ op }) => op.phase === 'running' || op.at >= since);
  if (order === 'slow') return visible.sort((a, b) => (elapsedMs(b, now) ?? -1) - (elapsedMs(a, now) ?? -1));
  if (order === 'saved') return visible.sort((a, b) => (b.op.savedTokens ?? -1) - (a.op.savedTokens ?? -1));
  return visible.sort((a, b) => Number(b.op.phase === 'running') - Number(a.op.phase === 'running') || b.op.at - a.op.at);
}

export function snapshotRows(workers) {
  return workers.flatMap(w => (w.oracle ?? []).map(op => ({ ...op, worker: w.id })));
}
