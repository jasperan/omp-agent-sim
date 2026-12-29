import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createJournal } from '../server/journal.mjs';
import { claudeLogs } from '../server/claude-log.mjs';
import { codexLogs } from '../server/codex-log.mjs';
import { idFor, watchOffice } from '../server/watcher.mjs';

const start = Date.now() - 600_000;
const stamp = (s) => new Date(start + s * 1000).toISOString();
const lines = (rows) => rows.map((row) => JSON.stringify(row) + '\n').join('');
const row = (s, value) => ({ timestamp: stamp(s), ...value });
const said = (s, message) => row(s, { type: 'message', message });
const user = (s) => said(s, { role: 'user', content: 'SECRET prompt' });
const call = (id, name, args = {}) => ({ type: 'toolCall', id, name, arguments: args });
const asks = (s, calls, extra) => said(s, { role: 'assistant', stopReason: 'toolUse', content: calls, ...extra });
const ends = (s, extra) => said(s, { role: 'assistant', stopReason: 'stop', content: [], ...extra });
const custom = (s, customType, data) => row(s, { type: 'custom', customType, data });
const begins = (s, toolCallId, toolName, args) => custom(s, 'tool_execution_start', { toolCallId, toolName, args });
const answers = (s, toolCallId, toolName, extra, text = 'SECRET output') =>
  said(s, { role: 'toolResult', toolCallId, toolName, isError: false, content: [{ type: 'text', text }], ...extra });
const without = (event, ...keys) => Object.fromEntries(Object.entries(event).filter(([key]) => !keys.includes(key)));

// A sessions directory, and offices opened on it one after another.
function studio(t) {
  const base = mkdtempSync(join(tmpdir(), 'journal-')),
    root = join(base, 'sessions'),
    before = process.env.AFTER_HOURS_DATA;
  process.env.AFTER_HOURS_DATA = join(base, 'data');
  const open = new Set();
  t.after(() => {
    for (const close of open) close();
    if (before === undefined) delete process.env.AFTER_HOURS_DATA;
    else process.env.AFTER_HOURS_DATA = before;
    rmSync(base, { recursive: true, force: true });
  });
  return {
    base,
    root,
    log(path, ...rows) {
      const file = join(root, 'grove', path);
      mkdirSync(dirname(file), { recursive: true });
      appendFileSync(file, lines(rows));
      return file;
    },
    office({ sources, ...options } = {}) {
      let shown;
      const journal = createJournal(root, options);
      const watcher = watchOffice(root, (json) => (shown = json), undefined, undefined, { sources, journal });
      const close = () => {
        watcher.stop();
        journal.stop();
        open.delete(close);
      };
      open.add(close);
      return { journal, close, refresh: watcher.refresh, read: (from) => JSON.parse(journal.read(from)), get shown() { return shown; } };
    },
  };
}

test('old receipts gain a runtime or category only from a matching event, without counting it twice', (t) => {
  const { office } = studio(t);
  const old = [{ v: 1, id: 'reply', kind: 'usage', at: start, input: 80 },
    { v: 1, id: 'receipt', kind: 'shorten', ref: 'ref', at: start, saved: 18 },
    { v: 1, id: 'unknown', kind: 'usage', at: start, input: 5 }];
  const first = office({ durable: true });
  first.journal.add(old);
  first.close();
  const second = office({ durable: true }), before = second.read().cursor;
  second.journal.add([{ ...old[0], runtime: 'omp', cacheWrite: 9 }, { ...old[1], category: 'test' }]);
  const after = second.read(before);
  assert.equal(after.full, true);
  assert.deepEqual(after.events, [{ ...old[0], runtime: 'omp', cacheWrite: 9 }, { ...old[1], category: 'test' }, old[2]]);
  second.close();
  assert.deepEqual(office({ durable: true }).read().events, after.events);
});

