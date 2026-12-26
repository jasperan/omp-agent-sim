import { box, line, disc } from '../scene/workbench.js';
import { colors } from './workers.js';
import { layerOf } from './outfits.js';

const ink = '#221d36', cream = '#fff4d8', gold = '#ffbf56', berry = '#db5367', jade = '#4fbf9f', steel = '#8fa9c4';
export const garments = ['Zip jacket', 'Sailor collar', 'Dungarees', 'Striped knit', 'Kimono', 'Patchwork coat'];
export const accessories = ['Bare ears', 'Cherry bow', 'Leaf sprout', 'Daisy', 'Woolly hat', 'Star clip', 'Detective cap', 'Tiny mushroom'];

// Draw around the chest, with the same pattern on the portrait and walking sheet.
export function clothes(g, a, x, y) {
  const dye = colors[a.outfit ?? a.look],
    [, , , , , , mid, deep] = dye,
    extra = a.lookExtras;
  box(g, x - 7, y - 4, 15, 10, mid);
  box(g, x - 6, y + 5, 14, 2, deep);
  if (extra?.special) commemorative(g, extra.special, x, y, dye);
  else garment(g, a.garment, x, y, dye);
  if (!extra) return;
  layer(g, layerOf(extra), x, y, dye);
  patch(g, extra.patch, x - 4, y + 1);
  badge(g, extra.badge, x, y);
  if (!extra.bag) return;
  // At a desk it hangs from the chair instead.
  if (a.walk) carried(g, extra.bag, x, y);
  else if (a.seat >= 6) bag(g, extra.bag, x - 20, y - 5);
}

// The body stays in the fabric color wherever a sleeve meets it.
function garment(g, kind, x, y, [, , , , , bright, mid, deep]) {
  switch (kind) {
    case 1:
      for (const d of [-1, 1]) {
        line(g, x + d * 7, y - 4, x, y + 1, 4, cream);
        line(g, x + d * 7, y - 3, x, y + 2, 1, deep);
      }
      box(g, x - 1, y + 1, 3, 5, berry);
      break;
    case 2:
      box(g, x - 7, y, 15, 7, '#32496b');
      for (const d of [-1, 1]) {
        box(g, x + 5 * d - 2, y - 5, 4, 9, '#496f94');
        box(g, x + 5 * d - 1, y - 1, 2, 2, gold);
      }
      box(g, x - 3, y + 2, 7, 3, '#5784af');
      break;
    case 3:
      for (let i = -4; i < 6; i += 4) box(g, x - 7, y + i, 15, 2, cream);
      break;
    case 4:
      line(g, x - 6, y - 5, x + 3, y + 3, 3, cream);
      line(g, x + 6, y - 5, x - 3, y + 3, 3, deep);
      box(g, x - 8, y + 2, 17, 4, gold);
      box(g, x - 2, y + 3, 4, 2, berry);
      break;
    case 5:
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++)
        box(g, x - 7 + i * 5, y - 4 + j * 5, 5, 5, [bright, '#e07861', deep, mid][i + j]);
      box(g, x - 1, y - 4, 2, 11, cream);
      break;
    default:
      box(g, x, y - 5, 2, 11, bright);
      box(g, x - 1, y - 3, 4, 2, cream);
      box(g, x + 3, y + 1, 4, 3, deep);
  }
}

