// Little scenes between people, drawn from the `social` that world.js puts on an actor:
// { kind, role, with, age, progress, outcome, count }. They are staged for those without
// work and never stand for a message, a review or an approval.
import { box, disc, line, slab, stripe } from '../scene/workbench.js';
import { colors } from './workers.js';
import { seatAt } from '../scene/studio.js';
import { desks, project } from '../scene/campus.js';

const ink = '#201c37',
  paper = '#fff3cd',
  honey = '#ffc272',
  mint = '#85facd',
  jade = '#3f9d7c',
  coral = '#ff8271',
  steel = '#9db7c8';
const { round, floor, sin, min, max, abs, PI } = Math;
const clamp = (k) => max(0, min(1, k));
const ease = (k) => ((k = clamp(k)), k * k * (3 - 2 * k));
const mix = (a, b, k) => round(a + (b - a) * k);
// Out, a moment there, and back again: from 0 to 1 to 0 while `k` runs from 0 to 1.
const reach = (k, out = 0.35, back = 0.65) => ease(k / out) - ease((k - back) / (1 - back));

// Where somebody is, which way they face, and how high their shoulders are.
function body(a) {
  if (a.walk) {
    const { x, y, dir } = a.walk,
      low = a.action === 'sofa';
    return { x: round(x), y: round(y) - (low ? 12 : 0), dir, up: low ? 13 : 29, head: low ? 36 : 58 };
  }
  const [x, y, dir] = seatAt(a.seat),
    atDesk = a.seat < desks.length;
  return { x, y, dir, up: atDesk ? 18 : 12, head: atDesk ? 44 : 38 };
}
// A sleeve and a paw in the wearer's own colors, from the shoulder to x, y.
function arm(g, a, b, x, y, side = 1) {
  const sleeve = colors[a.outfit ?? a.look][6],
    skin = colors[a.look][0],
    u = b.x + b.dir * side * 7,
    v = b.y - b.up;
  line(g, u, v, x, y, 7, ink);
  line(g, u, v, x, y, 5, sleeve);
  disc(g, x, y, 4, 4, ink);
  disc(g, x, y, 3, 3, skin);
}
const at = (b, x, y) => [b.x + b.dir * x, b.y + y];

