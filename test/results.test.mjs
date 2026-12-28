import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Actions, countText, createCounter, resultPayload } from '../server/result-tokens.mjs';
import { resultLabel } from '../web/crew/activity.js';
import { createClouds } from '../web/scene/clouds.js';
import { identity, watchOffice } from '../server/watcher.mjs';

test('ordinary o200k_base counts include code, Unicode and repeated punctuation', () => {
  for (const [text, expected] of [
    ['', 0], ['hello world', 2], ['antidisestablishmentarianism', 6], ['お誕生日おめでとう', 8],
    ['2 + 2 = 4', 7], ['\n\n  \r\n', 2], ["\nconst x = await fetch('/projects?q=茶'); // test\n", 15],
    ['.'.repeat(30000), 470], ['工具の結果：ファイルを確認しました。', 10], ['Result: café 🦊', 6],
  ]) assert.equal(countText(text), expected);
  assert.deepEqual(resultPayload({ content: 'hello world', outputTokens: 0 }), { count: 0 });
  assert.deepEqual(resultPayload({ content: 'hello world', usage: { output_tokens: 47 } }), { count: 47 });
});

test('each action that ends emits one private receipt with its input, output and time', { timeout: 5000 }, async t => {
  const root = mkdtempSync(join(tmpdir(), 'results-'));
  mkdirSync(join(root, '-personal-team'));
  const file = join(root, '-personal-team', 'lead.jsonl');
  const at = Date.now() - 1500, time = ms => new Date(at + ms).toISOString();
  const line = fields => JSON.stringify({ timestamp: time(0), ...fields }) + '\n';
  const result = (id, fields) => line({ type: 'message', message: { role: 'toolResult', toolCallId: id, toolName: 'read', ...fields } });
  const request = calls => line({ type: 'message', message: { role: 'assistant', stopReason: 'toolUse',
    content: Object.entries(calls).map(([id, args]) => ({ type: 'toolCall', id, name: 'bash', arguments: args })) } });
  const start = (toolCallId, ms) => line({ type: 'custom', customType: 'tool_execution_start', data: { toolCallId, toolName: 'bash', startedAt: time(ms) } });
  const job = (toolCallId, ms, result) => line({ timestamp: time(ms), type: 'custom', customType: 'job_result', data: { toolCallId, result } });
  const text = (...texts) => texts.map(text => ({ type: 'text', text }));
  const moved = { async: { state: 'running' } };
  const args = { failing: { command: 'PRIVATE one' }, parallel: { command: 'PRIVATE, a rather longer command' }, build: { command: 'PRIVATE build' }, agent: { command: 'PRIVATE agent' } };
  writeFileSync(file, result('history', { outputTokens: 999 }) + request(args) + start('failing', -4000) + start('parallel', -3000) + start('build', -2000) + start('agent', -1000));
  const receipts = [], published = [];
  const { promise, resolve } = Promise.withResolvers();
  const counter = createCounter(data => { receipts.push(data); if (receipts.length === 5) resolve(); });
  const office = watchOffice(root, json => published.push(json), () => [], counter);
  const keepAlive = setTimeout(() => {}, 5000);
  t.after(() => { clearTimeout(keepAlive); office.stop(); rmSync(root, { recursive: true, force: true }); });
  appendFileSync(file,
    // Logged together, though the first ended long before the second.
    result('parallel', { timestamp: at - 2750, content: [...text('Record complete'), { type: 'image', data: 'PRIVATE' }, ...text('お誕生日おめでとう')] }) +
    result('failing', { timestamp: at - 500, isError: true, content: text('hello world'), details: { outputTokens: 99, wallTimeMs: 3210 } }) +
    result('build', { details: moved, content: text('hello world') }) +
    result('agent', { details: moved, content: text('PRIVATE') }) +
    request({ unknown: undefined }) +
    job('agent', 7000, { usage: { input: 40, cacheRead: 2, output: 317 }, content: 'PRIVATE' }) +
    job('build', 1000, { content: text('hello world') }) +
    result('orphan', { content: [] }));
  office.refresh();
  await promise;
  const { id } = identity(root, file), size = value => countText(JSON.stringify(value));
  const local = { outputSource: 'o200k_base', inputSource: 'o200k_base' };
  assert.deepEqual(receipts, [
    { id, at, output: 10, input: size(args.parallel), elapsedMs: 250, ...local },
    { id, at, output: 2, input: size(args.failing), elapsedMs: 3210, ...local },
    { id, at: at + 7000, output: 317, input: 42, elapsedMs: 8000, outputSource: 'reported', inputSource: 'reported' },
    { id, at: at + 1000, output: 4, input: size(args.build), elapsedMs: 3000, ...local },
    { id, at, output: 0, outputSource: 'o200k_base' },
  ]);
  const events = JSON.parse(published.at(-1)).workers[0].events;
  assert.equal(resultLabel(events.find(e => e.outcome === 'failed')), 'Failed · 3.2 s');
  assert.doesNotMatch(JSON.stringify([published, receipts]), /PRIVATE/);
});

