import test from 'node:test';
import assert from 'node:assert/strict';
import { Postmarks, attachPostmarks } from '../server/postmarks.mjs';

const start = Date.parse('2026-01-05T09:00:00Z');
const main = { id: 'm1', name: 'grove', project: 'grove', parent: null };
const agent = (name, parent = 'm1') => ({ id: `${parent}-${name}`, name, project: 'grove', parent });

function desk(who, cwd = '/srv/grove') {
  const marks = new Postmarks(who);
  let calls = 0;
  const push = (at, record) => marks.push({ timestamp: new Date(start + at).toISOString(), ...record });
  const result = (at, toolName, details, isError, toolCallId) =>
    push(at, { type: 'message', message: { role: 'toolResult', toolName, toolCallId, isError, details, content: [] } });
  if (cwd) push(0, { type: 'session', cwd });
  return {
    marks,
    push,
    result: (at, toolName, details, isError = false) => result(at, toolName, details, isError, `c${++calls}`),
    write(at, path, details, isError = false, body = 'private words') {
      const id = `c${++calls}`;
      const content = [{ type: 'toolCall', id, name: 'write', arguments: { path, content: body } }];
      push(at, { type: 'message', message: { role: 'assistant', stopReason: 'toolUse', content } });
      result(at, 'write', details, isError, id);
    },
    send(at, to, receipts = [{ to, outcome: 'injected' }], from = who.parent ? who.name : 'Main', body) {
      const details = { message: { op: 'send', from, to, receipts }, touchesNoFiles: true };
      this.write(at, `agent://${to}`, details, false, body);
    },
    say(at, to, body) {
      this.send(at, to, undefined, undefined, body);
    },
    // How OMP hands a parent's message to an agent in the middle of a turn.
    steer: (at, from, body = 'private words') =>
      push(at, { type: 'message', message: { role: 'user', content: 'private words', parentIrc: { from, body } } }),
    receive: (at, from, extra) =>
      push(at, {
        type: 'custom_message',
        customType: 'irc:incoming',
        content: 'private words',
        details: { id: 'a1', from, message: 'private words', ...extra },
      }),
  };
}
const names = ({ marks }) => marks.edits.map((e) => e.name);
const update = (path, extra) => ({ path, op: 'update', diff: '+1|x', firstChangedLine: 1, ...extra });
// The watcher builds a fresh worker for every snapshot.
const snapshot = (...pairs) => {
  const workers = pairs.map(([who, { marks }]) => ({ ...who, mail: marks.mail, edits: marks.edits }));
  attachPostmarks(workers);
  return Object.fromEntries(workers.map((w) => [w.name, w]));
};
const route = (at, from, to) => ({ at: start + at, from: from.id, to: to.id });
const arrived = (...args) => ({ ...route(...args), received: true });

test('confirmed writes and edits become postmarks without directories or content', () => {
  const d = desk(agent('Fern'));
  d.write(1000, 'src/a.js', { resolvedPath: '/srv/grove/src/a.js' });
  d.result(2000, 'edit', update('/srv/grove/src/a.js', { oldText: 'private words', newText: 'private words' }));
  d.result(3000, 'edit', { diff: 'x', perFileResults: [update('/srv/grove/b.js'), update('/srv/grove/c.js')] });
  assert.deepEqual(names(d), ['a.js', 'a.js', 'b.js', 'c.js']);
  const [written, edited] = d.marks.edits;
  assert.deepEqual(Object.keys(written).sort(), ['at', 'key', 'name']);
  assert.equal(written.key, edited.key);
  assert.equal(edited.at, start + 2000);
  assert.doesNotMatch(JSON.stringify(d.marks), /srv|src|private/);
});

test('a partly rejected edit credits only the files it changed', () => {
  const d = desk(agent('Fern'));
  const files = [update('/srv/grove/a.js'), update('/srv/grove/b.js', { rejected: 'b.js' })];
  d.result(1000, 'edit', { diff: 'x', rejected: 'b.js', perFileResults: files }, true);
  d.result(2000, 'edit', update('/srv/grove/c.js', { rejected: 'c.js' }), true);
  assert.deepEqual(names(d), ['a.js']);
});

test('failed, empty, deleted, internal and unevidenced changes leave no postmark', () => {
  const d = desk(agent('Fern'));
  d.write(1000, 'a.js', { resolvedPath: '/srv/grove/a.js' }, true);
  d.write(1000, 'a.js', {});
  d.write(1000, 'local://notes.txt', { resolvedPath: '/elsewhere/notes.txt' });
  d.write(1000, 'agent://Moss/effort', { touchesNoFiles: true });
  d.result(1000, 'write', { resolvedPath: '/srv/grove/a.js' });
  d.result(1000, 'edit', { diff: '', errorKind: 'no-match' }, true);
  d.result(1000, 'edit', update('/srv/grove/a.js', { diff: '' }));
  d.result(1000, 'edit', update('/srv/grove/a.js', { op: 'delete' }));
  d.result(1000, 'edit', update('ssh://host/a.js'));
  d.result(1000, 'edit', update('/data/sessions/-grove/2026-01-05T09-00-00-000Z_01ab-cd/local/notes.txt'));
  d.result(1000, 'read', { resolvedPath: '/srv/grove/a.js' });
  assert.deepEqual(d.marks.edits, []);
});

