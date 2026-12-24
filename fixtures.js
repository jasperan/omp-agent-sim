import { box, disc, line, slab, stripe } from './workbench.js';

const ink = '#211e38', brass = '#ffc272', ivory = '#fff3cd', mint = '#85facd', coral = '#ff8271';

// A walnut-framed enamel board, and a little receipt printer on the library.
// Coordinates here are in room pixels, including the hit regions.
export function fixtureAt(x, y) {
  if (x >= 398 && x <= 482 && y - (x - 398) / 2 >= 52 && y - (x - 398) / 2 <= 104) return 'notes';
  if (x >= 580 && x <= 633 && y - (x - 580) / 2 >= 137 && y - (x - 580) / 2 <= 194) return 'tests';
}

export function fixtures(g, board) {
  const face = (x, y, w, h, color) => stripe(g, 398 + x, 52 + y + (x >> 1), w, h, color);
  face(1, 4, 83, 49, '#261a3c66');
  face(0, 0, 82, 50, ink);
  face(1, 1, 80, 48, '#af5c42');
  face(2, 1, 79, 2, brass);
  face(3, 4, 76, 42, '#8aafb2');
  face(4, 6, 74, 39, '#cfe1ce');
  face(5, 6, 5, 39, '#e1ebd6');
  face(3, 47, 76, 2, brass);
  face(58, 44, 13, 3, ink);
  face(59, 44, 9, 2, '#4bac94');
  face(43, 45, 10, 2, '#ca5252');
  for (let i = 0; i < board.pins.length; i++) {
    const status = board.pins[i], x = 8 + (i % 5) * 14, y = 10 + Math.floor(i / 5) * 16;
    face(x + 1, y + 2, 11, 12, '#7b8b85');
    face(x, y, 11, 12, status === 'done' ? '#7ddcb4' : status === 'active' ? '#ff9d79' : '#ffe08a');
    face(x + 4, y - 1, 3, 3, '#784153');
    face(x + 4, y - 1, 2, 1, ivory);
    if (status === 'done') {
      face(x + 2, y + 6, 2, 2, '#28615c');
      face(x + 4, y + 8, 2, 2, '#28615c');
      face(x + 6, y + 5, 2, 3, '#28615c');
      face(x + 8, y + 3, 1, 2, '#28615c');
    } else {
      face(x + 2, y + 5, 7, 1, '#83534f');
      face(x + 2, y + 8, 4, 1, '#996756');
    }
  }
  // Cream plastic casing, raised vents and a smoked glass face.
  slab(g, 594, 139, 38, 13, 33, ink, ink, ink);
  slab(g, 594, 140, 37, 12, 31, ivory, '#e7ac72', '#935155');
  for (let i = 0; i < 6; i++) line(g, 596 + 3 * i, 144 + Math.floor(i * 1.5), 591 + 3 * i, 146 + Math.floor(i * 1.5), 1, '#b57558');
  stripe(g, 584, 150, 28, 23, ink);
  stripe(g, 586, 152, 24, 19, '#184259');
  stripe(g, 587, 153, 22, 3, '#255668');
  for (let i = 0; i < 3; i++) box(g, 614, 167 + i * 4, 3, 2, ink);
  stripe(g, 587, 175, 16, 2, ink);
  const result = board.runs[0]?.report.outcome;
  if (result === 'passed') {
    line(g, 591, 162, 596, 170, 3, mint);
    line(g, 596, 170, 605, 164, 3, mint);
  } else if (result === 'failed') {
    line(g, 593, 159, 603, 174, 3, coral);
    line(g, 593, 169, 603, 164, 3, coral);
  } else stripe(g, 593, 163, 10, 2, '#7ba4ab');
  box(g, 614, 182, 3, 3, !result ? '#794653' : result === 'passed' ? mint : coral);
}

export function beacon(g, x, y, t) {
  const bright = Math.sin(t * 3) > 0;
  disc(g, x, y, bright ? 20 : 16, bright ? 18 : 14, '#ffb02438');
  disc(g, x, y, 12, 11, '#ffb62455');
  line(g, x, y, x, y + 14, 3, ink);
  disc(g, x, y, 7, 8, ink);
  disc(g, x, y, 6, 7, bright ? '#ffe585' : '#ffae32');
  box(g, x - 1, y - 5, 3, 6, ink);
  box(g, x - 1, y + 3, 3, 2, ink);
  box(g, x - 8, y + 7, 17, 3, ink);
  box(g, x - 6, y + 7, 13, 1, brass);
  if (bright) for (const dir of [-1, 1]) line(g, x + dir * 9, y - 6, x + dir * 12, y - 9, 2, ivory);
}

export function envelope(g, x, y) {
  box(g, x - 11, y - 7, 23, 16, ink);
  box(g, x - 10, y - 6, 21, 14, '#ffce88');
  box(g, x - 10, y - 6, 21, 3, ivory);
  for (const dir of [-1, 1]) {
    line(g, x + dir * 9, y + 6, x, y - 1, 1, '#b56854');
    line(g, x + dir * 9, y - 4, x, y + 2, 3, ivory);
    line(g, x + dir * 9, y - 2, x, y + 4, 1, '#b56854');
  }
  disc(g, x, y + 2, 3, 3, '#ab3946');
  disc(g, x, y + 1, 2, 2, coral);
  box(g, x - 1, y, 2, 1, ivory);
}
