import { box, line, disc, stripe, slab } from './workbench.js';
import { colors, sprite } from './workers.js';
import { accessory, clothes } from './clothes.js';

const ink = '#211e38', cream = '#fff3cd', gold = '#ffc272', mint = '#85facd', coral = '#ff8271';
const { round, sin, floor } = Math;

// A worker's little habits aren't a proxy for attention or model output.
export function habit(a, t) {
  if (!t || a.keyframe !== undefined || a.action || a.cue || a.beacon || a.approval || a.accept != null) return;
  const phase = t % (11 + a.seed % 13);
  if (phase > 2.8) return;
  return ['adjust', 'sip', 'yawn', 'look', 'listen', 'swivel'][a.personality];
}

export function tail(g, a, t, y) {
  if ([1, 10, 11, 12, 15].includes(a.look)) return;
  const [, , bright, fur, dark] = colors[a.look];
  const swing = sin(t * 3 - 0.6);
  if ([3, 5, 9, 14, 17].includes(a.look)) {
    disc(g, -10, y + round(swing), 4, 4, ink);
    disc(g, -10, y + round(swing), 3, 3, bright);
    return;
  }
  for (let i = 0; i <= 6; i++) {
    const x = -8 - i * 2, h = y + round(3 * sin(i * 0.65) + swing * i * 0.85);
    const radius = a.look === 4 ? 2 : 3 + round(2 * sin(i / 2));
    disc(g, x, h, radius, radius, ink);
    disc(g, x, h, radius - 1, radius - 1, a.look === 2 && i % 2 ? dark : i >= 5 ? bright : fur);
  }
}

// The snout, glasses and headphones all turn together. Mirror locally inside
// the desk transform so that a glance still points in screen coordinates.
export function portrait(g, a, t, x, y, pose, lit) {
  const odd = habit(a, t), mirror = a.seat < 3 || (a.seat >= 6 && a.seat % 2 === 0) ? 1 : -1;
  const turn = a.glance ? a.glance !== mirror : odd === 'look' || (a.personality === 3 && t % 94 > 8 && t % 94 < 13);
  g.save();
  g.translate(x, y);
  if (turn) g.scale(-1, 1);
  g.drawImage(sprite(a), (odd === 'yawn' ? 7 : pose) * 40, 7, 40, 28, -19, -14, 40, 28);
  if ((a.look === 0 || a.look === 3) && t % 6.7 < 0.42) {
    const flick = round(3 * sin(t % 6.7 * 7.4));
    line(g, -10, -10, -10 - flick, -13 - flick, 4, ink);
    line(g, -10, -10, -10 - flick, -13 - flick, 2, colors[a.look][2]);
  }
  accessory(g, a.accessory, 0, 0);
  if (a.personality === 4) {
    const lift = odd === 'listen' ? 2 : 0;
    line(g, -12, -3, -9, -11, 3, ink);
    line(g, -9, -11, 6, -11, 3, ink);
    disc(g, -11, 2 - lift, 6, 7, ink);
    disc(g, -11, 2 - lift, 4, 5, '#465379');
    box(g, -13, -1 - lift, 2, 5, mint);
  }
  if (a.personality === 0 && a.role !== 'reviewer') {
    const h = odd === 'adjust' ? -3 : -2;
    for (const u of [-5, 5]) {
      box(g, u, h, 9, 1, ink);
      box(g, u, h + 6, 9, 1, ink);
      box(g, u, h, 1, 6, ink);
      box(g, u + 8, h, 1, 6, ink);
    }
  }
  if (odd === 'yawn') disc(g, 4, 6, 2, 2, ink);
  if (lit) {
    const shine = a.state === 'error' ? '#ffa09b' : '#b5fffd';
    box(g, 11, -3, 2, 8, shine + '50');
    box(g, 9, 4, 3, 2, shine + '65');
    if (a.personality === 0 || a.role === 'reviewer') {
      const shift = floor(t * 2) % 5;
      for (const u of [-4, 6]) line(g, u + shift, 1, u + shift + 1, -1, 1, shine);
    }
  }
  g.restore();
}

export function pocket(g, a, p, walking) {
  accessory(g, a.accessory, 1, -43);
  clothes(g, a, 2, -24);
  const gust = walking ? round(2 * sin(p * 12 - 1.4)) : 0;
  const dye = colors[a.outfit ?? a.look];
  line(g, -7, -25, -13 - gust, -21 + gust, 5, ink);
  line(g, -7, -25, -13 - gust, -21 + gust, 3, dye[6]);
  if (a.seat >= 6 && walking && !a.action) {
    box(g, -12, -33, 15, 13, ink);
    box(g, -11, -32, 13, 10, '#7d86ac');
    box(g, -10, -31, 11, 1, cream);
    disc(g, -5, -27, 2, 2, mint);
    line(g, -12, -32, -9, -24, 5, dye[6]);
    disc(g, -7, -23, 3, 2, colors[a.look][0]);
  }
  if (a.waking != null) {
    const h = round(14 * sin(a.waking * Math.PI));
    for (const d of [-1, 1]) {
      line(g, d * 9, -30, d * 16, -33 - h, 6, ink);
      line(g, d * 9, -30, d * 16, -33 - h, 4, dye[6]);
      disc(g, d * 16, -33 - h, 3, 3, colors[a.look][0]);
    }
  }
}

