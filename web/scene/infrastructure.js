// Recorded work as things you could pick up: parcels, stamps, trays and small
// machines on a trolley beside the worker. The tower's rooms use the same props.
import { box, disc, line, slab, stripe } from './workbench.js';
import { chair, desks, door, project } from './campus.js';
import { openWork, results, rests } from '../crew/work-log.js';

const ink = '#201c37', paper = '#fff4d8', shade = '#c9a68c', oak = '#d98f55', honey = '#ffc170', mint = '#7ff7c8',
  jade = '#2f9c84', coral = '#ff7466', steel = '#6d87a3', metal = '#3d5272', glass = '#a9e9f0';
const { round, sin, floor, min, max, PI } = Math;
const ease = (k) => k * k * (3 - 2 * k);
const part = (value, from, length) => max(0, min(1, (value - from) / length));

// Seconds a finished piece of work stays on the trolley.
export const shelfLife = 14;

function sheet(g, x, y, w, h, tint = paper) {
  box(g, x, y, w, h, ink);
  box(g, x + 1, y + 1, w - 2, h - 2, tint);
}
function rows(g, x, y, w, n, color = '#8d7b93') {
  for (let i = 0; i < n; i++) box(g, x, y + i * 3, w - (i % 2) * 3, 1, color);
}
export function parcel(g, x, y, { seal = coral, tint = '#c98350', ribbon = paper } = {}) {
  slab(g, x, y - 13, 10, 10, 8, ink, ink, ink);
  slab(g, x, y - 12, 9, 9, 6, '#edb478', tint, '#a9623f');
  stripe(g, x - 5, y - 10, 9, 1, ribbon);
  stripe(g, x - 4, y - 5, 9, 1, ribbon, -1);
  if (seal) disc(g, x, y - 4, 2, 2, seal);
}
export function crate(g, x, y, color, lit = true) {
  slab(g, x, y - 18, 21, 11, 10, ink, ink, ink);
  slab(g, x, y - 17, 20, 10, 8, lit ? color : metal, lit ? color : metal, '#2b3a56');
  stripe(g, x - 10, y - 12, 20, 1, '#fff4d855');
  for (let i = 3; i < 19; i += 4) stripe(g, x - 10 + i, y - 10 + (i >> 1), 1, 6, '#201c3766');
}
function tray(g, x, y, color) {
  slab(g, x, y - 9, 12, 11, 3, ink, ink, ink);
  slab(g, x, y - 8, 11, 10, 1, '#4a2f45', color, color);
}
function lamp(g, x, y, color, lit) {
  disc(g, x, y, 3, 3, ink);
  disc(g, x, y, 2, 2, lit ? color : metal);
  if (lit) box(g, x - 1, y - 1, 1, 1, paper);
}
// The rejection stands for a recorded failure, whatever the work was.
function rejected(g) {
  tray(g, 0, 1, coral);
  sheet(g, -7, -19, 14, 17);
  rows(g, -5, -16, 10, 4);
  line(g, -4, -14, 4, -6, 2, coral);
  line(g, 4, -14, -4, -6, 2, coral);
}

