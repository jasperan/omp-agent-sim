// Remembers each project's named workers: looks, desk and favorite break.
// A regular is known by project and name. Role and session may change.
import { desks } from '../scene/campus.js';

import { animals } from './names.js';
export const variants = animals.length;
// The order decides what somebody without a saved profile likes best.
export const pastimes = ['arcade', 'nap', 'coffee', 'book', 'train', 'sofa', 'any'];

const liveStore = 'after-hours:regulars',
  demoStore = 'after-hours:demo-regulars',
  // Desks and looks saved per project, role and name, before regulars had profiles.
  oldStore = 'after-hours:favorites',
  limit = 400;

export function hash(text) {
  let n = 2166136261;
  for (let i = 0; i < text.length; i++) n = Math.imul(n ^ text.charCodeAt(i), 16777619);
  return n >>> 0;
}

// What storage refused to take lasts until the page closes.
const kept = new Map();
function read(store) {
  if (kept.has(store)) return kept.get(store);
  try {
    return localStorage.getItem(store);
  } catch {
    return null;
  }
}
function write(store, text) {
  try {
    localStorage.setItem(store, text);
    kept.delete(store);
    if (store === liveStore) localStorage.removeItem(oldStore);
  } catch {
    kept.set(store, text);
  }
}
function list(text) {
  try {
    const rows = JSON.parse(text);
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

const within = (n, from, to) => Number.isInteger(n) && n >= from && n < to;
const valid = {
  look: (n) => within(n, 0, variants),
  outfit: (n) => within(n, 0, variants),
  garment: (n) => within(n, 0, 6),
  accessory: (n) => within(n, 0, 8),
  decor: (n) => within(n, 0, 6),
  monitors: (n) => within(n, 0, 4),
  pastime: (kind) => pastimes.includes(kind),
  seat: (n) => within(n, -1, desks.length),
};
const traits = Object.keys(valid);

// `seat` is a desk somebody chose for them, `desk` the one they got used to.
function restore(row, demo) {
  if (typeof row?.key !== 'string') return;
  const n = hash(row.key),
    look = valid.look(row.look) ? row.look : n % variants;
  const profile = {
    key: row.key,
    id: typeof row.id === 'string' ? row.id : '',
    look,
    outfit: look,
    garment: Math.floor(n / 113) % 6,
    accessory: Math.floor(n / 61) % 8,
    decor: Math.floor(n / variants) % 6,
    monitors: 0, // Use the workstation's own setup.
    pastime: demo ? 'any' : pastimes[Math.floor(n / variants ** 2) % pastimes.length],
    seat: -1,
    desk: valid.seat(row.desk) ? row.desk : -1,
    customized: row.customized === true,
  };
  for (const trait of traits) if (valid[trait](row[trait])) profile[trait] = row[trait];
  return profile;
}
function convert(row) {
  try {
    const [key, [desk, look]] = row,
      [project, , name] = JSON.parse(key);
    return { key: JSON.stringify([project, name]), desk, look };
  } catch {
    return null;
  }
}
function load(demo) {
  const text = read(demo ? demoStore : liveStore),
    rows = new Map();
  for (const row of text === null && !demo ? list(read(oldStore)).map(convert) : list(text)) {
    const profile = restore(row, demo);
    if (profile) rows.set(profile.key, profile);
  }
  return rows;
}

export function createProfiles() {
  const books = [],
    held = new Set();
  function bookOf(id) {
    const demo = id.startsWith('demo-');
    return (books[Number(demo)] ??= { demo, rows: load(demo), dirty: new Set() });
  }

  // Namesakes in the office at the same time are different regulars. Each session
  // returns to its own profile; a new one takes the first that nobody is using.
  function find({ id, project, name }) {
    const { rows } = bookOf(id);
    let open;
    for (let n = 1; ; n++) {
      const key = JSON.stringify(n === 1 ? [project, name] : [project, name, n]),
        profile = rows.get(key);
      if (profile?.id === id) return { key, profile };
      if (!held.has(profile)) open ??= { key, profile };
      if (!profile) return open;
    }
  }
  // The most recent visitors are the last to be forgotten.
  function touch(profile) {
    const { rows, dirty } = bookOf(profile.id);
    rows.delete(profile.key);
    rows.set(profile.key, profile);
    dirty.add(profile.key);
  }
  // 2: this very session was here before. 1: someone by that name was.
  function familiarity(worker) {
    const { profile } = find(worker);
    return profile ? 1 + (profile.id === worker.id) : 0;
  }
  // `worn` counts the looks in the office. A newcomer takes one of the rarest,
  // and keeps it from then on. The demo casts its own.
  function claim(worker, worn) {
    let { key, profile } = find(worker);
    if (!profile) {
      const fewest = Math.min(...worn);
      let look = worker.casting ?? hash(key) % variants;
      while (worker.casting === undefined && worn[look] !== fewest) look = (look + 1) % variants;
      profile = restore({ key, look }, bookOf(worker.id).demo);
    }
    profile.id = worker.id;
    held.add(profile);
    touch(profile);
    return profile;
  }

  function settleAt(profile, desk) {
    if (profile.desk >= 0) return;
    profile.desk = desk;
    touch(profile);
  }
  // Returns the traits that were accepted.
  function customize(profile, patch) {
    const accepted = traits.filter((trait) => Object.hasOwn(patch, trait) && valid[trait](patch[trait]));
    if (!accepted.length) return accepted;
    for (const trait of accepted) profile[trait] = patch[trait];
    profile.customized = true;
    touch(profile);
    return accepted;
  }

  function trim(rows) {
    for (const [key, profile] of rows) {
      if (rows.size <= limit) return;
      if (!profile.customized && !held.has(profile)) rows.delete(key);
    }
  }
  function save() {
    for (const book of books) {
      if (!book?.dirty.size) continue;
      // Another tab may have saved since, so only our own changes are replaced.
      const rows = load(book.demo);
      for (const key of book.dirty) {
        rows.delete(key);
        rows.set(key, book.rows.get(key));
      }
      book.dirty.clear();
      trim(rows);
      trim(book.rows);
      write(book.demo ? demoStore : liveStore, JSON.stringify([...rows.values()]));
    }
  }
  return { familiarity, claim, settleAt, customize, save };
}