function commemorative(g, kind, x, y, [, , , , , bright, , deep]) {
  if (kind === 1) {
    // Varsity jacket: ribbed hem, snaps and a chenille letter.
    box(g, x, y - 5, 1, 11, cream);
    for (const v of [-3, 0, 3]) box(g, x + 2, y + v, 1, 1, gold);
    box(g, x - 7, y + 4, 15, 1, cream);
    box(g, x - 7, y + 6, 15, 1, cream);
    box(g, x - 6, y - 3, 5, 6, cream);
    line(g, x - 5, y + 1, x - 4, y - 2, 1, berry);
    line(g, x - 2, y + 1, x - 3, y - 2, 1, berry);
    box(g, x - 4, y, 2, 1, berry);
  } else if (kind === 2) {
    // Constellation coat.
    box(g, x - 7, y - 5, 15, 12, '#2b2856');
    line(g, x - 5, y - 2, x - 1, y + 1, 1, '#6d68a8');
    line(g, x - 1, y + 1, x + 4, y - 2, 1, '#6d68a8');
    line(g, x + 4, y - 2, x + 5, y + 3, 1, '#6d68a8');
    for (const [u, v] of [[-5, -2], [-1, 1], [4, -2], [5, 3], [-4, 4]]) box(g, x + u, y + v, 2, 2, v === 1 ? cream : gold);
    box(g, x - 7, y + 6, 15, 1, gold);
  } else if (kind === 3) {
    // Cardigan with a knitted check mark.
    line(g, x - 6, y - 5, x, y + 1, 2, cream);
    line(g, x + 6, y - 5, x, y + 1, 2, cream);
    box(g, x, y + 1, 1, 6, cream);
    box(g, x - 6, y, 6, 6, deep);
    line(g, x - 5, y + 3, x - 4, y + 4, 1, '#8ff0c4');
    line(g, x - 4, y + 4, x - 1, y + 1, 1, '#8ff0c4');
    for (const v of [3, 5]) box(g, x + 2, y + v, 1, 1, gold);
  } else if (kind === 4) {
    // Shipping parka: reflective bands and a parcel label.
    box(g, x - 7, y - 1, 15, 3, '#ff8a4c');
    box(g, x - 7, y, 15, 1, cream);
    box(g, x, y - 5, 2, 12, deep);
    box(g, x + 3, y + 3, 4, 3, cream);
    box(g, x + 4, y + 4, 2, 1, ink);
  } else if (kind === 5) {
    // Blazer with a bow tie and pocket square.
    for (let i = 0; i < 6; i++) box(g, x - 3 + (i >> 1), y - 5 + i, 7 - 2 * (i >> 1), 1, cream);
    line(g, x - 5, y - 5, x, y + 2, 2, bright);
    line(g, x + 5, y - 5, x, y + 2, 2, bright);
    box(g, x - 3, y - 4, 3, 3, berry);
    box(g, x + 1, y - 4, 3, 3, berry);
    box(g, x, y - 3, 1, 1, gold);
    box(g, x + 4, y + 1, 3, 1, cream);
    box(g, x, y + 4, 1, 1, gold);
  } else {
    // Midnight tuxedo with a moon on the lapel.
    box(g, x - 7, y - 5, 15, 12, '#2a2745');
    for (let i = 0; i < 8; i++) box(g, x - 3 + (i >> 1), y - 5 + i, 7 - 2 * (i >> 1), 1, cream);
    line(g, x - 5, y - 5, x - 1, y + 3, 1, '#686293');
    line(g, x + 5, y - 5, x + 1, y + 3, 1, '#686293');
    box(g, x - 2, y - 4, 5, 2, '#686293');
    box(g, x - 6, y - 1, 2, 3, gold);
    box(g, x - 5, y - 1, 1, 1, '#2a2745');
  }
}