const paint = {
  read(g, phase, age, p) {
    slab(g, 0, -9, 14, 12, 3, ink, '#3f7c86', '#2f5f70');
    slab(g, 0, -13, 13, 11, 3, ink, paper, '#d67055');
    if (phase !== 'open') return slab(g, 0, -15, 12, 10, 2, honey, '#c77d3e', '#a5602f');
    // The open book turns its own pages while the read is under way.
    box(g, -12, -22, 25, 11, ink);
    box(g, -11, -22, 11, 9, paper);
    box(g, 1, -22, 11, 9, paper);
    rows(g, -9, -20, 7, 3);
    rows(g, 3, -20, 7, 3);
    const turn = floor(p * 8) % 26;
    if (turn < 8) box(g, 9 - turn * 2, -24, 3, 10, '#fffdf2');
  },
  search(g, phase, age, p) {
    sheet(g, -13, -27, 27, 24, '#294764');
    const nodes = [[-9, -15], [-1, -21], [-1, -9], [8, -23], [8, -17], [8, -8]];
    for (const [a, b] of [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5]]) line(g, ...nodes[a], ...nodes[b], 1, '#79b7cf');
    const at = phase === 'open' ? floor(p * 1.6) % nodes.length : 4;
    nodes.forEach(([x, y], i) => disc(g, x, y, 2, 2, i === at ? honey : mint));
    const [x, y] = nodes[at];
    line(g, x + 4, y + 4, x + 10, y + 10, 4, ink);
    line(g, x + 4, y + 4, x + 10, y + 10, 2, oak);
    disc(g, x, y, 6, 6, ink);
    disc(g, x, y, 5, 5, honey);
    disc(g, x, y, 4, 4, '#93dbe4');
    disc(g, x, y, 2, 2, i2(at));
    box(g, x - 3, y - 3, 2, 1, paper);
  },
  edit(g, phase, age, p) {
    sheet(g, -9, -24, 18, 21, '#e6d3bb');
    sheet(g, -11, -26, 18, 21);
    rows(g, -8, -23, 11, 6);
    // Highlighter and margin notes in three inks.
    const marks = [[-8, -20, 9, '#ffd45f'], [-8, -14, 6, '#8be8c9'], [-6, -8, 8, '#ff9d92']];
    const n = phase === 'open' ? 1 + (floor(p * 1.4) % 3) : 3;
    for (const [x, y, w, color] of marks.slice(0, n)) box(g, x, y, w, 2, color + 'c0');
    for (let i = 0; i < n; i++) box(g, 5, -22 + i * 6, 5, 4, [coral, mint, honey][i]);
    if (phase !== 'open') return;
    const x = -5 + (floor(p * 7) % 9), y = -21 + n * 5;
    line(g, x, y, x + 8, y - 8, 4, ink);
    line(g, x + 1, y - 1, x + 8, y - 8, 2, honey);
  },
  create(g, phase, age, p) {
    sheet(g, -10, -27, 20, 23);
    box(g, 4, -26, 5, 5, shade);
    line(g, 4, -26, 9, -21, 1, ink);
    if (phase === 'open') {
      rows(g, -7, -20, 11, 1 + (floor(p * 3) % 5));
      return;
    }
    rows(g, -7, -20, 11, 5);
    // A folded corner and a star: this sheet did not exist before.
    disc(g, -7, -25, 4, 4, ink);
    box(g, -10, -26, 7, 2, honey);
    box(g, -8, -28, 2, 7, honey);
  },
  test(g, phase, age, p) {
    slab(g, 1, -25, 17, 13, 17, ink, ink, ink);
    slab(g, 1, -24, 16, 12, 15, '#a7c8cf', '#5b8da0', '#41697f');
    stripe(g, 0, -13, 13, 5, ink);
    lamp(g, 6, -25, phase === 'done' ? mint : honey, phase !== 'open' || floor(p * 5) % 2);
    if (phase === 'open') {
      const k = floor(p * 9) % 12;
      box(g, 2 + (k >> 1), -12 + (k >> 2), 5, 3, paper);
      for (let i = 0; i < 3; i++) box(g, -8 + i * 3, -15 + i, 2, 2, floor(p * 6) % 3 === i ? mint : ink);
      return;
    }
    sheet(g, -15, -9, 15, 13);
    rows(g, -13, -7, 10, 3);
    if (phase !== 'done') return;
    // The stamp falls once and leaves its mark.
    const fall = part(age, 0.3, 0.35), lift = part(age, 1.1, 0.5);
    if (fall === 1) {
      box(g, -13, -5, 11, 6, jade);
      line(g, -10, -3, -8, -1, 1, paper);
      line(g, -8, -1, -5, -4, 1, paper);
    }
    if (lift < 1) {
      const y = -34 + round(24 * ease(fall)) - round(22 * ease(lift));
      box(g, -14, y + 3, 13, 5, ink);
      box(g, -13, y + 4, 11, 3, oak);
      disc(g, -8, y, 3, 4, ink);
      disc(g, -8, y, 2, 3, coral);
    }
  },
  commit(g, phase, age) {
    if (phase === 'open') {
      slab(g, 0, -13, 10, 10, 8, ink, ink, ink);
      slab(g, 0, -12, 9, 9, 6, '#6d4438', '#c98350', '#a9623f');
      return sheet(g, -5, -22, 11, 11);
    }
    parcel(g, 0, 0, { seal: age > 0.8 ? coral : null });
    const drop = part(age, 0.3, 0.5), lift = part(age, 1, 0.5);
    if (lift === 1) return;
    const y = -30 + round(24 * ease(drop)) - round(22 * ease(lift));
    disc(g, 0, y, 3, 2, honey);
    box(g, -1, y - 7, 3, 7, oak);
  },
  push(g, phase, age, p) {
    slab(g, 0, -9, 13, 12, 5, ink, metal, '#2b3a56');
    const k = phase === 'open' ? 0 : ease(part(age, 0.5, 1.3)), y = -13 - round(54 * k);
    // A glass tube with brass collars. The capsule only leaves once it was sent.
    box(g, -7, -66, 15, 58, '#201c3777');
    if (k < 1) {
      box(g, -5, y - 9, 11, 11, ink);
      box(g, -4, y - 8, 9, 9, oak);
      box(g, -4, y - 5, 9, 2, paper);
    }
    box(g, -6, -66, 13, 58, '#a9e9f030');
    box(g, -5, -65, 2, 56, '#eaffff70');
    for (const h of [-67, -38, -11]) {
      box(g, -8, h, 17, 4, ink);
      box(g, -7, h + 1, 15, 2, honey);
    }
    if (phase === 'open') lamp(g, 11, -11, honey, floor(p * 3) % 2);
    else if (k === 1) lamp(g, 11, -11, mint, true);
  },
  pr(g, phase, age) {
    if (phase === 'done' && age >= parcels) {
      // Gone by elevator; only the signed delivery note stays behind.
      sheet(g, -8, -15, 17, 13);
      rows(g, -5, -12, 9, 3);
      return lamp(g, 11, -9, mint, true);
    }
    parcel(g, 0, 0, { seal: null, ribbon: mint });
    sheet(g, -3, -24, 14, 10, phase === 'open' ? '#e6d3bb' : paper);
    // Two tracks joining, on the delivery note.
    line(g, 0, -17, 4, -17, 1, jade);
    line(g, 0, -21, 5, -18, 1, coral);
    disc(g, 6, -17, 1, 1, jade);
  },
  review(g, phase, age, p) {
    sheet(g, -11, -26, 20, 23);
    rows(g, -8, -23, 13, 6);
    const n = phase === 'open' ? floor(p * 1.2) % 4 : 3;
    for (let i = 0; i < n; i++) {
      const y = -21 + i * 6;
      line(g, -8, y, 2 - i * 2, y, 1, coral);
      disc(g, 6, y - 1, 2, 2, coral);
    }
    const x = phase === 'open' ? -4 + round(4 * sin(p * 5)) : 3, y = phase === 'open' ? -19 + n * 4 : -3;
    line(g, x, y, x + 10, y - 9, 4, ink);
    line(g, x + 1, y - 1, x + 10, y - 9, 2, '#e4454b');
    box(g, x, y, 2, 2, paper);
  },
  container(g, phase, age, p) {
    // A tabletop gantry that lowers one steel box.
    const k = phase === 'open' ? 0.35 + 0.2 * sin(p * 2) : ease(part(age, 0.2, 1.4)), y = round(-14 + 14 * k);
    crate(g, -2, y + 1, '#38a893');
    for (const x of [-15, 16]) {
      box(g, x - 1, -38, 4, 39, ink);
      box(g, x, -37, 2, 37, honey);
    }
    box(g, -16, -41, 36, 5, ink);
    box(g, -15, -40, 34, 3, '#e98a4e');
    line(g, 2, -36, 2, y - 15, 1, ink);
    box(g, -1, y - 17, 7, 3, honey);
  },
  deploy(g, phase, age, p) {
    slab(g, 0, -7, 14, 13, 3, ink, metal, '#2b3a56');
    const k = phase === 'open' ? 0 : ease(part(age, 0.4, 2.2)), y = -5 - round(96 * k);
    if (k >= 1) return lamp(g, 0, -4, mint, true);
    if (k > 0) for (let i = 0; i < 4; i++) disc(g, round(3 * sin(p * 9 + i * 2)), y + 4 + i * 4, 4 - i, 2, i < 2 ? honey : '#e9d9d6a0');
    for (const d of [-1, 1]) line(g, d * 3, y - 6, d * 7, y, 3, coral);
    box(g, -4, y - 18, 9, 18, ink);
    box(g, -3, y - 17, 7, 16, paper);
    box(g, -1, y - 20, 3, 4, coral);
    disc(g, 0, y - 12, 2, 2, '#4d9fc0');
    if (phase === 'open') lamp(g, 10, -8, honey, floor(p * 3) % 2);
  },
  cloud(g, phase, age, p) {
    line(g, 0, -10, -6, 0, 2, ink);
    line(g, 0, -10, 7, 0, 2, ink);
    line(g, 0, -10, 1, 1, 2, steel);
    for (let i = 0; i < 6; i++) line(g, -9 + i * 2, -23 + i, -6 + i * 2, -14 + i, 3, i ? '#cfe3ea' : ink);
    line(g, 0, -15, 8, -25, 1, honey);
    disc(g, 8, -25, 2, 2, coral);
    const n = phase === 'open' ? 1 + (floor(p * 4) % 3) : 3;
    for (let i = 0; i < n; i++) line(g, 12 + i * 4, -31 - i * 3, 15 + i * 4, -26 - i * 3, 1, phase === 'open' ? honey : mint);
  },
  network(g, phase, age, p) {
    slab(g, 0, -14, 17, 12, 9, ink, ink, ink);
    slab(g, 0, -13, 16, 11, 7, '#54708f', '#3a516f', '#2b3a56');
    for (let i = 0; i < 4; i++)
      stripe(g, -8 + i * 4, -5 + i * 2, 3, 3, phase === 'done' || floor(p * 7) % 4 === i ? mint : ink);
    const k = phase === 'open' ? (p * 0.9) % 1 : 1;
    line(g, 8, -4, 18, 2, 2, ink);
    line(g, 8, -5, 18, 1, 1, coral);
    if (k < 1) box(g, 7 + round(10 * k), -7 + round(6 * k), 4, 3, honey);
  },
  research(g, phase, age, p) {
    if (phase !== 'open') {
      // The evening paper, folded: something came back.
      slab(g, 0, -10, 17, 14, 2, paper, shade, '#a98774');
      stripe(g, -9, -4, 14, 2, ink);
      stripe(g, -5, -7, 13, 1, '#8d7b93');
      return slab(g, 5, -6, 5, 4, 0, '#7fa6a8');
    }
    box(g, -11, -28, 23, 18, ink);
    box(g, -10, -27, 21, 16, oak);
    box(g, -8, -25, 17, 12, '#1d3b4b');
    disc(g, 0, -19, 5, 5, '#5cc6cb');
    const dx = round(4 * sin(p * 2));
    line(g, dx, -23, dx, -15, 1, '#1d3b4b');
    box(g, -5, -19, 11, 1, '#1d3b4b');
    box(g, -6, -10, 13, 4, ink);
    slab(g, 0, -7, 12, 9, 2, '#c4a58f', ink, ink);
  },
  compact(g, phase, age, p) {
    const shut = phase === 'open' ? 0 : ease(part(age, 0.2, 0.9)), dip = phase === 'open' ? round(2 * sin(p * 5)) : 14;
    box(g, -13, -16, 27, 17, ink);
    if (dip < 14) sheet(g, -8, -25 + dip, 15, 13);
    box(g, -12, -15, 25, 15, '#b97a51');
    box(g, -12, -15, 25, 2, '#dc9f6d');
    box(g, -6, -10, 13, 6, paper);
    box(g, -4, -8, 8, 1, '#8d7b93');
    box(g, -14, -31 + round(13 * shut), 29, 5, ink);
    box(g, -13, -30 + round(13 * shut), 27, 3, honey);
  },
  job: machine,
};
const i2 = (at) => (at % 2 ? mint : honey);
// A clockwork machine that needs nobody at the crank.
function machine(g, phase, age, p) {
  slab(g, 0, -15, 14, 12, 12, ink, ink, ink);
  slab(g, 0, -14, 13, 11, 10, '#c9855a', '#8f5148', '#6b3c43');
  const run = phase === 'open', turn = run ? p * 3 : 0;
  disc(g, 6, -3, 5, 5, ink);
  disc(g, 6, -3, 4, 4, honey);
  for (let i = 0; i < 4; i++) {
    const a = turn + (i * PI) / 2;
    line(g, 6, -3, round(6 + 5 * Math.cos(a)), round(-3 + 5 * sin(a)), 2, '#9c5a34');
  }
  disc(g, 6, -3, 1, 1, ink);
  box(g, -7, -22, 5, 10, ink);
  box(g, -6, -21, 3, 8, steel);
  if (run && p) {
    const k = (p * 0.8) % 1;
    disc(g, -5 + round(3 * sin(p * 2)), -25 - round(10 * k), 1 + round(2 * k), 1 + round(k), k < 0.6 ? '#f2dfe590' : '#f2dfe540');
  }
  lamp(g, -6, -4, mint, run);
}

