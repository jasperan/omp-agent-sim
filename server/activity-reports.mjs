import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { python } from '../plugins/oracle-vector-agent/runtime.mjs';
import { begin, count } from './service-traffic.mjs';

const tools = new Set(['bash', 'read', 'edit', 'write', 'grep', 'find', 'glob', 'ls', 'ask', 'eval', 'web_search', 'task', 'wait', 'todo', 'learn', 'yield']);

// Project before queueing. Never retain tool text, agent names or raw call IDs.
export function actionTag(who, record) {
  if (!who) return; // Alternate runtimes are outside the OMP consent boundary.
  const { event, message, data, timestamp } = record;
  const tool = event?.tool ?? message?.toolName ?? data?.toolName;
  const outcome = event?.outcome;
  const key = createHash('sha256').update(JSON.stringify([who.id, record.id, message?.toolCallId ?? data?.toolCallId, timestamp])).digest('hex').slice(0, 32);
  return { key, parent: who.parent, tool: tools.has(tool) ? tool : 'other',
    outcome: outcome === 'failed' ? 'failed' : ['ok', 'tests-passed'].includes(outcome) ? 'ok' : 'unknown' };
}

// How reports.py reaches Oracle for each operation, for the traffic display.
const trips = {
  append: { access: 'write', method: 'key' },
  report: { access: 'read', method: 'page' },
  savings: { access: 'read', method: 'aggregate' },
  purge: { access: 'delete', method: 'expiry' },
};
const page = 50; // PAGE in reports.py
function sentBy({ op, rows, id, offset }) {
  if (op === 'report') return { worker: id, facts: { offset, limit: page } };
  if (op !== 'append') return { facts: {} };
  const agents = new Set(), facts = { sent: rows.length, failures: 0, inputTokens: 0, outputTokens: 0 };
  for (const row of rows) {
    agents.add(row.id);
    if (row.outcome === 'failed') facts.failures++;
    facts.inputTokens += row.input ?? 0;
    facts.outputTokens += row.output ?? 0;
  }
  facts.agents = agents.size;
  return { worker: agents.size === 1 ? rows[0].id : undefined, facts };
}
const gotBy = {
  append: ({ stored, duplicates, rejected }) => ({ stored, duplicates, rejected }),
  report: ({ rows, total, failed, input, output }) =>
    ({ returned: count(rows), matched: total, failures: failed, inputTokens: input, outputTokens: output }),
  // The session's totals so far, which every later lookup tells again.
  savings: ({ toolInput, saved, originals }) =>
    ({ sessionInputTokens: toolInput, sessionSavedTokens: saved, originals: count(originals) }),
  purge: ({ purged }) => ({ purged }),
};

// Keep the SQL connection and the optional Python dependencies out of the web
// server. Writes are serialized with reads, so a report includes earlier receipts.
// `traffic` hears of every request as it is sent and as it ends.
export function createReports(store, stored, traffic) {
  const args = store ? ['--store', store] : [];
  let child, sequence = 0, flight, retry, dropped = 0;
  const rows = [], reads = [], attempts = { append: 0, purge: 0 };
  function disconnect(reason) {
    if (!child) return;
    child.kill();
    child = undefined;
    finish(false, undefined, reason);
  }
  function start() {
    const process = spawn(python, ['-I', '-u', join(import.meta.dirname, '../plugins/oracle-vector-agent/reports.py'), ...args], {
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    child = process;
    const lost = () => { if (child === process) disconnect(process.pid ? 'worker-lost' : 'not-started'); };
    process.on('error', lost);
    process.on('close', lost);
    process.stdin.on('error', lost);
    createInterface({ input: process.stdout }).on('line', line => {
      if (process !== child) return;
      let reply;
      try { reply = JSON.parse(line); } catch { return disconnect('bad-reply'); }
      if (!flight || reply?.seq !== sequence) return disconnect('bad-reply');
      const ok = reply.ok === true;
      // Without savings, reports.py does not tell an empty answer from a database it could not reach.
      finish(ok, reply.result, !ok ? 'worker-error' : flight.op === 'savings' && !reply.result ? 'unconfirmed' : undefined, line);
    });
  }
  function finish(ok, result, reason, line) {
    if (!flight) return;
    clearTimeout(flight.timer);
    flight.done?.(reason, { ...(line !== undefined && { responseBytes: Buffer.byteLength(line) }), ...(ok && gotBy[flight.op](result ?? {})) });
    if (ok) {
      if (flight.op in attempts) attempts[flight.op] = 0;
      if (flight.op === 'append') {
        rows.splice(0, flight.rows.length);
        if (result.agents.length) stored?.(result.agents);
        if (result.rejected) console.warn(`After Hours: Oracle rejected ${result.rejected} invalid or expired actions.`);
      }
      else if (flight.op !== 'purge') reads.shift().resolve(result);
    } else {
      // Retry the same keys on transient failures. No raw-data spool on disk.
      if (flight.op === 'purge') purge = true;
      console.warn('After Hours: Oracle activity reports unavailable; retrying queued actions in 10 seconds.');
      for (const read of reads.splice(0)) read.resolve(null);
      retry = setTimeout(() => { retry = undefined; pump(); }, 10_000);
    }
    flight = undefined;
    pump();
  }
  let purge = true;
  function pump() {
    if (flight || retry) return;
    let body;
    if (purge) {
      purge = false;
      body = { op: 'purge' };
    } else if (rows.length) body = { op: 'append', rows: rows.slice(0, 100) };
    else if (reads.length) body = reads[0].request;
    else return;
    if (!child) start();
    flight = { ...body, timer: setTimeout(disconnect, 65_000, 'timeout') };
    const line = JSON.stringify({ seq: ++sequence, ...body });
    child.stdin.write(line + '\n');
    if (body.op in attempts) attempts[body.op]++;
    if (!traffic) return;
    const { worker, facts } = sentBy(body);
    flight.done = begin(traffic, { path: 'reports', action: body.op, ...trips[body.op], ...(worker && { worker }) },
      { requestBytes: Buffer.byteLength(line), attempt: attempts[body.op], ...(body === reads[0]?.request && { queuedMs: Date.now() - reads[0].at }), ...facts });
  }
  async function read(request) {
    if (retry || reads.length >= 32) return null;
    return new Promise(resolve => { reads.push({ request, resolve, at: Date.now() }); pump(); });
  }
  const timer = setInterval(() => { purge = true; pump(); }, 3600_000);
  timer.unref();
  pump();
  return {
    append(tag, receipt) {
      if (rows.length >= 10000) {
        if (++dropped === 1) console.warn('After Hours: Oracle queue full; new actions will be omitted.');
        return;
      }
      if (dropped) {
        console.warn(`After Hours: ${dropped} actions omitted during the Oracle outage.`);
        dropped = 0;
      }
      rows.push({ ...tag, ...receipt });
      pump();
    },
    report: (id, offset) => read({ op: 'report', id, offset }),
    savings: session => read({ op: 'savings', session }),
  };
}
