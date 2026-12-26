import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createMemory } from '../server/memory.mjs';
import { identity } from '../server/watcher.mjs';

const day = 86_400_000;
const late = Date.parse('2025-01-06T23:59:00.000Z');

function history(t) {
  const base = mkdtempSync(join(tmpdir(), 'after-hours-memory-')),
    root = join(base, 'sessions'),
    data = join(base, 'data'),
    before = process.env.AFTER_HOURS_DATA;
  process.env.AFTER_HOURS_DATA = data;
  mkdirSync(root);
  t.after(() => {
    if (before === undefined) delete process.env.AFTER_HOURS_DATA;
    else process.env.AFTER_HOURS_DATA = before;
    rmSync(base, { recursive: true, force: true });
  });
  const store = () => join(data, readdirSync(data)[0]);
  return {
    root,
    // Writes [time, message] rows and returns the session's identity.
    session(path, ...rows) {
      const file = join(root, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(
        file,
        rows
          .map(([at, message]) => JSON.stringify({ type: 'message', timestamp: new Date(at).toISOString(), message }) + '\n')
          .join(''),
      );
      return identity(root, file);
    },
    scanned: () => new Promise((resolve) => createMemory(root, resolve)),
    saved: () => readFileSync(store(), 'utf8'),
    rewrite: (text) => writeFileSync(store(), text),
  };
}
const user = { role: 'user', content: [{ type: 'text', text: 'PRIVATE prompt' }] };
const stop = { role: 'assistant', stopReason: 'stop', content: [] };
const plan = (...statuses) => {
  const closed = statuses.filter((s) => s === 'completed' || s === 'abandoned').length;
  return {
    role: 'toolResult',
    toolName: 'todo',
    toolCallId: 'x',
    isError: false,
    content: [{ type: 'text', text: `Overall: ${closed}/${statuses.length} done, ${statuses.length - closed} open.` }],
    details: { phases: [{ tasks: statuses.map((status) => ({ content: 'PRIVATE item', status })) }] },
  };
};
const worker = (extra) => ({
  id: 'a',
  project: 'grove',
  name: 'Ada',
  parent: null,
  state: 'editing',
  at: late,
  events: [],
  ...extra,
});
const items = (done, open = 0) => ({
  items: [...Array(done).fill({ text: 'PRIVATE item', status: 'done' }), ...Array(open).fill({ text: 'PRIVATE item', status: 'pending' })],
});

test('a saved session yields its active dates and completed tasks, once', async (t) => {
  const { root, session, scanned, saved } = history(t);
  session('grove/lead.jsonl', [late, user], [late + 2 * day, plan('completed', 'abandoned', 'pending')], [late + 2 * day, stop]);
  const first = await scanned();
  assert.deepEqual({ ...first.grove, visits: { ...first.grove.visits } }, {
    completed: 1,
    passed: 0,
    peak: 0,
    tasks: 1,
    days: ['2025-01-06', '2025-01-08'],
    visits: { grove: 1 },
  });
  assert.doesNotMatch(JSON.stringify(first) + saved(), /PRIVATE/);
  assert.deepEqual(createMemory(root)([]), first);
});

test('live tasks never count twice, whether reopened, replaced or merely closed', (t) => {
  const { root } = history(t);
  const remember = createMemory(root);
  const tasks = (checklist) => remember([worker({ checklist })]).grove.tasks;
  assert.equal(tasks(items(3, 1)), 3);
  assert.equal(tasks(items(2, 2)), 3);
  assert.equal(tasks(items(3, 1)), 3);
  assert.equal(tasks({ done: 9, total: 9 }), 3); // May include dropped tasks.
  assert.equal(tasks(items(4)), 4);
  assert.equal(remember([worker({ id: 'b', checklist: items(2) })]).grove.tasks, 6);
});

test('live activity marks each recorded date', (t) => {
  const { root } = history(t);
  const events = [{ at: late, outcome: 'start' }];
  const { grove } = createMemory(root)([worker({ at: late + 120_000, events })]);
  assert.deepEqual(grove.days, ['2025-01-06', '2025-01-07']);
});

test('a history saved without dates keeps its totals and learns the dates still on file', async (t) => {
  const { root, session, scanned, saved, rewrite } = history(t);
  const kept = session('grove/lead.jsonl', [late, user], [late, stop]);
  createMemory(root)([worker({ id: 'gone' })]);
  rewrite(
    JSON.stringify({
      ...JSON.parse(saved()),
      sessions: [
        [kept.id, 'grove', 'grove', null, true, 4, late],
        ['gone', 'attic', 'Ada', null, true, 2, late],
      ],
    }),
  );
  const { grove, attic } = await scanned();
  assert.deepEqual([grove.completed, grove.passed, grove.days], [1, 4, ['2025-01-06']]);
  assert.deepEqual([attic.completed, attic.passed, attic.tasks, attic.days], [1, 2, 0, []]);
});

test('a project sends only its latest active dates', (t) => {
  const { root } = history(t);
  const workers = Array.from({ length: 100 }, (_, i) => worker({ id: `w${i}`, at: late - i * 7 * day }));
  const { days } = createMemory(root)(workers).grove;
  assert.equal(days.length, 90);
  assert.equal(days.at(-1), '2025-01-06');
  assert.equal(days[0], new Date(late - 89 * 7 * day).toISOString().slice(0, 10));
});
