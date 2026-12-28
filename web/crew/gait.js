// Draws whoever is on their feet: an eight-frame walk in four directions, with
// starts, stops, turns, loads in both arms and reactions while standing.
import { box, line, disc } from '../scene/workbench.js';
import { builds, colors, drawHead, moods } from './workers.js';
import { bag, clothes } from './clothes.js';
import { brush, carton, dossier, earsOf, mood, plan, reactionAge, wear } from './life.js';

const ink = '#201d33', cream = '#fff4cd', gold = '#ffbf56', berry = '#db5367';
const { round, sin, cos, floor, min, max, abs, PI } = Math;
const clamp = (k) => max(0, min(1, k));
const frames = 8;

// Seconds for each transition when the world does not report its progress.
const starting = 0.18, stopping = 0.26, turned = 0.16;

// Memory between frames, by actor: distance covered and when the last changes were.
// Drawing the same moment twice, on another canvas for instance, changes nothing.
const tracks = new WeakMap();
const facesAway = ({ walk, action }) => (walk.moving ? walk.hu + walk.hv < 0 : action === 'train');
function track(a, p) {
  const { walk } = a,
    u = walk.u ?? 0,
    v = walk.v ?? 0,
    away = facesAway(a);
  let s = tracks.get(a);
  const passed = s ? p - s.p : -1;
  // A jump in time, or a new outing, has no motion to carry over.
  if (passed < 0 || passed > 0.7) {
    s ??= {};
    Object.assign(s, {
      p, u, v, away, dir: walk.dir, moving: walk.moving, way: abs(u + v), speed: 0,
      started: -9, stopped: -9, turned: -9, wasAway: away, wasDir: walk.dir,
    });
    tracks.set(a, s);
    return s;
  }
  const far = abs(u - s.u) + abs(v - s.v);
  if (walk.moving) {
    // A new trip may begin elsewhere. Nobody covers this much in one frame.
    if (far < 60) s.way += far;
    if (passed > 0) s.speed += (far / passed - s.speed) * 0.3;
  } else s.speed = 0;
  if (walk.moving !== s.moving) s[walk.moving ? 'started' : 'stopped'] = p;
  if (away !== s.away || walk.dir !== s.dir) {
    s.turned = p;
    s.wasAway = s.away;
    s.wasDir = s.dir;
  }
  s.moving = walk.moving;
  s.away = away;
  s.dir = walk.dir;
  s.p = p;
  s.u = u;
  s.v = v;
  return s;
}
// Whether we see the back of someone, halfway through a turn too.
export function bearing(a, p) {
  const s = track(a, p),
    k = a.motion?.turn ?? (p - s.turned) / turned;
  return k < 0.5 ? s.wasAway : s.away;
}

// One picture of a body. Offsets are pixels from the feet, facing right.
const f = {
  away: false, straight: false, stride: 0, phase: 0, slope: 0.5, spread: 4, together: false,
  lean: 0, roll: 0, rise: 0, crouch: 0, jump: 0, hem: 0, head: 0, nod: 0, over: false, near: null, far: null,
};
const nearHand = [0, 0], farHand = [0, 0];
function neutral() {
  f.away = f.straight = f.together = f.over = false;
  f.stride = f.phase = f.lean = f.roll = f.rise = f.crouch = f.jump = f.hem = f.head = f.nod = 0;
  f.slope = 0.5;
  f.near = f.far = null;
}
function near(x, y) {
  nearHand[0] = round(x);
  nearHand[1] = round(y);
  f.near = nearHand;
}
function far(x, y) {
  farHand[0] = round(x);
  farHand[1] = round(y);
  f.far = farHand;
}