function layer(g, kind, x, y, [, , , , , bright, mid, deep]) {
  if (kind === 1) {
    // A knitted scarf with one loose, fringed end.
    box(g, x - 8, y - 6, 17, 5, ink);
    box(g, x + 2, y - 2, 6, 10, ink);
    box(g, x - 7, y - 5, 15, 3, berry);
    box(g, x + 3, y - 2, 4, 8, berry);
    for (const u of [-5, -1, 3]) box(g, x + u, y - 5, 2, 3, cream);
    for (const v of [0, 4]) box(g, x + 3, y + v, 4, 1, cream);
    for (const u of [3, 5]) box(g, x + u, y + 6, 1, 1, cream);
  } else if (kind === 2) {
    // Raincoat in the fabric color: hood, storm flap, toggles and wet shine.
    box(g, x - 7, y - 5, 15, 13, mid);
    box(g, x - 7, y + 7, 15, 1, deep);
    box(g, x - 6, y - 6, 13, 3, bright);
    box(g, x - 3, y - 5, 7, 2, deep);
    box(g, x, y - 3, 3, 10, bright);
    box(g, x + 3, y - 3, 1, 10, deep);
    for (const v of [-1, 3]) {
      box(g, x - 1, y + v, 5, 1, ink);
      box(g, x + 1, y + v, 1, 1, gold);
    }
    box(g, x - 6, y - 1, 1, 5, '#ffffffa0');
    box(g, x - 4, y + 3, 1, 2, '#c9f4ff');
    box(g, x + 6, y, 1, 2, '#c9f4ff');
  } else if (kind === 3) {
    // Open collar and printed palm leaves.
    box(g, x - 7, y - 4, 15, 11, bright);
    for (const [u, v] of [[-5, -2], [4, -1], [-3, 4], [5, 4]]) {
      box(g, x + u - 1, y + v, 3, 1, jade);
      box(g, x + u, y + v - 1, 1, 3, '#24806f');
    }
    for (const [u, v] of [[-6, 2], [3, 2], [6, -3]]) box(g, x + u, y + v, 2, 2, berry);
    box(g, x, y - 1, 1, 8, deep);
    for (const d of [-1, 1]) line(g, x + 4 * d, y - 5, x + d, y - 2, 2, cream);
  } else if (kind === 4) {
    // A plaid shawl, pinned with an oak leaf.
    for (let i = 0; i < 8; i++) {
      const half = 8 - i;
      box(g, x - half, y - 5 + i, 2 * half + 1, 1, i % 3 === 1 ? '#ffcf83' : '#c9683f');
    }
    for (const u of [-5, 0, 5]) box(g, x + u, y - 5, 1, 8 - Math.abs(u), '#7f3b3f');
    box(g, x - 1, y - 3, 3, 3, gold);
    box(g, x, y - 4, 1, 5, '#fff0bd');
  }
}

const stitched = {
  1: ['#34406f', gold, ['.##', '#..', '.##']],
  2: ['#6c4a96', gold, ['.#.', '###', '#.#']],
  3: [cream, berry, ['#.#', '###', '.#.']],
  4: [cream, '#2f8d6b', ['.##', '###', '#..']],
  5: ['#8fd3a8', berry, ['.#.', '###', '#.#']],
  6: [ink, '#86f0cb', ['#..', '.#.', '#.#']],
};
function patch(g, kind, x, y) {
  if (!kind) return;
  const [cloth, thread, rows] = stitched[kind];
  box(g, x - 3, y - 3, 7, 7, ink);
  box(g, x - 2, y - 2, 5, 5, cloth);
  rows.forEach((row, v) => {
    for (let u = 0; u < 3; u++) if (row[u] === '#') box(g, x - 1 + u, y - 1 + v, 1, 1, thread);
  });
}
function badge(g, kind, x, y) {
  if (kind === 1) {
    box(g, x + 1, y - 2, 7, 5, ink);
    box(g, x + 2, y - 1, 5, 3, cream);
    box(g, x + 2, y - 1, 5, 1, berry);
    box(g, x + 3, y + 1, 3, 1, ink);
  } else if (kind === 2) {
    line(g, x - 4, y - 5, x + 2, y + 1, 1, jade);
    line(g, x + 7, y - 5, x + 3, y + 1, 1, jade);
    box(g, x, y + 1, 6, 7, ink);
    box(g, x + 1, y + 2, 4, 5, cream);
    box(g, x + 2, y + 3, 2, 2, steel);
  } else if (kind === 3) {
    disc(g, x + 4, y - 1, 3, 3, ink);
    box(g, x + 3, y - 3, 3, 1, gold);
    box(g, x + 2, y - 2, 2, 3, gold);
    box(g, x + 3, y + 1, 3, 1, gold);
  }
}