test('a call held for permission is timed from the answer, and an early job waits for its call', () => {
  const actions = new Actions(), stamp = ms => new Date(ms).toISOString();
  const custom = (customType, ms, data) => actions.push({ type: 'custom', customType, timestamp: stamp(ms), data });
  const message = (ms, message) => actions.push({ type: 'message', timestamp: stamp(ms), message });
  message(0, { role: 'assistant', content: ['asked', 'refused', 'early'].map(id => ({ type: 'toolCall', id, arguments: { id } })) });
  for (const id of ['asked', 'refused', 'early']) custom('tool_execution_start', 1000, { toolCallId: id });
  custom('tool_approval_resolved', 9000, { toolCallId: 'asked', approved: true });
  custom('tool_approval_resolved', 9000, { toolCallId: 'refused', approved: false });
  assert.equal(message(9500, { role: 'toolResult', toolCallId: 'asked', content: 'x' }).elapsedMs, 500);
  assert.equal(message(9500, { role: 'toolResult', toolCallId: 'refused', content: 'x' }).elapsedMs, undefined);
  assert.equal(custom('job_result', 3000, { toolCallId: 'early', result: { content: 'done' } }), undefined);
  assert.deepEqual(message(3100, { role: 'toolResult', toolCallId: 'early', content: 'moved', details: { async: { state: 'running' } } }),
    { input: { texts: [{ id: 'early' }] }, output: { texts: ['moved', 'done'] }, elapsedMs: 2000 });
});

function stage(width = 900) {
  let now = 100, painted;
  const clouds = createClouds(() => now), labels = [];
  const ctx = { canvas: { width, height: 600 }, save() {}, restore() {}, measureText: text => ({ width: text.length * 7 }),
    createLinearGradient: () => ({ addColorStop() {} }), fillRect() { painted = this.fillStyle; }, fillText: (text, x, y) => labels.push({ text, x, y, fill: painted, half: text.length * 3.5 + 7 }) };
  const draw = (actors = [{ id: 'lead', x: 200 }, { id: 'child', x: 600 }]) => {
    labels.length = 0;
    clouds.draw(ctx, actors, a => ({ x0: a.x - 12, x1: a.x + 12, y0: 240, feet: 300 }), x => x, y => y, 1);
  };
  return { clouds, labels, draw, pass: ms => { now += ms; } };
}

test('only the recipient carries receipts, parallel ones stack and reduced motion still expires', () => {
  const { clouds, labels, draw, pass } = stage();
  clouds.add({ id: 'child', output: 71, input: 9, elapsedMs: 16 });
  clouds.add({ id: 'child', output: 1024, input: 12345, elapsedMs: 12340 });
  clouds.add({ id: 'other', output: 900 });
  draw();
  assert.deepEqual(labels.map(l => l.text), ['+12,345', '+1,024', '12.3s', '+9', '+71', '16ms']);
  const [input, output, elapsed, older] = labels;
  assert.equal(new Set([output, input, elapsed].map(l => l.fill)).size, 3);
  assert.equal(input.fill, older.fill);
  assert.ok(input.x < output.x && output.x < elapsed.x);
  assert.ok(input.x < 600 && elapsed.x > 600 && labels.every(l => l.y < 240));
  const { y } = output;
  assert.ok(input.y === y && elapsed.y === y && older.y + 22 < y);
  pass(500);
  draw();
  assert.ok(labels[0].y < y);
  clouds.motion(true);
  draw();
  assert.equal(labels[0].y, y);
  pass(1550);
  draw();
  assert.deepEqual(labels, []);
});

