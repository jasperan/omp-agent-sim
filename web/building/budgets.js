// Spending limits someone chose to set. They only ever warn: nothing here can pause
// or stop a session. The office loads this without the treasury itself.
import { midnight, tokens, turnsIn, usd } from './economy.js';

const place = 'after-hours:budgets', told = 'after-hours:budget-warnings';
export const scopes = { day: 'All projects, per day', project: 'One project, per day', turn: 'Any single turn' };
const units = new Set(['usd', 'tokens']);
export const maxLimits = 20;

const valid = (l) => l && typeof l.id === 'string' && Object.hasOwn(scopes, l.scope) && units.has(l.unit) && Number.isFinite(l.amount) && l.amount > 0 &&
  Number.isFinite(l.warn) && l.warn > 0 && l.warn <= 100 && (l.scope !== 'project' || typeof l.project === 'string');
function read(storage, key) {
  try {
    const list = JSON.parse(storage.getItem(key));
    return Array.isArray(list) ? list : [];
  } catch {
    return []; // Storage is off, or holds something else.
  }
}
export const readBudgets = (storage) => read(storage, place).filter(valid).slice(0, maxLimits);
export const hasBudgets = (storage) => readBudgets(storage).length > 0;
// Throws when the browser refuses to store them.
export function writeBudgets(storage, limits) {
  if (limits.length) storage.setItem(place, JSON.stringify(limits));
  else {
    storage.removeItem(place);
    storage.removeItem(told);
  }
}

const known = (n) => (Number.isFinite(n) && n >= 0 ? n : 0);
export const amountOf = (unit, n) => (unit === 'usd' ? usd(n) : `${tokens(n)} tokens`);
export const titleOf = ({ scope, project }) => (scope === 'day' ? 'Today, all projects' : scope === 'project' ? `Today in ${project}` : 'Largest turn today');

// Where each limit stands. Replies that reported no price make a dollar figure a
// lower bound: it can prove a limit was passed, never that there is room left.
export function standings(limits, events, now) {
  const start = midnight(now), days = new Map();
  const add = (key, e) => {
    const day = days.get(key) ?? { usd: 0, tokens: 0, unpriced: 0 };
    days.set(key, day);
    day.usd += known(e.cost);
    day.tokens += known(e.input) + known(e.output);
    if (!Number.isFinite(e.cost)) day.unpriced++;
  };
  for (const e of events) if (e.kind === 'usage' && e.at >= start) {
    add('', e);
    add(`p ${e.project}`, e);
  }
  // A turn counts whole, even if it began before midnight.
  const today = limits.some((l) => l.scope === 'turn') ? turnsIn(events).filter((t) => !t.loose && t.to >= start) : [];
  return limits.map((limit) => {
    const { scope, unit, amount, warn } = limit;
    let used = 0, unpriced = 0, period = String(start), turn;
    if (scope === 'turn') {
      for (const t of today) {
        const n = unit === 'usd' ? t.sum.cost : t.sum.input + t.sum.output;
        if (unit === 'usd') unpriced += t.sum.replies - t.sum.priced;
        if (n > used) [used, turn] = [n, t];
      }
      period = turn?.id ?? '';
    } else {
      const day = days.get(scope === 'day' ? '' : `p ${limit.project}`);
      if (day) {
        used = day[unit];
        if (unit === 'usd') unpriced = day.unpriced;
      }
    }
    const level = used >= amount ? 'over' : used >= (amount * warn) / 100 ? 'warn' : 'ok';
    return { limit, used, level, period, turn, atLeast: unpriced > 0 };
  });
}

export function phrase({ limit, used, level, atLeast }) {
  const spent = `${atLeast ? 'at least ' : ''}${amountOf(limit.unit, used)} of ${amountOf(limit.unit, limit.amount)}`;
  return `${titleOf(limit)}: ${spent}${level === 'over' ? ', over your limit' : ''}`;
}

let last; // The question asked before, and its answer
// Current warnings, each announced once when it is first reached.
export function checkBudgets(view, api) {
  if (view.demo || view.replay || !view.local) return [];
  const limits = readBudgets(api.storage);
  if (!limits.length) return [];
  const key = JSON.stringify([limits, midnight(view.now)]);
  if (last?.events === view.events && last.key === key) return last.warnings;
  const reached = standings(limits, view.events, view.now).filter((s) => s.level !== 'ok');
  const before = read(api.storage, told), marks = [];
  for (const s of reached) {
    const mark = `${s.limit.id} ${s.period} ${s.level}`;
    marks.push(mark);
    if (!before.includes(mark)) api.announce(`Budget warning. ${phrase(s)}.`);
  }
  if (marks.join() !== before.join())
    try {
      api.storage.setItem(told, JSON.stringify(marks));
    } catch { /* The warning shows all the same. */ }
  const warnings = reached.map((s) => ({ id: s.limit.id, level: s.level, text: phrase(s), room: 'treasury' }));
  last = { events: view.events, key, warnings };
  return warnings;
}
