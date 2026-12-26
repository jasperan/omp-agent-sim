// Opt-in: the Library against a real Oracle AI Database, in a throwaway container that
// this test starts, fills with made-up text and removes. No other database is contacted.
//   AFTER_HOURS_VAULT_ONNX=/path/to/all_minilm_l6_v2_augmented.onnx node --test test/integration/vault.mjs
// Needs Docker with an Oracle Database Free image, npm run vault:install (or
// AFTER_HOURS_VAULT_PYTHON) and, for the last test, Chrome.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { idFor } from '../../server/watcher.mjs';
import { makeCartridge } from '../../web/building/cartridge.js';
import { python, script } from '../../plugins/vault/runtime.mjs';
import { openOffice } from './browser.mjs';

const onnx = process.env.AFTER_HOURS_VAULT_ONNX;
if (!onnx) throw new Error('Set AFTER_HOURS_VAULT_ONNX to an embedding model with its tokenizer built in.');
const image = process.env.AFTER_HOURS_VAULT_IMAGE || 'container-registry.oracle.com/database/free:latest-lite';
const password = () => `A${randomBytes(12).toString('hex')}`;
const admin = password(), secret = password(), raw = `canary${randomBytes(6).toString('hex')}`;
const docker = (args, env) => execFileSync('docker', args, { encoding: 'utf8', env: { ...process.env, ...env } }).trim();

const name = `after-hours-vault-test-${randomBytes(4).toString('hex')}`;
// --rm also removes the anonymous volume. The name alone goes on the command line.
docker(['run', '-d', '--rm', '--pull', 'never', '--name', name, '-e', 'ORACLE_PWD', '-p', '127.0.0.1::1521', image], { ORACLE_PWD: admin });
let library;
// On exit rather than after the tests, so that a failure on the way there cleans up too.
test.after(() => library?.stop());
process.on('exit', () => {
  docker(['rm', '-f', '-v', name]);
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1));
const address = `${docker(['port', name, '1521/tcp']).split('\n')[0]}/FREEPDB1`;
const login = (user) => ({ user, password: user === 'system' ? admin : secret, dsn: address });
// Runs one snippet with a connection of the given user.
const sql = (user, code, ...args) => execFileSync(python, ['-I', '-c', `
import json, oracledb, sys
config, args = json.loads(sys.stdin.read())
conn = oracledb.connect(**config)
cur = conn.cursor()
${code}
conn.commit()`], { input: JSON.stringify([login(user), args]), encoding: 'utf8', stdio: 'pipe' }).trim();
const vaultEnv = (user) => ({ AFTER_HOURS_VAULT: '1', AFTER_HOURS_VAULT_DSN: `${user}/${secret}@${address}`, AFTER_HOURS_VAULT_THREADS: 'my-own-graph' });
const cli = (user, ...args) => execFileSync(python, ['-I', script, ...args], { encoding: 'utf8', stdio: 'pipe', env: { ...process.env, ...vaultEnv(user) } });

// It reports itself healthy before its password is set, so only a login counts.
for (let left = 90; ; left--) {
  try {
    sql('system', '');
    break;
  } catch {
    if (!left) throw new Error('The database did not start');
    await delay(2000);
  }
}
sql('system', `
cur.execute("SELECT REGEXP_SUBSTR(MAX(file_name), '.*/') FROM dba_data_files")
folder, = cur.fetchone()
cur.execute(f"CREATE TABLESPACE ah_test DATAFILE '{folder}ah_test.dbf' SIZE 200M AUTOEXTEND ON MAXSIZE 1G SEGMENT SPACE MANAGEMENT AUTO")
for user in ('AH_LIBRARY', 'AH_TAKEN'):
    cur.execute(f'CREATE USER {user} IDENTIFIED BY "{args[0]}" DEFAULT TABLESPACE ah_test QUOTA 500M ON ah_test')
    cur.execute(f'GRANT CREATE SESSION, CREATE TABLE, CREATE MINING MODEL TO {user}')`, secret);