test('one task becomes one list of confirmed events, without anything it said', (t) => {
  const { log, office } = studio(t);
  const file = log('lead.jsonl',
    row(0, { type: 'session', id: 'one', cwd: '/SECRET/grove' }),
    row(0, { type: 'model_change', model: 'anthropic/claude-opus-5' }),
    user(1),
    asks(2, [call('a', 'read', { path: 'src/SECRET.js:1-9', i: 'why' }), call('b', 'bash', { command: 'npm test' })],
      { usage: { input: 10, output: 5, cacheRead: 100, cacheWrite: 1, cost: { total: 0.25 } } }),
    begins(3, 'a', 'read'),
    begins(3, 'b', 'bash'),
    answers(4, 'a', 'read', { details: { meta: { source: { type: 'path', value: '/SECRET/grove/src/SECRET.js' } } } }),
    answers(8, 'b', 'bash', { isError: true, details: { exitCode: 1 } }, 'SECRET\n# pass 1\n# fail 2'),
    asks(9, [call('c', 'bash', { command: 'npm test' }), call('d', 'edit', { SECRET: 1 })]),
    begins(9, 'c', 'bash'),
    answers(10, 'd', 'edit', { details: { path: 'src/SECRET.js', op: 'update', diff: '+SECRET' } }),
    answers(11, 'c', 'bash', { details: { exitCode: 0 } }, '# pass 3\n# fail 0'),
    ends(12));
  const { events } = office().read();
  assert.deepEqual(events.map(({ kind, tool, outcome, artifact, cue }) => [kind, tool, outcome, artifact, cue].join(' ').trim()), [
    'usage', 'start read', 'start bash   testing', 'result read ok read', 'result bash failed test test-failed',
    'start bash   testing', 'result edit ok edit edit', 'result bash tests-passed test retry-ok', 'finish  finished',
  ]);
  const [usage, , firstStart, read, failed, , edit, passed, finish] = events;
  assert.deepEqual(without(usage, 'id', 'scope', 'task'), { v: 1, at: start + 2000, worker: idFor(file), project: 'grove',
    model: 'claude-opus-5', role: 'lead', kind: 'usage', input: 111, output: 5, cache: 100, cacheWrite: 1, runtime: 'omp', cost: 0.25 });
  assert.deepEqual(read.files, edit.files, 'a file read and then edited is one file');
  assert.equal(failed.key, passed.key);
  assert.equal(firstStart.key, failed.key);
  assert.notEqual(read.key, failed.key);
  assert.equal(failed.durationMs, 5000);
  assert.equal(finish.durationMs, 11_000);
  assert.equal(new Set(events.map((e) => e.task)).size, 1);
  assert.equal(new Set(events.map((e) => e.id)).size, events.length);
  assert.doesNotMatch(JSON.stringify(events), /SECRET|npm|src|why/);
});

test('a task lasts until it finishes, steering included, and the next one is another', (t) => {
  const { log, office } = studio(t);
  log('lead.jsonl', row(0, { type: 'session', id: 'one', cwd: '/grove' }), user(1), asks(2, [call('a', 'bash', { command: 'ls' })]),
    user(3), ends(4), user(5), asks(6, [call('b', 'bash', { command: 'ls' })]), answers(7, 'b', 'bash'),
    custom(8, 'session_exit', {}));
  const { events } = office().read();
  assert.deepEqual(events.map(({ kind, outcome }) => `${kind} ${outcome}`), ['finish finished', 'result ok', 'finish stopped']);
  assert.notEqual(events[0].task, events[1].task);
  assert.equal(events[1].task, events[2].task);
});

test('by default nothing is written, and the journal ends with the office', (t) => {
  const { log, office, base } = studio(t);
  log('lead.jsonl', row(0, { type: 'session', id: 'one' }), user(1), ends(2));
  const first = office();
  assert.equal(first.read().durable, false);
  assert.equal(first.read().events.length, 1);
  first.close();
  assert.ok(!existsSync(join(base, 'data')) || !readdirSync(join(base, 'data')).some((name) => name.includes('journal')));
});

test('a kept journal survives restarts, repeats nothing and takes in what happened meanwhile', (t) => {
  const { log, office, base } = studio(t);
  const file = log('lead.jsonl', row(0, { type: 'session', id: 'one', cwd: '/grove' }), user(1), ends(2));
  const first = office({ durable: true });
  const [known] = first.read().events;
  first.close();
  const [name] = readdirSync(join(base, 'data')).filter((name) => name.endsWith('-journal.jsonl')),
    store = join(base, 'data', name);
  assert.equal(statSync(store).mode & 0o777, 0o600);

  // An earlier office last wrote two hours ago. This work ended an hour ago.
  const hour = 3600_000;
  appendFileSync(store, '{"v":1,"id":"cut sho');
  utimesSync(store, new Date(start - 2 * hour), new Date(start - 2 * hour));
  log('lead.jsonl', user(3), ends(4));
  utimesSync(file, new Date(start - hour), new Date(start - hour));
  const next = office({ durable: true }),
    { events, partial } = next.read();
  assert.equal(events.length, 2);
  assert.deepEqual(events[0], known);
  assert.equal(partial, true, 'a damaged line is reported');
  next.close();
  assert.ok(readFileSync(store, 'utf8').trim().split('\n').every((line) => JSON.parse(line)), 'and is repaired');
});