function mug(g, x, y, t) {
  box(g, x - 5, y - 4, 10, 9, ink);
  box(g, x - 4, y - 3, 8, 7, coral);
  box(g, x - 3, y - 2, 2, 5, paper);
  box(g, x + 5, y - 2, 2, 4, ink);
  box(g, x - 4, y - 4, 8, 1, '#7c444e');
  for (let i = 0; i < 2; i++) {
    const k = (floor(t * 8) + i * 5) % 10;
    box(g, x - 2 + i * 3 + round(sin(t * 3 + i)), y - 7 - k, 2, 2, k < 6 ? '#fff6d3a0' : '#fff6d34d');
  }
}
function notebook(g, x, y, color) {
  box(g, x - 7, y - 5, 14, 11, ink);
  box(g, x - 6, y - 4, 12, 9, color);
  box(g, x - 6, y - 4, 2, 9, paper);
  box(g, x - 2, y - 2, 6, 2, paper);
  box(g, x + 3, y - 4, 1, 9, ink);
}
function report(g, x, y, marks) {
  box(g, x - 7, y - 9, 15, 19, ink);
  box(g, x - 6, y - 8, 13, 17, paper);
  for (let i = 0; i < 4; i++) {
    box(g, x - 4, y - 5 + i * 4, 9 - (i % 3) * 2, 1, '#88778a');
    if (i < marks) box(g, x - 4, y - 4 + i * 4, 6, 1, '#e2404e');
  }
}
function can(g, b, x, y, tip) {
  const d = b.dir;
  box(g, x - 6, y - 5, 12, 11, ink);
  box(g, x - 5, y - 4, 10, 9, '#4d8fa8');
  box(g, x - 5, y - 4, 10, 2, steel);
  line(g, x + d * 5, y + 2, x + d * 13, y - 6 + tip, 3, ink);
  line(g, x + d * 5, y + 2, x + d * 13, y - 6 + tip, 1, steel);
  line(g, x - 3, y - 6, x + 3, y - 6, 2, ink);
}
// Three dots taking turns, over somebody's head. There are no words to read.
function bubble(g, b, t, shape) {
  const x = b.x + b.dir * 9,
    y = b.y - b.head - 13;
  box(g, x - 9, y - 6, 19, 12, ink);
  box(g, x - 10, y - 5, 21, 10, ink);
  box(g, x - 9, y - 5, 19, 10, paper);
  box(g, x - b.dir * 5 - 1, y + 5, 4, 3, ink);
  box(g, x - b.dir * 5, y + 4, 2, 3, paper);
  if (shape === 'heart') heart(g, x, y, coral);
  else if (shape === 'idea') {
    box(g, x - 1, y - 4, 3, 5, coral);
    box(g, x - 1, y + 2, 3, 2, coral);
  } else for (let i = 0; i < 3; i++) disc(g, x - 5 + i * 5, y - (floor(t * 5) % 4 === i ? 1 : 0), 1, 1, '#6b5a86');
}
function heart(g, x, y, color) {
  box(g, x - 3, y - 2, 3, 3, color);
  box(g, x + 1, y - 2, 3, 3, color);
  box(g, x - 2, y, 5, 2, color);
  box(g, x - 1, y + 2, 3, 1, color);
  box(g, x, y + 3, 1, 1, color);
}
function spark(g, x, y, size) {
  for (const [u, v] of [[0, -1], [1, 0], [0, 1], [-1, 0], [0.7, -0.7], [-0.7, -0.7]])
    line(g, x + round(u * size), y + round(v * size), x + round(u * (size + 3)), y + round(v * (size + 3)), 2, honey);
}
function confetti(g, x, y, age, seed) {
  for (let i = 0; i < 14; i++) {
    const k = age * 0.7 - (i % 4) * 0.08;
    if (k < 0 || k > 1) continue;
    const u = x + round(((i * 37 + seed) % 46) - 23 + sin(age * 5 + i) * 3),
      v = y - round(20 * sin(k * 2.2)) + round(k * k * 34);
    box(g, u, v, i % 3 ? 2 : 3, 2, [coral, honey, mint, paper, '#a693ec'][i % 5]);
  }
}
const cheerArms = (g, a, b, t) => {
  const hop = round(abs(sin(t * 7)) * 4);
  for (const side of [-1, 1]) arm(g, a, b, b.x + side * 14, b.y - b.up - 19 - hop, side * b.dir);
};

// Two raised paws meet halfway. Alone, it is just a raised paw.
function clap(g, a, b, other, k) {
  const out = reach(k, 0.4, 0.62);
  const o = other && body(other);
  const x = o ? round((b.x + o.x) / 2) : b.x + b.dir * 16,
    y = (o ? min(b.y - b.up - 11, o.y - o.up - 13) : b.y - b.up - 14) - round(2 * out);
  for (const [who, from] of [[a, b], ...(o ? [[other, o]] : [])]) {
    const side = Math.sign(x - from.x) || from.dir,
      rest = [from.x + side * 13, from.y - from.up + 8];
    arm(g, who, from, mix(rest[0], x - side * 3, out), mix(rest[1], y, out), side * from.dir);
  }
  if (o && k > 0.38 && k < 0.62) spark(g, x, y, 5 + round((k - 0.38) * 20));
}

// Beside the keyboard at a desk, next to the cushion on the floor.
function giftSpot(a) {
  const b = body(a);
  return !a.walk && a.seat < desks.length ? at(b, 25, -13) : at(b, 21, 0);
}

