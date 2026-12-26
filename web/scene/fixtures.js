import { box, disc, line, slab, stripe } from './workbench.js';
import { desks, project } from './campus.js';
import { screens } from './desks.js';
import { projectTape } from '../panels/bulletins.js';
import { colors } from '../crew/workers.js';
import { displayFont } from '../panels/typeface.js';

const anchors = desks.map(project);
const [fileX, fileFloor] = project([344, 2]);
const fileY = fileFloor - 33;

const ink = '#211e38', brass = '#ffc272', ivory = '#fff3cd', mint = '#85facd', coral = '#ff8271';

// A walnut-framed enamel board, and a little receipt printer on the library.
// Coordinates here are in room pixels, including the hit regions.
export function fixtureAt(x, y, actors = [], styles) {
  for (const a of actors) {
    if (a.seat >= anchors.length) continue;
    const [sx, sy] = anchors[a.seat];
    const u = (x - sx) * (a.seat < 3 ? 1 : -1), v = y - sy;
    if (u >= 43 && u <= 64 && v >= -26 && v < -7) return { kind: 'phone', id: a.id };
    if (u >= 30 && u <= 54 && v >= -8 && v <= 9) return { kind: 'tray', id: a.id };
    for (const [left, top, width, height] of screens[styles?.[a.seat] ?? a.seat]) {
      const row = v - top - (u - left) / 2;
      if (u >= left - 3 && u <= left + width + 3 && row >= -3 && row <= height + 3)
        return { kind: 'monitor', id: a.id };
    }
  }
  if (x >= 212 && x <= 256 && y + (x - 212) / 2 >= 72 && y + (x - 212) / 2 <= 137) return { kind: 'launch' };
  if (Math.hypot(x - 175, y - 116) < 15) return 'replay';
  const dx = x - fileX, dy = y - fileY;
  if (dx >= -13 && dx <= 19 && dy >= Math.round(Math.abs(dx) / 2) &&
      dy <= 33 + Math.round(Math.min(38 - dx, 26 + dx) / 2)) return { kind: 'archive' };
  if (x >= 340 && x < 395 && y - (x - 340) / 2 >= 21 && y - (x - 340) / 2 < 63) return { kind: 'memory' };
  if (x >= 497 && x <= 543 && y >= 116 && y <= 157) return { kind: 'team' };
  if (x >= 555 && x <= 646 && y - (x - 555) / 2 >= 177 && y - (x - 555) / 2 <= 200) return { kind: 'files' };
  if (x >= 398 && x <= 482 && y - (x - 398) / 2 >= 52 && y - (x - 398) / 2 <= 104) return 'notes';
  if (x >= 580 && x <= 633 && y - (x - 580) / 2 >= 137 && y - (x - 580) / 2 <= 194) return 'tests';
}

