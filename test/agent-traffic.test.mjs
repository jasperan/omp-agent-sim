import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createJournal } from '../server/journal.mjs';
import { identity, watchOffice } from '../server/watcher.mjs';

const hex = /^[0-9a-f]{16}$/;
const sqlplus = (sql, guard = 'whenever sqlerror exit failure\n') =>
  `sqlplus -s SECRET_USER/SECRET_PASS@SECRET_HOST/SECRET_DB <<'SQL'\n${guard}${sql}\nSQL`;

// An office following one session. Records are stamped a second apart, ending about now.
function office(t, { start = Date.now() - 100_000, header = {}, ...options } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'office-traffic-')),
    file = join(root, 'grove', 'one.jsonl'),
    rows = [],
    snapshots = [];
  let now = start,
    watcher;
  mkdirSync(dirname(file));
  t.after(() => {
    watcher?.stop();
    rmSync(root, { recursive: true, force: true });
  });
  const stamp = (record) => JSON.stringify({ timestamp: new Date((now += 1000)).toISOString(), ...record }) + '\n';
  const self = {
    root,
    file,
    rows,
    snapshots,
    log(...records) {
      appendFileSync(file, records.map(stamp).join(''));
      return now;
    },
    open(more) {
      watcher?.stop();
      watcher = watchOffice(root, (json) => snapshots.push(json), undefined, options.onResult, {
        traffic: (row) => rows.push(row),
        ...options,
        ...more,
      });
      return watcher;
    },
    settle: () => new Promise((resolve) => setTimeout(resolve, 200)),
    // The latest row of each operation, oldest operation first.
    get latest() {
      return [...new Map(rows.map((row) => [row.id, row])).values()];
    },
  };
  self.log({ type: 'session', id: 'one', cwd: root, ...header }, { type: 'message', message: { role: 'user', content: 'go' } });
  return self;
}
const custom = (customType, data) => ({ type: 'custom', customType, data });
const calls = (...list) => ({
  type: 'message',
  message: {
    role: 'assistant',
    stopReason: 'toolUse',
    content: list.map(([id, args, name = 'bash']) => ({ type: 'toolCall', id, name, arguments: args })),
  },
});
const begin = (toolCallId, args, toolName = 'bash') => custom('tool_execution_start', { toolCallId, toolName, args });
const result = (toolCallId, text, details = { exitCode: 0 }, more) => ({
  type: 'message',
  message: { role: 'toolResult', toolName: 'bash', toolCallId, isError: false, content: [{ type: 'text', text }], details, ...more },
});
const plugin = (id, action, phase, more) => custom('after-hours:oracledb', { id, action, phase, ...more });
const cut = (body, file = '1') => `${body}\nFull output: local://${file}.log`;
const reduction = (callId, more) =>
  custom('after-hours:vector-reduction', { session: 'one', reduction: 50, saved: 60, callId, originalChars: 400, originalTokens: 100, savedTokens: 60, ...more });

test('a query is traced from its start to its result by sizes and traits, without any of its text', (t) => {
  const o = office(t);
  const sql = `select /* join */ SECRET_COL, count(*) from SECRET_TABLE where SECRET_COL = 'order by' group by SECRET_COL;`;
  const command = sqlplus(sql);
  const at = o.log(calls(['SECRET_CALL', { command }]), begin('SECRET_CALL', { command }));
  const text = 'SECRET_VALUE\n\n1,204 rows selected.\n';
  const ended = o.log(result('SECRET_CALL', text));
  o.open();
  const [running, done] = o.rows;
  assert.match(running.id, hex);
  assert.deepEqual(running, {
    id: running.id, worker: identity(o.root, o.file).id, path: 'dsn', action: 'query', client: 'sqlplus', tool: 'bash',
    phase: 'running', at, startedAt: at, statements: 1, sqlChars: sql.length - 1, traits: ['where', 'aggregate', 'group'],
  });
  assert.deepEqual(done, { ...running, phase: 'success', at: ended, responseChars: text.length, rows: 1204 });
  assert.equal(o.rows.length, 2);
  assert.doesNotMatch(JSON.stringify(o.rows), /SECRET|local:|sqlplus -s/);
});

test('rows are told only if the client counted those of every query', (t) => {
  const o = office(t);
  const two = sqlplus('select 1 from dual;\nselect 2 from dual;');
  for (const [id, text] of [['a', 'no rows selected\n1 row selected.'], ['b', '7 rows selected.']])
    o.log(calls([id, { command: two }]), begin(id, { command: two }), result(id, text));
  o.open();
  assert.deepEqual(o.latest.map(({ rows, statements }) => [rows, statements]), [[1, 2], [undefined, 2]]);
});

