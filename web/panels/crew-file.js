// The crew file: a drawn portrait, the readable timeline and the crew search.
import { builds, colors, drawHead, moods } from '../crew/workers.js';
import { clothes, accessory, faceware } from '../crew/clothes.js';
import { box, disc, line } from '../scene/workbench.js';
import { kinds } from './attention.js';
import { drawPin } from '../building/academy-pins.js';

const ink = '#201c37',
  gold = '#ffbf56',
  cream = '#fff0d2';

// One row per call, newest first. A start whose result was recorded is left out,
// because the result says the same and more.
const begins = (row) => row.outcome === 'start' || row.outcome === 'input';
export function timeline(events) {
  let rows = [];
  for (const event of events) {
    if (event.tool && !begins(event)) {
      const start = rows.find(
        (row) =>
          begins(row) &&
          row.tool === event.tool &&
          row.intent === event.intent &&
          (event.durationMs === undefined || row.at === event.at - event.durationMs),
      );
      rows = rows.filter((row) => row !== start);
    }
    rows.push(event);
  }
  return rows.reverse();
}

// Every word of the query has to occur somewhere in what is known of a worker.
export function matches(worker, query, extra = '') {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const { name, project, role, model, provider, id } = worker;
  const text = [name, project, role, model, provider, id, extra].filter(Boolean).join(' ').toLowerCase();
  return words.every((word) => text.includes(word));
}

// The latest confirmed edit of each file, newest first.
export function recentFiles(edits = []) {
  const files = new Map();
  for (const edit of edits) {
    const known = files.get(edit.key);
    files.set(edit.key, { ...edit, times: (known?.times ?? 0) + 1, at: Math.max(known?.at ?? 0, edit.at) });
  }
  return [...files.values()].sort((a, b) => b.at - a.at);
}

const width = 56,
  height = 60,
  frameTime = 140;
let backdrop;
function scenery() {
  if (backdrop) return backdrop;
  backdrop = document.createElement('canvas');
  backdrop.width = width;
  backdrop.height = height;
  const g = backdrop.getContext('2d');
  box(g, 0, 0, width, height, '#3b3157');
  // A rooftop window with the city below.
  box(g, 3, 3, 50, 36, ink);
  box(g, 4, 4, 48, 34, '#8f6a5d');
  box(g, 6, 6, 44, 30, '#272a57');
  box(g, 6, 24, 44, 12, '#41406f');
  disc(g, 43, 13, 4, 4, cream);
  disc(g, 41, 12, 3, 3, '#272a57');
  for (const [x, y] of [[9, 9], [16, 13], [27, 8], [35, 17], [12, 20], [47, 22]]) box(g, x, y, 1, 1, cream);
  [14, 9, 17, 11, 15, 8].forEach((h, i) => {
    const x = 6 + i * 8 - (i === 5 ? 1 : 0);
    box(g, x, 36 - h, 7, h, i % 2 ? '#1c1f45' : '#232650');
    for (let y = 38 - h; y < 34; y += 3) for (let k = 1; k < 6; k += 2) if ((x * 7 + y * 5 + k) % 4 < 2) box(g, x + k, y, 1, 1, gold);
  });
  box(g, 27, 5, 2, 32, '#8f6a5d');
  box(g, 0, 44, width, 2, '#2c2547');
  return backdrop;
}
function crown(g, x, y) {
  box(g, x - 5, y - 1, 11, 6, ink);
  for (const dx of [-4, 0, 4]) box(g, x + dx - 1, y - 2, 3, 3, ink);
  for (const dx of [-4, 0, 4]) box(g, x + dx, y - 1, 1, 3, gold);
  box(g, x - 4, y + 1, 9, 3, gold);
  box(g, x, y + 2, 1, 1, '#7ff7db');
}

