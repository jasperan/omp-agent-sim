import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Signals } from '../server/signals.mjs';
import { identity, watchOffice } from '../server/watcher.mjs';
import { replay } from '../server/replay.mjs';
import { sharedWorker } from '../server/visibility.mjs';

const epoch = Date.UTC(2025, 0, 6, 9);
const text = (value) => [{ type: 'text', text: value }];

function session(base = epoch) {
  const log = new Signals(true),
    records = [];
  let clock = 0,
    ids = 0;
  const push = (record) => {
    const stamped = { timestamp: new Date(base + ++clock * 10).toISOString(), ...record };
    records.push(stamped);
    log.push(stamped);
  };
  const custom = (customType, data) => push({ type: 'custom', customType, data });
  const api = {
    log,
    records,
    push,
    begin(toolName, args = {}) {
      const toolCallId = `c${++ids}`;
      const content = [{ type: 'toolCall', id: toolCallId, name: toolName, arguments: args }];
      push({ type: 'message', message: { role: 'assistant', stopReason: 'toolUse', content } });
      custom('tool_execution_start', { toolCallId, toolName, args });
      return { toolCallId, toolName };
    },
    end(call, { output = '', details = {}, isError = false } = {}) {
      push({ type: 'message', message: { role: 'toolResult', ...call, isError, details, content: text(output) } });
      return log.events.at(-1);
    },
    settle: (call, output, details) =>
      custom('job_result', { ...call, result: { content: text(output), details, isError: false } }),
    run: (toolName, args, result) => api.end(api.begin(toolName, args), result),
    bash: (command, exitCode = 0, output = '') =>
      api.run('bash', { command }, { output, details: exitCode ? { exitCode } : {}, isError: exitCode !== 0 }),
  };
  return api;
}
const cues = ({ log }) => log.events.map((e) => e.cue).filter(Boolean);

test('a read is large by the text it returned, not by what was asked for', () => {
  const s = session();
  assert.equal(s.run('read', { path: 'big.txt:1-3000' }, { output: 'short' }).cue, undefined);
  assert.equal(s.run('read', { path: 'big.txt' }, { output: 'x'.repeat(30_000) }).cue, 'large-read');
  assert.equal(s.run('read', { path: 'big.txt' }, { output: 'x'.repeat(30_000), isError: true }).cue, undefined);
  assert.equal(s.run('grep', {}, { output: 'x'.repeat(30_000) }).cue, undefined);
});

test('only a successful change to a project file is an edit', () => {
  const s = session();
  const write = (path, details, isError) => s.run('write', { path }, { details, isError }).cue;
  const change = { path: '/srv/a.js', op: 'update', diff: '+1|x' };
  assert.equal(write('a.js', { resolvedPath: '/srv/a.js' }), 'edit');
  assert.equal(write('a.js', { resolvedPath: '/srv/a.js' }, true), undefined);
  assert.equal(write('agent://Moss', { touchesNoFiles: true }), undefined);
  assert.equal(write('local://a.md', { resolvedPath: '/srv/a.md' }), undefined);
  assert.equal(s.run('edit', {}, { details: change }).cue, 'edit');
  assert.equal(s.run('edit', {}, { details: { ...change, diff: '' } }).cue, undefined);
  assert.equal(s.run('edit', {}, { details: { ...change, rejected: 'a.js' }, isError: true }).cue, undefined);
});

test('tests are cued when they start, and as failed only when the runner says so', () => {
  const s = session();
  s.bash('npm test', 1, '# pass 2\n# fail 1');
  assert.deepEqual(cues(s), ['testing', 'test-failed']);
  const crashed = session();
  crashed.bash('npm test', 1, 'cannot start');
  assert.deepEqual(cues(crashed), ['testing']);
  const other = session();
  other.bash('grep -r "npm test" .', 1, '# pass 2\n# fail 1');
  assert.deepEqual(cues(other), []);
});

test('a retry succeeds once, for the same command, after it really failed', () => {
  const s = session();
  assert.equal(s.bash('make PRIVATE').cue, undefined);
  s.bash('make PRIVATE', 2);
  assert.equal(s.bash('make other').cue, undefined);
  assert.equal(s.bash('make PRIVATE').cue, 'retry-ok');
  assert.equal(s.bash('make PRIVATE').cue, undefined);
  assert.doesNotMatch(JSON.stringify(s.log.events), /PRIVATE/);

  // Refused before it ran, so there is nothing to recover from.
  s.run('bash', { command: 'make refused' }, { isError: true });
  assert.equal(s.bash('make refused').cue, undefined);
});

test('failures in a row are counted for one command, until it works or the turn ends', () => {
  const s = session(), count = () => s.log.retries?.count;
  s.bash('make PRIVATE', 2);
  assert.equal(count(), undefined, 'a single failure is no retry');
  s.bash('make other');
  s.bash('make PRIVATE', 2);
  assert.equal(count(), 2);
  s.bash('make other', 1);
  assert.equal(count(), undefined, 'something else failed since');
  s.bash('make PRIVATE', 2);
  assert.equal(count(), 3);
  assert.deepEqual(Object.keys(s.log.retries), ['count', 'at']);
  s.bash('make PRIVATE');
  assert.equal(count(), undefined);
  s.bash('make PRIVATE', 2);
  assert.equal(count(), undefined, 'success starts the count again');
});

test('a test retry needs a verified pass', () => {
  const s = session();
  const run = (status, output) =>
    s.run(
      'bash',
      { command: 'npm test' },
      { output, details: { trace: { status }, ...(status && { exitCode: status }) }, isError: status !== 0 },
    );
  run(1, '# pass 2\n# fail 1');
  assert.equal(run(0, 'no tests found').cue, undefined);
  const passed = run(0, '# pass 3\n# fail 0');
  assert.deepEqual([passed.outcome, passed.cue], ['tests-passed', 'retry-ok']);
});