sql('AH_TAKEN', `cur.execute('CREATE TABLE somebody_elses (n NUMBER)')`);

Object.assign(process.env, vaultEnv('AH_LIBRARY'));
library = await import('../../server/vault.mjs');
const { vault, stop } = library;
// A made-up journal. The last test here reads the server's real one.
const [tides, twin, atlas] = ['a', 'b', 'c'].map((c) => c.repeat(16)), noon = 1_790_000_000_000;
const events = [
  { id: 'e1', kind: 'result', worker: 'w', project: 'tides', scope: tides, at: noon - 9000, tool: 'edit', outcome: 'failed', files: ['f1'] },
  { id: 'e2', kind: 'result', worker: 'w', project: 'tides', scope: tides, at: noon, tool: 'bash', artifact: 'test', outcome: 'tests-passed', durationMs: 5000 },
  { id: 'e3', kind: 'result', worker: 'v', project: 'tides', scope: twin, at: noon, tool: 'bash', artifact: 'test', outcome: 'tests-passed', durationMs: 5000 },
  { id: 'e4', kind: 'result', worker: 'w', project: 'tides', scope: tides, at: noon + 9000, tool: 'bash', artifact: 'test', outcome: 'tests-passed' },
];
const journal = { read: () => JSON.stringify({ events, partial: false }) };
const ask = (action, payload) => vault({ action, ...payload }, journal);
const refuses = (promise, status, message) => assert.rejects(promise, (e) => e.status === status && message.test(e.message));

// Whether any value of any row in the schema holds the text, with compressed recordings unpacked.
const stored = (text) => sql('AH_LIBRARY', `
import gzip
seen = found = 0
cur.execute("SELECT table_name FROM user_tables WHERE table_name IN ('CHECKPOINTS', 'CHECKPOINT_BLOBS', 'CHECKPOINT_WRITES', 'STORE_VAULT')")
tables = [table for table, in cur]
oracledb.defaults.fetch_lobs = False
for table in tables:
    for row in conn.cursor().execute(f'SELECT * FROM {table}'):
        for value in row:
            if isinstance(value, bytes):
                at = value.find(b'\\x1f\\x8b')
                value = (gzip.decompress(value[at:]) if at >= 0 else value).decode(errors='replace')
            seen += 1
            found += args[0] in str(value)
print(json.dumps({'seen': seen, 'found': found}))`, text);
function nowhere(text) {
  const { seen, found } = JSON.parse(stored(text));
  assert.ok(seen > 0);
  assert.equal(found, 0, 'private text was stored');
}

test('the command line loads the model, reports health and refuses a schema that is in use', () => {
  assert.match(cli('AH_LIBRARY', 'load-model', onnx), /Loaded ALL_MINILM_L6_V2/);
  const report = cli('AH_LIBRARY', 'doctor');
  assert.match(report, /empty, set up on first use[\s\S]*384 dimensions/);
  assert.ok(!report.includes(secret) && !report.includes(address));
  assert.throws(() => cli('AH_TAKEN', 'doctor'), (e) => /already holds other tables/.test(e.stderr) && !e.stderr.includes(secret));
});

