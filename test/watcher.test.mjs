import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { identity, watchOffice } from '../server/watcher.mjs';
import { createSavings } from '../server/savings.mjs';

const minute = 60_000;

test('office totals include cache and the latest cumulative Oracle count once per session', t => {
  const root = mkdtempSync(join(tmpdir(), 'office-totals-'));
  const timestamp = new Date().toISOString();
  mkdirSync(join(root, 'grove'));
  for (const id of ['one', 'two']) {
    const rows = [
      { type: 'session', id },
      { type: 'message', message: { ...calls('bash'), usage: { input: 10, cacheRead: 4, cacheWrite: 2, output: 5 } } },
      ...[12, 27].map(saved => ({ type: 'custom', customType: 'after-hours:vector-reduction',
        data: { session: id, reduction: id === 'one' ? 50 : 25, saved } })),
    ];
    writeFileSync(join(root, 'grove', `${id}.jsonl`), rows.map(row => JSON.stringify({ ...row, timestamp }) + '\n').join(''));
  }
  let totals;
  const watcher = watchOffice(root, json => { totals = JSON.parse(json).totals; });
  t.after(() => { watcher.stop(); rmSync(root, { recursive: true, force: true }); });
  const { counter, ...live } = totals;
  assert.deepEqual(live, { input: 32, output: 10, saved: 54, toolInput: 162 });
  watcher.refresh();
  assert.equal(totals.counter.saved, counter.saved);
  assert.equal(totals.counter.toolInput, counter.toolInput);
});

test('savings recorded while the office was closed are credited once, to their own day', async t => {
  const root = mkdtempSync(join(tmpdir(), 'office-closed-')), before = process.env.AFTER_HOURS_DATA;
  process.env.AFTER_HOURS_DATA = join(root, 'data');
  const file = join(root, 'grove', 'one.jsonl'), today = Date.now(), yesterday = today - 86_400_000;
  mkdirSync(dirname(file));
  const log = (at, ...rows) => appendFileSync(file, rows.map(row => JSON.stringify({ ...row, timestamp: new Date(at).toISOString() }) + '\n').join(''));
  const saved = (n) => [
    { type: 'message', message: { ...calls('bash'), usage: { input: 10, output: 5 } } },
    { type: 'custom', customType: 'after-hours:vector-reduction', data: { session: 'one', reduction: 50, saved: n } },
  ];
  let watcher, daily;
  const open = (now) => {
    const savings = createSavings(root, { wait: 0, ...(now && { now: () => now }) });
    watcher = watchOffice(root, () => {}, undefined, undefined, { tally: savings });
    daily = savings.days;
  };
  t.after(() => {
    watcher.stop();
    if (before === undefined) delete process.env.AFTER_HOURS_DATA;
    else process.env.AFTER_HOURS_DATA = before;
    rmSync(root, { recursive: true, force: true });
  });
  log(yesterday - 2000, { type: 'session', id: 'one' }, ...saved(10));
  open(yesterday - 1000);
  await new Promise(resolve => setTimeout(resolve, 20));
  watcher.stop();
  assert.deepEqual(daily, {}, 'earlier history has no known day');
  log(yesterday, ...saved(25));
  // Once as a log still fresh on disk, then as one that went quiet long ago.
  for (const quiet of [false, true, true]) {
    if (quiet) utimesSync(file, yesterday / 1000, yesterday / 1000);
    open();
    await new Promise(resolve => setTimeout(resolve, 20));
    watcher.stop();
    const day = daily[new Date(yesterday).toISOString().slice(0, 10)];
    assert.deepEqual([Object.keys(daily).length, day.saved, day.toolInput], [1, 15, 30]);
  }
});

