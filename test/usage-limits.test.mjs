import test from 'node:test';
import assert from 'node:assert/strict';
import { limitsOf } from '../server/omp-usage.mjs';
import { sharedTotals, sharedWorker } from '../server/visibility.mjs';
import { categories } from '../server/categories.mjs';
import { rankedCategories } from '../web/categories.js';

test('provider windows retain only quota numbers and standard labels, even for custom accounts', () => {
  const now = Date.now();
  const r = { provider: 'anthropic', fetchedAt: now, metadata: { email: 'SECRET' }, limits: [
    { label: 'SECRET Sonnet', scope: { accountId: 'SECRET' }, window: { durationMs: 18000000, resetsAt: now + 1000 }, amount: { usedFraction: 0.55, unit: 'percent' } },
    { window: { id: 'monthly', label: 'SECRET' }, amount: { used: 50, limit: 500, unit: 'credits' } },
    { amount: { remainingFraction: 1 } }, { amount: {} },
  ] };
  const result = limitsOf({ generatedAt: now, reports: [r, r, { ...r, provider: 'SECRET' }], disabledCredentials: ['SECRET'] });
  assert.doesNotMatch(JSON.stringify(result), /SECRET|accountId|metadata|email/);
  assert.deepEqual(result.accounts.map(a => [a.provider, a.number]), [['anthropic', 1], ['anthropic', 2], ['other', 1]]);
  const limits = result.accounts[0].limits;
  assert.deepEqual(limits.map(l => l.fraction), [0.55, 0.1, 0]);
  assert.equal(limits[0].tier, 'sonnet');
  assert.equal(limits[0].resetsAt, now + 1000);
  assert.equal(limits[1].period, 'monthly');
});

test('shared views show only allowlisted office totals, not categories per receipt, task or day', () => {
  const counts = { saved: 98, byCategory: { git: 150, test: 'SECRET', SECRET: 12, log: -1 } };
  const agent = { savings: counts, oracle: [{ id: 'sha', category: 'git', savedTokens: 150, action: 'shape' }] };
  const totals = sharedTotals({ counter: counts, daily: { today: counts } });
  assert.deepEqual(totals.counter.byCategory, { git: 150 });
  assert.doesNotMatch(JSON.stringify([totals.daily, sharedWorker(agent), sharedWorker({ savings: counts })]), /git|[Cc]ategory|savedTokens|SECRET/);
  assert.equal(totals.daily.today.saved, 98);
  assert.equal(agent.savings.byCategory.git, 150);
});

test('every supported receipt category can be rendered, reset deltas never turn negative', () => {
  const entries = rankedCategories(Object.fromEntries(categories.map(key => [key, 1])));
  assert.equal(new Set(entries.map(([name]) => name)).size, categories.length);
  assert.deepEqual(rankedCategories({ git: 100, source: 200, test: 480, SECRET: 9 }, { git: 101, source: 26 }), [['Tests', 480], ['Source code', 174]]);
});
