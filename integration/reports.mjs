// Opt-in: real Oracle Agent Memory on the local Oracle Free database. All rows
// are synthetic, in a store of their own that is dropped on exit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { python as installed } from '../plugins/oracle-vector-agent/runtime.mjs';

const python = process.env.AFTER_HOURS_PYTHON ?? installed;
const script = join(import.meta.dirname, '../plugins/oracle-vector-agent/reports.py');
const store = `AH_TEST_${randomBytes(4).toString('hex').toUpperCase()}`;
const day = 86_400_000;

function start() {
  const child = spawn(python, ['-I', '-u', script, '--store', store], { stdio: ['pipe', 'pipe', 'inherit'] });
  const replies = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let seq = 0;
  const send = async (line) => {
    child.stdin.write(`${line}\n`);
    return JSON.parse((await replies.next()).value);
  };
  return {
    send,
    async ask(op, fields) {
      const reply = await send(JSON.stringify({ seq: ++seq, op, ...fields }));
      assert.equal(reply.seq, seq);
      return reply.ok ? reply.result : assert.fail(`${op} failed`);
    },
    async stop() {
      if (child.exitCode !== null) return;
      const exit = new Promise((resolve) => child.once('exit', resolve));
      child.stdin.end();
      assert.equal(await exit, 0);
    },
  };
}

test('reports survive a restart, ignore repeats, page newest first and expire', async (t) => {
  let worker = start();
  t.after(async () => {
    await worker.stop();
    execFileSync(python, ['-I', script, '--store', store, '--drop'], { stdio: 'inherit' });
  });
  const id = randomBytes(8).toString('hex'), other = randomBytes(8).toString('hex');
  const now = Date.now();
  const key = () => randomBytes(16).toString('hex');
  const rows = Array.from({ length: 60 }, (_, i) => ({
    key: key(), id, parent: other, at: now - i * 1000, tool: 'read', outcome: i % 10 ? 'ok' : 'failed',
    input: 1000, inputSource: 'o200k_base', elapsedMs: 20,
  }));
  rows[1] = { key: key(), id, parent: null, at: now - 1000, tool: 'bash', outcome: 'unknown' };
  const secret = 'private command text';
  const odd = { key: key(), id: other, parent: null, at: now, tool: secret, outcome: 'ok', input: secret, output: 7,
    outputSource: secret, command: secret };

  assert.deepEqual(await worker.ask('append', { rows: [...rows, rows[0], odd, { ...rows[0], key: secret },
    { ...rows[0], key: key(), at: now - 91 * day }] }), { stored: 61, duplicates: 1, rejected: 2, agents: [id, other].sort() });
  for (const line of ['nonsense', '[]', '{"seq":1}', `{"seq":1,"op":"report","id":"' or 1=1 --"}`,
    `{"seq":1,"op":"report","id":"${id}","offset":-1}`])
    assert.equal((await worker.send(line)).ok, false, line);

  await worker.stop();
  worker = start();
  assert.deepEqual(await worker.ask('append', { rows }), { stored: 0, duplicates: 60, rejected: 0, agents: [id] });
  const totals = { id, total: 60, failed: 6, input: 59_000, output: 0, elapsedMs: 1180,
    firstAt: now - 59_000, lastAt: now, retentionDays: 90 };
  assert.deepEqual(await worker.ask('report', { id, offset: 0 }), { ...totals, rows: rows.slice(0, 50) });
  assert.deepEqual(await worker.ask('report', { id, offset: 50 }), { ...totals, rows: rows.slice(50) });
  assert.deepEqual((await worker.ask('report', { id: other })).rows,
    [{ key: odd.key, id: other, parent: null, at: now, tool: 'other', outcome: 'ok', output: 7 }]);
  const none = { total: 0, failed: 0, input: 0, output: 0, elapsedMs: 0, firstAt: null, lastAt: null,
    retentionDays: 90, rows: [] };
  const absent = '0'.repeat(16);
  assert.deepEqual(await worker.ask('report', { id: absent }), { id: absent, ...none });

  // A row two seconds short of 90 days old is reported, then hidden, then deleted.
  const old = { ...rows[1], key: key(), id: absent, at: Date.now() - 90 * day + 2000 };
  assert.equal((await worker.ask('append', { rows: [old] })).stored, 1);
  assert.deepEqual((await worker.ask('report', { id: absent })).rows, [old]);
  await delay(2100);
  assert.deepEqual(await worker.ask('report', { id: absent }), { id: absent, ...none });
  assert.deepEqual(await worker.ask('purge'), { purged: 1 });
  assert.deepEqual(await worker.ask('purge'), { purged: 0 });
  assert.equal((await worker.ask('report', { id })).total, 60);
});