// A foot on the ground stays there while the body passes over it. The other half of
// the cycle it swings forward. `reach` and `height` are where that puts it.
let reach = 0, height = 0, pitch = 0;
function footing(phase) {
  phase -= floor(phase);
  if (phase < 0.5) {
    reach = f.stride * (1 - 4 * phase);
    height = 0;
    pitch = phase < 0.07 ? 1 : phase > 0.4 ? -1 : 0;
  } else {
    const k = floor((phase - 0.5) * frames) / (frames / 2) + 1 / frames;
    reach = f.stride * (1 - 2 * cos((k * PI) / 2) ** 2);
    height = round((f.stride > 5 ? 5 : 3) * sin(k * PI));
    pitch = k > 0.7 ? 1 : -1;
  }
}
const cloth = '#4c5978', shade = '#35435f', horn = '#ffa947';
function foot(g, kind, x, y, dye, near) {
  // Heel first, toes last: one of the two halves is off the floor.
  const toe = pitch > 0 ? 2 : 0,
    heel = pitch < 0 ? 2 : 0;
  if (kind === 'claw') {
    box(g, x - 3, y - 3 - heel, 5, 4, ink);
    box(g, x + 1, y - 3 - toe, 7, 4, ink);
    box(g, x - 2, y - 2 - heel, 3, 2, horn);
    box(g, x + 1, y - 2 - toe, 5, 2, horn);
    box(g, x + 3, y - 1 - toe, 1, 1, '#b65f37');
    return;
  }
  if (kind === 'web') {
    box(g, x - 4, y - 3 - heel, 6, 4, ink);
    box(g, x + 1, y - 3 - toe, 9, 4, ink);
    box(g, x - 3, y - 2 - heel, 5, 2, dye);
    box(g, x + 1, y - 2 - toe, 8, 2, dye);
    for (const d of [4, 7]) box(g, x + d, y - toe - 1, 1, 1, ink);
    return;
  }
  if (kind === 'hoof') {
    box(g, x - 3, y - 5 - heel, 9, 6 + heel - toe, ink);
    box(g, x - 2, y - 4 - heel, 6, 3, '#6d5262');
    box(g, x - 1, y - 4 - heel, 3, 1, '#a58793');
    box(g, x + 1, y - 1, 1, 1, '#a58793');
    return;
  }
  const long = kind === 'long' ? 4 : 0,
    tall = kind === 'boot' ? 2 : 0;
  box(g, x - 4, y - 5 - tall - heel, 6, 6 + tall, ink);
  box(g, x + 1, y - 5 - toe, 6 + long, 6, ink);
  box(g, x - 3, y - 4 - tall - heel, 5, 3 + tall, dye);
  box(g, x + 1, y - 4 - toe, 5 + long, 3, dye);
  box(g, x - 3, y - 1 - heel, 5, 1, cream);
  box(g, x + 1, y - 1 - toe, 5 + long, 1, cream);
  if (near) box(g, x + 1, y - 4 - toe, 2, 1, cream);
}
function leg(g, n, dye, isNear) {
  const { leg: length, shoe } = builds[n],
    side = isNear === f.away ? 1 : -1;
  footing(f.together ? 0.25 : f.phase + (isNear ? 0 : f.offset));
  const lift = f.together ? f.jump : height + f.jump,
    x = round(side * f.spread + reach),
    y = round((isNear ? 0 : -2) + reach * f.slope) - lift;
  const hx = round(side * f.spread * 0.7 + f.roll * 0.5),
    hy = -length - f.rise - f.jump + f.crouch - 1,
    ax = x - 1,
    ay = y - 4;
  const kx = round((hx + ax) / 2 + (height ? 4 : 1) + f.crouch * 0.6),
    ky = round((hy + ay) / 2);
  const bare = shoe === 'claw',
    size = bare ? 4 : shoe === 'hoof' ? 5 : 7;
  line(g, hx, hy, kx, ky, size, ink);
  line(g, kx, ky, ax, ay, size, ink);
  const color = bare ? '#d9783b' : isNear ? cloth : shade;
  line(g, hx, hy, kx, ky, size - 2, color);
  line(g, kx, ky, ax, ay, size - 2, color);
  if (isNear && !bare) line(g, kx - 1, ky - 2, ax - 1, ay - 1, 1, '#7583a4');
  foot(g, shoe, x, y, shoe === 'web' ? (n === 15 ? horn : colors[n][n === 1 ? 2 : 3]) : dye, isNear);
}

