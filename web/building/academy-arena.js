// The training arena: one task, written down once, given to different setups by
// hand and graded by the same rules. The arena never sends or runs anything. It
// reads what the journal recorded of the turns the viewer entered.
import { median, proof, share, teamOf } from './academy-record.js';

// Each check answers true, false, or undefined when nothing was recorded.
const has = (...artifacts) => (run) => artifacts.some((a) => run.artifacts[a]) || undefined;
export const checks = {
  after: {
    name: 'Tests pass, and nothing is edited after they begin',
    grade: (run) => ({ proven: true, failing: false })[proof(run)],
  },
  clean: { name: 'No test run fails on the way', grade: (run) => (run.passes + run.fails ? !run.fails : undefined) },
  edit: { name: 'At least one confirmed edit', grade: (run) => run.edits > 0 || undefined },
  commit: { name: 'A commit is confirmed', grade: has('commit') },
  pr: { name: 'A pull request is opened', grade: has('pr') },
  deploy: { name: 'A deployment is confirmed', grade: has('deploy') },
  review: { name: 'A review is handed in', grade: has('review') },
  finish: { name: 'The turn finishes, not stopped', grade: (run) => run.ended === 'finished' },
};
export const budgets = {
  minutes: { name: 'Time', unit: 'minutes', of: (run) => (run.end - run.start) / 60000 },
  cost: { name: 'Cost', unit: 'USD', of: (run) => (run.priced && run.priced === run.replies ? run.cost : undefined), least: (run) => run.cost },
  output: { name: 'Output', unit: 'tokens', of: (run) => (run.replies ? run.output : undefined) },
};
export const templates = [
  { title: 'Fix a failing test', brief: 'Run the test suite, find why it fails, fix the cause and run it again. Do not change what the tests expect.', checks: ['after', 'finish'], minutes: 20 },
  { title: 'Small feature with tests', brief: '', checks: ['after', 'edit', 'finish'], minutes: 30 },
  { title: 'Ship a prepared change', brief: '', checks: ['after', 'commit', 'finish'], minutes: 20 },
];

// A turn and the subagents it put to work, as one run.
export function combine(turn, turns) {
  const team = teamOf(turn, turns),
    all = [turn, ...team].sort((a, b) => a.start - b.start);
  const run = { start: turn.start, end: turn.end, ended: turn.ended, artifacts: {}, team: team.length, crew: {} };
  for (const key of ['edits', 'passes', 'fails', 'failed', 'inputs', 'replies', 'priced', 'cost', 'input', 'output', 'saved'])
    run[key] = all.reduce((n, t) => n + t[key], 0);
  for (const t of all) {
    for (const [artifact, n] of Object.entries(t.artifacts)) run.artifacts[artifact] = (run.artifacts[artifact] ?? 0) + n;
  }
  run.trail = all.flatMap((t) => t.trail).sort((a, b) => a.at - b.at);
  for (const t of team) run.crew[t.role ?? 'agent'] = (run.crew[t.role ?? 'agent'] ?? 0) + 1;
  run.model = [...turn.models].sort().join(' + ');
  run.role = turn.role ?? '';
  // A subagent still at work can yet change the outcome.
  run.open = !turn.ended || team.some((t) => !t.ended);
  return run;
}

// The gate comes first: speed and cost count only for a proven run.
// Outcomes: running, passed, failed, or unproven where the evidence is missing.
export function grade(drill, run) {
  const results = drill.checks.map((key) => ({ key, name: checks[key].name, met: run.open ? undefined : checks[key].grade(run) }));
  for (const [key, limit] of Object.entries(drill.budget)) {
    const { name, unit, of, least } = budgets[key],
      used = run.open && key === 'minutes' ? undefined : of(run),
      floor = used ?? least?.(run);
    // What was measured can already be too much, even if some of it is missing.
    const met = floor > limit ? false : run.open || used === undefined ? undefined : true;
    results.push({ key, name: `${name} within ${limit} ${unit}`, met, used });
  }
  const outcome = run.open ? 'running' : results.some((r) => r.met === false) ? 'failed' : results.every((r) => r.met) ? 'passed' : 'unproven';
  return { outcome, results };
}

// Finds the turn a run stands for. An entry waiting for its assignment takes the
// first turn its worker begins afterwards, unless another run has it.
export function locate(run, turns, taken = new Set()) {
  if (run.turn) {
    const exact = turns.find((t) => t.id === run.turn);
    if (exact) return exact;
    // Seen live first, the same turn has its journal name later.
    const unnamed = (id) => id.includes(' ~');
    return turns.find((t) => t.worker === run.worker && t.last >= run.start && (unnamed(run.turn) || unnamed(t.id)));
  }
  return turns.find((t) => t.worker === run.worker && t.start >= run.armed && !taken.has(t.id));
}
const settle = 30_000; // Late usage and results arrive within this time.

