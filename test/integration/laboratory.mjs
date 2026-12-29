// Real watcher, private session log and a disposable Chrome profile. No database.
import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openOffice, pause } from './browser.mjs';

test('Oracle laboratory: private traffic, two-phase updates, pause, keyboard and phone inspection', async t => {
  const root = mkdtempSync(join(tmpdir(), 'lab-')), file = join(root, 'grove', 'one.jsonl');
  mkdirSync(join(root, 'grove'));
  const line = row => JSON.stringify({ timestamp: new Date().toISOString(), ...row }) + '\n';
  const message = message => line({ type: 'message', message });
  const custom = (customType, data) => line({ type: 'custom', customType, data });
  const id = 'aabbccdd44332211', driver = phase => custom('after-hours:oracledb', { id, action: 'rerank', phase });
  writeFileSync(file, line({ type: 'session', id: 'one', cwd: root }) + message({ role: 'user', content: 'go' }));
  // Deliberately no OMP executable: this test must never query a developer's accounts.
  const o = await openOffice({ settings: { OMP_SESSIONS_DIR: root, AFTER_HOURS_VAULT: '0', PATH: root } });
  t.after(async () => { await o.close(); rmSync(root, { recursive: true, force: true }); });
  const { evaluate, call, origin } = o;
  const node = selector => `document.querySelector(${JSON.stringify(selector)})`;
  const click = selector => evaluate(`${node(selector)}.click()`);
  async function until(selector, text) {
    for (let n = 0; n < 100; n++) {
      if (await evaluate(`${node(selector)}?.innerText.includes(${JSON.stringify(text)})`)) return;
      await pause(80);
    }
    assert.fail(`${selector} never showed ${text}: ${await evaluate(`${node('.wing')}?.innerText`)} ${o.errors}`);
  }
  async function shot(name) {
    if (process.env.SHOTS) writeFileSync(join(process.env.SHOTS, `${name}.png`), Buffer.from((await call('Page.captureScreenshot')).data, 'base64'));
  }
  for (const headers of [{}, { 'sec-fetch-site': 'same-origin', referer: origin, 'x-forwarded-host': 'remote' }]) {
    assert.equal((await fetch(origin + 'oracle-traffic', { headers })).status, 403);
    assert.equal((await fetch(origin + 'omp-usage', { headers: { ...headers, 'X-After-Hours': 'limits' } })).status, 403);
  }
  // Observe the text the office paints, including its position and gradient.
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `{
    const draw = CanvasRenderingContext2D.prototype.fillText;
    window.receipts = [];
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
      if (/^(?:\\+\\d|~1,500 saved)/.test(text)) {
        window.receipts.push([text, x, y, this.fillStyle instanceof CanvasGradient]);
        if (window.receipts.length > 100) window.receipts.shift();
      }
      return draw.call(this, text, x, y, ...rest);
    };
  }` });
  await o.size(1360, 850);
  await call('Network.enable');
  await call('Network.setBlockedURLs', { urls: ['*oracle-traffic*'] });
  await call('Page.navigate', { url: origin + '?room=laboratory&motion=off' });
  await until('.trace-empty', 'Traffic unavailable');
  await shot('unavailable');
  await call('Network.setBlockedURLs', { urls: [] });
  await until('.trace-empty', 'No Oracle requests');
  assert.equal(await evaluate(`fetch('./oracle-traffic').then(r=>r.json()).then(({cursor}) =>
    fetch('./oracle-traffic?since=' + encodeURIComponent(cursor)).then(r=>r.status))`), 204);
  appendFileSync(file, driver('running'));
  await until('.trace-inspect', 'Running');
  await click('.trace-hold');
  appendFileSync(file, driver('success'));
  const saved = callId => custom('after-hours:vector-reduction', { session: 'one', callId, reduction: 60, saved: 1500, originalChars: 10000, originalTokens: 2500, savedTokens: 1500 });
  const body = n => 'private-result'.padEnd(4000 - `\nFull output: local://${n}.log`.length, '.') + `\nFull output: local://${n}.log`;
  appendFileSync(file, message({ role: 'assistant', stopReason: 'toolUse', usage: { input: 230, output: 345, cacheRead: 615, cacheWrite: 100, cost: { total: 0.02 } },
    content: [{ type: 'toolCall', id: 'private-call', name: 'bash', arguments: { command: 'git diff -- private-command' } }] }) + saved('private-call') +
    message({ role: 'toolResult', toolName: 'bash', toolCallId: 'private-call', isError: false, content: [{ type: 'text', text: body(9) }], details: { exitCode: 0 } }));
  await pause(1000);
  await shot('live-paused');
  assert.match(await evaluate(`${node('.trace-inspect')}.innerText`), /Running/);
  await click('.trace-hold');
  await until('.trace-rows', 'Shorten result');
  await evaluate(`${node('select[aria-label=\"Order\"]')}.focus()`);
  for (const type of ['keyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key: 'End', windowsVirtualKeyCode: 35 });
  await until('.trace-row', 'Shorten result');
  await click('.trace-row');
  await until('.trace-inspect', '1,500 tokens saved');
  const payload = await evaluate(`fetch('./oracle-traffic').then(r=>r.text())`);
  assert.doesNotMatch(payload, /private-|local:\/\//);
  assert.deepEqual(JSON.parse(payload).rows.map(r => r.phase), ['success', 'success']);
  assert.equal(JSON.parse(payload).rows.find(r => r.action === 'shape').category, 'git');
  await until('.trace-inspect', 'Git');
  await shot('live');
  await evaluate(`${node('.trace-row')}.focus()`);
  for (const type of ['keyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key: 'ArrowDown', windowsVirtualKeyCode: 40 });
  await until('.trace-inspect', 'Rerank');
  const sql = "sqlplus -s secret/password@host/db <<'SQL'\nwhenever sqlerror exit failure\nselect count(*) from private_table where dept = 42;\nSQL";
  appendFileSync(file, message({ role: 'assistant', stopReason: 'toolUse', content: [{ type: 'toolCall', id: 'query', name: 'bash', arguments: { command: sql } }] }) +
    custom('tool_execution_start', { toolCallId: 'query', toolName: 'bash', args: { command: sql } }) +
    message({ role: 'toolResult', toolName: 'bash', toolCallId: 'query', isError: true, details: { exitCode: 1 },
      content: [{ type: 'text', text: 'ORA-00942: private_table does not exist' }] }));
  await until('.trace-rows', 'Failed');
  await until('.trace-inspect', 'Rerank');
  assert.doesNotMatch(await evaluate(`fetch('./oracle-traffic').then(r=>r.text())`), /private_table|secret|password|count\(\*\)/);
  await click('.trace-row[data-phase=failed]');
  await until('.trace-inspect', 'ORA-00942');
  await until('.trace-inspect', 'Aggregate');
  await shot('failure');
  await click('.trace-toggle');
  await until('.trace-groups', '100%');
  await shot('grouped');
  await click('.trace-groups tr:has(.failed) button');
  await until('.trace-inspect', 'ORA-00942');
  await click('.trace-clear');
  await evaluate(`${node('.trace-tools input')}.focus()`);
  await call('Input.insertText', { text: 'no-such-request' });
  await until('.trace-empty', 'No matching');
  await click('.trace-empty button');
  await o.size(360, 800);
  await click('.trace-row:has(.trace-amount)');
  await until('.trace-inspect', '1,000 delivered');
  assert.equal(await evaluate(`${node('.trace-back')} === document.activeElement`), true);
  await click('.trace-back');
  assert.equal(await evaluate(`document.activeElement.matches('.trace-row')`), true);
  await click('.trace-switch button:nth-child(2)');
  await until('.eco', 'Were the originals needed?');
  await until('.saved-rank', 'Git');
  await click('[aria-label="Group savings"] button:last-child');
  await until('.saved-rank', 'bash');
  await click('.trace-switch button:nth-child(3)');
  await until('.quota', 'not installed');
  await until('.usage-strip', '945');
  await shot('usage-phone-live');
  await o.size(1360, 850);
  await click('.wing-close');
  await until('#tool-leader', 'Git');
  await shot('inputs-live');
  await click('#oracle-label');
  await until('.saved-rank', 'Git');
  await click('.wing-close');
  appendFileSync(file, message({ role: 'assistant', stopReason: 'toolUse', content: [{ type: 'toolCall', id: 'later', name: 'read', arguments: { path: 'example.js' } }] }) +
    message({ role: 'toolResult', toolName: 'read', toolCallId: 'later', isError: false, content: [{ type: 'text', text: body(10) }] }) +
    saved('later'));
  for (let i = 0; i < 40 && !await evaluate(`window.receipts.some(([text], i, a) => text === '+1,000' && a[i + 1]?.[0] === '~1,500 saved · Source code')`); i++) await pause(75);
  await shot('savings-popup');
  const paint = await evaluate('window.receipts');
  const index = paint.findLastIndex(([text]) => text === '+1,000');
  assert.ok(index >= 0, JSON.stringify(paint));
  const [, left, y] = paint[index], [text, right, baseline, rainbow] = paint[index + 1];
  assert.deepEqual([text, baseline, rainbow], ['~1,500 saved · Source code', y, true]);
  assert.ok(right > left);
  await call('Network.enable');
  await call('Network.setExtraHTTPHeaders', { headers: { 'X-Forwarded-Host': 'viewer.example' } });
  await call('Page.navigate', { url: origin });
  await until('#input-count', 'All 2');
  await click('#saved-inputs');
  await until('.saved-office-row', '1,500');
  const sharedRows = await evaluate(`[...document.querySelectorAll('.saved-office-row')].map(row => row.firstChild.textContent).sort()`);
  assert.deepEqual(sharedRows, ['Git', 'Source code']);
  assert.equal(await evaluate(`document.querySelector('.eco').innerText.includes('Paired runs')`), false);
  await shot('shared-inputs');
  await o.size(320, 850);
  await shot('shared-inputs-phone');
  await click('.wing-close');
  await shot('inputs-phone');
  assert.ok(await evaluate(`document.querySelector('#saved-inputs').getBoundingClientRect().right <= innerWidth`));
  await call('Network.setExtraHTTPHeaders', { headers: {} });
  await o.size(1360, 850);
  await o.visit('motion=off&at=0&scene=server');
  for (let i = 0; i < 80 && !await evaluate(`location.search.includes('demo') && document.readyState === 'complete' && !document.getElementById('startup')`); i++) await pause(75);
  await click('#more summary');
  await until('#omp-usage', 'OMP usage');
  await click('#omp-usage');
  await until('.quota', 'Illustrative limits');
  await until('.usage-strip', 'Input');
  assert.equal(await evaluate(`performance.getEntriesByType('resource').some(e => e.name.endsWith('/omp-usage'))`), false);
  await shot('usage');
  await click('.usage [aria-label="Period"] button:first-child');
  await click('.usage [aria-label="Measure"] button:last-child');
  await until('.usage-trend', 'Reported cost');
  await evaluate(`${node('.usage-trend')}.scrollIntoView()`);
  await shot('usage-trend');
  await click('.usage-bars button[tabindex="0"]');
  assert.ok(await evaluate(`!!document.querySelector('.usage-bars button[aria-pressed="true"]')`));
  await click('.trace-switch button:nth-child(2)');
  await until('.saved-rank', '');
  await evaluate(`${node('.saved-rank')}.scrollIntoView({block:'center'})`);
  await shot('saved-by-input');
  await evaluate(`[...document.querySelectorAll('.eco section h3')].find(h => h.textContent === 'Measured on a public benchmark').scrollIntoView()`);
  await shot('benchmark');
  await o.size(320, 850);
  await evaluate(`${node('.saved-table')}.scrollIntoView()`);
  await shot('saved-phone');
  const measured = `[...document.querySelectorAll('.eco section')].find(s => s.querySelector('h3')?.textContent === 'Measured on a public benchmark')`;
  assert.match(await evaluate(`${measured}.innerText`), /New input[\s\S]*−11\.4%[\s\S]*Cached input[\s\S]*−2\.9%[\s\S]*unclear[\s\S]*Output[\s\S]*−3\.8%/);
  await evaluate(`${measured}.scrollIntoView()`);
  await shot('benchmark-phone');
  const fits = `document.querySelector('.wing-hall').scrollWidth <= document.querySelector('.wing-hall').clientWidth`;
  assert.ok(await evaluate(fits), 'Savings lab should fit the phone, even the paired selectors');
  await click('.trace-switch button:nth-child(3)');
  assert.ok(await evaluate(fits), 'OMP usage should fit the phone');
  await shot('usage-phone');
  assert.ok(await evaluate(`['.trace-switch','.quota','.usage-strip'].every(s => document.querySelector(s).getBoundingClientRect().right <= innerWidth)`));
  assert.deepEqual(o.errors, []);
});
