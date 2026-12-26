import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createJournal } from '../server/journal.mjs';
import { watchOffice } from '../server/watcher.mjs';

// One result of 880 characters cut to 88, then an exact read of 44 characters of the original.
function savings(t, sizes) {
  const root = mkdtempSync(join(tmpdir(), 'office-size-')), timestamp = new Date().toISOString();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'grove'));
  const reply = (id, path) => ({ type: 'message', message: { role: 'assistant', stopReason: 'toolUse',
    content: [{ type: 'toolCall', id, name: 'read', arguments: { path } }],
    usage: { input: 100, output: 1, cost: { total: 0.02, input: 0.01 } } } });
  const result = (toolCallId, text) => ({ type: 'message', message: { role: 'toolResult', toolName: 'read', toolCallId,
    isError: false, content: [{ type: 'text', text }] } });
  const rows = [
    { type: 'session', id: 'one', cwd: root }, { type: 'message', message: { role: 'user', content: 'go' } }, reply('a', 'big.txt'),
    { type: 'custom', customType: 'after-hours:vector-reduction', data: { session: 'one', reduction: 90, saved: sizes.savedTokens,
      callId: 'a', originalChars: 880, ...sizes } },
    result('a', '\nFull output: local://1.log'.padStart(88, 'x')), reply('b', 'local://1.log'),
    result('b', 'x'.repeat(44)), reply('c', 'other.txt'),
  ];
  writeFileSync(join(root, 'grove', 'one.jsonl'), rows.map((row) => JSON.stringify({ timestamp, ...row }) + '\n').join(''));
  let totals;
  const journal = createJournal(root);
  watchOffice(root, (json) => ({ totals } = JSON.parse(json)), undefined, undefined, { journal }).stop();
  const { events } = JSON.parse(journal.read()), { counter } = totals;
  return { saved: counter.saved, back: events.find((e) => e.kind === 'recover').output,
    avoided: Number(counter.avoided.toFixed(6)), returned: Number(counter.returned.toFixed(6)) };
}

test('an original read back is counted in tokens of the size Oracle Vector Agent used', (t) => {
  // At 0.0001 a token, the savings are sent twice and the read back once.
  assert.deepEqual(savings(t, { originalTokens: 400, savedTokens: 360 }), { saved: 360, back: 20, avoided: 0.072, returned: 0.002 });
  assert.deepEqual(savings(t, { savedTokens: 198 }), { saved: 198, back: 11, avoided: 0.0396, returned: 0.0011 }, 'older plugins took four characters');
});
