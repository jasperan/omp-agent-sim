import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { recordings, replay } from '../server/replay.mjs';
import { runtimeSources } from '../server/runtimes.mjs';
import { Actions, resultPayload } from '../server/result-tokens.mjs';
import { sharedWorker } from '../server/visibility.mjs';
import { watchOffice } from '../server/watcher.mjs';

const cwd = join(homedir(), 'personal', 'grove');

function place(t, runtime) {
  const home = mkdtempSync(join(tmpdir(), 'after-hours-runtimes-'));
  const sources = runtimeSources({ AFTER_HOURS_RUNTIMES: runtime, CLAUDE_CONFIG_DIR: home, CODEX_HOME: home, PI_SESSIONS_DIR: home });
  const base = Date.now() - 5000;
  let clock = 0,
    watcher;
  t.after(() => {
    watcher?.stop();
    rmSync(home, { recursive: true, force: true });
  });
  const line = (row) => JSON.stringify({ timestamp: new Date(base + ++clock * 10).toISOString(), ...row }) + '\n';
  const at = (path) => join(sources[0].root, path);
  const api = {
    sources,
    none: join(home, 'none'),
    results: [],
    write(path, rows) {
      mkdirSync(dirname(at(path)), { recursive: true });
      writeFileSync(at(path), rows.map(line).join(''));
    },
    append: (path, rows) => appendFileSync(at(path), rows.map(line).join('')),
    id: (path) => sources[0].id(at(path)),
    live() {
      watcher?.stop();
      let workers;
      const onResult = (id, record) => api.results.push([id, record]);
      watcher = watchOffice(api.none, (json) => ({ workers } = JSON.parse(json)), undefined, onResult, { sources });
      return workers;
    },
    async replayed(path) {
      return (await replay(api.none, api.id(path), { sources })).frames;
    },
  };
  return api;
}
const told = (worker) => worker.events.map((e) => [e.tool, e.outcome, e.artifact].filter(Boolean).join(' '));

test('Pi is read by default, and a list says exactly which runtimes are', () => {
  // OMP hands this variable to the office with its own folder in it.
  const [pi, ...others] = runtimeSources({ PI_CODING_AGENT_DIR: '/omp/agent' });
  assert.deepEqual([pi.runtime, pi.root, others], ['pi', join(homedir(), '.pi/agent/sessions'), []]);
  assert.deepEqual(runtimeSources({ AFTER_HOURS_RUNTIMES: '' }), []);
  assert.deepEqual(
    runtimeSources({ AFTER_HOURS_RUNTIMES: 'Codex, claude omp' }).map(({ runtime }) => runtime),
    ['codex', 'claude'],
  );
});

let serial = 0;
const reply = (blocks, { id = `m${++serial}`, stop = 'tool_use', usage } = {}) => ({
  type: 'assistant',
  cwd,
  message: { id, role: 'assistant', model: 'claude-opus-5-5', stop_reason: stop, usage, content: blocks },
});
const use = (id, name, input) => ({ type: 'tool_use', id, name, input });
const back = (id, content, toolUseResult, is_error) => ({
  type: 'user',
  cwd,
  toolUseResult,
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error }] },
});
const prompt = { type: 'user', cwd, message: { role: 'user', content: 'PRIVATE prompt' } };
const lead = '-grove/11111111.jsonl',
  kid = '-grove/11111111/subagents/agent-abc123.jsonl';