test('a cartridge is masked, checkpointed, found by meaning and given back whole', async () => {
  assert.deepEqual(await ask('status'), { enabled: true, ready: true });
  const frames = Array.from({ length: 400 }, (_, i) => ({ at: 1000 + i * 1000, workers: Array.from({ length: 30 }, (_, n) => ({
    id: `real-${n}`, name: raw, project: raw, parent: n ? 'real-0' : null, role: n ? 'agent' : 'lead', state: 'running', at: 1000 + i * 1000,
    tool: 'bash', intent: raw, events: [{ at: 1000 + i * 1000, state: 'running', tool: 'bash', outcome: 'ok', intent: raw }] })) }));
  const cartridge = makeCartridge(frames, { mode: 'educational', title: 'The night mail upload', summary: `The disk was full. api_key=${raw}`,
    tags: ['storage'], notes: [{ at: 5000, kind: 'note', text: `Seen in /home/${raw}/logs` }] });
  assert.ok(JSON.stringify(cartridge).length > 1_000_000, 'larger than any inline value');
  const saved = await ask('saveCartridge', { cartridge });
  assert.equal(saved.masked, 2);
  assert.ok(saved.checkpoints >= 4, 'one after every step');
  assert.deepEqual(await ask('saveCartridge', { cartridge }), saved, 'the same cartridge is kept once');
  await ask('saveCartridge', { cartridge: makeCartridge(frames.slice(0, 2), { mode: 'educational', title: 'Choosing curtains for the lounge' }) });

  const { items } = await ask('listCartridges', { query: 'we ran out of space while sending files' });
  assert.equal(items[0].id, saved.id);
  assert.ok(items[0].score > items[1].score);
  assert.equal((await ask('listCartridges', { query: '' })).items[1].id, saved.id, 'newest first without a query');
  stop(); // Another process reads it.
  const { cartridge: loaded } = await ask('loadCartridge', { id: saved.id });
  assert.deepEqual(loaded, { ...cartridge, summary: 'The disk was full. api_key=…', notes: [{ ...cartridge.notes[0], text: 'Seen in /home/…/logs' }] });
  assert.ok(JSON.parse(stored('night mail')).found, 'the search looks in the right place');
  nowhere(raw);

  await ask('removeCartridge', { id: saved.id });
  await refuses(ask('loadCartridge', { id: saved.id }), 404, /no longer/);
  await refuses(ask('saveCartridge', { cartridge: { ...cartridge, extra: 1 } }), 400, /unknown field/);
});