test('a background Bash result keeps its original category, and a shell read-back debits the same receipt', (t) => {
  const { log, office } = studio(t);
  log('lead.jsonl', row(0, { type: 'session', id: 'one', cwd: '/grove' }), user(1),
    asks(2, [call('a', 'bash', { command: 'npm test' })]),
    answers(3, 'a', 'bash', { details: { async: { state: 'running' } } }, 'started'),
    asks(4, [call('b', 'read', { path: 'example.js' })]), answers(5, 'b', 'read'),
    custom(6, 'job_result', { toolCallId: 'a', toolName: 'bash', result: { details: { async: { state: 'completed' } },
      content: [{ type: 'text', text: 'summary\nFull output: local://3.log' }] } }),
    custom(7, 'after-hours:vector-reduction', { session: 'one', reduction: 60, saved: 60, callId: 'a', originalChars: 400, originalTokens: 100, savedTokens: 60 }),
    asks(8, [call('c', 'bash', { command: 'cat local://3.log' })]), answers(9, 'c', 'bash', {}, 'twelve chars'));
  const { events } = office().read();
  const receipts = events.filter(e => e.kind === 'shorten' || e.kind === 'recover');
  assert.deepEqual(receipts.map(e => [e.kind, e.tool, e.category, e.output]), [['shorten', 'bash', 'test', 40], ['recover', 'bash', undefined, 3]]);
  assert.equal(receipts[0].ref, receipts[1].ref);
});

test('only a shortened result that arrived is told, and each exact recovery of its original', (t) => {
  const { log, office } = studio(t);
  const cost = { input: 0.002, total: 0.01 };
  const full = (n) => `SECRET\nFull output: local://${n}.log`;
  const saved = (s, callId, data) => custom(s, 'after-hours:vector-reduction',
    { session: 'one', reduction: 50, saved: 60, callId, originalChars: 600, originalTokens: 100, savedTokens: 60, ...data });
  const lead = log('lead.jsonl', row(0, { type: 'session', id: 'one', cwd: '/grove' }), user(1),
    asks(2, [call('a', 'bash', { command: 'build' }), call('b', 'bash', { command: 'lost' }), call('c', 'bash', { command: 'other' })],
      { usage: { input: 10, output: 1, cost } }),
    saved(3, 'a'), answers(4, 'a', 'bash', {}, full(7)),
    saved(5, 'b'), answers(6, 'b', 'bash'), // Oracle shortened it, but the original was delivered.
    answers(7, 'c', 'bash', {}, full(8)), // Shortened by something else
    asks(8, [call('d', 'read', { path: 'local://7.log:1-40' }), call('e', 'read', { path: 'local://8.log' }), call('f', 'read', { path: 'local://7.log' })],
      { usage: { input: 10, output: 1, cost } }),
    answers(9, 'd', 'read', {}, 'twelve chars'), answers(9, 'e', 'read'), answers(9, 'f', 'read', { isError: true }));
  // A teammate shares the lead's local files.
  log('lead/Helper.jsonl', row(1, { type: 'session', id: 'two', cwd: '/grove' }), user(2),
    asks(10, [call('a', 'read', { path: 'local://7.log:raw' })]), answers(11, 'a', 'read', {}, 'four'));
  const { events } = office().read();
  const shorten = events.filter((e) => e.kind === 'shorten'), recover = events.filter((e) => e.kind === 'recover');
  assert.equal(shorten.length, 1);
  const [{ ref, key, task, ...told }] = shorten;
  const result = events.find((e) => e.kind === 'result' && e.at === told.at);
  assert.deepEqual([told.saved, told.input, told.output, told.tool, told.at], [60, 100, 40, 'bash', start + 4000]);
  assert.equal(told.category, 'shell');
  const [before, after] = events.filter((e) => e.kind === 'usage');
  assert.deepEqual([before.avoided, told.avoided, after.avoided.toFixed(6)], [undefined, undefined, '0.012000'], 'told with the reply that saved it');
  assert.deepEqual([key, task], [result.key, result.task]);
  assert.deepEqual(recover.map((e) => [e.worker === idFor(lead), e.ref, e.output]), [[true, ref, 2], [false, ref, 1]]);
  assert.doesNotMatch(JSON.stringify(events), /SECRET|local:/);
});

