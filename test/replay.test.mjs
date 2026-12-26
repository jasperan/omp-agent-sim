import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { identity } from '../server/watcher.mjs';
import { recordings, replay } from '../server/replay.mjs';

const second = 1000,
  minute = 60 * second;
const start = Date.parse('2025-01-06T09:00:00.000Z');

function archive(t) {
  const root = mkdtempSync(join(tmpdir(), 'after-hours-replay-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return {
    root,
    // Writes [offset, record] rows and returns the session's ID.
    session(path, rows, base = start) {
      const file = join(root, path);
      mkdirSync(dirname(file), { recursive: true });
      const lines = rows.map(
        ([offset, record]) => JSON.stringify({ timestamp: new Date(base + offset).toISOString(), ...record }) + '\n',
      );
      writeFileSync(file, lines.join(''));
      const at = (base + (rows.at(-1)?.[0] ?? 0)) / 1000;
      utimesSync(file, at, at);
      return identity(root, file).id;
    },
  };
}
const message = (value) => ({ type: 'message', message: value });
const user = message({ role: 'user', content: [{ type: 'text', text: 'PRIVATE prompt' }] });
const call = (id, name, args = {}) =>
  message({
    role: 'assistant',
    stopReason: 'toolUse',
    content: [
      { type: 'text', text: 'PRIVATE reply' },
      { type: 'toolCall', id, name, arguments: args },
    ],
  });
const result = (id, name) =>
  message({
    role: 'toolResult',
    toolCallId: id,
    toolName: name,
    isError: false,
    content: [{ type: 'text', text: 'PRIVATE output' }],
  });
const stop = message({ role: 'assistant', stopReason: 'stop', content: [] });

const story = ({ frames }, id) =>
  frames.map(({ at, workers }) => [at - start, workers.find((w) => w.id === id)?.state]);
// The frame showing at a given offset.
const during = ({ frames }, offset) => frames.findLast(({ at }) => at <= start + offset);

test('lead and subagent histories merge by time and end with each departure', async (t) => {
  const { root, session } = archive(t);
  const lead = session('grove/lead.jsonl', [
    [0, user],
    [1 * second, call('a', 'task')],
    [30 * second, result('a', 'task')],
    [31 * second, stop],
  ]);
  const child = session('grove/lead/Kid.jsonl', [
    [2 * second, { type: 'session_init', agent: 'scout' }],
    [3 * second, user],
    [4 * second, call('b', 'read', { path: '/PRIVATE/file' })],
    [5 * second, result('b', 'read')],
    [6 * second, stop],
  ]);
  const recording = await replay(root, lead);
  assert.equal(recording.truncated, false);
  assert.deepEqual(story(recording, lead), [
    [0, 'thinking'],
    [1 * second, 'delegating'],
    [3 * second, 'delegating'],
    [4 * second, 'delegating'],
    [5 * second, 'delegating'],
    [6 * second, 'delegating'],
    [20 * second + 1, 'delegating'],
    [30 * second, 'thinking'],
    [31 * second, 'finished'],
    [45 * second + 1, undefined],
  ]);
  assert.deepEqual(
    story(recording, child).map(([, state]) => state),
    [undefined, undefined, 'thinking', 'reading', 'thinking', 'finished', undefined, undefined, undefined, undefined],
  );
  const kid = during(recording, 6 * second).workers.find((w) => w.id === child);
  assert.deepEqual([kid.parent, kid.role, kid.name], [lead, 'scout', 'Kid']);
  assert.doesNotMatch(JSON.stringify(recording), /PRIVATE/);
});

test('earlier frames keep the events that were known at the time', async (t) => {
  const { root, session } = archive(t);
  const lead = session('grove/lead.jsonl', [
    [0, call('a', 'read')],
    [1 * second, result('a', 'read')],
    [2 * second, call('b', 'grep')],
    [3 * second, result('b', 'grep')],
    [4 * second, stop],
  ]);
  const { frames } = await replay(root, lead);
  for (const { at, workers } of frames)
    for (const worker of workers) assert.ok(worker.events.every((event) => event.at <= at));
  const counts = frames.filter(({ workers }) => workers.length).map(({ workers }) => workers[0].events.length);
  assert.deepEqual(counts, [0, 1, 1, 2, 3]);
});

test('silence turns a worker quiet, then empties the desk; a new prompt brings it back', async (t) => {
  const { root, session } = archive(t);
  const lead = session('grove/lead.jsonl', [
    [0, user],
    [60 * minute, user],
    [60 * minute + second, stop],
  ]);
  assert.deepEqual(story(await replay(root, lead), lead), [
    [0, 'thinking'],
    [2 * minute + 1, 'quiet'],
    [30 * minute + 1, undefined],
    [60 * minute, 'thinking'],
    [60 * minute + second, 'finished'],
    [60 * minute + 15 * second + 1, undefined],
  ]);
});

test('a late-delivered message never moves the clock backwards', async (t) => {
  const { root, session } = archive(t);
  const lead = session('grove/lead.jsonl', [
    [0, user],
    [10 * second, call('a', 'read')],
    [5 * second, { type: 'custom_message', customType: 'irc:incoming', content: 'PRIVATE' }],
    [11 * second, result('a', 'read')],
    [12 * second, stop],
  ]);
  const { frames } = await replay(root, lead);
  for (let i = 1; i < frames.length; i++) assert.ok(frames[i].at > frames[i - 1].at);
});

test('a session still in progress is not played past the present', async (t) => {
  const { root, session } = archive(t);
  const began = Date.now() - 5 * second;
  const lead = session('grove/lead.jsonl', [[0, user]], began);
  const { frames } = await replay(root, lead);
  assert.deepEqual(
    frames.map(({ at, workers }) => [at, workers[0].state]),
    [[began, 'thinking']],
  );
});

test('a long session is sampled evenly, marked, and still ends on its last state', async (t) => {
  const { root, session } = archive(t);
  const rows = [];
  for (let i = 0; i < 3000; i++) rows.push([i * second, i % 2 ? result('x' + (i - 1), 'read') : call('x' + i, 'read')]);
  rows.push([3000 * second, stop]);
  const lead = session('grove/lead.jsonl', rows);
  const { frames, truncated } = await replay(root, lead);
  assert.equal(truncated, true);
  assert.ok(frames.length > 400 && frames.length <= 1001, `${frames.length} frames`);
  assert.equal(frames[0].at, start);
  assert.deepEqual(frames.at(-1), { at: start + 3014 * second + 1, workers: [] });
  const gaps = frames.slice(1, -1).map(({ at }, i) => at - frames[i].at);
  assert.ok(Math.max(...gaps) <= 8 * second);
});

test('over the read budget, frames start once every tail is understood', async (t) => {
  const { root, session } = archive(t);
  const rows = [[0, { type: 'session_init', agent: 'reviewer' }]];
  for (let i = 1; i <= 400; i++) rows.push([i * second, i % 2 ? call('x' + i, 'read') : result('x' + (i - 1), 'read')]);
  const lead = session('grove/lead.jsonl', [
      [0, user],
      [second, call('t', 'task')],
      [401 * second, result('t', 'task')],
      [402 * second, stop],
    ]),
    child = session('grove/lead/Kid.jsonl', rows);
  const whole = await replay(root, lead);
  const part = await replay(root, lead, { budget: 20_000 });
  assert.deepEqual([whole.truncated, part.truncated], [false, true]);
  assert.ok(part.frames.length > 10 && part.frames.length < whole.frames.length);
  for (const { workers } of part.frames.slice(0, 10))
    assert.deepEqual(
      workers.map(({ id, role }) => [id, role]),
      [
        [lead, 'lead'],
        [child, 'reviewer'],
      ],
    );
  assert.deepEqual(part.frames.at(-1), whole.frames.at(-1));
});

test('only main sessions found under the root can be replayed', async (t) => {
  const { root, session } = archive(t);
  const outside = archive(t);
  const lead = session('grove/lead.jsonl', [[0, user]]),
    child = session('grove/lead/Kid.jsonl', [[0, user]]);
  outside.session('else/secret.jsonl', [[0, user]]);
  const secret = join(outside.root, 'else/secret.jsonl');
  symlinkSync(secret, join(root, 'grove/linked.jsonl'));
  symlinkSync(secret, join(root, 'grove/lead/Linked.jsonl'));
  symlinkSync(join(outside.root, 'else'), join(root, 'elsewhere'));

  for (const id of [
    child,
    identity(root, join(root, 'grove/linked.jsonl')).id,
    identity(root, join(root, 'elsewhere/secret.jsonl')).id,
    '../grove/lead.jsonl',
    join(root, 'grove/lead.jsonl'),
    '',
    undefined,
  ])
    assert.equal(await replay(root, id), null);
  assert.equal(await replay(join(root, 'missing'), lead), null);

  const ids = new Set((await replay(root, lead)).frames.flatMap(({ workers }) => workers.map((w) => w.id)));
  assert.deepEqual(ids, new Set([lead, child]));
  const solo = session('other/solo.jsonl', [[0, user]]);
  symlinkSync(join(outside.root, 'else'), join(root, 'other/solo'));
  const cast = (await replay(root, solo)).frames.flatMap(({ workers }) => workers.map((w) => w.id));
  assert.deepEqual(new Set(cast), new Set([solo]));
  assert.deepEqual(
    (await recordings(root)).map(({ id }) => id).sort(),
    [lead, solo].sort(),
  );
});

test('recordings lists the newest main sessions with messages', async (t) => {
  const { root, session } = archive(t);
  const ids = [];
  for (let i = 0; i < 32; i++) ids.push(session(`grove/${i}.jsonl`, [[i * minute, user]]));
  session('grove/empty.jsonl', [[60 * minute, { type: 'session' }]]);
  session('grove/changes.jsonl', [[60 * minute, user]]);
  session('grove/31/Kid.jsonl', [[60 * minute, user]]);
  const list = await recordings(root);
  assert.deepEqual(
    list.map(({ id }) => id),
    ids.reverse().slice(0, 30),
  );
  assert.deepEqual(list[0], { id: ids[0], name: 'grove', project: 'grove', at: start + 31 * minute });
  assert.deepEqual(await recordings(join(root, 'missing')), []);
});
