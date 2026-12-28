import test from 'node:test';
import assert from 'node:assert/strict';
import { oracleOutcome, oracleRead } from '../server/oracle.mjs';

const read = (command, more) => oracleRead('bash', { command, ...more });
const heredoc = (code, program = 'python3 -') => `${program} <<'PY'\n${code}\nPY`;
const connect = `import oracledb
conn = oracledb.connect(user="app", password="PRIVATE", dsn="localhost:1521/FREEPDB1")
cur = conn.cursor()
`;
const one = 'cur.execute("select 1 from dual")\n';
const simple = connect + one + 'print(cur.fetchone())';
const inline = `import oracledb; c = oracledb.connect(dsn='x'); print(c.cursor().execute('select 1 from dual').fetchone())`;

function accepts(codes, guarded = true) {
  for (const code of codes) {
    const found = read(heredoc(code));
    assert.deepEqual([found?.path, found?.guarded], ['driver', guarded], code);
  }
}
function refuses(codes) {
  for (const code of codes) assert.equal(read(heredoc(code)), undefined, code);
}

test('inline Python is found however the shell passes it', () => {
  for (const command of [
    heredoc(simple),
    heredoc(simple, 'python3'),
    heredoc(simple, 'python -u -'),
    heredoc(simple, '/srv/app/.venv/bin/python3.12 -'),
    heredoc(simple, '$HOME/venv/bin/python -'),
    heredoc(simple, 'uv run python -'),
    heredoc(simple, 'uv run --with oracledb --python 3.12 python3 -'),
    heredoc(simple, 'uv run --no-project --with=oracledb -'),
    heredoc(simple, 'docker exec -i app python3 -'),
    heredoc(simple, 'docker compose exec -T app uv run python -'),
    heredoc(simple, 'cd /srv && source .venv/bin/activate && timeout 60 python -'),
    heredoc(simple, 'set -a; . ./.env; set +a\nDB=x python3 -'),
    heredoc(simple, 'python3 - 2>&1'),
    `cat <<'PY' | python3 -\n${simple}\nPY`,
    `python3 -c "${inline}"`,
    `uv run python -c "${inline}"`,
    `docker exec app python3 -c "${inline}"`,
    `docker exec app bash -lc "python3 -c \\"${inline}\\""`,
    `python3 -c '\n${simple}\n'`,
    // The shell fills in only a string that is not SQL.
    `python3 - <<PY\n${simple.replace('PRIVATE', '$PASSWORD')}\nPY`,
  ])
    assert.deepEqual([read(command)?.path, read(command)?.guarded], ['driver', true], command);
  for (const command of [
    'python3 oracledb_report.py',
    'python3 -m oracledb',
    'python3 -c "import oracledb"',
    `echo ${JSON.stringify(inline)}`,
    `cat > probe.py <<'PY'\n${simple}\nPY`,
    heredoc(simple, 'python3 probe.py'),
    heredoc(simple, 'uv run probe.py'),
    heredoc(simple, 'docker exec app python3 -'),
    heredoc(simple) + '\necho done',
    heredoc(simple).replace("<<'PY'", "<<'PY' &"),
    heredoc(simple).replace("<<'PY'", "<<'PY' | head"),
    heredoc(simple).replace("<<'PY'", "<<'PY' || true"),
    `python3 - <<PY\n${simple.replace('dual', '$TABLE')}\nPY`,
    `python3 - <<PY\n${simple}\n$MORE\nPY`,
  ])
    assert.equal(read(command), undefined, command);
  assert.equal(oracleRead('eval', { language: 'py', code: simple }), undefined);
});

