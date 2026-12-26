// Opt-in: use the configured Oracle Vector Agent schema. Only test-generated
// text is sent; remove just this unique session's rows on exit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { setTimeout } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { python } from '../../plugins/oracle-vector-agent/runtime.mjs';
import { Signals } from '../../server/signals.mjs';

// The plugin OMP has linked, or another checkout.
const source = realpathSync(process.env.ORACLE_VECTOR_AGENT_SOURCE ?? join(homedir(), '.omp/plugins/node_modules/oracle-vector-agent'));
process.env.ORACLE_VECTOR_AGENT_AFTER_HOURS = '1';
const { default: vectorAgent } = await import(join(source, 'plugin/omp/extension.ts'));

const session = `after-hours-test-${randomUUID()}`;
const output = Array.from({ length: 120 }, (_, i) => i === 73 ? 'ERROR token refresh failed: 401 unauthorized' :
  `2026-12-21 INFO request ${i} served in ${i % 7} ms`).join('\n');

test('an enabled OMP session reranks, preserves the original and reports real Oracle operations', async t => {
  const handlers = {}, entries = [], notices = [], signals = new Signals(true);
  const savings = [];
  let original;
  vectorAgent({
    on(name, fn) { handlers[name] = fn; },
    registerCommand(name, command) { handlers[name] = command.handler; },
    logger: console,
    appendEntry(customType, data) {
      if (customType === 'after-hours:vector-reduction') return savings.push(data);
      entries.push(data);
      signals.push({ type: 'custom', timestamp: new Date().toISOString(), customType, data });
    },
  });
  t.after(() => {
    handlers.session_shutdown({}, ctx);
    execFileSync(python, ['-I', '-c', `
import sys
from oracle_vector_agent.oracle.config import OracleConfig
with OracleConfig.from_env().connect() as conn:
    cur = conn.cursor()
    for table in ('vector_agent_events', 'vector_agent_artifacts'):
        cur.execute('delete from ' + table + ' where session_id = :1', [sys.argv[1]])
    conn.commit()`, session]);
  });
  const ctx = { cwd: process.cwd(), hasUI: false, agent: { kind: 'main' }, model: { id: 'claude-opus-5' }, sessionManager: {
    getSessionId: () => session,
    getBranch: () => [{ type: 'message', message: { role: 'user', content: 'Why does token refresh fail?' } }],
    async saveArtifact(text) { original = text; return '42'; },
  }, ui: { notify: text => notices.push(text), setStatus() {} } };
  const event = { toolName: 'bash', toolCallId: 'private-test-call', input: { command: 'cat app.log', i: 'diagnose token refresh failure' },
    content: [{ type: 'text', text: output }] };
  const command = args => handlers['oracle-vector-agent'](args, ctx);
  await command('off');
  assert.equal(await handlers.tool_result(event, ctx), undefined);
  assert.deepEqual(entries, []);
  await command('on');
  assert.match(notices.at(-1), /This session: 0 tokens saved/);
  const response = await handlers.tool_result(event, ctx);
  assert.equal(original, output);
  while (!savings.length) await setTimeout(50); // The sizes follow the result; it does not wait for them.
  const [input, returned] = JSON.parse(execFileSync(python, ['-I', '-c', `
import json, sys
from oracle_vector_agent.oracle.config import OracleConfig
with OracleConfig.from_env().connect() as conn:
    cur = conn.cursor()
    cur.execute('select sum(in_tokens), sum(out_tokens) from vector_agent_events where session_id = :1', [sys.argv[1]])
    print(json.dumps(cur.fetchone()))`, session]));
  assert.ok(input > returned);
  assert.equal(input, Math.ceil(output.length / 2.2), 'counted at the size of a Claude token');
  assert.deepEqual(savings.at(-1), { session, reduction: 100 * (input - returned) / input, saved: input - returned,
    callId: event.toolCallId, originalChars: output.length, originalTokens: input, savedTokens: input - returned });
  t.diagnostic(`Isolated Oracle fixture: ${input} tokens before, ${returned} after`);
  const reporter = new URL('../../plugins/oracle-vector-agent/reports.py', import.meta.url).pathname;
  const lookup = execFileSync(python, ['-I', reporter], {
    input: [session, session + '-absent'].map((session, seq) =>
      JSON.stringify({ seq, op: 'savings', session }) + '\n').join(''),
    encoding: 'utf8',
  });
  assert.deepEqual(lookup.trim().split('\n').map(line => JSON.parse(line)), [
    { seq: 0, ok: true, result: { saved: input - returned, toolInput: input,
      originals: [[event.toolCallId, output.length, input - returned]] } },
    { seq: 1, ok: true, result: null },
  ]);
  const summary = response.content[0].text;
  assert.ok(summary.length < output.length / 2);
  assert.match(summary, /token refresh failed/);
  assert.match(summary, /Full output: local:\/\/42\.log$/);
  for (const data of entries) {
    assert.deepEqual(Object.keys(data).sort(), ['action', 'id', 'phase']);
    assert.match(data.id, /^[a-f0-9]{16}$/);
    assert.match(data.action, /^(query|execute|embed|recall|rerank|store)$/);
    assert.match(data.phase, /^(running|success)$/);
  }
  for (const action of ['rerank', 'store']) {
    const start = entries.find(e => e.action === action && e.phase === 'running');
    assert.ok(start && entries.some(e => e.id === start.id && e.phase === 'success'), `${action}: ${entries.map(e => e.action)}`);
  }
  assert.ok(signals.oracle?.some(op => op.action === 'store' && op.phase === 'success'));
  assert.equal(signals.oracleExpiry(Date.now()), Infinity);
  await command('');
  assert.match(notices.at(-1), /This session: [1-9][\d,]* tokens saved/);
  await command('off');
  const n = entries.length;
  assert.equal(await handlers.tool_result(event, ctx), undefined);
  assert.equal(entries.length, n);
});
