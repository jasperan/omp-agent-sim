// Opt-in: use only an isolated test store and temporary OMP log directory.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { idFor } from '../../server/watcher.mjs';
import { python } from '../../plugins/oracle-vector-agent/runtime.mjs';
import afterHours from '../../server/extension.mjs';

const store = 'AH_TEST_' + randomBytes(4).toString('hex').toUpperCase();
const reportWorker = new URL('../../plugins/oracle-vector-agent/reports.py', import.meta.url).pathname;
const server = new URL('../../server.mjs', import.meta.url).pathname;
const log = (message, id) => JSON.stringify({ type: 'message', timestamp: new Date().toISOString(), message, id }) + '\n';

test('only local opt-in keeps metadata across restarts, including actions recorded without a viewer', { timeout: 90000 }, async t => {
  const temp = mkdtempSync(join(tmpdir(), 'ah-reports-')), root = join(temp, 'sessions');
  const lead = join(root, 'grove', 'one.jsonl'), agent = join(root, 'grove', 'one', 'Scout.jsonl');
  mkdirSync(join(root, 'grove', 'one'), { recursive: true });
  const start = log({ role: 'user', content: 'PRIVATE' });
  const session = cwd => JSON.stringify({ type: 'session', timestamp: new Date().toISOString(), cwd }) + '\n' + start;
  writeFileSync(lead, session(temp));
  writeFileSync(agent, session(root) + log({ role: 'toolResult', toolName: 'read', toolCallId: 'old', outputTokens: 700 }));
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = String(probe.address().port), url = `http://127.0.0.1:${port}/`;
  probe.close();
  const headers = { 'sec-fetch-site': 'same-origin', referer: url };
  const report = (id, offset = 0, more) => fetch(`${url}activity-report?id=${id}&offset=${offset}`, { headers: { ...headers, ...more } });
  async function snapshot(local) {
    const response = await fetch(url + 'events', { headers: local ? headers : {} });
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    try {
      let text = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) throw new Error('Office disconnected');
        text += value;
        const line = text.match(/^data: (\{.*\})\n/m);
        if (line) return JSON.parse(line[1]);
      }
    } finally { await reader.cancel(); }
  }
  let app, enabled = false;
  async function stop() {
    if (app?.exitCode === null && !app.signalCode) {
      const stopped = once(app, 'exit');
      app.kill();
      await stopped;
    }
  }
  t.after(async () => {
    await stop();
    rmSync(temp, { recursive: true, force: true });
    if (enabled) execFileSync(python, ['-I', reportWorker, '--store', store, '--drop']);
  });
  async function launch(optIn) {
    await stop();
    enabled ||= optIn;
    app = spawn(process.execPath, [server], { stdio: ['ignore', 'pipe', 'inherit'], env: {
      ...process.env, OMP_SESSIONS_DIR: root, OMP_AGENT_SIM_PORT: port, AFTER_HOURS_CONTROL: '0', AFTER_HOURS_RUNTIMES: '',
      AFTER_HOURS_REPORT_STORE: store, AFTER_HOURS_REPORTS: optIn ? '1' : '', AFTER_HOURS_DATA: join(temp, 'data'),
      AFTER_HOURS_REPORT_PROJECT: root,
    } });
    await once(app.stdout, 'data');
  }
  await launch(false);
  assert.equal((await report(idFor(agent))).status, 404);
  assert.equal((await snapshot(true)).reports, undefined);
  // Exercise an actual extension lifecycle against the server, no control sockets.
  const handlers = {}, unlogged = join(root, 'grove', 'two.jsonl');
  const ctx = { sessionManager: { getSessionFile: () => unlogged }, agent: { kind: 'main' }, setInterval, clearTimer: clearInterval };
  const saved = process.env;
  t.after(() => { process.env = saved; });
  process.env = { ...saved, OMP_AGENT_SIM_PORT: port, OMP_AGENT_SIM_AUTOSTART: '1', AFTER_HOURS_CONTROL: '0' };
  afterHours({ registerCommand() {}, logger: console, on(event, handler) { (handlers[event] ??= []).push(handler); } });
  const fire = event => Promise.all(handlers[event].map(handler => handler({}, ctx)));
  try {
    await fire('session_start');
    const roster = await snapshot(true);
    assert.deepEqual(new Set(roster.workers.map(w => w.id)), new Set([lead, agent, unlogged].map(idFor)));
    assert.deepEqual(roster.connectedIds, []);
  } finally { await fire('session_shutdown'); }
  await launch(true);
  assert.deepEqual((await snapshot(true)).reports, [idFor(agent)]);
  assert.equal((await snapshot(false)).reports, undefined);
  assert.equal((await report(idFor(agent), 0, { 'x-forwarded-host': 'localhost' })).status, 403);
  assert.equal((await fetch(url + 'activity-report?id=' + idFor(agent))).status, 403);
  assert.equal((await report('bad')).status, 400);
  assert.equal((await report(idFor(agent), -1)).status, 400);
  assert.equal((await (await report(idFor(agent))).json()).total, 0);
  let actions = '';
  for (let i = 0; i < 51; i++) {
    const toolName = i === 0 ? 'PRIVATE' : 'bash', toolCallId = `PRIVATE-call-${i}`;
    actions += log({ role: 'assistant', stopReason: 'toolUse', content: [{ type: 'toolCall', id: toolCallId, name: toolName, arguments: { command: 'PRIVATE' } }] });
    actions += log({ role: 'toolResult', toolName, toolCallId, content: 'PRIVATE', isError: i === 0,
      inputTokens: 73, outputTokens: 5, elapsedMs: 1200 }, `PRIVATE-${i}`);
  }
  appendFileSync(agent, actions);
  appendFileSync(lead, actions);
  let page;
  const until = Date.now() + 15000;
  do {
    await pause(150);
    const res = await report(idFor(agent));
    assert.equal(res.status, 200);
    assert.match(res.headers.get('cache-control'), /no-store/);
    page = await res.json();
  } while (page.total < 51 && Date.now() < until);
  assert.deepEqual([page.total, page.failed, page.input, page.output, page.elapsedMs, page.retentionDays], [51, 1, 3723, 255, 61200, 90]);
  assert.equal(page.rows.length, 50);
  assert.equal((await report(idFor(lead))).status, 404);
  const before = (await snapshot(false)).workers.find(w => w.id === idFor(agent));
  assert.ok(before.savedAt >= page.lastAt && before.savedAt <= Date.now(), 'the time Oracle confirmed it');
  assert.equal(before.oracle, undefined);
  appendFileSync(agent, log({ role: 'assistant', stopReason: 'stop', content: [] }));
  let shared;
  const deadline = Date.now() + 3000;
  do {
    await pause(100);
    shared = await snapshot(false);
  } while (!shared.workers.some(w => w.id === idFor(agent) && w.state === 'finished') && Date.now() < deadline);
  const done = shared.workers.find(w => w.id === idFor(agent));
  assert.equal(done.state, 'finished');
  assert.equal(done.oracle, undefined);
  assert.equal(done.savedAt, before.savedAt);
  assert.equal(shared.workers.find(w => w.id === idFor(lead)).savedAt, undefined);
  await launch(true);
  assert.equal(JSON.parse(execFileSync(python, ['-I', reportWorker, '--store', store], {
    input: JSON.stringify({ seq: 1, op: 'report', id: idFor(lead) }) + '\n',
  })).result.total, 0);
  const next = await (await report(idFor(agent), 50)).json();
  assert.equal(next.total, 51);
  assert.equal(next.rows.length, 1);
  const rows = [...page.rows, ...next.rows];
  assert.equal(new Set(rows.map(r => r.key)).size, 51);
  assert.ok(rows.every(r => r.parent === idFor(lead) && r.id === idFor(agent)));
  assert.equal(rows.find(r => r.outcome === 'failed').tool, 'other');
  assert.doesNotMatch(JSON.stringify([page, next]), /PRIVATE|grove|Scout/);
});
