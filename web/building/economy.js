// Adds up the journal for the treasury and the laboratory. Reported figures are only
// ever summed. What the records leave out stays unknown and is counted as such, and a
// cost is put down to a failure only where the records themselves mark its limits.
import { checks, edited } from './evidence.js';

const shipping = new Set(['commit', 'push', 'pr', 'deploy']);
const known = (n) => Number.isFinite(n) && n >= 0;

export const emptySum = () => ({
  replies: 0, priced: 0, cost: 0, input: 0, cached: 0, output: 0, // `input` includes what was read from cache.
  calls: 0, failures: 0, requestFailures: 0, passes: 0, failedTests: 0, shipped: 0,
  shortened: 0, saved: 0, avoided: 0, returned: 0, unpricedSavings: 0, readBack: 0,
  stopped: 0, repair: 0, unresolved: 0, // Parts of `cost`
});
export function addSum(sum, more) {
  for (const key in sum) sum[key] += more[key];
  return sum;
}
function count(sum, e) {
  switch (e.kind) {
    case 'usage':
      sum.replies++;
      if (known(e.cost)) {
        sum.priced++;
        sum.cost += e.cost;
      }
      if (known(e.input)) sum.input += e.input;
      if (known(e.cache)) sum.cached += e.cache;
      if (known(e.output)) sum.output += e.output;
      if (known(e.avoided)) sum.avoided += e.avoided;
      if (known(e.returned)) sum.returned += e.returned;
      if (known(e.unpricedSavings)) sum.unpricedSavings += e.unpricedSavings;
      break;
    case 'result':
      if (e.tool) sum.calls++;
      if (e.outcome === 'failed') sum[e.tool ? 'failures' : 'requestFailures']++; // Without a tool, the model's own request failed.
      if (e.outcome === 'tests-passed') sum.passes++;
      else if (e.artifact === 'test' && e.outcome === 'failed') sum.failedTests++;
      if (e.outcome === 'ok' && shipping.has(e.artifact)) sum.shipped++;
      break;
    case 'shorten':
      sum.shortened++;
      if (known(e.saved)) sum.saved += e.saved;
      if (known(e.avoided)) sum.avoided += e.avoided;
      if (known(e.returned)) sum.returned += e.returned;
      break;
    case 'recover':
      if (e.outcome !== 'failed' && known(e.output)) sum.readBack += e.output;
  }
}

// Whether tests cover the edits, by the rules the workshop goes by.
const standing = { passed: 'passed', stale: 'changed', failed: 'failed', missing: 'none', none: 'none' };
const verdict = (log) => standing[checks(log).evidence];
const tells = (e) => edited(e) || e.artifact === 'test' || (e.kind === 'start' && e.cue === 'testing');