// The wall clock keeps the hour the windows show, `hour`, also while that is one chosen by hand.
export function fixtures(g, board, book, time, actors = [], hour = new Date(time).getHours() + new Date(time).getMinutes() / 60) {
  // Wall clock, smoked-glass archive and a projector with twin reels.
  disc(g, 175, 116, 14, 15, ink);
  disc(g, 175, 116, 12, 13, brass);
  disc(g, 175, 116, 10, 11, ivory);
  const min = Math.round(hour * 60);
  for (const [angle, size] of [[min * Math.PI / 30, 8], [min * Math.PI / 360, 5]]) {
    line(g, 175, 116, 175 + Math.round(size * Math.sin(angle)), 116 - Math.round(size * Math.cos(angle)), 2, ink);
  }
  // Filing cabinet just beyond the library, facing the back row of desks.
  slab(g, fileX, fileY, 19, 13, 33, ink, ink, ink);
  slab(g, fileX, fileY + 1, 18, 12, 30, '#a3c4b8', '#294e63', '#204553');
  for (let i = 0; i < 3; i++) {
    stripe(g, fileX - 11, fileY + 8 + i * 10, 16, 8, '#5d8a85');
    stripe(g, fileX - 6, fileY + 12 + i * 10, 6, 3, brass);
  }
  slab(g, 517, 123, 22, 14, 14, '#5c6075', ink, '#40445f');
  for (const x of [515, 529]) {
    const y = 122 + (x - 515) / 2;
    disc(g, x, y, 8, 8, ink);
    disc(g, x, y, 6, 6, '#a48185');
    disc(g, x, y, 3, 3, ink);
  }
  disc(g, 505, 139, 6, 6, ink);
  disc(g, 505, 139, 4, 4, mint);
  // Calendar squares stand for recorded UTC days, not days the viewer was open.
  stripe(g, 340, 21, 55, 42, ink);
  stripe(g, 342, 24, 51, 38, '#b66b4c');
  stripe(g, 345, 29, 21, 28, ivory);
  stripe(g, 345, 29, 21, 6, coral);
  if (book) {
    const day = Math.floor(time / 86400000);
    for (let i = 0; i < 35; i++) {
      const u = 346 + i % 7 * 3;
      const used = book.active.has(day - 34 + i);
      box(g, u, 37 + Math.floor((u - 345) / 2) + Math.floor(i / 7) * 3, 2, 2, used ? '#25786e' : '#e1c59c');
    }
    for (let i = 0; i < Math.min(3, book.projects.length); i++) {
      const x = 369 + (i % 2) * 5, y = 40 + i * 11;
      stripe(g, x, y, 15, 11, ivory);
      stripe(g, x + 1, y + 2, 13, 6, ['#55aaac', '#d97565', '#9092dc'][i]);
      disc(g, x + 8, y + 4, 2, 2, brass);
    }
  }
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
  // Finished notes stand in the tray on the ledge.
  for (let i = 0; i < Math.min(8, board.archived); i++) {
    face(9 + i * 4, 41 + (i % 2), 3, 6, '#28615c');
    face(9 + i * 4, 41 + (i % 2), 2, 6, '#7ddcb4');
  }
  const first = new Map();
  for (let i = 0; i < board.pins.length; i++) {
    const owner = board.owners[i], x = 8 + (i % 5) * 14, y = 10 + Math.floor(i / 5) * 16;
    if (!first.has(owner.id)) first.set(owner.id, [x + 5, y]);
    face(x + 1, y + 2, 11, 12, '#7b8b85');
    face(x, y, 11, 12, board.pins[i] === 'active' ? '#ff9d79' : '#ffe08a');
    face(x + 2, y + 4, 7, 1, '#83534f');
    face(x + 2, y + 7, 3, 1, '#996756');
    face(x + 3, y - 1, 6, 3, projectTape(owner.project));
    const actor = actors.find((a) => a.id === owner.id);
    if (!actor) continue;
    const [, , , fur, dark] = colors[actor.look];
    face(x + 6, y + 6, 5, 6, ink);
    face(x + 6, y + 6, 1, 1, dark);
    face(x + 9, y + 6, 1, 1, dark);
    face(x + 6, y + 7, 4, 4, fur);
    face(x + 7, y + 8, 1, 1, ink);
    face(x + 9, y + 8, 1, 1, ink);
  }
  for (const { from, to, waiting } of board.cords) {
    const a = first.get(from), b = first.get(to);
    if (!a || !b) continue;
    line(g, 398 + a[0], 52 + a[1] + (a[0] >> 1), 398 + b[0], 52 + b[1] + (b[0] >> 1), 1, waiting ? '#2b78b0' : '#a06a22');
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

// The seal never opens: an inbox event is not a read receipt.
function envelope(g, x, y) {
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

function address(a, seatAt) {
  const [x, y] = seatAt(a.seat);
  const lift = a.walk ? (a.action === 'nap' ? 42 : 74) : a.seat < anchors.length ? 62 : 54;
  return [Math.round(a.walk?.x ?? x), Math.round(a.walk?.y ?? y) - lift];
}

// A brass outbox, dotted airmail route and blue destination pennant. Follow
// both endpoints as workers walk. The envelope vanishes short of an unverified inbox.
export function mailFlight(g, sender, recipient, seatAt, t, received, lane) {
  const [x, y] = address(sender, seatAt), [u, v] = address(recipient, seatAt);
  const dx = u - x, dy = v - y, distance = Math.hypot(dx, dy);
  const rise = Math.min(87, Math.max(28, distance * 0.27)) + (lane % 4) * 18;
  const bend = Math.abs(dx) < 70 ? (dy < 0 ? 50 : -50) : 0;
  const X = (k) => Math.round(x + dx * k + bend * 4 * k * (1 - k));
  const Y = (k) => Math.round(y + dy * k - rise * 4 * k * (1 - k));
  const blue = '#8edffa';
  g.save();
  const fade = Math.min(1, t * 10, (1 - t) * 9);
  g.globalAlpha = fade;
  const n = Math.ceil((distance + rise * 1.5) / 9);
  for (let i = 1; i < n; i++) {
    const k = (i + t * 6 % 1) / n;
    box(g, X(k) - 2, Y(k) - 2, 4, 4, '#211e38b0');
    box(g, X(k) - 1, Y(k) - 1, 2, 2, k < 0.5 ? brass : blue);
  }
  // Chevrons always point along the tangent, even for near-vertical flights.
  for (const k of [0.26, 0.73]) {
    const a = X(k), b = Y(k), d = Math.atan2(dy - 4 * rise * (1 - 2 * k), dx + 4 * bend * (1 - 2 * k));
    for (const size of [5, 2]) for (const dir of [-1, 1]) {
      const angle = d + dir * 0.7;
      line(g, a, b, a - Math.round(6 * Math.cos(angle)), b - Math.round(6 * Math.sin(angle)), size, size === 5 ? ink : ivory);
    }
  }
  box(g, x - 9, y - 4, 19, 9, ink);
  box(g, x - 7, y, 15, 3, brass);
  for (const side of [-1, 1]) box(g, x + side * 7 - 1, y - 3, 3, 4, brass);
  line(g, u, v - 9, u, v + 6, 4, ink);
  line(g, u, v - 8, u, v + 5, 2, blue);
  for (let i = 0; i < 5; i++) box(g, u + 1, v - 8 + i, 11 - 2 * i, 1, blue);
  const phase = Math.max(0, Math.min(1, (t - 0.12) / 0.7));
  const k = phase * phase * (3 - 2 * phase);
  const flight = received ? k : Math.min(k, 0.86);
  const bob = Math.round(2 * Math.sin(phase * 16) + (1 - phase) * 5);
  const a = X(flight), b = Y(flight) - 5 - bob;
  g.save();
  g.globalAlpha = fade * (received ? 1 : Math.max(0, Math.min(1, (0.85 - k) * 6)));
  g.translate(a, b);
  g.rotate(0.25 * Math.sin(phase * 12) * Math.sin(phase * Math.PI));
  envelope(g, 0, 0);
  g.restore();
  if (received && phase === 1) {
    box(g, u - 11, v - 3, 23, 9, ink);
    box(g, u - 9, v - 2, 19, 6, blue);
    box(g, u - 4, v - 1, 9, 2, ink);
  }
  const label = sender.nickname + ' → ' + recipient.nickname + (received && phase === 1 ? ' · INBOX' : ' · SENT');
  g.font = displayFont(10);
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const half = Math.ceil(g.measureText(label).width / 2) + 6;
  const cx = Math.max(half + 2 - (g.canvas.width - 800), Math.min(798 - half, X(0.5)));
  const cy = Math.max(11, Math.min(Y(0.5), y, v) - 21);
  box(g, cx - half, cy - 9, half * 2, 18, ink);
  box(g, cx - half, cy - 9, 2, 18, brass);
  box(g, cx + half - 2, cy - 9, 2, 18, blue);
  g.fillStyle = ivory;
  g.fillText(label, cx, cy + 4);
  g.restore();
}