test('each tool result confirmed shorter is told once, as it happens and never from history', async t => {
  const root = mkdtempSync(join(tmpdir(), 'office-shorter-')), file = join(root, 'grove', 'one.jsonl');
  mkdirSync(dirname(file));
  const line = (row, at = Date.now()) => JSON.stringify({ ...row, timestamp: new Date(at).toISOString() }) + '\n';
  const delivered = (id, text, isError) => ({ type: 'message', message: { role: 'toolResult', toolName: 'read', toolCallId: id, isError, content: [{ type: 'text', text }] } });
  const record = (id, more) => ({ type: 'custom', customType: 'after-hours:vector-reduction',
    data: { session: 'one', reduction: 50, saved: 10, callId: id, ...more } });
  const short = 'short\nFull output: local://1.log', sizes = { originalChars: 900, savedTokens: 40 };
  const pair = (id) => line(delivered(id, short)) + line(record(id, sizes));
  writeFileSync(file, line({ type: 'session', id: 'one' }) + line({ type: 'message', message: calls('read') }) + pair('history'));
  const told = [];
  let watcher;
  const tickets = [];
  const open = () => { watcher = watchOffice(root, () => {}, undefined, (_, { action }) => {
    if (action.ticket) tickets.push(action.ticket);
  }, { shortened: (id, data) => told.push({ id, ...data }) }); };
  t.after(() => { watcher.stop(); rmSync(root, { recursive: true, force: true }); });
  const settle = () => new Promise(resolve => setTimeout(resolve, 250));
  open();
  await settle();
  assert.deepEqual(told, [], 'what was logged before the office opened is old news');
  appendFileSync(file,
    line(delivered('kept', 'the whole output')) + line(record('kept', sizes)) + // Rewriting failed; the original was delivered.
    line(delivered('skipped', 'the whole output')) + line(record('skipped')) +
    line(delivered('nothing', short)) + line(record('nothing', { originalChars: 900, savedTokens: 0 })) +
    line(delivered('longer', short)) + line(record('longer', { originalChars: 5, savedTokens: 3 })) +
    line(record('undelivered', sizes)) + line({ ...record('elsewhere', sizes), data: { ...record('elsewhere', sizes).data, session: 'two' } }));
  await settle();
  assert.deepEqual(told, []);
  appendFileSync(file, line(record('early', sizes)) + line(delivered('early', short)) + pair('second') + line(record('second', sizes)));
  await settle();
  const { id } = identity(root, file);
  assert.deepEqual(told, tickets.slice(-2).map(ticket => ({ id, ticket, saved: 40, category: 'other' })));
  assert.notEqual(told[0].ticket, told[1].ticket);
  watcher.stop();
  open();
  await settle();
  assert.equal(told.length, 2, 'a restart replays nothing');
});

test('percentage-only sessions recover exact savings in scope without replacing newer totals', { timeout: 5000 }, async t => {
  const root = mkdtempSync(join(tmpdir(), 'office-savings-'));
  const dir = join(root, 'grove');
  mkdirSync(dir);
  const line = row => JSON.stringify({ timestamp: new Date().toISOString(), ...row }) + '\n';
  const measure = (session, saved) => line({ type: 'custom', customType: 'after-hours:vector-reduction',
    data: { session, reduction: 50, saved } });
  for (const [id, cwd] of [['selected', root], ['other', dir]]) {
    writeFileSync(join(dir, id + '.jsonl'), line({ type: 'session', id, cwd }) +
      line({ type: 'message', message: calls('read') }) + measure(id));
  }
  const pending = [];
  let totals, next;
  const watcher = watchOffice(root, json => {
    totals = JSON.parse(json).totals;
    next?.();
  }, undefined, undefined, {
    scope: { path: root, ids: new Set() },
    savings: id => new Promise(resolve => pending.push({ id, resolve })),
  });
  t.after(() => { watcher.stop(); rmSync(root, { recursive: true, force: true }); });
  watcher.refresh();
  assert.deepEqual(pending.map(p => p.id), ['selected']);
  pending[0].resolve({ saved: 3378, toolInput: 6756 });
  await Promise.resolve();
  watcher.refresh();
  assert.equal(totals.saved, 3378);
  assert.equal(totals.toolInput, 6756);
  assert.equal(totals.partialSavings, undefined);
  const file = join(dir, 'selected.jsonl');
  async function append(saved) {
    const changed = new Promise(resolve => { next = resolve; });
    appendFileSync(file, measure('selected', saved));
    await changed;
  }
  await append();
  assert.equal(totals.saved, 3378);
  await append(4500);
  pending[1].resolve({ saved: 4000, toolInput: 8000 });
  await Promise.resolve();
  watcher.refresh();
  assert.equal(totals.saved, 4500);
  assert.equal(totals.counter.saved, 4500);
  assert.equal(totals.counter.toolInput, 9000);
});

