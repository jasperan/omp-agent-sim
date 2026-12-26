// Every project has a color of tape and a small emblem, the same on its desks, in the
// crew list and on the whiteboard. Both come from the name, so nothing is stored.
import { projectTape } from '../panels/bulletins.js';
import { hash } from '../crew/profiles.js';

const ink = '#201c37';
// Seven pixels square, one bit per pixel. All are symmetrical, since half the desks are mirrored.
const emblems = [
  [8, 28, 127, 62, 28, 54, 34], // star
  [28, 20, 28, 8, 73, 42, 28], // anchor
  [8, 28, 62, 28, 62, 127, 8], // tree
  [8, 28, 62, 127, 62, 54, 54], // house
  [54, 127, 127, 127, 62, 28, 8], // heart
  [28, 62, 127, 62, 28, 8, 0], // gem
  [8, 28, 62, 62, 62, 127, 8], // bell
  [73, 42, 28, 119, 28, 42, 73], // sun
];
export const projectEmblem = (project) => emblems[(hash(project) >>> 3) % emblems.length];

export function drawEmblem(g, project, x, y, color = ink) {
  g.fillStyle = color;
  projectEmblem(project).forEach((bits, j) => {
    for (let i = 0; i < 7; i++) if (bits & (64 >> i)) g.fillRect(x + i, y + j, 1, 1);
  });
}
// The emblem on a square of the project's tape, for a page.
export function emblem(project) {
  const canvas = document.createElement('canvas');
  canvas.className = 'emblem';
  canvas.width = canvas.height = 11;
  canvas.setAttribute('aria-hidden', 'true');
  const g = canvas.getContext('2d');
  g.fillStyle = projectTape(project);
  g.fillRect(0, 0, 11, 11);
  drawEmblem(g, project, 2, 2);
  return canvas;
}
