// Opt-in: npm run test:wing. Opens every room of the building in a private Chrome
// profile, first over the demo and then over a made-up OMP log, and checks that the two
// never mix. Set SHOTS to a directory for a picture of each room. Needs no database.
import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { idFor } from '../../server/watcher.mjs';
import { openOffice, pause } from './browser.mjs';

const rooms = ['tower', 'workshop', 'library', 'laboratory', 'academy', 'museum', 'arcade', 'treasury', 'utilities'];
const shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive: true });

// Runs before the page's scripts: what the page asked for, complained about and left running.
function witness() {
  if (!location.host) return;
  const seen = window.seen = { requests: [], problems: [], intervals: new Set(), blobs: [], closed: [] };
  const ask = window.fetch;
  window.fetch = (target, options) => {
    seen.requests.push(`${options?.method ?? 'GET'} ${new URL(target.url ?? target, location).pathname}`);
    return ask(target, options);
  };
  const complain = console.error;
  console.error = (...words) => {
    seen.problems.push(words.map((w) => w?.stack ?? String(w)).join(' '));
    complain(...words);
  };
  addEventListener('securitypolicyviolation', (e) => seen.problems.push(`Blocked by policy: ${e.violatedDirective} ${e.blockedURI}`));
  addEventListener('error', (e) => e.target !== window && seen.problems.push(`Not loaded: ${e.target.src ?? e.target.href}`), true);
  const every = window.setInterval, stop = window.clearInterval;
  window.setInterval = (...args) => {
    const id = every(...args);
    seen.intervals.add(id);
    return id;
  };
  window.clearInterval = (id) => {
    seen.intervals.delete(id);
    stop(id);
  };
  const keep = URL.createObjectURL;
  URL.createObjectURL = (blob) => {
    seen.blobs.push(blob);
    return keep.call(URL, blob);
  };
}

const temp = mkdtempSync(join(tmpdir(), 'ah-wing-')), sessions = join(temp, 'sessions');
const secret = 'canary-secret-words';
// One session changed a file again after its tests passed; the other did not.
function record(project, cost, steps) {
  const cwd = join(temp, project), dir = join(sessions, project);
  mkdirSync(cwd, { recursive: true });
  mkdirSync(dir, { recursive: true });
  let at = Date.now() - 120_000, calls = 0;
  const rows = [], row = (r) => rows.push(JSON.stringify({ timestamp: new Date(at += 2000).toISOString(), ...r }));
  const reply = (message) => row({ type: 'message', message: { role: 'assistant', provider: 'anthropic', model: 'claude-opus-4', ...message } });
  const usage = { input: 1200, output: 340, cacheRead: 800, cacheWrite: 0, cost: { input: 0.006, output: cost / steps.length - 0.006, total: cost / steps.length } };
  row({ type: 'session', id: project, cwd });
  row({ type: 'message', message: { role: 'user', content: [{ type: 'text', text: secret }] } });
  for (const kind of steps) {
    const id = `call${++calls}`, path = join(cwd, 'src', 'canary-file.js');
    const [name, args, details, text] = kind === 'edit'
      ? ['edit', { path, input: secret }, { path, op: 'update', diff: `+1|${secret}`, firstChangedLine: 1 }, secret]
      : ['bash', { command: 'node --test' }, { exitCode: 0 }, 'ℹ tests 5\nℹ pass 5\nℹ fail 0\nℹ cancelled 0'];
    reply({ stopReason: 'toolUse', usage, content: [{ type: 'toolCall', id, name, arguments: args }] });
    row({ type: 'custom', customType: 'tool_execution_start', data: { toolCallId: id, toolName: name, args } });
    row({ type: 'message', message: { role: 'toolResult', toolName: name, toolCallId: id, isError: false, details, content: [{ type: 'text', text }] } });
  }
  reply({ stopReason: 'stop', content: [{ type: 'text', text: secret }] });
  const file = join(dir, 'lead.jsonl');
  writeFileSync(file, rows.join('\n') + '\n');
  return idFor(file);
}
const crew = [record('canary-stale', 0.0421, ['edit', 'test', 'edit']), record('canary-fresh', 0.0268, ['edit', 'test'])];