test('delivered summaries save characters once and cost on every reply until a compaction, including legacy receipts', async t => {
  const root = mkdtempSync(join(tmpdir(), 'office-cost-'));
  mkdirSync(join(root, 'grove'));
  const timestamp = new Date().toISOString();
  const summary = 'short\nFull output: local://1.log';
  const receipt = (toolCallId, text) => ({ type: 'message', message: { role: 'toolResult', toolName: 'read',
    toolCallId, content: [{ type: 'text', text }] } });
  const reply = usage => ({ type: 'message', message: { ...calls('read'), usage } });
  // New input costs 0.0001 a token here, and reading the cache a tenth of that.
  const next = reply({ input: 2, output: 4, cacheRead: 100, cacheWrite: 50,
    cost: { total: 0.01, input: 0.0001, cacheRead: 0.001, cacheWrite: 0.005 } });
  // Eight tokens of a shortened original, and a file that Oracle never shortened.
  const back = { type: 'message', message: { ...next.message, content: ['1', '9'].map(n =>
    ({ type: 'toolCall', id: `back${n}`, name: 'read', arguments: { path: `local://${n}.log:1-9` } })) } };
  const stopped = reply({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: { total: 0 } });
  for (const id of ['one', 'two']) {
    const rows = [
      { type: 'session', id },
      { type: 'message', message: { ...calls('read'), usage: { input: 10, output: 4, cacheRead: 100,
        cost: { total: 0.002, input: id === 'one' ? 0.001 : 0.0005 } } } },
      receipt('unchanged', 'A\u{1d11e}'),
      { type: 'custom', customType: 'after-hours:vector-reduction', data: { session: id, reduction: 50,
        ...(id === 'one' && { saved: 10, callId: 'private', originalChars: 100, savedTokens: 10 }) } },
      receipt('private', summary),
      receipt('failed', 'original'),
      stopped, next, back, receipt('back1', 'x'.repeat(32)), receipt('back9', 'x'.repeat(32)), next, next, { type: 'compaction' }, next,
    ];
    writeFileSync(join(root, 'grove', `${id}.jsonl`), rows.map(row => JSON.stringify({ ...row, timestamp }) + '\n').join(''));
  }
  let snapshot;
  const watcher = watchOffice(root, json => { snapshot = json; }, undefined, undefined, {
    savings: async () => ({ saved: 20, toolInput: 40, originals: [['private', 200, 20], ['failed', 800, 200]] }),
  });
  t.after(() => { watcher.stop(); rmSync(root, { recursive: true, force: true }); });
  await Promise.resolve();
  watcher.refresh();
  watcher.refresh();
  const { counter } = JSON.parse(snapshot).totals;
  assert.equal(counter.chars, 2 * (summary.length + 11 + 64), 'same UTF-16 units as originalChars');
  assert.equal(counter.charsSaved, 300 - 2 * summary.length);
  assert.equal(counter.cost.toFixed(6), '0.104000');
  // 30 tokens in all, sent as new input once and read from the cache three times.
  assert.equal(counter.avoided.toFixed(6), '0.003900');
  assert.equal(counter.reread.toFixed(6), '0.000900');
  // 16 tokens came back, sent as new input once and read from the cache once.
  assert.equal(counter.returned.toFixed(6), '0.001760');
  assert.doesNotMatch(JSON.stringify(counter), /private|local:/);
});

test('a finished task reports its own savings as shares, measured from the end of the task before it', async t => {
  const root = mkdtempSync(join(tmpdir(), 'office-task-'));
  const file = join(root, 'grove', 'lead.jsonl');
  mkdirSync(dirname(file));
  let snapshot, next;
  const line = row => JSON.stringify({ timestamp: new Date().toISOString(), ...row }) + '\n';
  // One tool result per task: `original` characters shaped down to a summary of 50.
  const summary = 'x'.repeat(19) + '\nFull output: local://1.log'.padEnd(31);
  const task = (id, saved, reduction, original) => [
    { type: 'message', message: { ...calls('read'), usage: { input: 10, output: 4, cost: { total: 0.03, input: 0.01 } } } },
    { type: 'custom', customType: 'after-hours:vector-reduction',
      data: { session: 'lead', reduction, saved, callId: id, originalChars: original, savedTokens: 10 } },
    { type: 'message', message: { role: 'toolResult', toolName: 'read', toolCallId: id, content: summary } },
  ].map(line).join('');
  const stop = line({ type: 'message', message: { ...turn[2], usage: { input: 10, output: 4, cost: { total: 0.01, input: 0.01 } } } });
  writeFileSync(file, line({ type: 'session', id: 'lead' }));
  const watcher = watchOffice(root, json => { snapshot = JSON.parse(json); next?.(); }, () => [identity(root, file).id]);
  t.after(() => { watcher.stop(); rmSync(root, { recursive: true, force: true }); });
  const append = async text => {
    const changed = new Promise(resolve => { next = resolve; });
    appendFileSync(file, text);
    await changed;
    return snapshot.workers[0].savings;
  };
  assert.equal(await append(task('a', 10, 50, 100)), undefined, 'not before the task is done');
  const { at, ...first } = await append(stop);
  assert.deepEqual(first, { tokens: 50, chars: 50, cost: 20, byCategory: { other: 10 } });
  assert.equal(await append(task('b', 100, 80, 200)), undefined);
  const second = await append(stop);
  assert.ok(second.at >= at);
  // 90 of 105 tokens and 150 of 200 characters, without the first task's 10 of 20 and 50 of 100.
  // Both replies of the second task still went out without what the first one saved.
  assert.deepEqual([second.tokens, second.chars, second.cost], [85.71, 75, 42.86]);
  assert.deepEqual(second.byCategory, { other: 10 }, 'without the first task');
});

