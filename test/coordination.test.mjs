import test from 'node:test';
import assert from 'node:assert/strict';
import { incidents, limits } from '../web/building/incidents.js';
import { waitGraph } from '../web/crew/waits.js';

const now = Date.UTC(2026, 11, 24, 12), minute = 60_000;
const worker = (id, extra) => ({ id, name: id, project: 'grove', state: 'thinking', at: now, events: [], ...extra });
const view = (workers, events, extra) => ({ workers, events, now, online: true, demo: false, replay: false, ...extra });
const result = (id, ago, extra) => ({ v: 1, worker: id, at: now - ago * minute, kind: 'result', outcome: 'ok', ...extra });
const read = (id, ago, file) => result(id, ago, { tool: 'read', artifact: 'read', files: [file] });
const edit = (id, ago, file) => result(id, ago, { tool: 'edit', artifact: 'edit', files: [file] });
const fail = (id, ago, key) => result(id, ago, { tool: 'bash', outcome: 'failed', key });
const kinds = (list) => list.map(({ kind, level }) => `${kind} ${level}`);

test('waits add up through others, count nobody twice and never count the worker itself', () => {
  // d waits for b and c, which both wait for a.
  const graph = waitGraph([worker('a'), worker('b', { waitingFor: ['a'] }), worker('c', { waitingFor: ['a'] }),
    worker('d', { waitingFor: ['b', 'c'] }), worker('e', { waitingFor: ['a'], absent: true }), worker('f', { waitingFor: ['gone'] })]);
  assert.deepEqual([graph.behind('a').direct.size, graph.behind('a').all.size, graph.behind('d').all.size], [2, 3, 0]);
  assert.deepEqual(graph.cycles, []);
  const ring = waitGraph([worker('a', { waitingFor: ['b'] }), worker('b', { waitingFor: ['a'] }), worker('c', { waitingFor: ['a'] })]);
  assert.deepEqual(ring.cycles.map((c) => c.sort()), [['a', 'b']]);
  assert.deepEqual([...ring.behind('a').all].sort(), ['b', 'c']);
});

test('a circle and an unanswered approval outrank a busy bottleneck, and a parent link is not a wait', () => {
  const list = incidents(view([
    worker('a', { waitingFor: ['b'] }), worker('b', { waitingFor: ['a'] }),
    worker('kit', { approval: true, approvalAt: now - minute }), worker('mae', { waitingFor: ['kit'] }),
    worker('ivy'), worker('noah', { waitingFor: ['ivy'] }), worker('rowan', { waitingFor: ['ivy'], parent: 'ivy' }),
    worker('solo', { parent: 'ivy' }),
  ]));
  assert.deepEqual(kinds(list), ['cycle high', 'bottleneck high', 'bottleneck medium']);
  assert.deepEqual(list.map((i) => i.waiting), [2, 1, 2]);
  assert.deepEqual(incidents(view([worker('a', { waitingFor: ['b'] }), worker('b', { waitingFor: ['a'] })], [], { online: false })), []);
});

test('an edit is stale only if someone else changed the file after the last read', () => {
  const crew = [worker('ivy'), worker('kit')];
  const story = [read('ivy', 9, 'f'), edit('kit', 6, 'f'), edit('ivy', 3, 'f')];
  const [stale, ...others] = incidents(view(crew, story));
  assert.equal(stale.kind, 'stale-read');
  assert.deepEqual([stale.ids, others], [['ivy', 'kit'], []]);
  // A fresh read makes it an ordinary shared file.
  assert.deepEqual(kinds(incidents(view(crew, [...story, read('ivy', 4, 'f')]))), ['shared-edit low']);
  // Work elsewhere from the old copy is only worth knowing.
  assert.deepEqual(kinds(incidents(view(crew, [read('ivy', 9, 'f'), edit('kit', 6, 'f'), edit('ivy', 3, 'g')]))), ['stale-read low']);
  assert.deepEqual(incidents(view(crew, [read('ivy', 9, 'f'), edit('kit', 6, 'f')])), []);
});

test('recorded edits are joined with the journal without counting one twice', () => {
  const at = now - minute;
  const crew = [worker('ivy', { edits: [{ at, key: 'f', name: 'map.js' }] }), worker('kit', { edits: [{ at: at - minute, key: 'f', name: 'map.js' }] })];
  const [shared, ...rest] = incidents(view(crew, [edit('ivy', 1, 'f')]));
  assert.deepEqual([shared.kind, shared.level, shared.evidence.length, rest.length], ['shared-edit', 'low', 2, 0]);
  assert.match(shared.text, /map\.js/);
  assert.deepEqual(incidents(view(crew, [], { now: now + limits.recent + minute })), []);
});

test('a failure repeats only for the same command, without a success or a new turn between', () => {
  const crew = [worker('ivy'), worker('kit')], three = [fail('ivy', 6, 'k'), fail('ivy', 4, 'k'), fail('ivy', 2, 'k')];
  assert.deepEqual(kinds(incidents(view(crew, three))), ['retry-loop high']);
  assert.deepEqual(kinds(incidents(view(crew, [...three, edit('ivy', 3, 'f')]))), ['retry-loop medium']);
  for (const rest of [
    [result('ivy', 3, { tool: 'bash', key: 'k' })],
    [{ worker: 'ivy', at: now - 3 * minute, kind: 'finish', outcome: 'stopped' }],
  ]) assert.deepEqual(incidents(view(crew, [...three, ...rest])), []);
  assert.deepEqual(incidents(view(crew, [three[0], three[1], fail('kit', 2, 'k')])), []);
  assert.deepEqual(incidents(view(crew, three.map(({ key, ...e }) => e))), []);
});

test('a loop is costly only by what was reported between its attempts', () => {
  const crew = [worker('ivy')], three = [fail('ivy', 6, 'k'), fail('ivy', 4, 'k'), fail('ivy', 2, 'k')];
  const spent = (ago, extra) => ({ worker: 'ivy', at: now - ago * minute, kind: 'usage', ...extra });
  const [loop] = incidents(view(crew, [...three, spent(3, { cost: 0.6 })]));
  assert.equal(loop.kind, 'expensive-loop');
  assert.match(loop.text, /\$0\.60 reported/);
  assert.deepEqual(kinds(incidents(view(crew, [...three, spent(9, { cost: 5 }), spent(1, { cost: 5 })]))), ['retry-loop high']);
  // Cached input is not counted as new work.
  assert.deepEqual(kinds(incidents(view(crew, [...three, spent(3, { input: limits.tokens, cache: limits.tokens, output: 9 })]))), ['retry-loop high']);
});

test('research is a duplicate only under the same key', () => {
  const look = (id, ago, key) => result(id, ago, { tool: 'web_search', artifact: 'research', key });
  const crew = [worker('ivy'), worker('kit')];
  assert.deepEqual(kinds(incidents(view(crew, [look('ivy', 5, 'q'), look('kit', 2, 'q')]))), ['duplicate-research low']);
  assert.deepEqual(incidents(view(crew, [look('ivy', 5, 'q'), look('kit', 2, 'other'), look('kit', 1)])), []);
});