const office = await openOffice({ limit: 280_000, settings: { OMP_SESSIONS_DIR: sessions, AFTER_HOURS_VAULT: '0' } });
// An idle lead stays in the office for as long as its OMP session says it is open.
const stay = () => Promise.all(crew.map((id) => fetch(office.origin + 'health', { headers: { 'x-omp-session': `${idFor(sessions)}:${id}` } })));
await stay();
const lease = setInterval(stay, 30_000);
test.after(async () => {
  clearInterval(lease);
  await office.close();
  rmSync(temp, { recursive: true, force: true });
});
await office.call('Page.addScriptToEvaluateOnNewDocument', { source: `(${witness})()` });
await office.size(1440, 900);

const root = (id) => `document.querySelector('.wing[data-room="${id}"]')`;
async function until(expression, what, seconds = 15) {
  for (let n = 0; n < seconds * 10; n++) {
    if (await office.evaluate(expression)) return;
    await pause(100);
  }
  assert.fail(`${what} (${JSON.stringify([office.errors, await office.evaluate('window.seen?.problems')])})`);
}
// A navigation answers before the new page exists, so the old one is marked first.
async function visit(query) {
  await office.evaluate('window.left = true');
  await office.call('Page.navigate', { url: office.origin + query });
  await until(`!window.left && document.readyState === 'complete' && !document.getElementById('startup')`, 'The office did not open');
}
async function ready(id) {
  await until(`['ready', 'failed'].includes(${root(id)}?.dataset.state)`, `${id} did not open`);
  assert.equal(await office.evaluate(`${root(id)}.querySelector('.wing-fault')?.textContent ?? ''`), '', `${id} failed`);
  assert.equal(await office.evaluate(`document.querySelectorAll('.wing').length`), 1);
}
const text = (id) => office.evaluate(`${root(id)}.innerText`);
const press = async (key, windowsVirtualKeyCode) => {
  for (const type of ['keyDown', 'keyUp']) await office.call('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode });
};
async function healthy() {
  assert.deepEqual(office.errors, []);
  assert.deepEqual(await office.evaluate('window.seen.problems'), []);
}
async function shoot(name) {
  if (shots) writeFileSync(join(shots, `${name}.png`), Buffer.from((await office.call('Page.captureScreenshot')).data, 'base64'));
}
// Controls as Chrome reads them out. A nameless one cannot be used by ear.
async function nameless() {
  const { nodes } = await office.call('Accessibility.getFullAXTree');
  const roles = ['button', 'link', 'textbox', 'searchbox', 'combobox', 'listbox', 'slider', 'spinbutton', 'checkbox', 'radio', 'tab', 'dialog'];
  return nodes.filter((n) => !n.ignored && roles.includes(n.role?.value) && !n.name?.value?.trim()).map((n) => n.role.value);
}

const scene = 'demo&at=60&light=dusk&season=autumn&weather=clear&motion=off';
const click = (selector) => office.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
const asked = (path) => office.evaluate(`window.seen.requests.filter((r) => r.endsWith(${JSON.stringify(path)})).length`);

for (const id of rooms) test(`${id}: opens in the demo, reads well, fits a phone and closes`, async () => {
  await office.size(1440, 900);
  await visit(`?${scene}&room=${id}`);
  await ready(id);
  const words = await text(id);
  assert.ok(words.trim().length > 80, 'the room says next to nothing');
  assert.doesNotMatch(words, /canary/, 'live work showed up in the demo');
  assert.doesNotMatch(words, /\bundefined\b|\bNaN\b|\[object |\bInfinity\b/);
  assert.equal(await asked('/journal') + await asked('/vault'), 0, 'the demo asked for live records');
  assert.ok(await office.evaluate(`(() => {
    const art = document.querySelector('canvas.wing-art'), { data } = art.getContext('2d').getImageData(0, 0, art.width, art.height);
    return new Set(new Uint32Array(data.buffer)).size;
  })()`) > 8, 'the picture of the room is blank');
  assert.deepEqual(await nameless(), [], 'controls without a name');
  assert.ok(await office.evaluate(`document.querySelector('dialog.ah-wing').contains(document.activeElement)`), 'focus stayed outside');
  await shoot(id);
  await office.size(390, 844);
  await pause(200);
  const wide = await office.evaluate(`[document.documentElement, document.querySelector('dialog.ah-wing'), ${root(id)}].map((e) => e.scrollWidth - e.clientWidth)`);
  assert.ok(Math.max(...wide) <= 1, `wider than a phone by ${wide}`);
  await shoot(`${id}-phone`);
  await office.size(1440, 900);
  // A link leads straight into the room, so there is no building to go back to.
  await press('Escape', 27);
  await until(`!document.querySelector('.wing') && !document.querySelector('dialog[open]')`, 'Escape did not lead to the office');
  await click('#building');
  await click(`dialog.ah-tower button[data-room="${id}"]`);
  await ready(id);
  await press('Escape', 27);
  await until(`!document.querySelector('.wing') && document.querySelector('dialog.ah-tower').open`, 'Escape did not lead back to the building');
  await healthy();
});

test('going in and out of every room leaves nothing running behind', async () => {
  // Close up the office paints no city of its own, which would hide a room held by its painter.
  await visit(`?${scene}&cam=400_260_240`);
  const tour = async () => {
    for (const id of rooms) {
      await click('#building');
      await click(`dialog.ah-tower button[data-room="${id}"]`);
      await ready(id);
      await office.evaluate(`void window.seen.closed.push(['${id}', new WeakRef(${root(id)})])`);
      await click('.wing-close');
      await until(`!document.querySelector('.wing')`, `${id} did not close`);
    }
  };
  // Chrome keeps a closed room in its last layout until it has made the next frame, and a
  // collection before that counts the room as still there. What leaks survives both.
  const left = async () => {
    await office.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))');
    await office.call('HeapProfiler.collectGarbage');
    const { metrics } = await office.call('Performance.getMetrics');
    assert.deepEqual(await office.evaluate('window.seen.closed.filter(([, room]) => room.deref()).map(([id]) => id)'), [], 'closed rooms are still in memory');
    return { intervals: await office.evaluate('window.seen.intervals.size'), listeners: metrics.find((m) => m.name === 'JSEventListeners').value };
  };
  await office.call('Performance.enable');
  // The first tours may set up things that stay for good.
  await tour();
  await tour();
  const before = await left();
  for (let n = 0; n < 3; n++) await tour();
  const after = await left();
  assert.equal(after.intervals, before.intervals);
  assert.ok(after.listeners - before.listeners < 3 * rooms.length, `listeners grew from ${before.listeners} to ${after.listeners}`);
  await healthy();
});