test('the usual ways to reach a cursor are followed', () => {
  accepts([
    simple,
    `import os, oracledb as db
with db.connect(user=os.environ["U"], password=os.environ["P"], dsn=os.environ["D"]) as c:
    with c.cursor() as k:
        k.execute("""
            select owner, count(*)  -- per owner
            from all_tables where owner = :o group by owner
        """, o="APP")
        for owner, n in k:
            print(f"{owner:<20} {n}")`,
    `from oracledb import connect as c
with c(dsn="x") as conn, conn.cursor() as cur: cur.execute("select 1 from dual"); print(cur.fetchall())`,
    `import oracledb
pool = oracledb.create_pool(dsn="x", min=1, max=2)
with (pool.acquire() as conn, conn.cursor() as cur):
    rows = [dict(zip([d[0] for d in cur.description], r)) for r in cur.execute("select 1 from dual")]
print(sorted(rows, key=lambda r: r["X"]))`,
    connect + 'sql = ("select n "\n       "from t")\nsql += " where n > 1"\ncur.execute(sql)',
    connect + 'cur.execute("alter session set current_schema = APP")\n' + one,
    connect + 'for t in ["A", "B"]:\n    cur.execute(f"select count(*) from {t}")\n    print(t, cur.fetchone()[0])',
    connect + 'checks = {"a": "select 1 from dual", "b": "select 2 from dual"}\nfor k, q in checks.items():\n    print(k, cur.execute(q).fetchall())',
    connect + 'def q(sql, **binds):\n    cur.execute(sql, binds)\n    return cur.fetchall()\nprint(q("select 1 from dual"))\nprint(q("select :x from dual", x=2))',
    connect + 'for i in range(5):\n    ' + one,
    connect + one + 'while True:\n    rows = cur.fetchmany(10)\n    if not rows: break\n    print(rows)\nconn.close()',
    `import sys
try:
    import oracledb
except ImportError:
    sys.exit("missing driver")
def main():
    conn = oracledb.connect(dsn="x")
    try:
        cur = conn.cursor()
        cur.execute("select 1 from dual")
        return 0 if cur.fetchone() else 1
    finally:
        conn.close()
if __name__ == "__main__":
    sys.exit(main())`,
    `import asyncio, oracledb
async def main():
    async with oracledb.connect_async(dsn="x") as conn:
        with conn.cursor() as cur:
            await cur.execute("select 1 from dual")
            print(await cur.fetchone())
asyncio.run(main())`,
  ]);
});

test('text that never reaches an oracledb cursor is not a read', () => {
  refuses([
    'import oracledb\nprint(oracledb.__version__)',
    connect,
    connect + 'sql = "select 1 from dual"\nprint(sql)',
    connect + '# cur.execute("select 1 from dual")',
    connect + `text = '''\n${one}'''`,
    connect + 'print("cur.execute(\'select 1 from dual\')")',
    simple.replaceAll('oracledb', 'psycopg2') + '\n# oracledb',
    simple.replace('import oracledb', 'import sqlite3 as oracledb'),
    simple.replace('import oracledb', 'from app import oracledb'),
    simple.replace('import oracledb', 'import oracledb\noracledb = Fake()'),
    connect + 'import sqlite3\ncur = sqlite3.connect("x").cursor()\n' + one,
    // The coroutine is created but never awaited.
    'import oracledb\nasync def main():\n    c = await oracledb.connect_async()\n    await c.cursor().execute("select 1 from dual")\nmain()',
  ]);
});

test('a query that may not run is not a read', () => {
  const body = '    ' + one;
  refuses([
    connect + 'if False:\n' + body,
    connect + 'if debug:\n' + body,
    connect + 'def q():\n' + body,
    connect + 'while pending():\n' + body,
    connect + 'for t in []:\n' + body,
    connect + 'for t in tables():\n' + body,
    connect + 'raise SystemExit\n' + one,
    connect + 'import sys\nsys.exit(0)\n' + one,
    connect + 'if done:\n    exit()\n' + one,
    connect + 'def q():\n    if done: return\n' + body + 'q()',
    connect + 'f = lambda: cur.execute("select 1 from dual")',
    connect + 'done or cur.execute("select 1 from dual")',
    connect + 'x = 1 if done else cur.execute("select 1 from dual")',
    connect + 'rows = (cur.execute(q) for q in ["select 1 from dual"])',
    connect + 'try:\n    pass\nexcept Exception:\n' + body,
  ]);
  // Leaving early with a failing status claims nothing.
  accepts([connect + 'import os, sys\nif not os.getenv("X"):\n    sys.exit("X is not set")\n' + one]);
});

