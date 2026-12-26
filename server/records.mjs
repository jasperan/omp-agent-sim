// Reads what OMP itself recorded about a checklist or a test run. Anything
// missing, ambiguous or contradictory yields less, never a guess.
import { cleanIntent } from './signals.mjs';

const texts = (content) =>
  Array.isArray(content) ? content.map((c) => c?.text).filter((text) => typeof text === 'string') : [];

const statuses = { completed: 'done', in_progress: 'active', pending: 'pending' };

// OMP counts a dropped task as closed. It was not done, so it is not listed.
function items(phases, done, total) {
  if (!Array.isArray(phases)) return;
  const list = [];
  let seen = 0,
    closed = 0;
  for (const phase of phases) {
    if (!Array.isArray(phase?.tasks)) return;
    for (const task of phase.tasks) {
      seen++;
      if (task?.status === 'abandoned') {
        closed++;
        continue;
      }
      const text = cleanIntent(task?.content);
      if (!text || !Object.hasOwn(statuses, task.status)) return;
      if (task.status === 'completed') closed++;
      list.push({ text, status: statuses[task.status] });
    }
  }
  if (list.length && seen === total && closed === done) return list;
}

// OMP's checklist is a count of items, not a time estimate. Labels come only
// from the structured record, and only when it agrees with the printed count.
export function checklist(content, at, details) {
  // Another runtime's plan, as { content, status } rows without a printed count.
  if (Array.isArray(details?.plan)) {
    const total = details.plan.length,
      done = details.plan.filter((task) => task?.status === 'completed').length;
    const list = items([{ tasks: details.plan }], done, total);
    return list && { done, total, at, items: list };
  }
  for (const text of texts(content)) {
    const match = /^Overall: (\d{1,8})\/(\d{1,8}) done, (\d{1,8}) open\.?$/m.exec(text);
    if (!match) continue;
    const done = Number(match[1]),
      total = Number(match[2]);
    if (!total || done + Number(match[3]) !== total) continue;
    const list = items(details?.phases, done, total);
    return list ? { done, total, at, items: list } : { done, total, at };
  }
}

const count = (text, pattern) => Number(pattern.exec(text)?.[1] ?? 0);
const worded = ([, text]) => [
  count(text, /\b(\d{1,7}) pass(?:ed|ing)?\b/),
  count(text, /\b(\d{1,7}) fail(?:ed|ing)?\b/),
];
// Each runner's own closing line, read as [passed, failed]. Lines that repeat a
// partial count are left out, so separate runs in one command can be added up.
const summaries = [
  // pytest
  [/^=* *((?:\d+ [a-z ]+, )*\d+ [a-z ]+) in [\d.]+s(?: \([\d:.]+\))? *=*$/gm, worded],
  // jest, vitest
  [/^Tests:[ \t]+(.+), \d+ total$/gm, worded],
  [/^[ \t]*Tests[ \t]+(\d.*) \(\d+\)$/gm, worded],
  // cargo, cargo nextest, deno
  [/^test result: \w+\. (.+)$/gm, worded],
  [/^[ \t]*Summary \[[^\]\n]*\][ \t]+(?:\d+\/)?\d+ tests? run: (.+)$/gm, worded],
  [/^(?:ok|FAILED) \| (\d+ passed.*)$/gm, worded],
  // mocha, bun, playwright
  [/^[ \t]*(\d+ (?:pass|fail)(?:ed|ing)?)(?: \([\d.]+ ?[a-z]+\))?$/gm, worded],
  // node, tap
  [/^(?:#|ℹ)[ \t]+(pass|fail)[ \t]+(\d{1,7})$/gm, ([, kind, n]) => (kind === 'pass' ? [+n, 0] : [0, +n])],
  // unittest. Subtests can fail more than once, so a failed run has no pass count.
  [
    /^Ran (\d{1,7}) tests? in [\d.]+s\s+(OK|FAILED)(?: \(([^)\n]*)\))?$/gm,
    ([, ran, verdict, notes = '']) =>
      verdict === 'OK'
        ? [ran - count(notes, /\bskipped=(\d+)/) - count(notes, /\bexpected failures=(\d+)/), 0]
        : [0, count(notes, /(?:^|, )failures=(\d+)/) + count(notes, /(?:^|, )errors=(\d+)/)],
  ],
  // maven
  [
    /^(?:\[\w+\] +)?Tests run: (\d{1,7}), +Failures: (\d{1,7}), +Errors: (\d{1,7})(?:, +Skipped: (\d{1,7}))?[ \t]*$/gm,
    ([, ran, failures, errors, skipped = 0]) => [ran - failures - errors - skipped, +failures + +errors],
  ],
  // dotnet, rspec, mix
  [/^[ \t]*(?:Passed|Failed)! +- Failed: +(\d{1,7}), Passed: +(\d{1,7}),/gm, ([, failed, passed]) => [+passed, +failed]],
  [
    /^(\d{1,7}) examples?, (\d{1,7}) failures?(?:, (\d{1,7}) pending)?/gm,
    ([, ran, failures, pending = 0]) => [ran - failures - pending, +failures],
  ],
  [/^(\d{1,7}) tests?, (\d{1,7}) failures?$/gm, ([, ran, failures]) => [ran - failures, +failures]],
];
// These settle the outcome, but go counts packages and ctest includes tests
// it could not run.
const verdicts = [
  [/^ok[ \t]+\S+[ \t]+(?:\(cached\)|[\d.]+s)(?!.*\[no tests to run\])/gm, () => [1, 0]],
  [/^[ \t]*--- FAIL: /gm, () => [0, 1]],
  [/^\d+% tests passed, (\d{1,7}) tests? failed out of (\d{1,7})/gm, ([, failed, ran]) => [ran - failed, +failed]],
];
function add(rules, text) {
  let passed = 0,
    failed = 0;
  for (const [pattern, read] of rules)
    for (const match of text.matchAll(pattern)) {
      const [p, f] = read(match);
      passed += p;
      failed += f;
    }
  return { passed, failed };
}

// For a call known to be a test command. The exit status and the runner's
// summary must agree: exit zero can mean that no tests ran, and a nonzero exit
// that they never started. Counts are optional; zero counts are left out.
export function testReport(message, at) {
  const { isError, details, content } = message ?? {};
  if (
    !details ||
    details.async ||
    details.service ||
    details.timedOut ||
    details.backgroundJobs?.length ||
    ['aborted', 'cancelled'].includes(details.status)
  )
    return;
  const exit = details.exitCode ?? details.trace?.status;
  if (!Number.isInteger(exit) || (exit === 0 && isError !== false)) return;
  const text = texts(content)
    .join('\n')
    .replace(/\x1b\[[\d;]*m/g, '');
  const counts = add(summaries, text),
    others = add(verdicts, text);
  const anyFailed = counts.failed + others.failed > 0;
  if (exit === 0) {
    if (anyFailed || counts.passed + others.passed <= 0) return;
    // Any other mention of failures leaves the run unverified.
    if (/\b[1-9]\d* (?:failed|failing|fail|failures?)\b/.test(text)) return;
  } else if (!anyFailed) return;

  const report = { at, outcome: exit === 0 ? 'passed' : 'failed' };
  // Shortened output may be missing a summary, and so part of the total.
  if (details.meta?.truncation || details.meta?.minimized || others.passed || others.failed) return report;
  if (counts.passed > 0) report.passed = counts.passed;
  if (counts.failed > 0) report.failed = counts.failed;
  return report;
}