test('a package waits for approval in Oracle, is reused, handed over, retired and replaced', async () => {
  const draft = { scope: tides, project: 'tides', title: 'Uploads stop when the volume fills', problem: 'Large uploads end early.',
    solution: `Rotate the logs first.\n${'Then retry. '.repeat(700)}\npassword=${raw}`, applies: 'Linux', version: 'a1b2c3', tags: ['upload'], evidence: ['e2'] };
  await refuses(ask('preparePackage', { ...draft, evidence: ['e3'] }), 409, /for this checkout/);
  await refuses(ask('preparePackage', { ...draft, scope: 'tides', evidence: [] }), 400, /Unknown shelf/);
  const { ticket, masked, preview } = await ask('preparePackage', draft);
  assert.equal(masked, 1);
  assert.match(preview.solution, /password=…$/);
  const search = async (scope, query = '', stale = false) => (await ask('searchPackages', { scope, query, stale })).items;
  assert.deepEqual(await search(tides), [], 'not on the shelf yet');
  nowhere(raw);
  stop(); // The draft waits in Oracle, not in the process.
  const { package: item } = await ask('approvePackage', { ticket });
  const seen = { scope: tides, at: noon, began: noon - 5000, event: 'e2', tool: 'bash' };
  assert.deepEqual([item.evidence, item.files, item.uses], [[seen], ['f1'], 0], 'as the journal tells it');
  await refuses(ask('approvePackage', { ticket }), 404, /expired/);

  const tea = { ...draft, title: 'Tea goes cold on the bridge', problem: '', solution: 'Use a lid.', evidence: [], files: ['f9'] };
  await ask('discardPackage', { ticket: (await ask('preparePackage', tea)).ticket });
  const { package: plain } = await ask('approvePackage', { ticket: (await ask('preparePackage', tea)).ticket });
  assert.deepEqual([plain.evidence, plain.files], [[], []], 'a page cannot vouch for files itself');
  assert.deepEqual((await search(tides, 'no room left on the drive')).map(({ id }) => id), [item.id, plain.id]);

  // Another checkout, whatever its name, sees it only once it is handed over.
  assert.deepEqual(await search(twin, 'uploads'), []);
  await refuses(ask('usePackage', { scope: twin, id: item.id }), 404, /no longer/);
  const { package: copy } = await ask('handPackage', { scope: tides, id: item.id, to: twin, toProject: 'tides' });
  assert.deepEqual([copy.scope, copy.from.scope, copy.uses, copy.files, copy.evidence, copy.solution], [twin, tides, 0, [], [seen], item.solution]);
  await refuses(ask('handPackage', { scope: tides, id: item.id, to: twin, toProject: 'tides' }), 409, /already has a copy/);
  await refuses(ask('handPackage', { scope: tides, id: item.id, to: tides, toProject: 'tides' }), 400, /already on that shelf/);
  await ask('handPackage', { scope: tides, id: item.id, to: atlas, toProject: 'atlas' });
  assert.equal((await ask('usePackage', { scope: tides, id: item.id })).package.uses, 3, 'two handovers and a copy');
  assert.deepEqual((await ask('listShelves')).items.sort((a, b) => a.scope.localeCompare(b.scope)),
    [{ scope: tides, project: 'tides' }, { scope: twin, project: 'tides' }, { scope: atlas, project: 'atlas' }]);
  const { package: confirmed } = await ask('markPackage', { scope: twin, id: copy.id, status: 'current', evidence: ['e3'] });
  assert.deepEqual(confirmed.evidence.map(({ scope }) => scope), [tides, twin]);

  await refuses(ask('markPackage', { scope: tides, id: item.id, status: 'stale' }), 400, /reason/);
  await ask('markPackage', { scope: tides, id: item.id, status: 'stale', reason: 'The uploader changed' });
  assert.deepEqual((await search(tides, 'uploads')).map(({ id }) => id), [plain.id]);
  assert.equal((await search(twin, 'uploads'))[0].status, 'current', 'a copy is judged by its own shelf');
  assert.equal((await search(tides, 'uploads', true))[0].reason, 'The uploader changed');
  await refuses(ask('handPackage', { scope: tides, id: item.id, to: 'd'.repeat(16), toProject: 'maps' }), 409, /stale/);
  const { package: again } = await ask('markPackage', { scope: tides, id: item.id, status: 'current', evidence: ['e4'] });
  assert.deepEqual([again.reason, again.evidence.length, again.checkedAt], [undefined, 2, undefined]);
  assert.ok((await ask('markPackage', { scope: tides, id: item.id, status: 'current' })).package.checkedAt > 0);

  const next = await ask('preparePackage', { ...draft, solution: 'Upload in parts.', replaces: item.id });
  await ask('approvePackage', { ticket: next.ticket });
  assert.match((await search(tides, '', true)).find(({ id }) => id === item.id).reason, /^Replaced by/);
  await ask('removePackage', { scope: tides, id: item.id });
  await refuses(ask('usePackage', { scope: tides, id: item.id }), 404, /no longer/);
});

