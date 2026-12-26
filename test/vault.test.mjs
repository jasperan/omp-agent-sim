import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brief, passes, shelvesOf, sinceEvidence } from '../web/building/proof.js';
import { requestVault } from '../web/building/vault.js';

// Stands in for the Python process, which these checks do not need: it answers by title.
const temp = mkdtempSync(join(tmpdir(), 'ah-vault-')), started = join(temp, 'started');
const worker = join(temp, 'worker.mjs');
writeFileSync(worker, `#!${process.execPath}
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
appendFileSync(${JSON.stringify(started)}, 'x');
createInterface({ input: process.stdin }).on('line', (line) => {
  const { seq, action, id, evidence, files } = JSON.parse(line);
  if (id === 'crash') process.exit(1);
  if (id === 'noise') return console.log('ORA-01017: secret/password@host');
  const reply = id === 'refused' ? { ok: false, status: 404, error: 'Gone.' } : id === 'failed' ? { ok: false }
    : id === 'odd' ? { ok: true, result: { cartridge: { v: 1, mode: 'public', secret: 1 } } } : { ok: true, result: { action, id, evidence, files } };
  console.log(JSON.stringify({ seq, ...reply }));
});
`, { mode: 0o755 });
process.env.AFTER_HOURS_VAULT_PYTHON = worker;
delete process.env.AFTER_HOURS_VAULT;
const { vault, stop } = await import('../server/vault.mjs');
test.after(() => {
  stop();
  rmSync(temp, { recursive: true, force: true });
});

test('until it is turned on, nothing starts and nothing is answered', async () => {
  assert.deepEqual(await vault({ action: 'status' }), { enabled: false, ready: false });
  for (const body of [{ action: 'listCartridges', query: '' }, {}, undefined])
    await assert.rejects(vault(body), { status: 403 });
  assert.ok(!existsSync(started));
});

test('requests are answered in order, and a failure tells no details and spoils no other', async () => {
  process.env.AFTER_HOURS_VAULT = '1';
  const ask = (id) => vault({ action: 'readShowcase', id });
  const settled = await Promise.allSettled(['a', 'refused', 'failed', 'noise', 'crash', 'odd', 'b'].map(ask));
  const told = settled.map(({ value, reason }) => value?.id ?? [reason.status, reason.message]);
  const quiet = [503, 'The Library did not answer. Run npm run vault:doctor to see why.'];
  assert.deepEqual(told.toSpliced(5, 1), ['a', [404, 'Gone.'], quiet, quiet, quiet, 'b']);
  assert.match(told[5][1], /unknown field/, 'a recording is checked on its way out as well');
  await assert.rejects(vault({ action: 'saveCartridge', cartridge: { v: 1 } }), { status: 400 });
  const crowd = await Promise.allSettled(Array.from({ length: 40 }, () => ask('c')));
  assert.ok(crowd.some(({ reason }) => reason?.status === 429));
  assert.ok(crowd.some(({ value }) => value));
});

test('the page only asks its own computer, and passes on what the server says', async () => {
  let sent;
  const request = async (path, options) => {
    sent = { path, ...options, body: JSON.parse(options.body) };
    return { json: async () => (sent.body.id ? { ok: false, error: 'Gone.' } : { ok: true, items: [] }) };
  };
  await assert.rejects(requestVault('listShelves', {}, { request, host: 'office.example' }), /on the computer/);
  assert.equal(sent, undefined);
  assert.deepEqual(await requestVault('listShelves', { action: 'removePackage' }, { request, host: 'localhost' }), { items: [] });
  assert.deepEqual([sent.path, sent.method, sent.headers['X-After-Hours'], sent.body.action], ['./vault', 'POST', '1', 'listShelves']);
  await assert.rejects(requestVault('usePackage', { id: 'a' }, { request, host: 'localhost' }), { message: 'Gone.' });
  await assert.rejects(requestVault('usePackage', {}, { request: () => Promise.reject(new Error('x')), host: 'localhost' }), /did not answer/);
});

const event = (at, extra) => ({ id: `e${at}`, kind: 'result', at, worker: 'w', project: 'tides', scope: 'aaaa1', ...extra });
const edit = (at, files, extra) => event(at, { tool: 'edit', outcome: 'ok', artifact: 'edit', files, ...extra });
const pass = (at, extra) => event(at, { tool: 'bash', artifact: 'test', outcome: 'tests-passed', ...extra });