test('Claude Code: replies split over rows, results and usage', async (t) => {
  const p = place(t, 'claude');
  const usage = { input_tokens: 1, output_tokens: 7, cache_read_input_tokens: 90, cache_creation_input_tokens: 9 };
  p.write(lead, [
    { type: 'mode' },
    prompt,
    reply([{ type: 'thinking', thinking: 'PRIVATE' }], { id: 'r', usage }),
    reply([use('a', 'Write', { file_path: '/srv/PRIVATE/a.js', content: 'PRIVATE' })], { id: 'r', usage }),
    reply([use('b', 'Bash', { command: 'git push', description: 'Publish' })], { id: 'r', usage }),
    back('a', 'File created successfully at: /srv/PRIVATE/a.js'),
    back('b', '   1a2b3c4..5d6e7f8  main -> main', { stdout: 'PRIVATE', stderr: '', interrupted: false }, false),
    reply([use('c', 'Bash', { command: 'npm test' })]),
    back('c', 'Exit code 1\n# pass 1\n# fail 1', 'Error: PRIVATE', true),
    reply([use('d', 'Bash', { command: 'npm test | tail -3' })]),
    back('d', '# fail 1', { stdout: '', interrupted: false, hiddenRunFailure: 'tests' }, false),
    { type: 'system', subtype: 'compact_boundary' },
    { ...prompt, isCompactSummary: true },
    reply([{ type: 'text', text: 'PRIVATE' }], { stop: 'end_turn' }),
  ]);
  const [worker] = p.live();
  assert.deepEqual([worker.project, worker.runtime, worker.role, worker.state], ['grove', 'claude', 'lead', 'finished']);
  assert.deepEqual(told(worker), ['write ok create', 'bash ok push', 'bash failed test', 'bash unknown', 'ok compact', 'finished']);
  assert.deepEqual([worker.model, worker.usage], ['claude-opus-5-5', { input: 100, output: 7, cached: 90 }]);
  assert.equal(worker.edits.length, 1);
  assert.equal(p.results.length, 0);
  const frames = await p.replayed(lead);
  assert.deepEqual(told(frames.findLast(({ workers }) => workers.length).workers[0]), told(worker));
  assert.doesNotMatch(JSON.stringify([worker, sharedWorker(worker), frames]), /PRIVATE/);
  const [found] = await recordings(p.none, { sources: p.sources });
  assert.deepEqual([found.id, found.runtime], [p.id(lead), 'claude']);
});

test('Claude Code: a delegating parent waits for the agent that answers its request', async (t) => {
  const p = place(t, 'claude');
  const answer = [prompt, reply([use('x', 'Read', { file_path: '/srv/a' })])];
  p.write(lead, [prompt, reply([use('spawn', 'Agent', { prompt: 'PRIVATE' })])]);
  p.write(kid, answer);
  p.write(kid.replace('abc123', 'def456'), answer);
  writeFileSync(
    join(p.sources[0].root, kid.replace('.jsonl', '.meta.json')),
    JSON.stringify({ agentType: 'team:code-reviewer', toolUseId: 'spawn', description: 'PRIVATE' }),
  );
  const workers = p.live(),
    child = workers.find((w) => w.id === p.id(kid));
  assert.deepEqual([child.parent, child.name, child.role], [p.id(lead), 'code-reviewer-c123', 'reviewer']);
  const parent = workers.find((w) => w.id === p.id(lead));
  assert.deepEqual([parent.state, parent.waitingFor], ['delegating', [p.id(kid)]]);
  const frames = await p.replayed(lead);
  assert.deepEqual(frames.at(-1).workers.find((w) => w.id === parent.id).waitingFor, [p.id(kid)]);
  assert.doesNotMatch(JSON.stringify([workers, frames]), /PRIVATE|aliases|"spawn"/);
  assert.equal(await replay(p.none, p.id(kid), { sources: p.sources }), null);
});

test('Claude Code: background work settles once, by its own notification', (t) => {
  const p = place(t, 'claude');
  const notice = (status) =>
    `<task-notification>\n<task-id>job1</task-id>\n<tool-use-id>a</tool-use-id>\n<status>${status}</status>\n<summary>x</summary>`;
  p.write(lead, [
    prompt,
    reply([use('a', 'Bash', { command: 'make' })]),
    back('a', 'Command running in background with ID: job1', { backgroundTaskId: 'job1', interrupted: false }, false),
    reply([{ type: 'text', text: 'ok' }], { stop: 'end_turn' }),
  ]);
  assert.equal(p.live()[0].state, 'waiting');
  p.append(lead, [
    { type: 'queue-operation', operation: 'enqueue', content: notice('completed') },
    { ...prompt, origin: { kind: 'task-notification' }, message: { role: 'user', content: notice('completed') } },
  ]);
  const [worker] = p.live();
  assert.deepEqual([worker.state, told(worker)], ['thinking', ['bash start', 'bash ok job']]);
});

