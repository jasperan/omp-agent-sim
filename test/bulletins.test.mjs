import test from 'node:test';
import assert from 'node:assert/strict';
import { sharedWorker, localPage } from '../server/visibility.mjs';
import { bulletins, postOffice } from '../web/panels/bulletins.js';
import { reel } from '../web/panels/projector.js';
import { createWorld } from '../web/crew/world.js';
import { Signals } from '../server/signals.mjs';

const worker = {
  id: 'one', name: 'Lead', project: 'office',
  edits: [{ at: 30, key: 'secret-key', name: 'routes.js' }, { at: 29, key: 'secret-key', name: 'routes.js' }],
  checklist: { at: 3, total: 1, done: 0, items: [{ text: 'Private item', status: 'active' }] },
};

test('shared observers can match edits and pins, never task text, basenames or predictable file identifiers', () => {
  const a = sharedWorker(worker);
  assert.doesNotMatch(JSON.stringify(a), /Private|routes|secret-key/);
  assert.deepEqual(bulletins([a]).pins, ['active']);
  const other = { ...worker, id: 'two' };
  assert.equal(bulletins([a]).shared.length, 0);
  assert.equal(bulletins([a, sharedWorker({ ...other, edits: [{ ...worker.edits[0], key: 'different' }] })]).shared.length, 0);
  const [file] = bulletins([a, sharedWorker(other)]).shared;
  assert.equal(file.authors.size, 2);
  assert.equal(file.authors.get('one').at, 30);
  assert.equal(bulletins([worker, other]).shared[0].name, 'routes.js');
});

test('neither a proxied loopback host nor a same-prefix remote referrer unlocks saved sessions', () => {
  const headers = { host: 'localhost:4317', referer: 'http://localhost:4317/', 'sec-fetch-site': 'same-origin' };
  assert.equal(localPage({ headers }), true);
  for (const change of [{ 'x-forwarded-host': 'remote' }, { forwarded: 'for=a' }, { referer: 'http://localhost:43170/' }, { origin: 'https://remote' }, { 'sec-fetch-site': 'cross-site' }])
    assert.equal(localPage({ headers: { ...headers, ...change } }), false);
});

test('mail never relaunches on ordinary updates, late history, reconnects or rewinds', () => {
  const deliver = postOffice();
  const message = (at) => ({ at, from: 'a', to: 'b' });
  const letters = (...times) => bulletins([{ mail: times.map(message) }]).letters;
  assert.deepEqual(deliver(letters(100), 200, true), []);
  const flights = deliver(letters(100, 210, 210), 240, false);
  assert.deepEqual(flights, [{ ...message(210), start: 240 }]);
  assert.deepEqual(deliver(letters(100, 210), 300, false), flights);
  assert.deepEqual(deliver(letters(100, 210), 3500, false), []);
  deliver(letters(), 3550, false);
  assert.deepEqual(deliver(letters(210), 3650, false), []);
  assert.deepEqual(deliver(letters(223), 9000, false), []);
  assert.deepEqual(deliver(letters(50), 50, true), []);
});

test('inbound evidence upgrades the same sealed letter without inventing an acknowledgement', () => {
  const deliver = postOffice();
  const sent = { from: 'lead', to: 'fern', at: 420 };
  const mail = (letter) => bulletins([{ mail: [letter] }]).letters;
  deliver(new Map(), 400, true);
  assert.deepEqual(deliver(mail(sent), 450, false), [{ ...sent, start: 450 }]);
  assert.deepEqual(deliver(mail({ ...sent, received: true }), 620, false), [{ ...sent, received: true, start: 450 }]);
  assert.equal(deliver(mail({ ...sent, at: 423, received: true }), 700, false).length, 1);
  assert.deepEqual(deliver(mail(sent), 810, true), []);
});

test('only an executed and unanswered question illuminates a beacon, including on the rug', () => {
  const world = createWorld({ replay: true });
  const log = new Signals(true);
  const push = (ms, row) => log.push({ ...row, timestamp: new Date(1000 + ms).toISOString() });
  function light(ms, offline = false) {
    const workers = Array.from({ length: 8 }, (_, i) => ({ id: 'crew' + i, name: 'Member' + i, project: 'desk',
      state: offline ? 'offline' : log.state, at: log.at, openTools: log.openTools, events: log.events }));
    world.sync(workers, {}, 1000 + ms, !ms);
    return world.floors(1000 + ms, 0, true)[0].actors.filter((a) => a.beacon).length;
  }
  push(0, { type: 'message', message: { role: 'assistant', content: [{ type: 'toolCall', id: 'ask', name: 'ask' }] } });
  assert.equal(light(0), 0);
  push(1, { type: 'custom', customType: 'tool_execution_start', data: { toolCallId: 'ask', toolName: 'ask' } });
  assert.equal(light(1), 8);
  assert.equal(light(2, true), 0);
  push(3, { type: 'message', message: { role: 'toolResult', toolCallId: 'ask', toolName: 'ask', isError: false } });
  assert.equal(light(3), 0);
});

test('a visit is bounded and stays frozen during replay, with no interpolation across outages', () => {
  const buffer = reel();
  for (let i = 0; i < 250; i++) buffer.add([worker], i, 1024, false);
  const frozen = buffer.take();
  assert.equal(frozen[0].at, 10);
  buffer.add([], 251, 20, true);
  assert.equal(buffer.count, 0);
  assert.equal(frozen.at(-1).at, 249);
  buffer.add([worker], 280, 2_500_000, false);
  buffer.add([worker], 301, 2_500_000, false);
  assert.deepEqual(buffer.take().map((f) => f.at), [301]);
});
