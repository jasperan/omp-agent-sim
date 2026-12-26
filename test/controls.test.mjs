import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A private home with a fake tmux and ps: no real terminal is ever touched.
// HOME has to be set before the relay is loaded.
const home = realpathSync(mkdtempSync(join(tmpdir(), 'after-hours-'))),
  bin = join(home, 'bin'),
  stage = join(home, 'stage.json'),
  calls = join(home, 'calls');
mkdirSync(bin);
writeFileSync(
  join(bin, 'tmux'),
  `#!${process.execPath}
const fs = require('node:fs'), args = process.argv.slice(2);
const { pane, clients, after } = JSON.parse(fs.readFileSync(${JSON.stringify(stage)}));
if (args[0] === 'display-message') console.log(pane);
if (args[0] === 'list-clients') console.log(clients.join('\\n'));
if (args[0] === 'switch-client') {
  fs.appendFileSync(${JSON.stringify(calls)}, JSON.stringify(args) + '\\n');
  console.log(after ?? args[4] + ' ' + args[2]);
}
`,
  { mode: 0o755 },
);
writeFileSync(join(bin, 'ps'), '#!/bin/sh\necho "pts/7   "\n', { mode: 0o755 });
Object.assign(process.env, {
  HOME: home,
  PATH: bin,
  AFTER_HOURS_CONTROL: '1',
  OMP_AGENT_SIM_AUTOSTART: '0',
});

const { default: afterHours } = await import('../server/extension.mjs');
const { createRelay, listenAs, sessionId } = await import('../server/relay.mjs');
const { createControls, recordedChanges } = await import('../server/controls.mjs');
const { ask, diffLines } = await import('../web/panels/controls.js');

const mainId = sessionId(join(home, 'main.jsonl')),
  subId = sessionId(join(home, 'sub.jsonl')),
  oldId = 'c'.repeat(16),
  cwd = '/srv/grove',
  sent = [],
  closers = [];
let entries, controls;

function connect(name, kind) {
  const handlers = [];
  afterHours({
    registerCommand() {},
    on: (event, handler) => handlers.push([event, handler]),
    logger: { warn() {} },
    sendUserMessage: (text) => void sent.push(text),
  });
  const ctx = {
    agent: { kind },
    cwd,
    sessionManager: { getSessionFile: () => join(home, name), getEntries: () => entries },
    isIdle: () => true,
    setInterval() {},
    clearTimer() {},
  };
  const fire = (event) => handlers.forEach(([on, handler]) => on === event && handler({}, ctx));
  fire('session_start');
  closers.push(() => fire('session_shutdown'));
}
const call = (name, body) =>
  new Promise((done) => controls[name](body, (status, error, result) => done({ status, error, ...result })));