// Sleeves end in paws. Birds have feathers instead, spread out a little.
function arm(g, n, x, y, hand, swing, dyes, isNear) {
  const [paw, blush, bright, fur, dark] = colors[n];
  const length = min(12, builds[n].chest * 0.72);
  const wing = n === 4 || n === 12 || n === 15;
  const out = wing && !hand ? (isNear === f.away ? 2 : -2) : 0;
  const hx = hand ? hand[0] : round(x + swing + out),
    hy = hand ? hand[1] : round(y + length - abs(swing) * 0.35);
  // The elbow falls below a straight line, and behind it on the way up.
  const ex = hand ? round((x + hx) / 2 - (hy < y ? -2 : 1)) : round(x - 1 + swing * 0.25),
    ey = hand ? round((y + hy) / 2 + (hy < y ? 1 : 3)) : round(y + length * 0.55);
  line(g, x, y, ex, ey, wing ? 8 : 7, ink);
  line(g, ex, ey, hx, hy, 7, ink);
  disc(g, hx, hy, wing ? 3 : 4, wing ? 4 : 3, ink);
  const main = wing ? (isNear ? fur : dark) : isNear ? dyes[6] : dyes[7];
  line(g, x, y, ex, ey, wing ? 6 : 5, main);
  line(g, ex, ey, hx, hy, 5, main);
  line(g, x - 1, y - 1, ex - 1, ey - 1, 1, wing ? bright : dyes[5]);
  if (wing) {
    disc(g, hx, hy, 2, 3, isNear ? dark : ink);
    box(g, hx - 1, hy, 1, 3, bright);
    return;
  }
  disc(g, hx, hy, 3, 2, blush);
  disc(g, hx, hy - 1, 3, 1, paw);
}

// From the shoulders down, a row at a time: the top leans and the hem comes after.
function torso(g, n, dyes, y) {
  const { chest, top, hip } = builds[n];
  const [, , , , , l, m, d] = dyes;
  for (let i = -1; i <= chest; i++) {
    const k = i / chest,
      half = round(top + (hip - top) * max(0, k)) - (i < 1 ? 2 - max(0, i) : i > chest - 2 ? 1 : 0),
      x = round((f.lean + f.roll) * (1 - k)) + (k > 0.65 ? f.hem : 0);
    box(g, x - half - 1, y + i, 2 * half + 3, 1, ink);
    if (i < 0 || i === chest) continue;
    box(g, x - half, y + i, 2 * half + 1, 1, d);
    if (i < chest - 2) box(g, x - half + (f.away ? 1 : 3), y + i, 2 * half - 3, 1, m);
    else if (i === chest - 2) box(g, x - half + 1, y + i, 2 * half - 1, 1, l);
  }
  // Fur or cloth catches the light on the shoulders.
  const x = f.lean + f.roll;
  box(g, x - top + 3, y + 1, 2 * top - 6, 1, l);
}
function front(g, a, y, chest) {
  const x = 1 + round((f.lean + f.roll) * 0.5),
    v = y + max(7, round(chest * 0.55));
  if (!f.hem) return clothes(g, a, x, v);
  // The lower half of the cloth follows the hips.
  for (const [from, height, shift] of [[v - 20, 21, 0], [v + 1, 14, f.hem]]) {
    g.save();
    g.beginPath();
    g.rect(-26, from, 52, height);
    g.clip();
    clothes(g, a, x + shift, v);
    g.restore();
  }
}
// The same garments from behind.
function rear(g, { garment }, dyes, y, { chest, top }) {
  const [, , , , , l, m, d] = dyes;
  const x = round((f.lean + f.roll) * 0.5);
  if (garment === 1) {
    box(g, x - 7, y + 2, 15, 8, cream);
    box(g, x - 6, y + 8, 13, 1, d);
  } else if (garment === 2) {
    box(g, x - 7, y + chest - 8, 15, 7, '#32496b');
    line(g, x - 5, y + 1, x + 4, y + chest - 7, 3, '#496f94');
    line(g, x + 5, y + 1, x - 4, y + chest - 7, 3, '#496f94');
    for (const u of [-5, 4]) box(g, x + u, y + chest - 7, 2, 2, gold);
  } else if (garment === 3) for (let i = 3; i < chest - 2; i += 4) box(g, x - top + 2, y + i, 2 * top - 3, 2, cream);
  else if (garment === 4) {
    box(g, x - top + 1, y + chest - 8, 2 * top - 1, 5, gold);
    box(g, x - 4, y + chest - 10, 9, 8, ink);
    box(g, x - 3, y + chest - 9, 7, 6, berry);
    box(g, x - 3, y + chest - 9, 7, 1, '#ff9b8d');
  } else if (garment === 5) {
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 2; j++) box(g, x - 7 + i * 5, y + 3 + j * 5, 5, 5, [l, '#e07861', d, m][(i + 2 * j) % 4]);
  } else {
    // A hood folded over the yoke.
    disc(g, x, y + 3, 7, 4, d);
    disc(g, x, y + 2, 6, 3, l);
    box(g, x, y + 7, 1, chest - 9, d);
  }
}
function pack(g, a, x, y, behind) {
  // The bag of someone who has no desk to leave it at.
  box(g, x - 8, y - 6, 16, 14, ink);
  box(g, x - 7, y - 5, 14, 11, '#7d86ac');
  box(g, x - 7, y - 5, 14, 2, '#abb3d1');
  box(g, x - 6, y + 1, 12, 4, '#626a92');
  disc(g, x, y + 1, 2, 2, behind ? gold : '#85facd');
}

