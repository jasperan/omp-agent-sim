// Totals the office's saved history for its keepsakes. Everything here was
// recorded by a session; what is missing counts as nothing.
import { nickname } from '../crew/names.js';
import { hash, variants } from '../crew/profiles.js';

// Projects are trimmed to their latest dates before they reach the page. The
// same number of dates across all projects is therefore always complete.
export const dayLimit = 90;
const guestLimit = 48;

// The looks that profiles.js saved, by profile key. Read only.
let savedText,
  looks = new Map();
function savedLooks(demo) {
  let text = null;
  try {
    text = localStorage.getItem(demo ? 'after-hours:demo-regulars' : 'after-hours:regulars');
  } catch {
    /* Without storage everyone is an anonymous visitor. */
  }
  if (text === savedText) return looks;
  savedText = text;
  looks = new Map();
  try {
    for (const row of JSON.parse(text) ?? []) looks.set(row?.key, row?.look);
  } catch {
    /* Damaged profiles say nothing about looks. */
  }
  return looks;
}

const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// Guests never carry their OMP names. Anyone in `crew`, the actors now in the
// office, goes by the nickname shown there. Only the most frequent guests are
// listed, so the length of `guests` is not a visitor count. Dates are UTC,
// oldest first; projects run from the most recently active.
export function almanac(memory, { crew = [], demo = false } = {}) {
  const totals = { completed: 0, passed: 0, peak: 0, tasks: 0 },
    days = new Set(),
    projects = [],
    regulars = [];
  for (const [project, stats] of Object.entries(memory)) {
    totals.completed += stats.completed;
    totals.passed += stats.passed;
    totals.peak = Math.max(totals.peak, stats.peak);
    totals.tasks += stats.tasks ?? 0;
    for (const day of stats.days ?? []) days.add(day);
    projects.push({ project, last: stats.days?.at(-1) ?? '' });
    for (const [name, visits] of Object.entries(stats.visits)) regulars.push({ project, name, visits });
  }
  projects.sort((a, b) => order(b.last, a.last) || order(a.project, b.project));
  regulars.sort((a, b) => b.visits - a.visits || order(a.project, b.project) || order(a.name, b.name));

  const known = savedLooks(demo),
    present = new Map(),
    taken = new Set();
  for (const actor of crew) {
    const key = JSON.stringify([actor.project, actor.name]);
    // Namesakes share one entry, under the name of the first.
    if (!present.has(key)) present.set(key, actor.nickname);
    taken.add(actor.nickname);
  }
  let strangers = 0;
  const guests = regulars.slice(0, guestLimit).map(({ project, name, visits }) => {
    const key = JSON.stringify([project, name]),
      look = known.get(key);
    let alias = present.get(key);
    if (!alias && Number.isInteger(look) && look >= 0 && look < variants) {
      alias = nickname(look, hash(key), taken);
      taken.add(alias);
    }
    return { name: alias ?? `Visitor ${++strangers}`, visits, project };
  });
  return {
    ...totals,
    days: [...days].sort().slice(-dayLimit),
    projects: projects.map(({ project }) => project),
    guests,
  };
}