test('a finished task floats each measured saving once, on its own color, and old news stays quiet', () => {
  const { clouds, labels, draw, pass } = stage();
  const child = (savings) => [{ id: 'child', savings }, { id: 'lead' }];
  const shown = () => { draw(); return labels.map(l => l.text).reverse(); };
  clouds.settle(child({ at: 1, tokens: 50, chars: 40, cost: 10 }), true);
  assert.equal(clouds.active(), false);
  const next = child({ at: 2, tokens: 66.67, chars: 0.04, cost: 0 });
  clouds.settle(next);
  clouds.settle(next);
  assert.deepEqual(shown(), ['Tool tokens −66.7%', 'Tool output −<0.1%', 'Task cost 0%']);
  assert.equal(new Set(labels.map(l => l.fill)).size, 3);
  assert.equal(new Set(labels.map(l => l.y)).size, 3);
  // Shorter receipts added later run out first.
  clouds.add({ id: 'child', output: 7 });
  pass(2000);
  assert.equal(clouds.expired(), true);
  assert.equal(shown().length, 3);
  pass(3000);
  assert.deepEqual(shown(), []);
  clouds.settle(child({ at: 3, tokens: 20 }));
  assert.deepEqual(shown(), ['Tool tokens −20%'], 'a measure nobody took is left out');
});

test('savings sit right of the correct green output in a parallel batch, in either arrival order', () => {
  const { clouds, labels, draw, pass } = stage();
  clouds.add({ id: 'child', ticket: 1, output: 77, elapsedMs: 200 });
  clouds.shortened({ id: 'child', ticket: 2, saved: 1234, delivered: 80 });
  clouds.shortened({ id: 'child', ticket: 1, saved: 89, delivered: 82 });
  clouds.add({ id: 'child', ticket: 2, output: 55 });
  draw();
  assert.deepEqual(labels.map(l => l.text), ['+80', '~1,234 saved', '+82', '~89 saved', '200ms']);
  for (const i of [0, 2]) {
    const output = labels[i], saved = labels[i + 1];
    assert.equal(output.y, saved.y);
    assert.ok(output.x + output.half < saved.x - saved.half);
    assert.notEqual(output.fill, saved.fill);
  }
  pass(3300);
  draw();
  assert.deepEqual(labels, []);
});

test('late savings do not replay a result or reset its height', () => {
  const { clouds, labels, draw, pass } = stage(320);
  clouds.add({ id: 'lead', ticket: 1, output: 77 });
  pass(900);
  draw();
  const y = labels[0].y;
  clouds.shortened({ id: 'lead', ticket: 1, saved: 220 });
  draw();
  assert.equal(labels[0].y, y);
  clouds.add({ id: 'lead', ticket: 2, output: 90 });
  pass(4000);
  clouds.shortened({ id: 'lead', ticket: 2, saved: 110 });
  draw();
  assert.deepEqual(labels.map(l => l.text), ['~110 saved']);
});

test('receipt units use unrounded boundaries and stay right of input and output', () => {
  for (const [elapsedMs, expected] of [
    [0, '0ms'], [999, '999ms'], [1000, '1.0s'], [1500, '1.5s'],
    [59_999, '60.0s'], [60_000, '60.0s'], [60_001, '1.0min'], [90_000, '1.5min'],
  ]) {
    const { clouds, labels, draw } = stage(320);
    clouds.add({ id: 'lead', input: 42, output: 13, elapsedMs });
    draw();
    assert.deepEqual(labels.map(l => l.text), ['+42', '+13', expected]);
    const [input, output, time] = labels;
    assert.ok(input.x + input.half <= output.x - output.half);
    assert.ok(output.x + output.half <= time.x - time.half);
    assert.ok(time.x + time.half <= 320);
  }
});

test('measures that nobody took are left out, and crowded receipts never overlap', () => {
  const { clouds, labels, draw } = stage(320);
  clouds.add({ id: 'lead' });
  assert.equal(clouds.active(), false);
  clouds.add({ id: 'lead', output: 0 });
  draw();
  assert.deepEqual(labels.map(l => l.text), ['+0']);
  for (let i = 0; i < 12; i++) clouds.add({ id: i % 2 ? 'lead' : 'child', output: 999_999, input: 12_345_678, elapsedMs: 185_770 });
  draw([{ id: 'lead', x: 10 }, { id: 'child', x: 300 }]);
  assert.deepEqual(labels.slice(0, 3).map(l => l.text), ['+12.3M', '+999,999', '3.1min']);
  assert.equal(labels.length, 37);
  for (const [i, a] of labels.entries()) {
    assert.ok(a.x - a.half >= 0 && a.x + a.half <= 320);
    for (const b of labels.slice(0, i)) assert.ok(Math.abs(a.y - b.y) >= 21 || Math.abs(a.x - b.x) >= a.half + b.half);
  }
});
