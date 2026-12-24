// Remembers who works in the live office, so they are still here after a reload.
// Only who they are and when they were last seen is saved, never what they did.
// `at` moves with every event. On its own it is saved only this often.
const refresh = 60_000,
  latestDate = 8.64e15;
const roles = new Set(['lead', 'agent', 'scout', 'reviewer', 'coder']);
const ended = new Set(['finished', 'stopped']);
const fields = ['name', 'project', 'role', 'parent', 'state'];

const isId = (value) => typeof value === 'string' && /^[0-9a-f]{16}$/.test(value);
const isName = (value) => typeof value === 'string' && value.length > 0 && value.length <= 255;

// Copies the saved fields one by one, so nothing else can slip into storage.
function entry(w, state) {
  if (!w || !isId(w.id) || !isName(w.name) || !isName(w.project) || !roles.has(w.role)) return;
  if (w.parent !== null && (!isId(w.parent) || w.parent === w.id)) return;
  if (!Number.isSafeInteger(w.at) || w.at <= 0 || w.at > latestDate) return;
  return { id: w.id, name: w.name, project: w.project, role: w.role, parent: w.parent, at: w.at, state };
}

// A shared link carries its access key in the path, so only a digest is stored.
// crypto.subtle is asynchronous and missing on plain HTTP; this is 64-bit FNV-1a.
function digest(text) {
  let n = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(text)) n = BigInt.asUintN(64, (n ^ BigInt(byte)) * 0x100000001b3n);
  return n.toString(16).padStart(16, '0');
}

function load(store) {
  const rows = new Map();
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(store));
  } catch {
    return rows;
  }
  if (!Array.isArray(saved)) return rows;
  for (const w of saved) {
    const row = entry(w, w?.state);
    if (row && (row.state === 'quiet' || ended.has(row.state))) rows.set(row.id, row);
  }
  return rows;
}

export function createResidence() {
  const store = `after-hours:residents:${digest(location.pathname.replace(/[^/]*$/, ''))}`;
  // `rows` is what this page has saved, `present` the latest real workers.
  const rows = load(store);
  let present = new Map(),
    refused = false;

  // Another tab may have saved since. What storage refused lasts until the page closes.
  function current() {
    const all = load(store);
    if (refused) for (const row of rows.values()) all.set(row.id, row);
    return all;
  }
  function save(changes) {
    const all = current();
    for (const row of changes) {
      rows.set(row.id, row);
      all.set(row.id, row);
    }
    try {
      localStorage.setItem(store, JSON.stringify([...all.values()]));
      refused = false;
    } catch {
      refused = true;
    }
  }

  // The real workers, untouched, then everyone else who has worked here.
  function restore(workers) {
    const here = new Set(workers.map((w) => w.id));
    const absent = [...current().values()].filter((row) => !here.has(row.id)).sort((a, b) => b.at - a.at);
    return [...workers, ...absent.map((row) => ({ ...row, absent: true, events: [] }))];
  }

  // Takes real live workers only: no demo, replay or restored ones.
  function remember(workers) {
    const next = new Map(),
      changes = [];
    for (const w of workers) {
      const row = entry(w, ended.has(w.state) ? w.state : 'quiet');
      if (!row) continue;
      next.set(row.id, row);
      const old = rows.get(row.id);
      if (!old || fields.some((key) => old[key] !== row[key]) || row.at - old.at >= refresh) changes.push(row);
    }
    // Someone who just left gets their exact last time.
    for (const [id, row] of present) if (!next.has(id) && rows.get(id).at !== row.at) changes.push(row);
    present = next;
    if (changes.length) save(changes);
  }

  return { restore, remember };
}