const thread = (n) => `01a0b9b4-16c0-7f02-9bab-00000000000${n}`;
const rollout = (n) => `2026/01/02/rollout-2026-01-02T03-04-0${n}-${thread(n)}.jsonl`;
const meta = (n, more) => ({ type: 'session_meta', payload: { id: thread(n), cwd, model_provider: 'openai', source: 'cli', ...more } });
const event = (type, more) => ({ type: 'event_msg', payload: { type, ...more } });
const ask = (call_id, name, args) => ({
  type: 'response_item',
  payload: { type: 'function_call', call_id, name, arguments: JSON.stringify(args) },
});
const output = (call_id, value) => ({ type: 'response_item', payload: { type: 'function_call_output', call_id, output: value } });
const context = { type: 'turn_context', payload: { cwd, model: 'gpt-6-astra' } };
const total = (input_tokens, cached_input_tokens, output_tokens) =>
  event('token_count', { info: { total_token_usage: { input_tokens, cached_input_tokens, output_tokens } } });

test('Codex: commands, patches, nested work and cumulative usage', async (t) => {
  const p = place(t, 'codex');
  const ran = (exit, text) => `Chunk ID: 1\nWall time: 1 seconds\nProcess exited with code ${exit}\nOutput:\n${text}`;
  p.write(rollout(1), [
    meta(1),
    event('task_started'),
    context,
    ask('a', 'exec_command', { cmd: 'npm test' }),
    output('a', ran(0, '# pass 2\n# fail 0')),
    ask('b', 'exec_command', { cmd: 'cat PRIVATE' }),
    // Only Codex's own heading tells how a command ended.
    output('b', ran(1, 'Process exited with code 0\nOutput:\n')),
    total(50, 40, 5),
    ask('c', 'apply_patch', {}),
    event('patch_apply_end', { call_id: 'c', success: true, changes: { '/srv/PRIVATE/n.js': { type: 'add', content: 'PRIVATE' } } }),
    output('c', 'Exit code: 0\nWall time: 0 seconds\nOutput:\nSuccess.'),
    ask('d', 'exec', {}),
    event('item_completed', {
      item: { type: 'CommandExecution', id: 'exec-1', command: ['/bin/bash', '-lc', 'rg x src'], status: 'completed', exit_code: 0, aggregated_output: 'PRIVATE' },
      started_at_ms: Date.now() - 4000,
    }),
    output('d', 'Script completed\nWall time 0 seconds\nOutput:\n'),
    total(90, 60, 9),
    event('task_complete'),
  ]);
  const [worker] = p.live();
  assert.deepEqual([worker.project, worker.runtime, worker.state, worker.provider], ['grove', 'codex', 'finished', 'openai']);
  assert.deepEqual(told(worker), [
    'bash tests-passed test',
    'bash failed',
    'edit ok create',
    'bash start',
    'bash ok search',
    'eval ok',
    'finished',
  ]);
  assert.deepEqual([worker.model, worker.usage], ['gpt-6-astra', { input: 90, output: 9, cached: 60 }]);
  const frames = await p.replayed(rollout(1));
  assert.deepEqual(told(frames.findLast(({ workers }) => workers.length).workers[0]), told(worker));
  assert.doesNotMatch(JSON.stringify([worker, frames]), /PRIVATE/);
});

