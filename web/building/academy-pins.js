// Small enamel pins for what somebody's record shows. Every pin names the count
// it stands for. Tokens, tool calls and time spent earn nothing. The color is
// that of the work they do most, and one to three studs mark how far it goes.
const store = 'after-hours:pins',
  most = 400;
const ink = '#201c37',
  studs = '#ffe0a6';

// `rows` is a 9 by 9 drawing: # outline, a personal color, b its shade, c cream, g gold.
export const pins = {
  seal: {
    name: 'Proof seal', steps: [3, 10, 30], unit: 'turns whose edits passed their tests', count: (p) => p.proven,
    rows: ['..#####..', '.#aaaaa#.', '#aaaaaca#', '#aaaacca#', '#acaccba#', '#accccba#', '#aaccbaa#', '.#abbba#.', '..#####..'],
  },
  needle: {
    name: 'Mending needle', steps: [3, 10, 30], unit: 'failures the same action later got past', count: (p) => p.recovered,
    rows: ['......###', '.....#cc#', '....#c#c#', '.##.#ccc#', '#aa#ccc#.', '#a#ccc#..', '.#ccc#a#.', '#cc#.#aa#', '##....##.'],
  },
  parcel: {
    name: 'Parcel knot', steps: [3, 10, 30], unit: 'confirmed pushes, pull requests and deployments',
    count: (p) => ['push', 'pr', 'deploy'].reduce((n, a) => n + (p.artifacts[a] ?? 0), 0),
    rows: ['..##.##..', '.#gg#gg#.', '..##g##..', '#########', '#aaagaab#', '#ggggggg#', '#aaagaab#', '#aabgbbb#', '#########'],
  },
  lens: {
    name: 'Reading lens', steps: [3, 10, 30], unit: 'reviews handed in', count: (p) => p.artifacts.review ?? 0,
    rows: ['..####...', '.#aaaa#..', '#acccba#.', '#acccca#.', '#abccca#.', '.#aaaa##.', '..#####g#', '......#gg', '.......##'],
  },
  pencil: {
    name: 'Drafting pencil', steps: [10, 40, 120], unit: 'different files changed', count: (p) => p.files,
    rows: ['......##.', '.....#cc#', '....#gcc#', '...#aag#.', '..#aab#..', '.#aab#...', '#cab#....', '#cc#.....', '###......'],
  },
  compass: {
    name: 'Field compass', steps: [3, 6, 10], unit: 'projects worked in', count: (p) => p.projects.length,
    rows: ['...###...', '..#ggg#..', '.#aaaaa#.', '#aaaacaa#', '#aaacbaa#', '#aacbaaa#', '#aabaaaa#', '.#aaaaa#.', '..#####..'],
  },
  rings: {
    name: 'Linked rings', steps: [3, 8, 20], unit: 'colleagues they led, wrote to or shared files with', count: (p) => p.colleagues.size,
    rows: ['.........', '.####.##.', '#gggg#aa#', '#g##ga#a#', '#g#.ga#a#', '#g##ga#a#', '#gggg#aa#', '.####.##.', '.........'],
  },
  lantern: {
    name: 'Long lantern', steps: [5, 20, 60], unit: 'days with recorded work', count: (p) => p.days,
    rows: ['...###...', '..#...#..', '.#######.', '.#aaaaa#.', '.#agcga#.', '.#gcccg#.', '.#agcga#.', '.#abbba#.', '.#######.'],
  },
  laurel: {
    name: 'Arena laurel', steps: [3, 10, 25], unit: 'arena runs passed', count: (p) => p.arena ?? 0,
    rows: ['.##...##.', '#aa#.#aa#', '#ab#.#ba#', '.#aa#aa#.', '#ab#g#ba#', '#aa#g#aa#', '.#aa#aa#.', '..#aaa#..', '...###...'],
  },
};
export const tierOf = ({ steps }, n) => steps.filter((step) => n >= step).length;

const shades = new Map();
function shade(color) {
  let dark = shades.get(color);
  if (!dark) {
    const n = parseInt(color.slice(1), 16);
    dark = '#' + [16, 8, 0].map((s) => Math.round(((n >> s) & 255) * 0.62).toString(16).padStart(2, '0')).join('');
    shades.set(color, dark);
  }
  return dark;
}
// Centered on x, y. `blank` draws the shape of a pin nobody has earned yet.
export function paintPin(g, { kind, tier, color }, x, y, blank = false) {
  const paint = blank ? { '#': '#514a78', a: '#2f2a4a', b: '#2f2a4a', c: '#48416d', g: '#48416d' }
    : { '#': ink, a: color, b: shade(color), c: '#fff4d8', g: '#ffbf56' };
  pins[kind].rows.forEach((row, j) => {
    for (let i = 0; i < 9; i++) {
      if (row[i] === '.') continue;
      g.fillStyle = paint[row[i]];
      g.fillRect(x - 4 + i, y - 4 + j, 1, 1);
    }
  });
  if (blank) return;
  g.fillStyle = ink;
  g.fillRect(x - tier, y + 5, 2 * tier + 1, 3);
  g.fillStyle = studs;
  for (let i = 0; i < tier; i++) g.fillRect(x - tier + 1 + 2 * i, y + 6, 1, 1);
}
// On somebody's head, from the centre of the face like accessory() in clothes.js.
export const drawPin = (g, pin, x, y) => paintPin(g, pin, x + 11, y - 10);

// Session -> the pin it wears in the live office. Filled once at startup, so that
// drawing never touches storage.
const worn = new Map();
const valid = (pin) =>
  Object.hasOwn(pins, pin?.kind) && Number.isInteger(pin.tier) && pin.tier >= 1 && pin.tier <= 3 && /^#[0-9a-f]{6}$/.test(pin.color);
export function loadPins(storage) {
  worn.clear();
  try {
    for (const [id, pin] of Object.entries(JSON.parse(storage[store] ?? '{}')))
      if (valid(pin)) worn.set(id, { kind: pin.kind, tier: pin.tier, color: pin.color });
  } catch {
    /* Without readable storage nobody wears a pin yet. */
  }
}
export const pinOf = (id) => worn.get(id);
// Puts a pin on all of a regular's sessions, or takes it off. Live office only.
export function wearPin(ids, pin, storage) {
  for (const id of ids) {
    worn.delete(id);
    if (pin) worn.set(id, pin);
  }
  for (const id of worn.keys()) {
    if (worn.size <= most) break;
    worn.delete(id);
  }
  try {
    storage[store] = JSON.stringify(Object.fromEntries(worn));
  } catch {
    /* Worn until the page closes. */
  }
}
