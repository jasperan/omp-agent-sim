// Opt-in: node --test test/integration/academy.mjs. Walks through the Academy in a private
// Chrome profile over made-up OMP logs: grade runs of one drill, compare two setups,
// link two sessions, wear a pin. Set SHOTS to a directory for pictures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { idFor } from '../../server/watcher.mjs';
import { openOffice, pause } from './browser.mjs';

const shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const temp = mkdtempSync(join(tmpdir(), 'ah-academy-')), sessions = join(temp, 'sessions'), cwd = join(temp, 'garden');
mkdirSync(cwd, { recursive: true });

// Adds one turn to a session's log. `seconds` is the time each step takes.
const calls = {};
function record(name, model, steps, seconds, cost, at) {
  const dir = join(sessions, name), file = join(dir, 'lead.jsonl'), first = !(name in calls);
  mkdirSync(dir, { recursive: true });
  const rows = [], row = (r) => rows.push(JSON.stringify({ timestamp: new Date(at += seconds * 1000).toISOString(), ...r }));
  const usage = { input: 1200, output: 340, cacheRead: 800, cacheWrite: 0, cost: { total: cost / (steps.length + 1) } };
  const reply = (message) => row({ type: 'message', message: { role: 'assistant', provider: 'x', model, usage, ...message } });
  if (first) row({ type: 'session', id: name, cwd });
  row({ type: 'message', message: { role: 'user', content: [{ type: 'text', text: 'canary' }] } });
  for (const kind of steps) {
    const n = (calls[name] = (calls[name] ?? 0) + 1);
    const id = `call${n}`, path = join(cwd, `${name}-${n}.js`), good = kind !== 'red';
    const [tool, args, details, text] = kind === 'edit'
      ? ['edit', { path, input: 'canary' }, { path, op: 'update', diff: '+1|canary', firstChangedLine: 1 }, 'canary']
      : ['bash', { command: 'node --test' }, { exitCode: good ? 0 : 1 }, `ℹ tests 5\nℹ pass ${good ? 5 : 4}\nℹ fail ${good ? 0 : 1}\nℹ cancelled 0`];
    reply({ stopReason: 'toolUse', content: [{ type: 'toolCall', id, name: tool, arguments: args }] });
    row({ type: 'custom', customType: 'tool_execution_start', data: { toolCallId: id, toolName: tool, args } });
    row({ type: 'message', message: { role: 'toolResult', toolName: tool, toolCallId: id, isError: !good, details, content: [{ type: 'text', text }] } });
  }
  reply({ stopReason: 'stop', content: [{ type: 'text', text: 'canary' }] });
  appendFileSync(file, rows.join('\n') + '\n');
  return idFor(file);
}
const ago = (minutes) => Date.now() - minutes * 60_000;
const crew = [
  record('a1', 'opus', ['edit', 'red', 'edit', 'green'], 6, 0.31, ago(14)),
  record('a2', 'opus', ['edit', 'green'], 7, 0.22, ago(13)),
  record('a3', 'opus', ['edit', 'green'], 8, 0.26, ago(12)),
  record('b1', 'gpt', ['edit', 'green'], 20, 0.12, ago(11)),
  record('b2', 'gpt', ['edit', 'red'], 22, 0.14, ago(10)),
  record('b3', 'gpt', ['edit', 'green', 'edit'], 18, 0.16, ago(9)),
];
const office = await openOffice({ limit: 120_000, settings: { OMP_SESSIONS_DIR: sessions, AFTER_HOURS_VAULT: '0' } });
const stay = () => Promise.all(crew.map((id) => fetch(office.origin + 'health', { headers: { 'x-omp-session': `${idFor(sessions)}:${id}` } })));
await stay();
const lease = setInterval(stay, 30_000);
test.after(async () => {
  clearInterval(lease);
  await office.close();
  rmSync(temp, { recursive: true, force: true });
});

async function until(expression, what) {
  for (let n = 0; n < 150; n++) {
    if (await office.evaluate(expression)) return;
    await pause(100);
  }
  assert.fail(`${what} ${JSON.stringify(office.errors)} ${await office.evaluate(`document.querySelector('.wing')?.innerText`)}`);
}
const room = `document.querySelector('.wing[data-room="academy"]')`;
const text = () => office.evaluate(`${room}.innerText`);
const press = (label) => office.evaluate(`(() => {
  const b = [...${room}.querySelectorAll('button')].find((b) => b.checkVisibility() && b.textContent.startsWith(${JSON.stringify(label)}));
  if (!b || b.disabled) throw new Error('No button ' + ${JSON.stringify(label)});
  b.click();
})()`);
const set = (label, value) => office.evaluate(`(() => {
  const field = [...${room}.querySelectorAll('label')].find((l) => l.textContent.startsWith(${JSON.stringify(label)})).querySelector('input, select, textarea');
  field.value = ${JSON.stringify(value)};
  field.dispatchEvent(new Event('change', { bubbles: true }));
})()`);
async function shoot(name, heading) {
  if (!shots) return;
  await office.evaluate(heading ? `[...${room}.querySelectorAll('h4')].find((h) => h.textContent === ${JSON.stringify(heading)}).scrollIntoView()`
    : `document.querySelector('.wing-hall')?.scrollTo(0, 0)`);
  await pause(100);
  writeFileSync(join(shots, `${name}.png`), Buffer.from((await office.call('Page.captureScreenshot')).data, 'base64'));
}