test('a background command settles its own retry', () => {
  const s = session();
  s.bash('make slow', 1);
  const call = s.begin('bash', { command: 'make slow' });
  s.end(call, { details: { async: { state: 'running' } } });
  assert.deepEqual(cues(s), []);
  s.settle(call, '', { async: { state: 'completed' } });
  assert.deepEqual(cues(s), ['retry-ok']);
});

test('a commit needs both the request and the line printed for the new commit', () => {
  const s = session();
  const printed = '[main 1a2b3c4] PRIVATE subject\n 1 file changed, 1 insertion(+)';
  assert.equal(s.bash('git add . && git commit -m x', 0, printed).cue, 'commit');
  assert.equal(s.bash('git commit -m x', 0, '[main (root-commit) 1a2b3c4] x').cue, 'commit');
  assert.equal(s.bash('git commit -q -m x').cue, undefined);
  assert.equal(s.bash('git commit -m x', 1, 'nothing to commit, working tree clean').cue, undefined);
  assert.equal(s.bash('cat notes.txt', 0, printed).cue, undefined);
  assert.equal(s.bash('git commit-graph write', 0, printed).cue, undefined);

  const code = 'await d.commit("PRIVATE")';
  const helper = '[main 1a2b3c4d5e] PRIVATE\n2 path(s): a.js, b.js\n\nRemaining:';
  assert.equal(s.run('eval', { code }, { output: helper }).cue, 'commit');
  assert.equal(s.run('eval', { code }, { output: printed }).cue, undefined);
  assert.doesNotMatch(JSON.stringify(s.log.events), /PRIVATE|1a2b3c4/);
});

test('a task is a delegation only once an agent was started', () => {
  const s = session();
  const call = s.begin('task');
  const start = s.log.events.at(-1);
  assert.equal(start.cue, undefined);
  s.end(call, { details: { results: [], progress: [{ status: 'running' }], async: { state: 'running' } } });
  assert.deepEqual([start.outcome, start.cue, s.log.events.length], ['start', 'delegate', 1]);
  s.settle(call, 'done', { async: { state: 'completed' } });
  assert.deepEqual(cues(s), ['delegate']);

  const refused = session();
  refused.run('task', {}, { output: 'Task execution failed', details: { results: [], totalDurationMs: 0 } });
  assert.deepEqual(cues(refused), []);
});

test('a compaction is recorded without its summary or a change of state', () => {
  const s = session();
  s.begin('read');
  const { state, at } = s.log;
  s.push({ type: 'compaction', summary: 'PRIVATE', shortSummary: 'PRIVATE', tokensBefore: 42 });
  const event = s.log.events.at(-1);
  assert.deepEqual([event.cue, event.tool, event.intent, event.outcome], ['compact', '', '', 'ok']);
  assert.deepEqual([s.log.state, s.log.at], [state, at]);
  assert.doesNotMatch(JSON.stringify(s.log.events), /PRIVATE/);
});

test('an incoming message wakes a finished agent but leaves a busy one at its work', () => {
  const incoming = {
    type: 'custom_message',
    customType: 'irc:incoming',
    content: 'PRIVATE',
    details: { from: 'Main', message: 'PRIVATE', fromParent: true },
  };
  const s = session();
  s.push({ type: 'message', message: { role: 'assistant', stopReason: 'stop', content: [] } });
  assert.equal(s.log.state, 'finished');
  s.push(incoming);
  assert.equal(s.log.state, 'thinking');
  s.begin('read');
  s.push(incoming);
  assert.equal(s.log.state, 'reading');
  assert.doesNotMatch(JSON.stringify(s.log.events), /PRIVATE/);
});

test('cues reach the live office, the shared view and replays, and nothing private does', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'after-hours-cues-'));
  let watcher;
  t.after(() => {
    watcher?.stop();
    rmSync(root, { recursive: true, force: true });
  });
  const s = session(Date.now() - 5000);
  s.push({ type: 'session', cwd: '/srv/PRIVATE' });
  s.end(s.begin('task'), { details: { async: { state: 'running' } } });
  s.bash('make PRIVATE', 1);
  s.bash('make PRIVATE');
  s.run('write', { path: 'a.js', content: 'PRIVATE' }, { details: { resolvedPath: '/srv/PRIVATE/a.js' } });
  s.push({ type: 'compaction', summary: 'PRIVATE' });
  const file = join(root, 'grove', 'lead.jsonl');
  mkdirSync(join(root, 'grove'));
  writeFileSync(file, s.records.map((record) => JSON.stringify(record) + '\n').join(''));

  const expected = ['delegate', 'retry-ok', 'edit', 'compact'];
  const found = (worker) => worker.events.map((e) => e.cue).filter(Boolean);
  let live;
  watcher = watchOffice(root, (json) => (live = JSON.parse(json).workers[0]));
  assert.deepEqual(found(live), expected);
  const shared = sharedWorker(live);
  assert.deepEqual(found(shared), expected);

  const { frames } = await replay(root, identity(root, file).id);
  const seen = frames.filter(({ workers }) => workers.length).map(({ workers }) => found(workers[0]));
  assert.deepEqual(seen.at(-1), expected);
  // A replay learns of each moment when the records did, never sooner.
  assert.deepEqual([...new Set(seen.map((list) => list.length))], [0, 1, 2, 3, 4]);
  assert.doesNotMatch(JSON.stringify([live, shared, frames]), /PRIVATE/);
});