test('live work: a later edit makes the tests stale, and the reported cost is counted', async () => {
  await visit('?room=workshop');
  await ready('workshop');
  const folder = (project) => `${root('workshop')}.querySelector('[data-case][data-project="${project}"]')`;
  for (const [project, evidence, cost] of [['canary-stale', 'stale', 0.0421], ['canary-fresh', 'passed', 0.0268]]) {
    await until(`${folder(project)}?.dataset.evidence === '${evidence}'`, `${project} is not ${evidence}`);
    const spend = await office.evaluate(`(() => { const e = ${folder(project)}.querySelector('[data-spend]'); return [Number(e.dataset.spend), e.textContent]; })()`);
    assert.ok(Math.abs(spend[0] - cost) < 1e-9, `${project} cost ${spend[0]}, not ${cost}`);
    assert.ok(spend[1].includes(`$${cost}`), spend[1]);
  }
  await shoot('workshop-live');
  await healthy();
});

test('the journal keeps words, commands and paths out, and answers only this page', async () => {
  await visit('');
  const { events } = await office.evaluate(`fetch('./journal').then((r) => r.json())`);
  const kinds = new Set(events.map((e) => e.kind));
  for (const kind of ['start', 'result', 'usage']) assert.ok(kinds.has(kind), `no ${kind} in the journal`);
  const raw = JSON.stringify(events);
  for (const hidden of [secret, temp, 'canary-file', 'node --test']) assert.ok(!raw.includes(hidden), `the journal holds ${hidden}`);
  for (const [path, options] of [['journal', { headers: { 'X-Forwarded-For': '10.0.0.1' } }],
    ['vault', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }]]) {
    const status = await office.evaluate(`fetch('./${path}', ${JSON.stringify(options)}).then((r) => r.status)`);
    assert.ok(status >= 400 && status < 500, `/${path} answered ${status}`);
  }
});

