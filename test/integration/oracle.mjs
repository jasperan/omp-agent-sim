// Opt-in: runs real, read-only queries in the oracle-agent-db container.
//   node --test test/integration/oracle.mjs
// The network path reaches the same database through its TCP listener. Its
// password expands only inside the container, on SQL*Plus's standard input.
// Assertion messages never quote commands or output.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sharedWorker } from '../../server/visibility.mjs';
import { watchOffice } from '../../server/watcher.mjs';

const container = 'oracle-agent-db';
const strict = 'whenever oserror exit failure\nwhenever sqlerror exit failure\n';
const viaContainer = (query, checks = strict) => `docker exec -i ${container} sqlplus -L -s /nolog <<'SQL'
${checks}connect / as sysdba
set transaction read only;
${query}
exit success rollback
SQL`;
const viaDsn = (query) => `docker exec -i ${container} bash -s <<'SH'
sqlplus -L -s /nolog <<SQL
${strict}set define off
connect system/"\${ORACLE_PWD}"@//127.0.0.1:1521/FREEPDB1
set transaction read only;
${query}
exit success rollback
SQL
SH`;
// The database has to assemble this value; the command does not contain it.
const good = `select 'ah' || 'proof' || (6 * 7) || '-' || sys_context('userenv', 'network_protocol') as probe from dual;`;
const bad = 'select no_such_column from dual;';
const viaDriver = query => `$HOME/.local/share/after-hours/oracle-vector-agent/venv/bin/python - <<'PY'
import oracledb
from oracle_vector_agent.oracle.config import OracleConfig
config = OracleConfig.from_env()
with oracledb.connect(user=config.user, password=config.password, dsn=config.dsn) as conn, conn.cursor() as cur:
    cur.execute("${query.slice(0, -1)}")
    print(cur.fetchone()[0])
PY`;
const proof = /ahproof42-(\w*)/;

const intent = 'Running select no_such_column from dual as system/not-a-real-password@//127.0.0.1:1521/FREEPDB1';
const secrets = {
  'a SQL keyword': /\bselect\b|\bdual\b|\bsysdba\b/i,
  'a column name': /no_such_column/i,
  'a query result': /ahproof/i,
  'an error message': /\b(?:ORA|SP2|TNS)-\d/,
  'a client command': /sqlplus|docker/i,
  'a credential': /not-a-real-password|ORACLE_PWD/i,
  'a DSN': /127\.0\.0\.1|:1521|freepdb1/i,
  'a container name': /oracle-agent-db/i,
};

function run(file, args, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { stdio: ['pipe', 'pipe', 'pipe'], timeout: 60_000 });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (text) => (output += text));
    child.on('error', () => reject(new Error(`${file} did not start`)));
    child.on('close', (code) => resolve({ code, output }));
    child.stdin.on('error', () => {}); // The exit code reports an early exit.
    child.stdin.end(input);
  });
}
const inContainer = async (script, input) => (await run('docker', ['exec', '-i', container, 'bash', '-c', script], input)).code;
// Error codes identify a failure without quoting the database.
const codes = (output) => [...new Set(output.match(/\b(?:ORA|SP2|TNS)-\d+/g))].join(', ') || 'no Oracle error code';

const strings = (value) =>
  typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : [];

// The comparison with the real password happens inside the container.
async function assertPrivate(worker, output) {
  for (const [view, seen] of Object.entries({ local: worker, shared: sharedWorker(worker) })) {
    const text = strings(seen).join('\n');
    for (const [what, pattern] of Object.entries(secrets))
      assert.ok(!pattern.test(text), `the ${view} worker exposes ${what}`);
  }
  const code = await inContainer(
    'text=$(cat); [[ -n $ORACLE_PWD ]] || exit 3; [[ $text != *"$ORACLE_PWD"* ]] || exit 4',
    [...strings(worker), output].join('\n'),
  );
  assert.equal(code, 0, code === 4 ? 'the real password was exposed' : 'the password check did not run');
}

