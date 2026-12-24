import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { identity, watchOffice } from '../watcher.mjs';

const minute = 60_000;

function office(t) {
  const start = Date.now(),
    root = mkdtempSync(join(tmpdir(), 'after-hours-')),
    links = new Set();
  t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: start });
  let workers, watcher;
  t.after(() => {
    watcher?.stop();
    rmSync(root, { recursive: true, force: true });
  });
  return {
    links,
    // Writes a session whose last record is `age` ms old and returns its ID.
    session(path, age, ...messages) {
      const file = join(root, 'grove', path),
        at = start - age;
      mkdirSync(dirname(file), { recursive: true });
      const timestamp = new Date(at).toISOString(),
        lines = messages.map((message) => JSON.stringify({ type: 'message', timestamp, message }) + '\n');
      writeFileSync(file, lines.join(''));
      utimesSync(file, at / 1000, at / 1000);
      return identity(root, file).id;
    },
    open() {
      watcher = watchOffice(
        root,
        (json) => ({ workers } = JSON.parse(json)),
        () => [...links],
      );
    },
    refresh: () => watcher.refresh(),
    find: (id) => workers.find((w) => w.id === id),
    state: (id) => workers.find((w) => w.id === id)?.state,
  };
}
const calls = (name) => ({
  role: 'assistant',
  stopReason: 'toolUse',
  content: [{ type: 'toolCall', id: 'x', name, arguments: {} }],
});
const turn = [
  calls('read'),
  { role: 'toolResult', toolName: 'read', toolCallId: 'x', isError: false },
  { role: 'assistant', stopReason: 'stop', content: [] },
];

test('an idle main session stays quiet while linked, then departs with its last result', (t) => {
  const { links, session, open, refresh, find, state } = office(t);
  const lead = session('lead.jsonl', 1000, ...turn),
    child = session('lead/Kid.jsonl', 1000, ...turn),
    unlinked = session('other.jsonl', 1000, ...turn);
  links.add(lead).add(child);
  open();
  assert.deepEqual([state(lead), state(child), state(unlinked)], ['quiet', 'finished', 'finished']);
  const { at, events } = find(lead);
  assert.deepEqual(
    events.map((e) => e.outcome),
    ['ok', 'finished'],
  );
  t.mock.timers.tick(15_000);
  assert.deepEqual([state(lead), state(child), state(unlinked)], ['quiet', undefined, undefined]);
  t.mock.timers.tick(40 * minute);
  assert.equal(state(lead), 'quiet');

  links.clear();
  refresh();
  assert.equal(state(lead), 'finished');
  assert.deepEqual([find(lead).at, find(lead).events], [at, events]);
  t.mock.timers.tick(13_000);
  assert.equal(state(lead), 'finished');
  t.mock.timers.tick(2000);
  assert.equal(state(lead), undefined);
});

test('linking a session idle for hours brings it in without waiting for the rescan', (t) => {
  const { links, session, open, refresh, state } = office(t);
  const lead = session('lead.jsonl', 180 * minute, ...turn);
  open();
  assert.equal(state(lead), undefined);
  links.add(lead);
  refresh();
  t.mock.timers.tick(200);
  assert.equal(state(lead), 'quiet');
});

test('a linked session is not shown working forever, but an open question remains', (t) => {
  const { links, session, open, state } = office(t);
  const working = session('working.jsonl', 1000, calls('bash')),
    asking = session('asking.jsonl', 1000, calls('ask'));
  links.add(working).add(asking);
  open();
  assert.deepEqual([state(working), state(asking)], ['running', 'blocked']);
  t.mock.timers.tick(31 * minute);
  assert.deepEqual([state(working), state(asking)], ['quiet', 'blocked']);
});
