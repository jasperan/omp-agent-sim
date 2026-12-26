// The arcade machine's painted sign, and a label for every cartridge.
import { box, disc } from '../scene/workbench.js';
import { colors, sprite } from '../crew/workers.js';
import { hash } from '../crew/profiles.js';

const ink = '#201c37', cream = '#fff3cd', honey = '#ffc272';
const labels = ['#c9543f', '#2f8c86', '#5a5fb8', '#8a4b8f', '#3a709c', '#b5742c'];
const lids = { public: '#85facd', educational: '#ffda80', private: '#ff8271' };

export const cartridgeSize = [34, 38];
// `mode` colors the strip on top: mint for public, gold for educational, coral for private.
export function drawCartridge(canvas, { title, mode }) {
  [canvas.width, canvas.height] = cartridgeSize;
  const g = canvas.getContext('2d'),
    n = hash(title);
  box(g, 1, 0, 32, 38, ink);
  box(g, 0, 2, 34, 30, ink);
  box(g, 2, 1, 30, 35, '#5b5578');
  box(g, 1, 3, 32, 28, '#5b5578');
  box(g, 2, 1, 30, 2, '#8c86aa');
  box(g, 2, 32, 30, 4, '#463f63');
  for (let i = 0; i < 6; i++) box(g, 5 + i * 4, 33, 2, 4, honey);
  box(g, 4, 5, 26, 25, ink);
  box(g, 5, 6, 24, 23, labels[n % labels.length]);
  box(g, 5, 6, 24, 3, lids[mode] ?? cream);
  g.drawImage(sprite({ look: n % colors.length, role: 'agent' }), 248, 6, 24, 20, 5, 9, 24, 20);
}

// A skyline at night behind the machine's name, with a player at either end.
export function drawMarquee(canvas) {
  canvas.width = 640;
  canvas.height = 36;
  const g = canvas.getContext('2d');
  box(g, 0, 0, 640, 36, '#1b2450');
  box(g, 0, 20, 640, 16, '#2b3673');
  for (let i = 0; i < 52; i++) box(g, (i * 53 + 17) % 640, (i * 7) % 17, 1, 1, cream);
  disc(g, 218, 12, 7, 7, cream);
  disc(g, 221, 10, 6, 6, '#1b2450');
  for (let i = 0; i < 46; i++) {
    const h = 7 + (hash(`tower ${i}`) % 13),
      x = i * 14;
    box(g, x, 36 - h, 13, h, '#141a3a');
    for (let k = 0; k < h - 3; k += 3)
      for (let j = 0; j < 3; j++) if (hash(`${i} ${k} ${j}`) % 3 === 0) box(g, x + 2 + j * 4, 38 - h + k, 2, 1, honey);
  }
  for (const [look, x] of [[0, 176], [12, 432]]) g.drawImage(sprite({ look, role: 'agent' }), 244, 4, 32, 32, x, 4, 32, 32);
}