test('a failure tells its Oracle code and cause, and an unsettled result stays unknown', (t) => {
  const o = office(t);
  const python = `python3 - <<'PY'\nimport oracledb\nc = oracledb.connect(user='SECRET').cursor()\nc.execute("select id from docs order by vector_distance(v, :q) fetch approx first 5 rows only", q=1)\nPY`;
  const unguarded = `python3 - <<'PY'\nimport oracledb\ntry:\n  oracledb.connect().cursor().execute("select 1 from dual")\nexcept Exception:\n  pass\nPY`;
  for (const [id, command, text, details, more] of [
    ['a', python, 'Traceback:\noracledb.exceptions.DatabaseError: ORA-00942: table "SECRET" does not exist', { exitCode: 1 }],
    ['b', sqlplus('select 1 from dual;'), 'ORA-28002: the password will expire', { timedOut: true }],
    ['c', sqlplus('select 1 from dual;', ''), 'ERROR at line 1:\nORA-01017: SECRET'],
    ['d', unguarded, 'value ORA-00001: SECRET'],
    ['e', sqlplus('select 1 from dual;'), '', { status: 'cancelled' }, { isError: true }],
  ]) o.log(calls([id, { command }]), begin(id, { command }), result(id, text, details, more));
  o.open();
  assert.deepEqual(o.latest.map(({ client, phase, reason, errorCode }) => [client, phase, reason, errorCode]), [
    ['python', 'failed', 'exit', 'ORA-00942'],
    ['sqlplus', 'failed', 'timeout', undefined],
    ['sqlplus', 'failed', 'error', 'ORA-01017'],
    ['python', 'unknown', 'unconfirmed', undefined],
    ['sqlplus', 'unknown', 'cancelled', undefined],
  ]);
  assert.deepEqual(o.latest[0].traits, ['order', 'limit', 'binds', 'vector', 'approximate']);
  assert.doesNotMatch(JSON.stringify(o.rows), /SECRET|docs/);
});

test('every plugin operation is traced, not only the latest eight, and invalid ones are not', (t) => {
  const o = office(t);
  const ids = Array.from({ length: 20 }, (_, i) => i.toString(16).padStart(16, '0'));
  o.log(...ids.map((id) => plugin(id, 'store', 'running', { sql: 'SECRET', rows: 5 })));
  o.log(
    plugin(ids[0], 'query', 'success'), plugin(ids[1], 'store', 'SECRET'), plugin('SECRET', 'store', 'running'),
    plugin('f'.repeat(16), 'SECRET', 'running'), plugin('e'.repeat(16), 'store', 'success'),
  );
  assert.ok(ids.length > 8);
  o.log(...ids.map((id, i) => plugin(id, 'store', i % 2 ? 'failed' : 'success')));
  o.open();
  assert.deepEqual(o.latest.map(({ id, phase }) => [id, phase]), ids.map((id, i) => [id, i % 2 ? 'failed' : 'success']));
  assert.equal(o.rows.length, 40);
  assert.deepEqual(Object.keys(o.rows[39]).sort(), ['action', 'at', 'client', 'id', 'path', 'phase', 'startedAt', 'worker']);
  assert.doesNotMatch(JSON.stringify(o.rows), /SECRET/);
});

test('an operation without an answer turns unknown once, and a late answer still settles it', async (t) => {
  const o = office(t, { start: Date.now() - 60_000 });
  const id = 'a'.repeat(16);
  const at = o.log(plugin(id, 'rerank', 'running'));
  const watcher = o.open();
  watcher.refresh();
  assert.deepEqual(o.rows.map(({ phase, at, reason }) => [phase, at, reason]), [['running', at, undefined], ['unknown', at, 'no-answer']]);
  const ended = o.log(plugin(id, 'rerank', 'success'));
  await o.settle();
  const { reason, ...settled } = o.rows[2];
  assert.equal(reason, undefined);
  assert.deepEqual([settled.phase, settled.at, settled.startedAt, o.rows.length], ['success', ended, at, 3]);
});

test('calls and operations cut off by the end of the session are not left running', (t) => {
  const o = office(t, { start: Date.now() - 10_000 }),
    command = sqlplus('select 1 from dual;');
  o.log(calls(['a', { command }]), begin('a', { command }), plugin('b'.repeat(16), 'embed', 'running'));
  const at = o.log(custom('session_exit', {}));
  o.open().refresh();
  assert.deepEqual(o.latest.map((row) => [row.phase, row.reason, row.at]), [['unknown', 'ended', at], ['unknown', 'ended', at]]);
  assert.equal(o.rows.length, 4);
});