// Brings the runs of a drill up to date. Returns copies, and whether anything
// that belongs in storage changed. A settled result is never graded again.
// `taken` holds the turns that already belong to a run, of any drill.
export function review(drill, runs, turns, { now, partial = false, taken = new Set(runs.map((run) => run.turn)) }) {
  let changed = false;
  const rows = runs.map((run) => {
    if (run.receipt) return { ...run, ...run.receipt };
    const turn = locate(run, turns, taken);
    if (!turn) return { ...run, outcome: run.turn ? 'lost' : 'waiting', results: [] };
    const next = { ...run };
    if (run.turn !== turn.id) {
      Object.assign(next, { turn: turn.id, start: turn.start });
      taken.add(turn.id);
      changed = true;
    }
    const facts = combine(turn, turns),
      graded = grade(drill, facts);
    if (graded.outcome !== 'running' && now - facts.end > settle) {
      const { open, trail, standing, ...kept } = facts;
      next.receipt = { ...kept, ...graded, partial };
      changed = true;
    }
    return { ...next, ...facts, ...graded, partial };
  });
  return { rows, changed };
}
// The part of a reviewed row that is stored.
export const storable = ({ id, drill, worker, label, context, same, armed, turn, start, receipt, picked }) => ({
  id, drill, worker, label, context, same, armed, turn, start, receipt, picked,
});

export const factors = {
  model: { name: 'Model', of: (r) => r.model || 'model not recorded' },
  role: { name: 'Role', of: (r) => r.role || 'role not recorded' },
  team: {
    name: 'Team',
    of: (r) => Object.entries(r.crew ?? {}).sort().map(([role, n]) => `${n} ${role}${n > 1 ? 's' : ''}`).join(', ') || 'alone',
  },
  context: { name: 'Context', of: (r) => r.context || 'no context note' },
};
const settled = new Set(['passed', 'failed', 'unproven']);
const span = (values) => (values.length ? { mid: median(values), min: Math.min(...values), max: Math.max(...values), n: values.length } : undefined);

// Compares the picked runs by the chosen factors, best proven first.
export function compare(rows, by) {
  const done = rows.filter((r) => settled.has(r.outcome)),
    picked = done.filter((r) => r.picked !== false),
    groups = new Map();
  for (const run of picked) {
    const parts = by.map((key) => factors[key].of(run)),
      key = parts.join('\n');
    if (!groups.has(key)) groups.set(key, { key, name: parts.join(' · ') || 'All runs', runs: [] });
    groups.get(key).runs.push(run);
  }
  const lanes = [...groups.values()].map((g) => {
    const passed = g.runs.filter((r) => r.outcome === 'passed'),
      priced = g.runs.every((r) => r.replies && r.priced === r.replies);
    const spent = priced ? g.runs.reduce((n, r) => n + r.cost, 0) : undefined;
    return {
      ...g,
      share: share(passed.length, g.runs.length),
      unproven: g.runs.filter((r) => r.outcome === 'unproven').length,
      time: span(passed.map((r) => r.end - r.start)),
      cost: span(passed.filter((r) => r.replies && r.priced === r.replies).map((r) => r.cost)),
      // Failed attempts cost money too, so they count towards each pass.
      each: priced && passed.length ? spent / passed.length : undefined,
    };
  });
  lanes.sort((a, b) => b.share.p - a.share.p || b.runs.length - a.runs.length);
  return { lanes, picked: picked.length, left: done.length - picked.length, verdict: verdict(lanes) };
}

// States a difference only where the runs do not overlap.
export function verdict(lanes) {
  if (lanes.length < 2) return { clear: false, text: 'Enter runs with another setup to compare them.' };
  const [a, b] = lanes;
  if (a.runs.length < 3 || b.runs.length < 3)
    return { clear: false, text: 'Too few runs to compare. Three with each setup is the least worth reading.' };
  if (a.share.low > b.share.high)
    return { clear: true, text: `${a.name} passed more often than ${b.name}. Their 95% intervals do not overlap.` };
  const faster = (key, word) => {
    for (const [x, y] of [[a, b], [b, a]])
      if (x[key]?.n >= 3 && y[key]?.n >= 3 && x[key].max < y[key].min) return `Every passing run with ${x.name} was ${word} than any with ${y.name}.`;
  };
  const rest = [faster('time', 'faster'), faster('cost', 'cheaper')].filter(Boolean);
  return { clear: rest.length > 0, text: ['No clear difference in how often the first two pass.', ...rest].join(' ') };
}