test('six runs of one drill are graded, compared and turned into a record', async () => {
  await office.size(1440, 1400);
  await office.call('Page.navigate', { url: office.origin + '?room=academy' });
  await until(`${room}?.dataset.state === 'ready' && !!${room}.querySelector('.ac-measures')`, 'The Academy did not open.');
  await until(`${room}.innerText.includes('From the journal')`, 'The journal did not arrive.');
  assert.doesNotMatch(await text(), /canary|undefined|NaN|\[object/);
  await shoot('records');

  await press('Training arena');
  assert.match(await text(), /No drills yet/);
  await press('New drill');
  await press('Fix a failing test');
  await set('Time, minutes', '5');
  await shoot('form');
  await press('Save drill');
  const turns = await office.evaluate(`[...[...${room}.querySelectorAll('label')].find((l) => l.textContent.startsWith('Turn')).querySelectorAll('option')].map((o) => o.value).filter(Boolean)`);
  assert.equal(turns.length, 6);
  for (const turn of turns) {
    await set('Turn', turn);
    await press('Add this turn');
  }
  const words = await text();
  assert.match(words, /opus · .* 3 runs/);
  assert.match(words, /All 6 finished runs compared/);
  // One of the slower setup failed its tests and one edited after them.
  const outcomes = await office.evaluate(`[...${room}.querySelectorAll('.ac-runs > li')].map((li) => li.dataset.outcome).sort().join()`);
  assert.equal(outcomes, 'failed,passed,passed,passed,passed,unproven');
  await shoot('arena');
  await shoot('results', 'Results');
  await office.evaluate(`${room}.querySelector('.ac-lane button[data-outcome=failed]').click()`);
  assert.equal(await office.evaluate(`document.activeElement.closest('details')?.open`), true);

  // An assignment made by hand: the brief is copied and the desk opens, nothing is sent.
  await office.evaluate(`navigator.clipboard.writeText = async (words) => { window.copied = words; }`);
  await set('Worker', crew[0]);
  await press('Copy brief and go to their desk');
  await until(`!document.querySelector('dialog.ah-wing').open && !document.getElementById('inspector').hidden`, 'Their desk did not open.');
  assert.match(await office.evaluate('window.copied'), /^Run the test suite/);
  record('a1', 'opus', ['edit', 'green'], 0.05, 0.2, Date.now() + 50);
  await pause(1500);
  await office.call('Page.navigate', { url: office.origin + '?room=academy' });
  await until(`${room}?.dataset.state === 'ready' && !!${room}.querySelector('.ac-measures')`, 'The Academy did not open again.');
  await press('Training arena');
  await until(`${room}.innerText.includes('All 7 finished runs compared')`, 'The assignment was not graded.');

  await press('Who has done this');
  assert.match(await text(), /opus · lead has the strongest record: 4 of 4 similar turns proven/);
  await shoot('match');

  await press('Crew records');
  const pick = `${room}.querySelector('select[data-key^="others-"]')`;
  for (const project of ['a2', 'a3']) {
    await office.evaluate(`${pick}.value = [...${pick}.options].find((o) => o.text.includes(' · ${project} · ')).value`);
    await press('Link');
  }
  assert.match(await text(), /3 linked sessions/);
  await shoot('linked');
  // Together they have enough proven turns for a pin.
  await press('Proof seal');
  assert.match(await text(), /now wears the proof seal/);
  await shoot('pins', 'Works with');
  const worn = await office.evaluate(`JSON.parse(localStorage['after-hours:pins'])`);
  assert.equal(Object.keys(worn).length, 3);
  if (shots) {
    const pin = { kind: 'seal', tier: 2, color: '#e99865' };
    await office.evaluate(`localStorage['after-hours:pins'] = ${JSON.stringify(JSON.stringify(Object.fromEntries(crew.map((id) => [id, pin]))))}`);
    await office.call('Page.navigate', { url: office.origin });
    await pause(9000);
    await office.evaluate(`document.getElementById('crew').click()`);
    await pause(500);
    await office.evaluate(`[...document.querySelectorAll('#people button')].find((b) => b.textContent.includes('Alice')).click()`);
    await pause(1000);
    const { data } = await office.call('Page.captureScreenshot', { clip: { x: 700, y: 300, width: 740, height: 560, scale: 2 } });
    writeFileSync(join(shots, 'office.png'), Buffer.from(data, 'base64'));
  }
  const kept = await office.evaluate(`JSON.parse(localStorage['after-hours:academy'])`);
  assert.equal(kept.links[0].members.length, 3);
  assert.equal(kept.runs.filter((r) => r.receipt).length >= 6, true);

  // Nothing of this reaches the demo.
  await office.call('Page.navigate', { url: office.origin + '?demo&at=60&motion=off&room=academy' });
  await until(`${room}?.dataset.state === 'ready' && ${room}.innerText.includes('scripted')`, 'The demo Academy did not open.');
  await shoot('demo');
  await press('Training arena');
  assert.match(await text(), /No drills yet/);
  await office.size(390, 844);
  await press('Crew records');
  await pause(200);
  assert.ok(await office.evaluate(`${room}.scrollWidth <= ${room}.clientWidth + 1`), 'The room is wider than a phone.');
  await shoot('phone');
  assert.deepEqual(office.errors, []);
});
