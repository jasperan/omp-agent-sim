// One folder for each turn of a lead, or of a teammate who began without one, holding what the journal recorded about the
// work of that turn and its team. A gap is something the records do not show. It
// never means that the work was not done.
const deliveries = { commit: 'Committed', push: 'Pushed', pr: 'Pull request opened', deploy: 'Deployed' };
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// The journal names files on a read, or on whatever changed them. A partly refused
// edit counts as failed and still names the files it did change.
export const changed = (e) => e.kind === 'result' && e.tool !== 'read' && !!e.files?.length;
// Some records confirm an edit without saying of what.
export const edited = (e) => changed(e) || (e.kind === 'result' && (e.artifact === 'edit' || e.artifact === 'create'));

// A test command that merely ended proves nothing either way.
const verdict = (e) => e.outcome === 'tests-passed' || (e.artifact === 'test' && e.outcome === 'failed');

// How recorded edits stand against recorded test runs. A run speaks only for the
// working folder it ran in, and the run that began last speaks for that folder, as
// it saw the newest files. An edit made while it ran may have been missed.
const urgency = ['failed', 'stale', 'missing', 'passed'];
export function checks(events) {
  const places = new Map(), tests = [], edits = [], begun = new Map(), outdated = new Set();
  const at = ({ scope }) => {
    if (!places.has(scope)) places.set(scope, { scope, edits: [], tests: [], files: new Set() });
    return places.get(scope);
  };
  for (const e of events) {
    // Two workers may run the same command at once, so a start is its worker's own.
    const call = JSON.stringify([e.worker, e.key]);
    if (e.kind === 'start' && e.cue === 'testing') begun.set(call, e.at);
    if (edited(e)) {
      edits.push(e);
      for (const file of e.files ?? []) at(e).files.add(file);
    }
    if (e.kind !== 'result' || !verdict(e)) continue;
    const run = { at: e.at, id: e.worker, scope: e.scope, key: e.key, passed: e.outcome === 'tests-passed',
      began: Number.isFinite(e.durationMs) ? e.at - e.durationMs : begun.get(call) };
    begun.delete(call);
    tests.push(run);
    at(e).tests.push(run);
  }
  // File ids are the same everywhere, so a file changed from two folders concerns both.
  for (const e of edits) {
    at(e).edits.push(e);
    for (const place of places.values())
      if (place.scope !== e.scope && e.files?.some((file) => place.files.has(file))) place.edits.push(e);
  }
  const start = (t) => t.began ?? t.at;
  let unsettled = 0;
  for (const place of places.values()) {
    place.tests.sort((a, b) => start(a) - start(b));
    const run = (place.run = place.tests.at(-1)), late = run ? place.edits.filter((e) => e.at > start(run)) : [];
    if (run?.passed) for (const e of late) outdated.add(e);
    place.evidence = !run ? 'missing' : !run.passed ? 'failed' : late.length ? 'stale' : 'passed';
    // Neither another command nor the same one elsewhere settles a failure.
    const last = new Map();
    for (const t of place.tests) if (t.key) last.set(t.key, t);
    for (const t of last.values()) if (!t.passed && t !== run) unsettled++;
  }
  const list = [...places.values()];
  return { evidence: urgency.find((kind) => list.some((p) => p.evidence === kind)) ?? 'none', late: outdated.size, edits, tests, places: list, unsettled };
}

// Each worker's events, cut where a turn begins. Without turn ids, the recorded
// end of one turn is the only boundary there is. A teammate's turn goes into the
// folder of whoever above it had a turn open when it began, and stays there. Work
// begun after that has a folder of its own, just as it has its own line in the ledger.
function foldersOf(events, parents) {
  const folders = [], known = new Map(), current = new Map();
  for (const e of events) {
    let turn = current.get(e.worker);
    if (e.task) {
      const key = JSON.stringify([e.worker, e.task]);
      turn = known.get(key);
      if (!turn) known.set(key, (turn = open(e)));
      // The reply that ends a turn may report its usage in the same moment.
    } else if (!turn || (turn.end && !(e.kind === 'usage' && e.at - turn.end.at < 1000))) turn = open(e);
    current.set(e.worker, turn);
    turn.events.push(e);
    turn.to = e.at;
    if (e.kind === 'finish') turn.end = e;
    else if (e.kind === 'start' || e.kind === 'input') turn.end = undefined; // It went on after all.
  }
  function open(e) {
    const turn = { worker: e.worker, from: e.at, to: e.at, events: [], marked: !!e.task }, seen = new Set([e.worker]);
    let above, ended = false;
    for (let id = parents.get(e.worker); id && !seen.has(id) && !above; id = parents.get(id)) {
      seen.add(id);
      const other = current.get(id);
      if (other?.end) ended = true;
      else above = other;
    }
    turn.folder = above?.folder;
    if (!turn.folder) {
      turn.folder = { id: `${e.worker}:${e.at}`, lead: e.worker, led: turn, project: e.project, from: e.at, turns: [],
        apart: parents.has(e.worker) ? (ended ? 'late' : 'alone') : undefined };
      folders.push(turn.folder);
    }
    turn.folder.turns.push(turn);
    return turn;
  }
  return folders;
}

