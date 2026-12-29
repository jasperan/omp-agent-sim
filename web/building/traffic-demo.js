// An illustrative trace loop for the laboratory only. Like the savings lab's
// demo journal it never reaches a recording, local storage or a live feed.
const examples = [
  { path: 'vector', client: 'plugin', action: 'shape', tool: 'read', category: 'source', originalChars: 19332, deliveredChars: 4868, originalTokens: 5686, savedTokens: 4254 },
  { path: 'driver', client: 'plugin', action: 'rerank', durationMs: 196 },
  { path: 'vault', action: 'searchPackages', method: 'vector', access: 'read', queryChars: 78, returned: 4, limit: 8, topScore: 0.861, durationMs: 92, requestBytes: 253, responseBytes: 4870 },
  { path: 'mcp', action: 'query', client: 'mcp', statements: 1, traits: ['join', 'where', 'aggregate', 'order'], sqlChars: 228, responseChars: 932, rows: 14, durationMs: 73 },
  { path: 'container', action: 'query', client: 'sqlplus', statements: 1, sqlChars: 87, errorCode: 'ORA-00942', phase: 'failed', durationMs: 304 },
  { path: 'reports', action: 'append', method: 'key', access: 'write', sent: 22, stored: 22, agents: 3, inputTokens: 3462, outputTokens: 941, durationMs: 61 },
  { path: 'dsn', action: 'query', client: 'python', statements: 1, sqlChars: 163, traits: ['vector', 'binds', 'limit'], responseChars: 1242, durationMs: 820 },
  { path: 'vector', client: 'plugin', action: 'shape', tool: 'bash', category: 'test', originalChars: 12382, deliveredChars: 3663, originalTokens: 3642, savedTokens: 2565 },
  { path: 'driver', client: 'plugin', action: 'embed', durationMs: 145 },
  { path: 'driver', client: 'plugin', action: 'recall', phase: 'unknown', reason: 'no-answer' },
];
export function demonstration(workers, now, cast) {
  const step = Math.floor(now / 6000), rows = [];
  for (const w of workers) for (const op of w.oracle ?? []) {
    const result = w.events.find(e => e.at === op.at && e.shortened);
    if (result) rows.push({ ...op, worker: w.id, tool: result.tool, originalTokens: result.output + result.shortened });
  }
  for (let i = 0; i < 50; i++) {
    const n = step - i, at = n * 6000, sample = examples[n % examples.length];
    const worker = sample.path === 'vault' || sample.path === 'reports' ? undefined : cast[n % cast.length];
    rows.push({ id: `demo-${n}`, worker, at, phase: 'success', ...sample,
      ...(sample.durationMs && { startedAt: at - sample.durationMs }) });
  }
  for (let n = step - 1; n <= step; n++) {
    const startedAt = n * 6000;
    rows.push({ id: `demo-store-${n}`, worker: cast[0], startedAt, action: 'store', path: 'driver', client: 'plugin',
      ...(n === step ? { phase: 'running', at: startedAt } : { phase: 'success', at: startedAt + 6000 }) });
  }
  return rows;
}
