import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { modelProvider } from '../server/provider.mjs';
import { Signals } from '../server/signals.mjs';
import { identity, watchOffice } from '../server/watcher.mjs';
import { replay } from '../server/replay.mjs';
import { sharedWorker } from '../server/visibility.mjs';

test('direct providers and resold models are identified by explicit names', () => {
  for (const [host, model, expected] of [
    ['deepseek', 'deepseek-v4.1-flash', 'deepseek'],
    ['opencode-go', 'deepseek-v4.1-flash', 'deepseek'],
    ['fireworks', 'accounts/fireworks/models/deepseek-v4', 'deepseek'],
    ['huggingface', 'deepseek-ai/DeepSeek-V3', 'deepseek'],
    ['amazon-bedrock', 'us.deepseek.r1-v1:0', 'deepseek'],
    ['anthropic', 'claude-opus-5-5', 'anthropic'],
    ['github-copilot', 'claude-sonnet-4.5', 'anthropic'],
    ['openrouter', 'anthropic/claude-sonnet-4.5:beta', 'anthropic'],
    ['amazon-bedrock', 'eu.anthropic.claude-opus-5-5-v1:0', 'anthropic'],
    ['openai', 'a-model-named-tomorrow', 'openai'],
    ['openai-codex', 'gpt', 'openai'],
    ['openrouter', '~openai/gpt-latest', 'openai'],
    ['azure', 'gpt-4o', 'openai'],
    ['azure', 'gpt-35-turbo', 'openai'],
    ['cursor', 'gpt-5.5-high', 'openai'],
    ['groq', 'openai/gpt-oss-120b', 'openai'],
    ['github-copilot', 'o4-mini', 'openai'],
  ])
    assert.equal(modelProvider(host, model), expected, `${host}/${model}`);
});

test('unknown, look-alike and contradictory names identify nobody', () => {
  for (const [host, model] of [
    ['openrouter', 'auto'],
    ['google', 'gemini-3-pro'],
    ['xai', 'grok-5'],
    ['local', 'gpt-j-6b'],
    ['local', 'gpt4all-falcon'],
    ['local', 'gpt-neox-20b'],
    ['local', 'qwen3-claude-distill'],
    ['local', 'claudette'],
    ['my-openai-proxy', 'house-model'],
    ['openai', 'claude-opus-5-5'],
    ['anthropic', 'deepseek-v4'],
    ['constructor', '__proto__'],
    [undefined, undefined],
    [7, {}],
  ])
    assert.equal(modelProvider(host, model), null, `${host}/${model}`);
});

const epoch = Date.UTC(2025, 0, 6, 9);
function session() {
  const log = new Signals(false);
  const push = (ms, record) => log.push({ timestamp: new Date(epoch + ms).toISOString(), ...record });
  return {
    log,
    change: (ms, model, extra) => push(ms, { type: 'model_change', model, ...extra }),
    init: (ms, resolvedModel) => push(ms, { type: 'session_init', agent: 'scout', resolvedModel }),
    reply: (ms, provider, model, extra) =>
      push(ms, {
        type: 'message',
        message: { role: 'assistant', stopReason: 'stop', content: [], provider, model, ...extra },
      }),
  };
}

test('the provider follows every switch, including to an unknown model', () => {
  const { log, change } = session();
  assert.equal(log.provider, null);
  change(0, 'openai-codex/gpt-5.5');
  assert.equal(log.provider, 'openai');
  change(1, 'openrouter/deepseek/deepseek-v4', { role: 'fallback', resolvedModelIsFallback: true });
  assert.equal(log.provider, 'deepseek');
  change(2, 'google/gemini-3-pro');
  assert.equal(log.provider, null);
  change(3, 'anthropic/claude-opus-5-5');
  change(4, undefined);
  assert.equal(log.provider, 'anthropic');
});

test('replies identify the model when no switch was recorded', () => {
  const { log, reply } = session();
  reply(0, 'opencode-go', 'deepseek-v4.1-flash');
  assert.equal(log.provider, 'deepseek');
  reply(1);
  assert.equal(log.provider, 'deepseek');
  reply(2, 'google', 'gemini-3-pro');
  assert.equal(log.provider, null);
});

test('a reply begun before a switch does not undo it', () => {
  const { log, change, reply } = session();
  change(100, 'anthropic/claude-opus-5-5');
  reply(200, 'openai', 'gpt-5.5', { timestamp: epoch + 50 });
  assert.equal(log.provider, 'anthropic');
  reply(300, 'openai', 'gpt-5.5', { timestamp: epoch + 250 });
  assert.equal(log.provider, 'openai');
});

test('a router’s own choice counts, but an internal alias does not hide the request', () => {
  const { log, reply } = session();
  reply(0, 'openrouter', 'auto', { upstreamModel: 'anthropic/claude-sonnet-4.5' });
  assert.equal(log.provider, 'anthropic');
  reply(1, 'github-copilot', 'gpt-5.5', { upstreamModel: 'capi-internal-7' });
  assert.equal(log.provider, 'openai');
});

test('a subagent’s header names its first model only', () => {
  const { log, init, change } = session();
  init(0, 'anthropic/claude-opus-5-5');
  assert.deepEqual([log.provider, log.role], ['anthropic', 'scout']);
  change(1, 'deepseek/deepseek-v4');
  init(2, 'anthropic/claude-opus-5-5');
  assert.equal(log.provider, 'deepseek');
});

test('live and replayed workers state a provider and model, shared ones only the provider', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'after-hours-provider-')),
    file = join(root, 'grove', 'lead.jsonl'),
    base = Date.now() - 5000;
  let watcher, live;
  t.after(() => {
    watcher?.stop();
    rmSync(root, { recursive: true, force: true });
  });
  const row = (ms, record) => JSON.stringify({ timestamp: new Date(base + ms).toISOString(), ...record }) + '\n';
  const change = (ms, model) => row(ms, { type: 'model_change', model });
  mkdirSync(join(root, 'grove'));
  writeFileSync(
    file,
    row(0, { type: 'message', message: { role: 'user', content: [] } }) + change(10, 'openai/gpt-PRIVATE'),
  );
  const open = () => {
    watcher?.stop();
    watcher = watchOffice(root, (json) => ([live] = JSON.parse(json).workers));
  };
  open();
  assert.deepEqual([live.provider, live.model], ['openai', 'gpt-PRIVATE']);
  assert.equal(sharedWorker(live).provider, 'openai');
  appendFileSync(file, change(20, 'house/PRIVATE'));
  open();
  assert.deepEqual([live.provider, live.model], [null, 'PRIVATE']);
  assert.equal(sharedWorker(live).provider, null);

  const { frames } = await replay(root, identity(root, file).id);
  assert.deepEqual(
    frames.map(({ workers: [worker] }) => [worker.provider, worker.model]),
    [
      [null, undefined],
      ['openai', 'gpt-PRIVATE'],
      [null, 'PRIVATE'],
    ],
  );
  assert.doesNotMatch(JSON.stringify(sharedWorker(live)), /PRIVATE/);
});
