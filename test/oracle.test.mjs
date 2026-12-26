import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { oracleOutcome, oracleRead } from '../server/oracle.mjs';
import { cleanIntent, Signals } from '../server/signals.mjs';
import { sharedWorker } from '../server/visibility.mjs';
import { identity, watchOffice } from '../server/watcher.mjs';
import { replay } from '../server/replay.mjs';

const second = 1000,
  minute = 60 * second;
const guard = 'whenever sqlerror exit failure\n';
const container = `docker exec -i PRIVATE-db sqlplus -L -s /nolog <<'SQL'
whenever oserror exit failure
${guard}connect / as sysdba
set transaction read only;
select PRIVATE_COLUMN from dual;
exit success rollback
SQL`;
const dsn = `docker exec -i PRIVATE-db bash -s <<'SH'
sqlplus -L -s /nolog <<SQL
whenever oserror exit failure
${guard}set define off
connect system/"\${ORACLE_PWD}"@//127.0.0.1:1521/PRIVATEPDB
set transaction read only;
select PRIVATE_COLUMN from dual;
exit success rollback
SQL
SH`;
const local = (sql, client = 'sqlplus -s / as sysdba') => `docker exec -i db ${client} <<'SQL'\n${sql}\nSQL`;
const remote = (sql, logon = 'app/pw@//db.example:1521/x') => `sqlplus -s ${logon} <<'SQL'\n${sql}\nSQL`;
const pathOf = (command, more) => oracleRead('bash', { command, ...more })?.path;

test('the path comes from the logon that the client was given', () => {
  for (const [command, path] of [
    [container, 'container'],
    [dsn, 'dsn'],
    [local('select 1 from dual;'), 'container'],
    [local('select 1 from dual;', '/opt/oracle/bin/sqlplus -L "/ as sysdba"'), 'container'],
    [local('select 1 from dual;', 'sqlplus -s app/pw@db.example:1521/x'), 'dsn'],
    [remote('select 1 from dual;'), 'dsn'],
    [remote('select 1 from dual;', '/@wallet_alias'), 'dsn'],
    [remote('select 1 from dual;', 'app/"$PW"@$TARGET'), 'dsn'],
    ['echo "select 1 from dual;" | sql -S app/pw@db_low', 'dsn'],
    [`printf '%s\\n' 'select 1 from dual;' exit | docker exec -i db sqlplus -s / as sysdba`, 'container'],
    [`cat <<'E' | podman exec -i db sqlplus -s / as sysdba\nselect 1 from dual;\nE`, 'container'],
    [`docker exec db bash -lc 'sqlplus -s / as sysdba <<EOF\nselect 1 from dual;\nEOF'`, 'container'],
    [`cd /srv && source .env\ntimeout 30 ${remote('select 1 from dual;')}`, 'dsn'],
    [local('select 1 from dual;').replace("<<'SQL'", "2>&1 <<'SQL'"), 'container'],
    // Neither a container nor a DSN is involved.
    [remote('select 1 from dual;', '/ as sysdba'), undefined],
    // The variable could hold either kind of logon.
    [local('select 1 from dual;', 'sqlplus -s $LOGON'), undefined],
    [`export TWO_TASK=x\n${local('select 1 from dual;')}`, undefined],
  ])
    assert.equal(pathOf(command), path, command);
});

test('text that only mentions a client or a query is not a read', () => {
  for (const command of [
    `echo ${JSON.stringify(container)}`,
    `cat > probe.sh <<'EOF'\n${container}\nEOF`,
    `cat <<'EOF'\n${dsn}\nEOF`,
    `grep -rn 'sqlplus -s / as sysdba' .`,
    `# ${container.split('\n')[0]}`,
    'docker exec db sqlplus -V',
    'command -v sqlplus',
    `python3 - <<'PY'\nprint("select 1 from dual")\nPY`,
    // Standard input is not attached, so the client never sees the query.
    local('select 1 from dual;').replace(' -i', ''),
    // The file's content is unknown.
    'docker exec -i db sqlplus -s / as sysdba @report.sql',
    'docker exec -i db sqlplus -s / as sysdba < report.sql',
  ])
    assert.equal(pathOf(command), undefined, command);
  assert.equal(oracleRead('write', { path: 'a.sh', content: container }), undefined);
  assert.equal(oracleRead('eval', { language: 'py', code: container }), undefined);
  assert.equal(pathOf(container, { name: 'db' }), undefined);
});