test('delegation, waiting and mail name the workers involved', (t) => {
  const { log, office } = studio(t);
  const sent = { op: 'send', from: 'Main', receipts: [{ to: 'Helper', outcome: 'injected' }, { to: 'Gone', outcome: 'failed' }] };
  const lead = log('lead.jsonl', row(0, { type: 'session', id: 'one', cwd: '/grove' }), user(1),
    asks(2, [call('a', 'task'), call('m', 'write', { path: 'agent://Helper', content: 'SECRET' })]), begins(3, 'a', 'task'),
    answers(4, 'a', 'task', { details: { async: { state: 'running', type: 'task', jobIds: ['Helper'] } } }),
    answers(5, 'm', 'write', { details: { message: sent } }),
    ends(6));
  const child = log('lead/Helper.jsonl', row(3, { type: 'session', id: 'two', cwd: '/grove' }), user(4), asks(5, [call('a', 'bash', { command: 'ls' })]), begins(5, 'a', 'bash'));
  const desk = office();
  desk.refresh();
  const { events } = desk.read(),
    of = (kind) => events.filter((e) => e.kind === kind);
  assert.deepEqual(of('result').filter((e) => e.cue === 'delegate').map((e) => [e.tool, e.outcome]), [['task', 'ok']]);
  assert.deepEqual(of('mail').map((e) => [e.worker, e.target, e.at]), [[idFor(lead), idFor(child), start + 5000]]);
  assert.deepEqual(of('wait').map((e) => [e.worker, e.target, e.at]), [[idFor(lead), idFor(child), start + 6000]]);
  assert.equal(events.find((e) => e.worker === idFor(child)).parent, idFor(lead));
});

test('a cursor returns only what is new, and one from another office returns everything', async (t) => {
  const { log, office } = studio(t);
  log('lead.jsonl', row(0, { type: 'session', id: 'one' }), user(1), ends(2));
  const desk = office(),
    { cursor, full } = desk.read();
  assert.equal(full, true);
  assert.deepEqual(desk.read(cursor).events, []);
  log('lead.jsonl', user(3), ends(4));
  while (desk.journal.cursor === cursor) await new Promise((done) => setTimeout(done, 20));
  const more = desk.read(cursor);
  assert.deepEqual([more.full, more.events.map((e) => e.at)], [false, [start + 4000]]);
  assert.equal(office().read(cursor).full, true);
});

test('the oldest events give way, and the gap is reported', () => {
  const journal = createJournal('/nowhere', { keep: 10 });
  const at = Date.now() - 1000;
  journal.add([{ id: 'ancient', at: at - 31 * 86_400_000, kind: 'usage' }]);
  journal.add(Array.from({ length: 10 }, (_, i) => ({ id: `${i}`, at: at + i, kind: 'usage' })));
  let page = JSON.parse(journal.read());
  assert.deepEqual([page.events.length, page.partial], [10, false]);
  journal.add([{ id: 'late', at: at - 1, kind: 'usage' }, { id: 'new', at: at + 10, kind: 'usage' }]);
  page = JSON.parse(journal.read());
  assert.deepEqual([page.events[0].id, page.events.at(-1).id, page.events.length, page.partial], ['1', 'new', 10, true]);
});

test('history copied from another session is not counted again', (t) => {
  const { log, office } = studio(t);
  const usage = { input: 10, output: 5 };
  log('fork.jsonl', row(5, { type: 'session', id: 'two' }), user(1), ends(2, { usage }), user(6), ends(7, { usage }));
  assert.deepEqual(office().read().events.map(({ kind, at }) => [kind, at]), [['usage', start + 7000], ['finish', start + 7000]]);
});

