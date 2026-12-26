import test from 'node:test';
import assert from 'node:assert/strict';
import { Signals } from '../server/signals.mjs';
import { attachWaits } from '../server/watcher.mjs';
import { sharedWorker } from '../server/visibility.mjs';

const text = (value) => [{ type: 'text', text: value }];

function session() {
  const log = new Signals(true);
  let clock = 0,
    ids = 0;
  const push = (record) => log.push({ timestamp: new Date(Date.UTC(2025, 0, 6, 9) + ++clock * 10).toISOString(), ...record });
  const custom = (customType, data) => push({ type: 'custom', customType, data });
  const message = (value) => push({ type: 'message', message: value });
  const begin = (name, args = {}) => {
    const id = `c${++ids}`;
    message({ role: 'assistant', stopReason: 'toolUse', content: [{ type: 'toolCall', id, name, arguments: args }] });
    custom('tool_execution_start', { toolCallId: id, toolName: name, args });
    return { toolCallId: id, toolName: name };
  };
  const end = (call, output = '', details = {}, isError = false) => {
    message({ role: 'toolResult', ...call, isError, details, content: text(output) });
    return log.events.at(-1).artifact;
  };
  const run = (name, args, ...result) => end(begin(name, args), ...result);
  return { log, push, custom, message, begin, end, run, bash: (command, ...result) => run('bash', { command }, ...result) };
}

const pushed = 'To github.com:a/b.git\n   1a2b3c4..5d6e7f8  main -> main';
const committed = '[main 1a2b3c4] subject\n 1 file changed';
const pull = 'https://github.com/a/b/pull/12';

test('a push, commit or pull request needs its own line of output', () => {
  const { bash } = session();
  assert.equal(bash('git push', pushed), 'push');
  assert.equal(bash('git push -u origin x', ' * [new branch]      x -> x'), 'push');
  assert.equal(bash('git push', 'Everything up-to-date'), undefined);
  assert.equal(bash('git push --dry-run', pushed), undefined);
  assert.equal(bash('git push', pushed, { exitCode: 1 }, true), undefined);
  assert.equal(bash('cat push.log', pushed), 'read');
  assert.equal(bash("echo 'git push'; cat push.log", pushed), 'read');
  assert.equal(bash('git fetch; git push', '   1a2b3c4..5d6e7f8  main -> origin/main'), undefined);
  assert.equal(bash('git commit -m x', committed), 'commit');
  assert.equal(bash(`git commit -m "$(cat <<'EOF'\nit's (fine\nEOF\n)" && git push; date`, `${committed}\n${pushed}`), 'push');
  assert.equal(bash('gh pr create --fill', pull), 'pr');
  assert.equal(bash('gh pr create --fill; true', `a pull request already exists:\n${pull}`), undefined);
  assert.equal(bash('gh pr create --fill; gh pr view --json url', pull), undefined);
});

test('an exit status vouches only for the steps it covers', () => {
  const { bash } = session();
  assert.equal(bash('cd app && docker build . && vercel deploy --prod'), 'deploy');
  assert.equal(bash('vercel deploy --prod && echo done'), 'deploy');
  assert.equal(bash('vercel deploy --prod; echo done'), undefined);
  assert.equal(bash('vercel deploy --prod || true'), undefined);
  assert.equal(bash('vercel deploy --prod | tee log'), undefined);
  assert.equal(bash('vercel deploy --prod &'), undefined);
  assert.equal(bash('if true; then vercel deploy --prod; fi'), undefined);
  assert.equal(bash('echo "vercel deploy --prod"'), undefined);
  assert.equal(bash('vercel deploy --prod', '', { exitCode: 1 }, true), undefined);
  assert.equal(bash('helm upgrade app . --dry-run'), undefined);
  assert.equal(bash('false || true && docker push x'), 'container');
  assert.equal(bash('docker ps'), undefined);
  assert.equal(bash('aws s3 cp a s3://b'), 'cloud');
  assert.equal(bash('curl -sf http://localhost'), 'network');
  assert.equal(bash('gh pr review 3 --approve'), 'review');
  assert.equal(bash('ps aux | grep node'), undefined);
  assert.equal(bash('rg needle src'), 'search');
});