test('a script with a write, or with SQL or code that cannot be seen, is left out', () => {
  refuses([
    connect + 'cur.execute("delete from t")',
    simple + '\ncur.execute("delete from t")',
    simple + '\ncur.execute("select * from t for update")',
    simple + '\ncur.execute("begin p; end;")',
    simple + '\nif x:\n    cur.execute("drop table t")',
    simple + '\nif x:\n    def f(): return 1\nelse:\n    pass\nconn.cursor().execute("delete from t")',
    simple + '\ndef f():\n    if x: return 1\n    else: return 2\nf()\ncur.execute("delete from t")',
    simple + '\ntry:\n    raise ValueError\nexcept ValueError:\n    pass\ncur.execute("delete from t")',
    simple + '\nprint(f"{cur.execute(\'delete from t\')}")',
    simple + '\ncur.executemany("insert into t values (:1)", rows)',
    simple + '\ncur.callproc("p")',
    simple + '\nrun = cur.execute\nrun("delete from t")',
    simple + '\nrun = lambda s: cur.execute(s).rowcount\nrun("delete from t")',
    simple + '\ngetattr(cur, "execute")("delete from t")',
    simple + '\nimport subprocess\nsubprocess.run(["x"])',
    simple + '\nwipe(conn)',
    simple + '\nwipe([conn])',
    simple + '\nother.execute("delete from t")',
    connect + 'sql = "select 1 from dual"\nif x: sql = "delete from t"\ncur.execute(sql)',
    connect + one + 'sql = "select 1 from dual"\nfor r in rows():\n    cur.execute(sql)\n    sql = "delete from t"',
    connect + 'qs = ["select 1 from dual"]\nqs.append("delete from t")\nfor q in qs: cur.execute(q)',
    connect + 'cur.execute(open("q.sql").read())',
    connect + 'import sys\ncur.execute(f"select * from {sys.argv[1]}")',
    connect + 'cur.execute("select * from %s" % table)',
    simple + '\n  bad indent',
    simple + '\nprint("open',
    '('.repeat(15_000) + ' # oracledb',
  ]);
});

test('success needs a script that would not hide a driver error', () => {
  const says = (text, details = {}, isError = false) => ({ content: [{ type: 'text', text }], details, isError });
  const caught = connect + 'try:\n    ' + one + 'except Exception as e:\n    print("Error:", e)';
  const suppressed = connect + 'from contextlib import suppress\nwith suppress(Exception):\n    ' + one;
  accepts([caught, suppressed], false);
  accepts([
    connect + 'try:\n    ' + one + 'except oracledb.Error as e:\n    print(e)\n    raise',
    'try:\n    from dotenv import load_dotenv\n    load_dotenv()\nexcept ImportError:\n    pass\n' + simple,
  ]);
  const plain = read(heredoc(simple)),
    hides = read(heredoc(caught));
  for (const [found, result, phase] of [
    [plain, says('(1,)', { exitCode: 0 }), 'success'],
    [plain, says('(1,)', { exitCode: 0, meta: { truncation: {} } }), 'success'],
    [plain, says('oracledb.exceptions.DatabaseError: ORA-00942: no table', { exitCode: 1 }, true), 'failed'],
    [plain, says('', { timedOut: true }, true), 'failed'],
    [plain, says('Denied', {}, true), undefined],
    [plain, says('', { async: { state: 'cancelled' } }), undefined],
    [plain, undefined, undefined],
    [hides, says('Error: ORA-00942: no table', { exitCode: 0 }), undefined],
    [hides, says('(1,)', { exitCode: 0 }), undefined],
    [hides, says('ORA-00942: no table', { exitCode: 0 }), 'failed'],
    [hides, says('', { exitCode: 1 }, true), 'failed'],
  ])
    assert.equal(oracleOutcome(found, result), phase, JSON.stringify(result));
});

test('a read keeps no SQL, credentials or connection string', () => {
  const { source, ...kept } = read(heredoc(simple), { timeout: 60 });
  assert.deepEqual(kept, { path: 'driver', guarded: true, seconds: 60, client: 'python', request: { statements: 1, sqlChars: 18, traits: [] } });
});