test('each showcase does what it teaches, and can be watched', async () => {
  const { items } = await ask('listShowcases');
  const facts = ({ result }) => Object.fromEntries(result.facts.map(({ label, value }) => [label, value]));
  const start = (showcase, input) => ask('startShowcase', { showcase, input });
  const go = ({ run }, input) => ask('continueShowcase', { run, input });
  const runs = {};

  let run = await start('persistence', 'Blue thread');
  assert.equal(run.status, 'waiting');
  stop();
  run = await go(run, 'Night train at ten');
  run = runs.persistence = await go(run, 'Finish');
  assert.equal(run.result.lines.at(-1), 'Read back from Oracle: Blue thread · Night train at ten');
  assert.deepEqual(facts(run), { 'Notes kept': '2', 'Connections used': '3' });

  run = await start('recovery', 'The last train leaves');
  assert.equal(run.status, 'broken');
  run = runs.recovery = await go(run);
  assert.deepEqual(facts(run), { '“Gather” ran': '1×', '“Count words” ran': '1×', '“Count characters” ran': '2×' });

  for (const [answer, after] of [['Decline', 'no'], ['Approve', 'yes']]) {
    run = await start('approval', 'Tea is ready');
    await refuses(go(run, 'Perhaps'), 400, /Choose/);
    run = runs.approval = await go(run, answer);
    assert.deepEqual(facts(run), { 'On the board while waiting': 'no', 'On the board now': after });
  }

  run = await go(await start('memory'), 'Who looks after the plants?');
  assert.match(run.result.lines[2], /ferns/);
  runs.memory = await go(run, 'Finish');
  runs.compression = run = await start('compression', 'Why did the upload fail?');
  assert.match(run.result.lines.join('\n'), /no space left on device/);
  const size = (label) => Number(facts(run)[label].replaceAll(',', ''));
  assert.ok(size('Characters after') < size('Characters before') / 4);
  assert.equal(facts(run)['Full log still in Oracle'], 'yes');
  runs.collaboration = run = await start('collaboration', 'Something that needs a little force');
  assert.match(run.result.lines.join('\n'), /firm nudge/);
  assert.deepEqual(Object.keys(runs).sort(), items.map(({ id }) => id).sort());

  for (const [showcase, { run, steps }] of Object.entries(runs)) {
    const { cartridge, steps: rail } = await ask('loadCheckpoint', { id: run });
    assert.deepEqual(rail, steps, showcase);
    for (const { at } of rail) assert.ok(cartridge.frames.some((frame) => frame.at === at), showcase);
    assert.ok(cartridge.frames.at(-1).workers.every(({ state }) => state === 'finished'), showcase);
    await refuses(go({ run }, 'x'), 409, /finished/);
  }
  const { cartridge } = await ask('loadCheckpoint', { id: runs.recovery.run });
  assert.ok(cartridge.notes.some(({ kind }) => kind === 'incident'), 'the failure is part of the recording');
  assert.equal((await ask('listCheckpoints', { query: 'breaker' })).items.length, 1);
  await ask('removeShowcase', { run: runs.memory.run });
  await refuses(ask('readShowcase', { run: runs.memory.run }), 404, /no longer/);
});

test('a graph of the operator’s own becomes steps without names or values, and no other thread can be named', async () => {
  sql('AH_LIBRARY', `
from typing import TypedDict
from langgraph.graph import END, START, StateGraph
from langgraph_oracledb.checkpoint.oracle import OracleSaver
class State(TypedDict, total=False):
    text: str
    rows: list
graph = StateGraph(State)
graph.add_node(args[0], lambda state: {'text': args[0], 'rows': [args[0]]})
graph.add_node('gate', lambda state: {'text': args[0] * 2})
graph.add_edge(START, args[0]); graph.add_edge(args[0], 'gate'); graph.add_edge('gate', END)
for thread in ('my-own-graph', 'not-offered'):
    graph.compile(checkpointer=OracleSaver(conn)).invoke({'text': args[0]}, {'configurable': {'thread_id': thread}})`, raw);
  const { items } = await ask('listCheckpoints', { query: 'your graph' });
  assert.equal(items.length, 1);
  const text = JSON.stringify(await ask('loadCheckpoint', { id: items[0].id }));
  assert.ok(!text.includes(raw) && !text.includes('my-own-graph') && !text.includes('approval'));
  assert.equal(JSON.parse(text).steps.length, 2);
  for (const id of ['not-offered', 'my-own-graph', '0'.repeat(32), "' OR 1=1 --"])
    await refuses(ask('loadCheckpoint', { id, thread_id: 'not-offered' }), id.length === 32 ? 404 : 400, /Unknown item|no longer/);
});

