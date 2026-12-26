// The long memory of one browser: who has worked here, with whom, and since when.
// It holds nicknames, looks, project names, counts and UTC dates. Session names,
// prompts, intents, files and results are never written down.
import { hash } from '../crew/profiles.js';
import { colors } from '../crew/workers.js';

export const dayLength = 86_400_000;
export const dayOf = (at) => Math.floor(at / dayLength);
const version = 1,
  residentLimit = 400,
  projectLimit = 200,
  mateLimit = 24,
  visitLimit = 16,
  wornLimit = 12;
export const socialSeat = 6;

const whole = (n, to = Infinity) => Number.isSafeInteger(n) && n >= 0 && n < to;
const count = (n) => (whole(n) ? n : 0);
const text = (s) => (typeof s === 'string' ? s.slice(0, 255) : '');
const object = (o) => (o && typeof o === 'object' ? o : {});

// Wardrobe extras are small numbers under short names. Anything else is dropped.
export function plainExtras(source) {
  const extras = {};
  for (const [key, value] of Object.entries(object(source)).slice(0, 24))
    if (key.length <= 16 && Number.isFinite(value) && value) extras[key] = value;
  return extras;
}
export const sameOutfit = (a, b) =>
  a.look === b.look && a.outfit === b.outfit && a.garment === b.garment && a.accessory === b.accessory &&
  JSON.stringify(a.extras) === JSON.stringify(b.extras);

function outfit(o) {
  if (!whole(o?.look, colors.length) || !whole(o.outfit, colors.length)) return;
  const { look, outfit } = o;
  return { day: count(o.day), look, outfit, garment: count(o.garment), accessory: count(o.accessory), extras: plainExtras(o.extras) };
}
function resident(o) {
  if (typeof o?.key !== 'string' || !text(o.alias) || !whole(o.first) || !whole(o.last)) return;
  const worn = (Array.isArray(o.worn) ? o.worn : []).map(outfit).filter(Boolean);
  if (!worn.length) return;
  const mates = {},
    marks = {};
  for (const [key, m] of Object.entries(object(o.mates)))
    if (whole(m?.n) && m.n) mates[key] = { n: m.n, tag: text(m.tag), day: count(m.day) };
  for (const [kind, day] of Object.entries(object(o.marks))) if (whole(day)) marks[kind] = day;
  return {
    key: o.key,
    project: text(o.project),
    projects: (Array.isArray(o.projects) ? o.projects : []).map(text).filter(Boolean).slice(0, visitLimit),
    alias: text(o.alias),
    role: text(o.role),
    pastime: text(o.pastime),
    first: Math.min(o.first, o.last),
    last: o.last,
    days: count(o.days),
    visits: count(o.visits),
    shifts: count(o.shifts),
    done: text(o.done),
    seat: whole(o.seat, socialSeat + 1) ? o.seat : -1,
    seatDay: count(o.seatDay),
    backDay: count(o.backDay),
    backGap: count(o.backGap),
    desk: whole(o.desk, socialSeat) ? o.desk : -1,
    sits: Array.from({ length: socialSeat + 1 }, (_, i) => count(o.sits?.[i])),
    mates,
    marks,
    worn: worn.slice(-wornLimit),
  };
}
function tally(o) {
  return { first: count(o?.first), last: count(o?.last), days: count(o?.days) };
}

// Two tabs watch the same feed and count the same things, so the larger count is
// the right one. Adding them up would double every shift.
function join(ours, theirs) {
  if (!theirs) return ours;
  const [late, early] = ours.last >= theirs.last ? [ours, theirs] : [theirs, ours];
  const row = { ...early, ...late };
  row.first = Math.min(ours.first, theirs.first);
  for (const key of ['days', 'visits', 'shifts']) row[key] = Math.max(ours[key], theirs[key]);
  row.projects = [...new Set([...theirs.projects, ...ours.projects])].slice(0, visitLimit);
  row.sits = ours.sits.map((n, i) => Math.max(n, theirs.sits[i]));
  row.mates = { ...theirs.mates };
  for (const [key, m] of Object.entries(ours.mates)) if (!(theirs.mates[key]?.n > m.n)) row.mates[key] = m;
  row.marks = { ...theirs.marks };
  for (const [kind, day] of Object.entries(ours.marks)) row.marks[kind] = Math.min(day, theirs.marks[kind] ?? day);
  const worn = new Map([...early.worn, ...late.worn].map((o) => [o.day, o]));
  row.worn = [...worn.values()].sort((a, b) => a.day - b.day).slice(-wornLimit);
  return row;
}
function joinTally(ours, theirs) {
  if (!theirs?.days) return ours;
  if (!ours.days) return theirs;
  return {
    first: Math.min(ours.first, theirs.first),
    last: Math.max(ours.last, theirs.last),
    days: Math.max(ours.days, theirs.days),
  };
}

function load(store) {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(store));
  } catch {
    /* Blocked or damaged storage is an empty book. */
  }
  if (saved?.version !== version) saved = {};
  const residents = new Map(),
    projects = new Map();
  for (const o of Array.isArray(saved.residents) ? saved.residents : []) {
    const row = resident(o);
    if (row) residents.set(row.key, row);
  }
  for (const [name, o] of Object.entries(object(saved.projects))) projects.set(name, tally(o));
  return { residents, projects, office: tally(saved.office) };
}

