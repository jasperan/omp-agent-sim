// What a regular wears beyond the traits in profiles.js, kept in this browser under
// the same project and name. Nothing about a session is stored or put in a code.
import { animals } from './names.js';

// Every choice is an index and 0 is always the look they came with. The order is
// saved and shared: append, never reorder.
export const extras = {
  layer: { label: 'Seasonal layer', names: ['None', 'Striped scarf', 'Raincoat', 'Summer shirt', 'Leaf shawl', 'Follow the season'] },
  bag: { label: 'Bag', names: ['No bag', 'Canvas tote', 'Satchel', 'Backpack'] },
  headphones: { label: 'Headphones', names: ['Usual', 'None', 'Studio cans', 'Retro foam', 'Cat ears', 'Earbuds'] },
  glasses: { label: 'Glasses', names: ['Usual', 'None', 'Round', 'Square', 'Cat-eye', 'Half-moon', 'Shades'] },
  badge: { label: 'Badge', names: ['No badge', 'Name badge', 'Lanyard', 'Enamel moon'] },
  patch: { label: 'Embroidered patch', names: ['No patch', 'Moon', 'Star', 'Heart', 'Leaf', 'Ladybird', 'Prompt'] },
  mug: { label: 'Coffee mug', names: ['Office mug', 'Coral', 'Honey stripe', 'Jade', 'Lilac check', 'Midnight moon'] },
  plant: { label: 'Desk plant', names: ['No plant', 'Succulent', 'Ivy', 'Bonsai', 'Fern', 'Cactus'] },
  chair: { label: 'Chair', names: ['Office chair', 'Mesh', 'Velvet', 'Wooden', 'Racer'] },
  special: {
    label: 'Commemorative',
    names: ['Everyday clothes', 'Varsity jacket', 'Constellation coat', 'Green-check cardigan', 'Shipping-day parka', 'Full-house blazer', 'Moonlight tuxedo'],
  },
};
const fields = Object.keys(extras);

// Earned from the office's recorded history, in the order of `extras.special`.
export const milestones = [
  null,
  { need: '5 visits', met: (s) => s.visits >= 5 },
  { need: '10 visits', met: (s) => s.visits >= 10 },
  { need: '25 project test passes', met: (s) => s.passed >= 25 },
  { need: '25 finished in the project', met: (s) => s.completed >= 25 },
  { need: 'a project crew of 6 at once', met: (s) => s.peak >= 6 },
  { need: '30 project days', met: (s) => s.days >= 30 },
];

// Starter sets change only what they name.
export const starters = [
  { name: 'Rainy commute', traits: { outfit: 8 }, extras: { layer: 2, bag: 3 } },
  { name: 'Summer Friday', traits: { outfit: 4 }, extras: { layer: 3, bag: 1, glasses: 6 } },
  { name: 'Winter shift', traits: { garment: 3, accessory: 4 }, extras: { layer: 1, mug: 1 } },
  { name: 'Deep focus', traits: { garment: 0 }, extras: { layer: 0, headphones: 2, plant: 3, chair: 1 } },
];

const liveStore = 'after-hours:outfits',
  demoStore = 'after-hours:demo-outfits',
  rowLimit = 400,
  teamLimit = 100,
  presetLimit = 6;

const within = (n, end) => Number.isInteger(n) && n >= 0 && n < end;
const isDemo = (id) => id.startsWith('demo-');
const plain = Object.freeze(Object.fromEntries(fields.map((field) => [field, 0])));

// Codes carry appearance only: no name, project, desk or habits.
const base = { look: animals.length, outfit: animals.length, garment: 6, accessory: 8, decor: 6 };
const coded = [
  ...Object.entries(base),
  ...['layer', 'bag', 'headphones', 'glasses', 'badge', 'patch', 'mug', 'plant', 'chair', 'special'].map((field) => [
    field,
    extras[field].names.length,
  ]),
];
// Weighted, so that a wrong character and two swapped ones both show.
const checksum = (values) => values.reduce((sum, n, i) => sum + (i + 1) * n, 0) % 31;
export function encode(look) {
  const values = coded.map(([trait]) => look[trait] ?? 0);
  const text = [...values, checksum(values)].map((n) => n.toString(36)).join('').toUpperCase();
  return `AH1-${text.match(/.{4}/g).join('-')}`;
}
// The traits for profiles.js and the extras, or null for anything but a whole code.
export function decode(text) {
  const found = /^AH1([0-9A-Z]{16})$/.exec(text.toUpperCase().replace(/[\s-]/g, ''));
  if (!found) return null;
  const values = [...found[1]].map((c) => parseInt(c, 36)),
    check = values.pop();
  if (check !== checksum(values) || !values.every((n, i) => within(n, coded[i][1]))) return null;
  const look = { traits: {}, extras: {} };
  coded.forEach(([trait], i) => (look[trait in base ? 'traits' : 'extras'][trait] = values[i]));
  return look;
}

