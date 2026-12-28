// The camera over the one shared office. World pixels are room pixels; a crowd extends the room's bounds.
import { seats, seatAt, extent, studio } from './studio.js';
import { createDirector, createDolly, cinema } from './director.js';
import { fixtureAt } from './fixtures.js';
import { drawCity } from './city.js';
import { lighting } from './atmosphere.js';
import { createSignage, createTrails } from './signage.js';
import { drawTrails, trails as oracleTrails } from './server-room.js';
import { desks, floorWidth, project } from './campus.js';
import { chillSpot } from './chill.js';
import { hash } from './city-art.js';

const closest = 205;
// The nearest a directed shot comes, and the room it leaves around people. The
// screensaver names its own distances.
const medium = 330,
  margin = 48;
// How much more than the whole room an establishing shot shows, and how closely the
// camera keeps up with someone it was asked to follow.
const roomy = 1.2,
  attentive = 0.18;
// Room pixels painted beyond the edges of the picture, so it can move before the next one.
const spare = 96;
// The enamel board on the back wall.
const whiteboard = { x: 440, y: 99, w: 214 };
const gold = '#ffc170';
// From the sign on the roof to the near corner of the annex, in room pixels. The camera rests on this
// instead of the brickwork below it. The desks and most of the annex have to be in the picture;
// the rest may give way to a whole zoom.
const workplace = { x0: 150, x1: 926, y0: 26, y1: 536 },
  vital = { x0: 190, x1: 890, y0: 92, y1: 478 },
  // How tall that gets once the annex is full, so that the zoom does not change with its guests.
  vitalHeight = 421;
// How much closer a held shot creeps, and the milliseconds that takes.
const creep = 0.08,
  creeping = 9000;
// Milliseconds in which a new light crosses the picture, and the size of its blocks.
const sweeping = 1400,
  tile = 22;
// The middle of the desks, where an upright screen starts out.
const heart = desks.reduce((x, _, i) => x + seatAt(i)[0] / desks.length, 0);

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, k) => a + (b - a) * k;
const swing = (p) => p * p * p * (p * (p * 6 - 15) + 10);
const brake = (p) => 1 - (1 - p) ** 3;

