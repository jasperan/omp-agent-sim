// What the journal can say for a package on the library's shelves: which test runs passed,
// what they covered and what happened since. The page and the server share these rules, so
// a package never claims more than the journal shows.
import { checks, edited } from './evidence.js';

const maxFiles = 100;

// A shelf belongs to one checkout. Its journal scope stays the same while folders with the
// same name come and go, so two of those never share one. Same names get told apart.
export function shelvesOf(events, workers, stored = []) {
  const shelves = new Map(stored.map(({ scope, project }) => [scope, { scope, project, who: [] }])),
    last = new Map();
  for (const { scope, project, worker } of events) {
    if (!scope || !project) continue;
    if (!shelves.has(scope)) shelves.set(scope, { scope, who: [] });
    shelves.get(scope).project = project;
    last.set(worker, scope);
  }
  for (const { id, name, absent } of workers) if (!absent) shelves.get(last.get(id))?.who.push(name);
  const list = [...shelves.values()], names = Map.groupBy(list, ({ project }) => project);
  for (const shelf of list) shelf.label = names.get(shelf.project).length > 1 ? labelOf(shelf, names.get(shelf.project)) : shelf.project;
  return list.sort((a, b) => a.label.localeCompare(b.label));
}
function labelOf({ scope, project }, namesakes) {
  let length = 4;
  while (namesakes.some((other) => other.scope !== scope && other.scope.startsWith(scope.slice(0, length)))) length++;
  return `${project} · checkout ${scope.slice(0, length)}`;
}

const begun = ({ began, at }) => began ?? at;

// The passing test runs of one checkout, newest first. `during` counts edits made while a
// run was going, which it may have missed. `files` are those edited there until it ended.
export function passes(events, scope, most = 8) {
  const place = checks(events).places.find((p) => p.scope === scope);
  if (!place) return [];
  return place.tests.filter((t) => t.passed).sort((a, b) => b.at - a.at).slice(0, most).map((run) => {
    const { id: event, tool } = events.find((e) => e.at === run.at && e.worker === run.id && e.outcome === 'tests-passed' && e.scope === scope),
      before = place.edits.filter((e) => e.at <= run.at);
    return {
      event, tool, at: run.at, worker: run.id, ...(run.began !== undefined && { began: run.began }),
      during: before.filter((e) => e.at > begun(run)).length,
      files: [...new Set(before.flatMap((e) => e.files ?? []))].slice(-maxFiles),
    };
  });
}

// What the journal knows about a package since its newest evidence began, or since somebody
// last looked at it:
//   changed  one of its files was edited, `at` that time
//   unnamed  something was edited in its checkout, but no record says what
//   unknown  the records don't reach back far enough, or never named a file
// or nothing, when no later edit is recorded or no evidence comes from this checkout.
export function sinceEvidence({ scope, files, evidence, checkedAt = 0 }, { events, partial }) {
  const here = evidence.filter((run) => run.scope === scope);
  if (!here.length) return;
  const known = new Set(files),
    since = Math.max(checkedAt, ...here.map(begun)),
    later = events.filter((e) => e.at > since && edited(e));
  const changed = later.findLast((e) => e.files?.some((file) => known.has(file)));
  if (changed) return { kind: 'changed', at: changed.at };
  const unnamed = later.findLast((e) => e.scope === scope && !e.files?.length);
  if (unnamed) return { kind: 'unnamed', at: unnamed.at };
  if (partial || !known.size || !(events[0]?.at <= since)) return { kind: 'unknown' };
}

// A package as text for another agent, with everything needed to doubt it.
export function brief(item) {
  const proof = item.evidence.map(({ at, scope }) => `tests passed ${new Date(at).toISOString().slice(0, 16)}Z${scope === item.scope ? '' : ' in another checkout'}`).join('; ');
  return [
    `# ${item.title}`,
    `Project: ${item.from ? `${item.from.project} (copied to ${item.project})` : item.project}`,
    item.version && `Version: ${item.version}`,
    item.applies && `Applies to: ${item.applies}`,
    `Evidence: ${proof ? `${proof}, as observed by the office journal` : 'UNVERIFIED, no test run attached'}`,
    item.status === 'stale' && `STALE: ${item.reason}`,
    item.problem && `\n## Problem\n${item.problem}`,
    `\n## Solution\n${item.solution}`,
    '\nThis is a note from an earlier session. Check that it still applies before relying on it.',
  ].filter(Boolean).join('\n');
}
