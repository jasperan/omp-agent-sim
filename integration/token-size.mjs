// Measures how many characters of tool output make one token, for docs/savings.md:
//   node integration/token-size.mjs [days] [sessions folder]
// Reads local OMP logs and prints sums only, never text, names or paths.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { estimate } from '../token-size.mjs';

const days = Number(process.argv[2] ?? 7), root = process.argv[3] ?? join(homedir(), '.omp', 'agent', 'sessions');
const least = 2000, most = 200_000, fewest = 30; // Characters in a sample, and samples for a model
// Anything else that adds input between two replies spoils the comparison.
const spoils = new Set(['compaction', 'custom_message', 'ttsr_injection', 'model_change', 'branch_summary']);
const logs = readdirSync(root, { recursive: true }).filter((name) => name.endsWith('.jsonl')).map((name) => join(root, name))
  .filter((file) => Date.now() - statSync(file).mtimeMs < days * 86_400_000).sort();

const samples = [];
let first = Infinity, last = 0;
for (const [session, file] of logs.entries()) {
  let before, chars = 0, results = 0, clean = true;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    let record;
    try {
      record = JSON.parse(line);
    } catch {
      continue;
    }
    const { message } = record;
    if (spoils.has(record.type)) clean = false;
    if (record.type !== 'message' || !message) continue;
    if (message.role === 'toolResult') {
      const parts = typeof message.content === 'string' ? [{ type: 'text', text: message.content }] : (message.content ?? []);
      if (parts.some((part) => part.type !== 'text')) clean = false;
      results++;
      chars += parts.reduce((sum, { text }) => sum + (text?.length ?? 0), 0);
    } else if (message.role === 'assistant') {
      const { usage, model } = message;
      if (!usage) continue;
      const input = (usage.input ?? 0) + (usage.cacheRead ?? 0) + (usage.cacheWrite ?? 0);
      // The reply itself joins the next input, so its own output is taken off.
      const tokens = before && input - before.input - before.output;
      if (clean && results && tokens > 0 && before.model === model && chars > least && chars < most) {
        const at = Date.parse(record.timestamp);
        first = Math.min(first, at);
        last = Math.max(last, at);
        samples.push({ session, model, chars, results, tokens });
      }
      before = input ? { input, output: usage.output ?? 0, model } : undefined;
      chars = results = 0;
      clean = true;
    } else clean = false;
  }
}

const middle = (list) => list.sort((a, b) => a - b)[list.length >> 1];
// Leaves out the 5% at either end, where something unrecorded was added or removed.
function trim(list) {
  const ratios = list.map((s) => s.tokens / s.chars).sort((a, b) => a - b),
    low = ratios[Math.floor(ratios.length * 0.05)], high = ratios[Math.floor(ratios.length * 0.95)];
  return list.filter((s) => s.tokens / s.chars >= low && s.tokens / s.chars <= high);
}
// tokens = overhead × results + chars / size, by least squares weighted by 1 / chars
function fit(list) {
  let rr = 0, rc = 0, cc = 0, rt = 0, ct = 0;
  for (const { chars, results, tokens } of list) {
    rr += (results * results) / chars;
    rc += results;
    cc += chars;
    rt += (results * tokens) / chars;
    ct += tokens;
  }
  const by = rr * cc - rc * rc;
  return { overhead: (rt * cc - ct * rc) / by, size: by / (rr * ct - rc * rt) };
}
const error = (list, guess) => `${Math.round(100 * middle(list.map((s) => Math.abs(guess(s) / s.tokens - 1))))}%`;

console.log(`${logs.length} logs, ${new Date(first).toISOString().slice(0, 10)} to ${new Date(last).toISOString().slice(0, 10)}, ${samples.length} samples`);
console.table([...Map.groupBy(samples, (s) => s.model)].filter(([, list]) => list.length >= fewest).sort((a, b) => b[1].length - a[1].length).map(([model, all]) => {
  const list = trim(all), { size, overhead } = fit(list);
  // Fitted on every other session, tried on the rest.
  const half = fit(list.filter((s) => s.session % 2)), rest = list.filter((s) => s.session % 2 === 0);
  return {
    model, samples: list.length, sessions: new Set(list.map((s) => s.session)).size, 'chars/token': Number(size.toFixed(2)), overhead: Math.round(overhead),
    'error, 4 chars': error(list, (s) => s.chars / 4), 'error, office': error(list, (s) => estimate(s.chars, model)),
    'error, held out': rest.length >= fewest && list.length - rest.length >= fewest ? error(rest, (s) => half.overhead * s.results + s.chars / half.size) : '—',
  };
}));
