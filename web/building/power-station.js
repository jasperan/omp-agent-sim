// The office's power station: a turbine for each model that replied, a battery for
// the input read from cache, Oracle's substation, and a line to each project.
// What turns or shines was in the journal within the last ten minutes.
import { box, disc, line } from '../scene/workbench.js';
import { palette } from '../scene/infrastructure.js';

const { ink, paper, honey, mint, coral, steel, metal } = palette;
const { round, sin, cos, floor, min, max, PI } = Math;
export const width = 384, height = 132;
export const recent = 10 * 60_000, bays = 4, plots = 5;
export const turbineInks = [honey, mint, '#9fc9ff', '#cdb4f5'], plotInks = ['#ffb27a', '#8fe2ff', '#ffe27a', '#ff9fc4', '#a8f0a0'];
const ground = 112, wall = '#6b4a63', shade = '#4d3650', roof = '#3b2b47', night = '#1b1838';
const known = (n) => (Number.isFinite(n) && n > 0 ? n : 0);

// Everything the picture shows. `turbines` and `lines` are busiest first, then by last use.
export function station(events, now) {
  const models = new Map(), projects = new Map();
  let input = 0, cached = 0, gross = 0;
  const meter = (map, name, e) => {
    const m = map.get(name) ?? { name, output: 0, replies: 0, at: 0 };
    map.set(name, m);
    m.at = max(m.at, e.at);
    if (e.at <= now - recent) return;
    m.replies++;
    m.output += known(e.output);
  };
  for (const e of events) {
    if (e.at > now) continue;
    if (e.kind === 'usage') {
      meter(models, e.model ?? '', e);
      meter(projects, e.project, e);
      if (e.at > now - recent) {
        input += known(e.input);
        cached += known(e.cache);
      }
    } else if (e.kind === 'shorten' && e.at > now - recent) gross += known(e.saved);
  }
  const busiest = (map, n) => [...map.values()].sort((a, b) => b.replies - a.replies || b.at - a.at).slice(0, n);
  const share = (list) => {
    const most = max(1, ...list.map((m) => m.output));
    return list.map((m) => ({ ...m, share: m.replies ? max(0.15, m.output / most) : 0 }));
  };
  return { turbines: share(busiest(models, bays)), lines: share(busiest(projects, plots)), more: max(0, projects.size - plots),
    battery: input ? min(1, cached / input) : undefined, gross };
}
export const running = (s) => s.turbines.some((m) => m.replies);

function cable(g, x, y, X, Y, sag, color) {
  const n = X - x;
  for (let i = 0; i <= n; i += 1) box(g, x + i, hang(y, Y, sag, i / n), 1, 1, color);
}
const hang = (y, Y, sag, k) => round(y + (Y - y) * k + sag * 4 * k * (1 - k));