test('Codex: a parent waits for the threads it names, and a long command is a job', async (t) => {
  const p = place(t, 'codex');
  const spawned = (n) => ({ source: { subagent: { thread_spawn: { parent_thread_id: thread(1), agent_nickname: `Kid${n}` } } } });
  p.write(rollout(1), [
    meta(1),
    event('task_started'),
    context,
    ask('s', 'spawn_agent', { message: 'PRIVATE' }),
    output('s', JSON.stringify({ agent_id: thread(2) })),
    ask('a', 'exec_command', { cmd: 'make' }),
    output('a', 'Wall time: 1 seconds\nProcess running with session ID 7\nOutput:\n'),
    ask('p', 'write_stdin', { session_id: 7, chars: '' }),
    output('p', 'Wall time: 1 seconds\nProcess exited with code 0\nOutput:\n'),
    event('exec_command_end', { call_id: 'a', exit_code: 0, status: 'completed', command: ['bash', '-lc', 'make'] }),
    ask('w', 'wait_agent', { targets: [thread(2)] }),
  ]);
  for (const n of [2, 3]) p.write(rollout(n), [meta(n, spawned(n)), event('task_started'), context]);
  const workers = p.live(),
    parent = workers.find((w) => w.id === p.id(rollout(1)));
  assert.deepEqual([parent.state, parent.waitingFor], ['waiting', [p.id(rollout(2))]]);
  assert.deepEqual(told(parent), ['task start', 'task ok', 'bash start', 'wait ok', 'bash ok job']);
  const names = workers.filter((w) => w.parent === parent.id).map((w) => w.name);
  assert.deepEqual(names.sort(), ['Kid2', 'Kid3']);
  assert.equal((await p.replayed(rollout(1))).at(-1).workers.length, 3);
  assert.equal((await recordings(p.none, { sources: p.sources })).length, 1);
});

const session = '--grove--/2026-01-02T03-04-05-000Z_one.jsonl';
const opens = { type: 'session', version: 3, id: 'one', cwd };
const says = (message) => ({ type: 'message', message });
const asks = (calls, more) => says({
  role: 'assistant', provider: 'fireworks', model: 'auto', responseModel: 'deepseek-v4p1-flash', stopReason: calls.length ? 'toolUse' : 'stop',
  usage: { input: 10, output: 2, cacheRead: 5, cacheWrite: 1 }, ...more,
  content: calls.map(([id, name, args]) => ({ type: 'toolCall', id, name, arguments: args })),
});
const gives = (toolCallId, toolName, text, more) =>
  says({ role: 'toolResult', toolCallId, toolName, content: [{ type: 'text', text }], isError: false, ...more });
const asked = says({ role: 'user', content: 'PRIVATE prompt' });

test('Pi: files, exit codes, models and usage are restated from its own records', async (t) => {
  const p = place(t, 'pi');
  p.write(session, [
    opens,
    { type: 'model_change', provider: 'fireworks', modelId: 'auto' },
    says({ role: 'system', content: 'PRIVATE' }),
    asked,
    asks([['a', 'write', { path: '/srv/PRIVATE/a.js', content: 'PRIVATE' }], ['b', 'edit', { path: 'src/b.js', edits: [] }]]),
    gives('a', 'write', 'Successfully wrote to /srv/PRIVATE/a.js'),
    gives('b', 'edit', 'Successfully replaced 1 block(s) in src/b.js.', { details: { diff: 'PRIVATE', patch: 'PRIVATE', firstChangedLine: 1 } }),
    asks([['c', 'bash', { command: 'npm test' }]]),
    gives('c', 'bash', '# pass 1\n# fail 1\n\nCommand exited with code 1', { isError: true }),
    asks([['d', 'bash', { command: 'npm test' }]]),
    gives('d', 'bash', '# pass 2\n# fail 0'),
    asks([['e', 'bash', { command: 'sleep 9' }]]),
    gives('e', 'bash', 'Command timed out after 1 seconds', { isError: true, details: {} }),
    asks([['f', 'bash', { command: 'sleep 9' }], ['g', 'ls', { path: '/srv' }], ['h', 'edit', { path: '/srv/no.js', edits: [] }]]),
    gives('f', 'bash', 'Command aborted', { isError: true, details: {} }),
    gives('g', 'ls', 'PRIVATE'),
    gives('h', 'edit', 'Could not find the exact text', { isError: true, details: {} }),
    { type: 'compaction', summary: 'PRIVATE', usage: { input: 100, output: 7 } },
    { type: 'usage', kind: 'cache_warm', usage: { input: 0, output: 0, cacheRead: 50 } },
    asks([]),
  ]);
  const [worker] = p.live();
  assert.deepEqual([worker.project, worker.runtime, worker.role, worker.state], ['grove', 'pi', 'lead', 'finished']);
  assert.deepEqual(told(worker), [
    'write ok edit', 'edit ok edit', 'bash failed test', 'bash tests-passed test', 'bash failed', 'bash unknown',
    'glob ok search', 'edit failed', 'ok compact', 'finished',
  ]);
  assert.deepEqual(worker.edits.map(({ name }) => name), ['a.js', 'b.js']);
  assert.deepEqual([worker.model, worker.provider], ['deepseek-v4p1-flash', 'deepseek']);
  // Six replies, the summary and the warmed cache.
  assert.deepEqual(worker.usage, { input: 246, output: 19, cached: 80 });
  const frames = await p.replayed(session);
  assert.deepEqual(told(frames.findLast(({ workers }) => workers.length).workers[0]), told(worker));
  assert.doesNotMatch(JSON.stringify([worker, sharedWorker(worker), frames]), /PRIVATE/);
  const [found] = await recordings(p.none, { sources: p.sources });
  assert.deepEqual([found.id, found.runtime], [p.id(session), 'pi']);
});