const resting = new Set(['quiet', 'finished', 'stopped', 'offline']);
// The enlarged character. It blinks and looks around for decoration; only paws
// on the desk follow measured output, as they do in the room.
export function createPortrait(canvas) {
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');
  let subject,
    timer,
    tick = 0,
    drawn;

  function paint() {
    const { actor, request, state, still } = subject;
    const away = state === 'offline',
      rest = resting.has(state),
      t = tick + ((actor.seed ?? 0) % 37),
      typing = !still && actor.keyframe !== undefined ? 1 + (actor.keyframe % 2) : 0;
    let mood = request === 'failure' ? moods.upset : request ? moods.ask : moods.front;
    if (away || (rest && !request && (still || t % 40 < 22)) || (!still && t % 31 === 0)) mood = moods.frontBlink;
    else if (!still && !request && !typing && t % 53 < 6) mood = moods.aside;
    const breath = still ? 0 : Math.floor(t / 9) % 2,
      twitch = !still && !away && t % 47 < 2 ? -1 : 0;
    const { look, outfit, garment, role, pin } = actor;
    const worn = Object.values(actor.lookExtras ?? {});
    const key = [look, outfit, garment, actor.accessory, worn, pin?.kind, pin?.tier, pin?.color, role, request, away, typing, mood, breath, twitch].join();
    if (key === drawn) return;
    drawn = key;

    const x = 28,
      y = 24 + breath,
      half = builds[look].top + 4,
      [paw] = colors[look],
      [, , , , , bright, cloth, deep] = colors[outfit ?? look];
    g.drawImage(scenery(), 0, 0);
    // Shoulders as wide as the species, then the face the office uses.
    box(g, x - half + 1, y + 8, 2 * half - 1, 30, ink);
    box(g, x - half - 1, y + 11, 2 * half + 3, 27, ink);
    box(g, x - half + 2, y + 9, 2 * half - 3, 29, cloth);
    box(g, x - half, y + 12, 2 * half + 1, 26, cloth);
    box(g, x - half, y + 12, 2, 26, bright);
    box(g, x + half - 1, y + 12, 2, 26, deep);
    // Bags belong to someone on the move or in the open seating.
    clothes(g, { ...actor, walk: null, seat: 0 }, x, y + 18);
    drawHead(g, actor, mood, x, y, request === 'failure', 0, twitch, 0, 0);
    accessory(g, actor.accessory, x, y - 1);
    if (pin) drawPin(g, pin, x, y - 1);
    faceware(g, actor, x, y - 1);
    if (role === 'lead') crown(g, x, y - 16);
    box(g, 0, 51, width, 9, ink);
    box(g, 0, 52, width, 2, '#f0b45f');
    box(g, 0, 54, width, 6, '#b9763b');
    for (const [a, b, w] of [[4, 56, 13], [22, 58, 18], [38, 56, 11]]) box(g, a, b, w, 1, '#94582f');
    if (request === 'approval') {
      // The raised paw stands for the pending request.
      line(g, x + half, y + 24, x + 21, y + 13, 8, ink);
      line(g, x + half, y + 24, x + 21, y + 13, 6, cloth);
      disc(g, x + 22, y + 10, 5, 5, ink);
      disc(g, x + 22, y + 10, 4, 4, paw);
    } else
      for (const side of [0, 1]) {
        const a = x - 9 + side * 18,
          b = 50 - (typing === side + 1 ? 3 : 0);
        disc(g, a, b, 5, 3, ink);
        disc(g, a, b, 4, 2, paw);
      }
    if (away) {
      g.globalAlpha = 0.55;
      box(g, 0, 0, width, height, ink);
      g.globalAlpha = 1;
    }
    if (!request) return;
    const { rows, color } = kinds[request];
    box(g, 1, 2, 13, 13, ink);
    box(g, 2, 3, 11, 11, color);
    box(g, 5, 15, 5, 2, ink);
    box(g, 6, 14, 3, 2, color);
    rows.forEach((bits, j) => {
      for (let i = 0; i < 7; i++) if (bits & (64 >> i)) box(g, 4 + i, 5 + j, 1, 1, ink);
    });
  }
  function stop() {
    clearInterval(timer);
    timer = undefined;
  }
  function frame() {
    // Closing the panel hides the canvas without another update.
    if (!canvas.getClientRects().length) return stop();
    if (document.hidden) return;
    tick++;
    paint();
  }
  return {
    // Without looks, as for someone still in the elevator, there is no portrait.
    update(next) {
      canvas.hidden = next?.actor?.look === undefined;
      if (canvas.hidden) return stop();
      subject = next;
      paint();
      if (next.still) stop();
      else timer ??= setInterval(frame, frameTime);
    },
  };
}
