import { drawWalker } from './gait.js';
import { drawInterior, animateInterior } from './interior.js';
import { drawLights, drawShadows, drawSignals } from './lighting.js';
import { drawSocial, drawSocialFloor } from './social.js';
import { createStands, drawArtifacts } from './infrastructure.js';
import { fixtures, beacon, mailFlight } from './fixtures.js';
import { flightTime } from './bulletins.js';
import { drawWeather, drawLife, lighting, mood, snowDepth } from './atmosphere.js';
import { moonPhase } from './stories.js';
import { indoor, skylineLife } from './scenery.js';
import { tail, pocket, paperwork } from './life.js';
import { drawStation, drawCircleSeat, slab, stripe, line } from './workbench.js';
import { chair, desks, door, extension, floorDepth, floorWidth, originX, originY, project } from './campus.js';
import { furnishings as furnish, rooms, sleeper, plays, espresso, lamplight } from './lounge.js';
import { serverRoom, databaseLights } from './server-room.js';
import { chillBounds } from './chill.js';
import { chillRoom, chillFront } from './chill-room.js';
import { createRugLife } from './rug-life.js';
import { paperPlane } from './effects.js';
import { gatherHeads } from './life.js';
import { drawRim } from './workers.js';

// Logical pixels, back to front. The landscape and furniture are painted once.
export const W = 976,
  H = 450;
const ink = '#201c37',
  plum = '#382641',
  edge = '#e88d59',
  gold = '#ffc170',
  cream = '#ffe5a0';
