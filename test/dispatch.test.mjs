import test from 'node:test';
import assert from 'node:assert/strict';
import { createDispatch } from '../web/panels/dispatch.js';

const id = 'a'.repeat(16),
  other = 'b'.repeat(16);
const live = {
  workers: [
    { id, state: 'editing' },
    { id: other, state: 'quiet' },
  ],
  connectedIds: [id, other],
  online: true,
  demo: false,
};
const answer = (status, body) => new Response(body && JSON.stringify(body), { status });

function office(respond = () => answer(200, { ok: true }), host = '127.0.0.1') {
  const posts = [],
    changes = [];
  const request = async (_url, { body }) => {
    posts.push(JSON.parse(body));
    return respond();
  };
  const dispatch = createDispatch((changed) => changes.push(changed), { request, host });
  dispatch.sync(live);
  return { dispatch, posts, changes };
}

test('a brief is delivered as a follow-up and remembered as a brief', async () => {
  const { dispatch, posts } = office();
  assert.deepEqual(await dispatch.send(id, '  Fix the login test\n', 'assign'), { ok: true });
  await dispatch.send(id, 'Use the fixture', 'steer');
  assert.deepEqual(posts, [
    { id, text: 'Fix the login test', mode: 'followUp' },
    { id, text: 'Use the fixture', mode: 'steer' },
  ]);
  assert.deepEqual(
    dispatch.history(id).map(({ mode, status }) => [mode, status]),
    [
      ['steer', 'sent'],
      ['assign', 'sent'],
    ],
  );
  assert.deepEqual(dispatch.history(other), []);
});

test('nothing is posted or logged for agents that cannot receive messages', async () => {
  const refused = {
    demo: { ...live, demo: true },
    offline: { ...live, online: false },
    unlinked: { ...live, connectedIds: [other] },
    departed: { ...live, workers: [] },
    'finished subagent': { ...live, workers: [{ id, parent: other, state: 'finished' }] },
    'closed lead': { ...live, workers: [{ id, parent: null, state: 'finished' }], connectedIds: [] },
  };
  for (const [name, view] of Object.entries(refused)) {
    const { dispatch, posts, changes } = office();
    dispatch.sync(view);
    assert.equal(dispatch.canSend(id), false, name);
    assert.equal((await dispatch.send(id, 'hello', 'steer')).ok, false, name);
    dispatch.sync(live);
    assert.deepEqual([posts, changes, dispatch.history(id)], [[], [], []], name);
  }
  const shared = office(undefined, 'office.example.ts.net');
  assert.equal(shared.dispatch.canSend(id), false);
  assert.equal((await shared.dispatch.send(id, 'hello', 'steer')).ok, false);
  assert.equal(shared.posts.length, 0);
});

test('a linked main session takes a brief after its turn ends', async () => {
  for (const state of ['finished', 'stopped']) {
    const { dispatch, posts } = office();
    dispatch.sync({ ...live, workers: [{ id, parent: null, state }] });
    assert.equal(dispatch.canSend(id), true);
    assert.deepEqual(await dispatch.send(id, 'Next task', 'assign'), { ok: true });
    assert.equal(posts.length, 1);
  }
});

test('one message per agent is in flight, and demo mode hides it without losing its result', async () => {
  let release;
  const { dispatch, posts, changes } = office(() => new Promise((done) => (release = done)));
  const first = dispatch.send(id, 'one', 'steer');
  assert.equal(dispatch.pending(id), true);
  assert.equal(dispatch.pending(other), false);
  assert.equal(dispatch.history(id)[0].status, 'sending');
  assert.equal((await dispatch.send(id, 'one', 'steer')).ok, false);
  assert.equal(posts.length, 1);
  dispatch.sync({ ...live, demo: true });
  assert.deepEqual(dispatch.history(id), []);
  release(answer(200, { ok: true }));
  await first;
  dispatch.sync(live);
  assert.equal(dispatch.pending(id), false);
  assert.deepEqual(
    dispatch.history(id).map((item) => item.status),
    ['sent'],
  );
  assert.deepEqual(changes, [id, id]);
});

test('only a confirmed message counts as sent, and only a refused one as failed', async () => {
  const cases = [
    [() => answer(200, { ok: true, pending: true }), 'unconfirmed', true],
    [() => answer(504, { ok: false, error: 'No answer' }), 'unconfirmed', false],
    [() => Promise.reject(new TypeError('network')), 'unconfirmed', false],
    [() => answer(200), 'unconfirmed', false],
    [() => answer(502, { ok: false, error: 'Refused' }), 'failed', false],
    [() => answer(403), 'failed', false],
  ];
  for (const [respond, status, ok] of cases) {
    const { dispatch } = office(respond);
    const result = await dispatch.send(id, 'hello', 'followUp');
    const [item] = dispatch.history(id);
    assert.equal(item.status, status);
    assert.equal(result.ok, ok);
    assert.equal(result.error, item.error);
    assert.equal(result.pending, ok || undefined);
  }
});

test('history keeps the newest 100 messages', async () => {
  const { dispatch } = office();
  for (let i = 0; i <= 100; i++) await dispatch.send(id, `message ${i}`, 'steer');
  const kept = dispatch.history(id);
  assert.equal(kept.length, 100);
  assert.equal(kept[0].text, 'message 100');
  assert.equal(kept.at(-1).text, 'message 1');
});
