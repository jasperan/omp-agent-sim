import test from 'node:test';
import assert from 'node:assert/strict';
import { createBriefs, openSession, projectFiles } from '../web/panels/console.js';

const lead = 'a'.repeat(16),
  other = 'b'.repeat(16),
  scout = 'c'.repeat(16);
const answer = (status, body) => new Response(body && JSON.stringify(body), { status });
const live = (state = 'editing', at = 100) => ({
  workers: [
    { id: lead, parent: null, state: 'waiting', at: 1 },
    { id: other, parent: null, state: 'quiet', at: 1 },
    ...(state ? [{ id: scout, parent: lead, state, at }] : []),
  ],
  connectedIds: [lead, other],
  online: true,
  demo: false,
  replay: false,
});

function desk(respond = () => answer(200, { ok: true }), host = '127.0.0.1') {
  const posts = [];
  const request = async (url, { body }) => {
    posts.push([url, JSON.parse(body)]);
    return respond();
  };
  const briefs = createBriefs(() => {}, { request, host });
  briefs.sync(live());
  return { briefs, posts };
}

test('a finished dependency makes a brief reviewable but never sends it', async () => {
  const { briefs, posts } = desk();
  const { item } = briefs.add({ target: lead, after: scout, text: ' Use the findings ' });
  await briefs.send(item);
  assert.deepEqual([item.gate, item.status, posts], ['waiting', 'draft', []]);
  briefs.sync(live('finished', 200));
  assert.deepEqual([item.gate, item.doneAt, briefs.canSend(item), posts], ['ready', 200, true, []]);
  briefs.sync(live(null));
  assert.equal(briefs.canSend(item), true, 'a finish seen before departure still counts');
  await briefs.send(item);
  assert.deepEqual(posts, [['./steer', { id: lead, text: 'Use the findings', mode: 'followUp' }]]);
  assert.equal(item.status, 'sent');
});

test('stopping, leaving unseen or resuming work does not release a brief', async () => {
  for (const [gate, ...states] of [
    ['lost', 'stopped'],
    ['lost', null],
    ['waiting', 'finished', 'editing'],
  ]) {
    const { briefs, posts } = desk();
    const { item } = briefs.add({ target: lead, after: scout, text: 'Next' });
    for (const state of states) briefs.sync(live(state));
    await briefs.send(item);
    assert.deepEqual([item.gate, item.status, posts.length], [gate, 'draft', 0]);
  }
});

test('demo, replay and outage snapshots neither release nor lose a brief, and block sending', async () => {
  for (const change of [{ demo: true }, { replay: true }, { online: false }]) {
    const { briefs, posts } = desk();
    const { item } = briefs.add({ target: lead, after: scout, text: 'Next' });
    const free = briefs.add({ target: other, text: 'Now' }).item;
    briefs.sync({ ...live('finished'), ...change });
    assert.equal(item.gate, 'waiting');
    briefs.sync({ ...live(null), ...change });
    assert.equal(item.gate, 'waiting');
    await briefs.send(free);
    assert.equal(briefs.add({ target: lead, text: 'More' }).ok, false);
    assert.deepEqual([free.status, posts.length], ['draft', 0]);
  }
});

test('only linked agents, live subagents and new text are accepted', () => {
  const { briefs } = desk();
  assert.equal(briefs.add({ target: scout, text: 'Unlinked' }).ok, false);
  assert.equal(briefs.add({ target: lead, after: other, text: 'Not a subagent' }).ok, false);
  assert.equal(briefs.add({ target: lead, text: '  ' }).ok, false);
  assert.equal(briefs.add({ target: lead, text: 'Once' }).ok, true);
  assert.equal(briefs.add({ target: lead, text: ' Once ' }).ok, false);
  assert.equal(briefs.add({ target: other, text: 'Once' }).ok, true);
  briefs.sync(live('finished'));
  assert.equal(briefs.add({ target: lead, after: scout, text: 'Too late' }).ok, false);
  const shared = desk(undefined, 'office.example.ts.net');
  assert.equal(shared.briefs.add({ target: lead, text: 'Remote' }).ok, false);
});

test('a brief is posted once, and an unconfirmed one cannot be resent', async () => {
  let release;
  const { briefs, posts } = desk(() => new Promise((done) => (release = done)));
  const { item } = briefs.add({ target: lead, text: 'Once' });
  const sending = briefs.send(item);
  await briefs.send(item);
  assert.equal(briefs.discard(item), false);
  // Switching to the demo mid-send must not lose the outcome.
  briefs.sync({ ...live(), demo: true });
  release(answer(504, { ok: false, error: 'No answer' }));
  await sending;
  briefs.sync(live());
  await briefs.send(item);
  assert.deepEqual([item.status, posts.length], ['unconfirmed', 1]);
});

test('a refused brief can be retried and a cancelled one cannot', async () => {
  const replies = [answer(502, { ok: false, error: 'Refused' }), answer(200, { ok: true })];
  const { briefs, posts } = desk(() => replies.shift());
  const { item } = briefs.add({ target: lead, text: 'Again' });
  await briefs.send(item);
  assert.deepEqual([item.status, item.error], ['failed', 'Refused']);
  await briefs.send(item);
  assert.deepEqual([item.status, item.error], ['sent', undefined]);
  const cancelled = briefs.add({ target: other, text: 'Never' }).item;
  assert.equal(briefs.discard(cancelled), true);
  await briefs.send(cancelled);
  assert.equal(posts.length, 2);
});

test('a session counts as opened only when the server names it', async () => {
  const cases = [
    [() => answer(200, { ok: true, session: 'after-hours-1' }), 'opened'],
    [() => answer(200, { ok: true }), 'unconfirmed'],
    [() => answer(504, { ok: false, error: 'No answer' }), 'unconfirmed'],
    [() => Promise.reject(new TypeError('network')), 'unconfirmed'],
    [() => answer(403, { ok: false, error: 'Refused' }), 'failed'],
    [() => answer(404), 'failed'],
  ];
  for (const [respond, status] of cases) {
    const result = await openSession(lead, async (url, { method, headers, body }) => {
      assert.deepEqual([url, method, headers['X-After-Hours'], JSON.parse(body)], ['./launch', 'POST', '1', { id: lead }]);
      return respond();
    });
    assert.equal(result.status, status);
    assert.equal(!!result.error, status !== 'opened');
  }
});

test('edits are grouped by project and file, with repeat changes counted per author', () => {
  const edit = (at, key) => ({ at, key, name: key + '.js' });
  const groups = projectFiles([
    { id: 'one', project: 'grove', edits: [edit(5, 'x'), edit(1, 'x'), edit(2, 'y')] },
    { id: 'two', project: 'grove', edits: [edit(9, 'x')] },
    { id: 'three', project: 'depot', edits: [edit(20, 'x')] },
    { id: 'four', project: 'empty' },
  ]);
  assert.deepEqual(
    groups.map(({ project, files }) => [project, files.map((f) => [f.key, f.changes, f.authors])]),
    [
      ['depot', [['x', 1, [{ id: 'three', changes: 1, at: 20 }]]]],
      [
        'grove',
        [
          ['x', 3, [{ id: 'two', changes: 1, at: 9 }, { id: 'one', changes: 2, at: 5 }]],
          ['y', 1, [{ id: 'one', changes: 1, at: 2 }]],
        ],
      ],
    ],
  );
});
