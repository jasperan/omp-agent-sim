import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { python } from './plugins/oracle-vector-agent/runtime.mjs';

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

// Keep the SQL connection and the optional Python dependencies out of the web
// server. Writes are serialized with reads, so a report includes earlier receipts.
export function createReports(store, stored) {
  const args = store ? ['--store', store] : [];
  let child, sequence = 0, flight, retry, dropped = 0;
  const rows = [], reads = [];
  function disconnect() {
    if (!child) return;
    child.kill();
    child = undefined;
    finish(false);
  }
  function start() {
    const process = spawn(python, ['-I', '-u', join(import.meta.dirname, 'plugins/oracle-vector-agent/reports.py'), ...args], {
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    child = process;
    const lost = () => { if (child === process) disconnect(); };
    process.on('error', lost);
    process.on('close', lost);
    process.stdin.on('error', lost);
    createInterface({ input: process.stdout }).on('line', line => {
      if (process !== child) return;
      let reply;
      try { reply = JSON.parse(line); } catch { return lost(); }
      if (!flight || reply?.seq !== sequence) return lost();
      finish(reply.ok === true, reply.result);
    });
  }
  function finish(ok, result) {
    if (!flight) return;
    clearTimeout(flight.timer);
    if (ok) {
      if (flight.op === 'append') {
        rows.splice(0, flight.rows.length);
        if (result.stored === flight.rows.length) stored?.(flight.rows);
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
    flight = { ...body, timer: setTimeout(disconnect, 65_000) };
    child.stdin.write(JSON.stringify({ seq: ++sequence, ...body }) + '\n');
  }
  async function read(request) {
    if (retry || reads.length >= 32) return null;
    return new Promise(resolve => { reads.push({ request, resolve }); pump(); });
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