test('tokens saved add up by kind of work across parallel calls, failures, departures and rewritten logs', async t => {
  const root = mkdtempSync(join(tmpdir(), 'office-kinds-')), file = join(root, 'grove', 'one.jsonl');
  mkdirSync(dirname(file));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const line = row => JSON.stringify({ timestamp: new Date().toISOString(), ...row }) + '\n';
  const kinds = { a: ['bash', { command: 'cd SECRET && npm test 2>&1 | tail -90' }], b: ['bash', { command: 'git log --stat SECRET' }],
    c: ['read', { path: 'SECRET/app.py' }], d: ['mcp__github__run', { query: 'SECRET' }], e: ['bash', { command: 'pytest SECRET' }] };
  const ask = ids => line({ type: 'message', message: { role: 'assistant', stopReason: 'toolUse',
    content: ids.map(id => ({ type: 'toolCall', id, name: kinds[id][0], arguments: kinds[id][1] })) } });
  const give = (id, n, isError = false) => line({ type: 'message', message: { role: 'toolResult', toolName: kinds[id][0], toolCallId: id, isError,
    content: `short\nFull output: local://${n}.log` } });
  const measure = (id, savedTokens) => line({ type: 'custom', customType: 'after-hours:vector-reduction',
    data: { session: 'one', reduction: 50, saved: 999, callId: id, originalChars: 900, originalTokens: 300, savedTokens } });
  const head = line({ type: 'session', id: 'one', cwd: root });
  // Results and measurements arrive out of order; the failing test run was shortened like any other.
  const log = ask(['a', 'b', 'c', 'd']) + measure('b', 20) + give('c', 3) + give('a', 1, true) + measure('a', 100) + give('b', 2) + give('d', 4) +
    ask(['e']) + measure('d', 5) + measure('c', 30) + give('e', 5) + measure('e', 7) + measure('e', 7);
  let snapshot;
  const watcher = watchOffice(root, json => { snapshot = json; });
  t.after(() => watcher.stop());
  const settle = () => new Promise(resolve => setTimeout(resolve, 250));
  assert.equal(JSON.parse(snapshot).totals.counter.byCategory, undefined);
  const sum = { test: 107, git: 20, source: 30, github: 5 };
  const counted = () => { watcher.refresh(); return JSON.parse(snapshot).totals.counter.byCategory; };
  writeFileSync(file, head + log);
  await settle();
  assert.deepEqual(counted(), sum);
  rmSync(file);
  await settle();
  assert.deepEqual(counted(), sum, 'kept once the worker is gone');
  writeFileSync(file, head + log);
  await settle();
  assert.deepEqual(counted(), sum, 'not counted twice when it returns');
  appendFileSync(file, ask(['b']) + give('b', 6) + measure('b', 1));
  await settle();
  assert.deepEqual(counted(), { ...sum, git: 21 });
  assert.doesNotMatch(snapshot, /SECRET/);
});

function office(t) {
  const start = Date.now(),
    root = mkdtempSync(join(tmpdir(), 'after-hours-')),
    links = new Set();
  t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: start });
  let workers, watcher, totals;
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
        (json) => ({ workers, totals } = JSON.parse(json)),
        () => [...links],
      );
    },
    refresh: () => watcher.refresh(),
    totals: () => totals,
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

test('interval counters retain work across departure without counting a returning session twice', t => {
  const { session, open, totals, refresh, links } = office(t);
  const id = session('lead.jsonl', 1000, { ...calls('read'), usage: { input: 55, output: 13 } }, ...turn.slice(1));
  open();
  assert.equal(totals().input, 55);
  t.mock.timers.tick(15_000);
  assert.equal(totals().input, 0);
  assert.equal(totals().counter.input, 55);
  links.add(id);
  refresh();
  assert.equal(totals().input, 55);
  assert.equal(totals().counter.output, 13);
});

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
