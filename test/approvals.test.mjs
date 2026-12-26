import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Signals } from '../server/signals.mjs';
import { identity, watchOffice } from '../server/watcher.mjs';
import { replay } from '../server/replay.mjs';
import { sharedWorker } from '../server/visibility.mjs';

const minute = 60_000;

function session(base = Date.UTC(2025, 0, 6, 9)) {
  const log = new Signals(true),
    records = [];
  const push = (record) => {
    const stamped = { timestamp: new Date(base + records.length * 10).toISOString(), ...record };
    records.push(stamped);
    log.push(stamped);
  };
  const custom = (customType, data) => push({ type: 'custom', customType, data });
  const message = (value) => push({ type: 'message', message: value });
  return {
    log,
    records,
    message,
    begin(name, ...ids) {
      const content = ids.map((id) => ({ type: 'toolCall', id, name, arguments: { command: 'PRIVATE' } }));
      message({ role: 'assistant', stopReason: 'toolUse', content });
      for (const toolCallId of ids) custom('tool_execution_start', { toolCallId, toolName: name });
    },
    request: (toolCallId, parentToolCallId) =>
      custom('tool_approval_requested', { toolCallId, parentToolCallId, toolName: 'bash', reason: 'PRIVATE reason' }),
    resolve: (toolCallId, approved) =>
      custom('tool_approval_resolved', { toolCallId, toolName: 'bash', approved, by: 'local', reason: 'PRIVATE' }),
    result: (toolCallId, details = {}) =>
      message({ role: 'toolResult', toolName: 'bash', toolCallId, isError: false, details, content: [] }),
    settle: (toolCallId) =>
      custom('job_result', { toolCallId, toolName: 'bash', result: { details: { async: { state: 'completed' } } } }),
    stop: (stopReason) => message({ role: 'assistant', stopReason, content: [] }),
    exit: () => custom('session_exit', {}),
  };
}

test('an approval is pending until answered either way, one call at a time', () => {
  const s = session();
  s.begin('bash', 'a', 'b');
  assert.equal(s.log.approval, false);
  s.request('a');
  s.request('b');
  assert.deepEqual([s.log.approval, s.log.state], [true, 'running']);
  s.resolve('a', true);
  assert.equal(s.log.approval, true);
  s.resolve('b', false);
  assert.equal(s.log.approval, false);
  // The same call can need permission again.
  s.request('a');
  assert.equal(s.log.approval, true);
});

test('an unanswered approval ends with its call, turn or process', () => {
  for (const end of [
    (s) => s.result('a'),
    (s) => s.stop('aborted'),
    (s) => s.stop('error'),
    (s) => s.message({ role: 'user', content: [] }),
    (s) => s.exit(),
  ]) {
    const s = session();
    s.begin('bash', 'a');
    s.request('a');
    assert.equal(s.log.approval, true);
    end(s);
    assert.equal(s.log.approval, false);
    s.begin('bash', 'next');
    assert.equal(s.log.approval, false);
  }
});

test('an approval raised inside another call lasts no longer than that call', () => {
  const s = session();
  s.begin('eval', 'outer');
  s.request('inner', 'outer');
  assert.equal(s.log.approval, true);
  s.result('outer');
  assert.equal(s.log.approval, false);
});

test('an approval stays pending when its command moves to the background', () => {
  const s = session();
  s.begin('bash', 'a');
  s.request('a');
  s.result('a', { async: { state: 'running' } });
  s.stop('stop');
  assert.deepEqual([s.log.state, s.log.approval], ['waiting', true]);
  s.settle('a');
  assert.equal(s.log.approval, false);
});

test('a question is not an approval', () => {
  const s = session();
  s.begin('ask', 'a');
  assert.deepEqual([s.log.state, s.log.approval], ['blocked', false]);
});

function office(t, s) {
  const root = mkdtempSync(join(tmpdir(), 'after-hours-approvals-')),
    file = join(root, 'grove', 'lead.jsonl');
  mkdirSync(join(root, 'grove'));
  writeFileSync(file, s.records.map((record) => JSON.stringify(record) + '\n').join(''));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return { root, id: identity(root, file).id };
}

test('live and shared views show a pending approval, which never goes quiet, without its reason', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: Date.now() });
  const s = session(Date.now() - 1000);
  s.begin('bash', 'a');
  s.request('a');
  const { root, id } = office(t, s);
  let live;
  const watcher = watchOffice(
    root,
    (json) => ([live] = JSON.parse(json).workers),
    () => [id],
  );
  t.after(() => watcher.stop());
  assert.equal(live.approval, true);
  assert.equal(sharedWorker(live).approval, true);
  t.mock.timers.tick(31 * minute);
  assert.deepEqual([live.state, live.approval], ['running', true]);
  assert.doesNotMatch(JSON.stringify(live), /PRIVATE/);
});

test('a replay shows an approval only while it was pending', async (t) => {
  const s = session(Date.now() - 5000);
  s.begin('bash', 'a');
  s.request('a');
  s.resolve('a', true);
  s.result('a');
  const { root, id } = office(t, s);
  const { frames } = await replay(root, id);
  const shown = frames.flatMap(({ workers }) => workers.map((w) => w.approval));
  assert.deepEqual(
    shown.filter((value, i) => value !== shown[i - 1]),
    [false, true, false],
  );
  assert.doesNotMatch(JSON.stringify(frames), /PRIVATE/);
});