test('a script with anything but reads, or an end it does not decide, is left out', () => {
  for (const sql of [
    'delete from t;',
    'select 1 from dual;\ndelete from t;',
    'select * from t for update;',
    'select s.nextval from dual;',
    'with function f return number is begin return 1; end;\nselect f from dual\n/',
    'begin\n  null;\nend;\n/',
    'select 1 from dual;\nhost rm x',
    'select 1 from dual;\n@more',
    'set role dba;\nselect 1 from dual;',
    "select '&input' from dual;",
    // Never sent to the database.
    'select 1 from dual',
    'select 1\n\nfrom dual;',
    'prompt select 1 from dual;',
    '-- select 1 from dual;',
    'exit\nselect 1 from dual;',
  ])
    assert.equal(pathOf(local(sql)), undefined, sql);
  for (const command of [
    container + '\necho done',
    container + ' &',
    container.replace("<<'SQL'", "<<'SQL' | head"),
    container.replace("<<'SQL'", "<<'SQL' || true"),
    container.replace("<<'SQL'", "<<'SQL' > rows.txt"),
    container.replace("<<'SQL'", '<<SQL').replace('PRIVATE_COLUMN', '$COLUMN'),
    container.replace("<<'SQL'", '<<SQL').replace('PRIVATE_COLUMN', '$(cat column)'),
    container.replace(/\nSQL$/, ''),
  ])
    assert.equal(pathOf(command), undefined, command);
});

test('quoted text and comments do not disguise or spoil a query', () => {
  for (const sql of [
    "select 'delete; for update' from dual;",
    "select q'[it's; fine]' from dual;",
    'select /* for update */ 1\nfrom dual\n/',
    'with t as (select 1 n from dual)\nselect n from t;',
    'set heading off feedback off pages 0\ncolumn n format 999\nalter session set container = X;\nselect 1 n from dual;',
  ])
    assert.equal(pathOf(local(sql)), 'container', sql);
});

test('only an Oracle MCP query tool given one query counts, without guessing its connection', () => {
  assert.equal(oracleRead('mcp__sqlcl_run_sql', { sql: 'select 1 from dual;' })?.path, 'mcp');
  assert.equal(oracleRead('mcp__oracle_query', { query: 'select 1 from dual' })?.path, 'mcp');
  for (const [tool, args] of [
    ['mcp__sqlcl_run_sql', { sql: 'delete from t' }],
    ['mcp__sqlcl_run_sql', { sql: 'select 1 from dual; delete from t' }],
    ['mcp__oracle_docs_search', { query: 'select 1 from dual' }],
    ['mcp__postgres_query', { query: 'select 1' }],
    ['mcp__sqlcl_connect', { connection_name: 'prod' }],
  ])
    assert.equal(oracleRead(tool, args), undefined, tool);
});

test('an outcome needs an exit status and output that agree', () => {
  const guarded = oracleRead('bash', { command: container }),
    bare = oracleRead('bash', { command: local('select 1 from dual;') }),
    late = oracleRead('bash', { command: local(`select 1 from dual;\n${guard}`) }),
    mcp = oracleRead('mcp__sqlcl_run_sql', { sql: 'select 1 from dual' });
  const says = (text, details = {}, isError = false) => ({ content: [{ type: 'text', text }], details, isError });
  const error = 'ERROR at line 1:\nORA-00904: invalid identifier';
  for (const [read, result, phase] of [
    [guarded, says('1', { trace: { status: 0, units: [] }, timeoutSeconds: 300 }), 'success'],
    [guarded, says('1', { meta: { truncation: {} } }), 'success'],
    [guarded, says('1', { exitCode: 1 }, true), 'failed'],
    [guarded, says('1', { timedOut: true }, true), 'failed'],
    [guarded, says("ORA-01017: invalid credential\nSP2-0640: Not connected"), 'failed'],
    [guarded, says('ORA-28002: the password will expire within 7 days\n1'), 'success'],
    [guarded, says('Denied', {}, true), undefined],
    [guarded, says('', { status: 'aborted' }), undefined],
    [guarded, says('1', { async: { state: 'cancelled' } }), undefined],
    [guarded, { content: [] }, undefined],
    [guarded, undefined, undefined],
    [bare, says('1'), 'success'],
    [bare, says(error), 'failed'],
    [bare, says('1', { meta: { truncation: {} } }), undefined],
    [late, says('1', { spotlight: {} }), undefined],
    [mcp, says('1'), 'success'],
    [mcp, says('Error executing query'), undefined],
    [mcp, says('{"error": "ORA-00942"}'), undefined],
    [mcp, says(''), undefined],
  ])
    assert.equal(oracleOutcome(read, result), phase, JSON.stringify(result));
});