test('edit tools run from bash count once, when they succeed', () => {
  const d = desk(agent('Fern'));
  const change = (path, exitCode) => ({ tool: 'edit', mode: 'execute', exitCode, args: { path }, inner: update(path) });
  const changes = [change('/srv/grove/a.js', 0), change('/srv/grove/b.js', 1)];
  d.result(1000, 'bash', { async: { state: 'running' }, changes });
  assert.deepEqual(names(d), []);
  const data = { toolName: 'bash', result: { details: { async: { state: 'completed' }, changes } } };
  d.push(2000, { type: 'custom', customType: 'job_result', data });
  assert.deepEqual(names(d), ['a.js']);
});

test('the same file name in different checkouts has different keys', () => {
  const key = (cwd, path) => {
    const d = desk(agent('Fern'), cwd);
    d.result(1000, 'edit', update(path));
    return d.marks.edits[0]?.key;
  };
  assert.equal(key('/srv/grove', 'src/a.js'), key('/srv/other', '/srv/grove/src/a.js'));
  assert.notEqual(key('/srv/grove', 'src/a.js'), key('/srv/other', 'src/a.js'));
  assert.equal(key(null, 'src/a.js'), undefined);
});

test('secrets in file names are scrubbed', () => {
  const d = desk(agent('Fern'));
  d.result(1000, 'edit', update('/srv/grove/sk-abcdefghijklmnop1234'));
  assert.equal(d.marks.edits.length, 1);
  assert.doesNotMatch(d.marks.edits[0].name, /abcdef/);
});

test('only the latest edits and messages are kept', () => {
  const d = desk(agent('Fern'));
  for (let i = 0; i < 50; i++) {
    d.result(i * 1000, 'edit', update(`/srv/grove/${i}.js`));
    d.send(i * 1000, 'Moss');
  }
  assert.equal(d.marks.edits.length, 40);
  assert.equal(d.marks.edits.at(-1).name, '49.js');
  assert.equal(d.marks.mail.length, 16);
  assert.equal(d.marks.mail[0].at, start + 34_000);
});

test('a message logged by both ends appears once, on its sender and at its time', () => {
  const fern = agent('Fern'),
    a = desk(main),
    b = desk(fern);
  b.receive(997, 'Main', { fromParent: true });
  a.send(1000, 'Fern');
  a.send(6000, 'Fern');
  b.receive(5998, 'Main');
  b.send(9000, 'Main');
  const raw = structuredClone(a.marks.mail);
  const office = snapshot([main, a], [fern, b]);
  assert.deepEqual(office.grove.mail, [arrived(1000, main, fern), arrived(6000, main, fern)]);
  assert.deepEqual(office.Fern.mail, [route(9000, fern, main)]);
  assert.deepEqual(a.marks.mail, raw);
  assert.doesNotMatch(JSON.stringify([office, a.marks, b.marks]), /private/);
});

test('either end alone is evidence, including replies OMP relays itself', () => {
  const fern = agent('Fern'),
    moss = agent('Moss'),
    a = desk(fern),
    b = desk(moss);
  a.send(1000, 'Moss');
  b.receive(8000, 'Fern', { replyTo: 'a0', wakeRelay: true });
  const office = snapshot([fern, a], [moss, b]);
  assert.deepEqual(office.Fern.mail, [route(1000, fern, moss), arrived(8000, fern, moss)]);
  assert.equal('mail' in office.Moss, false);
});

test('a late inbound log marks the send as received without adding or moving a row', () => {
  const fern = agent('Fern'),
    a = desk(main),
    b = desk(fern);
  const mail = () => snapshot([main, a], [fern, b]).grove.mail;
  a.say(1000, 'Fern', 'private one');
  a.say(2000, 'Fern', 'private two');
  assert.deepEqual(mail(), [route(1000, main, fern), route(2000, main, fern)]);
  // A busy agent logs its mail between turns, not always in the order sent.
  b.receive(60_000, 'Main', { message: 'private two' });
  assert.deepEqual(mail(), [route(1000, main, fern), arrived(2000, main, fern)]);
  b.steer(61_000, 'Main', 'private one');
  assert.deepEqual(mail(), [arrived(1000, main, fern), arrived(2000, main, fern)]);
  assert.doesNotMatch(JSON.stringify([mail(), a.marks, b.marks]), /private/);
});