for (const id of rooms) test(`${id}: opens on live work without anything from the demo`, async () => {
  await visit(`?room=${id}`);
  await ready(id);
  await pause(300);
  assert.doesNotMatch(await text(id), /night-mail|field-notes|tide-tables|\bundefined\b|\bNaN\b|\[object |\bInfinity\b/);
  await healthy();
});

test('changing between live and demo on one page never mixes them', async () => {
  const cases = () => office.evaluate(`[...${root('workshop')}.querySelectorAll('[data-case]')].map((e) => e.dataset.project)`);
  const look = async (mine, other) => {
    await click('#building');
    await click('dialog.ah-tower button[data-room="workshop"]');
    await ready('workshop');
    // Long enough for a late answer from the journal to arrive in the wrong place.
    await pause(1500);
    const found = await cases();
    assert.ok(found.some((p) => mine.test(p)), `nothing of its own: ${found}`);
    assert.ok(!found.some((p) => other.test(p)), `mixed: ${found}`);
    await click('.wing-close');
    await until(`!document.querySelector('.wing')`, 'The workshop did not close');
  };
  const live = /^canary-/, demo = /^(night-mail|field-notes|tide-tables)$/;
  await visit('');
  await look(live, demo);
  await click('#mode');
  await look(demo, live);
  await click('#mode');
  await look(live, demo);
  await healthy();
});

test('a public cartridge of live work names nobody, and plays offline and after import', async () => {
  const act = (name) => click(`[data-action="${name}"]`);
  const seek = `Number(document.querySelector('input[name="seek"]').value)`;
  const plays = async () => {
    const from = await office.evaluate(seek);
    await act('play');
    await until(`${seek} !== ${from}`, 'the cartridge did not play');
  };
  await visit('');
  // A cartridge needs two moments of the visit.
  await pause(1500);
  appendFileSync(join(sessions, 'canary-fresh', 'lead.jsonl'), JSON.stringify({ timestamp: new Date().toISOString(), type: 'message',
    message: { role: 'assistant', stopReason: 'toolUse', content: [{ type: 'toolCall', id: 'later', name: 'read', intent: secret, arguments: { path: 'canary-file.js' } }] } }) + '\n');
  await pause(2500);
  await click('#building');
  await click('dialog.ah-tower button[data-room="arcade"]');
  await ready('arcade');
  await act('record');
  await office.evaluate(`(() => { const s = document.querySelector('select[name="mode"]'); s.value = 'public'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const files = {};
  for (const [action, file] of [['export', 'cartridge.json'], ['standalone', 'cartridge.html']]) {
    const count = await office.evaluate('window.seen.blobs.length');
    await act(action);
    await until(`window.seen.blobs.length > ${count}`, `${action} made no file`);
    const made = await office.evaluate('window.seen.blobs.at(-1).text()');
    for (const hidden of ['canary', temp]) assert.ok(!made.includes(hidden), `${file} holds ${hidden}`);
    const today = String(Date.now()).slice(0, 6);
    assert.doesNotMatch(made, new RegExp(`\\b${today}\\d{7}\\b`), `${file} tells the hour`);
    writeFileSync(files[action] = join(temp, file), made);
  }
  await healthy();

  // Put it back in through the file slot, as another person would.
  await visit(`?${scene.replace('&motion=off', '')}&room=arcade`);
  await ready('arcade');
  const insert = async (file) => {
    const { root: page } = await office.call('DOM.getDocument');
    const { nodeId } = await office.call('DOM.querySelector', { nodeId: page.nodeId, selector: 'input[type="file"][name="cartridge"]' });
    await office.call('DOM.setFileInputFiles', { nodeId, files: [file] });
    await pause(500);
  };
  const trap = JSON.parse(readFileSync(files.export, 'utf8'));
  trap.title = '<img src=x onerror="window.sprung = true">';
  writeFileSync(join(temp, 'trap.json'), JSON.stringify(trap));
  await insert(join(temp, 'trap.json'));
  assert.ok(await office.evaluate(`!window.sprung && !document.querySelector('img[src="x"]')`), 'a cartridge title became markup');
  await insert(files.export);
  await plays();
  await healthy();

  await office.call('Page.navigate', { url: pathToFileURL(files.standalone).href });
  await until(`location.protocol === 'file:' && !!document.querySelector('[data-ready]')`, 'the offline page did not open');
  await plays();
  assert.equal(await office.evaluate(`performance.getEntriesByType('resource').filter((e) => /^(https?|file):/.test(e.name)).length`), 0, 'the offline page asked for more files');
  assert.deepEqual(office.errors, []);
  await shoot('cartridge-offline');
});
