// What the journal proves about the crew. Events become turns, and turns become
// records of experience, collaboration and reliability. Nothing here is a score:
// every figure is a count of recorded outcomes, with the number it is out of.
import { checks, edited } from './evidence.js';

// The kinds of work an artifact establishes, by the vocabulary of signals.mjs.
export const tracks = {
  build: { name: 'Building', title: 'Builder', color: '#e99865', of: ['edit', 'create'] },
  test: { name: 'Testing', title: 'Tester', color: '#8cdcb8', of: ['test'] },
  ship: { name: 'Shipping', title: 'Shipper', color: '#ffc071', of: ['commit', 'push', 'pr', 'deploy'] },
  review: { name: 'Reviewing', title: 'Reviewer', color: '#ff8f7c', of: ['review'] },
  research: { name: 'Reading and research', title: 'Researcher', color: '#9cc0e0', of: ['read', 'search', 'research', 'large-read'] },
  operate: { name: 'Operations', title: 'Operator', color: '#c3a6e8', of: ['container', 'cloud', 'network', 'job'] },
};
const trackOf = new Map(Object.entries(tracks).flatMap(([key, { of }]) => of.map((artifact) => [artifact, key])));
// Fewer confirmed outcomes than this say nothing about a specialty.
export const enough = 8;

const good = (outcome) => outcome === 'ok' || outcome === 'tests-passed';
const byTime = (a, b) => a.at - b.at;

