import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A private home, a fake tmux and a fake omp: no real session is ever contacted
// or started. HOME has to be set before the relay is loaded.
const home = realpathSync(mkdtempSync(join(tmpdir(), 'after-hours-'))),
  bin = join(home, 'bin'),
  calls = join(home, 'calls'),
  pane = join(home, 'pane'),
  // tmux would run this as a command if it were passed as a format.
  project = join(home, '#(touch pwned) $(id) project');
mkdirSync(bin);
mkdirSync(project);
writeFileSync(
  join(bin, 'tmux'),
  `#!${process.execPath}
const fs = require('node:fs'), args = process.argv.slice(2);
if (args[0] === 'new-session') fs.appendFileSync(${JSON.stringify(calls)}, JSON.stringify({ args, cwd: process.cwd() }) + '\\n');
else if (fs.existsSync(${JSON.stringify(pane)})) process.stdout.write(fs.readFileSync(${JSON.stringify(pane)}));
else process.exit(1);
`,
  { mode: 0o755 },
);
writeFileSync(join(bin, 'omp'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
Object.assign(process.env, {
  HOME: home,
  PATH: bin,
  AFTER_HOURS_CONTROL: '1',
  AFTER_HOURS_DATA: join(home, 'data'),
  OMP_AGENT_SIM_AUTOSTART: '0',
  OMP_SESSIONS_DIR: join(home, 'sessions'),
});

const { default: afterHours } = await import('../server/extension.mjs');
const { listenAs, sessionId } = await import('../server/relay.mjs');

const mainFile = join(home, 'main.jsonl'),
  subFile = join(home, 'sub.jsonl'),
  oldId = 'c'.repeat(16),
  sent = [],
  closers = [];
let server, port;

function connect(file, kind) {
  const handlers = [];
  afterHours({
    registerCommand() {},
    on: (name, handler) => handlers.push([name, handler]),
    logger: { warn() {} },
    sendUserMessage: (text) => void sent.push(text),
  });
  const ctx = {
    agent: { kind },
    cwd: project,
    sessionManager: { getSessionFile: () => file },
    isIdle: () => true,
    setInterval() {},
    clearTimer() {},
  };
  const fire = (event) => {
    for (const [name, handler] of handlers) if (name === event) handler({}, ctx);
  };
  fire('session_start');
  closers.push(() => fire('session_shutdown'));
}

function post(path, body, headers = {}) {
  const text = JSON.stringify(body),
    origin = `http://127.0.0.1:${port}`;
  const all = {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(text),
    'X-After-Hours': '1',
    'Sec-Fetch-Site': 'same-origin',
    Origin: origin,
    Referer: origin + '/',
    ...headers,
  };
  for (const name of Object.keys(all)) if (all[name] === undefined) delete all[name];
  return new Promise((done, fail) => {
    const req = request({ host: '127.0.0.1', port, path, method: 'POST', headers: all }, async (res) => {
      let reply = '';
      for await (const chunk of res) reply += chunk;
      done({ status: res.statusCode, body: JSON.parse(reply) });
    });
    req.on('error', fail);
    req.end(text);
  });
}
const started = () =>
  existsSync(calls)
    ? readFileSync(calls, 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
    : [];

before(async () => {
  connect(mainFile, 'main');
  connect(subFile, 'sub');
  // How an extension without launch support answers an ID that is not its own.
  const old = listenAs(
    oldId,
    ({ id }) => (id === oldId ? { ok: true } : { ok: false, error: 'Nothing was sent.' }),
    () => {},
  );
  closers.push(() => old.close());

  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  ({ port } = probe.address());
  probe.close();
  await once(probe, 'close');
  server = spawn(process.execPath, [new URL('../server.mjs', import.meta.url).pathname], {
    env: { ...process.env, OMP_AGENT_SIM_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => assert.fail('the server did not start')),
  ]);
  // The relay links to sessions in the background; an unlinked one answers 404.
  for (const id of [sessionId(mainFile), sessionId(subFile), oldId])
    while ((await post('/steer', { id, text: 'ready', mode: 'steer' })).status === 404)
      await new Promise((done) => setTimeout(done, 50));
});
after(() => {
  server?.kill();
  for (const close of closers) close();
  rmSync(home, { recursive: true, force: true });
});
beforeEach(() => {
  sent.length = 0;
  rmSync(calls, { force: true });
  writeFileSync(pane, '0\n');
});

test('the page names one release of its files, which browsers may keep and nothing else', async () => {
  const get = (path) => fetch(`http://127.0.0.1:${port}${path}`);
  const page = await get('/'), html = await page.text();
  assert.equal(page.headers.get('cache-control'), 'no-store');
  const paths = [...html.matchAll(/(?:href|src)="([^"]+\.(?:js|css|svg))"/g)].map(([, path]) => path);
  assert.ok(paths.length > 60 && paths.every((path) => /^v\/[0-9a-f]{16}\/(?:\w+\/)?[\w-]+\.\w+$/.test(path)));
  const script = await get('/' + paths.find((path) => path.endsWith('/office.js')));
  assert.match(script.headers.get('cache-control'), /immutable/);
  assert.equal(script.headers.get('content-encoding'), 'gzip');
  assert.equal(await script.text(), readFileSync(new URL('../web/office.js', import.meta.url), 'utf8'));
  assert.equal((await get('/v/0000000000000000/office.js')).status, 404);
  for (const path of ['/server.mjs', '/server/index.mjs', '/package.json', `/${paths[0].slice(0, 19)}index.html`]) assert.equal((await get(path)).status, 404);
});

test('a launch opens a fresh session in the folder of the chosen session', async () => {
  // Extra fields must not influence what runs or where.
  const { status, body } = await post('/launch', { id: sessionId(mainFile), cwd: '/', args: ['--resume'] });
  assert.equal(status, 200);
  assert.deepEqual(Object.keys(body).sort(), ['ok', 'session']);
  const [call, ...rest] = started();
  assert.equal(rest.length, 0);
  assert.equal(call.cwd, project);
  assert.ok(!call.args.some((arg) => arg.includes('project')), 'tmux would expand a folder passed as an argument');
  assert.equal(call.args[call.args.indexOf('-s') + 1], body.session);
  assert.ok(call.args.includes('AFTER_HOURS_CONTROL=1'));
  // A bare omp could resume a session that is still open elsewhere.
  const [omp, flag, id] = call.args.slice(-3);
  assert.equal(omp, join(bin, 'omp'));
  assert.equal(flag, '--session-id');
  assert.match(id, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  assert.deepEqual(sent, []);
});

for (const [name, output] of [
  ['its terminal is gone', undefined],
  ['its pane is dead', '1\n'],
])
  test(`a session that ends at once is not reported as started when ${name}`, async () => {
    if (output) writeFileSync(pane, output);
    else rmSync(pane);
    const { status, body } = await post('/launch', { id: sessionId(mainFile) });
    assert.equal(status, 502);
    assert.equal(body.ok, false);
    assert.ok(body.error);
  });

test('two requests at once start only one session', async () => {
  const id = sessionId(mainFile);
  const replies = await Promise.all([post('/launch', { id }), post('/launch', { id })]);
  assert.deepEqual(replies.map(({ status }) => status).sort(), [200, 502]);
  assert.equal(started().length, 1);
});

test('subagents, unknown sessions and older extensions start nothing', async () => {
  for (const [id, status] of [
    [sessionId(subFile), 502],
    ['f'.repeat(16), 404],
    ['../main', 400],
    [oldId, 502],
  ]) {
    const reply = await post('/launch', { id });
    assert.equal(reply.status, status, id);
    assert.equal(reply.body.ok, false);
  }
  assert.match((await post('/launch', { id: oldId })).body.error, /older/);
  assert.deepEqual(started(), []);
  assert.deepEqual(sent, []);
});

for (const path of ['/launch', '/steer'])
  test(`${path} answers only the office page opened directly on this computer`, async () => {
    const message = { id: sessionId(mainFile), text: 'hello', mode: 'steer' };
    for (const headers of [
      { Origin: undefined },
      { Origin: 'http://example.com' },
      { Referer: undefined },
      { 'Sec-Fetch-Site': 'cross-site' },
      { 'Sec-Fetch-Site': undefined },
      { 'X-After-Hours': undefined },
      { 'X-Forwarded-For': '203.0.113.7' },
      { Forwarded: 'for=203.0.113.7' },
    ])
      assert.equal((await post(path, message, headers)).status, 403, JSON.stringify(headers));
    assert.deepEqual(started(), []);
    assert.deepEqual(sent, []);
  });

test('a message from the office page still arrives', async () => {
  const { status, body } = await post('/steer', { id: sessionId(mainFile), text: 'hello', mode: 'steer' });
  assert.equal(status, 200);
  assert.deepEqual(body, { ok: true });
  assert.deepEqual(sent, ['hello']);
});
