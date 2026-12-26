// A worker in front of the Academy's blackboard, dressed as in the office. A
// session whose look this browser never kept is a chalk outline.
import { box } from '../scene/workbench.js';
import { sprite } from '../crew/workers.js';
import { accessory, clothes, faceware } from '../crew/clothes.js';
import { attire } from '../crew/outfits.js';
import { hash, variants } from '../crew/profiles.js';
import { drawPin } from './academy-pins.js';

const width = 48,
  height = 66;

// The look each session was given, as profiles.js keeps it.
const looks = new Map();
let read;
function lookOf(id) {
  for (const store of ['after-hours:regulars', 'after-hours:demo-regulars']) {
    let text;
    try {
      text = localStorage.getItem(store);
    } catch {
      return;
    }
    if (read?.[store] === text) continue;
    read = { ...read, [store]: text };
    try {
      for (const row of JSON.parse(text) ?? []) if (row?.id && row.look >= 0 && row.look < variants) looks.set(row.id, row);
    } catch {
      /* Without a readable profile the outline has to do. */
    }
  }
  return looks.get(id);
}

function board(g) {
  box(g, 0, 0, width, height, '#6b3f38');
  box(g, 1, 1, width - 2, 52, '#a8663f');
  box(g, 3, 3, width - 6, 47, '#24483f');
  box(g, 3, 3, width - 6, 2, '#1c3932');
  for (const [x, y, w] of [[6, 9, 7], [6, 13, 4], [36, 9, 6], [38, 13, 4], [35, 42, 7], [6, 43, 5]]) box(g, x, y, w, 1, '#7fa596');
  box(g, 1, 50, width - 2, 3, '#d08a55');
  box(g, 34, 49, 5, 1, '#fff4d8');
  for (let x = 0; x < width; x += 12) box(g, x, 53, 11, 13, x % 24 ? '#7c4a3c' : '#87523f');
}

export function figure(id, worker, pin, replay = false) {
  const canvas = document.createElement('canvas');
  canvas.className = 'ac-figure';
  canvas.width = width;
  canvas.height = height;
  canvas.setAttribute('aria-hidden', 'true');
  const g = canvas.getContext('2d'),
    row = replay ? undefined : lookOf(id);
  board(g);
  const role = worker?.role;
  if (!row && !worker) {
    const shape = document.createElement('canvas');
    shape.width = 40;
    shape.height = 64;
    const s = shape.getContext('2d');
    s.drawImage(sprite({ look: 0 }), 80, 0, 40, 64, 0, 0, 40, 64);
    s.globalCompositeOperation = 'source-in';
    s.fillStyle = '#7fa596';
    s.fillRect(0, 0, 40, 64);
    for (const [x, y] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) g.drawImage(shape, 4 + x, 1 + y);
    s.fillStyle = '#24483f';
    s.fillRect(0, 0, 40, 64);
    g.drawImage(shape, 4, 1);
    return canvas;
  }
  const look = row?.look ?? worker.casting ?? hash(id) % variants,
    worn = { look, outfit: look, garment: 0, accessory: 0, ...row, role, walk: true, seat: 0 };
  if (row?.key) Object.assign(worn, attire(row, true));
  g.drawImage(sprite(worn), 80, 0, 40, 64, 4, 1, 40, 64);
  clothes(g, worn, 23, 41);
  accessory(g, worn.accessory, 23, 22);
  faceware(g, worn, 23, 22);
  if (pin) drawPin(g, pin, 23, 22);
  return canvas;
}
