import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createJournal } from '../journal.mjs';
import { watchOffice } from '../watcher.mjs';

// One result of 880 characters cut to 88 by a plugin that takes four characters a token,
// then an exact read of 44 characters of the original.
function savings(t, model) {
  const root = mkdtempSync(join(tmpdir(), 'office-size-')), timestamp = new Date().toISOString();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'grove'));
  const reply = (id, path) => ({ type: 'message', message: { role: 'assistant', model, stopReason: 'toolUse',
    content: [{ type: 'toolCall', id, name: 'read', arguments: { path } }],
    usage: { input: 100, output: 1, cost: { total: 0.02, input: 0.01 } } } });
  const result = (toolCallId, text) => ({ type: 'message', message: { role: 'toolResult', toolName: 'read', toolCallId,
    isError: false, content: [{ type: 'text', text }] } });
  const rows = [
    { type: 'session', id: 'one', cwd: root }, { type: 'model_change', model: `provider/${model}` },
    { type: 'message', message: { role: 'user', content: 'go' } }, reply('a', 'big.txt'),
    { type: 'custom', customType: 'after-hours:vector-reduction', data: { session: 'one', reduction: 90, saved: 198,
      callId: 'a', originalChars: 880, originalTokens: 220, savedTokens: 198 } },
    result('a', '\nFull output: local://1.log'.padStart(88, 'x')), reply('b', 'local://1.log'),
    result('b', 'x'.repeat(44)), reply('c', 'other.txt'),
  ];
  writeFileSync(join(root, 'grove', 'one.jsonl'), rows.map((row) => JSON.stringify({ timestamp, ...row }) + '\n').join(''));
  let totals;
  const journal = createJournal(root);
  watchOffice(root, (json) => ({ totals } = JSON.parse(json)), undefined, undefined, { journal }).stop();
  const { events } = JSON.parse(journal.read()), { counter } = totals, of = (kind) => events.find((e) => e.kind === kind);
  return { tokens: [counter.saved, counter.toolInput], shorten: [of('shorten').saved, of('shorten').input], back: of('recover').output,
    avoided: Number(counter.avoided.toFixed(6)), returned: Number(counter.returned.toFixed(6)) };
}

test('tokens and dollars saved follow the size of a token in the model at work', (t) => {
  // At 0.0001 a token, sent twice; the read back once.
  assert.deepEqual(savings(t, 'claude-opus-5'), { tokens: [360, 400], shorten: [360, 400], back: 20, avoided: 0.072, returned: 0.002 });
  assert.deepEqual(savings(t, 'unheard-of'), { tokens: [198, 220], shorten: [198, 220], back: 11, avoided: 0.0396, returned: 0.0011 });
});
