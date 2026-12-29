import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const providers = new Set(['anthropic', 'openai', 'openai-codex', 'github-copilot', 'copilot', 'google', 'google-gemini-cli',
  'google-antigravity', 'gemini', 'codex', 'openrouter', 'zai', 'kimi', 'minimax', 'cursor', 'amazon-bedrock', 'deepseek', 'mistral', 'xai']);
const units = new Set(['percent', 'credits', 'tokens', 'requests', 'usd']);
const periods = new Set(['monthly', 'weekly', 'daily', 'hourly']);
const finite = n => Number.isFinite(n) && n >= 0 ? n : undefined;
const timestamp = n => Number.isSafeInteger(n) && n > 0 && n < 8.64e15 ? n : undefined;

// Even --redact retains account prefixes, metadata, credit IDs and custom
// labels. Project only numbers and standard vocabulary onto the local page.
export function limitsOf({ reports, generatedAt }) {
  const accounts = [], seen = new Map();
  for (const report of reports) {
    const provider = providers.has(report.provider) ? report.provider : 'other';
    const limits = [];
    for (const { amount, window, label, scope } of report.limits ?? []) {
      if (!amount) continue;
      const limit = finite(amount.limit), used = finite(amount.used), remaining = finite(amount.remaining);
      const fraction = finite(amount.usedFraction) ?? (finite(amount.remainingFraction) !== undefined ? 1 - amount.remainingFraction
        : limit && used !== undefined ? used / limit : undefined);
      if (fraction === undefined && remaining === undefined && used === undefined) continue;
      const match = /\b(sonnet|opus|haiku|codex|premium|extra|fast|pro|flash)\b/i.exec(`${label} ${window?.label}`);
      limits.push({ fraction, limit, used, remaining, unit: units.has(amount.unit) ? amount.unit : undefined,
        period: periods.has(window?.id) ? window.id : undefined, durationMs: finite(window?.durationMs),
        resetsAt: timestamp(window?.resetsAt), tier: match?.[0].toLowerCase(), shared: scope?.shared === true });
    }
    if (!limits.length) continue;
    const number = (seen.get(provider) ?? 0) + 1;
    seen.set(provider, number);
    accounts.push({ provider, number, at: timestamp(report.fetchedAt), limits });
  }
  return { at: timestamp(generatedAt), accounts };
}

// A single in-flight check across tabs. No shell, request-supplied flags,
// extensions or background polling. Do not retain or forward raw CLI errors.
export function usageReader() {
  let check, expires = 0;
  return () => {
    if (!check || Date.now() >= expires) {
      expires = Date.now() + 60_000;
      check = run('omp', ['usage', '--json', '--redact', '--no-extensions'], { timeout: 20_000, maxBuffer: 2 ** 20, killSignal: 'SIGKILL' })
        .then(({ stdout }) => limitsOf(JSON.parse(stdout)))
        .catch(error => {
          expires = Date.now() + 5000;
          return { error: error.code === 'ENOENT' ? 'missing' : 'unavailable' };
        });
    }
    return check;
  };
}