// Without a `store` the book lasts as long as the page: that is the demo's.
export function openBook(store) {
  const { residents, projects, office: kept } = store ? load(store) : { residents: new Map(), projects: new Map() };
  let office = kept ?? tally();
  const dirty = new Set();
  let changed = false;

  function put(row, key, value) {
    if (row[key] === value) return;
    row[key] = value;
    dirty.add(row.key);
  }
  function admit(key, day, worn) {
    const row = resident({ key, alias: '?', first: day, last: day, days: 1, worn: [{ ...worn, day }] });
    residents.set(key, row);
    dirty.add(key);
    return row;
  }
  // A milestone is dated once. Day 0 means it was reached before this book began.
  function mark(row, kind, day) {
    if (Object.hasOwn(row.marks, kind)) return;
    row.marks[kind] = day;
    dirty.add(row.key);
  }
  function visit(row, project) {
    if (row.projects.length >= visitLimit || row.projects.includes(project)) return;
    row.projects.push(project);
    dirty.add(row.key);
  }
  // The last outfit of a day is the one that goes into the book.
  function wear(row, worn, day) {
    const last = row.worn.at(-1);
    if (sameOutfit(last, worn)) return;
    if (last.day >= day) row.worn.pop();
    const before = row.worn.at(-1);
    if (!before || !sameOutfit(before, worn)) row.worn.push({ ...worn, day: Math.max(day, last.day) });
    row.worn = row.worn.slice(-wornLimit);
    dirty.add(row.key);
  }
  // Counts a pair of sessions once, on both pages and across reloads.
  function pair(a, b, tag, day, before = 0) {
    for (const [row, mate] of [[a, b], [b, a]]) {
      const known = row.mates[mate.key];
      if (known?.tag === tag) continue;
      row.mates[mate.key] = { n: (known?.n ?? before) + 1, tag, day };
      const keys = Object.keys(row.mates);
      if (keys.length > mateLimit) {
        const rank = (key) => row.mates[key].n * 1e6 + row.mates[key].day;
        delete row.mates[keys.filter((key) => key !== mate.key).reduce((x, y) => (rank(y) < rank(x) ? y : x))];
      }
      dirty.add(row.key);
    }
  }
  // `days` are the known active dates, oldest first. The feed keeps only the
  // latest ones, so days that have scrolled out of it stay counted here.
  function extend(record, days) {
    if (!days.length) return record;
    const fresh = record.days ? days.filter((day) => day > record.last).length : 0;
    const next = {
      first: record.days ? Math.min(record.first, days[0]) : days[0],
      last: Math.max(record.last, days.at(-1)),
      days: Math.max(record.days + fresh, days.length),
    };
    if (next.first === record.first && next.last === record.last && next.days === record.days) return record;
    changed = true;
    return next;
  }
  function active(name, days) {
    const record = projects.get(name) ?? tally(),
      next = extend(record, days);
    if (next !== record) projects.set(name, next);
    return next;
  }
  function opened(days) {
    office = extend(office, days);
    return office;
  }

  function save() {
    if (!dirty.size && !changed) return false;
    if (store) {
      // Another tab may have saved since. Only our own changes are joined in.
      const disk = load(store);
      for (const key of dirty) Object.assign(residents.get(key), join(residents.get(key), disk.residents.get(key)));
      for (const [key, row] of disk.residents)
        if (!residents.has(key)) residents.set(key, row);
        else if (!dirty.has(key)) Object.assign(residents.get(key), row);
      for (const [name, theirs] of disk.projects) projects.set(name, joinTally(projects.get(name) ?? tally(), theirs));
      office = joinTally(office, disk.office);
      trim(residents, residentLimit, dirty);
      trim(projects, projectLimit);
      try {
        localStorage.setItem(
          store,
          JSON.stringify({ version, office, projects: Object.fromEntries(projects), residents: [...residents.values()] }),
        );
      } catch {
        // Full or blocked. The book stays open in this page, and the next change tries again.
      }
    }
    dirty.clear();
    changed = false;
    return true;
  }
  // The longest unseen go first.
  function trim(rows, limit, held) {
    if (rows.size <= limit) return;
    const oldest = [...rows].filter(([key]) => !held?.has(key)).sort(([, a], [, b]) => a.last - b.last);
    for (const [key] of oldest.slice(0, rows.size - limit)) rows.delete(key);
  }

  return { residents, put, admit, mark, visit, wear, pair, active, opened, save };
}

// One book per office address. A shared link keeps its access key in the path,
// so only a digest of it is used.
export const storeName = () => `after-hours:legacy:${hash(location.pathname.replace(/[^/]*$/, '')).toString(36)}`;

// What today is, counted from a first day, or ''.
export function anniversary(first, today) {
  const age = today - first;
  if (age === 7) return 'One week';
  if (age === 30 || age === 100) return `${age} days`;
  const start = new Date(first * dayLength),
    due = new Date(start),
    year = new Date(today * dayLength).getUTCFullYear(),
    years = year - start.getUTCFullYear();
  // 29 February falls on 1 March in other years.
  due.setUTCFullYear(year);
  return years > 0 && dayOf(due.getTime()) === today ? `${years} ${years === 1 ? 'year' : 'years'}` : '';
}