const switched = () =>
  existsSync(calls)
    ? readFileSync(calls, 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
    : [];
const show = (clients, extra) =>
  writeFileSync(stage, JSON.stringify({ pane: '%5 0 $2 /dev/pts/7', clients, ...extra }));

before(async () => {
  connect('main.jsonl', 'main');
  connect('sub.jsonl', 'sub');
  // How an extension without these actions answers a request with no message ID.
  const old = listenAs(
    oldId,
    () => ({ ok: false, error: 'Nothing was sent.' }),
    () => {},
  );
  closers.push(() => old.close());
  let relay;
  await new Promise((done) => {
    relay = createRelay(() => relay?.ids().length === 3 && done());
  });
  controls = createControls(relay);
});
after(() => {
  for (const close of closers) close();
  rmSync(home, { recursive: true, force: true });
});
beforeEach(() => {
  entries = [];
  sent.length = 0;
  rmSync(calls, { force: true });
  Object.assign(process.env, { TMUX: '/tmp/some where/sock,12,0', TMUX_PANE: '%5' });
  show(['0 0 200 $1 /dev/pts/1', '0 0 100 $2 /dev/pts/2']);
});

test('a terminal already on the session is preferred over a more recent one', async () => {
  // Extra fields must not influence which pane is shown.
  const reply = await call('terminal', { id: mainId, pane: '%9', client: '/dev/pts/9' });
  assert.deepEqual([reply.status, reply.focused, reply.shared], [200, true, false]);
  assert.deepEqual(switched()[0].slice(0, 5), ['switch-client', '-c', '/dev/pts/2', '-t', '%5']);
});

test('otherwise the most recent interactive terminal moves, never a viewer or a program', async () => {
  show(['0 1 900 $2 /dev/pts/8', '1 0 800 $2 client-4', '0 0 90 $1 /dev/pts/1', '0 0 300 $3 /dev/pts/3']);
  assert.equal((await call('terminal', { id: subId })).shared, true);
  assert.deepEqual(
    switched().map((args) => args[2]),
    ['/dev/pts/3'],
  );
});

test('without a usable terminal the reply says how to attach one', async () => {
  show(['0 1 900 $2 /dev/pts/8']);
  const reply = await call('terminal', { id: mainId });
  assert.deepEqual(
    [reply.status, reply.focused, reply.attach],
    [200, false, "tmux -S '/tmp/some where/sock' attach -t %5"],
  );
  assert.deepEqual(switched(), []);
});

for (const [name, arrange] of [
  ['the session is outside tmux', () => delete process.env.TMUX],
  ['the pane variable is not a pane', () => (process.env.TMUX_PANE = '%5;kill-server')],
  ['the pane belongs to another terminal', () => show(['0 0 1 $2 /dev/pts/1'], { pane: '%5 0 $2 /dev/pts/70' })],
  ['the pane is gone', () => show(['0 0 1 $2 /dev/pts/1'], { pane: '  ' })],
])
  test(`no terminal moves when ${name}`, async () => {
    arrange();
    const { status, error } = await call('terminal', { id: mainId });
    assert.equal(status, 502);
    assert.ok(error);
    assert.deepEqual(switched(), []);
  });

test('a switch that tmux did not carry out is not reported as done', async () => {
  show(['0 0 1 $2 /dev/pts/1'], { after: '%6 /dev/pts/1' });
  const { status, focused } = await call('terminal', { id: mainId });
  assert.deepEqual([status, focused], [502, undefined]);
});

test('unknown and older sessions neither open, reveal nor receive anything', async () => {
  for (const action of ['terminal', 'changes']) {
    assert.equal((await call(action, { id: 'f'.repeat(16) })).status, 404);
    const old = await call(action, { id: oldId });
    assert.equal(old.status, 502);
    assert.match(old.error, /older/);
  }
  assert.deepEqual([switched(), sent], [[], []]);
});

const record = (message, second = 1) => ({
  type: 'message',
  timestamp: new Date(Date.UTC(2026, 0, 5, 9, 0, second)).toISOString(),
  message,
});
const result = (toolName, details, isError = false, toolCallId) =>
  record({ role: 'toolResult', toolName, toolCallId, isError, details, content: [{ text: 'private output' }] });
const edit = (path, extra) => ({ path, op: 'update', diff: ' 1|a\n-2|b\n+2|c\n+3|d', oldText: 'private', ...extra });
const write = (path, content, details, isError) => [
  record({
    role: 'assistant',
    content: [{ type: 'toolCall', id: 'w', name: 'write', arguments: { path, content } }],
  }),
  result('write', details, isError, 'w'),
];

test('changes cross the relay with their diffs and nothing else from the session', async () => {
  entries = [
    record({ role: 'user', content: 'private prompt' }),
    ...write('new.js', 'x'.repeat(20_000) + '\n', { resolvedPath: '/srv/grove/new.js' }),
    // Together these exceed what a request may hold.
    ...Array.from({ length: 5 }, () => result('edit', edit('/srv/grove/src/a.js', { diff: '+1|abc\n'.repeat(3000) }))),
    result('bash', { command: 'private command', changes: [] }),
  ];
  const { status, changes, total } = await call('changes', { id: mainId });
  assert.deepEqual([status, total, changes.length], [200, 6, 6]);
  assert.deepEqual([changes[0].path, changes[0].added, changes[0].removed], ['src/a.js', 3000, 0]);
  assert.deepEqual([changes[5].kind, changes[5].text.length], ['written', 20_001]);
  assert.doesNotMatch(JSON.stringify(changes), /private|srv/);
});

test('only confirmed changes to project files are listed', () => {
  const artifact = '/home/u/.omp/2026-01-05T09-00-00-000Z_ab12/local/plan.md';
  const { recorded } = recordedChanges(
    [
      result('edit', edit('failed.js'), true),
      result('edit', { rejected: 'x', perFileResults: [edit('kept.js'), edit('refused.js', { rejected: 'x' })] }, true),
      result('edit', edit('gone.js', { op: 'delete', diff: '' })),
      result('edit', edit(artifact)),
      result('edit', edit(artifact, { op: 'delete' })),
      ...write('failed.txt', 'x', { resolvedPath: '/srv/grove/failed.txt' }, true),
      ...write('agent://Fern', 'private', { resolvedPath: '/srv/grove/agent' }),
      ...write('local://plan.md', 'private', { resolvedPath: artifact }),
      result('bash', {
        changes: [
          { tool: 'edit', mode: 'execute', exitCode: 1, inner: edit('exit.js') },
          { tool: 'edit', mode: 'preview', exitCode: 0, inner: edit('preview.js') },
          { tool: 'edit', mode: 'execute', exitCode: 0, inner: edit('shell.js', { sourcePath: 'before.js' }) },
          {
            tool: 'write',
            mode: 'execute',
            exitCode: 0,
            args: { path: 'shell.txt', content: 'hi' },
            inner: { resolvedPath: '/srv/grove/shell.txt' },
          },
        ],
      }),
      result('bash', {
        async: { state: 'running' },
        changes: [{ tool: 'edit', mode: 'execute', exitCode: 0, inner: edit('later.js') }],
      }),
      { type: 'custom', customType: 'job_result', timestamp: 'never', data: {} },
      {
        ...record(),
        type: 'custom',
        customType: 'job_result',
        data: { result: { details: { changes: [{ tool: 'edit', mode: 'execute', exitCode: 0, inner: edit('/etc/x') }] } } },
      },
    ],
    cwd,
  );
  assert.deepEqual(
    recorded.map(({ kind, path, from, outside }) => [kind, path, from, outside]),
    [
      ['edited', 'x', undefined, true],
      ['written', 'shell.txt', undefined, undefined],
      ['edited', 'shell.js', 'before.js', undefined],
      ['deleted', 'gone.js', undefined, undefined],
      ['edited', 'kept.js', undefined, undefined],
    ],
  );
  assert.deepEqual([recorded[4].added, recorded[4].removed], [2, 1]);
});

test('long changes are shortened at a line and long histories keep the newest', () => {
  const line = '+1|' + 'x'.repeat(96) + '\n';
  const long = Array.from({ length: 70 }, (_, i) => result('edit', edit(`f${i}.js`, { diff: line.repeat(1000) })));
  const { recorded, total } = recordedChanges(long, cwd);
  assert.deepEqual([total, recorded.length, recorded[0].path], [70, 50, 'f69.js']);
  const [first] = recorded;
  assert.deepEqual([first.cut, first.added, (first.text.length + 1) % line.length], [true, 1000, 0]);
  assert.ok(recorded.reduce((sum, { text = '' }) => sum + text.length, 0) <= 400_000);
  assert.deepEqual([recorded.at(-1).cut, recorded.at(-1).text], [true, undefined]);
  const omitted = recordedChanges([result('edit', edit('big.js', { diff: '', diffOmitted: true }))], cwd).recorded[0];
  assert.deepEqual([omitted.kind, omitted.text, omitted.added, omitted.cut], ['edited', undefined, undefined, undefined]);
});

test('the page asks only on this computer and only by session', async () => {
  const posts = [];
  const request = async (path, { body }) => {
    posts.push([path, JSON.parse(body)]);
    return new Response(JSON.stringify({ ok: true, focused: true }));
  };
  assert.equal((await ask('./terminal', mainId, { request, host: 'office.example.ts.net' })).ok, false);
  assert.deepEqual(posts, []);
  assert.equal((await ask('./terminal', mainId, { request, host: '127.0.0.1' })).focused, true);
  assert.deepEqual(posts, [['./terminal', { id: mainId }]]);
  const broken = await ask('./changes', mainId, { request: async () => new Response(''), host: 'localhost' });
  assert.equal(broken.ok, false);
  assert.ok(broken.error);
});

test('diff lines keep their text and are told apart by their first column', () => {
  assert.deepEqual(diffLines(' 1|+a\n-2|b\n+2|\n\n 9|c'), [
    { text: ' 1|+a', kind: 'same' },
    { text: '-2|b', kind: 'removed' },
    { text: '+2|', kind: 'added' },
    { text: '', kind: 'same' },
    { text: ' 9|c', kind: 'same' },
  ]);
});