// Bottom centre at 0,0. `phase` is open, done, failed or ended; `age` and `p` are seconds.
export function workProp(g, kind, phase, age = Infinity, p = 0) {
  if (phase === 'failed') return rejected(g);
  paint[kind]?.(g, phase, age, p);
}
function trolley(g) {
  for (const [x, y] of [[-13, -6], [13, -6], [0, 0]]) {
    line(g, x, y - 12, x, y, 3, ink);
    box(g, x - 1, y - 11, 1, 10, honey);
    disc(g, x, y + 1, 2, 1, ink);
  }
  slab(g, 0, -28, 17, 17, 3, ink, ink, ink);
  slab(g, 0, -27, 16, 16, 1, '#ffcb86', '#c27751', '#995545');
}
function seat(i) {
  const [x, y] = project(chair(i));
  return [x, y, i < desks.length ? (i < 3 ? 1 : -1) : i % 2 ? -1 : 1];
}

// The newest thing worth showing: open work first, else the last recorded result.
export function currentWork(actor, now) {
  const open = openWork(actor).filter((c) => c.kind && !c.background).sort((a, b) => a.at - b.at).at(-1);
  if (open) return { ...open, phase: 'open' };
  const last = results(actor).at(-1);
  if (last && now >= last.at && now - last.at < shelfLife * 1000) return { ...last, phase: last.result };
}
const parcels = 3.2;
// A piece of work on its trolley, or on the floor beside a cushion. With `atDesk` null
// it is the work alone, for a trolley that is already there.
function stand(g, atDesk, kind, phase, age, p) {
  if (atDesk) {
    trolley(g);
    g.translate(0, -13);
  } else if (atDesk === false) {
    disc(g, 0, 0, 11, 4, '#33274755');
    g.scale(0.7, 0.7);
  }
  if (kind) workProp(g, kind, phase, age, p);
}
// Draws each kind of work once per frame, however many people have it beside them.
// Finished work keeps its picture; only a result that is still settling is drawn afresh.
export function createStands() {
  const shelf = new Map();
  return function draw(g, atDesk, kind, phase, age, p) {
    if (atDesk && kind) {
      draw(g, true);
      g.translate(0, -13);
      return draw(g, null, kind, phase, age, p);
    }
    const settled = !kind || phase === 'failed' || (phase === 'done' && age >= parcels);
    if (!settled && phase !== 'open') return stand(g, atDesk, kind, phase, age, p);
    const key = `${atDesk}|${kind}|${phase}`, moment = settled ? 0 : p;
    let own = shelf.get(key);
    if (!own) {
      const sprite = document.createElement('canvas');
      sprite.width = 80;
      sprite.height = 112;
      shelf.set(key, (own = { sprite, g: sprite.getContext('2d') }));
    }
    if (own.moment !== moment) {
      own.moment = moment;
      own.g.setTransform(1, 0, 0, 1, 0, 0);
      own.g.clearRect(0, 0, 80, 112);
      own.g.translate(40, 96);
      stand(own.g, atDesk, kind, phase, age, p);
    }
    g.drawImage(own.sprite, -40, -96);
  };
}
// Everything below is in the studio's coordinates.
const shown = (a) => !a.absent && a.state !== 'offline' && a.seat !== undefined;
function workOf(a, now) {
  const work = shown(a) && !rests(a) ? currentWork(a, now) : undefined;
  if (!work) return;
  const [sx, sy, dir] = seat(a.seat), atDesk = a.seat < desks.length;
  return { work, atDesk, x: sx + dir * (atDesk ? 73 : 21), y: sy + (atDesk ? 11 : 13) };
}
const ageOf = (work, now, still) => (still ? Infinity : max(0, (now - work.at) / 1000));
// How long ago a finished pull request left for review, if that is what this is.
const sentFor = (work, age) => (work.phase === 'done' && work.kind === 'pr' ? age : Infinity);
// The machine beside whoever has jobs in the background: where it stands, its top, how many
// jobs it stands for and since when the oldest runs, if that was recorded.
export function jobOf(a) {
  if (!shown(a)) return;
  let count = 0, at;
  for (const call of a.openTools ?? []) if (call.background) {
    count++;
    if (call.at && !(at <= call.at)) at = call.at;
  }
  if (!count) return;
  const [sx, sy, dir] = seat(a.seat), atDesk = a.seat < desks.length;
  return atDesk
    ? { count, at, atDesk, x: sx + dir * 51, y: sy + 20, top: sy - 8 }
    : { count, at, atDesk, x: sx - dir * 30, y: sy - 5, top: sy - 20 };
}
// The trolleys and machines that stand on the floor, as { walk, draw } to be painted in turn
// with the people: whoever is nearer covers them.
export function standing(g, actors, p, { still = false, now, stands = stand } = {}) {
  if (!Number.isFinite(now)) return [];
  if (still) p = 0;
  const props = [], put = (x, y, paint) => props.push({
    walk: { x, y },
    draw() {
      g.save();
      g.translate(x, y);
      paint();
      g.restore();
    },
  });
  for (const a of actors) {
    const job = jobOf(a);
    if (job) put(job.x, job.y, () => {
      if (!job.atDesk) g.scale(0.7, 0.7);
      machine(g, 'open', 0, p);
    });
    const at = workOf(a, now);
    if (!at) continue;
    const { work, atDesk, x, y } = at, age = ageOf(work, now, still);
    put(x, y, () => stands(g, atDesk, sentFor(work, age) >= parcels ? work.kind : undefined, work.phase, age, p));
  }
  return props;
}
// A pull request leaves by elevator, for the review desk in the tower's Git archive. It flies
// over everything else.
export function drawParcels(g, actors, p, { still = false, now } = {}) {
  if (!Number.isFinite(now) || still) return;
  const [gateX, gateY] = project(door);
  for (const a of actors) {
    const at = workOf(a, now);
    if (!at) continue;
    const { work, x, y } = at, sent = sentFor(work, ageOf(work, now, still));
    if (sent >= parcels) continue;
    const k = ease(part(sent, 0.4, parcels - 0.4)),
      u = round(x + (gateX - x) * k),
      v = round(y - 13 + (gateY - y + 13) * k - 150 * k * (1 - k));
    for (let i = 1; i < 6 && k > i / 40; i++) {
      const q = k - i / 40;
      box(g, round(x + (gateX - x) * q), round(y - 18 + (gateY - y + 13) * q - 150 * q * (1 - q)), 3, 2, i < 3 ? mint : '#7ff7c877');
    }
    g.save();
    g.translate(u, v);
    workProp(g, 'pr', 'done', 0, p);
    g.restore();
  }
}
export const palette = { ink, paper, shade, oak, honey, mint, jade, coral, steel, metal, glass };