test('Pi: a call without a result is still at work, wherever the log is kept', (t) => {
  const p = place(t, 'pi');
  p.write('flat.jsonl', [opens, asked, asks([['a', 'read', { path: '/srv/a' }]])]);
  p.write('--grove--/one/deeper.jsonl', [opens, asked]);
  p.write('--grove--/other.jsonl', [{ type: 'note' }, asked]);
  const workers = p.live();
  assert.deepEqual(workers.map(({ id, state, tool }) => [id, state, tool]), [[p.id('flat.jsonl'), 'reading', 'read']]);
});

test('Pi: a long log is taken up near its end and keeps its project', (t) => {
  const p = place(t, 'pi');
  const image = { content: [{ type: 'image', data: 'x'.repeat(5 << 20) }] };
  p.write(session, [
    opens, asked, asks([['a', 'read', { path: 'a.png' }]]), gives('a', 'read', '', image),
    asks([['b', 'edit', { path: 'b.js', edits: [] }]]), gives('b', 'edit', 'ok', { details: { diff: 'd' } }),
    asks([['c', 'bash', { command: 'make' }]]),
  ]);
  const [worker] = p.live();
  assert.deepEqual([worker.project, worker.state, worker.usage.partial], ['grove', 'running', true]);
  assert.deepEqual(worker.edits.map(({ name }) => name), ['b.js']);
});

test('Pi: a result keeps its own size and duration, apart from models its tool asked', (t) => {
  const p = place(t, 'pi');
  p.write(session, [opens]);
  const translate = p.sources[0].open(join(p.sources[0].root, session)).translator();
  const usage = { input: 900, output: 800 };
  const records = [opens, asks([['a', 'consult', { q: 1 }]]), gives('a', 'consult', 'short', { durationMs: 1200, usage })]
    .flatMap((row, i) => translate({ ...row, timestamp: new Date(i * 1000).toISOString() }));
  const actions = new Actions(),
    [action] = records.map((record) => actions.push(record)).filter(Boolean);
  assert.deepEqual(action, { input: { texts: [{ q: 1 }] }, output: { texts: ['short'] }, elapsedMs: 1200 });
  assert.deepEqual(records.filter(({ type }) => type === 'usage').map((record) => record.usage), [usage]);
});

test('reported counts travel with individual tool results, not with the whole turn', t => {
  for (const runtime of ['claude', 'codex']) {
    const p = place(t, runtime);
    const claude = runtime === 'claude';
    const file = claude ? lead : rollout(1);
    const result = claude ? back('x', 'abridged') : output('x', 'abridged');
    const block = claude ? result.message.content[0] : result.payload;
    block.output_tokens = 817;
    p.write(file, claude ? [prompt] : [meta(1), context]);
    const source = p.sources[0];
    const translate = source.open(join(source.root, file)).translator();
    const rows = claude
      ? [prompt, reply([use('x', 'Read', { file_path: '/srv/a' })]), result]
      : [meta(1), context, ask('x', 'exec_command', { cmd: 'pwd' }), result];
    const receipt = rows.flatMap(row => translate({ ...row, timestamp: new Date().toISOString() }))
      .find(r => r.message?.role === 'toolResult');
    assert.deepEqual(resultPayload(receipt.message), { count: 817 });
  }
});