const luggage = new Set(['folder', 'book', 'box', 'plan', 'papers']);
function load(g, kind, x, y, t, standing) {
  if (kind === 'book') {
    box(g, x - 1, y - 11, 21, 14, ink);
    for (const u of [x, x + 10]) {
      box(g, u, y - 10, 9, 11, cream);
      for (let i = -8; i <= -2; i += 3) box(g, u + 2, y + i, 5, 1, '#a27969');
    }
    box(g, x, y + 1, 19, 2, '#d5574a');
    const page = floor(t * 9) % 40;
    if (standing && page < 8) box(g, x + 15 - page * 2, y - 12, 3, 10, '#fff8e4');
  } else if (kind === 'papers') dossier(g, x - 2, y - 11, t);
  else if (kind === 'box') carton(g, x - 2, y - 10, standing && t < 1.2 ? 2 : 0);
  else if (kind === 'plan') plan(g, x - 1, y - 14, standing ? clamp(t * 1.8) : 0);
  else {
    box(g, x, y - 10, 17, 13, ink);
    box(g, x + 1, y - 11, 7, 3, ink);
    box(g, x + 2, y - 10, 5, 2, gold);
    box(g, x + 2, y - 8, 13, 2, cream);
    box(g, x + 1, y - 7, 15, 9, '#d59b38');
    box(g, x + 1, y - 7, 15, 1, '#f0bd58');
    box(g, x + 10, y - 4, 4, 1, cream);
  }
}

// Limbs and clothes in the right order for the side we see. Returns nothing; the
// head is up to the caller. `cargo` is an action that fills both arms.
function body(g, n, dyes, a, cargo, t, standing) {
  const { chest, top, leg: length } = builds[n],
    y = -length - chest - f.rise - f.jump + f.crouch;
  const lean = f.lean + f.roll,
    side = f.away ? -1 : 1;
  const nx = lean - side * (top - 3),
    fx = lean + side * (top - 3),
    sy = y + 4;
  footing(f.phase);
  const stride = f.together ? 0 : reach;
  const hold = y + round(chest * 0.6);
  const chosen = a?.lookExtras?.bag ?? 0,
    rucksack = a && !chosen && a.hasDesk === false && a.walk?.moving && !cargo;
  if (cargo && f.away) load(g, cargo, 3 + lean, hold, t, standing);
  if (rucksack && !f.away) pack(g, a, lean - top + 1, y + 8, false);
  arm(g, n, fx, sy - 1, f.far, stride * 0.7, dyes, false);
  leg(g, n, dyes[7], false);
  leg(g, n, dyes[6], true);
  torso(g, n, dyes, y);
  if (f.away) {
    rear(g, a ?? {}, dyes, y, builds[n]);
    if (chosen) bag(g, chosen, chosen === 3 ? lean : lean + top - 1, y + (chosen === 3 ? 1 : 9));
    if (rucksack) pack(g, a, lean, y + 8, true);
    if (a) brush(g, a, t, -2, y + chest - 2);
  } else if (a) front(g, a, y, chest);
  else {
    const [, , , , , l, , d] = dyes;
    box(g, 1, y + 2, 2, chest - 4, l);
    box(g, 5, y + chest - 6, 4, 3, d);
  }
  if (cargo && !f.away) load(g, cargo, 10 + lean, hold, t, standing);
  if (!f.over) arm(g, n, nx, sy, f.near, stride * -0.7, dyes, true);
  return y;
}
const crown = (n) => (n === 15 || n === 12 ? 8 : 10);