// `onTrack` hears the ids the camera follows, or null once it stops. `onShot` hears each new
// directed shot as { kind, type, title, text, ids }, or null for the plain wide view.
export function createCamera(canvas, { onAgent, onManual, onFixture, onTrack, onShot }) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const stage = document.createElement('canvas');
  let bounds = extent(0);
  const middle = bounds.left + bounds.width / 2;
  stage.width = bounds.width;
  // In portrait, the floors below the annex can be visible beneath the framed roof.
  const facade = 180;
  stage.height = bounds.height + facade;
  let visitors = 0;
  const renderRoom = studio(stage),
    signs = createSignage(ctx),
    trails = createTrails();
  const touches = new Map();

  let room = null,
    options = {},
    time = 0,
    still = false,
    stageAt = -Infinity,
    // What the room was last painted with, and the part of it that could be in view.
    painted = [],
    port = null;
  let view = { x: 0, y: 0, w: 0 },
    goal = view,
    flight = null;
  // While `dolly` exists the director moves the camera. No `framing` means the whole room.
  const follower = createDirector(),
    screensaver = createDirector(cinema);
  let screen = 'off',
    dolly = null,
    framing = null,
    shown = null,
    directedAt = 0;
  // The ids of whoever the camera was asked to stay with, and the view to return to from the board.
  let tracked = null,
    trackedW = 0,
    desktop = null;
  // The part of the room people use. It grows with them until the camera is sent home again.
  let used = { ...workplace },
    must = { ...vital };
  // The picture before the light changed, while the new one takes its place.
  let old = null;
  // Things in the room that move by themselves, reported while it is painted: { cat: { x, y } }.
  const landmarks = {};
  let pointer = null,
    drag = null;
  // `base` is the width that holds the whole room.
  let cssW,
    aspect,
    base = 0,
    W = 0,
    H = 0,
    s = 1,
    ox = 0,
    oy = 0;
  let raf = 0,
    dirty = false,
    busy = false,
    lastDraw = 0,
    settling;

  function measure(w, h) {
    cssW = w;
    aspect = w / h;
    if (Math.abs((aspect * 9) / 16 - 1) < 0.01) aspect = 16 / 9;
  }
  const mount = () => createDolly(view, screen === 'cinema' ? cinema.lag : undefined);
  const whole = () => ({ x: bounds.left + bounds.width / 2, y: bounds.height / 2, w: base });
  // Where the camera rests by itself: on the crew, or on an upright screen as much of the
  // studio as fills its height.
  let rest;
  function home() {
    if (aspect < 1) return (rest = within({ x: heart, y: bounds.height / 2, w: crisp(bounds.height * aspect) }));
    for (const { seat, chill, hasDesk } of room?.actors ?? []) {
      if (chill == null && (hasDesk === false || !(seat >= seats.length))) continue;
      const [x, y] = chill == null ? seatAt(seat) : project(chillSpot(chill).at);
      for (const area of [used, must]) {
        area.x0 = Math.min(area.x0, x - (chill == null ? 100 : 40));
        area.x1 = Math.max(area.x1, x + 40);
        area.y1 = Math.max(area.y1, y + (area === used ? 18 : 8));
      }
    }
    const { x0, x1, y0, y1 } = used,
      needed = Math.max(x1 - x0, (y1 - y0) * aspect),
      least = Math.max(must.x1 - must.x0, Math.max(vitalHeight, must.y1 - must.y0) * aspect, needed * 0.8);
    // The closest whole zoom that keeps everyone in the picture. Under two canvas pixels to
    // the room pixel there is none worth having.
    let w = needed;
    const n = Math.floor(canvasWidth() / least);
    if (n > 1) w = preset(n);
    const h = w / aspect,
      hold = (middle, size, a, b) => (b - a > size ? middle : clamp(middle, b - size / 2, a + size / 2));
    // The sign stays in view as long as nobody at the other end has to leave for it.
    const y = h < y1 - y0 ? y0 + h / 2 : (y0 + y1) / 2;
    return (rest = within({ x: hold((x0 + x1) / 2, w, must.x0, must.x1), y: hold(y, h, must.y0, must.y1), w }));
  }
  // Opens up at once when someone sits down outside the resting picture.
  function makeRoom() {
    if (goal !== rest) return;
    const before = rest,
      next = home();
    if (['x', 'y', 'w'].every((key) => Math.abs(next[key] - before[key]) < 0.5)) rest = before;
    else glide(next, lastDraw ? 600 : 0);
  }
  function goHome() {
    letGo();
    clearTimeout(settling);
    used = { ...workplace };
    must = { ...vital };
    glide(home(), 600);
  }
  const canvasWidth = () => Math.min(3840, Math.round(cssW * (devicePixelRatio || 1)));
  // Room pixels look their best at a whole number of canvas pixels. The most that fit:
  const finest = () => Math.max(1, Math.floor(canvasWidth() / closest));
  const preset = (n) => canvasWidth() / clamp(n, 1, finest());
  // The nearest such width, or the next one in the direction of travel.
  function crisp(w, direction = 0) {
    const n = canvasWidth() / w,
      near = Math.round(n);
    return preset(!direction || Math.abs(n - near) < 0.08 ? near : direction > 0 ? Math.ceil(n) : Math.floor(n));
  }
  function within(v, most = base) {
    const { left, width, height } = bounds,
      w = clamp(v.w, closest, most),
      h = w / aspect;
    return {
      x: w >= width ? left + width / 2 : clamp(v.x, left + w / 2, left + width - w / 2),
      y: h >= height ? height / 2 : clamp(v.y, h / 2, height - h / 2),
      w,
    };
  }
  // A new canvas shape or room size keeps the same subject in frame.
  function reframe(ms) {
    const full = goal.w >= base, resting = goal === rest;
    base = Math.max(bounds.width, bounds.height * aspect);
    // A directed camera eases into a new room size by itself.
    if (dolly && ms) return request();
    trackedW = clamp(crisp(trackedW || base), closest, base);
    const to = resting ? home() : full ? whole() : within({ ...goal, w: crisp(goal.w) });
    if (flight && !ms) {
      goal = flight.to = to;
      request();
    } else glide(to, ms);
    if (dolly) dolly = mount();
  }
  // The room grows and shrinks with the highest seat in use.
  function furnish() {
    let highest = -1;
    visitors = 0;
    let furthest = 0;
    for (const { seat, chill, walk, hasDesk } of room.actors) {
      if (hasDesk !== false) highest = Math.max(highest, seat);
      if (chill != null) visitors = Math.max(visitors, chill + 1);
      if (walk?.u < floorWidth) furthest = Math.max(furthest, walk.v);
    }
    const next = extent(highest + 1, visitors, furthest);
    if (['left', 'width', 'height'].every((key) => next[key] === bounds[key])) return;
    if (next.width < bounds.width || next.height < bounds.height) {
      used = { ...workplace };
      must = { ...vital };
    }
    bounds = next;
    stage.width = next.width;
    stage.height = next.height + facade;
    // Resizing a canvas also resets its context.
    stage.getContext('2d').imageSmoothingEnabled = false;
    stageAt = -Infinity;
    reframe(lastDraw ? 600 : 0);
  }
  function glide(to, ms, ease = swing) {
    goal = to;
    if (still || !ms) {
      view = to;
      flight = null;
    } else flight = { from: view, to, ms, ease, start: performance.now() };
    request();
  }
  function advance(now) {
    if (!flight) return;
    const { from, to, ms, ease, start } = flight;
    if (still || now - start >= ms) {
      view = goal;
      flight = null;
      return;
    }
    const e = ease(clamp((now - start) / ms, 0, 1)),
      ratio = to.w / from.w,
      w = from.w * ratio ** e;
    // Moving in step with the scale holds one point of the picture still throughout a zoom.
    const k = Math.abs(ratio - 1) > 0.02 ? (from.w - w) / (from.w - to.w) : e;
    view = { x: mix(from.x, to.x, k), y: mix(from.y, to.y, k), w };
  }
  function compose(marks) {
    let left = Infinity,
      right = -Infinity,
      top = Infinity,
      bottom = -Infinity;
    for (const mark of marks) {
      const { x0, x1, y0, y1 } = 'x0' in mark ? mark : 'desk' in mark ? desk({ seat: mark.desk }) : body(mark);
      left = Math.min(left, x0);
      right = Math.max(right, x1);
      top = Math.min(top, y0);
      bottom = Math.max(bottom, y1);
    }
    const { id, width = medium, gap = margin } = shown;
    const needed = Math.max(width, right - left + 2 * gap, (bottom - top + 2 * gap) * aspect);
    return { id, x: (left + right) / 2, y: (top + bottom) / 2, w: fitting(needed, framing?.id === id ? framing.w : 0) };
  }
  // Whole pixels if that shows little more. A shot keeps its `current` width while its people
  // move about in it, instead of zooming with every step.
  function fitting(needed, current) {
    if (current >= needed && current <= needed * 1.35) return current;
    const even = preset(Math.floor(canvasWidth() / needed));
    return even >= needed && even <= needed * 1.2 ? even : needed;
  }
  // Whoever moves the camera now, if anyone does. The aquarium outranks following, and
  // nobody pulls the camera away from the whiteboard.
  function inCharge() {
    if (screen === 'aquarium' || desktop) return null;
    return screen === 'cinema' ? screensaver : options.cinematic ? follower : null;
  }
  // Leaves the camera where it is.
  function letGo() {
    follower.cancel();
    screensaver.cancel();
    dolly = framing = desktop = null;
    present(null);
    stay(null);
  }
  function present(shot) {
    if (shot === shown) return;
    shown = shot;
    onShot?.(shot);
  }
  function stay(ids) {
    if (ids === tracked) return;
    tracked = ids;
    onTrack?.(ids);
  }
  const person = (id) => (id ? room?.actors.find((a) => a.id === id) : undefined);
  // A screensaver starts from the whole room. Leaving one returns there too,
  // unless someone has taken the camera by hand.
  function change(next) {
    const directed = !!(dolly || framing),
      asked = tracked || desktop;
    screen = next;
    // Whoever left the screensaver to look at someone or at the board stays there.
    if (screen === 'off' && asked) return;
    letGo();
    if (screen === 'off' && !directed) return;
    clearTimeout(settling);
    if (screen === 'cinema' && !still) {
      flight = null;
      dolly = mount();
    } else glide(screen === 'off' ? home() : whole(), 600);
  }
  function manual() {
    letGo();
    onManual?.();
  }
  // Moves a directed camera, and tells whether it is still travelling.
  function direct(now) {
    const seconds = clamp((now - directedAt) / 1000, 0, 0.1);
    directedAt = now;
    if (tracked) return keepUp(seconds);
    const director = inCharge();
    if (!director || touches.size) {
      if (dolly || framing || shown) letGo();
      return false;
    }
    const marks = director.follow(room.actors, now, {
      flying: options.flying,
      database: options.database,
      time,
      cat: landmarks.cat,
    });
    const before = shown;
    present(director.shot());
    if (!marks) framing = shown?.far ? { ...whole(), id: shown.id, w: base * roomy } : null;
    // Without motion a shot is a single cut, and holds still until the next one.
    else if (marks.length && (!still || !framing || before?.id !== shown.id || before.type !== shown.type))
      framing = compose(marks);
    // A shot that is held still moves in a little, slowly enough to be felt rather than seen.
    const closer = framing && !shown?.far && !still ? 1 - creep * swing(clamp((now - shown.at) / creeping, 0, 1)) : 1;
    const to = framing ? within({ ...framing, w: framing.w * closer }, shown?.far ? base * roomy : base) : home();
    if (still) {
      view = goal = to;
      flight = dolly = null;
      return false;
    }
    if (!dolly) {
      if (!framing || flight) return false;
      clearTimeout(settling);
      dolly = mount();
    }
    view = goal = dolly.step(to, seconds, shown?.lag);
    if (!dolly.near(to)) return true;
    view = goal = to;
    if (!framing) dolly = null;
    return false;
  }
  // The picture around everyone followed who is in sight.
  function gathered() {
    let left = Infinity,
      right = -Infinity,
      top = Infinity,
      bottom = -Infinity;
    for (const a of room.actors) {
      if (!tracked.includes(a.id)) continue;
      const { x0, x1, y0, y1 } = body(a);
      left = Math.min(left, x0);
      right = Math.max(right, x1);
      top = Math.min(top, y0);
      bottom = Math.max(bottom, y1);
    }
    if (left === Infinity) return;
    // One person is kept at a chosen distance, a group in full.
    if (tracked.length > 1)
      trackedW = Math.min(base, fitting(Math.max(medium, right - left + 2 * margin, (bottom - top + 2 * margin) * aspect), trackedW));
    return within({ x: (left + right) / 2, y: (top + bottom) / 2, w: trackedW });
  }
  // Follows whoever the camera was asked to stay with.
  function keepUp(seconds) {
    const to = gathered();
    // Someone inside the elevator is out of sight for a moment, not gone.
    if (!to) return false;
    flight = null;
    if (still) {
      view = goal = to;
      dolly = null;
      return false;
    }
    dolly ??= mount();
    view = goal = dolly.step(to, seconds, attentive);
    if (!dolly.near(to)) return true;
    view = goal = to;
    return false;
  }
  const nearlyWhole = (w) => w >= base * 0.94;
  function centred(a, w) {
    const { x0, x1, y0, y1 } = body(a);
    return within({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, w });
  }
  // Buttons and keys step through whole pixel sizes.
  function zoom(delta) {
    let n = canvasWidth() / goal.w;
    for (let i = 0; i < Math.abs(delta); i++) n = delta > 0 ? Math.ceil(n * 1.3 - 0.01) : Math.floor(n / 1.3 + 0.01);
    resize(preset(n));
  }
  // In on the selected worker, and out toward the whole room.
  function resize(width) {
    const w = clamp(width, closest, base);
    if (nearlyWhole(w)) return glide(whole(), 350);
    if (w < goal.w) {
      const a = person(options.selected);
      return glide(a ? centred(a, w) : within({ ...goal, w }), 350);
    }
    const all = whole(),
      k = (w - goal.w) / (all.w - goal.w);
    glide(within({ x: mix(goal.x, all.x, k), y: mix(goal.y, all.y, k), w }), 350);
  }
  // Up close, bring someone outside the picture into it.
  function show(id) {
    const a = person(id);
    if (!a || nearlyWhole(goal.w)) return;
    const { x0, x1, y0, y1 } = body(a),
      across = goal.w / 2,
      down = across / aspect;
    if (x0 >= goal.x - across && x1 <= goal.x + across && y0 >= goal.y - down && y1 <= goal.y + down) return;
    glide(centred(a, goal.w), 350);
  }

  // World to canvas. Rounding both edges leaves no seams between neighbours.
  const X = (x) => Math.round(ox + x * s),
    Y = (y) => Math.round(oy + y * s);
  function block(x, y, w, h, color) {
    const a = X(x),
      b = Y(y);
    ctx.fillStyle = color;
    ctx.fillRect(a, b, Math.max(1, X(x + w) - a), Math.max(1, Y(y + h) - b));
  }
  // Where someone is, and the top of their nameplate. Whoever has the lower feet stands in front.
  function body(a) {
    if (a.walk) {
      const { x, y } = a.walk;
      if (a.action === 'nap') return { x0: x - 27, x1: x + 24, y0: y - 37, y1: y + 7, feet: y, plate: y + 11 };
      return { x0: x - 16, x1: x + 16, y0: y - 64, y1: y + 3, feet: y, plate: y + 8 };
    }
    const [x, y] = seatAt(a.seat);
    return { x0: x - 15, x1: x + 16, y0: y - 42, y1: y + 8, feet: y + 6, plate: y + 14 };
  }
  function desk(a) {
    const [x, y, dir] = seatAt(a.seat);
    return { x0: x + (dir > 0 ? -10 : -60), x1: x + (dir > 0 ? 60 : 10), y0: y - 82, y1: y + 8 };
  }
  // Paw prints on the floor lie behind people and the desks.
  function covered(x, y) {
    const inside = ({ x0, x1, y0, y1 }) => x >= x0 - 3 && x <= x1 + 3 && y >= y0 && y <= y1;
    for (let seat = 0; seat < seats.length; seat++) if (inside(desk({ seat }))) return true;
    return room.actors.some((a) => inside(body(a)) || (a.hasDesk && a.seat >= seats.length && inside(desk(a))));
  }
  // Captions come and go with a shot. Without motion they stay as long as it does.
  function caption(now, px) {
    if (!(screen === 'cinema' || options.cinematic) || !shown?.text || options.captions === false) return null;
    const age = now - shown.at,
      alpha = still ? 1 : clamp(Math.min((age - 500) / 600, (9000 - age) / 900), 0, 1);
    return alpha ? signs.caption(shown, alpha, { W, H, px }) : null;
  }
  function brackets(a) {
    const { x0, x1, y0, y1 } = body(a);
    for (const x of [x0, x1 - 5]) for (const y of [y0, y1 - 1]) block(x, y, 5, 1, gold);
    for (const x of [x0, x1 - 1]) for (const y of [y0, y1 - 5]) block(x, y, 1, 5, gold);
  }

  // The part of the room in the picture `v`, with some to spare.
  function reach(v, extra) {
    const across = v.w / 2 + extra,
      down = v.w / aspect / 2 + extra;
    return { x0: v.x - across, x1: v.x + across, y0: v.y - down, y1: v.y + down };
  }
  // Whether the view has left what was last painted. Beyond the room there is nothing to paint.
  function strayed() {
    if (!port) return false;
    const { left, width, height } = bounds,
      { x0, x1, y0, y1 } = reach(view, 0);
    return (
      Math.max(left, x0) < port.x0 ||
      Math.min(left + width, x1) > port.x1 ||
      Math.max(0, y0) < port.y0 ||
      Math.min(height, y1) > port.y1
    );
  }
  function paintRoom() {
    port = reach(view, spare);
    if (flight) {
      const next = reach(flight.to, spare);
      for (const key of ['x0', 'y0']) port[key] = Math.min(port[key], next[key]);
      for (const key of ['x1', 'y1']) port[key] = Math.max(port[key], next[key]);
    }
    renderRoom(room.actors, time, {
      ...options,
      stats: room.stats,
      phase: room.phase,
      visitors,
      still,
      viewport: port,
      landmarks,
      // How far the view has moved right of the room's middle, in room pixels.
      drift: still ? 0 : view.x - middle,
    });
    stageAt = time;
  }

  // What is left of the picture before the light changed. The new one comes in from the
  // left, a cluster of windows at a time.
  function drawOld(now) {
    const k = (now - old.at) / sweeping,
      { canvas: before } = old;
    if (k >= 1 || still || before.width !== W || before.height !== H || ['x', 'y', 'w'].some((key) => old.view[key] !== view[key])) {
      old = null;
      return;
    }
    const side = Math.max(8, Math.round((tile * W) / cssW));
    for (let j = 0; j * side < H; j++)
      for (let i = 0; i * side < W; i++) {
        if ((0.72 * i * side) / W + 0.28 * hash((i >> 1) * 57 + (j >> 1)) <= k) continue;
        const x = i * side,
          y = j * side,
          w = Math.min(side, W - x),
          h = Math.min(side, H - y);
        ctx.drawImage(before, x, y, w, h, x, y, w, h);
      }
  }

  // The city, and the room in front of it, with room point (0, 0) at (ox, oy).
  let fine;
  function drawScene(g, W, H, s, ox, oy) {
    const x = Math.round(ox + bounds.left * s),
      y = Math.round(oy);
    g.imageSmoothingEnabled = false;
    drawCity(g, {
      W, H, s, ox, oy, bounds, time, still,
      now: options.now,
      light: options.light ?? lighting(),
      weather: options.weather,
      season: options.season,
    });
    // Whole pixels up close, averaged pixels from a distance.
    g.imageSmoothingEnabled = s < 1;
    g.imageSmoothingQuality = 'medium';
    g.drawImage(stage, x, y, Math.round(ox + (bounds.left + bounds.width) * s) - x, Math.round(oy + stage.height * s) - y);
    g.imageSmoothingEnabled = false;
  }

  function paint(fresh) {
    const width = canvasWidth(),
      height = Math.max(1, Math.round(width / aspect));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    W = width;
    H = height;
    const now = performance.now();
    advance(now);
    const directed = direct(now);
    s = W / view.w;
    ox = W / 2 - view.x * s;
    oy = H / 2 - view.y * s;
    // At rest the room lies on the canvas's own pixels.
    if (!flight && !directed) {
      ox = Math.round(ox);
      oy = Math.round(oy);
    }
    // The room keeps the office's own pace, by its clock, while the camera travels at full rate.
    const { board, layout, selected } = options,
      parts = [board, layout?.desks, layout?.monitors, layout?.rugs];
    if (strayed() || (fresh && (still || parts.some((part, i) => part !== painted[i]) || time - stageAt >= 0.032))) {
      painted = parts;
      paintRoom();
    }
    // Between two whole zooms a room pixel would come out two canvas pixels wide here and
    // one there. The scene is drawn at the next whole size instead and scaled down, which
    // keeps every pixel the same size and lets the camera glide by less than one.
    const n = Math.ceil(s - 0.001);
    if (s > 1 && s < 4 && n - s > 0.001) {
      const k = n / s,
        fx = Math.ceil(ox * k),
        fy = Math.ceil(oy * k);
      fine ??= document.createElement('canvas').getContext('2d', { alpha: false });
      const w = Math.ceil(W * k) + 1,
        h = Math.ceil(H * k) + 1;
      if (fine.canvas.width !== w || fine.canvas.height !== h) {
        fine.canvas.width = w;
        fine.canvas.height = h;
      }
      drawScene(fine, w, h, n, fx, fy);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'low';
      ctx.drawImage(fine.canvas, fx - ox * k, fy - oy * k, W * k, H * k, 0, 0, W, H);
      ctx.imageSmoothingEnabled = false;
    } else drawScene(ctx, W, H, s, ox, oy);
    const px = W / cssW,
      inspected = selected ?? (tracked?.length === 1 ? tracked[0] : undefined);
    if (fresh && !still) trails.note(room.actors, time);
    if (inspected) trails.draw(inspected, time, covered, block);
    options.overlay?.(ctx, room.actors, body, X, Y, px, time);
    if (options.database) drawTrails(ctx, oracleTrails(options.database, room.actors, seatAt, options.now, still),
      { x: (x) => ox + x * s, y: (y) => oy + y * s, s, px }, time);
    const chosen = person(selected);
    if (chosen) brackets(chosen);
    const words = caption(now, px);
    const focus = new Set(tracked ?? shown?.ids);
    // Test against this frame, not the agent that was under the last mousemove.
    const hover = pointer && !drag && characterAt(pointer)?.id;
    const placed = signs.draw(room.actors, { W, H, s, px, X, Y, body, options, hover, focus, reserved: words?.box });
    options.clouds?.(ctx, room.actors, body, X, Y, px, time, placed);
    words?.paint();
    if (old) drawOld(now);
    dirty = false;
    return (busy = !!flight || directed || !!old || !!drag?.moved);
  }

  // Input repaints itself between calls to draw(), and steps aside while they come at full rate.
  function request() {
    if (!room) return;
    dirty = true;
    raf ||= requestAnimationFrame(tick);
  }
  function tick() {
    raf = 0;
    if ((dirty || busy) && performance.now() - lastDraw > 34) paint(false);
    if (dirty || busy) raf = requestAnimationFrame(tick);
  }

  // Pointers, as fractions of the canvas.
  function place(e) {
    const box = canvas.getBoundingClientRect();
    return { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height };
  }
  const contains = ({ x0, x1, y0, y1 }, x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  function characterAt(p) {
    const x = (p.x * W - ox) / s, y = (p.y * H - oy) / s;
    let found, front = -Infinity;
    for (const a of room.actors) {
      const box = body(a);
      if (box.feet >= front && contains(box, x, y)) {
        found = a;
        front = box.feet;
      }
    }
    return found;
  }
  // Signs and desks are clickable, but neither counts as hovering a body.
  function pick(p) {
    if (!room) return null;
    const agent = signs.hit(p.x * W, p.y * H) ?? characterAt(p)?.id;
    if (agent) return { agent };
    const x = (p.x * W - ox) / s, y = (p.y * H - oy) / s;
    const fixture = fixtureAt(x, y, room.actors, options.layout);
    if (fixture) return { fixture };
    const found = room.actors.find(a => !a.walk && contains(desk(a), x, y));
    return found ? { agent: found.id } : null;
  }
  function point(p) {
    const previous = room && pointer && characterAt(pointer);
    pointer = p;
    canvas.style.cursor = drag?.moved ? 'grabbing' : p && pick(p) ? 'pointer' : 'default';
    if (room && previous !== (p ? characterAt(p) : null)) request();
  }
  // Scale about the world point under `from`, leaving it under `to`.
  function scaled(v, from, w, to = from) {
    w = clamp(w, closest, base);
    return within({
      x: v.x + (from.x - 0.5) * v.w - (to.x - 0.5) * w,
      y: v.y + ((from.y - 0.5) * v.w - (to.y - 0.5) * w) / aspect,
      w,
    });
  }
  // Comes to rest on whole pixels, or on the whole room when close to it. `direction` is
  // 1 after zooming in and -1 after zooming out, about the point `from`.
  function settle(direction = 0, from = { x: 0.5, y: 0.5 }) {
    if (goal.w >= base) return;
    const w = clamp(crisp(goal.w, direction), closest, base);
    if (nearlyWhole(w)) glide(whole(), 250);
    else if (Math.abs(w - goal.w) > 0.01) glide(scaled(goal, from, w), 200, brake);
  }
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button || !room) return;
    manual();
    clearTimeout(settling);
    canvas.setPointerCapture(e.pointerId);
    const p = place(e);
    touches.set(e.pointerId, p);
    if (touches.size === 1) drag = { start: p, moved: false };
    else drag.moved = true;
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = place(e),
      before = touches.get(e.pointerId);
    if (!before) {
      if (e.pointerType !== 'touch') point(p);
      return;
    }
    if (!drag.moved && Math.hypot(p.x - drag.start.x, (p.y - drag.start.y) / aspect) * cssW < 6) return;
    drag.moved = true;
    if (touches.size === 1) glide(scaled(view, before, view.w, p), 0);
    else {
      const other = [...touches].find(([key]) => key !== e.pointerId)[1];
      const span = (q) => Math.max(0.02, Math.hypot(q.x - other.x, (q.y - other.y) / aspect));
      const centre = (q) => ({ x: (q.x + other.x) / 2, y: (q.y + other.y) / 2 });
      glide(scaled(view, centre(before), (view.w * span(before)) / span(p), centre(p)), 0);
    }
    touches.set(e.pointerId, p);
    canvas.style.cursor = 'grabbing';
  });
  function release(e) {
    if (!touches.delete(e.pointerId) || touches.size) return;
    const { moved } = drag,
      p = place(e);
    drag = null;
    if (moved) settle();
    else if (e.type === 'pointerup') {
      const hit = pick(p);
      if (hit?.fixture) onFixture?.(hit.fixture);
      else if (hit) onAgent?.(hit.agent);
    }
    point(e.pointerType === 'touch' || e.type === 'pointercancel' ? null : p);
    request();
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointerleave', () => {
    if (!touches.size) point(null);
  });
  // Inside another page the wheel goes on scrolling that page, and zooms only with a key held.
  const framed = !!globalThis.parent && globalThis.parent !== globalThis;
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (framed && !e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      if (!e.deltaY || !room || touches.size) return;
      manual();
      const lines = [1, 16, 400][e.deltaMode],
        force = clamp(e.deltaY * lines * (e.ctrlKey ? 0.01 : 0.0016), -0.5, 0.5),
        p = place(e);
      glide(scaled(goal, p, goal.w * Math.exp(force)), 150, brake);
      clearTimeout(settling);
      settling = setTimeout(() => settle(-Math.sign(force), p), 180);
    },
    { passive: false },
  );
  measure(canvas.clientWidth || 1024, canvas.clientHeight || 576);
  reframe(0);
  new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    if (!width || !height) return;
    measure(width, height);
    reframe(0);
  }).observe(canvas);

  return {
    // Every snapshot passes through here before it is drawn, so that turning
    // direction on later never replays what happened in the meantime.
    cue(workers, now, initial = false) {
      const director = tracked ? null : inCharge(),
        time = performance.now();
      for (const each of [follower, screensaver]) each.cue(workers, now, time, initial || each !== director);
    },
    // `next` is the office: { actors, stats, phase }.
    draw(next, t, opts = {}) {
      room = next;
      time = t;
      // Turning direction on ends whatever the camera was asked to look at before.
      const handed = opts.cinematic && !options.cinematic;
      options = opts;
      if (handed) letGo();
      still = !!opts.still;
      furnish();
      makeRoom();
      const mode = opts.screen ?? 'off';
      if (mode !== screen) change(mode);
      const moving = paint(true);
      lastDraw = performance.now();
      return moving;
    },
    home: goHome,
    // The crew, or from there the whole building. Tells whether it is the building.
    fit() {
      if (goal !== rest || nearlyWhole(goal.w)) {
        goHome();
        return false;
      }
      letGo();
      clearTimeout(settling);
      glide(whole(), 600);
      return true;
    },
    // Lets what is drawn next replace the present picture gradually.
    sweep() {
      if (still || !lastDraw || !W) return;
      const before = document.createElement('canvas');
      before.width = W;
      before.height = H;
      before.getContext('2d').drawImage(canvas, 0, 0);
      old = { canvas: before, view, at: performance.now() };
    },
    get sweeping() {
      return !!old;
    },
    // Where someone's face is in the window, or nothing while they are out of the picture.
    spot(id) {
      const a = person(id);
      if (!a || !W) return;
      const { x0, x1, y0 } = body(a),
        frame = canvas.getBoundingClientRect(),
        x = X((x0 + x1) / 2) / W,
        y = Y(y0 + 14) / H;
      if (x < 0 || x > 1 || y < 0 || y > 1) return;
      return { x: frame.left + x * frame.width, y: frame.top + y * frame.height };
    },
    zoom(delta) {
      letGo();
      clearTimeout(settling);
      zoom(delta);
    },
    show(id) {
      letGo();
      clearTimeout(settling);
      show(id);
    },
    // Stays with someone wherever they go, or keeps several people in one picture, until
    // any other camera control is used. Takes an id or a list of them; without anyone in
    // the room it lets go. Tells whether anyone is being followed.
    track(who) {
      const ids = Array.isArray(who) ? [...new Set(who)] : [who];
      if (!ids.some(person)) {
        if (tracked) letGo();
        return false;
      }
      if (tracked?.length === ids.length && ids.every((id) => tracked.includes(id))) return true;
      // Someone joining or leaving a group does not restart the shot.
      if (!(tracked?.length > 1 && ids.length > 1)) {
        letGo();
        clearTimeout(settling);
        trackedW = ids.length > 1 ? 0 : goal.w > 520 ? clamp(crisp(420), closest, base) : goal.w;
      }
      stay(ids);
      request();
      return true;
    },
    // The view as numbers to return to, in room pixels. Nothing while it shows the whole room.
    where() {
      if (goal === rest || goal.w >= base) return;
      return { x: Math.round(goal.x), y: Math.round(goal.y), w: Math.round(goal.w) };
    },
    look(v) {
      letGo();
      clearTimeout(settling);
      glide(within(v), 0);
    },
    // Moves up to the whiteboard, or with `false` back to where the camera was before,
    // unless it has been moved since. Returns the milliseconds that takes.
    board(open = true) {
      const back = desktop;
      if (!open && !back) return 0;
      const from = back ?? goal;
      letGo();
      clearTimeout(settling);
      if (open) {
        desktop = from;
        glide(within({ ...whiteboard, w: preset(Math.floor(canvasWidth() / whiteboard.w)) }), 700);
      } else glide(from === rest ? home() : from.w >= base ? whole() : within(from), 700);
      return still ? 0 : 700;
    },
    // Shows each room pixel as `n` by `n` canvas pixels, or as near to that as the room
    // allows. Returns the canvas pixels per room pixel the camera comes to rest at.
    pixels(n) {
      if (n > 0) {
        letGo();
        clearTimeout(settling);
        // The smallest can show more than there is of the room, and then the city around it.
        const w = preset(Math.round(n));
        if (w > base) glide({ ...whole(), w }, 350);
        else resize(w);
      }
      return canvasWidth() / goal.w;
    },
  };
}
