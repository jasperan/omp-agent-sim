import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

// One stand-in for both Python workers. It does to each request what the file `mode` says,
// and answers with `result`. No database, Python or setting of this computer is touched.
const temp = mkdtempSync(join(tmpdir(), 'ah-traffic-'));
const [mode, answer, pids, worker] = ['mode', 'answer', 'pids', 'worker.mjs'].map((name) => join(temp, name));
writeFileSync(worker, `#!${process.execPath}
import { appendFileSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
appendFileSync(${JSON.stringify(pids)}, process.pid + '\\n');
createInterface({ input: process.stdin }).on('line', (line) => {
  const { seq } = JSON.parse(line), mode = readFileSync(${JSON.stringify(mode)}, 'utf8');
  if (mode === 'silent') return;
  if (mode === 'crash') process.exit(1);
  if (mode === 'noise') return console.log('ORA-01017: scott/tiger@host');
  if (mode === 'stale') return console.log(JSON.stringify({ seq: seq - 1, ok: true, result: {} }));
  if (mode === 'fail') return console.log(JSON.stringify({ seq, ok: false }));
  if (mode > 0) return console.log(JSON.stringify({ seq, ok: false, status: Number(mode), error: 'Private words.' }));
  console.log('{"seq":' + seq + ',"ok":true,"result":' + readFileSync(${JSON.stringify(answer)}, 'utf8') + '}');
});
`, { mode: 0o755 });
const reply = (result, how = 'ok') => {
  writeFileSync(answer, JSON.stringify(result));
  writeFileSync(mode, how);
};

process.env.HOME = process.env.USERPROFILE = temp;
process.env.AFTER_HOURS_VAULT_PYTHON = worker;
process.env.AFTER_HOURS_VAULT = '1';
const { python } = await import('../plugins/oracle-vector-agent/runtime.mjs');
assert.ok(python.startsWith(temp), 'the reports worker is the stand-in');
mkdirSync(dirname(python), { recursive: true });
symlinkSync(worker, python);
const { createReports } = await import('../server/activity-reports.mjs');
const { vault, stop } = await import('../server/vault.mjs');
test.after(() => {
  stop();
  for (const pid of readFileSync(pids, 'utf8').trim().split('\n')) try { process.kill(pid); } catch {}
  rmSync(temp, { recursive: true, force: true });
});

function watch() {
  const rows = [];
  let wake = () => {};
  return {
    rows,
    traffic: (row) => { rows.push(row); wake(); },
    async until(action, phase, nth = 1) {
      for (;;) {
        const found = rows.filter((row) => row.action === action && row.phase === phase)[nth - 1];
        if (found) return found;
        await new Promise((resolve) => (wake = resolve));
      }
    },
  };
}
const facts = ({ id, at, startedAt, durationMs, queuedMs, requestBytes, responseBytes, ...rest }) => rest;
const agent = 'a'.repeat(16), other = 'b'.repeat(16);
const quiet = (t) => t.mock.method(console, 'warn', () => {});

test('a save tells its batch and what Oracle did with it, under one ID', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  reply({ purged: 3, stored: 2, duplicates: 1, rejected: 0, agents: [agent, other] });
  const { rows, traffic, until } = watch(), reports = createReports(undefined, undefined, traffic);
  await until('purge', 'running');
  // They wait for the purge, and so go together.
  reports.append({ key: 'secret-key', tool: 'bash', outcome: 'failed' }, { id: agent, input: 10, output: 5 });
  reports.append({ key: 'secret-key-2', tool: 'read', outcome: 'ok' }, { id: other, output: 7 });
  const done = await until('append', 'success'), sent = await until('append', 'running');
  assert.deepEqual(facts(await until('purge', 'success')),
    { path: 'reports', action: 'purge', access: 'delete', method: 'expiry', phase: 'success', attempt: 1, purged: 3 });
  assert.deepEqual(facts(done), { path: 'reports', action: 'append', access: 'write', method: 'key', phase: 'success', attempt: 1,
    sent: 2, agents: 2, failures: 1, inputTokens: 10, outputTokens: 12, stored: 2, duplicates: 1, rejected: 0 });
  assert.match(done.id, /^[0-9a-f]{16}$/);
  assert.deepEqual([sent.id, sent.startedAt, sent.requestBytes], [done.id, done.startedAt, done.requestBytes]);
  assert.equal(done.at, done.startedAt + done.durationMs);
  assert.ok(!('responseBytes' in sent) && done.responseBytes > 0 && !('worker' in done), 'the batch is of two workers');
  assert.equal(new Set(rows.map(({ id }) => id)).size, 2);
  assert.doesNotMatch(JSON.stringify(rows), /secret|bash/);
});