test('a log that goes away or is rewritten leaves nothing running', async (t) => {
  const o = office(t, { start: Date.now() - 10_000 }),
    command = sqlplus('select 1 from dual;');
  o.log(calls(['a', { command }]), begin('a', { command }));
  o.open();
  assert.equal(o.rows.at(-1).phase, 'running');
  writeFileSync(o.file, '');
  o.log({ type: 'session', id: 'one' }, calls(['b', { command }]), begin('b', { command }));
  await o.settle();
  assert.deepEqual(o.latest.map(({ phase, reason }) => [phase, reason]), [['unknown', 'no-answer'], ['running', undefined]]);
  rmSync(o.file);
  await o.settle();
  assert.deepEqual(o.latest.map(({ phase }) => phase), ['unknown', 'unknown']);
});

test('a call awaiting permission is no request until it is allowed', (t) => {
  const command = sqlplus('select 1 from dual;'),
    ask = (toolCallId) => custom('tool_approval_requested', { toolCallId, toolName: 'bash' }),
    answer = (toolCallId, approved) => custom('tool_approval_resolved', { toolCallId, approved });
  const seen = (...records) => {
    const o = office(t);
    o.log(calls(['a', { command }]), ...records);
    o.open().stop();
    return o.rows.map(({ phase, reason }) => reason ?? phase);
  };
  assert.deepEqual(seen(ask('a'), begin('a', { command }), answer('a', false)), []);
  assert.deepEqual(seen(ask('a'), begin('a', { command }), answer('a', true), result('a', '1')), ['running', 'success']);
  assert.deepEqual(seen(begin('a', { command }), ask('a'), answer('a', false)), ['running', 'approval', 'refused']);
  assert.deepEqual(seen(begin('a', { command }), ask('a'), answer('a', true), result('a', '1')), ['running', 'approval', 'running', 'success']);
});

test('a background query is settled by its job', (t) => {
  const o = office(t),
    command = sqlplus('select 1 from dual;');
  o.log(calls(['a', { command }]), begin('a', { command }), result('a', 'started', { async: { state: 'running' }, timeoutSeconds: 900 }));
  o.log(custom('job_result', { toolCallId: 'a', toolName: 'bash', result: { content: [{ type: 'text', text: '12345' }], details: { exitCode: 0, async: { state: 'completed' } } } }));
  o.open();
  assert.deepEqual(o.rows.map(({ phase, responseChars }) => [phase, responseChars]), [['running', undefined], ['success', 5]]);
});

test('savings are told only of the result that was delivered shorter, in either order', (t) => {
  const o = office(t),
    short = cut('x'.repeat(40));
  o.log(calls(['late', { command: 'cd SECRET && npm test | tail -9' }], ['early', { command: 'git log SECRET' }], ['whole', { command: 'ls' }], ['none'], ['tool', {}, 'mcp__SECRET_run']));
  const delivered = o.log(result('late', short));
  const shaped = o.log(reduction('late'));
  o.log(reduction('early', { reduction: null }), result('early', cut('y'.repeat(40), '2')));
  o.log(result('whole', 'the original'), reduction('whole'), reduction('none'));
  o.log(reduction('tool', { originalTokens: undefined }), result('tool', cut('z', '3'), {}, { toolName: 'mcp__SECRET_run' }));
  o.log(reduction('late', { session: 'SECRET' }));
  const journal = createJournal(o.root);
  o.open({ journal });
  const [late, early, whole, none, tool] = o.latest;
  const recent = JSON.parse(o.snapshots.at(-1)).workers[0].oracle;
  assert.deepEqual(recent.map(op => op.savedTokens), [60, 60, undefined, undefined, 60]);
  assert.deepEqual(recent.map(op => op.category), ['test', 'git', undefined, undefined, 'mcp']);
  assert.deepEqual(o.latest.map(row => row.category), ['test', 'git', undefined, undefined, 'mcp']);
  assert.equal(o.latest.length, 5);
  const shortened = JSON.parse(journal.read()).events.filter(({ kind }) => kind === 'shorten');
  assert.deepEqual(late, {
    id: late.id, worker: identity(o.root, o.file).id, path: 'vector', action: 'shape', client: 'plugin', phase: 'success', at: shaped,
    tool: 'bash', category: 'test', originalChars: 400, deliveredChars: short.length, originalTokens: 100, savedTokens: 60, deliveredAt: delivered,
    ref: shortened[0].ref,
  });
  assert.match(late.ref, hex);
  assert.deepEqual([early.phase, early.reason, early.savedTokens, early.ref], ['unknown', 'unconfirmed', 60, shortened[1].ref]);
  for (const row of [whole, none]) assert.deepEqual([row.phase, 'savedTokens' in row, 'originalChars' in row], ['success', false, false]);
  assert.deepEqual([tool.tool, tool.savedTokens, 'originalTokens' in tool], ['mcp', 60, false]);
  assert.doesNotMatch(JSON.stringify(o.rows), /SECRET|local:|"late"|"one"/);
});

