import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  castOf, clipLink, cut, details, lengthOf, limits, linkKey, makeCartridge, pageData, parseCartridge, playable, playableNotes, readCartridge, readClip,
} from '../web/building/cartridge.js';
import { gather, standalone } from '../web/building/cartridge-page.js';
import { lesson, shelf } from '../web/building/cartridge-lessons.js';

const start = Date.UTC(2026, 8, 24, 19, 4, 11, 317);
const lead = '0123456789abcdef',
  child = 'fedcba9876543210';
// Everything that says who or what it was carries a canary of its own.
const canaries = {
  names: 'NAMEcanary', projects: 'PROJECTcanary', summaries: 'SUMMARYcanary', files: 'FILEcanary.js', models: 'claude-MODELcanary',
  usage: '7654321', clock: String(start).slice(0, 6),
};
const secrets = ['TOOLcanary', 'TASKcanary', 'KEYcanary', 'EXTRAcanary', 'READcanary', lead, child];
const worker = (at, more) => ({
  id: lead, name: canaries.names, project: canaries.projects, parent: null, role: 'lead', state: 'running', at, tool: 'mcp__TOOLcanary',
  intent: canaries.summaries, prompt: 'EXTRAcanary', model: canaries.models, provider: 'anthropic', usage: { input: 7654321, output: 5, cached: 1 },
  events: [
    { at: start - 60_000, state: 'editing', tool: 'edit', intent: canaries.summaries, outcome: 'ok' },
    { at, state: 'running', tool: 'mcp__TOOLcanary', intent: canaries.summaries, outcome: 'start', path: 'EXTRAcanary' },
  ],
  openTools: [{ tool: 'mcp__TOOLcanary', intent: canaries.summaries, at }],
  checklist: { at, done: 1, total: 2, items: [{ text: 'TASKcanary', status: 'done' }, { text: 'TASKcanary', status: 'active' }] },
  edits: [{ at, name: canaries.files, key: 'KEYcanary' }],
  oracle: [{ id: 'READcanary', path: 'driver', action: 'query', phase: 'success', startedAt: at, at, sql: 'EXTRAcanary' }],
  mail: [{ from: lead, to: child, at, received: true, text: 'EXTRAcanary' }],
  waitingFor: [child],
  ...more,
});
const frames = [0, 1000, 4000].map((ms) => ({
  at: start + ms, connectedIds: ['EXTRAcanary'],
  workers: [worker(start + ms), { ...worker(start + ms), id: child, name: `${canaries.names}2`, parent: lead, role: 'coder' }],
}));
const notes = [{ at: start + 1000, kind: 'incident', text: 'NOTEcanary', worker: child }];
const make = (options) => makeCartridge(frames, { title: 'A shift', summary: 'ABOUTcanary', tags: ['TAGcanary'], notes, ...options });
const said = (cartridge) => JSON.stringify(cartridge);

test('a public cartridge names nobody, dates nothing and repeats no words but its title', () => {
  const cartridge = make({ mode: 'public', keep: Object.fromEntries(Object.keys(details).map((key) => [key, true])) }),
    text = said(cartridge);
  assert.doesNotMatch(text, /canary|anthropic|2026/i);
  for (const secret of [...Object.values(canaries), ...secrets]) assert.ok(!text.includes(secret), secret);
  assert.deepEqual(cartridge.frames.map((f) => f.at), [0, 1000, 4000]);
  assert.deepEqual(cartridge.frames[0].workers.map(({ id, name, project, parent }) => [id, name, project, parent]),
    [['w1', 'Lead 1', 'Crew 1', null], ['w2', 'Coder 1', 'Crew 1', 'w1']]);
  assert.deepEqual(cartridge.notes, [{ at: 1000, kind: 'incident', text: '', worker: 'w2' }]);
  // Work from before the recording began would tell what came earlier.
  assert.equal(cartridge.frames[0].workers[0].events.length, 1);
});

test('an educational cartridge adds only what its author wrote', () => {
  const text = said(make({ mode: 'educational', keep: { names: true, summaries: true } }));
  for (const word of ['NOTEcanary', 'ABOUTcanary', 'TAGcanary']) assert.ok(text.includes(word), word);
  for (const secret of [...Object.values(canaries), ...secrets]) assert.ok(!text.includes(secret), secret);
});

test('a private cartridge holds the chosen details and no others', () => {
  const inside = (keep) => {
    const text = said(make({ mode: 'private', keep }));
    // An activity summary includes the name of the tool that it summarizes.
    for (const secret of secrets) if (!(secret === 'TOOLcanary' && keep.summaries)) assert.ok(!text.includes(secret), secret);
    return Object.keys(canaries).filter((key) => text.includes(canaries[key]));
  };
  assert.deepEqual(inside({}), []);
  for (const key of Object.keys(details)) assert.deepEqual(inside({ [key]: true }), [key]);
});