function restore(row) {
  const kept = { key: row.key, earned: within(row.earned, 1 << milestones.length) ? row.earned : 0, casual: row.casual === true };
  for (const field of fields) kept[field] = within(row[field], extras[field].names.length) ? row[field] : 0;
  return kept;
}
function load(demo) {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(demo ? demoStore : liveStore));
  } catch {
    /* Without readable storage the closet starts empty. */
  }
  const list = (value) => (Array.isArray(value) ? value : []);
  const book = { rows: new Map(), teams: new Map(), presets: [], unsaved: false };
  for (const row of list(saved?.rows)) if (typeof row?.key === 'string') book.rows.set(row.key, restore(row));
  for (const team of list(saved?.teams)) {
    if (typeof team?.project !== 'string' || !within(team.outfit, base.outfit) || !within(team.garment, base.garment)) continue;
    const { project, outfit, garment } = team;
    book.teams.set(project, { project, outfit, garment, patch: within(team.patch, extras.patch.names.length) ? team.patch : 0 });
  }
  book.presets = list(saved?.presets).filter((code) => typeof code === 'string' && decode(code)).slice(0, presetLimit);
  return book;
}
const books = [];
const bookOf = (id) => (books[Number(isDemo(id))] ??= load(isDemo(id)));
function trim(map, limit) {
  for (const key of map.keys()) {
    if (map.size <= limit) return;
    map.delete(key);
  }
}
// Another tab may have saved since, so every change starts from what is stored,
// unless storage refused our last one. Then this page's copy is all there is.
function change(id, edit) {
  const demo = isDemo(id),
    mine = books[Number(demo)],
    book = mine?.unsaved ? mine : load(demo);
  edit(book);
  trim(book.rows, rowLimit);
  trim(book.teams, teamLimit);
  const { rows, teams, presets } = book;
  try {
    localStorage.setItem(demo ? demoStore : liveStore, JSON.stringify({ rows: [...rows.values()], teams: [...teams.values()], presets }));
    book.unsaved = false;
  } catch {
    book.unsaved = true;
  }
  books[Number(demo)] = book;
}
function edit(id, key, patch) {
  change(id, ({ rows }) => {
    const row = { ...(rows.get(key) ?? restore({ key })), ...patch };
    // The latest to change are the last to be forgotten.
    rows.delete(key);
    rows.set(key, row);
  });
}

// Which regular each session on screen is. Never saved.
const regulars = new Map();
const teamOf = (key) => JSON.parse(key)[0];
function worn(id, key) {
  const { rows, teams } = bookOf(id),
    row = rows.get(key),
    team = teams.get(teamOf(key)),
    uniform = row?.casual ? undefined : team;
  const lookExtras = { ...plain };
  if (row) for (const field of fields) lookExtras[field] = row[field];
  if (uniform) {
    lookExtras.special = 0;
    if (uniform.patch) lookExtras.patch = uniform.patch;
  }
  return { uniform, lookExtras };
}
// What an actor wears, given a profile from profiles.js. A replay may show it but
// never decides who a session is.
export function attire(profile, replay = false) {
  const { id, key, outfit, garment } = profile;
  if (!replay) regulars.set(id, key);
  const { uniform, lookExtras } = worn(id, key);
  return { outfit: uniform?.outfit ?? outfit, garment: uniform?.garment ?? garment, lookExtras };
}
export function extrasFor(id) {
  const key = regulars.get(id);
  return key ? worn(id, key).lookExtras : plain;
}

// Someone's own closet, uniform aside, or null for those who are not in the office.
export function closet(id) {
  const key = regulars.get(id);
  if (!key) return null;
  const { rows, teams, presets } = bookOf(id),
    row = rows.get(key);
  return {
    extras: row ? Object.fromEntries(fields.map((field) => [field, row[field]])) : plain,
    earned: row?.earned ?? 0,
    casual: row?.casual ?? false,
    uniform: teams.get(teamOf(key)),
    presets,
  };
}
// Puts on the valid extras in `patch`. False if a commemorative outfit was left
// out because this regular has not earned it.
export function wear(id, patch) {
  const key = regulars.get(id);
  if (!key) return false;
  const accepted = {};
  for (const field of fields) if (within(patch[field], extras[field].names.length)) accepted[field] = patch[field];
  const locked = accepted.special > 0 && !(closet(id).earned & (1 << accepted.special));
  if (locked) accepted.special = 0;
  if (Object.keys(accepted).length) edit(id, key, accepted);
  return !locked;
}
export function goCasual(id, casual) {
  const key = regulars.get(id);
  if (key) edit(id, key, { casual });
}
// Dresses everyone on this regular's project alike, or with null no longer.
export function setUniform(id, uniform) {
  const key = regulars.get(id);
  if (!key) return;
  const project = teamOf(key);
  change(id, ({ teams }) => {
    teams.delete(project);
    if (uniform) teams.set(project, { project, outfit: uniform.outfit, garment: uniform.garment, patch: uniform.patch });
  });
}
export function keepPreset(id, code) {
  change(id, (book) => (book.presets = [code, ...book.presets.filter((other) => other !== code)].slice(0, presetLimit)));
}
export function dropPreset(id, code) {
  change(id, (book) => (book.presets = book.presets.filter((other) => other !== code)));
}

const own = (object, key) => (object && Object.hasOwn(object, key) ? object[key] : undefined);
// Compares the recorded history with the milestones. Returns the outfits it just
// unlocked; those stay unlocked when old records are trimmed.
export function earn(id, memory) {
  const key = regulars.get(id);
  if (!key) return [];
  const [project, name] = JSON.parse(key),
    stats = own(memory, project);
  if (!stats) return [];
  const { passed = 0, completed = 0, peak = 0 } = stats,
    tally = { passed, completed, peak, visits: own(stats.visits, name) ?? 0, days: stats.days?.length ?? 0 },
    before = closet(id).earned;
  const fresh = milestones.flatMap((m, i) => (m?.met(tally) && !(before & (1 << i)) ? [i] : []));
  if (fresh.length) edit(id, key, { earned: fresh.reduce((bits, i) => bits | (1 << i), before) });
  return fresh;
}

const layers = { winter: 1, spring: 2, summer: 3, autumn: 4 };
let seasonal = Object.values(layers)[Math.floor(((new Date().getMonth() + 1) % 12) / 3)];
// The office season, which may be chosen by hand.
export function setSeason(season) {
  seasonal = layers[season];
}
export const layerOf = (worn) => (worn?.layer === 5 ? seasonal : worn?.layer);