// A still body for the sprite sheet: two steps and a stand, then the same carrying.
// Returns how far the head moves from its usual place.
export function mannequin(g, n, outfit, pose) {
  const { leg: length, chest, step } = builds[n],
    still = pose % 3 === 2;
  neutral();
  f.offset = 0.5;
  f.spread = spreadOf(n);
  f.slope = 0;
  f.together = still;
  f.stride = still ? 0 : step * 0.7;
  f.phase = pose % 3 === 1 ? 0.5 : 0;
  if (pose > 2) {
    const dip = pose === 3 ? 1 : 0;
    near(16, -27 + dip);
    far(18, -25 + dip);
  }
  g.save();
  g.translate(18, 63);
  body(g, n, colors[outfit], null, '', 0, true);
  g.restore();
  return 63 - length - chest - crown(n) - 22;
}
const spreadOf = (n) => (builds[n].walk === 'prowl' ? 2 : max(3, round(builds[n].hip * 0.36)));

// Replaces the sprite of a walker. The context is at the feet and looks right.
// Loads belong to the body, so nothing else has to be drawn for a folder or book.
export function drawWalker(g, a, pose, p) {
  const s = track(a, p),
    { walk, motion, reaction } = a,
    n = a.look,
    shape = builds[n],
    dyes = colors[a.outfit ?? n];
  const moving = walk.moving && p !== 0,
    age = reactionAge(a, p);
  neutral();

  // Turning passes through the front or, for those walking away, the back.
  const turn = motion?.turn ?? (p - s.turned) / turned;
  f.away = turn < 0.5 ? s.wasAway : s.away;
  f.straight = turn < 1 && s.wasDir !== s.dir;
  f.slope = f.away ? -0.5 : 0.5;
  f.spread = spreadOf(n);
  f.offset = 0.5;

  const run = clamp((s.speed - 88) / 24);
  let trail = 0,
    slide = false;
  if (moving) {
    f.stride = shape.step + run;
    f.phase = (s.way / (4 * f.stride)) % 1;
    const key = floor(f.phase * frames) / frames,
      wave = sin(key * 2 * PI);
    f.rise = round(shape.bob * (1 + run * 0.4) * (0.5 - 0.5 * cos(key * 4 * PI)));
    f.lean = 1 + round(run * 3);
    if (shape.walk === 'spring') {
      // Both feet leave the floor for a moment in every stride.
      f.offset = 0.25;
      f.rise = round(shape.bob * max(0, sin((PI * (key - 0.4)) / 0.5)));
    } else if (shape.walk === 'sway') f.roll = round(wave);
    else if (shape.walk === 'strut') f.head = key % 0.5 < 0.25 ? 2 : 0;
    else if (shape.walk === 'prowl') f.nod = f.rise;
    else if (shape.walk === 'waddle') {
      f.roll = round(2 * wave);
      // Every few metres a penguin would rather glide.
      slide = s.way % 210 > 150;
      if (slide) {
        f.together = true;
        f.lean = 4;
        f.roll = f.rise = 0;
        f.crouch = 1;
        far(13, -21);
        near(-14, -20);
      }
    }
    trail = f.rise > 1 ? 1 : -1;
    f.hem = wave > 0.5 ? -1 : wave < -0.5 ? 1 : 0;
  } else {
    f.together = true;
    // Weight goes from one leg to the other now and then.
    if (p) {
      f.rise = round(0.5 + 0.5 * sin(p * 2.6));
      f.roll = (p + (a.seed % 7)) % 9 < 3 ? 1 : 0;
    }
  }

  const start = motion?.start ?? (p - s.started) / starting,
    stop = motion?.stop ?? (p - s.stopped) / stopping;
  if (start < 1 && !slide) {
    f.crouch = start < 0.6 ? 2 : 0;
    f.lean = start < 0.5 ? -2 : 3;
  } else if (stop < 1 && !moving) {
    f.crouch = stop < 0.55 ? 2 : 0;
    f.lean = stop < 0.3 ? 3 : stop < 0.6 ? -1 : 0;
    f.hem = stop < 0.4 ? 1 : 0;
    trail = stop < 0.5 ? 2 : 0;
  }
  if (turn < 1) f.crouch = max(f.crouch, 1);
  if (motion?.sit !== undefined) {
    f.crouch = round(shape.leg * 0.55 * motion.sit);
    f.lean = round(3 * sin(motion.sit * PI));
  } else if (motion?.rise !== undefined) {
    f.crouch = round(shape.leg * 0.55 * (1 - motion.rise));
    f.lean = round(4 * sin(motion.rise * PI));
  }

  const shoulder = -shape.leg - shape.chest + 4,
    brow = shoulder - crown(n) - 7;
  let cargo = luggage.has(a.action) ? a.action : '';
  if (!cargo && !a.cue && !a.briefing && !moving) cargo = { delegating: 'plan', return: 'papers', compact: 'box' }[reaction] ?? '';
  if (a.waking != null) {
    const h = 14 * sin(a.waking * PI);
    near(-15, shoulder - h);
    far(15, shoulder - h);
    f.over = true;
  } else if (!moving && !cargo) emote(a, p, age, shoulder, brow);
  else if (reaction === 'success' && age < 0.8) f.nod = -round(2 * abs(sin(age * 7)));
  // An arcade stick and a cup have their own arm, drawn with them.
  if (a.action === 'arcade' || a.action === 'coffee') f.near = [-(shape.top - 3), shoulder + 9];
  if (cargo) {
    const y = -shape.leg - shape.chest - f.rise - f.jump + f.crouch + round(shape.chest * 0.6);
    near((f.away ? 9 : 12) + f.lean, y + 1);
    far((f.away ? 5 : 21) + f.lean, y + 2);
    if (reaction === 'delegating' && !a.action) far(27, y - 7);
    f.lean = min(f.lean, 2) - (moving ? 1 : 0);
  }

  const cargoAge = a.action ? (a.actionAge ?? 0) : cargo ? age : p;
  const y = body(g, n, dyes, a, cargo, cargo ? cargoAge : p, !moving);
  const hx = f.lean + f.roll + f.head,
    hy = y - crown(n) + f.nod;

  let feeling = mood(a, p);
  if (p % 3.8 < 0.16 && feeling !== 'happy' && feeling !== 'worn') feeling = 'blink';
  let face = f.away ? (f.straight ? moods.back : moods.away) : (moods[feeling] ?? moods.calm);
  if (f.straight && !f.away) face = face === moods.blink ? moods.frontBlink : moods.front;
  const ears = earsOf(a, p, n === 3 ? trail * 2 : trail);
  drawHead(g, a, face, hx, hy, !f.away && (feeling === 'upset' || feeling === 'worn'), ears.lx, ears.ly, ears.rx, ears.ry);
  g.save();
  g.translate(hx, hy);
  wear(g, a, face, p, moving && trail > 0 ? 1 : 0);
  g.restore();
  if (f.over) arm(g, n, f.lean + f.roll - (f.away ? -1 : 1) * (shape.top - 3), y + 4, f.near, 0, dyes, true);
}

