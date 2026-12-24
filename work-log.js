// Reads recorded tool events as physical work: what kind it was, whether it is
// still open, and which outcome the records establish. Anything the watcher
// could not tell stays untold.
const kinds = new Set([
  'create', 'edit', 'commit', 'push', 'pr', 'review', 'deploy', 'container', 'cloud',
  'network', 'research', 'compact', 'test', 'read', 'search', 'job',
]);
const byTool = new Map([
  ['read', 'read'], ['grep', 'search'], ['glob', 'search'], ['find', 'search'], ['ast_grep', 'search'],
  ['web_search', 'research'],
]);
const resting = new Set(['quiet', 'finished', 'stopped', 'offline']);
export const rests = (w) => !!w.absent || (resting.has(w.state) && !w.approval);

// `artifact` is the watcher's own word. Without it only a tool, a state or a cue
// that can mean nothing else counts; wording such as an intent never does.
export function artifactOf(e) {
  if (kinds.has(e.artifact)) return e.artifact;
  if (e.cue === 'compact') return 'compact';
  if (!e.tool) return;
  if (e.cue === 'commit') return 'commit';
  if (e.outcome === 'tests-passed' || (e.state === 'checking' && e.tool === 'bash')) return 'test';
  if (e.state === 'editing') return 'edit';
  return byTool.get(e.tool);
}
// 'done' and 'failed' are recorded results. A test command that merely ended
// well is 'ended', because it may not have run a single test.
export function verdict(kind, outcome) {
  if (outcome === 'failed') return 'failed';
  if (outcome === 'tests-passed') return 'done';
  if (outcome === 'ok') return kind === 'test' ? 'ended' : 'done';
}

// Calls still open as { kind, tool, at, background }. `kind` can be missing.
export function openWork(w) {
  if (w.absent || w.state === 'offline') return [];
  const starts = (w.events ?? []).filter((e) => e.outcome === 'start');
  if (w.openTools)
    return w.openTools.filter((call) => call.tool !== 'ask').map((call) => {
      const e = starts.findLast((e) => e.tool === call.tool && e.at === call.at);
      return { kind: artifactOf(e ?? call), tool: call.tool, at: call.at ?? w.at, background: !!call.background };
    });
  // Recorded demos tell only the call that is shown.
  const e = w.tool && !rests(w) ? w.events?.at(-1) : undefined;
  return e?.outcome === 'start' && e.tool === w.tool ? [{ kind: artifactOf(e), tool: e.tool, at: e.at, background: false }] : [];
}
// Finished calls with an established outcome, oldest first.
export function results(w) {
  const list = [];
  for (const e of w.events ?? []) {
    const kind = artifactOf(e),
      result = kind && verdict(kind, e.outcome);
    if (result) list.push({ kind, result, tool: e.tool, at: e.at });
  }
  return list;
}
