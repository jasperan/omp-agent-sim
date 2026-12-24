import { box, line, disc } from './workbench.js';
import { colors } from './workers.js';

const ink = '#221d36', cream = '#fff4d8', gold = '#ffbf56', berry = '#db5367';
export const garments = ['Zip jacket', 'Sailor collar', 'Dungarees', 'Striped knit', 'Kimono', 'Patchwork coat'];
export const accessories = ['Bare ears', 'Cherry bow', 'Leaf sprout', 'Daisy', 'Woolly hat', 'Star clip', 'Detective cap', 'Tiny mushroom'];

// Draw around the chest, with the same pattern on the portrait and walking sheet.
export function clothes(g, a, x, y) {
  const [, , , , , bright, mid, deep] = colors[a.outfit ?? a.look];
  box(g, x - 7, y - 4, 15, 10, mid);
  box(g, x - 6, y + 5, 14, 2, deep);
  switch (a.garment) {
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