// Standing reactions. Hands are set from the shoulder, so every build can reach.
function emote(a, p, age, shoulder, brow) {
  switch (a.reaction) {
    case 'success':
      f.nod = age < 0.9 ? round(3 * abs(sin(age * 7))) : 0;
      break;
    case 'failed':
      f.crouch += 2;
      f.nod = 2;
      f.lean = 2;
      break;
    case 'frustrated':
      f.nod = 1;
      near(-11 + 2 * sin(p * 7), brow + 3);
      f.over = true;
      break;
    case 'passed': {
      const hop = abs(sin(age * 7));
      f.jump = age < 1.8 ? round(5 * hop) : 0;
      if (hop < 0.25) f.crouch = 2;
      near(-13, brow - 3 * hop - f.jump);
      far(13, shoulder + 2 - 3 * hop - f.jump);
      f.over = true;
      break;
    }
    case 'approval':
      near(-15 + 2 * sin(p * 4), brow - 1);
      f.over = true;
      break;
    case 'running':
      // Arms folded, weight on the heels.
      f.lean = -2;
      near(6, shoulder + 7);
      far(-3, shoulder + 8);
      break;
    case 'finished': {
      const k = clamp(min(age * 3, (2 - age) * 3)),
        wide = a.look === 5 ? 5 : 0;
      if (!k) break;
      f.rise = round(2 * k);
      near(-12 - wide, shoulder + 9 - (27 + wide) * k);
      far(14 + wide, shoulder + 9 - (27 + wide) * k);
      f.over = true;
      break;
    }
    case 'resume':
      f.crouch = age < 0.12 ? 3 : 0;
      f.rise = round(3 * max(0, 1 - age * 1.5));
      break;
  }
}
