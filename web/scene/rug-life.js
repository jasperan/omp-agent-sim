// Furniture on the long front rugs until desks are built there: two low tables, plants and a
// stand with the projects at work. Each piece packs itself away for a desk or people passing.
import { box, disc, line, slab, stripe } from './workbench.js';
import { chair, desks, project } from './campus.js';
import { projectTape } from '../panels/bulletins.js';
import { drawEmblem } from './emblems.js';

const ink = '#201c37',
  oak = '#d98f55',
  bark = '#79424a',
  cream = '#fff2c7',
  moss = '#2f8168',
  leaf = '#5cc48c',
  lime = '#a5e08c';
const { round, sin } = Math;
// Floor units kept free around the chair of a desk, which is half the way to the next one,
// room pixels around someone walking, and seconds to pack up.
const bay = 52,
  berth = 34,
  packing = 0.45;

function cushion(g, x, y, color, light) {
  disc(g, x, y + 1, 13, 6, ink);
  disc(g, x, y, 12, 5, color);
  disc(g, x, y - 2, 11, 4, light);
}
function table(g, books) {
  disc(g, 0, 6, 34, 13, '#2a1c4544');
  cushion(g, -31, 2, '#386278', '#59c5bb');
  cushion(g, 31, 3, '#864665', '#eb8b98');
  for (const [x, y] of [[-20, -2], [20, -2], [0, 8]]) box(g, x - 2, y - 7, 4, 10, ink);
  slab(g, 0, -20, 23, 23, 4, ink, ink, ink);
  slab(g, 0, -20, 22, 22, 2, '#e7a566', '#a5603c', '#8a4c37');
  stripe(g, -13, -10, 14, 1, '#ffd49a');
  if (books) {
    slab(g, -5, -16, 13, 9, 3, ink, cream, '#4f7f8c');
    slab(g, -5, -18, 12, 8, 1, '#5e9fae', cream, '#4f7f8c');
    slab(g, 9, -8, 9, 7, 1, '#ffd05e', cream, '#c98350');
    return;
  }
  // A teapot and two bowls.
  disc(g, -3, -9, 6, 5, ink);
  disc(g, -3, -10, 5, 4, '#4fae98');
  disc(g, -3, -14, 2, 1, '#b9f0d4');
  line(g, 3, -11, 6, -13, 2, '#4fae98');
  for (const [x, y] of [[-12, -4], [9, -3]]) {
    disc(g, x, y, 4, 2, ink);
    disc(g, x, y - 1, 3, 1, cream);
  }
}
function plant(g, t, tall) {
  disc(g, 0, 2, 13, 5, '#2a1c4544');
  const n = tall ? 7 : 5;
  for (let i = 0; i < n; i++) {
    const side = i - (n - 1) / 2,
      tip = round(side * 5 + sin(t * 0.9 + i) * 1.4),
      top = -(tall ? 42 : 27) + round(Math.abs(side) * 5);
    line(g, 0, -12, tip, top, 4, ink);
    line(g, 0, -12, tip, top, 2, i % 2 ? leaf : moss);
    disc(g, tip, top, 4, 3, ink);
    disc(g, tip, top, 3, 2, i % 2 ? lime : leaf);
  }
  box(g, -8, -13, 17, 14, ink);
  box(g, -7, -12, 15, 12, tall ? '#d9745a' : '#5b86b0');
  box(g, -7, -12, 15, 3, tall ? '#ffab86' : '#9cc5e6');
}
// An easel with a pennant for every project that has someone here, five at most.
function display(g, projects) {
  disc(g, 0, 3, 24, 7, '#2a1c4544');
  for (const x of [-17, 17]) line(g, x, -38, x + Math.sign(x) * 4, 2, 4, ink);
  for (const x of [-17, 17]) line(g, x, -38, x + Math.sign(x) * 4, 1, 2, oak);
  box(g, -25, -48, 51, 33, ink);
  box(g, -24, -47, 49, 31, oak);
  box(g, -22, -45, 45, 27, '#26413f');
  stripe(g, -22, -45, 44, 1, '#4d7a72', 0);
  projects.forEach((name, i) => {
    const x = -20 + (i % 3) * 14 + (i > 2 ? 7 : 0),
      y = -43 + (i > 2 ? 12 : 0);
    box(g, x, y, 12, 11, ink);
    box(g, x + 1, y + 1, 10, 9, projectTape(name));
    drawEmblem(g, name, x + 2, y + 2);
  });
  box(g, -25, -16, 51, 3, bark);
}

const pieces = [
  { at: [148, 262], paint: (g, t) => plant(g, t, true) },
  { at: [268, 262], paint: (g) => table(g, false) },
  { at: [388, 262], paint: (g, t) => plant(g, t, false) },
  { at: [124, 322], paint: (g, t) => plant(g, t, false) },
  { at: [220, 322], paint: (g, t, projects) => display(g, projects) },
  { at: [340, 322], paint: (g) => table(g, true) },
].map((piece) => ({ ...piece, spot: project(piece.at) }));

// Returns what stands there now, to be painted in order of depth among the people.
export function createRugLife() {
  const shown = pieces.map(() => 1);
  let last;
  return (g, actors, t, still) => {
    const elapsed = last === undefined || still ? Infinity : Math.max(0, t - last);
    last = t;
    const projects = [...new Set(actors.map((a) => a.project).filter(Boolean))].sort().slice(0, 5);
    return pieces.flatMap(({ at: [u, v], spot: [x, y], paint }, i) => {
      const needed = actors.some((a) => {
        if (a.walk?.moving && Math.hypot(a.walk.x - x, (a.walk.y - y) * 2) < berth) return true;
        // The desk stands there from the moment it is somebody's, also while they are on their way.
        if (a.seat < desks.length || a.hasDesk === false) return false;
        const [su, sv] = chair(a.seat);
        return Math.abs(su - u) < bay && Math.abs(sv - v) < bay;
      });
      const goal = needed ? 0 : 1,
        change = elapsed / packing;
      shown[i] += Math.max(-change, Math.min(change, goal - shown[i]));
      const k = round(shown[i] * 6) / 6;
      if (!k) return [];
      return {
        walk: { x, y },
        draw() {
          g.save();
          g.globalAlpha = k;
          g.translate(round(x), round(y));
          // Folded flat to the floor in six steps.
          if (k < 1) g.scale(1, k);
          paint(g, still ? 0 : t, projects);
          g.restore();
        },
      };
    });
  };
}