test('other tools count by what their results establish', () => {
  const s = session();
  assert.equal(s.run('read', { path: 'a.js' }), 'read');
  assert.equal(s.run('read', { path: 'https://example.com' }), 'research');
  assert.equal(s.run('read', { path: 'a.js' }, 'no such file', {}, true), undefined);
  assert.equal(s.run('grep'), 'search');
  assert.equal(s.run('web_search'), 'research');
  assert.equal(s.run('edit', {}, '', { path: '/srv/a.js', op: 'update', diff: '+1' }), 'edit');
  assert.equal(s.run('edit', {}, '', { path: '/srv/a.js', op: 'create', diff: '+1' }), 'create');
  // OMP doesn't record whether a written file is new.
  assert.equal(s.run('write', { path: 'a.js' }, '', { resolvedPath: '/srv/a.js' }), 'edit');
  assert.equal(s.bash('npm test', '# pass 3\n# fail 0', { trace: { status: 0 } }), 'test');
  assert.equal(s.bash('npm test', '# pass 3\n# fail 1', { exitCode: 1 }, true), 'test');
  assert.equal(s.log.events.at(-1).outcome, 'failed');
  assert.equal(s.bash('npm test', 'no tests found', { trace: { status: 0 } }), undefined);
  s.push({ type: 'compaction' });
  assert.equal(s.log.events.at(-1).artifact, 'compact');
  const call = s.begin('bash', { command: 'make slow' });
  s.end(call, '', { async: { state: 'running' } });
  s.custom('job_result', { ...call, result: { content: [], details: { async: { state: 'failed' } } } });
  assert.equal(s.log.events.at(-1).artifact, undefined);
  s.end(call, '', { async: { state: 'running' } });
  s.custom('job_result', { ...call, result: { content: [], details: { async: { state: 'completed' } } } });
  assert.equal(s.log.events.at(-1).artifact, 'job');
});

test('a wait names the agents that its session recorded as still running', () => {
  const s = session();
  const spawn = s.begin('task');
  s.end(spawn, '', { async: { state: 'running', type: 'task', jobIds: ['Ash', 'Elm', 'Gone'] } });
  assert.equal(s.log.waits, undefined);
  s.begin('wait');
  assert.deepEqual(s.log.waits, ['Ash', 'Elm', 'Gone']);
  s.push({ type: 'custom_message', customType: 'async-result', details: { jobs: [{ type: 'task', status: 'completed', agentId: 'Ash' }] } });

  const row = (id, parent, name, rest) => ({ id, parent, name, ...rest });
  const workers = [
    row('lead', null, 'grove', { waits: s.log.waits }),
    row('ash', 'lead', 'Ash'),
    row('elm', 'lead', 'Elm'),
    row('oak', 'lead', 'Oak'), // A child nobody waits for
    row('other', null, 'grove'),
    row('stranger', 'other', 'Elm'),
  ];
  attachWaits(workers);
  assert.deepEqual(workers[0].waitingFor, ['elm']);
  assert.ok(workers.every((w) => !('waits' in w)));
  s.custom('job_result', { ...spawn, result: { details: { async: { state: 'completed' } } } });
  assert.equal(s.log.waits, undefined);
});

test('usage adds up what replies reported, and only this computer sees it', () => {
  const s = session();
  assert.equal(s.log.usage, undefined);
  const reply = (model, usage) => s.message({ role: 'assistant', stopReason: 'stop', provider: 'anthropic', model, usage, content: [] });
  reply('claude-opus-5-6', { input: 10, output: 5, cacheRead: 100, cacheWrite: 20 });
  reply('claude-opus-5-6', { input: 1, output: 2, cacheRead: NaN, cacheWrite: -4 });
  assert.deepEqual(s.log.usage, { input: 131, output: 7, cached: 100 });
  s.log.partial = true;
  reply('claude-haiku-5-5', { input: 1, output: 1 });
  assert.deepEqual(s.log.usage, { input: 132, output: 8, cached: 100, partial: true, mixed: true });
  const { model, usage } = s.log;
  assert.equal(model, 'claude-haiku-5-5');
  assert.deepEqual(sharedWorker({ id: 'a', provider: 'anthropic', model, usage }), { id: 'a', provider: 'anthropic' });
  s.push({ type: 'model_change', model: 'openrouter/anthropic/claude-opus-5-6:high' });
  assert.equal(s.log.model, 'claude-opus-5-6');
  s.push({ type: 'model_change', model: 'x/ann@example.com' });
  assert.equal(s.log.model, null);
});

test('an approval is dated by the oldest request still open', () => {
  const s = session();
  const a = s.begin('bash', { command: 'make a' });
  s.custom('tool_approval_requested', { toolCallId: a.toolCallId });
  const first = s.log.approvalAt;
  assert.ok(first > 0);
  s.custom('tool_approval_requested', { toolCallId: 'inner', parentToolCallId: a.toolCallId });
  assert.equal(s.log.approvalAt, first);
  s.custom('tool_approval_resolved', { toolCallId: a.toolCallId, approved: true });
  assert.ok(s.log.approvalAt > first);
  s.end(a);
  assert.deepEqual([s.log.approval, s.log.approvalAt], [false, undefined]);
});