export function furnitureBits(g) {
  // Lacquered red telephone and a brass two-tier letter tray.
  slab(g, 50, -19, 12, 8, 4, ink, ink, ink);
  slab(g, 50, -19, 11, 7, 3, '#e95c54', '#8e3b46', '#b74944');
  line(g, 50, -21, 59, -17, 4, ink);
  line(g, 50, -22, 59, -18, 2, coral);
  disc(g, 51, -15, 2, 1, cream);
  for (const y of [-3, -7]) {
    slab(g, 39, y, 13, 8, 2, ink, '#75404a', ink);
    stripe(g, 32, y + 4, 12, 1, gold);
  }
}

function sheet(g, x, y, h, tint = cream) {
  box(g, x, y, 14, h, ink);
  box(g, x + 1, y + 1, 12, h - 2, tint);
  for (let i = 3; i < h - 2; i += 3) box(g, x + 3, y + i, 8 - i % 4, 1, '#88778a');
}

export function paperwork(g, a, t, floorSeat = false) {
  if (a.approval) {
    const x = floorSeat ? -20 : 39;
    box(g, x, -47, 2, 27, ink);
    for (let i = 0; i < 13; i++) box(g, x + 2 + i, -47 + (i >> 2), 1, 10 - (i >> 1), gold);
    box(g, x + 4, -45, 2, 5, ink);
  }
  if (!a.cue && a.accept == null) return;
  const age = a.cueAge ?? 0, drop = Math.min(1, age * 1.5);
  g.save();
  if (floorSeat) g.translate(-7, 9);
  if (a.accept != null || a.cue === 'delegate') {
    const k = a.accept ?? drop;
    const x = a.accept != null ? -30 + round(23 * k) : 33;
    const y = -24 - round(10 * sin(k * Math.PI));
    box(g, x, y, 20, 14, ink);
    box(g, x + 1, y + 1, 18, 12, '#d77f4b');
    if (a.accept == null) {
      box(g, x - 2, y + 7, 23, 10, ink);
      box(g, x, y + 9, 19, 6, '#7587a0');
      box(g, x + 1, y + 11, 4, 2, mint);
    }
    sheet(g, x + 3, y - round(6 * k), 14);
    box(g, x + 1, y + 5, 18, 8, gold);
    box(g, x + 3, y + 6, 6, 2, cream);
  } else if (a.cue === 'large-read') {
    const h = 12 + round(drop * 23);
    sheet(g, 14, -38, h);
    box(g, 12, -40, 18, 4, ink);
    box(g, 13, -39, 16, 2, cream);
    box(g, 13, -39 + h, 16, 2, gold);
  } else if (a.cue === 'edit' || a.cue === 'commit') {
    const stamp = a.cue === 'commit', x = 33 - round((1 - drop) * 16), y = -12 - round((1 - drop) * 24);
    sheet(g, x, y, 12);
    if (stamp) {
      const lift = round(Math.min(1, Math.abs(age - 0.78) * 4) * 9);
      box(g, 33, y - lift, 14, 4, ink);
      disc(g, 40, y - lift - 3, 4, 4, coral);
      if (age >= 0.78) disc(g, 41, y + 5, 3, 3, coral);
    }
  } else if (a.cue === 'compact') {
    box(g, 14, -19, 22, 16, ink);
    sheet(g, 18, -34 + round(drop * 14), 15);
    box(g, 15, -16, 20, 12, '#bf7851');
    box(g, 20, -14, 10, 4, cream);
    box(g, 13, -33 + round(drop * 13), 24, 4, gold);
  } else if (a.cue === 'testing' || a.cue === 'test-failed') {
    box(g, 21, -28, 22, 14, ink);
    box(g, 22, -27, 20, 12, '#365068');
    for (let i = 0; i < 3; i++) disc(g, 26 + i * 6, -21, 2, 3, a.cue === 'test-failed' ? coral : floor(t * 5) % 3 === i ? mint : ink);
  }
  if (a.cue === 'retry-ok') {
    const y = -31 - round(8 * Math.max(0, sin(age * 5)));
    line(g, 8, -14, 17, y, 7, ink);
    line(g, 8, -14, 17, y, 5, colors[a.outfit ?? a.look][6]);
    disc(g, 17, y, 5, 5, ink);
    disc(g, 17, y, 4, 4, colors[a.look][0]);
    for (let i = -1; i < 2; i++) line(g, 17 + 6 * i, y - 7, 17 + 9 * i, y - 10, 2, gold);
  }
  g.restore();
}