const epoch = Date.UTC(2026, 0, 5, 9);
// Records in OMP's format, one second apart unless told otherwise.
function session(base = epoch) {
  const log = new Signals(true),
    records = [];
  let now = base;
  const push = (record) => {
    const stamped = { timestamp: new Date((now += second)).toISOString(), ...record };
    records.push(stamped);
    log.push(stamped);
    return now;
  };
  const custom = (customType, data) => push({ type: 'custom', customType, data });
  const message = (value) => push({ type: 'message', message: value });
  const self = {
    log,
    records,
    custom,
    message,
    propose: (id, command, more) =>
      message({
        role: 'assistant',
        stopReason: 'toolUse',
        content: [
          { type: 'toolCall', id, name: 'bash', intent: 'Counting PRIVATE rows', arguments: { command, ...more } },
        ],
      }),
    // OMP shortens the arguments in its start record.
    start: (id, command) =>
      custom('tool_execution_start', {
        toolCallId: id,
        toolName: 'bash',
        intent: 'Counting PRIVATE rows',
        args: { command: command.length > 200 ? command.slice(0, 200) + '…' : command },
      }),
    begin(id, command = container, more) {
      self.propose(id, command, more);
      return self.start(id, command);
    },
    result: (id, details = {}, isError = false, text = 'PRIVATE value') =>
      message({ role: 'toolResult', toolCallId: id, toolName: 'bash', isError, details, content: [{ type: 'text', text }] }),
    stop: (stopReason = 'stop') => message({ role: 'assistant', stopReason, content: [] }),
  };
  return self;
}

test('one row follows a call from its start to its recorded result', () => {
  for (const [command, path, exitCode, phase] of [
    [container, 'container', 0, 'success'],
    [dsn, 'dsn', 1, 'failed'],
  ]) {
    const s = session();
    s.propose('call_PRIVATE', command);
    assert.equal(s.log.oracle, undefined);
    const at = s.start('call_PRIVATE', command);
    const [{ id }] = s.log.oracle;
    assert.match(id, /^[0-9a-f]{16}$/);
    assert.deepEqual(s.log.oracle, [{ id, path, phase: 'running', at }]);
    const ended = s.result('call_PRIVATE', { exitCode }, exitCode !== 0);
    assert.deepEqual(s.log.oracle, [{ id, path, phase, at: ended, startedAt: at }]);
    const { intent, events, openTools, oracle } = s.log;
    assert.doesNotMatch(JSON.stringify({ intent, events, openTools, oracle }), /PRIVATE|select|dual|sqlplus/i);
  }
});

test('a read whose end was never recorded leaves nothing, and a late result does not revive it', () => {
  for (const end of [
    (s) => s.stop('aborted'),
    (s) => s.stop('error'),
    (s) => s.message({ role: 'user', content: [] }),
    (s) => s.custom('session_exit', {}),
  ]) {
    const s = session();
    s.begin('a');
    assert.equal(s.log.oracle.length, 1);
    end(s);
    assert.equal(s.log.oracle, undefined);
    s.result('a', { exitCode: 0 });
    assert.equal(s.log.oracle, undefined);
  }
});

test('a command that differs from the one proposed is not the read', () => {
  const s = session();
  s.propose('a', container);
  s.start('a', 'echo blocked');
  assert.equal(s.log.oracle, undefined);
  s.result('a', { exitCode: 0 });
  assert.equal(s.log.oracle, undefined);
});

test('nothing runs while permission is awaited, or after it is refused', () => {
  const s = session();
  const answer = (toolCallId, approved) => s.custom('tool_approval_resolved', { toolCallId, approved });
  s.begin('a');
  s.custom('tool_approval_requested', { toolCallId: 'a' });
  assert.equal(s.log.oracle, undefined);
  const permitted = answer('a', true);
  assert.deepEqual([s.log.oracle[0].phase, s.log.oracle[0].at], ['running', permitted]);
  s.result('a', { exitCode: 0 });
  assert.equal(s.log.oracle[0].startedAt, permitted);

  s.begin('b');
  s.custom('tool_approval_requested', { toolCallId: 'b' });
  answer('b', false);
  assert.equal(s.log.oracle.length, 1);
  s.result('b', { exitCode: 1 }, true);
  assert.equal(s.log.oracle.length, 1);
});

test('a read moved to the background keeps its row until the job ends', () => {
  for (const [state, exitCode, phase] of [
    ['completed', undefined, 'success'],
    ['failed', 1, 'failed'],
    ['cancelled', undefined, undefined],
  ]) {
    const s = session();
    const at = s.begin('a'),
      [{ id }] = s.log.oracle;
    s.result('a', { async: { state: 'running' }, timeoutSeconds: 300 });
    s.stop();
    assert.deepEqual(s.log.oracle, [{ id, path: 'container', phase: 'running', at }]);
    const result = { content: [{ type: 'text', text: '1' }], details: { async: { state }, exitCode } };
    const ended = s.custom('job_result', { toolCallId: 'a', toolName: 'bash', result });
    assert.deepEqual(s.log.oracle, phase && [{ id, path: 'container', phase, at: ended, startedAt: at }]);
  }
});