test('checkouts that share a name keep shelves of their own', () => {
  const events = [edit(1, ['f1']), edit(2, ['f2'], { scope: 'aaaa2', worker: 'v' }), edit(3, ['f3'], { scope: 'b', project: 'atlas' })];
  const crew = [{ id: 'w', name: 'Rosa' }, { id: 'v', name: 'Milo' }, { id: 'x', name: 'New' }];
  const shelves = shelvesOf(events, crew, [{ scope: 'c', project: 'maps' }]);
  assert.deepEqual(shelves.map(({ scope, label, who }) => [scope, label, who]), [
    ['b', 'atlas', ['Rosa']], ['c', 'maps', []], ['aaaa1', 'tides · checkout aaaa1', []], ['aaaa2', 'tides · checkout aaaa2', ['Milo']]]);
});

test('a passing run speaks for its own checkout, from the moment it began', () => {
  const events = [edit(1, ['a']), edit(2, ['b'], { outcome: 'failed', artifact: undefined }), edit(3, ['other'], { scope: 's2' }),
    pass(10, { durationMs: 5 }), pass(11, { scope: 's2' }), edit(20, ['c']), pass(30, { durationMs: 15 })];
  const [second, first] = passes(events, 'aaaa1');
  assert.deepEqual([first.event, first.files, first.began, first.during], ['e10', ['a', 'b'], 5, 0], 'a partly refused edit still changed its file');
  assert.deepEqual([second.files, second.during], [['a', 'b', 'c'], 1], 'an edit while it ran');
  assert.deepEqual(passes(events, 's2').map(({ event }) => event), ['e11']);

  const item = { scope: 'aaaa1', files: first.files, evidence: [{ scope: 'aaaa1', at: 10, began: 5 }] };
  const later = (...more) => sinceEvidence(item, { events: [...events, ...more] });
  assert.equal(later(), undefined, 'only other files changed');
  assert.deepEqual(later(edit(40, ['b'], { outcome: 'failed', artifact: undefined })), { kind: 'changed', at: 40 });
  assert.deepEqual(later(edit(40, ['b'], { scope: 's2' })), { kind: 'changed', at: 40 }, 'the same file, edited from another folder');
  assert.deepEqual(later(edit(40, undefined)), { kind: 'unnamed', at: 40 });
  assert.equal(later(edit(40, undefined, { scope: 's2' })), undefined);
  assert.deepEqual(sinceEvidence({ ...item, files: ['a', 'c'], evidence: [{ scope: 'aaaa1', at: 30, began: 15 }] }, { events }), { kind: 'changed', at: 20 });
  assert.equal(sinceEvidence({ ...item, checkedAt: 50 }, { events: [...events, edit(40, ['b'])] }), undefined, 'looked at since');
  assert.deepEqual(sinceEvidence(item, { events, partial: true }), { kind: 'unknown' });
  assert.deepEqual(sinceEvidence(item, { events: events.slice(5) }), { kind: 'unknown' }, 'the journal began later');
  assert.equal(sinceEvidence({ ...item, evidence: [{ scope: 's2', at: 11 }] }, { events }), undefined, 'evidence from elsewhere says nothing here');
});

test('the server looks attached runs up in its own journal, whatever the page claims', async () => {
  process.env.AFTER_HOURS_VAULT = '1';
  const journal = { read: () => JSON.stringify({ events: [edit(1, ['a']), pass(10, { durationMs: 5 }), pass(11, { scope: 's2' })] }) };
  const prepare = (extra, source = journal) => vault({ action: 'preparePackage', scope: 'aaaa1', files: ['made-up'], ...extra }, source);
  const { evidence, files } = await prepare({ evidence: ['e10'] });
  assert.deepEqual([evidence, files], [[{ event: 'e10', tool: 'bash', at: 10, began: 5 }], ['a']]);
  assert.deepEqual(await prepare({ evidence: [] }), { action: 'preparePackage' });
  for (const row of ['e11', 'e1', 'e99', { event: 'e10', at: 10 }]) await assert.rejects(prepare({ evidence: [row] }), { status: 409 });
  await assert.rejects(prepare({ evidence: ['e10'] }, null), { status: 409 }, 'no journal, no evidence');
});

test('a copied package carries its doubts with it', () => {
  const item = { title: 'T', scope: 's', project: 'tides', solution: 'S', problem: '', evidence: [], status: 'current' };
  assert.match(brief(item), /UNVERIFIED/);
  assert.doesNotMatch(brief(item), /undefined|Problem|STALE/);
  const old = brief({ ...item, status: 'stale', reason: 'New lamps', from: { project: 'atlas' }, evidence: [{ at: 0, scope: 'other' }] });
  assert.match(old, /atlas \(copied to tides\)/);
  assert.match(old, /tests passed 1970-01-01T00:00Z in another checkout/);
  assert.match(old, /STALE: New lamps/);
});
