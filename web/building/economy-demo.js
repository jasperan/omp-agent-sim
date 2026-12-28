// An illustrative journal for the demo only. Its figures are invented, the rooms say
// so, and nothing from here reaches a live view, a recording or storage.
const shift = 40 * 60_000, history = 9 * 3_600_000;
const mix = (...n) => n.reduce((h, v) => Math.imul(h ^ v, 2654435761) ^ (h >>> 13), 97) >>> 0;
const examples = [['read', 'source'], ['bash', 'test'], ['bash', 'git'], ['read', 'docs'], ['bash', 'search'],
  ['bash', 'build'], ['mcp', 'database'], ['bash', 'log'], ['mcp', 'browser'], ['read', 'data']];
let last;

export function demoEvents(workers, now) {
  const leads = workers.filter((w) => !w.parent).slice(0, 5);
  const crews = leads.map((lead) => [lead, ...workers.filter((w) => w.parent === lead.id).slice(0, 2)]);
  const key = `${Math.floor(now / 10_000)} ${crews.flat().map((w) => w.id).join()}`;
  if (last?.key === key) return last.events;
  const events = [];
  for (const [c, crew] of crews.entries())
    for (let n = Math.floor((now - history) / shift); n * shift <= now; n++)
      for (const [m, w] of crew.entries()) {
        const from = n * shift + (c * 4 + m * 3) * 60_000, seed = mix(n, c, m), shaped = n % 3 > 0;
        const common = { v: 1, runtime: 'omp', worker: w.id, project: w.project, scope: `demo-${w.project}`, ...(w.parent && { parent: w.parent }),
          model: ['opus', 'gpt', 'gemini'][c % 3], role: w.role, task: `demo-${n}` };
        const put = (minutes, kind, more) => {
          const at = from + Math.round(minutes * 60_000);
          if (at <= now) events.push({ ...common, id: `demo-${c}-${m}-${n}-${events.length}`, at, kind, ...more });
        };
        const steps = 6 + (seed % 4), broken = seed % 3 === 0;
        let fresh = 0, held = 0, back = 0, kept = 0; // Tokens saved since the last reply and before it, and those read back
        for (let i = 0; i < steps; i++) {
          const r = mix(seed, i), input = 9000 + i * 2600 + (r % 3000);
          put(i * 2.6, 'usage', { input, cache: Math.round(input * (i ? 0.72 : 0.1)), output: 260 + (r % 900), cost: Number((input * 1.6e-6 + (260 + (r % 900)) * 14e-6).toFixed(6)),
            ...(fresh + held && { avoided: Number((fresh * 2e-6 + held * 0.16e-6).toFixed(6)) }),
            ...(back + kept && { returned: Number((back * 2e-6 + kept * 0.16e-6).toFixed(6)) }) });
          held += fresh;
          kept += back;
          fresh = back = 0;
          const [tool, category] = examples[r % examples.length], action = `demo-${r % 7}`;
          put(i * 2.6 + 0.8, 'result', { tool, outcome: 'ok', key: action, durationMs: 300 + (r % 2600) });
          if (!shaped || i % 2) continue;
          const original = 2400 + (r % 5200), saved = Math.round(original * (0.5 + (r % 30) / 100)), ref = `demo-${c}-${m}-${n}-${i}`;
          put(i * 2.6 + 0.8, 'shorten', { tool, category, key: action, ref, input: original, output: original - saved, saved });
          fresh = saved;
          if (r % 4) continue;
          back = Math.round(original * (r % 8 ? 0.2 : 1.05));
          put(i * 2.6 + 1.7, 'recover', { tool: 'read', ref, outcome: 'ok', output: back, durationMs: 40 + (r % 90) });
        }
        const end = steps * 2.6;
        put(end - 5, 'result', { tool: 'edit', artifact: 'edit', outcome: 'ok' });
        if (broken) put(end - 4, 'result', { tool: 'bash', artifact: 'test', outcome: 'failed', durationMs: 5200 });
        if (seed % 5) put(end, 'result', { tool: 'bash', artifact: 'test', outcome: 'tests-passed', durationMs: 6100 });
        put(end + 0.4, 'finish', { outcome: seed % 11 ? 'finished' : 'stopped' });
      }
  events.sort((a, b) => a.at - b.at);
  last = { key, events };
  return events;
}