test('Claude Code and Codex logs give the same events, and running totals become replies', (t) => {
  const { base, office } = studio(t);
  const claude = join(base, 'claude'), codex = join(base, 'codex'), thread = '00000000-0000-4000-8000-000000000001';
  mkdirSync(join(claude, 'grove'), { recursive: true });
  mkdirSync(codex);
  const reply = (s, content, extra) => row(s, { type: 'assistant', cwd: '/grove', message: { id: `m${s}`, model: 'claude-opus-5', content, usage: { input_tokens: 3, output_tokens: 2, cache_read_input_tokens: 7 }, ...extra } });
  writeFileSync(join(claude, 'grove', 'one.jsonl'), lines([
    row(1, { type: 'user', cwd: '/grove', message: { content: 'SECRET' } }),
    reply(2, [{ type: 'tool_use', id: 'a', name: 'Read', input: { file_path: '/grove/a.js' } }]),
    row(3, { type: 'user', cwd: '/grove', message: { content: [{ type: 'tool_result', tool_use_id: 'a', content: 'SECRET' }] } }),
    reply(4, [], { stop_reason: 'end_turn' }),
  ]));
  const event = (s, payload) => row(s, { type: 'event_msg', payload });
  const total = (s, input, cached, output) => event(s, { type: 'token_count', info: { total_token_usage: { input_tokens: input, cached_input_tokens: cached, output_tokens: output } } });
  writeFileSync(join(codex, `rollout-${thread}.jsonl`), lines([
    row(0, { type: 'session_meta', payload: { cwd: '/grove' } }),
    event(1, { type: 'task_started' }),
    row(2, { type: 'response_item', payload: { type: 'function_call', name: 'exec_command', call_id: 'a', arguments: '{"cmd":"make SECRET"}' } }),
    row(3, { type: 'response_item', payload: { type: 'function_call_output', call_id: 'a', output: 'Process exited with code 2\nWall time: 1.5 seconds\nOutput:\nSECRET' } }),
    total(3, 100, 40, 9), total(4, 100, 40, 9), total(5, 250, 140, 20),
    event(6, { type: 'task_complete' }),
  ]));
  const { events } = office({ sources: [claudeLogs(claude), codexLogs(codex)] }).read();
  const lead = events.find((e) => e.tool === 'read').worker;
  const mine = events.filter((e) => e.worker === lead), other = events.filter((e) => e.worker !== lead);
  assert.deepEqual(mine.map((e) => e.kind), ['usage', 'result', 'usage', 'finish']);
  assert.deepEqual([mine[0].input, mine[0].cache, mine[0].output], [10, 7, 2]);
  assert.equal(mine[0].runtime, 'claude');
  assert.ok(other.filter(e => e.kind === 'usage').every(e => e.runtime === 'codex'));
  assert.equal(mine[1].files.length, 1);
  assert.equal(mine[1].key, undefined, 'the log translator gave only part of the arguments');
  assert.deepEqual(other.filter((e) => e.kind === 'usage').map((e) => [e.input, e.cache, e.output]), [[100, 40, 9], [150, 100, 11]]);
  const command = other.find((e) => e.kind === 'result');
  assert.deepEqual([command.tool, command.outcome, command.durationMs, typeof command.key], ['bash', 'failed', 1500, 'string']);
  assert.equal(mine[1].scope, command.scope, 'one checkout, whatever the runtime');
  assert.doesNotMatch(JSON.stringify(events), /SECRET|grove\//);
});

test('the server gives the journal and the vault to its own page alone', { timeout: 20_000 }, async (t) => {
  const { base, log } = studio(t);
  log('lead.jsonl', row(0, { type: 'session', id: 'one', cwd: '/grove' }), user(1), ends(2));
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  await once(probe, 'close');
  const { AFTER_HOURS_CONTROL, AFTER_HOURS_JOURNAL, AFTER_HOURS_REPORTS, AFTER_HOURS_RUNTIMES, ...env } = process.env;
  const server = spawn(process.execPath, [new URL('../server.mjs', import.meta.url).pathname], {
    env: { ...env, HOME: base, OMP_SESSIONS_DIR: join(base, 'sessions'), OMP_AGENT_SIM_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  t.after(() => server.kill());
  await Promise.race([once(server.stdout, 'data'), once(server, 'exit').then(() => assert.fail('the server did not start'))]);
  const origin = `http://127.0.0.1:${port}`,
    page = { referer: `${origin}/`, 'sec-fetch-site': 'same-origin' };
  const get = (headers, query = '') => fetch(`${origin}/journal${query}`, { headers });
  for (const headers of [{}, { ...page, 'x-forwarded-for': '10.0.0.1' }, { ...page, forwarded: 'for=10.0.0.1' }, { ...page, 'sec-fetch-site': 'cross-site' }])
    assert.equal((await get(headers)).status, 403);
  let reply, body;
  do {
    reply = await get(page);
    body = await reply.json();
  } while (!body.events.length);
  assert.deepEqual([reply.status, body.durable, body.events.length], [200, false, 1]);
  assert.equal((await get({ ...page, 'if-none-match': reply.headers.get('etag') }, `?since=${body.cursor}`)).status, 304);

  const post = async (headers, sent = '{}') =>
    (await fetch(`${origin}/vault`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: sent })).status;
  const own = { ...page, origin, 'x-after-hours': '1' };
  assert.equal(await post({ ...own, 'x-after-hours': '' }), 403);
  assert.equal(await post({ ...own, 'x-forwarded-host': 'office.example' }), 403);
  assert.equal(await post({ ...own, origin: 'http://elsewhere.example' }), 403);
  assert.equal(await post({ ...own, 'content-type': 'text/plain' }), 415);
  assert.equal(await post(own, 'not json'), 400);
  assert.equal(await post(own, `"${'x'.repeat(4 << 20)}"`), 413);
  // The office stays open even if the vault has nothing to answer with.
  assert.notEqual(await post(own, '{"action":"no such thing"}'), 200);
  assert.equal((await get(page)).status, 200);
});
