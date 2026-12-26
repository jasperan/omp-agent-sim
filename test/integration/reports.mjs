// Opt-in: real Oracle Agent Memory on the local Oracle Free database. All rows
// are synthetic, in a store of their own that is dropped on exit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { python as installed } from '../../plugins/oracle-vector-agent/runtime.mjs';

const python = process.env.AFTER_HOURS_PYTHON ?? installed;
const script = join(import.meta.dirname, '../../plugins/oracle-vector-agent/reports.py');
const tracer = join(import.meta.dirname, 'trace-reports.py');
const day = 86_400_000;
const testStore = () => `AH_TEST_${randomBytes(4).toString('hex').toUpperCase()}`;
const drop = (store) => execFileSync(python, ['-I', script, '--store', store, '--drop'], { stdio: 'inherit' });

function start(store, traced = false) {
  const child = spawn(python, ['-I', '-u', ...(traced ? [tracer] : []), script, '--store', store],
    { stdio: ['pipe', 'pipe', 'inherit', ...(traced ? ['pipe'] : [])] });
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
    control: child.stdio[3],
  };
}

// The same worker, with its transactions visible and its connections and commits under control.
function startTraced(store) {
  const { control, ...worker } = start(store, true);
  let opened = 0, hold;
  const watches = [];
  const holdNext = () => new Promise((resolve) => { hold = resolve; });
  control.on('error', () => {}); // The worker may exit first.
  createInterface({ input: control }).on('line', (line) => {
    const { event, binds } = JSON.parse(line);
    if (event === 'open') opened++;
    if (binds) for (const watch of watches) watch(event, binds);
    else if (hold) {
      hold();
      hold = undefined;
    } else control.write('.');
  });
  return {
    ...worker,
    connections: () => opened,
    // Resolves with the first connection made but unused, until release().
    connected: holdNext(),
    // Resolves with the next transaction complete but uncommitted, until release().
    holdCommit: holdNext,
    release: () => control.write('.'),
    // Resolves when the worker is next about to 'lock' or 'insert' rows for this agent.
    reaches: (step, id) => new Promise((resolve) => watches.push((event, binds) => {
      if (event === step && binds.includes(id)) resolve();
    })),
    async stop() {
      control.destroy(); // Frees a commit still held by a failed test.
      await worker.stop();
    },
  };
}

test('reports survive a restart, ignore repeats, page newest first and expire', async (t) => {
  const store = testStore();
  let worker = start(store);
  t.after(async () => {
    await worker.stop();
    drop(store);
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
  worker = start(store);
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

test('writers racing to create a store and save the same actions are all confirmed, once each', { timeout: 60_000 }, async (t) => {
  const store = testStore(), writers = [];
  t.after(async () => {
    try {
      await Promise.all(writers.map((writer) => writer.stop()));
    } finally { drop(store); }
  });
  const newId = () => randomBytes(8).toString('hex');
  // Appends handle agents in ID order, so the late writer meets a before b.
  const [a, b] = [newId(), newId()].sort();
  for (let i = 0; i < 3; i++) writers.push(startTraced(store));
  const [first, second, late] = writers;
  const now = Date.now(), sent = new Map();
  const make = (id, count) => Array.from({ length: count }, () => ({
    key: randomBytes(16).toString('hex'), id, parent: null, at: now - sent.size, tool: 'read', outcome: 'ok', input: 1,
  }));
  async function check(batches, replies) {
    const fresh = new Set(batches.flat().map((row) => row.key).filter((key) => !sent.has(key)));
    for (const row of batches.flat()) sent.set(row.key, row.id);
    replies.forEach((reply, i) => {
      assert.equal(reply.stored + reply.duplicates, batches[i].length);
      assert.equal(reply.rejected, 0);
      assert.deepEqual(reply.agents, [...new Set(batches[i].map((row) => row.id))].sort());
    });
    assert.equal(replies.reduce((sum, reply) => sum + reply.stored, 0), fresh.size, 'each action stored by one writer');
    for (const id of new Set(sent.values())) {
      const keys = [...sent].filter(([, agent]) => agent === id).map(([key]) => key).sort();
      const report = await late.ask('report', { id });
      assert.deepEqual([report.total, report.input], [keys.length, keys.length]);
      assert.deepEqual(report.rows.map((row) => row.key).sort(), keys);
    }
  }

  // Every writer is connected before any may look for the store, which does not exist
  // yet. Creating it takes far longer than reaching it, so they all find it missing.
  const initial = make(newId(), 3);
  const opening = Promise.all(writers.map((writer) => writer.ask('append', { rows: initial })));
  await Promise.race([Promise.all(writers.map((writer) => writer.connected)), opening]);
  for (const writer of writers) writer.release();
  await check([initial, initial, initial], await opening);
  const connections = writers.map((writer) => writer.connections());

  // Each peer holds one agent's transaction open until the late writer reaches that
  // agent: first to insert a thread it cannot see yet, then to lock an existing one.
  for (const step of ['insert', 'lock']) {
    const sharedA = make(a, 2), sharedB = make(b, 2);
    const batches = [[...sharedA, ...make(a, 1)], [...sharedB, ...make(b, 1)],
      [...sharedA, ...make(a, 1), ...sharedB, ...make(b, 1)]];
    const held = Promise.all([first.holdCommit(), second.holdCommit()]);
    const peers = [first.ask('append', { rows: batches[0] }), second.ask('append', { rows: batches[1] })];
    await Promise.race([held, Promise.all(peers)]);
    const reachesA = late.reaches(step, a), reachesB = late.reaches(step, b);
    const replies = Promise.all([...peers, late.ask('append', { rows: batches[2] })]);
    await Promise.race([reachesA, replies]);
    first.release();
    await Promise.race([reachesB, replies]);
    second.release();
    await check(batches, await replies);
  }

  // Then all at once, unscripted, over old and new agents.
  const common = [a, b, newId(), newId()].flatMap((id) => make(id, 5));
  const batches = [[...common, ...make(a, 1)], [...common, ...make(b, 1)].reverse(), common];
  const race = () => Promise.all(writers.map((writer, i) => writer.ask('append', { rows: batches[i] })));
  await check(batches, await race());
  // Repeats are acknowledged for every agent and add nothing.
  const repeats = await race();
  assert.deepEqual(repeats.map((reply) => reply.stored), [0, 0, 0]);
  await check(batches, repeats);
  assert.deepEqual(writers.map((writer) => writer.connections()), connections, 'contention is not an outage');
});