// Everything below draws for the one who came over; the other one is looked up.
const scenes = {
  wave(g, a, b, s, t) {
    const x = b.x + b.dir * (13 + round(sin(s.age * 14) * 4)),
      y = b.y - b.up - round(21 * reach(s.progress, 0.2, 0.75));
    arm(g, a, b, x, y);
    if (s.progress > 0.2 && s.progress < 0.75)
      for (const side of [-1, 1]) line(g, x + side * 7, y - 4, x + side * 9, y - 7, 2, honey);
  },
  highfive: (g, a, b, s, t, other) => clap(g, a, b, other, s.progress),
  // At the arcade, now and then, for a good score.
  cheer(g, a, b, s, t, other) {
    const k = ((s.age % 7) - 5.6) / 1.4;
    if (k > 0) clap(g, a, b, other, k);
  },
  door(g, a, b, s) {
    const [x, y] = at(b, 21 + round(sin(s.age * 9) * 2), -40);
    arm(g, a, b, x, y);
  },
  wake(g, a, b, s, t, other) {
    // Two soft pats at a time, and a wave once they are up.
    if (other?.waking !== undefined) return scenes.wave(g, a, b, { age: s.age, progress: 0.5 }, t);
    const pat = s.age % 0.9 < 0.55 ? round(abs(sin(s.age * 11)) * 3) : 4,
      [x, y] = at(b, 19, -21 - pat);
    arm(g, a, b, x, y);
    if (pat < 1) for (const d of [-1, 1]) box(g, x + d * 6, y - 5, 2, 2, honey);
  },
  coffee(g, a, b, s, t, other) {
    const k = ease(s.progress / 0.55),
      [x, y] = at(b, 17, -31);
    if (!other || s.progress > 0.6) {
      if (other && s.progress > 0.66) bubble(g, body(other), t, 'heart');
      return;
    }
    const [u, v] = giftSpot(other),
      // Not further than an arm reaches; the last bit is a slide across the desk.
      X = mix(x, u, k),
      Y = mix(y, v, k) - round(5 * sin(k * PI)),
      far = clamp(24 / (abs(X - b.x) + 0.01));
    arm(g, a, b, mix(b.x, X, far), mix(b.y - b.up, Y, far));
    mug(g, X, Y, t);
  },
  notebook(g, a, b, s, t, other) {
    const mine = at(b, 18, -30);
    if (!other) return notebook(g, ...mine, coral);
    const o = body(other),
      joins = other.social?.kind === 'notebook',
      side = Math.sign(b.x - o.x) || 1,
      theirs = [o.x + side * 15, o.y - o.up - 3],
      there = ease(s.progress / 0.3),
      back = ease((s.progress - 0.55) / 0.3);
    // One goes over, a different one comes back. Those who are busy keep it for later.
    if (joins) arm(g, other, o, ...theirs, side * o.dir);
    if (there < 1 || (joins && !back)) notebook(g, mix(mine[0], theirs[0], there), mix(mine[1], theirs[1], there), coral);
    if (joins && back) notebook(g, mix(theirs[0], mine[0], back), mix(theirs[1], mine[1], back), jade);
  },
  // Reads along with a red pencil. What it says is nobody's verdict.
  review(g, a, b, s, t) {
    const [x, y] = at(b, 19, -36),
      k = (s.age / 2.2) % 1,
      row = min(3, floor(s.age / 2.2));
    report(g, x, y, row);
    const u = x - 4 + round(k * 7),
      v = y - 3 + row * 4 - (floor(t * 9) % 2);
    line(g, u, v, u + 5, v - 7, 3, ink);
    line(g, u, v, u + 5, v - 7, 1, '#ff5f62');
    arm(g, a, b, u + 6, v - 4);
  },
  gather(g, a, b, s, t, other) {
    const turn = floor(s.age / 2.4 + (a.seed % 3)) % 3;
    if (turn === 0) {
      const o = other && body(other),
        [x, y] = at(b, 22, -36 + round(sin(s.age * 8) * 2));
      arm(g, a, b, x, o ? min(y, o.y - 24) : y);
    } else if (turn === 1) bubble(g, b, t, a.seed % 2 ? 'idea' : '');
  },
  watch(g, a, b, s, t) {
    if (s.outcome === 'passed') {
      cheerArms(g, a, b, t);
      confetti(g, b.x, b.y - 66, (s.age * 0.9) % 1.6, a.seed);
    } else if (s.outcome === 'failed') {
      arm(g, a, b, ...at(b, 8, -43));
      const k = (t * 0.8) % 1;
      box(g, b.x - b.dir * 13, b.y - 54 + round(k * 9), 2, 4, '#8edffa');
    } else {
      // Paws together, for luck.
      const y = -31 + round(sin(s.age * 6));
      for (const side of [-1, 1]) arm(g, a, b, ...at(b, 9 + side * 2, y), side);
    }
  },
  board(g, a, b, s, t) {
    const [left, top] = at(b, b.dir * 22 - 15, -64);
    box(g, left, top, 31, 24, ink);
    box(g, left + 2, top + 2, 27, 20, paper);
    const x = 22 + round(sin(s.age * 1.3) * 7),
      y = -51 + round(sin(s.age * 0.9) * 5),
      [u, v] = at(b, x, y);
    // The detective brings the magnifying glass, everybody else a marker.
    if (a.personality === 3) {
      disc(g, u, v - 8, 7, 7, ink);
      disc(g, u, v - 8, 6, 6, honey);
      disc(g, u, v - 8, 4, 4, '#bdf0eaa0');
      box(g, u - 3, v - 11, 2, 2, paper);
      line(g, u - b.dir * 3, v - 2, u - b.dir * 5, v + 1, 4, ink);
      arm(g, a, b, u - b.dir * 6, v + 3);
    } else {
      line(g, u, v, u + b.dir * 5, v - 4, 4, ink);
      line(g, u, v, u + b.dir * 5, v - 4, 2, coral);
      arm(g, a, b, u - b.dir, v + 1);
    }
  },
  plant(g, a, b, s, t) {
    const planter = at(b, 25, 0);
    houseplant(g, planter, t, 1 - ease(s.progress * 1.6));
    const tip = round(5 * reach(s.progress, 0.12, 0.85)),
      [x, y] = at(b, 11, -31);
    can(g, b, x, y, tip);
    arm(g, a, b, x, y - 4);
    if (tip < 4) return;
    const [u, v] = [x + b.dir * 14, y - 5 + tip];
    for (let i = 0; i < 6; i++) {
      const k = (t * 1.6 + i / 6) % 1;
      box(g, mix(u, planter[0], k) + (i % 2), mix(v, planter[1] - 12, k * k), 1, 3, '#a8ecff');
    }
  },
  cat(g, a, b, s, t, other, { cat }) {
    const x = cat.x - Math.sign(cat.x - b.x || 1) * 3 + round(sin(t * 3) * 4);
    arm(g, a, b, x, cat.y - 12);
    const k = (t * 0.6) % 1;
    g.globalAlpha = 1 - k;
    heart(g, cat.x + 6, cat.y - 20 - round(k * 12), coral);
    g.globalAlpha = 1;
  },
  chat(g, a, b, s, t, other) {
    // They take turns, with a pause to think in between.
    const k = s.age % 7;
    if (k < 2.6) bubble(g, b, t, floor(s.age / 7) % 4 === 3 ? 'heart' : '');
    else if (other && k > 3.4 && k < 6.2) bubble(g, body(other), t, floor(s.age / 7) % 3 === 2 ? 'idea' : '');
  },
  toast: (g, a, b, s, t, other) => scenes.chat(g, a, b, s, t, other),
  chess(g, a, b, s, t, other) {
    if (!other) return;
    const o = body(other),
      x = round((b.x + o.x) / 2),
      y = round((b.y + o.y) / 2) + 4;
    disc(g, x, y + 6, 9, 3, '#3a263f80');
    box(g, x - 2, y - 2, 5, 8, ink);
    slab(g, x, y - 9, 11, 11, 2, ink, ink, ink);
    slab(g, x, y - 8, 9, 9, 1, '#e0a066', '#8d5140', '#6f4038');
    for (let i = 0; i < 9; i++) if (i % 2) slab(g, x + (i % 3) * 3 - floor(i / 3) * 3, y - 8 + round(((i % 3) + floor(i / 3)) * 1.5), 2, 2, 0, '#6b4442');
    // A new move every few seconds, and more pieces taken as the game goes on.
    const move = floor(s.age / 3.2),
      k = (s.age % 3.2) / 1.5;
    for (let i = 0; i < 5; i++) {
      if (i > 2 && move > i + 1) continue;
      const u = x + [-5, 5, 0, -2, 3][i] + (i === move % 5 ? 1 : 0),
        v = y - [5, 4, 7, 2, 1][i];
      box(g, u - 1, v - 4, 3, 5, ink);
      box(g, u - 1, v - 4, 2, 4, i % 2 ? '#7a4d9b' : paper);
    }
    if (k >= 1) return;
    const [who, from] = move % 2 ? [other, o] : [a, b],
      out = reach(k);
    arm(g, who, from, mix(from.x + from.dir * 8, x - from.dir * 2, out), mix(from.y - 6, y - 10, out));
  },
  plan(g, a, b, s) {
    // An easel with a card for each new hire, filled in as the talk goes on.
    const x = b.x - b.dir * 29,
      y = b.y + 4;
    disc(g, x, y, 17, 4, '#3a263f70');
    for (const d of [-1, 1]) {
      line(g, x + d * 9, y - 40, x + d * 14, y, 4, ink);
      line(g, x + d * 9, y - 40, x + d * 14, y, 2, '#c07a4e');
    }
    box(g, x - 19, y - 47, 38, 31, ink);
    box(g, x - 18, y - 46, 36, 28, steel);
    box(g, x - 17, y - 45, 34, 26, paper);
    box(g, x - 18, y - 18, 36, 2, honey);
    const shown = min(s.count, 6, 1 + floor(s.progress * 7));
    box(g, x - 4, y - 43, 9, 5, coral);
    for (let i = 0; i < shown; i++) {
      const u = x - 14 + (i % 3) * 11,
        v = y - 34 + floor(i / 3) * 8;
      line(g, x, y - 38, u + 3, v - 1, 1, '#88778a');
      box(g, u, v, 7, 5, [mint, honey, '#a693ec'][i % 3]);
    }
    arm(g, a, b, x + b.dir * 17, y - 30 + round(sin(s.age * 5) * 3), -1);
  },
  celebrate(g, a, b, s, t) {
    // The hands stay at the desk; a string of pennants goes up over it instead.
    const up = reach(s.progress, 0.2, 0.85),
      y = b.y - b.head - 8 - round(16 * up);
    for (let i = 0; i < 7; i++) {
      const u = b.x + round((i * 9 - 27) * up),
        v = y + round(5 * sin((i * PI) / 6) + sin(t * 5 + i));
      box(g, u - 4, v, 9, 2, ink);
      for (let k = 0; k < 4; k++) box(g, u - 3 + k, v + 2 + k, 7 - 2 * k, 1, [coral, honey, mint, '#a693ec'][i % 4]);
    }
    confetti(g, b.x, y + 6, s.age % 1.5, a.seed);
  },
  // The last one out of the chair: a click, and the desk is dark until they return.
  lights(g, a, b, s, t, other, { light }) {
    if (!(light?.night > 0.3)) return;
    const [x, y] = at(b, 20, -30);
    arm(g, a, b, mix(b.x + b.dir * 10, x, reach(s.progress)), mix(b.y - 14, y, reach(s.progress)));
    if (s.progress > 0.4 && s.progress < 0.8) spark(g, x + b.dir * 3, y - 6, 3);
  },
};
// Those that only one side draws, because it moves the other one's arm as well.
const joint = new Set(['highfive', 'cheer', 'coffee', 'notebook', 'chat', 'toast', 'chess']);
const mirrored = new Set(['wave', 'plan', 'celebrate', 'lights']);