// x,y is the top centre of the bag, about 13 wide and 14 high.
export function bag(g, kind, x, y) {
  if (kind === 1) {
    box(g, x - 3, y, 7, 5, ink);
    box(g, x - 2, y + 1, 5, 4, '#a7795a');
    box(g, x - 6, y + 4, 13, 10, ink);
    box(g, x - 5, y + 5, 11, 8, cream);
    box(g, x - 5, y + 11, 11, 2, '#dcc5a5');
    box(g, x - 1, y + 7, 3, 3, berry);
    box(g, x, y + 6, 1, 5, berry);
  } else if (kind === 2) {
    box(g, x - 6, y + 2, 13, 11, ink);
    box(g, x - 5, y + 3, 11, 9, '#a5603e');
    box(g, x - 5, y + 3, 11, 5, '#cc8250');
    box(g, x - 5, y + 3, 11, 1, '#efb277');
    for (const u of [-3, 3]) {
      box(g, x + u, y + 5, 1, 5, '#693d35');
      box(g, x + u, y + 8, 1, 2, gold);
    }
  } else if (kind === 3) {
    box(g, x - 2, y, 5, 3, ink);
    box(g, x - 5, y + 1, 11, 13, ink);
    box(g, x - 6, y + 3, 13, 10, ink);
    box(g, x - 5, y + 3, 11, 9, '#4c6f96');
    box(g, x - 4, y + 2, 9, 3, steel);
    box(g, x - 4, y + 7, 9, 5, '#385579');
    box(g, x - 4, y + 7, 9, 1, gold);
    box(g, x + 2, y + 9, 2, 2, jade);
  }
}
function carried(g, kind, x, y) {
  if (kind === 3) {
    bag(g, kind, x - 14, y - 9);
    line(g, x - 5, y - 5, x - 6, y + 3, 2, '#385579');
    line(g, x + 6, y - 5, x + 6, y + 3, 2, '#385579');
    return;
  }
  const strap = kind === 1 ? '#a7795a' : '#693d35';
  line(g, kind === 1 ? x - 6 : x + 6, y - 6, x - 9, y + 2, 2, strap);
  bag(g, kind, x - 10, y);
}

// Chosen glasses and headphones, from the centre of the face like accessory().
// `odd` is the habit of the moment: one lifts the glasses, one an ear cup.
export function faceware(g, a, x, y, odd) {
  const extra = a.lookExtras;
  if (!extra) return;
  headphones(g, extra.headphones, x, y - (odd === 'listen' ? 2 : 0), y);
  // A reviewer's reading specs say what they do.
  if (a.role !== 'reviewer') glasses(g, extra.glasses, x, y - (odd === 'adjust' ? 3 : 2));
}
function headphones(g, kind, x, y, top) {
  if (kind === 5) {
    disc(g, x - 11, y + 2, 2, 2, ink);
    box(g, x - 12, y + 1, 3, 3, cream);
    box(g, x - 11, y + 4, 2, 3, ink);
    box(g, x - 11, y + 4, 1, 2, cream);
    return;
  }
  if (!(kind >= 2)) return;
  const [band, cup, core] = [['#5b6684', '#39405f', berry], ['#c3cede', '#f08a4b', '#ffc18a'], [jade, '#2d8573', '#a7f5da']][kind - 2];
  line(g, x - 12, top - 3, x - 9, top - 11, 3, ink);
  line(g, x - 9, top - 11, x + 6, top - 11, 3, ink);
  line(g, x - 9, top - 11, x + 6, top - 11, 1, band);
  if (kind !== 3) box(g, x - 7, top - 13, 12, 2, band);
  if (kind === 4) for (const u of [-6, 4]) for (let i = 0; i < 5; i++) {
    box(g, x + u - i, top - 18 + i, 2 * i + 1, 1, ink);
    if (i > 1) box(g, x + u - i + 1, top - 18 + i, 2 * i - 1, 1, i > 3 ? '#a7f5da' : jade);
  }
  disc(g, x - 11, y + 2, 5, 6, ink);
  disc(g, x - 11, y + 2, 4, 5, cup);
  disc(g, x - 11, y + 2, 2, 2, core);
  box(g, x - 13, y - 1, 1, 3, cream);
}
function glasses(g, kind, x, y) {
  if (!(kind >= 2)) return;
  const frame = [null, null, '#b9793a', ink, '#c23f6b', gold, ink][kind];
  box(g, x + 4, y + 2, 1, 1, frame);
  for (const u of [x - 5, x + 5]) {
    if (kind === 6) {
      box(g, u, y - 1, 9, 6, ink);
      box(g, u + 1, y + 5, 7, 1, ink);
      box(g, u + 1, y, 7, 4, '#3f4a78');
      line(g, u + 2, y + 2, u + 4, y, 1, '#a9c8ef');
    } else if (kind === 5) {
      box(g, u, y + 3, 1, 3, frame);
      box(g, u + 8, y + 3, 1, 3, frame);
      box(g, u + 1, y + 6, 7, 1, frame);
      box(g, u, y + 3, 9, 1, frame);
    } else {
      const cut = kind === 2 ? 2 : 0;
      box(g, u + cut, y - 1, 9 - 2 * cut, 1, frame);
      box(g, u + cut, y + 6, 9 - 2 * cut, 1, frame);
      for (const d of [0, 8]) box(g, u + d, y - 1 + cut, 1, 8 - 2 * cut, frame);
      if (cut) for (const d of [1, 7]) for (const v of [0, 5]) box(g, u + d, y + v, 1, 1, frame);
      if (kind === 3) box(g, u, y - 2, 9, 1, frame);
      if (kind === 4) {
        const wing = u < x ? u - 1 : u + 8;
        box(g, u, y - 2, 9, 1, frame);
        box(g, wing, y - 3, 2, 2, frame);
        box(g, u + 4, y - 2, 1, 1, gold);
      }
      box(g, u + 2, y, 2, 1, '#fff6e080');
    }
  }
}