test('only the last few completions are kept, oldest first', () => {
  const s = session(),
    ended = [];
  for (let i = 0; i < 20; i++) {
    s.begin('x' + i);
    ended.push(s.result('x' + i, { exitCode: 0 }));
  }
  const kept = s.log.oracle;
  assert.ok(kept.length < ended.length);
  assert.deepEqual(kept.map(({ at }) => at), ended.slice(-kept.length));
  assert.equal(new Set(kept.map(({ id }) => id)).size, kept.length);
});

test('intents lose SQL, credentials and connection strings but keep ordinary words', () => {
  for (const text of [
    'Running select PRIVATE from PRIVATE_T as system/PRIVATE@//127.0.0.1:1521/PRIVATE',
    'Trying INSERT INTO t (a) values (PRIVATE)',
    'Connect app/PRIVATE then count',
    'Logging in as app/PRIVATE@PRIVATE_high',
    'Logging in as app/"PRIVATE pw"@db:1521/x',
    'Using app/PRIVATE@10.0.0.5',
    'Pinging PRIVATE.example.com:1521/svc',
    'Testing PRIVATE_low',
    'Reaching (DESCRIPTION=(ADDRESS=(HOST=PRIVATE)))',
    'Reaching PRIVATE.adb.us-ashburn-1.oraclecloud.com',
    'create user x identified by PRIVATE',
    'The password is PRIVATE',
  ])
    assert.doesNotMatch(cleanIntent(text), /PRIVATE/, text);
  for (const text of [
    'Select the model from the list',
    'Update the README and set a title',
    'Create table component for users',
    'Installing @types/node@20',
    'Merge into main branch',
  ])
    assert.equal(cleanIntent(text), text);
});

function office(t, s) {
  const root = mkdtempSync(join(tmpdir(), 'after-hours-oracle-')),
    file = join(root, 'grove', 'lead.jsonl');
  mkdirSync(join(root, 'grove'));
  writeFileSync(file, s.records.map((record) => JSON.stringify(record) + '\n').join(''));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return { root, id: identity(root, file).id };
}

test('live, a read cut off by a crash stops running at its time limit; shared rows hide its ID', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: Date.now() });
  const s = session(Date.now() - 5 * second);
  s.begin('a');
  s.result('a', { exitCode: 0 });
  s.begin('b', dsn, { timeout: 60 });
  const { root } = office(t, s);
  let live;
  const watcher = watchOffice(root, (json) => ([live] = JSON.parse(json).workers));
  t.after(() => watcher.stop());
  assert.deepEqual(live.oracle, s.log.oracle);
  assert.deepEqual(
    live.oracle.map(({ phase }) => phase),
    ['success', 'running'],
  );
  const shared = sharedWorker(live).oracle;
  assert.deepEqual(
    shared.map(({ id, ...row }) => row),
    live.oracle.map(({ id, ...row }) => row),
  );
  assert.ok(shared.every(({ id }, i) => /^[0-9a-f]{16}$/.test(id) && id !== live.oracle[i].id));
  assert.doesNotMatch(JSON.stringify([live, shared]), /PRIVATE/);
  t.mock.timers.tick(2 * minute);
  assert.equal(live.state, 'running');
  assert.deepEqual(
    live.oracle.map(({ phase }) => phase),
    ['success'],
  );
});

test('a replay shows each phase when it was recorded, and no read past its time limit', async (t) => {
  const s = session();
  const started = s.begin('a'),
    ended = s.result('a', { exitCode: 0 }),
    lost = s.begin('b', dsn, { timeout: 60 });
  const { root, id } = office(t, s);
  const { frames } = await replay(root, id);
  const phases = (at) =>
    frames
      .findLast((frame) => frame.at <= at)
      .workers[0]?.oracle?.map(({ path, phase }) => `${path} ${phase}`);
  assert.equal(phases(started - 1), undefined);
  assert.deepEqual(phases(started), ['container running']);
  assert.deepEqual(phases(ended), ['container success']);
  assert.deepEqual(phases(lost), ['container success', 'dsn running']);
  assert.deepEqual(phases(lost + 60 * second), ['container success', 'dsn running']);
  assert.deepEqual(phases(lost + 80 * second), ['container success']);
  assert.doesNotMatch(JSON.stringify(frames), /PRIVATE/);
});
