// What the Academy keeps in this browser: who the viewer says is the same worker,
// drills with their briefs, the runs entered by hand and pins once earned.
// Demo and replay get a storage area of their own from the building.
import { budgets, checks } from './academy-arena.js';
import { pins } from './academy-pins.js';

const store = 'after-hours:academy',
  maxDrills = 40,
  maxRuns = 400,
  maxLinks = 100,
  maxAwards = 400;
export const maxBrief = 4000,
  maxTitle = 80;

const list = (value) => (Array.isArray(value) ? value.filter((v) => v && typeof v === 'object') : []);
const text = (value, most) => (typeof value === 'string' ? value.slice(0, most) : '');
const id = (value) => typeof value === 'string' && value.length > 0 && value.length <= 200;
const amount = (n) => Number.isFinite(n) && n > 0;

export function cleanDrill(d) {
  if (!id(d.id) || !text(d.title, maxTitle).trim()) return;
  const chosen = Object.keys(checks).filter((key) => d.checks?.includes?.(key));
  if (!chosen.length) return;
  const budget = Object.fromEntries(Object.keys(budgets).filter((key) => amount(d.budget?.[key])).map((key) => [key, d.budget[key]]));
  return {
    id: d.id, title: text(d.title, maxTitle).trim(), brief: text(d.brief, maxBrief), checks: chosen, budget,
    scope: text(d.scope, 200), project: text(d.project, 200),
    repeats: Number.isInteger(d.repeats) && d.repeats >= 1 && d.repeats <= 20 ? d.repeats : 3,
  };
}
const outcomes = new Set(['passed', 'failed', 'unproven']);
const counts = ['edits', 'passes', 'fails', 'failed', 'inputs', 'replies', 'priced', 'cost', 'input', 'output', 'saved', 'team'];
function cleanReceipt(r) {
  if (!r || !outcomes.has(r.outcome) || !Number.isFinite(r.start) || !Number.isFinite(r.end)) return;
  const clean = { start: r.start, end: r.end, outcome: r.outcome, ended: r.ended === 'finished' ? 'finished' : 'stopped',
    model: text(r.model, 200), role: text(r.role, 40), partial: r.partial === true, crew: {}, artifacts: {}, results: [] };
  for (const key of counts) clean[key] = Number.isFinite(r[key]) ? r[key] : 0;
  for (const key of ['crew', 'artifacts'])
    for (const [name, n] of Object.entries(r[key] ?? {}).slice(0, 40)) if (Number.isInteger(n) && n > 0) clean[key][text(name, 40)] = n;
  clean.results = list(r.results).slice(0, 20).map(({ key, name, met, used }) => ({
    key: text(key, 20), name: text(name, 120), ...(typeof met === 'boolean' && { met }), ...(Number.isFinite(used) && { used }) }));
  return clean;
}
function cleanRun(r, drills) {
  if (!id(r.id) || !id(r.worker) || !drills.has(r.drill)) return;
  const receipt = cleanReceipt(r.receipt);
  if (!receipt && !id(r.turn) && !Number.isFinite(r.armed)) return;
  return {
    id: r.id, drill: r.drill, worker: r.worker, label: text(r.label, 120), context: text(r.context, 60), same: r.same === true,
    picked: r.picked !== false,
    ...(Number.isFinite(r.armed) && { armed: r.armed }), ...(id(r.turn) && { turn: r.turn }),
    ...(Number.isFinite(r.start) && { start: r.start }), ...(receipt && { receipt }),
  };
}
// Turns whatever storage holds into a state the page can rely on.
export function restore(saved) {
  const drills = new Map();
  for (const d of list(saved?.drills).slice(-maxDrills)) {
    const drill = cleanDrill(d);
    if (drill) drills.set(drill.id, drill);
  }
  const claimed = new Set(),
    links = [];
  for (const l of list(saved?.links).slice(-maxLinks)) {
    if (!id(l.id)) continue;
    const members = (Array.isArray(l.members) ? l.members : []).filter((m) => id(m) && !claimed.has(m));
    for (const m of members) claimed.add(m);
    if (members.length > 1) links.push({ id: l.id, label: text(l.label, 60).trim() || 'Linked worker', members: [...new Set(members)] });
  }
  const awards = {};
  for (const [who, held] of Object.entries(saved?.awards ?? {}).slice(-maxAwards)) {
    const row = {};
    for (const key of Object.keys(pins)) {
      const { tier, at } = held?.[key] ?? {};
      if (Number.isInteger(tier) && tier >= 1 && tier <= 3 && Number.isFinite(at)) row[key] = { tier, at };
    }
    if (Object.keys(row).length) awards[who] = row;
  }
  return { drills: [...drills.values()], runs: list(saved?.runs).slice(-maxRuns).map((r) => cleanRun(r, drills)).filter(Boolean), links, awards };
}

// `area()` returns the storage and the mode. The building swaps what is behind
// the storage with the mode, so both are asked for at every use.
// If storage refuses a change, this page's own copy counts until it closes.
export function createStore(area) {
  const refused = new Map(); // By mode
  let last;
  // The same object comes back until something else is stored.
  function read() {
    const { place, mode } = area(),
      kept = refused.get(mode);
    if (kept) return kept;
    let text;
    try {
      text = place[store];
    } catch {
      /* Blocked storage reads as empty. */
    }
    if (last?.mode === mode && last.text === text) return last.state;
    let state;
    try {
      state = restore(JSON.parse(text ?? null));
    } catch {
      state = restore();
    }
    last = { mode, text, state };
    return state;
  }
  return {
    read,
    // Starts from what is stored, since another tab may have saved meanwhile.
    change(edit) {
      const { place, mode } = area(),
        state = read();
      edit(state);
      for (const [key, most] of [['drills', maxDrills], ['runs', maxRuns], ['links', maxLinks]])
        state[key].splice(0, state[key].length - most);
      const text = JSON.stringify(state);
      try {
        place[store] = text;
        refused.delete(mode);
        last = { mode, text, state };
        return true;
      } catch {
        refused.set(mode, state);
        return false;
      }
    },
  };
}
// Shared views may run without a secure context, so crypto is not always there.
export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