// What people carry on the way to somebody. The arms belong to the walking sprite.
function carried(g, a, t) {
  const b = body(a),
    [x, y] = at(b, 18, -31);
  if (a.action === 'mug') mug(g, x, y, t);
  else if (a.action === 'notebook') notebook(g, x, y, coral);
}

export function drawSocial(g, actors, p, opts = {}) {
  const t = opts.still ? 0 : p;
  for (const a of actors) {
    // A cup somebody brought stays on the desk for a while.
    if (a.gift === 'coffee') mug(g, ...giftSpot(a), t);
    if (a.walk && a.action && !a.social) carried(g, a, t);
  }
  if (opts.still) return;
  for (const a of actors) {
    const s = a.social;
    if (!s) {
      if (opts.cat && !a.walk && !a.approval && !a.beacon && a.keyframe === undefined) {
        const b = body(a);
        if (Math.hypot(opts.cat.x - b.x, opts.cat.y - b.y) < 26) scenes.cat(g, a, b, null, t, null, opts);
      }
      continue;
    }
    if (s.role === 'viewer' && s.with === a.id) {
      const { x, y } = body(a);
      const color = s.kind !== 'watch' ? honey : s.outcome === 'passed' ? mint : s.outcome === 'failed' ? coral : steel;
      box(g, x - 3, y, 6, 9, ink);
      box(g, x - 20, y - 17, 40, 24, ink);
      box(g, x - 18, y - 15, 36, 20, '#234361');
      for (let i = 0; i < 4; i++) box(g, x - 15, y - 12 + i * 4, 9 + (floor(t * 4) + i * 11) % 22, 2, color);
    }
    const other = s.with ? actors.find((q) => q.id === s.with) : undefined;
    // At a shared station the first one there draws; on a visit, the visitor does.
    const pair = s.kind === 'chat' || s.kind === 'toast' || s.kind === 'chess' || s.kind === 'cheer';
    if (joint.has(s.kind) ? (s.role === 'host') !== pair : s.role === 'host' && !mirrored.has(s.kind)) continue;
    scenes[s.kind]?.(g, a, body(a), s, t, other, opts);
  }
}

