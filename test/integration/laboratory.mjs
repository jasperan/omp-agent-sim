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
  const o = await openOffice({ settings: { OMP_SESSIONS_DIR: root, AFTER_HOURS_VAULT: '0' } });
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
  appendFileSync(file, message({ role: 'assistant', stopReason: 'toolUse', content: [{ type: 'toolCall', id: 'private-call', name: 'bash', arguments: { command: 'echo private-command' } }] }) + saved('private-call') +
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
  await o.size(1360, 850);
  await click('.wing-close');
  appendFileSync(file, message({ role: 'assistant', stopReason: 'toolUse', content: [{ type: 'toolCall', id: 'later', name: 'read', arguments: { path: 'example' } }] }) +
    message({ role: 'toolResult', toolName: 'read', toolCallId: 'later', isError: false, content: [{ type: 'text', text: body(10) }] }) +
    saved('later'));
  for (let i = 0; i < 40 && !await evaluate(`window.receipts.some(([text], i, a) => text === '+1,000' && a[i + 1]?.[0] === '~1,500 saved')`); i++) await pause(75);
  await shot('savings-popup');
  const paint = await evaluate('window.receipts');
  const index = paint.findLastIndex(([text]) => text === '+1,000');
  assert.ok(index >= 0, JSON.stringify(paint));
  const [, left, y] = paint[index], [text, right, baseline, rainbow] = paint[index + 1];
  assert.deepEqual([text, baseline, rainbow], ['~1,500 saved', y, true]);
  assert.ok(right > left);
  assert.deepEqual(o.errors, []);
});
