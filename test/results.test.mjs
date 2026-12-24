import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { countText, createCounter, resultPayload } from '../result-tokens.mjs';
import { createClouds } from '../clouds.js';
import { identity, watchOffice } from '../watcher.mjs';

test('ordinary o200k_base counts include code, Unicode and repeated punctuation', () => {
  for (const [text, expected] of [
    ['', 0], ['hello world', 2], ['antidisestablishmentarianism', 6], ['お誕生日おめでとう', 8],
    ['2 + 2 = 4', 7], ['\n\n  \r\n', 2], ["\nconst x = await fetch('/projects?q=茶'); // test\n", 15],
    ['.'.repeat(30000), 470], ['工具の結果：ファイルを確認しました。', 10], ['Result: café 🦊', 6],
  ]) assert.equal(countText(text), expected);
  assert.deepEqual(resultPayload({ content: 'hello world', outputTokens: 0 }), { count: 0 });
  assert.deepEqual(resultPayload({ content: 'hello world', usage: { output_tokens: 47 } }), { count: 47 });
});

test('new tool results, including errors and async settlement, each emit a private receipt, not historical rows', { timeout: 5000 }, async t => {
  const root = mkdtempSync(join(tmpdir(), 'results-'));
  mkdirSync(join(root, '-personal-team'));
  const file = join(root, '-personal-team', 'lead.jsonl');
  const at = Date.now() - 1500, timestamp = new Date(at).toISOString();
  const line = fields => JSON.stringify({ timestamp, ...fields }) + '\n';
  const result = (id, fields) => line({ type: 'message', message: { role: 'toolResult', toolCallId: id, toolName: 'read', ...fields } });
  const start = line({ type: 'message', message: { role: 'assistant', stopReason: 'toolUse', content: [{ type: 'toolCall', id: 'later', name: 'read' }] } });
  writeFileSync(file, result('history', { outputTokens: 999 }) + start);
  const receipts = [];
  const { promise, resolve } = Promise.withResolvers();
  const counter = createCounter(data => { receipts.push(data); if (receipts.length === 4) resolve(); });
  const office = watchOffice(root, () => {}, () => [], counter);
  const keepAlive = setTimeout(() => {}, 5000);
  t.after(() => { clearTimeout(keepAlive); office.stop(); rmSync(root, { recursive: true, force: true }); });
  appendFileSync(file, result('later', { isError: true, content: [{ type: 'text', text: 'hello world' }], details: { outputTokens: 99 } }) +
    result('parallel', { content: [{ type: 'text', text: 'Record complete' }, { type: 'image', data: 'private' }, { type: 'text', text: 'お誕生日おめでとう' }] }) +
    result('background', { details: { async: { state: 'running' } }, content: [] }) +
    line({ type: 'custom', customType: 'job_result', data: { toolCallId: 'background', result: { usage: { output: 317 }, content: 'private' } } }));
  office.refresh();
  office.refresh();
  await promise;
  const { id } = identity(root, file);
  assert.deepEqual(receipts, [2, 10, 0, 317].map(tokens => ({ id, at, tokens, source: tokens === 317 ? 'reported' : 'o200k_base' })));
});

test('only the recipient carries a cloud, parallel receipts stack and reduced motion still expires', () => {
  let now = 100;
  const clouds = createClouds(() => now);
  const labels = [];
  const ctx = { canvas: { width: 900, height: 600 }, save() {}, restore() {}, measureText: text => ({ width: text.length * 7 }),
    fillRect() {}, fillText: (text, x, y) => labels.push({ text, x, y }) };
  const draw = () => {
    labels.length = 0;
    clouds.draw(ctx, [{ id: 'lead', x: 200 }, { id: 'child', x: 600 }], a => ({ x0: a.x - 12, x1: a.x + 12, y0: 240, feet: 300 }), x => x, y => y, 1);
  };
  clouds.add({ id: 'child', tokens: 71 });
  clouds.add({ id: 'child', tokens: 1024 });
  clouds.add({ id: 'other', tokens: 900 });
  draw();
  assert.deepEqual(labels.map(l => l.text), ['+1,024 tokens', '+71 tokens']);
  assert.ok(labels.every(l => Math.abs(l.x - 600) < 1 && l.y < 240));
  const y = labels[0].y;
  assert.ok(labels[1].y + 22 < y);
  now += 500;
  draw();
  assert.ok(labels[0].y < y);
  clouds.motion(true);
  draw();
  assert.equal(labels[0].y, y);
  now += 1550;
  draw();
  assert.deepEqual(labels, []);
});