const planter = project([337, 7]);
export function drawSocialFloor(g, actors, p, { still = false } = {}) {
  houseplant(g, planter, p, 0, still);
}
function houseplant(g, [x, y], p, droop, still = false) {
  disc(g, x, y, 9, 3, '#37172c66');
  const leaf = droop > 0.6 ? '#8f9a55' : jade,
    rim = droop > 0.6 ? '#b9b56c' : '#74cf8f';
  for (const [side, height, wide] of [[-1, 17, 9], [1, 19, 9], [-1, 25, 6], [1, 27, 5], [0, 31, 1]]) {
    const sway = still ? 0 : round(sin(p * 0.9 + height) * 0.8),
      u = x + side * wide + sway,
      v = y - height + round(droop * (height > 20 ? 10 : 7));
    line(g, x, y - 9, round((x + u) / 2), min(y - 11, v), 2, '#2a6b58');
    disc(g, u, v, 5, 4, ink);
    disc(g, u, v, 4, 3, leaf);
    line(g, u - side * 2, v - 1, u + side * 2, v + (droop > 0.6 ? 2 : -1), 1, rim);
  }
  box(g, x - 7, y - 11, 15, 4, ink);
  box(g, x - 6, y - 10, 13, 2, '#f0996c');
  box(g, x - 6, y - 8, 13, 9, ink);
  box(g, x - 5, y - 8, 11, 8, '#c9603f');
  box(g, x - 5, y - 8, 3, 8, '#e67d55');
  stripe(g, x - 5, y - 5, 11, 1, honey, 0);
}