test('sharing a private cartridge again as a public one leaves the details behind', () => {
  const whole = make({ mode: 'private', keep: Object.fromEntries(Object.keys(details).map((key) => [key, true])) });
  const text = said(makeCartridge(whole.frames, { title: 'Again', epoch: whole.startedAt }));
  for (const secret of [...Object.values(canaries), ...secrets]) assert.ok(!text.includes(secret), secret);
});

test('a file is refused unless every part of it is known and in range', () => {
  const good = () => structuredClone(make({ mode: 'educational' }));
  assert.deepEqual(parseCartridge(said(good())), good());
  const broken = {
    'another version': (c) => { c.v = 2; },
    'an unknown mode': (c) => { c.mode = 'toString'; },
    'an unknown field': (c) => { c.script = 'alert(1)'; },
    'an unknown field deep inside': (c) => { c.frames[0].workers[0].events[0].html = '<b>'; },
    'a real name in an anonymous cartridge': (c) => { c.frames[0].workers[0].name = 'Alice'; },
    'a detail in an anonymous cartridge': (c) => { c.frames[0].workers[0].intent = 'Reading'; },
    'a date in an anonymous cartridge': (c) => { c.startedAt = start; },
    'an ID from a real session': (c) => { c.frames[0].workers[0].id = lead; },
    'the same worker twice': (c) => { c.frames[0].workers[1].id = 'w1'; },
    'a team that leads itself': (c) => { c.frames[0].workers[0].parent = 'w2'; },
    'time that runs back': (c) => { c.frames[2].at = 500; },
    'a start later than zero': (c) => { c.frames[0].at = 100; },
    'a time out of range': (c) => { c.frames[2].at = 1e15; },
    'a fraction': (c) => { c.frames[1].at = 0.5; },
    'a number as text': (c) => { c.frames[1].at = '1000'; },
    'no frames': (c) => { c.frames = []; },
    'too many frames': (c) => { c.frames = Array(limits.frames + 1).fill(c.frames[0]); },
    'too many workers': (c) => { c.frames[0].workers = Array(limits.workers + 1).fill(c.frames[0].workers[0]); },
    'a state that is a property of every object': (c) => { c.frames[0].workers[0].state = 'constructor'; },
    'text that hides its direction': (c) => { c.title = 'safe\u202egnp.exe'; },
    'text that is too long': (c) => { c.notes[0].text = 'x'.repeat(401); },
    'a note about nobody': (c) => { c.notes[0].worker = 'w9'; },
    'a note after the end': (c) => { c.notes[0].at = 5000; },
    'a question without an answer': (c) => { Object.assign(c.notes[0], { kind: 'question', choices: ['a', 'b'], answer: 3 }); },
    'an object instead of a list': (c) => { c.notes = { length: 1, 0: c.notes[0] }; },
  };
  for (const [what, damage] of Object.entries(broken)) {
    const cartridge = good();
    damage(cartridge);
    assert.throws(() => parseCartridge(said(cartridge)), /^Error: Not a usable cartridge/, what);
  }
  assert.throws(() => parseCartridge(said(good()).replace('{', '{"__proto__":{"mode":"private"},')), /unknown field/);
  assert.throws(() => parseCartridge('{'), /not valid JSON/);
  assert.throws(() => parseCartridge('null'), /should be an object/);
  assert.throws(() => parseCartridge(' '.repeat(5) + '"' + 'x'.repeat(limits.bytes)), /too large/);
  // Calling a detailed recording public doesn't make it so.
  assert.throws(() => readCartridge({ ...make({ mode: 'private', keep: { names: true } }), mode: 'public' }), /Not a usable/);
  assert.throws(() => readCartridge({ ...good(), mode: 'public' }), /Not a usable/);
});

test('a cartridge plays as people who cannot be anyone in the live office', () => {
  const cartridge = make({ mode: 'educational' }),
    shown = playable(cartridge),
    [one, two] = shown[1].workers;
  for (const { workers } of shown) for (const w of workers) assert.doesNotMatch(w.id, /^[0-9a-f]{16}$|^demo-/);
  assert.equal(two.parent, one.id);
  assert.deepEqual([one.mail[0].to, one.waitingFor[0], playableNotes(cartridge)[0].worker], [two.id, two.id, two.id]);
  // The office matches an open call with its start by time.
  assert.equal(one.openTools[0].at, one.events.at(-1).at);
  assert.equal(shown[2].at - shown[0].at, 4000);
});