function pylon(g, x, top) {
  line(g, x - 7, ground, x - 1, top, 1, steel);
  line(g, x + 7, ground, x + 1, top, 1, steel);
  for (let i = 0; i < 4; i++) {
    const y = top + 14 + i * 14, w = 2 + i;
    line(g, x - w, y, x + w, y + 10, 1, metal);
    line(g, x + w, y, x - w, y + 10, 1, metal);
  }
  box(g, x - 10, top + 4, 21, 2, steel);
  box(g, x - 7, top + 11, 15, 1, steel);
  for (const dx of [-10, 10]) box(g, x + dx, top + 6, 1, 3, paper);
}
function turbine(g, x, y, color, share, t) {
  disc(g, x, y, 11, 11, ink);
  disc(g, x, y, 10, 10, share ? color : metal);
  disc(g, x, y, 8, 8, '#2a2545');
  const turn = share ? t * (1 + 3 * share) : 0.4;
  for (let i = 0; i < 3; i++) {
    const a = turn + (i * 2 * PI) / 3;
    line(g, x, y, x + round(7 * cos(a)), y + round(7 * sin(a)), 2, share ? paper : steel);
  }
  disc(g, x, y, 2, 2, share ? color : steel);
}
export function drawStation(g, { turbines, lines, battery, gross }, alarm, t) {
  const on = turbines.some((m) => m.replies);
  box(g, 0, 0, width, height, night);
  box(g, 0, 58, width, 30, '#2a2350');
  box(g, 0, 88, width, 24, '#40305f');
  for (let i = 0; i < 34; i++) box(g, (i * 89) % width, (i * 37) % 54, 1, 1, i % 4 ? '#5d5689' : paper);
  for (let i = 0; i < 26; i++) {
    const h = 9 + ((i * 53) % 24);
    box(g, i * 15, ground - h, 15, h, '#28214a');
  }
  box(g, 0, ground, width, height - ground, '#3c3152');
  box(g, 0, ground, width, 1, '#6d5a86');
  for (let i = 0; i < width; i += 24) box(g, i + ((i / 24) % 2) * 9, ground + 7, 10, 1, '#4b3e66');

  // Chimneys smoke only while a turbine has something to turn for.
  for (const [i, x] of [24, 42].entries()) {
    box(g, x, 26, 9, 40, ink);
    box(g, x + 1, 26, 7, 40, wall);
    box(g, x + 1, 30, 7, 3, paper);
    box(g, x + 1, 36, 7, 3, coral);
    if (on) for (let n = 0; n < 4; n++) {
      const k = (t * 0.22 + n / 4 + i * 0.13) % 1, r = 1 + round(3 * k);
      disc(g, x + 4 + round(9 * k), 23 - round(19 * k), r + 1, r, k < 0.6 ? '#8f88b8' : '#5b5488');
    }
  }
  box(g, 8, 56, 126, ground - 56, ink);
  box(g, 9, 60, 124, ground - 60, wall);
  for (let y = 64; y < ground - 2; y += 6) for (let x = 9 + ((y / 2) % 2) * 6; x < 128; x += 14) box(g, x, y, 6, 1, shade);
  box(g, 5, 54, 132, 5, ink);
  box(g, 6, 55, 130, 3, roof);
  for (let i = 0; i < bays; i++) {
    const x = 25 + i * 31, m = turbines[i], color = turbineInks[i];
    box(g, x - 14, 70, 29, 34, ink);
    box(g, x - 13, 71, 27, 32, m?.replies ? '#4a3a5c' : '#332a49');
    if (!m) {
      for (let y = 73; y < 102; y += 4) box(g, x - 12, y, 25, 2, '#453a5e'); // A shutter: nothing is installed here.
      continue;
    }
    turbine(g, x, 85, color, m.share, t);
    box(g, x - 9, 99, round(18 * m.share), 2, color);
  }
  // The beacon on the roof is there only if someone set a limit.
  if (alarm) {
    const tint = alarm === 'over' ? coral : alarm === 'warn' ? honey : mint;
    box(g, 118, 47, 9, 8, ink);
    box(g, 119, 48, 7, 7, alarm === 'ok' || floor(t * 2) % 2 === 0 ? tint : shade);
    box(g, 120, 49, 2, 2, paper);
  }

  box(g, 142, 76, 26, ground - 76, ink);
  box(g, 143, 77, 24, ground - 77, metal);
  box(g, 147, 73, 5, 4, steel);
  box(g, 158, 73, 5, 4, steel);
  const cells = battery === undefined ? 0 : round(battery * 7);
  for (let i = 0; i < 7; i++) box(g, 146, 106 - i * 4, 18, 3, i < cells ? mint : '#25304a');

  for (let i = 0; i < 3; i++) cable(g, 134, 62 + i, 188, 40 + i * 4, 5, '#6f6896');
  pylon(g, 188, 34);
  const from = { x: 198, y: 41 };
  for (let i = plots - 1; i >= 0; i--) {
    const x = 262 + i * 24, m = lines[i], tall = 26 + ((i * 17) % 23), top = ground - tall, color = plotInks[i];
    if (!m) {
      box(g, x + 2, ground - 3, 17, 3, '#4b3e66');
      box(g, x + 9, ground - 9, 2, 6, '#6d5a86');
      continue;
    }
    cable(g, from.x, from.y, x + 10, top - 5, 9, m.replies ? color : '#5b5488');
    if (m.replies) for (let n = 0; n < 2; n++) {
      const k = (t * 0.45 + n / 2 + i * 0.17) % 1;
      box(g, from.x + round((x + 10 - from.x) * k) - 1, hang(from.y, top - 5, 9, k) - 1, 3, 3, paper);
    }
    box(g, x + 9, top - 6, 2, 6, steel);
    box(g, x, top, 21, tall, ink);
    box(g, x + 1, top + 1, 19, tall - 1, '#564a7a');
    box(g, x + 1, top + 1, 19, 2, m.replies ? color : '#6f6896');
    const rows = floor((tall - 7) / 6), panes = rows * 3, lit = m.replies ? max(1, round(m.share * panes)) : 0;
    for (let n = 0; n < panes; n++) box(g, x + 3 + (n % 3) * 6, ground - 7 - floor(n / 3) * 6, 3, 4, n < lit ? color : '#2c2549');
  }

  // Oracle's substation hums while results are being shortened.
  box(g, 208, 92, 34, ground - 92, ink);
  box(g, 209, 93, 32, ground - 93, '#4a4168');
  for (const x of [213, 235]) {
    box(g, x, 84, 3, 9, steel);
    box(g, x - 1, 86, 5, 1, paper);
    box(g, x - 1, 89, 5, 1, paper);
  }
  const red = gross ? '#ff4b38' : '#7d3a45';
  disc(g, 225, 102, 9, 6, red);
  disc(g, 225, 102, 6, 3, '#4a4168');
  if (gross && floor(t * 6) % 5 === 0) line(g, 215, 83, 234, 82 + (floor(t * 12) % 3), 1, '#ffd27a');
}

// Paints about twelve frames a second, and only while something is running in sight.
export function createStation(canvas) {
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)');
  let state = station([], 0), alarm, still = false, raf = 0, drawn = 0;
  const moves = () => !still && !calm.matches && (running(state) || state.gross > 0 || alarm === 'warn' || alarm === 'over');
  function frame(time) {
    raf = moves() ? requestAnimationFrame(frame) : 0;
    if (time - drawn < 80) return;
    drawn = time;
    drawStation(g, state, alarm, raf ? time / 1000 : 0);
  }
  return {
    update(next, level, paused) {
      state = next;
      alarm = level;
      still = paused;
      if (raf) return;
      drawStation(g, state, alarm, 0);
      if (moves()) raf = requestAnimationFrame(frame);
    },
    destroy: () => cancelAnimationFrame(raf),
  };
}