test('reads of an original are added to the row of its shortened result', (t) => {
  const o = office(t);
  o.log(calls(['a']), result('a', cut('x')), reduction('a'));
  for (const id of ['b', 'c'])
    o.log(calls([id, { path: 'local://1.log:1-5' }, 'read']), result(id, 'x'.repeat(10), {}, { toolName: 'read' }));
  o.log(calls(['d', { path: 'local://1.log' }, 'read']), result('d', 'x'.repeat(99), {}, { toolName: 'read', isError: true }));
  o.log(calls(['e', { command: 'grep x local://1.log | head' }], ['f', { command: 'grep x local://9.log' }]), result('e', 'x'.repeat(12)), result('f', 'x'.repeat(50)));
  o.open();
  assert.equal(o.latest.length, 1);
  const [{ savedTokens, readBacks, returnedChars, returnedTokens }] = o.latest;
  assert.deepEqual({ savedTokens, readBacks, returnedChars, returnedTokens }, { savedTokens: 60, readBacks: 3, returnedChars: 32, returnedTokens: 9 });
});

test('a shortened result is still shown after the operations of the results beside it', (t) => {
  const o = office(t);
  o.log(calls(['a', { command: 'pytest' }], ['b', { command: 'cat a.py' }]), reduction('a'));
  for (let i = 0; i < 10; i++) {
    const id = i.toString(16).padStart(16, '0');
    o.log(plugin(id, 'store', 'running'), plugin(id, 'store', 'success'));
  }
  o.log(result('a', cut('x')), result('b', cut('y', '2')), reduction('b'));
  o.open();
  const shapes = JSON.parse(o.snapshots.at(-1)).workers[0].oracle.filter(({ path }) => path === 'vector');
  assert.deepEqual(shapes.map(({ category, savedTokens }) => [category, savedTokens]), [['test', 60], ['source', 60]]);
});

test('records copied from another session are not traced again', (t) => {
  const o = office(t, { header: { timestamp: new Date(Date.now() - 50_000).toISOString() } });
  const copied = 'c'.repeat(16);
  o.log(plugin(copied, 'store', 'running'), plugin(copied, 'store', 'success'), calls(['a']), result('a', cut('x')), reduction('a'));
  o.open();
  assert.deepEqual(o.rows, []);
});

test('tracing changes neither the snapshots nor what happens without it', (t) => {
  const o = office(t),
    command = sqlplus('select 1 from dual;');
  o.log(calls(['a', { command }]), begin('a', { command }), result('a', '1'), reduction('b'), plugin('d'.repeat(16), 'recall', 'running'));
  o.open().stop();
  o.open({ traffic: undefined }).stop();
  const [traced, plain] = o.snapshots.map((json) => JSON.parse(json).workers);
  assert.ok(traced[0].oracle.length);
  assert.deepEqual(traced, plain);
});

test('each shorter result carries the ticket and the tokens of its own delivery', async (t) => {
  const told = [],
    tickets = new Map();
  const o = office(t, {
    start: Date.now() + 1000, // Later than the opening of the office
    shortened: (id, pair) => told.push(pair),
    onResult: (id, { message, action }) => tickets.set(message.toolCallId, action.ticket),
  });
  o.open();
  o.log(calls(['a'], ['b'], ['c'], ['d']), result('a', cut('x', '1')), reduction('b', { savedTokens: 30 }), result('b', cut('x', '2')));
  o.log(result('c', 'whole'), reduction('c'), result('d', cut('x', '4')), reduction('d', { savedTokens: 0 }), reduction('a'));
  await o.settle();
  assert.deepEqual(told, [{ ticket: tickets.get('b'), saved: 30, delivered: 70, category: 'other' }, { ticket: tickets.get('a'), saved: 60, delivered: 40, category: 'other' }]);
  assert.equal(new Set([...tickets.values()]).size, 4, 'one each, and none for the result that names no original');
  assert.equal(tickets.get('c'), undefined);
});