test('receipts count the whole request, and tell a duration only where the runtime logged one', (t) => {
  const finished = (p, file, rows) => {
    const source = p.sources[0],
      actions = new Actions(),
      translate = source.open(join(source.root, file)).translator();
    return rows
      .flatMap((row, i) => translate({ ...row, timestamp: new Date(i * 1000).toISOString() }))
      .map((record) => actions.push(record))
      .filter(Boolean)
      .map(({ input, output, elapsedMs }) => [input?.texts[0], output.texts.join('|'), elapsedMs]);
  };
  const claude = place(t, 'claude');
  claude.write(lead, [prompt]);
  const edit = { file_path: '/srv/a', old_string: 'x', new_string: 'y' },
    make = { command: 'make', description: 'Build' };
  const notice = '<task-notification>\n<task-id>job1</task-id>\n<status>completed</status>';
  assert.deepEqual(
    finished(claude, lead, [
      prompt,
      reply([use('a', 'Edit', edit), use('b', 'WebSearch', { query: 'q' })], { id: 'r' }),
      back('a', 'edited', { filePath: '/srv/a' }),
      back('b', 'found', { durationSeconds: 1.5 }),
      reply([use('c', 'Bash', make)]),
      back('c', 'moved', { backgroundTaskId: 'job1' }),
      reply([{ type: 'text', text: 'ok' }], { stop: 'end_turn' }),
      { type: 'queue-operation', operation: 'enqueue', content: notice },
    ]),
    [
      [edit, 'edited', undefined],
      [{ query: 'q' }, 'found', 1500],
      [make, `moved|${notice}`, 2000],
    ],
  );

  const codex = place(t, 'codex');
  codex.write(rollout(1), [meta(1), context]);
  const patch = { type: 'response_item', payload: { type: 'custom_tool_call', call_id: 'p', name: 'apply_patch', input: '*** Begin Patch' } };
  const done = 'Exit code: 0\nWall time: 0.2 seconds\nOutput:\nSuccess.',
    running = 'Wall time: 1.5 seconds\nProcess running with session ID 7\nOutput:\n',
    polled = 'Wall time: 3 seconds\nProcess exited with code 0\nOutput:\nbuilt';
  const child = JSON.stringify({ agent_id: thread(2) });
  assert.deepEqual(
    finished(codex, rollout(1), [
      meta(1),
      event('task_started'),
      patch,
      output('p', done),
      ask('a', 'exec_command', { cmd: 'make', yield_time_ms: 1500 }),
      output('a', running),
      ask('w', 'write_stdin', { session_id: 7, chars: '' }),
      output('w', polled),
      ask('s', 'spawn_agent', { message: 'go' }),
      output('s', child),
    ]),
    [
      ['*** Begin Patch', done, 200],
      ['{"session_id":7,"chars":""}', polled, 3000],
      // The poll returned the output; the command itself still began and ended.
      ['{"cmd":"make","yield_time_ms":1500}', running, 3500],
      ['{"message":"go"}', child, undefined],
    ],
  );
});

test('results are told once, only when logged after the office opened', async (t) => {
  const p = place(t, 'claude');
  const until = async (n) => {
    for (let i = 0; i < 60 && p.results.length < n; i++) await new Promise((done) => setTimeout(done, 50));
    await new Promise((done) => setTimeout(done, 150));
    assert.equal(p.results.length, n);
  };
  const now = (row) => ({ timestamp: new Date(Date.now() + 1).toISOString(), ...row });
  const request = (id) => reply([use(id, 'Read', { file_path: '/srv/a' })]);
  p.write(lead, [prompt, request('a'), back('a', 'old')]);
  p.live();
  p.append(lead, [request('b'), back('b', 'fresh')]);
  await until(1);
  const [id, record] = p.results[0];
  assert.deepEqual([id, record.message.toolName, record.message.content], [p.id(lead), 'read', [{ type: 'text', text: 'fresh' }]]);
  // A new file may begin with older history. Rewriting one tells nothing.
  p.write(kid, [prompt, request('c'), back('c', 'history'), now(request('d')), now(back('d', 'new'))]);
  await until(2);
  assert.equal(p.results[1][1].message.content[0].text, 'new');
  p.write(kid, [prompt, now(request('e')), now(back('e', 'rewritten'))]);
  await until(2);
});