export function deliverables({ workers, events, now, partial }) {
  const people = new Map(workers.map((w) => [w.id, w])), names = new Map(), parents = new Map();
  for (const w of workers) {
    if (w.parent) parents.set(w.id, w.parent);
    for (const { key, name } of w.edits ?? []) names.set(key, name);
  }
  const past = events.filter((e) => e.at <= now).sort((a, b) => a.at - b.at);
  for (const { worker, parent } of past) if (parent) parents.set(worker, parent);
  const folders = foldersOf(past, parents);
  // Turns that only talked leave nothing to put in a folder.
  const kept = folders.filter((f) => f.turns.some((t) => t.events.some((e) => e.kind === 'result' && e.tool !== 'ask')));
  const list = kept.map((f) => examine(f, { people, names, partial }));
  return { folders: list.sort((a, b) => b.from - a.from), empty: folders.length - kept.length };
}

function examine({ id, lead, led, project, from, turns, apart }, { people, names, partial }) {
  const events = turns.flatMap((t) => t.events).sort((a, b) => a.at - b.at);
  const to = events.at(-1).at, files = new Map(), reviews = [], delivered = [], usage = new Map();
  const blank = () => ({ reports: 0, priced: 0, input: 0, output: 0, cache: 0, cost: 0 }), spend = blank();
  let mail = 0, unnamed = 0;
  for (const e of events) {
    if (e.kind === 'usage') {
      const own = usage.get(e.worker) ?? blank();
      usage.set(e.worker, own);
      for (const sum of [spend, own]) {
        sum.reports++;
        if (Number.isFinite(e.cost)) sum.priced++;
        for (const key of ['input', 'output', 'cache', 'cost']) sum[key] += e[key] ?? 0;
      }
    }
    if (e.kind === 'mail') mail++;
    if (e.kind !== 'result') continue;
    if (edited(e)) {
      if (!e.files?.length) unnamed++;
      for (const key of e.files ?? []) {
        const entry = files.get(key) ?? { key, name: names.get(key), edits: 0, by: new Set(), at: 0 };
        files.set(key, entry);
        entry.edits++;
        entry.by.add(e.worker);
        entry.at = e.at;
      }
    }
    if (e.artifact === 'review' && e.outcome !== 'failed') reviews.push(e);
    if (Object.hasOwn(deliveries, e.artifact ?? '') && e.outcome === 'ok') delivered.push(e);
  }
  const { evidence, late, edits, tests, places, unsettled } = checks(events);
  const lastEdit = edits.at(-1), review = reviews.at(-1), changedIn = places.filter((p) => p.edits.length);
  const state = !led.end ? 'open' : led.end.outcome === 'stopped' ? 'stopped' : 'finished';

  const gaps = [];
  if (partial) gaps.push('The journal is incomplete, so earlier or missing records may change this picture.');
  if (apart === 'late') gaps.push('This teammate began after its lead’s turn had ended, so the work is kept apart from that turn.');
  if (apart === 'alone') gaps.push('The lead’s own turn is not in these records.');
  if (!led.marked) gaps.push('The start of this turn was not recorded, so it may hold more than one assignment.');
  if (state === 'open') gaps.push(`No end of the ${apart ? 'teammate' : 'lead'}’s turn is recorded yet.`);
  if (state === 'stopped') gaps.push(`The ${apart ? 'teammate' : 'lead'}’s turn was stopped before it finished.`);
  const loose = turns.filter((t) => t !== led && t.end?.outcome !== 'finished').length;
  if (loose) gaps.push(`${count(loose, 'teammate turn')} without a recorded finish.`);
  // With more than one working folder, each gap says how many of them it is about.
  const several = places.length > 1, inFolders = (n) => count(n, 'working folder');
  const standing = (kind) => places.filter((p) => p.evidence === kind).length;
  if (standing('missing')) gaps.push(several ? `Edits in ${inFolders(standing('missing'))} have no verified test run recorded there.` : 'No verified test run is recorded.');
  if (standing('failed')) gaps.push(several ? `The last recorded test run failed in ${inFolders(standing('failed'))}.` : 'The last recorded test run failed.');
  if (late) gaps.push(`${count(late, 'edit')} came after the last test run began.`);
  if (changedIn.some((p) => p.evidence === 'passed' && p.run.began === undefined))
    gaps.push('The start of the last test run is unknown, so it may have missed an edit made meanwhile.');
  if (unsettled) gaps.push(`${count(unsettled, 'other test command')} failed and ${unsettled === 1 ? 'was' : 'were'} not seen to pass later.`);
  if (unnamed) gaps.push(`${count(unnamed, 'edit')} without a recorded file.`);
  if (edits.length) {
    if (!review) gaps.push('No review is recorded.');
    else if (review.at < lastEdit.at) gaps.push('Files changed after the last recorded review.');
    else if (edits.some((e) => e.worker === review.worker)) gaps.push('The last reviewer also edited files in this folder.');
    // A commit covers the folder it was made in, not a teammate's other checkout.
    const sent = changedIn.map((p) => [p, delivered.findLast((e) => e.scope === p.scope)]);
    const unsent = sent.filter(([, e]) => !e).length;
    if (unsent) gaps.push(several ? `Edits in ${inFolders(unsent)} have no commit, push, pull request or deployment recorded there.` : 'No commit, push, pull request or deployment is recorded.');
    if (sent.some(([p, e]) => e && e.at < p.edits.at(-1).at)) gaps.push('Files changed after the last recorded delivery.');
    if (sent.some(([p, e]) => e && p.tests.length && !p.tests.some((t) => t.passed && t.at <= e.at))) gaps.push('No passing test run is recorded before the delivery.');
  }
  if (!spend.reports) gaps.push('No usage was reported.');
  else if (spend.priced && spend.priced < spend.reports) gaps.push(`${count(spend.reports - spend.priced, 'usage report')} had no cost, so the total is a minimum.`);

  // A checklist belongs here only if it was written during this turn.
  const plan = people.get(lead)?.checklist, own = plan && plan.at >= from && plan.at <= to ? plan : undefined;
  if (own && own.done < own.total) gaps.push(`${count(own.total - own.done, 'checklist item')} of ${own.total} not done in the last recorded list.`);
  return {
    id, lead, project, from, to, state, evidence, late, edits: edits.length, tests, reviews, delivered, mail, unnamed, gaps, events,
    files: [...files.values()].sort((a, b) => b.at - a.at),
    team: turns.filter((t) => t !== led).map(({ worker, from, to, end }) => ({ id: worker, from, to, outcome: end?.outcome })),
    usage: [...usage].map(([id, sum]) => ({ id, ...sum })), spend,
    cost: spend.priced ? spend.cost : undefined,
    objective: own?.items?.map(({ text, status }) => ({ text, status })),
  };
}