test('a long recording is thinned but keeps both ends, and a part keeps the moment it starts in', () => {
  const long = Array.from({ length: 2500 }, (_, i) => ({ at: start + i * 1000, workers: [worker(start + i * 1000)] }));
  const cartridge = makeCartridge(long);
  assert.ok(cartridge.frames.length <= limits.frames && cartridge.sampled);
  assert.equal(lengthOf(cartridge), 2499_000);
  const crowd = Array.from({ length: 500 }, (_, i) => ({ at: start + i * 1000, workers: Array.from({ length: 200 }, (_, n) => ({ ...worker(start + i * 1000), id: `session-${n}` })) }));
  assert.ok(said(makeCartridge(crowd, { mode: 'private', keep: { summaries: true, files: true, names: true } })).length <= limits.bytes);

  const part = cut(frames, start + 2000, start + 3000);
  assert.deepEqual(part.map(({ at }) => at - start), [2000, 3000]);
  assert.equal(part[0].workers, frames[1].workers);
  assert.deepEqual(castOf(part).ids(), [lead, child]);
});

test('text at the limits never makes a cartridge that this office would refuse', () => {
  const odd = [{ at: start, workers: [worker(start, { name: `${'a'.repeat(47)}😀`, project: 'left\u202eright\n', intent: '\ud800' })] }];
  const cartridge = makeCartridge(odd, { mode: 'private', title: `${'t'.repeat(79)}😀`, keep: { names: true, projects: true, summaries: true } });
  assert.deepEqual(readCartridge(cartridge), cartridge);
  assert.equal(cartridge.frames[0].workers[0].project, 'left right');
});

test('a link carries an anonymous clip of the moment and refuses everything else', async () => {
  const { link } = await clipLink(frames, { at: start + 1000, title: 'Look here' });
  assert.ok(link.startsWith(linkKey) && link.length <= limits.link);
  const clip = await readClip(link);
  assert.deepEqual([clip.mode, clip.title, clip.frames.length], ['public', 'Look here', 3]);
  for (const secret of [...Object.values(canaries), ...secrets]) assert.ok(!said(clip).includes(secret), secret);

  const pack = async (text) => {
    const bytes = new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
    return linkKey + Buffer.from(bytes).toString('base64url');
  };
  await assert.rejects(readClip(await pack(' '.repeat(3 << 20))), /unpacks to too much/);
  await assert.rejects(readClip(await pack(said(make({ mode: 'private', keep: { names: true } })))), /not a public clip/);
  for (const bad of [linkKey, `${linkKey}!!`, link.slice(0, -9), '#other', linkKey + 'A'.repeat(limits.link + 1)])
    await assert.rejects(readClip(bad), /Not a usable cartridge/);
});

const load = (name) => readFile(new URL(`../web/${name}`, import.meta.url), 'utf8');
test('a standalone page holds the whole player, contacts nothing and gives back only its data', async () => {
  const hostile = '</script><script>alert(1)</script><!--';
  const cartridge = make({ mode: 'educational', title: hostile, summary: hostile, notes: [{ ...notes[0], text: hostile }] });
  const page = await standalone(cartridge, load, 'once');
  assert.deepEqual(parseCartridge(page), cartridge);
  assert.equal(page.split('<script').length - 1, 3);
  assert.equal(page.split('</script').length - 1, 3);
  assert.ok(!page.includes('<!--'));
  assert.match(page, /default-src 'none'; script-src 'nonce-once'/);
  const [, map] = /<script type="importmap" nonce="once">(.+?)<\/script>/.exec(page),
    { imports } = JSON.parse(map);
  for (const address of Object.values(imports)) {
    const text = Buffer.from(address.replace('data:text/javascript;base64,', ''), 'base64').toString();
    // Every module finds the ones it needs in the file itself.
    for (const [, name] of text.matchAll(/\bfrom\s*['"]([^'"]+)['"]/g)) assert.ok(Object.hasOwn(imports, name), name);
    assert.doesNotMatch(text, /\bimport\s*\(|import\.meta|\bfetch\s*\(|\bEventSource\b/);
  }
  // A page whose script was changed still only gives data, or nothing.
  assert.deepEqual(parseCartridge(page.replace('await face.load()', 'steal()')), cartridge);
  assert.throws(() => parseCartridge(page.replace(pageData.open, '<script>')), /holds no cartridge/);
  assert.throws(() => parseCartridge('<html></html>'), /holds no cartridge/);
});

test('the player that travels with a cartridge leaves the rest of the office at home', async () => {
  const sources = await gather(load);
  for (const file of ['office.js', 'building/vault.js', 'panels/controls.js', 'crew/residence.js', 'building/arcade.js']) assert.ok(!sources.has(file), file);
});

test('every Oracle lesson is a valid cartridge that says it was written, with a question to answer', () => {
  assert.deepEqual(shelf.map(({ id }) => id), ['persistence', 'recovery', 'approval', 'memory', 'compression', 'collaboration']);
  for (const { id } of shelf) {
    const cartridge = lesson(id);
    assert.equal(cartridge.scripted, true);
    assert.ok(cartridge.notes.some(({ kind }) => kind === 'question'), id);
    assert.ok(cartridge.frames.some(({ workers }) => workers.some((w) => w.oracle?.some(({ phase }) => phase === 'success'))), id);
    assert.deepEqual(parseCartridge(said(cartridge)), cartridge);
  }
});