test('an inbound log older than the send belongs to another message', () => {
  const fern = agent('Fern'),
    a = desk(main),
    b = desk(fern);
  b.receive(1000, 'Main');
  a.send(30_000, 'Fern');
  assert.deepEqual(snapshot([main, a], [fern, b]).grove.mail, [arrived(1000, main, fern), route(30_000, main, fern)]);
});

test('nearby logs with different texts are one message whose arrival is unproven', () => {
  const fern = agent('Fern'),
    a = desk(main),
    b = desk(fern);
  a.say(1000, 'Fern', 'private placeholder');
  b.receive(1002, 'Main', { message: 'private value' });
  assert.deepEqual(snapshot([main, a], [fern, b]).grove.mail, [route(1000, main, fern)]);
});

test('a steering message confirms a send but is not one by itself', () => {
  const fern = agent('Fern'),
    b = desk(fern);
  b.steer(1000, 'Main');
  const office = snapshot([main, desk(main)], [fern, b]);
  assert.equal('mail' in office.grove, false);
});

test('a send from a shell command matches mail logged long before the command ended', () => {
  const fern = agent('Fern'),
    a = desk(main),
    b = desk(fern);
  b.receive(1000, 'Main');
  const inner = { message: { op: 'send', from: 'Main', to: 'Fern', receipts: [{ to: 'Fern', outcome: 'woken' }] } };
  const command = { tool: 'write', mode: 'execute', exitCode: 0, args: { content: 'private words' }, inner };
  a.result(90_000, 'bash', { toolCommands: [command] });
  assert.deepEqual(snapshot([main, a], [fern, b]).grove.mail, [arrived(90_000, main, fern)]);
});

test('a broadcast counts only the recipients it reached', () => {
  const fern = agent('Fern'),
    moss = agent('Moss'),
    reed = agent('Reed'),
    a = desk(main);
  a.send(1000, 'all', [
    { to: 'Fern', outcome: 'woken' },
    { to: 'Moss', outcome: 'failed', error: 'not running' },
    { to: 'Reed', outcome: 'revived' },
  ]);
  const office = snapshot([main, a], [fern, desk(fern)], [moss, desk(moss)], [reed, desk(reed)]);
  assert.deepEqual(office.grove.mail, [route(1000, main, fern), route(1000, main, reed)]);
});

test('failed sends, control writes, other processes and borrowed names are not mail', () => {
  const d = desk(agent('Fern'));
  d.write(1000, 'agent://Moss/model', { touchesNoFiles: true });
  d.write(1000, 'agent://Moss', { message: { op: 'send', from: 'Fern', to: 'Moss', receipts: [] } }, true);
  d.send(1000, 'Moss', [{ to: 'Moss', outcome: 'failed' }]);
  d.send(1000, '4242');
  d.send(1000, '4242/Moss');
  d.send(1000, 'Moss', undefined, 'Reed');
  d.receive(1000, '4242/Main');
  d.receive(1000, undefined);
  assert.deepEqual(d.marks.mail, []);
});

test('names resolve within one team, and never when absent or ambiguous', () => {
  const other = { ...main, id: 'm2', name: 'other' },
    fern = agent('Fern'),
    moss = agent('Moss'),
    twin = agent('Moss', fern.id),
    foreign = agent('Moss', 'm2'),
    a = desk(fern);
  a.send(1000, 'Moss');
  a.send(2000, 'Main');
  const sent = (...others) => {
    const workers = [{ ...fern, mail: a.marks.mail }, ...others.map((who) => ({ ...who }))];
    attachPostmarks(workers);
    return workers[0].mail;
  };
  assert.equal(sent(other, foreign), undefined);
  assert.equal(sent(moss, twin), undefined);
  assert.deepEqual(sent(main, other, foreign, moss), [route(1000, fern, moss), route(2000, fern, main)]);
  // Teammates still find each other after their main session leaves.
  assert.deepEqual(sent(moss), [route(1000, fern, moss)]);
  assert.deepEqual(sent(twin), [route(1000, fern, twin)]);
});

test('workers without postmarks pass through untouched', () => {
  const workers = [{ ...main }, agent('Fern')];
  attachPostmarks(workers);
  assert.deepEqual(workers, [main, agent('Fern')]);
});

test('damaged records are ignored', () => {
  const d = desk(main);
  d.marks.push(null);
  d.push(0, { type: 'message' });
  d.push(0, { type: 'message', message: { role: 'assistant', content: 'text' } });
  d.push(0, { type: 'custom_message', customType: 'irc:incoming' });
  d.push(0, { type: 'custom', customType: 'job_result' });
  d.result(0, 'edit', null);
  d.result(0, 'edit', { perFileResults: [null, {}] });
  d.result(0, 'bash', { changes: [null, { mode: 'execute', exitCode: 0 }] });
  d.marks.push({ type: 'custom_message', customType: 'irc:incoming', timestamp: 'never', details: { from: 'Fern' } });
  assert.deepEqual([d.marks.edits, d.marks.mail], [[], []]);
});