test('a page of a report and a session’s savings tell their totals, and an empty answer proves nothing', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  reply({ rows: [{}, {}], total: 52, failed: 4, input: 900, output: 300 });
  const { rows, traffic, until } = watch(), reports = createReports(undefined, undefined, traffic);
  await until('purge', 'success');
  await reports.report(agent, 50);
  assert.deepEqual(facts(await until('report', 'success')), { path: 'reports', action: 'report', access: 'read', method: 'page', phase: 'success',
    worker: agent, offset: 50, limit: 50, returned: 2, matched: 52, failures: 4, inputTokens: 900, outputTokens: 300 });

  reply({ saved: 700, toolInput: 1000, originals: [['secret-call', 1, 2]] });
  await reports.savings('secret-session');
  assert.deepEqual(facts(await until('savings', 'success')), { path: 'reports', action: 'savings', access: 'read', method: 'aggregate',
    phase: 'success', sessionInputTokens: 1000, sessionSavedTokens: 700, originals: 1 });

  reply(null);
  assert.equal(await reports.savings('secret-session'), null);
  assert.equal((await until('savings', 'unknown')).reason, 'unconfirmed');
  assert.doesNotMatch(JSON.stringify(rows), /secret/);
});

test('a save whose answer was lost is unknown, a refused one failed, and each new try is a request of its own', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  quiet(t);
  reply({ stored: 0, duplicates: 1, rejected: 0, agents: [] });
  const { traffic, until } = watch(), reports = createReports(undefined, undefined, traffic);
  await until('purge', 'success');
  writeFileSync(mode, 'crash');
  reports.append({ key: 'k', outcome: 'ok' }, { id: agent });
  const lost = await until('append', 'unknown');
  assert.deepEqual([lost.reason, lost.attempt, lost.worker], ['worker-lost', 1, agent]);
  assert.equal(await reports.report(agent, 0), null, 'not sent while waiting to try again');

  writeFileSync(mode, 'fail');
  t.mock.timers.tick(10_000);
  const failed = await until('append', 'failed');
  assert.deepEqual([failed.reason, failed.attempt], ['worker-error', 2]);

  writeFileSync(mode, 'silent');
  t.mock.timers.tick(10_000);
  await until('append', 'running', 3);
  t.mock.timers.tick(65_000);
  assert.equal((await until('append', 'unknown', 2)).reason, 'timeout');

  writeFileSync(mode, 'ok');
  t.mock.timers.tick(10_000);
  const stored = await until('append', 'success');
  assert.deepEqual([stored.attempt, stored.stored, stored.duplicates], [4, 0, 1], 'the lost one had been stored');
  assert.equal(new Set([lost, failed, stored].map(({ id }) => id)).size, 3);

  reports.append({ key: 'k2', outcome: 'ok' }, { id: agent });
  assert.equal((await until('append', 'success', 2)).attempt, 1);
});

test('without its Python a worker was never asked, which is a failure and no mystery', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  quiet(t);
  stop();
  renameSync(worker, worker + '.gone');
  t.after(stop);
  const { traffic, until } = watch();
  try {
    createReports(undefined, undefined, traffic);
    assert.equal((await until('purge', 'failed')).reason, 'not-started');
    await vault({ action: 'status' }, null, traffic);
    assert.equal((await until('status', 'failed')).reason, 'not-started');
  } finally {
    renameSync(worker + '.gone', worker);
  }
});