test('a lost connection is replaced without repeating or losing anything', async () => {
  const run = await ask('startShowcase', { showcase: 'approval', input: 'Tea' });
  sql('system', `
cur.execute("SELECT sid || ',' || serial# FROM v$session WHERE username = 'AH_LIBRARY'")
for session, in cur.fetchall():
    cur.execute(f"ALTER SYSTEM KILL SESSION '{session}' IMMEDIATE")`);
  assert.equal((await ask('continueShowcase', { run: run.run, input: 'Approve' })).status, 'done');
});

test('in the office: write, approve, find and retire a package, run a graph and watch it', async () => {
  const temp = mkdtempSync(join(tmpdir(), 'ah-library-')), sessions = join(temp, 'sessions');
  // Two checkouts with one name. In the first a test passes and its file is edited again.
  const record = (folder, steps) => {
    const cwd = join(temp, folder, 'lanterns'), path = join(cwd, 'lamp.js'), dir = join(sessions, `-${folder}-lanterns`);
    mkdirSync(cwd, { recursive: true });
    mkdirSync(dir, { recursive: true });
    let at = Date.now() - 60_000, n = 0;
    const rows = [], row = (r) => rows.push(JSON.stringify({ timestamp: new Date(at += 1000).toISOString(), ...r }));
    const kinds = {
      edit: ['edit', { path }, { path, op: 'update', diff: '+1|x', firstChangedLine: 1 }, 'ok'],
      test: ['bash', { command: 'node --test' }, { exitCode: 0 }, 'ℹ tests 5\nℹ pass 5\nℹ fail 0'],
    };
    row({ type: 'session', id: folder, cwd });
    row({ type: 'message', message: { role: 'user', content: [{ type: 'text', text: 'Hi' }] } });
    for (const step of steps) {
      const [name, args, details, text] = kinds[step], id = `c${++n}`;
      row({ type: 'message', message: { role: 'assistant', stopReason: 'toolUse', content: [{ type: 'toolCall', id, name, arguments: args }] } });
      row({ type: 'message', message: { role: 'toolResult', toolName: name, toolCallId: id, isError: false, details, content: [{ type: 'text', text }] } });
    }
    const file = join(dir, 'lead.jsonl');
    writeFileSync(file, rows.join('\n') + '\n');
    return idFor(file);
  };
  const crew = [record('work', ['edit', 'test', 'edit']), record('personal', ['edit'])];

  const office = await openOffice({ limit: 180_000, settings: { OMP_SESSIONS_DIR: sessions, ...vaultEnv('AH_LIBRARY') } });
  try {
    for (const id of crew) await fetch(`${office.origin}health`, { headers: { 'x-omp-session': `${idFor(sessions)}:${id}` } });
    await office.size(1280, 900);
    const until = async (expression, what) => {
      for (let n = 0; n < 200; n++) {
        if (await office.evaluate(expression)) return;
        await delay(100);
      }
      assert.fail(`${what}: ${await office.evaluate(`document.querySelector('.wing')?.innerText ?? document.body.innerText.slice(0, 400)`)} ${office.errors}`);
    };
    const shoot = async (label) => {
      if (process.env.SHOTS) writeFileSync(join(process.env.SHOTS, `${label}.png`), Buffer.from((await office.call('Page.captureScreenshot')).data, 'base64'));
    };
    const enter = async (room) => {
      await office.evaluate(`document.getElementById('building').click()`);
      await office.evaluate(`document.querySelector('dialog.ah-tower button[data-room="${room}"]').click()`);
      await until(`document.querySelector('.wing[data-room="${room}"]')?.dataset.state === 'ready'`, `The ${room} did not open`);
    };
    const press = (words, within = '.library') => office.evaluate(`[...document.querySelectorAll('${within} button')].find((b) => b.textContent.startsWith(${JSON.stringify(words)})).click()`);
    const fill = (fields) => office.evaluate(`for (const [name, value] of Object.entries(${JSON.stringify(fields)})) document.querySelector('.library-form').elements[name].value = value`);
    await office.call('Page.navigate', { url: office.origin });
    await until(`document.readyState === 'complete' && !document.getElementById('startup')`, 'The office did not open');
    await enter('library');
    await until(`/shelf is empty/.test(document.querySelector('.library')?.innerText)`, 'The shelves did not open');
    const labels = await office.evaluate(`[...document.querySelector('.library select').options].map((o) => o.text)`);
    assert.equal(labels.filter((label) => /^lanterns · checkout [0-9a-f]{4}$/.test(label)).length, 2, `${labels}`);
    assert.equal(new Set(labels).size, labels.length);
    const pickShelf = (test) => office.evaluate(`(() => { const list = document.querySelector('.library select'); list.focus();
      list.value = [...list.options].find((o) => /^lanterns/.test(o.text) && ${test}).value; list.dispatchEvent(new Event('change')); return list.value; })()`);
    await office.evaluate(`document.querySelector('.library > details').open = true`);
    // Only one of the two has a passing run to offer.
    const offered = `document.querySelectorAll('.library-proof input').length`;
    let first = await pickShelf('true');
    if (!(await office.evaluate(offered))) first = await pickShelf(`o.value !== '${first}'`);
    assert.equal(await office.evaluate(offered), 1, 'The passing run is not offered');
    assert.match(await office.evaluate(`document.querySelector('.library').innerText`), /Another checkout is also named lanterns/);
    await office.evaluate(`document.querySelector('.library-proof input').click()`);
    await fill({ title: 'Lanterns flicker', problem: 'They go out in the wind.', solution: '<img src=x onerror=alert(1)>\ntoken=abc123', tags: 'light, wind' });
    await press('Prepare');
    await until(`/1 part looked like a secret/.test(document.querySelector('.library-preview').innerText)`, 'No preview');
    await shoot('library-preview');
    await press('Put it on the shelf');
    await until(`document.querySelectorAll('.library-card details').length === 1`, 'Not on the shelf');
    await office.evaluate(`document.querySelector('.library-card details').open = true`);
    const card = await office.evaluate(`document.querySelector('.library-card').innerText`);
    assert.match(card, /Tests passed .*seen by the journal/);
    assert.match(card, /A file behind this was edited .*after its tests began/);
    assert.match(card, /<img src=x onerror=alert\(1\)>\ntoken=…/);
    await shoot('library-card');
    await pickShelf(`o.value !== '${first}'`);
    await until(`/shelf is empty/.test(document.querySelector('.library').innerText)`, 'The namesake sees it as well');
    assert.equal(await office.evaluate(offered), 0, 'nor is its test run offered there');
    await pickShelf(`o.value === '${first}'`);
    await until(`document.querySelectorAll('.library-card details').length === 1`, 'It did not come back');
    await office.evaluate(`document.querySelector('.library-card details').open = true`);
    await press('Mark stale');
    await until(`/Say why/.test(document.querySelector('.library-card').innerText)`, 'It asked for no reason');
    await office.evaluate(`document.querySelector('.library-card input').value = 'New lamps'`);
    await press('Mark stale');
    await until(`/Stale: New lamps/.test(document.querySelector('.library-card').innerText)`, 'Not marked');

    await office.evaluate(`[...document.querySelectorAll('.library-list > li')].find((li) => /Trip the breaker/.test(li.innerText)).querySelector('button').click()`);
    await until(`/stopped by an error/.test(document.querySelector('.library-run').innerText)`, 'The breaker did not trip');
    await press('Recover', '.library-run');
    await until(`/2×/.test(document.querySelector('.library-run').innerText)`, 'It did not recover');
    await office.evaluate(`document.querySelector('.library-run').scrollIntoView({ block: 'center' })`);
    await shoot('library-run');
    await office.size(390, 844);
    assert.ok(await office.evaluate(`document.querySelector('.wing').scrollWidth <= document.querySelector('.wing').clientWidth`), 'fits a phone');
    await shoot('library-phone');
    await office.size(1280, 900);
    await press('Watch it in the office', '.library-run');
    await until(`!document.querySelector('.wing') && document.getElementById('source').dataset.mode === 'replay'`, 'It did not play');

    // The arcade over the same database: save, find by meaning, load, run a lesson, open checkpoints.
    await office.call('Page.navigate', { url: `${office.origin}?again` });
    await until(`location.search === '?again' && document.readyState === 'complete' && !document.getElementById('startup')`, 'The office did not open again');
    await enter('arcade');
    const key = (action, within = '') => office.evaluate(`document.querySelector('.arcade-library ${within} [data-action="${action}"]').click()`);
    const says = (pattern, what, at = '.arcade-library') => until(`${pattern}.test(document.querySelector('${at}').innerText) && !document.querySelector('.arcade-library[aria-busy]')`, what);
    await until(`document.querySelector('.arcade-library [data-action=library]')?.checkVisibility()`, 'No library in the arcade');
    await key('library');
    await says('/Choosing curtains/', 'The saved cartridges are not listed');
    await key('save');
    await says('/Saved to Oracle/', 'Not saved', '.arcade-status');
    const lesson = await office.evaluate(`document.querySelector('.arcade-desk input[name=title]').value`);
    await office.evaluate(`document.querySelector('.arcade-search input[name=query]').value = 'a graph that goes on after its process stopped'`);
    await office.evaluate(`document.querySelector('.arcade-search input[name=query]').form.requestSubmit()`);
    await until(`document.querySelector('.arcade-found li strong')?.textContent === ${JSON.stringify(lesson)} && /% similar/.test(document.querySelector('.arcade-found li').innerText)`, 'Not found by meaning');
    await key('load', '.arcade-found');
    await says('/Loaded from Oracle/', 'Not loaded', '.arcade-status');
    assert.equal(await office.evaluate(`document.querySelector('.arcade-desk input[name=title]').value`), lesson);
    await office.evaluate(`document.querySelector('.arcade-rack [data-lesson=recovery]').click()`);
    await until(`!document.querySelector('.arcade-library [data-action=run]').disabled`, 'The lesson cannot be run');
    await key('run');
    await says('/Stopped/', 'The lesson did not stop', '.arcade-bench');
    await key('answer', '.arcade-bench');
    await says('/2×/', 'The lesson did not recover', '.arcade-bench');
    await key('load', '.arcade-bench');
    await until(`document.querySelectorAll('.arcade-rail li').length === 4`, 'Its checkpoints are not under the machine');
    await office.evaluate(`document.querySelector('.arcade-rail').scrollIntoView({ block: 'center' })`);
    await shoot('arcade-checkpoints');
    await office.evaluate(`document.querySelector('.arcade-rack [data-lesson=memory]').click()`);
    await until(`!document.querySelector('.arcade-library [data-action=run]').disabled`, 'The lesson cannot be run');
    await key('run');
    await until(`document.querySelector('.arcade-bench input[name=answer]')`, 'No question can be asked');
    await office.evaluate(`(() => { const box = document.querySelector('.arcade-bench input[name=answer]'); box.value = 'Who looks after the plants?'; box.form.requestSubmit(); })()`);
    await says('/similar · Rosa waters the ferns/', 'The question found nothing', '.arcade-bench');
    await office.evaluate(`document.querySelector('.arcade-search input[name=query]').value = 'your graph'`);
    await key('checkpoints');
    await says('/Your graph 1/', 'The operator’s own graph is not listed');
    await key('load', '.arcade-found');
    await until(`document.querySelectorAll('.arcade-rail li').length === 2`, 'The operator’s graph is not under the machine');
    assert.ok(!(await office.evaluate('document.body.innerText')).includes(raw));
    assert.deepEqual(office.errors, []);
  } finally {
    await office.close();
    rmSync(temp, { recursive: true, force: true });
  }
});