// Anchor at the centre of the face rather than at its bounding box. Tall ears
// can poke out past the cap; the centre stays clear for a lead's crown.
export function accessory(g, id, x, y) {
  const a = x - 9, b = y - 9;
  if (id === 1) {
    for (const d of [-1, 1]) {
      disc(g, a + 4 * d, b, 4, 5, ink);
      disc(g, a + 4 * d, b, 3, 4, berry);
      box(g, a + 4 * d - 1, b - 2, 2, 2, '#ffb8ad');
    }
    disc(g, a, b, 2, 2, gold);
  } else if (id === 2) {
    line(g, a + 2, b, a - 1, b - 7, 2, '#217650');
    for (const d of [-1, 1]) {
      disc(g, a - 1 + d * 4, b - 8, 4, 3, ink);
      disc(g, a - 1 + d * 4, b - 8, 3, 2, d > 0 ? '#99db54' : '#40b885');
    }
  } else if (id === 3) {
    for (let i = 0; i < 5; i++) disc(g, a + Math.round(4 * Math.cos(i * 1.257)), b + Math.round(4 * Math.sin(i * 1.257)), 2, 2, cream);
    disc(g, a, b, 2, 2, gold);
  } else if (id === 4 || id === 6) {
    const cap = id === 4 ? '#b54b5a' : '#80513f';
    disc(g, x, b, 13, 7, ink);
    disc(g, x, b, 12, 6, cap);
    for (let i = -8; i < 10; i += 4) box(g, x + i, b - 4, 1, 6, '#ee9f67');
    box(g, x - 13, b + 1, 26, 4, ink);
    box(g, x - 12, b + 1, 24, 3, id === 4 ? cream : '#c18150');
    if (id === 4) disc(g, x - 4, b - 7, 4, 4, cream);
    else box(g, x + 4, b + 4, 14, 2, cap);
  } else if (id === 5) {
    for (const d of [-1, 1]) line(g, a + 4 * d, b + 4, a - 2 * d, b - 2, 3, gold);
    box(g, a - 6, b - 2, 13, 3, gold);
    box(g, a - 1, b - 6, 3, 8, gold);
    box(g, a - 1, b - 2, 2, 2, cream);
  } else if (id === 7) {
    box(g, a - 2, b - 4, 5, 8, ink);
    box(g, a - 1, b - 3, 3, 6, cream);
    disc(g, a, b - 5, 7, 4, ink);
    disc(g, a, b - 5, 6, 3, berry);
    for (const dx of [-4, 0, 3]) box(g, a + dx, b - (dx ? 5 : 8), 2, 2, cream);
  }
}