test('the Library tells how it searched, and never what for', async () => {
  const { rows, traffic } = watch();
  reply({ items: [{ id: 'secret', title: 'secret', score: 0.41 }, { score: 0.87 }] });
  await vault({ action: 'searchPackages', scope: 'secret', query: ' secret ' }, null, traffic);
  assert.deepEqual(facts(rows.at(-1)), { path: 'vault', action: 'searchPackages', access: 'read', method: 'vector', filter: 'current',
    phase: 'success', limit: 30, queryChars: 6, returned: 2, topScore: 0.87 });
  reply({ items: [] });
  await vault({ action: 'searchPackages', query: '  ', stale: true }, null, traffic);
  assert.deepEqual(facts(rows.at(-1)), { path: 'vault', action: 'searchPackages', access: 'read', method: 'newest', filter: 'any',
    phase: 'success', limit: 30, queryChars: 0, returned: 0 });
  await vault({ action: 'listCheckpoints', query: 'secret' }, null, traffic);
  assert.deepEqual([rows.at(-1).method, rows.at(-1).filter], ['newest', 'title'], 'run titles have no vectors');

  // Even a broken worker cannot put words where a number belongs.
  reply({ run: 'secret', steps: [{}, {}, {}], checkpoints: 'secret', masked: -1 });
  await vault({ action: 'readShowcase', run: 'secret' }, null, traffic);
  assert.deepEqual(facts(rows.at(-1)), { path: 'vault', action: 'readShowcase', access: 'read', method: 'checkpoint', phase: 'success', returned: 1, steps: 3 });
  assert.equal(rows.length, 8);
  assert.doesNotMatch(JSON.stringify(rows), /secret/);
});

test('only requests that go to Oracle are told', async () => {
  const { rows, traffic } = watch();
  reply({ items: [] });
  for (const action of ['listShowcases', 'constructor', 'dropEverything', undefined]) await vault({ action }, null, traffic);
  await assert.rejects(vault({ action: 'saveCartridge', cartridge: { v: 1 } }, null, traffic), { status: 400 });
  await assert.rejects(vault({ action: 'markPackage', evidence: ['e1'] }, null, traffic), { status: 409 });
  delete process.env.AFTER_HOURS_VAULT;
  await vault({ action: 'status' }, null, traffic);
  await assert.rejects(vault({ action: 'listShelves' }, null, traffic), { status: 403 });
  process.env.AFTER_HOURS_VAULT = '1';
  assert.deepEqual(rows, []);

  const crowd = await Promise.allSettled(Array.from({ length: 30 }, () => vault({ action: 'listShelves' }, null, traffic)));
  const answered = crowd.filter(({ status }) => status === 'fulfilled').length;
  assert.ok(answered < 30, 'some were turned away before the worker');
  assert.equal(rows.filter(({ phase }) => phase === 'running').length, answered);
  assert.equal(rows.filter(({ phase }) => phase === 'success').length, answered);
});

test('the Library tells a refusal from a failure, and both from an answer nobody got', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { rows, traffic, until } = watch();
  const use = () => vault({ action: 'usePackage' }, null, traffic);
  for (const [how, phase, reason] of [['400', 'failed', 'invalid'], ['404', 'failed', 'missing'], ['409', 'failed', 'conflict'],
    ['503', 'failed', 'unavailable'], ['418', 'failed', 'worker-error'], ['fail', 'failed', 'worker-error'],
    ['crash', 'unknown', 'worker-lost'], ['noise', 'unknown', 'bad-reply'], ['stale', 'unknown', 'bad-reply']]) {
    reply({}, how);
    await assert.rejects(use());
    assert.deepEqual([rows.at(-1).phase, rows.at(-1).reason], [phase, reason], how);
  }
  writeFileSync(mode, 'silent');
  const slow = assert.rejects(use());
  t.mock.timers.tick(90_000);
  await slow;
  assert.deepEqual([rows.at(-1).phase, rows.at(-1).reason], ['unknown', 'timeout']);
  const cut = assert.rejects(use());
  await until('usePackage', 'running', 11);
  stop();
  await cut;
  assert.deepEqual([rows.at(-1).phase, rows.at(-1).reason], ['unknown', 'stopped']);
  assert.equal(new Set(rows.map(({ id }) => id)).size, 11);
  assert.equal(rows.length, 22, 'each began once and ended once');
  assert.doesNotMatch(JSON.stringify(rows), /Private|ORA-|tiger/);
});

test('a broken listener does not disturb the request', async (t) => {
  quiet(t);
  reply({ items: [{ id: 'a' }] });
  const broken = () => { throw new Error('x'); };
  assert.deepEqual(await vault({ action: 'listShelves' }, null, broken), { items: [{ id: 'a' }] });
  assert.deepEqual(await vault({ action: 'listShelves' }), { items: [{ id: 'a' }] }, 'and none is needed');
});