// The words for one line of a folder's chronology. Undefined leaves it out.
const verbs = { edit: 'Changed', create: 'Created', read: 'Read a file', search: 'Searched', research: 'Looked something up', review: 'Delivered a review',
  container: 'Finished container work', cloud: 'Finished cloud work', network: 'Finished a network command', job: 'Finished a background job', compact: 'Compacted its context' };
export function entry(e, person) {
  if (e.kind === 'finish') return e.outcome === 'stopped' ? 'Turn stopped' : 'Turn finished';
  if (e.kind === 'mail') return `Wrote to ${person(e.target)}`;
  if (e.kind === 'wait') return e.target ? `Waits for ${person(e.target)}` : 'Waits';
  if (e.kind === 'input') return e.cue === 'approval' ? 'Asked for permission' : 'Asked you a question';
  if (e.kind === 'recover') return 'Read a saved original again';
  if (e.kind === 'start') return e.cue === 'testing' ? 'Tests started' : undefined;
  if (e.kind !== 'result') return;
  if (verdict(e)) return e.outcome === 'tests-passed' ? 'Tests passed' : 'Tests failed';
  if (e.artifact === 'test') return 'Test command ended without a verified result';
  if (e.outcome === 'failed') return `${e.tool || 'A model request'} failed${changed(e) ? `, but changed ${count(e.files.length, 'file')}` : ''}`;
  if (e.cue === 'delegate') return 'Handed out work';
  if (Object.hasOwn(deliveries, e.artifact ?? '')) return deliveries[e.artifact];
  const verb = verbs[e.artifact];
  if (edited(e)) return `${verb ?? 'Changed'} ${e.files?.length ? count(e.files.length, 'file') : 'a file'}`;
  return verb;
}