let c;
export function r(x, y, w, h, color) {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}
export function oval(x, y, w, h, color) {
  for (let i = -h; i <= h; i++) {
    const dx = Math.round(w * Math.sqrt(1 - (i * i) / (h * h)));
    r(x - dx, y + i, 2 * dx + 1, 1, color);
  }
}
function band(x, y, w, h, top, bottom) {
  const g = c.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  r(x, y, w, h, g);
}
export function glow(x, y, w, h, color) {
  c.save();
  c.translate(x, y);
  c.scale(w, h);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, color);
  g.addColorStop(1, 'transparent');
  r(-1, -1, 2, 2, g);
  c.restore();
}
let seed;
function roll(max) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed / 4294967296) * max);
}
function layer(draw, height = 106) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = height;
  c = canvas.getContext('2d');
  draw();
  return canvas;
}
export const roofs = [];
function skyline(day = false) {
  roofs.length = 0;
  seed = 39; // Match every roof and window when the light changes.
  if (day) band(0, 0, W, 84, '#539ed7', '#ffefbc');
  else {
    band(0, 0, W, 68, '#594eaf', '#f38cb1');
    band(0, 47, W, 37, '#e482b8', '#ffd18a');
  }
  for (let i = 0; i < 93; i++) r(roll(W), roll(42), 1, 1, day ? '#daffff50' : i % 4 ? '#f7b7b9' : '#ffedd7');
  for (let i = 0; i < 20; i++) {
    const x = roll(W),
      y = 10 + roll(53);
    const col = day ? '#fffade' : y < 31 ? '#a981cc' : '#ffabb1';
    for (let j = 0; j < 4; j++) r(x + roll(27), y + j * 2, 9 + roll(33), 2, col);
    r(x - 3, y + 8, 40, 1, day ? '#d2f3ff' : y < 31 ? '#df8ba2' : '#ffb48e');
  }
  glow(327, 32, 49, 49, day ? '#fff0aadb' : '#ffd4917d');
  oval(327, 32, 12, 12, day ? '#fffde2' : cream);
  const shades = day ? ['#99bacc', '#648eae', '#445881'] : ['#ae6286', '#754d7a', '#453962'];
  const edges = day ? ['#fde6be', '#bedee8', '#96b5c9'] : ['#d07a90', '#98567e', '#61406b'];
  for (let z = 0; z < 3; z++) {
    const shade = shades[z];
    for (let x = 69; x < 445;) {
      const w = 8 + roll(18),
        y = 48 + z * 13 + roll(22);
      roofs.push([x, y, w]);
      r(x, y, w, 106 - y, shade);
      r(x, y, 2, 106 - y, edges[z]);
      if (roll(2)) r(x + 3, y - 4, w - 8, 4, shade);
      if (roll(3) === 0) r(x + w - 4, y - 12, 1, 14, shade);
      for (let j = y + 4; j < 96; j += 5)
        for (let k = x + 3; k < x + w - 2; k += 4) {
          if (roll(3)) r(k, j, 2, 2, roll(3) ? (day ? edges[z] : ['#db8092', '#b96c86', '#87709a'][z]) : '#ffce81');
        }
      x += w + roll(4);
    }
  }
  // The old radio tower.
  for (let i = 0; i < 49; i++) {
    const d = Math.floor(2 + (i * i) / 243);
    r(199 - d, 32 + i, 2, 1, '#573556');
    r(198 + d, 32 + i, 2, 1, '#573556');
    if (i % 6 === 0) r(199 - d, 32 + i, 2 * d, 1, '#754164');
  }
  r(199, 11, 1, 25, plum);
  r(198, 20, 3, 13, plum);
  r(194, 30, 11, 4, plum);
  r(195, 31, 9, 1, gold);
  r(191, 48, 17, 3, plum);
  r(71, 86, 370, 6, '#332945');
  r(71, 86, 370, 1, '#ee9083');
  for (let i = 86; i < 440; i += 46) r(i, 92, 5, 12, ink);
}
function train(x) {
  for (let i = 0; i < 4; i++) {
    const a = x + i * 46;
    r(a, 76, 45, 10, plum);
    r(a + 2, 74, 41, 2, plum);
    r(a + 4, 73, 14, 1, plum);
    r(a + 1, 76, 43, 9, '#d67569');
    r(a + 2, 75, 41, 1, cream);
    r(a + 1, 77, 43, 5, '#533551');
    r(a + 1, 83, 43, 1, cream);
    for (let j = 0; j < 7; j++) r(a + 3 + j * 6, 78, 4, 3, j === 1 || j === 5 ? '#eb9b64' : cream);
    r(a + 2, 85, 5, 1, ink);
    r(a + 36, 85, 5, 1, ink);
  }
  r(x + 182, 80, 2, 2, '#ffffcd');
  glow(x + 184, 81, 12, 6, '#ffc47199');
}
// The floor extends at the front only when the social seating fills up.
function roomShell(extra, rugs) {
  c.translate(extra, 0);
  const depth = floorDepth + extra;
  slab(c, originX, originY, floorWidth, depth, 10, '#ab6d58', '#1d3746', '#28505c');
  for (const [offset, color] of [
    [2, '#14283a'],
    [4, '#e79555'],
    [5, '#ffcf84'],
    [9, '#0e2031'],
  ]) {
    stripe(c, originX - depth, originY + depth / 2 + offset, floorWidth, 1, color);
    stripe(c, originX + floorWidth - depth, originY + (floorWidth + depth) / 2 + offset, depth, 1, color, -1);
  }
  // Stagger the maple boards and their little knots; don't repeat a tile grid.
  const planks = ['#d29a70', '#d9a377', '#dca87d', '#dba375', '#e2ac80', '#d7a278'];
  for (let v = 0; v < depth; v += 10) {
    for (let u = 0; u < floorWidth;) {
      const w = Math.min(floorWidth - u, 54 + roll(27) * 2),
        h = Math.min(10, depth - v);
      const [x, y] = project([u, v]);
      slab(c, x, y, w - 1, h - 1, 0, planks[roll(planks.length)]);
      stripe(c, x, y, w, 1, '#ffda9c5e');
      if (w > 30 && h > 6) {
        const d = 2 * roll((w - 26) / 2);
        stripe(c, x + d - 5, y + d / 2 + 3, 12 + roll(14), 1, '#a7524544');
        stripe(c, x + d - 3, y + d / 2 + 5, 7, 1, '#ffe5ac55');
      }
      u += w;
    }
  }
  for (const [x, y, w, dir] of [
    [42, 152, floorDepth, -1],
    [originX, 6, floorWidth, 1],
  ]) {
    stripe(c, x, y, w, 69, '#193247', dir);
    stripe(c, x, y, w, 3, '#509198', dir);
    stripe(c, x, y + 3, w, 2, '#345e69', dir);
    stripe(c, x, y + 56, w, 3, '#ca8258', dir);
    stripe(c, x, y + 56, w, 1, '#ffda86', dir);
    stripe(c, x, y + 60, w, 7, '#28636a', dir);
    for (let i = 0; i < w; i += 8) r(x + i, y + 60 + (dir * i) / 2, 1, 7, '#214754');
  }
  rooms(c);
  // Pair the work islands on long, stitched wool runners.
  for (const [u, v, field, border] of [
    [100, 27, rugs?.[0] ?? '#468780', rugs?.[2] ?? '#9bc493'],
    [90, 140, rugs?.[1] ?? '#427484', rugs?.[3] ?? '#7cb7b6'],
  ]) {
    const [x, y] = project([u, v]);
    slab(c, x, y, 294, 76, 0, '#683b48aa');
    slab(c, x, y - 1, 294, 76, 0, '#304955');
    slab(c, x, y + 1, 290, 72, 0, border);
    slab(c, x, y + 3, 286, 68, 0, field);
    for (let i = 0; i < 14; i++) {
      const xx = x + 20 * i - 58,
        yy = y + 10 * i + 37;
      slab(c, xx, yy, 5, 5, 0, border);
      slab(c, xx, yy + 1, 3, 3, 0, field);
    }
  }
  for (let v = 262; v < depth; v += 60) {
    const [x, y] = project([92, v - 20]);
    slab(c, x, y, 331, 40, 0, '#a45a4a');
    slab(c, x, y + 1, 329, 38, 0, '#f2bd84');
    slab(c, x, y + 3, 325, 34, 0, '#c46c52');
    for (let i = 0; i < 32; i++) {
      slab(c, x + i * 10 - 25, y + i * 5 + 19, 3, 3, 0, i % 2 ? '#faae72' : '#e98d62');
    }
  }
  drawInterior(c, extra);
}
function windows(city, drift) {
  for (const [start, count, dir] of [
    [48, 162, -1],
    [258, 70, -1],
    [340, 420, 1],
  ]) {
    const top = 14 + Math.abs(start - originX) / 2;
    stripe(c, start - 2, top - 2, count + 4, 47, ink, dir);
    for (let i = 0; i < count; i += 2) {
      const x = start + i,
        y = top + dir * (i >> 1);
      c.drawImage(city, 76 + drift + Math.floor((x - 48) * 0.5), 6, 2, 89, x, y, 2, 43);
      const shine = i % 60;
      if (shine > 18 && shine < 48) r(x, y + 48 - shine, 2, 7, '#fff6d723');
    }
    for (let i = 56; i < count - 5; i += 60) {
      const y = top + (dir * i) / 2;
      r(start + i, y - 1, 4, 46, '#192e42');
      r(start + i + 1, y, 1, 44, '#4c6372');
    }
  }
}
function smoke(age) {
  for (let i = 0; i < 12; i++) {
    const rise = (age - i * 0.5) / 2;
    if (rise < 0 || rise >= 1) continue;
    const x = 17 + ((i % 3) - 1) * 3 + Math.round(Math.sin(age * 2 + i * 2) * 2 * rise),
      y = Math.round(-53 - rise * 27),
      size = 2 + Math.floor(rise * 4);
    c.globalAlpha = 0.85 * (1 - rise);
    oval(x, y + 1, size + 1, size, '#756b91');
    oval(x, y, size, size, i % 2 ? '#a89fbd' : '#bdb5d0');
    r(x - 1, y - size + 1, 2, 1, '#ded8ea');
  }
  c.globalAlpha = 1;
}
export const seats = desks.map((at, i) => [...project(at), i < 3 ? 1 : -1]);
const places = seats.slice();
export function seatAt(i) {
  return (places[i] ??= [...project(chair(i)), i % 2 ? -1 : 1]);
}
export function extent(count, visitors = 0) {
  const { u, v, width, depth } = chillBounds(visitors);
  const extra = Math.max(extension(count), v + depth - u - originX + 30);
  const south = originY + (u + width + v + depth) / 2;
  return { left: -extra, width: W + extra, height: Math.max(H + extra / 2, south + 36) };
}
const depthOrder = [0, 3, 1, 4, 2, 5];
let layers;
function paintLayers() {
  const sky = layer(skyline);
  const day = layer(() => skyline(true));
  const night = layer(() => {
    r(70, 0, 370, 100, '#101143a3');
    glow(327, 32, 50, 45, '#9b93ff66');
    for (let i = 0; i < 115; i++) r(77 + roll(360), 9 + roll(40), 1, 1, '#f3d9ee');
    const city = sky.getContext('2d').getImageData(0, 0, W, 100).data;
    for (let y = 48; y < 96; y++)
      for (let x = 75; x < 438; x++) {
        const i = (y * W + x) * 4;
        if (city[i] === 255 && city[i + 1] === 206) r(x, y, 1, 1, '#ffcd85');
      }
  });
  const city = layer(() => {});
  const furnishings = layer(() => {
    furnish(c);
    serverRoom(c);
  }, H);
  const lamps = layer(lamplight, H);
  return { sky, day, night, city, furnishings, lamps };
}
export function studio(canvas) {
  const { sky, day, night, city, furnishings, lamps } = (layers ??= paintLayers());
  const room = document.createElement('canvas');
  const out = canvas.getContext('2d');
  const view = city.getContext('2d');
  out.imageSmoothingEnabled = false;
  function person(x, y, dir, actor, pose, p) {
    c.save();
    c.translate(Math.round(x), Math.round(y));
    c.scale(dir, 1);
    tail(c, actor, p, -18);
    drawWalker(c, actor, pose, p);
    pocket(c, actor, p, actor.walk.moving);
    if (actor.briefing) {
      // A pantomime of the observed assignment, not a chat or mail receipt.
      const rise = Math.round(Math.sin(p * 7) * 3);
      line(c, 9, -31, 16, -35 + rise, 6, ink);
      line(c, 9, -31, 16, -35 + rise, 4, cream);
      r(12, -32 + rise, 13, 10, ink);
      r(13, -31 + rise, 11, 8, gold);
      r(14, -33 + rise, 5, 2, cream);
      for (let i = 0; i < 3; i++) {
        const h = -47 - i * 5;
        if ((Math.floor(4 * p) + i) % 3) line(c, 17, h, 21, h - i, 2, cream);
      }
    } else if (actor.cue || actor.approval) paperwork(c, actor, p, true);
    c.restore();
  }
  function station(i, actors, p, frame) {
    const [x, y, dir] = seats[i],
      a = actors.find((a) => a.seat === i && !a.walk);
    const owner = a ?? actors.find((a) => a.seat === i);
    c.save();
    c.translate(x, y);
    c.scale(dir, 1);
    frame.desk?.(c, i, owner, p, frame);
    drawStation(c, i, a, owner, p, frame);
    if (a?.action === 'smoke') smoke(a.actionAge);
    c.restore();
  }
  function walker(a, p, still) {
    if (!still) p += (a.seed % 211) * 0.137;
    const { x, y, dir, moving } = a.walk,
      walking = moving && !still;
    if (a.action === 'nap') return sleeper(c, a);
    if (a.action === 'sofa') {
      c.save();
      c.translate(x, y - 12);
      c.scale(dir, 1);
      drawCircleSeat(c, a, p, still);
      c.restore();
      return;
    }
    if (a.action === 'arcade' || a.action === 'coffee') {
      const play = a.action === 'arcade';
      const bob = play ? Math.round(Math.sin(a.actionAge * 9) * 2) : 0;
      oval(x, y, 13, 4, '#43284266');
      person(x, y + bob, dir, a, 2, p);
      if (play) plays(c, a, bob);
      else espresso(c, a);
      return;
    }
    oval(Math.round(x), Math.round(y) - 2, 14, 4, '#32274877');
    if (walking && afternoon) for (let i = 0; i < 3; i++) {
      const k = (p * 1.8 + i / 3) % 1;
      r(Math.round(x - dir * (4 + 13 * k)), Math.round(y - k * 7), 2, 2, k < 0.5 ? '#ffebc098' : '#ffebc044');
    }
    person(x, y, dir, a, 2, p);
  }
  // In a crowd, everyone on a cushion keeps a picture of themselves. A third are redrawn
  // each time, or whoever has just changed what they are doing.
  const cushions = new Map(), crowd = 12, stands = createStands(), rugLife = createRugLife();
  let turn = 0;
  // How far the server room has woken up, from 0 while nobody calls Oracle to 1.
  let power = 0, powered;
  function charge(database, t, now, still) {
    const goal = database && (database.active || database.flights.some((f) => now >= f.start)) ? 1 : 0;
    const elapsed = powered === undefined || still || t < powered ? Infinity : t - powered;
    powered = t;
    power += Math.max(-elapsed / 1.8, Math.min(elapsed / 0.5, goal - power));
  }
  function cushion(a, p, x, y, dir, i) {
    let own = cushions.get(a.id);
    if (!own) {
      const sprite = document.createElement('canvas');
      sprite.width = 160;
      sprite.height = 152;
      cushions.set(a.id, (own = { sprite, g: sprite.getContext('2d') }));
    }
    const doing = `${a.state}|${a.beat}|${a.action}|${a.cue}|${dir}|${a.seat}`;
    if (own.doing !== doing || (turn + i) % 3 === 0) {
      const { g } = own;
      own.doing = doing;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, 160, 152);
      g.setTransform(dir, 0, 0, 1, 80, 112);
      drawCircleSeat(g, a, p, false);
    }
    c.drawImage(own.sprite, x - 80, y - 112);
  }
  let afternoon = false, rugs;
  return function render(actors, t, opts = {}) {
    const { still = false, phase = 0, light = lighting() } = opts,
      p = still ? 0 : t + phase;
    c = view;
    c.drawImage(light.day === 1 ? day : sky, 0, 0);
    if (light.night || (light.day && light.day < 1)) {
      c.globalAlpha = light.night || light.day;
      c.drawImage(light.night ? night : day, 0, 0);
      if (light.night) {
        const phase = moonPhase(opts.now ?? Date.now());
        const shadow = Math.cos(phase * 2 * Math.PI);
        oval(327, 32, 12, 12, '#4e467d');
        for (let dy = -12; dy <= 12; dy++) {
          const radius = Math.round(Math.sqrt(144 - dy * dy));
          const width = Math.round(radius * (1 - shadow));
          r(327 + (phase < 0.5 ? radius - width : -radius), 32 + dy, width, 1, '#fff5ce');
        }
      }
      c.globalAlpha = 1;
    }
    afternoon = light.day && !light.east;
    const rainbow = opts.weather === 'auto' && t % 7200 >= 1200 && t % 7200 < 1250;
    skylineLife(c, roofs, t, light, rainbow ? Math.sin((t % 7200 - 1200) * Math.PI / 50) : 0, opts);
    if (t % 94 < 22) train(Math.floor((t % 94) * 26) - 110);
    if (t % 4 < 1) {
      r(199, 10, 2, 2, '#ffbd8b');
      glow(200, 11, 5, 5, '#ff8569a8');
    }
    drawWeather(c, t, opts);
    if (room.width !== canvas.width || room.height !== canvas.height || rugs !== opts.layout?.rugs) {
      rugs = opts.layout?.rugs;
      room.width = canvas.width;
      room.height = canvas.height;
      c = room.getContext('2d');
      seed = 811;
      roomShell(canvas.width - W, rugs);
    }
    c = out;
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.drawImage(room, 0, 0);
    c.save();
    c.translate(canvas.width - W, 0);
    const drift = Math.max(-4, Math.min(4, Math.round((opts.drift || 0) / 60)));
    windows(city, drift);
    c.drawImage(furnishings, 0, 0);
    indoor(c, p, opts.season ?? 'summer', snowDepth(t, opts.weather), { ...opts, light, time: t });
    charge(opts.database, t, opts.now, still);
    databaseLights(c, p, opts.database?.active, still, power);
    if (opts.board) fixtures(c, opts.board, opts.book, opts.now, actors);
    // The brass gate slides shut behind the last person in the doorway.
    let gap = 0;
    for (const { walk } of actors) {
      if (!walk || Math.abs(walk.v - door[1]) > 16) continue;
      gap = Math.max(gap, Math.min(16, Math.round(32 - (walk.u - door[0]))));
    }
    if (gap) {
      const top = 78 + Math.floor(gap / 2);
      stripe(c, 234 - gap, top, gap * 2, 54, '#ad6250', -1);
      stripe(c, 235 - gap, top + 2, gap * 2 - 2, 49, '#ffcc84', -1);
      slab(c, 234 + gap, 124 - Math.round(gap / 2), 25, gap * 2, 0, '#ffec9e64');
      glow(234, 117, 18 + gap, 25, '#ffc07990');
    }
    const frame = { ...opts, light, gap, t, power, still };
    animateInterior(c, actors, p, frame);
    opts.legacy?.(c, actors, p, frame);
    drawSocialFloor(c, actors, p, frame);
    drawShadows(c, actors, p, frame);
    drawSignals(c, actors);
    const cat = drawLife(c, t, frame, actors);
    const visitors = opts.visitors ?? 0;
    if (opts.landmarks) opts.landmarks.cat = cat.walk;
    const port = opts.viewport;
    const visible = (x, y) => !port || (x + 80 >= port.x0 && x - 80 <= port.x1 && y + 40 >= port.y0 && y - 112 <= port.y1);
    // Light the studio before compositing the separate building. The bridge
    // and its sign project over the office edge, but have their own lamps.
    const crossing = [];
    const free = actors.filter(a => {
      if (a.walk) {
        if (!visible(a.walk.x, a.walk.y)) return false;
        if (a.walk.u < floorWidth) return true;
        crossing.push(a);
        return false;
      }
      if (a.seat < seats.length) return false;
      const [x, y] = seatAt(a.seat);
      return visible(x, y);
    });
    const crowded = !still && free.length > crowd;
    if (crowded) turn++;
    if (cushions.size > free.length + crowd) cushions.clear();
    free.push(cat, ...rugLife(c, actors, t, still).filter(({ walk }) => visible(walk.x, walk.y)));
    const depth = (a) => a.walk?.y ?? seatAt(a.seat)[1];
    free.sort((a, b) => depth(a) - depth(b));
    let next = 0;
    function drawNext() {
      const a = free[next++];
      if (a.draw) a.draw();
      else if (a.walk) walker(a, p, still);
      else {
        const [x, y, dir] = seatAt(a.seat);
        if (crowded) cushion(a, p, x, y, dir, next);
        c.save();
        c.translate(x, y);
        c.scale(dir, 1);
        if (!crowded) drawCircleSeat(c, a, p, still);
        if (a.action === 'smoke') smoke(a.actionAge);
        c.restore();
      }
    }
    // After dark every head painted from here on gets a thin edge of light, once the room
    // around it has been darkened.
    const heads = light.night > 0.15 ? [] : null;
    gatherHeads(heads);
    for (const i of depthOrder) {
      while (next < free.length && depth(free[next]) < seats[i][1] - 8) drawNext();
      if (visible(seats[i][0], seats[i][1])) station(i, actors, p, frame);
    }
    while (next < free.length) drawNext();
    gatherHeads(null);
    frame.cat = cat.walk;
    if (light.night) {
      c.globalAlpha = light.night;
      c.beginPath();
      c.moveTo(42, 152);
      c.lineTo(334, 6);
      c.lineTo(766, 222);
      c.lineTo(766, 290);
      const depth = floorDepth + canvas.width - W;
      c.lineTo(766 - depth, 290 + depth / 2);
      c.lineTo(334 - depth, 74 + depth / 2);
      c.lineTo(42, 220);
      c.fillStyle = '#22225d55';
      c.fill();
      c.globalAlpha = light.night * mood(light.hour).lamps;
      c.drawImage(lamps, 0, 0);
      c.globalAlpha = 1;
    }
    drawLights(c, actors, p, frame);
    if (heads) drawRim(c, heads, light.night * 0.5);
    chillRoom(c, visitors, p, frame);
    crossing.sort((a, b) => a.walk.y - b.walk.y);
    for (const a of crossing) walker(a, p, still);
    chillFront(c, visitors, p, frame);
    drawSocial(c, actors, p, frame);
    drawArtifacts(c, actors, p, { ...frame, stands });
    for (const a of actors) {
      if (a.beacon) {
        const [x, y, dir] = seatAt(a.seat);
        if (a.walk) beacon(c, Math.round(a.walk.x + 19), Math.round(a.walk.y - 56), p);
        else if (a.seat < seats.length) beacon(c, x + dir * 36, y - 54, p);
        else beacon(c, x + dir * 19, y - 32, p);
      }
      if (a.check === undefined) continue;
      const x = Math.round(a.walk?.x ?? seatAt(a.seat)[0]);
      const feet = a.walk?.y ?? seatAt(a.seat)[1];
      const lift = a.walk ? (a.action === 'nap' ? 45 : 70) : (a.seat < seats.length ? 56 : 49) + (a.role === 'lead' ? 10 : 0);
      const y = Math.round(feet - lift - (still ? 0 : a.check * 12));
      c.globalAlpha = still ? 1 : Math.min(1, (1 - a.check) * 4);
      oval(x, y, 9, 9, ink);
      oval(x, y, 8, 8, '#75ffc2');
      line(c, x - 4, y, x - 1, y + 3, 3, '#164453');
      line(c, x - 1, y + 3, x + 5, y - 4, 3, '#164453');
      c.globalAlpha = 1;
    }
    if (!still && opts.effect?.kind === 'handoff') paperPlane(c, opts.effect, actors, seatAt);
    if (!still && opts.flying) {
      let lane = 0;
      for (const letter of opts.flying) {
        const t = (opts.now - letter.start) / flightTime;
        if (t < 0 || t >= 1) continue;
        const sender = actors.find((a) => a.id === letter.from);
        const recipient = actors.find((a) => a.id === letter.to);
        if (sender && recipient) mailFlight(c, sender, recipient, seatAt, t, letter.received, lane++);
      }
    }
    c.restore();
  };
}