// The share k of n with its 95% Wilson interval, so that 3 of 3 does not read
// like 300 of 300.
export function share(k, n) {
  if (!n) return { k, n };
  const z = 1.96,
    p = k / n,
    d = 1 + (z * z) / n,
    middle = (p + (z * z) / (2 * n)) / d,
    half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return { k, n, p, low: Math.max(0, middle - half), high: Math.min(1, middle + half) };
}
export function median(values) {
  if (!values.length) return;
  const sorted = values.toSorted((a, b) => a - b),
    middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const kinds = { start: 'start', input: 'input', finished: 'finish', stopped: 'finish' };
// What the office shows of a worker beyond the journal's last word on them. The
// journal and the live feed describe the same calls, so older ones would count twice.
export function liveTail(workers, events, demo = false) {
  const known = new Map();
  for (const { worker, at } of events) if (!(known.get(worker) >= at)) known.set(worker, at);
  const tail = [];
  for (const w of workers) {
    const after = known.get(w.id) ?? -Infinity;
    for (const e of w.events ?? []) {
      if (!(e.at > after)) continue;
      const kind = kinds[e.outcome] ?? 'result';
      const event = { at: e.at, kind, worker: w.id, project: w.project, outcome: e.outcome, live: true };
      for (const [key, value] of Object.entries({
        parent: w.parent, model: w.model, role: w.role, tool: e.tool, cue: e.cue, durationMs: e.durationMs,
        // The demo's script stands in for the confirmation a real log would hold.
        artifact: e.artifact ?? (demo && kind === 'result' && good(e.outcome) ? { edit: 'edit', read: 'read' }[e.tool] : undefined),
      })) if (value) event[key] = value;
      tail.push(event);
    }
  }
  return tail.sort(byTime);
}

function begin(event, id) {
  return {
    id, worker: event.worker, project: event.project, scope: event.scope, parent: event.parent, role: event.role,
    models: new Set(), start: event.at, last: event.at, end: undefined, ended: undefined,
    ok: 0, failed: 0, unknown: 0, inputs: 0, recovered: 0, retried: 0,
    artifacts: {}, files: new Set(), edits: 0, passes: 0, fails: 0, firstTest: undefined,
    trail: [], // The events that tell how edits stand against test runs
    replies: 0, priced: 0, cost: 0, input: 0, output: 0, cache: 0, saved: 0,
    mail: new Set(), waits: new Set(), live: false,
  };
}
function record(turn, e, broken) {
  turn.last = Math.max(turn.last, e.at);
  for (const key of ['scope', 'parent', 'role']) turn[key] = e[key] ?? turn[key];
  if (e.model) turn.models.add(e.model);
  if (e.live) turn.live = true;
  switch (e.kind) {
    case 'start':
      // Work that begins after a finish belongs to a turn that went on.
      turn.ended = turn.end = undefined;
      if (e.cue === 'testing') turn.trail.push(e);
      break;
    case 'finish':
      turn.ended = e.outcome === 'finished' ? 'finished' : 'stopped';
      turn.end = e.at;
      // The journal's first event of a turn comes after its first thought.
      if (e.durationMs > 0) turn.start = Math.min(turn.start, e.at - e.durationMs);
      break;
    case 'input':
      turn.inputs++;
      break;
    case 'usage':
      turn.replies++;
      if (Number.isFinite(e.cost)) {
        turn.priced++;
        turn.cost += e.cost;
      }
      for (const key of ['input', 'output', 'cache']) turn[key] += e[key] ?? 0;
      break;
    case 'shorten':
      turn.saved += e.saved ?? 0;
      break;
    case 'mail':
      if (e.target && e.target !== e.worker) turn.mail.add(e.target);
      break;
    case 'wait':
      if (e.target && e.target !== e.worker) turn.waits.add(e.target);
      break;
    case 'result': {
      const { outcome, artifact, key } = e;
      if (outcome === 'failed') turn.failed++;
      else if (good(outcome)) turn.ok++;
      else turn.unknown++;
      // The same action failing and then working is a repair, whatever it took.
      if (key && outcome === 'failed' && !broken.has(key)) {
        broken.add(key);
        turn.retried++;
      } else if (key && good(outcome) && broken.delete(key)) turn.recovered++;
      else if (e.live && e.cue === 'retry-ok') {
        // The live feed has no key for the failure this one made good.
        turn.retried++;
        turn.recovered++;
      }
      if (artifact === 'test') {
        const passed = outcome === 'tests-passed';
        if (passed || outcome === 'failed') {
          turn[passed ? 'passes' : 'fails']++;
          turn.firstTest ??= passed ? 'passed' : 'failed';
          turn.trail.push(e);
        }
      }
      // An edit that was refused in part did change the files it names.
      if (edited(e)) {
        turn.edits++;
        turn.trail.push(e);
        for (const file of e.files ?? []) turn.files.add(file);
      }
      if (artifact && good(outcome) && (artifact !== 'test' || outcome === 'tests-passed'))
        turn.artifacts[artifact] = (turn.artifacts[artifact] ?? 0) + 1;
    }
  }
}

// Turns, oldest first. `task` names a turn; without it a finish ends one.
export function turnsOf(events) {
  const turns = new Map(),
    open = new Map(),
    broken = new Map(); // Per worker, the actions that failed and have not worked since
  for (const e of events.toSorted(byTime)) {
    if (!e.worker || !Number.isFinite(e.at)) continue;
    let turn = e.task ? turns.get(`${e.worker} ${e.task}`) : open.get(e.worker);
    if (!e.task && turn?.ended && e.kind !== 'finish' && e.kind !== 'usage') turn = undefined;
    if (!turn) {
      // A finish without anything before it has no turn to grade.
      const id = `${e.worker} ${e.task ?? `~${e.at}`}`;
      turns.set(id, (turn = begin(e, id)));
    }
    open.set(e.worker, turn);
    let failures = broken.get(e.worker);
    if (!failures) broken.set(e.worker, (failures = new Set()));
    record(turn, e, failures);
  }
  return [...turns.values()].sort((a, b) => a.start - b.start);
}

// How the edits of a turn stand against its test runs, by the rules every room
// shares: an edit made after the last run began makes its pass worth nothing.
const standings = { passed: 'proven', failed: 'failing', stale: 'stale', missing: 'untested', none: 'none' };
export const proof = (turn) => (turn.standing ??= standings[checks(turn.trail).evidence]);

// Subagents a turn put to work: their turns that began while it ran.
export function teamOf(turn, turns) {
  const team = [],
    end = turn.end ?? Infinity,
    leads = [turn];
  const seen = new Set(leads);
  for (const lead of leads)
    for (const t of turns)
      if (t.parent === lead.worker && t.start >= turn.start && t.start <= end && !seen.has(t)) {
        seen.add(t);
        team.push(t);
        leads.push(t);
      }
  return team;
}

const day = (at) => Math.floor(at / 86400000);

// One regular's record. `members` are the sessions the viewer says belong together.
export function profileOf(members, turns, workers = []) {
  const ids = new Set(members),
    own = turns.filter((t) => ids.has(t.worker)),
    ended = own.filter((t) => t.ended);
  const sum = (key) => own.reduce((n, t) => n + t[key], 0);
  const days = new Set(),
    files = new Set(),
    projects = new Map(),
    skill = Object.fromEntries(Object.keys(tracks).map((key) => [key, 0])),
    artifacts = {};
  for (const t of own) {
    days.add(day(t.start));
    days.add(day(t.last));
    projects.set(t.scope ?? t.project, t.project);
    for (const file of t.files) files.add(file);
    for (const [artifact, n] of Object.entries(t.artifacts)) {
      artifacts[artifact] = (artifacts[artifact] ?? 0) + n;
      const track = trackOf.get(artifact);
      if (track) skill[track] += n;
    }
  }
  const confirmed = Object.values(skill).reduce((a, b) => a + b, 0);
  const [[first, most]] = Object.entries(skill).sort((a, b) => b[1] - a[1]);
  const changed = ended.filter((t) => t.edits),
    ok = sum('ok'),
    failed = sum('failed'),
    passes = sum('passes'),
    fails = sum('fails');

  const colleagues = new Map();
  function meet(id, how) {
    if (!id || ids.has(id)) return;
    let known = colleagues.get(id);
    if (!known) colleagues.set(id, (known = new Set()));
    known.add(how);
  }
  for (const t of turns) {
    if (ids.has(t.worker)) {
      meet(t.parent, 'lead');
      for (const id of t.mail) meet(id, 'mail');
      for (const id of t.waits) meet(id, 'wait');
    } else {
      if (ids.has(t.parent)) meet(t.worker, 'subagent');
      if (t.mail.values().some((id) => ids.has(id))) meet(t.worker, 'mail');
      if (files.size && t.files.values().some((file) => files.has(file))) meet(t.worker, 'files');
    }
  }
  for (const w of workers) {
    if (ids.has(w.id)) meet(w.parent, 'lead');
    else if (ids.has(w.parent)) meet(w.id, 'subagent');
  }

  return {
    turns: own.length,
    ended: ended.length,
    days: days.size,
    first: own[0]?.start,
    last: own.reduce((at, t) => Math.max(at, t.last), 0) || undefined,
    projects: [...new Set(projects.values())],
    models: [...new Set(own.flatMap((t) => [...t.models]))],
    roles: [...new Set(own.map((t) => t.role).filter(Boolean))],
    files: files.size,
    skill,
    artifacts,
    confirmed,
    specialty: confirmed >= enough && most / confirmed >= 0.4 ? first : undefined,
    favorite: most ? first : undefined,
    proven: changed.filter((t) => proof(t) === 'proven').length,
    recovered: sum('recovered'),
    colleagues,
    unknown: sum('unknown'),
    reliability: {
      proven: share(changed.filter((t) => proof(t) === 'proven').length, changed.length),
      tests: share(passes, passes + fails),
      repaired: share(sum('recovered'), sum('retried')),
      calls: share(ok, ok + failed),
      finished: share(ended.filter((t) => t.ended === 'finished').length, ended.length),
    },
    live: own.some((t) => t.live),
  };
}

// Work whose outcome the journal can settle. Research has no such proof, so it is
// not something to recommend anybody for.
export const jobs = {
  change: {
    name: 'Change code and prove it',
    applies: (t) => t.edits > 0,
    proved: (t) => proof(t) === 'proven',
    means: 'the last test run passed and nothing was edited after it began',
  },
  repair: {
    name: 'Turn failing tests green',
    applies: (t) => t.firstTest === 'failed',
    proved: (t) => proof(t) === 'proven',
    means: 'the first test run failed, the last one passed and nothing was edited after it began',
  },
  ship: {
    name: 'Change, test and ship',
    applies: (t) => t.edits > 0,
    proved: (t) => proof(t) === 'proven' && tracks.ship.of.some((a) => t.artifacts[a]),
    means: 'the last test run covers the last edit, and a commit, push, pull request or deployment is confirmed',
  },
  review: {
    name: 'Hand in a review',
    applies: (t) => t.role === 'reviewer',
    proved: (t) => t.artifacts.review > 0,
    means: 'findings were handed in; whether they were right is not recorded',
  },
};
export const least = 3; // Turns before a record is ranked

const setupOf = (t) => [[...t.models].sort().join(' + ') || 'model not recorded', t.role ?? 'role not recorded'];
// Setups or people with similar work on record. Ranked by the lower end of the
// interval, which favors repeated proof over one lucky turn.
export function recommend(turns, { job, scope, like, by = 'setup', regular = (id) => id }) {
  const { applies, proved } = jobs[job];
  const similar = turns.filter(
    (t) =>
      t.ended && applies(t) &&
      (!scope || (t.scope ?? t.project) === scope) &&
      (!like || (t !== like && t.files.values().some((file) => like.files.has(file)))),
  );
  const groups = new Map();
  for (const t of similar) {
    const parts = by === 'setup' ? setupOf(t) : [regular(t.worker)],
      key = parts.join('\n');
    let group = groups.get(key);
    if (!group) groups.set(key, (group = { key, parts, turns: [], proven: [] }));
    group.turns.push(t);
    if (proved(t)) group.proven.push(t);
  }
  const rows = [...groups.values()].map((g) => {
    const priced = g.proven.filter((t) => t.replies && t.priced === t.replies);
    return {
      ...g,
      share: share(g.proven.length, g.turns.length),
      duration: median(g.proven.map((t) => t.end - t.start)),
      cost: median(priced.map((t) => t.cost)),
      priced: priced.length,
      ranked: g.turns.length >= least,
    };
  });
  rows.sort((a, b) => b.ranked - a.ranked || b.share.low - a.share.low || b.turns.length - a.turns.length);
  return { rows, similar: similar.length };
}