// One worker's own turn. Spend after a failed test belongs to its repair only once a
// later test passes; everything a stopped turn cost belongs to that turn.
class Run {
  sum = emptySum();
  models = new Set();
  outcome;
  verified = 'none';
  log = []; // What `verified` depends on
  #failing = false;
  #open = 0;
  constructor({ worker, task, scope, at }, turn) {
    Object.assign(this, { worker, task, turn, scope, from: at, to: at });
  }
  take(e, counted) {
    this.to = e.at;
    this.role ??= e.role;
    if (counted) count(this.sum, e);
    if (tells(e)) this.log.push(e);
    if (e.kind === 'finish') this.outcome = e.outcome;
    else if (e.kind === 'start' || e.kind === 'input') this.outcome = undefined; // It went on after all.
    else if (e.kind === 'usage') {
      if (e.model) this.models.add(e.model);
      if (this.#failing && counted && known(e.cost)) this.#open += e.cost;
    } else if (e.kind === 'result' && e.artifact === 'test') {
      if (e.outcome === 'failed') this.#failing = true;
      else if (e.outcome === 'tests-passed') {
        this.#failing = false;
        this.sum.repair += this.#open;
        this.#open = 0;
      }
    }
  }
  settle() {
    this.verified = verdict(this.log);
    if (this.outcome === 'stopped') {
      this.sum.stopped = this.sum.cost;
      this.sum.repair = 0;
    } else this.sum.unresolved = this.#open;
  }
}

// A lead's turn with the turns that its subagents began during it. `loose` collects
// what no recorded turn can claim, so that every reported cent is in exactly one place.
class Turn {
  sum = emptySum();
  runs = new Map();
  models = new Set();
  outcome;
  verified = 'none';
  log = [];
  touched = false; // Whether anything in it falls in the chosen period
  constructor(e, id, loose) {
    Object.assign(this, { id, loose, worker: e.worker, project: e.project, scope: e.scope, from: e.at, to: e.at });
  }
  take(e, counted) {
    const key = `${e.worker} ${e.task ?? ''}`;
    let run = this.runs.get(key);
    if (!run) this.runs.set(key, (run = new Run(e, this)));
    run.take(e, counted);
    this.to = e.at;
    this.touched ||= counted;
    if (e.worker === this.worker) this.role ??= e.role;
    if (tells(e)) this.log.push(e);
    // A teammate in the same checkout can outdate the tests of a turn that is still going on.
    if (edited(e)) for (const other of this.runs.values()) if (other !== run && !other.outcome && other.scope === e.scope) other.log.push(e);
    return run;
  }
  settle() {
    this.verified = verdict(this.log);
    for (const run of this.runs.values()) {
      run.settle();
      addSum(this.sum, run.sum);
      for (const model of run.models) this.models.add(model);
      if (run.worker === this.worker) this.outcome = run.outcome;
    }
  }
}

export const ordered = (events) => events.every((e, i) => !i || events[i - 1].at <= e.at) ? events : [...events].sort((a, b) => a.at - b.at);

// All turns with a part in the period from `since`. Their course is followed from the
// beginning, but only what happened in the period is added up.
export function turnsOf(events, since = 0) {
  events = ordered(events);
  const parents = new Map(), turns = new Map(), latest = new Map(), homes = new Map(), roots = new Map();
  for (const e of events) if (!parents.get(e.worker)) parents.set(e.worker, e.parent);
  function rootOf(id) {
    let root = roots.get(id);
    if (root === undefined) {
      const seen = new Set([id]);
      root = id;
      for (let up; (up = parents.get(root)) && parents.has(up) && !seen.has(up); root = up) seen.add(up);
      roots.set(id, root);
    }
    return root;
  }
  // The turn that somebody above this worker had open. Work begun after its end was
  // not part of it, whoever asked for it.
  function above(id) {
    const seen = new Set([id]);
    while ((id = parents.get(id)) && !seen.has(id)) {
      seen.add(id);
      const run = latest.get(id);
      if (run && !run.outcome) return run.turn;
    }
  }
  for (const e of events) {
    const id = e.task ? `${e.worker} ${e.task}` : `${rootOf(e.worker)} `;
    // A turn stays where it began, however long it goes on.
    let turn = homes.get(id);
    if (!turn) {
      turn = e.task && above(e.worker);
      if (!turn) turns.set(id, (turn = new Turn(e.task ? e : { ...e, worker: rootOf(e.worker) }, id, !e.task)));
      homes.set(id, turn);
    }
    const run = turn.take(e, e.at >= since);
    if (e.task) latest.set(e.worker, run);
  }
  const list = [...turns.values()].filter((turn) => turn.touched);
  for (const turn of list) turn.settle();
  return list;
}

const kept = new WeakMap(); // Events -> the last period asked for, and its turns
export function turnsIn(events, since = 0) {
  let last = kept.get(events);
  if (last?.since !== since) kept.set(events, (last = { since, turns: turnsOf(events, since) }));
  return last.turns;
}

export function total(turns) {
  return turns.reduce((sum, turn) => addSum(sum, turn.sum), emptySum());
}
const bySpend = (a, b) => b.sum.cost - a.sum.cost || b.sum.output - a.sum.output || (a.name < b.name ? -1 : 1);

export function byProject(turns) {
  const rows = new Map();
  for (const turn of turns) {
    let row = rows.get(turn.project);
    if (!row) rows.set(turn.project, (row = { name: turn.project, sum: emptySum(), scopes: new Set(), finished: 0, verified: 0 }));
    addSum(row.sum, turn.sum);
    if (turn.scope) row.scopes.add(turn.scope);
    if (turn.loose || turn.outcome !== 'finished') continue;
    row.finished++;
    if (turn.verified === 'passed') row.verified++;
  }
  return [...rows.values()].sort(bySpend);
}

// Replies name their model, while tests and savings belong to a turn. A turn speaks
// for a model only when no other model had a part in it.
export function byModel(events, turns, since = 0) {
  const rows = new Map();
  const row = (name) => {
    if (!rows.has(name)) rows.set(name, { name, sum: emptySum(), alone: 0, verified: 0 });
    return rows.get(name);
  };
  for (const e of events) if (e.kind === 'usage' && e.at >= since) count(row(e.model ?? '').sum, e);
  for (const turn of turns) {
    if (turn.loose || turn.outcome !== 'finished' || turn.models.size !== 1) continue;
    const [model] = turn.models, one = rows.get(model);
    if (!one) continue;
    one.alone++;
    if (turn.verified === 'passed') one.verified++;
  }
  return [...rows.values()].sort(bySpend);
}

export const midnight = (now) => new Date(now).setHours(0, 0, 0, 0);

// ——— Wording shared by both rooms ———
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }),
  cents = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 4 }),
  whole = new Intl.NumberFormat('en-US'),
  compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
export const usd = (n) => (n > 0 && n < 0.0001 ? '<$0.0001' : n > 0 && n < 0.1 ? cents.format(n) : dollars.format(n));
export const tokens = (n) => (Math.abs(n) < 10_000 ? whole.format(n) : compact.format(n));
export const percent = (part, all) => {
  if (!(all > 0)) return '—';
  const n = (100 * part) / all;
  return n > 0 && n < 0.1 ? '<0.1%' : `${Number(n.toFixed(1))}%`;
};
// A sum over replies of which some named no price is a lower bound.
export function spend({ replies, priced, cost }) {
  if (!replies) return '—';
  if (!priced) return 'Not reported';
  return (priced < replies ? '≥ ' : '') + usd(cost);
}
export function span(ms) {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}
