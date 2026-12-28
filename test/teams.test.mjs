import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, utimesSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { identity, watchOffice } from '../server/watcher.mjs';
import { createWorld } from '../web/crew/world.js';
import { teamLinks } from '../web/scene/threads.js';

const stamp = at => new Date(at).toISOString();
const begin = { role: 'user', content: 'begin' };
const finished = { role: 'assistant', stopReason: 'stop', content: [] };
function studio(t) {
  const root = mkdtempSync(join(tmpdir(), 'teams-'));
  const presence = new Map();
  let watcher, workers, awaiting;
  t.after(() => { watcher.stop(); rmSync(root, { recursive: true, force: true }); });
  function session(name, message, at = Date.now()) {
    const path = join(root, name + '.jsonl');
    mkdirSync(dirname(path), { recursive: true });
    const timestamp = stamp(at);
    const records = [{ type: 'session', timestamp }];
    if (message) records.push({ type: 'message', timestamp, message });
    writeFileSync(path, records.map(row => JSON.stringify(row) + '\n').join(''));
    utimesSync(path, at / 1000, at / 1000);
    return identity(root, path).id;
  }
  return {
    session, presence, read: () => workers,
    open() {
      watcher = watchOffice(root, json => {
        workers = JSON.parse(json).workers;
        awaiting?.();
      }, undefined, undefined, { presence });
    },
    refresh() { watcher.refresh(); },
    until(predicate) {
      return new Promise(resolve => {
        awaiting = () => { if (predicate(workers)) { awaiting = null; resolve(workers); } };
        awaiting();
      });
    },
    id: name => identity(root, join(root, name + '.jsonl')).id,
  };
}

test('new same-project and cross-project teams join live without replacing another seat or crossing names', { timeout: 5000 }, async t => {
  const f = studio(t), world = createWorld();
  const a = f.session('grove/a', begin), one = f.session('grove/a/Scout', begin);
  f.open();
  const cast = () => {
    world.sync(f.read(), {}, Date.now(), true);
    return world.floors(Date.now(), 0, true)[0].actors;
  };
  const firstSeat = cast().find(x => x.id === a).seat;
  const b = f.session('grove/b');
  await f.until(group => group.some(w => w.id === b && w.state === 'quiet'));
  const two = f.session('grove/b/Scout', begin), nested = f.session('grove/b/Scout/Coder', begin);
  const c = f.session('other/c', begin), three = f.session('other/c/Scout', begin);
  const group = await f.until(group => group.length === 7);
  assert.deepEqual(new Set(group.filter(w => w.role === 'lead').map(w => w.id)), new Set([a, b, c]));
  for (const [lead, child] of [[a, one], [b, two], [two, nested], [c, three]]) {
    assert.equal(group.find(w => w.id === child).parent, lead);
  }
  assert.deepEqual(teamLinks(group, b).map(w => w.id), [two]);
  const together = cast();
  assert.equal(together.find(x => x.id === a).seat, firstSeat);
  assert.equal(new Set(together.map(x => x.seat)).size, 7);
  assert.equal(new Set(together.map(x => x.nickname)).size, 7);
  const old = Date.now() - 30000;
  f.session('grove/a/Scout', finished, old);
  f.session('grove/a', finished, old);
  const remaining = await f.until(group => !group.some(w => w.id === a || w.id === one));
  assert.deepEqual(new Set(remaining.map(w => w.id)), new Set([b, two, nested, c, three]));
});

test('presence before the first log is replaced by the same boss and expires independently', { timeout: 5000 }, async t => {
  const f = studio(t), id = f.id('grove/main'), other = f.id('grove/second'), at = Date.now();
  f.presence.set(id, { at, until: at + 75000 });
  f.presence.set(other, { at, until: at + 75000 });
  f.open();
  assert.deepEqual(f.read().map(w => w.id), [id, other]);
  f.session('grove/main', begin);
  await f.until(group => group.some(w => w.id === id && w.state === 'thinking'));
  assert.equal(f.read().length, 2);
  f.presence.get(other).until = at;
  f.refresh();
  assert.deepEqual(f.read().map(w => w.id), [id]);
});

test('a recent child brings back its own old boss, not unrelated finished sessions', t => {
  const f = studio(t), old = Date.now() - 3600000;
  const lead = f.session('grove/old', finished, old);
  f.session('grove/other', finished, old);
  const child = f.session('grove/old/Scout', begin);
  f.open();
  assert.deepEqual(new Set(f.read().map(w => w.id)), new Set([lead, child]));
  const { state, at, waitingAt } = f.read().find(w => w.id === lead);
  assert.equal(state, 'waiting');
  assert.ok(waitingAt <= old && at > old, 'the wait began when its own turn ended');
});