// A live session file in OMP's record format, followed by the real watcher.
function session(t) {
  const root = mkdtempSync(join(tmpdir(), 'after-hours-oracle-')),
    file = join(root, 'grove', 'lead.jsonl'),
    waiting = new Set();
  let worker, watcher;
  t.after(() => {
    watcher?.stop();
    rmSync(root, { recursive: true, force: true });
  });
  const append = (record) => {
    const now = Date.now();
    appendFileSync(file, JSON.stringify({ ...record, timestamp: new Date(now).toISOString() }) + '\n');
    return now;
  };
  mkdirSync(join(root, 'grove'));
  append({ type: 'message', message: { role: 'user', content: [] } });
  watcher = watchOffice(root, (json) => {
    worker = JSON.parse(json).workers[0];
    for (const check of waiting) check();
  });
  const until = (what, accept) =>
    new Promise((resolve, reject) => {
      const check = () => {
        if (!worker || !accept(worker)) return;
        clearTimeout(timer);
        waiting.delete(check);
        resolve(worker);
      };
      const timer = setTimeout(() => {
        waiting.delete(check);
        reject(new Error(`the office never showed ${what}`));
      }, 10_000);
      waiting.add(check);
      check();
    });

  return {
    // Runs one command, recording it as OMP does: proposed, started, then ended.
    async operate(command) {
      const toolCallId = `call_${randomUUID()}`,
        args = { command },
        known = new Set((worker?.oracle ?? []).map(({ id }) => id)),
        row = ({ oracle = [] }) => oracle.find(({ id }) => !known.has(id));

      append({
        type: 'message',
        message: {
          role: 'assistant',
          stopReason: 'toolUse',
          content: [{ type: 'toolCall', id: toolCallId, name: 'bash', arguments: args, intent }],
        },
      });
      assert.equal(row(await until('the proposed call', ({ state }) => state === 'running')), undefined, 'a proposed call is not an operation');

      const startedAt = append({
        type: 'custom',
        customType: 'tool_execution_start',
        data: { toolCallId, toolName: 'bash', args, intent },
      });
      const execution = run('bash', ['-c', command]);
      execution.catch(() => {}); // Awaited below, after the running phase.
      const during = await until('a running operation', (seen) => row(seen));
      const running = row(during);
      const { code, output } = await execution;
      watcher.refresh();
      assert.deepEqual(row(worker), running, 'only a recorded result may end the operation');

      const endedAt = append({
        type: 'message',
        message: {
          role: 'toolResult',
          toolCallId,
          toolName: 'bash',
          content: [{ type: 'text', text: output }],
          details: code === 0 ? { timeoutSeconds: 60 } : { timeoutSeconds: 60, exitCode: code },
          isError: code !== 0,
        },
      });
      const after = await until('the result', ({ events }) => events.some((event) => event.at === endedAt && event.outcome !== 'start'));
      assert.ok(!running.id.includes(toolCallId), 'the operation exposes its call ID');
      assert.match(running.id, /^[\w-]{1,64}$/);
      await assertPrivate(during, '');
      await assertPrivate(after, output);
      return { code, output, startedAt, endedAt, running, ended: after.oracle?.find(({ id }) => id === running.id), rows: after.oracle ?? [] };
    },
  };
}

before(async () => {
  // A quote or line break in the password would change the SQL*Plus script.
  const code = await inContainer(`unsafe='["[:cntrl:]]'; [[ -n $ORACLE_PWD && $ORACLE_PWD != *$unsafe* ]]`);
  assert.equal(code, 0, `${container} must be running with a usable ORACLE_PWD`);
});

for (const [path, build] of [
  ['container', viaContainer],
  ['dsn', viaDsn],
  ['driver', viaDriver],
])
  test(`a real ${path} read runs then succeeds, and a rejected one fails`, async (t) => {
    const { operate } = session(t);

    const read = await operate(build(good));
    assert.equal(read.code, 0, `the read failed: ${codes(read.output)}`);
    const protocol = proof.exec(read.output)?.[1];
    assert.notEqual(protocol, undefined, 'the database did not return the computed value');
    assert.equal(protocol === 'tcp', path !== 'container', 'the connection did not use the intended path');
    assert.deepEqual(read.running, { id: read.running.id, path, phase: 'running', at: read.startedAt });
    assert.deepEqual(read.ended, {
      id: read.running.id,
      path,
      phase: 'success',
      at: read.endedAt,
      startedAt: read.startedAt,
    });

    const rejected = await operate(build(bad));
    assert.notEqual(rejected.code, 0, 'the rejected read exited successfully');
    assert.match(codes(rejected.output), /^ORA-00904$/, 'the read failed for another reason');
    assert.deepEqual(rejected.running, { id: rejected.running.id, path, phase: 'running', at: rejected.startedAt });
    assert.deepEqual(rejected.ended, {
      id: rejected.running.id,
      path,
      phase: 'failed',
      at: rejected.endedAt,
      startedAt: rejected.startedAt,
    });
    assert.deepEqual(rejected.rows, [read.ended, rejected.ended], 'both completions stay listed, oldest first');
    if (process.env.OMP_OFFICE_CAPTURE) {
      for (const { running, ended } of [read, rejected]) {
        for (const { id, path, phase, at } of [running, ended]) {
          appendFileSync(process.env.OMP_OFFICE_CAPTURE, JSON.stringify({ id, path, phase, at }) + '\n', { mode: 0o600 });
        }
      }
    }
  });

test('a rejected read fails even when SQL*Plus exits with zero', async (t) => {
  const { code, output, ended } = await session(t).operate(viaContainer(bad, ''));
  assert.equal(code, 0, 'SQL*Plus reported the error in its exit code');
  assert.match(codes(output), /^ORA-00904$/, 'the read failed for another reason');
  assert.equal(ended?.phase, 'failed');
});
