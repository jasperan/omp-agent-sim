// The camera over the one shared office. World pixels are room pixels; a crowd extends the room's bounds.
import { seats, seatAt, extent, studio } from './studio.js';
import { createDirector, createDolly, cinema } from './director.js';
import { fixtureAt } from './fixtures.js';
import { providerIcon } from './badges.js';

const closest = 205;
// The nearest a directed shot comes, and the room it leaves around people.
const medium = 330,
  margin = 48;
// The screensaver keeps its distance and takes its time.
const distant = 480,
  surround = 72,
  slow = 1.1;
const gold = '#ffc170';
const away = ['finished', 'stopped', 'quiet', 'offline'];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, k) => a + (b - a) * k;
const swing = (p) => p * p * p * (p * (p * 6 - 15) + 10);
const brake = (p) => 1 - (1 - p) ** 3;

export function createCamera(canvas, { onAgent, onManual, onFixture }) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const stage = document.createElement('canvas');
  let bounds = extent(0);
  const middle = bounds.left + bounds.width / 2;
  stage.width = bounds.width;
  stage.height = bounds.height;
  const renderRoom = studio(stage);
  // The room's dotted backdrop carries on wherever the canvas shows more than the room.
  const tile = document.createElement('canvas');
  tile.width = tile.height = 12;
  const dot = tile.getContext('2d');
  dot.fillStyle = '#afa6eb1a';
  dot.fillRect(4, 4, 1, 1);
  const dots = ctx.createPattern(tile, 'repeat');
  const touches = new Map();

  let room = null,
    options = {},
    time = 0,
    still = false,
    stageAt = -Infinity,
    drawnBoard;
  let view = { x: 0, y: 0, w: 0 },
    goal = view,
    flight = null;
  // While `dolly` exists the director moves the camera. No `framing` means the whole room.
  const follower = createDirector(),
    screensaver = createDirector(cinema);
  let screen = 'off',
    dolly = null,
    framing = null,
    directedAt = 0;
  let hover = null,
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
  const mount = () => createDolly(view, screen === 'cinema' ? slow : undefined);
  const whole = () => ({ x: bounds.left + bounds.width / 2, y: bounds.height / 2, w: base });
  function within(v) {
    const { left, width, height } = bounds,
      w = clamp(v.w, closest, base),
      h = w / aspect;
    return {
      x: w >= width ? left + width / 2 : clamp(v.x, left + w / 2, left + width - w / 2),
      y: h >= height ? height / 2 : clamp(v.y, h / 2, height - h / 2),
      w,
    };
  }
  // A new canvas shape or room size keeps the same subject in frame.
  function reframe(ms) {
    const full = goal.w >= base;
    base = Math.max(bounds.width, bounds.height * aspect);
    // A directed camera eases into a new room size by itself.
    if (dolly && ms) return request();
    const to = full ? whole() : within(goal);
    if (flight && !ms) {
      goal = flight.to = to;
      request();
    } else glide(to, ms);
    if (dolly) dolly = mount();
  }
  // The room grows and shrinks with the highest seat in use.
  function furnish() {
    let highest = -1;
    for (const { seat } of room.actors) highest = Math.max(highest, seat);
    const next = extent(highest + 1);
    if (['left', 'width', 'height'].every((key) => next[key] === bounds[key])) return;
    bounds = next;
    stage.width = next.width;
    stage.height = next.height;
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
      const { x0, x1, y0, y1 } = body(mark);
      left = Math.min(left, x0);
      right = Math.max(right, x1);
      top = Math.min(top, y0);
      bottom = Math.max(bottom, y1);
    }
    const [least, gap] = screen === 'cinema' ? [distant, surround] : [medium, margin];
    const w = Math.max(least, right - left + 2 * gap, (bottom - top + 2 * gap) * aspect);
    return { x: (left + right) / 2, y: (top + bottom) / 2, w };
  }
  // Whoever moves the camera now, if anyone does. The aquarium outranks following.
  function inCharge() {
    if (screen === 'aquarium') return null;
    return screen === 'cinema' ? screensaver : options.cinematic ? follower : null;
  }
  // Leaves the camera where it is.
  function letGo() {
    follower.cancel();
    screensaver.cancel();
    dolly = framing = null;
  }
  // A screensaver starts from the whole room. Leaving one returns there too,
  // unless someone has taken the camera by hand.
  function change(next) {
    const directed = !!dolly;
    screen = next;
    letGo();
    if (screen === 'off' && !directed) return;
    clearTimeout(settling);
    if (screen === 'cinema' && !still) {
      flight = null;
      dolly = mount();
    } else glide(whole(), 600);
  }
  function manual() {
    letGo();
    onManual?.();
  }
  // Moves a directed camera, and tells whether it is still travelling.
  function direct(now) {
    const seconds = clamp((now - directedAt) / 1000, 0, 0.1);
    directedAt = now;
    const director = inCharge();
    if (!director || touches.size) {
      letGo();
      return false;
    }
    // Paused motion freezes the picture. Once resumed, it eases back to the whole room.
    if (still) {
      director.cancel();
      return false;
    }
    const marks = director.follow(room.actors, now);
    if (!marks) framing = null;
    else if (marks.length) framing = compose(marks);
    if (!dolly) {
      if (!framing || flight) return false;
      clearTimeout(settling);
      dolly = mount();
    }
    const to = framing ? within(framing) : whole();
    view = goal = dolly.step(to, seconds);
    if (!dolly.near(to)) return true;
    if (!framing) {
      view = goal = to;
      dolly = null;
    }
    return false;
  }
  const nearlyWhole = (w) => w >= base * 0.94;
  function centred(a, w) {
    const { x0, x1, y0, y1 } = body(a);
    return within({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, w });
  }
  // Buttons and keys zoom in on the selected worker, and out toward the whole room.
  function zoom(delta) {
    const w = clamp(goal.w / 1.5 ** delta, closest, base);
    if (nearlyWhole(w)) return glide(whole(), 350);
    if (w < goal.w) {
      const a = room?.actors.find((a) => a.id === options.selected);
      return glide(a ? centred(a, w) : within({ ...goal, w }), 350);
    }
    const all = whole(),
      k = (w - goal.w) / (all.w - goal.w);
    glide(within({ x: mix(goal.x, all.x, k), y: mix(goal.y, all.y, k), w }), 350);
  }
  // Up close, bring someone outside the picture into it.
  function show(id) {
    const a = room?.actors.find((a) => a.id === id);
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
  function backdrop() {
    const shade = ctx.createLinearGradient(0, Y(0), 0, Y(bounds.height));
    shade.addColorStop(0, '#102337');
    shade.addColorStop(1, '#0c1929');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(s, s);
    ctx.fillStyle = dots;
    ctx.fillRect(-ox / s, -oy / s, W / s, H / s);
    ctx.restore();
  }

  // Lettering is set in canvas pixels, so it stays sharp at any distance.
  function shorten(text, space) {
    if (ctx.measureText(text).width <= space) return text;
    // Monospaced type: one measurement gives the length that fits.
    const n = Math.floor(space / ctx.measureText('0').width) - 1;
    return n > 0 ? text.slice(0, n) + '…' : '';
  }
  // Where someone is, and the top of their nameplate. Whoever has the lower feet stands in front.
  function body(a) {
    if (a.walk) {
      const { x, y } = a.walk;
      if (a.action === 'nap') return { x0: x - 27, x1: x + 24, y0: y - 37, y1: y + 7, feet: y, plate: y + 11 };
      return { x0: x - 16, x1: x + 16, y0: y - 64, y1: y + 3, feet: y, plate: y + 8 };
    }
    const [x, y] = seatAt(a.seat);
    // Past the last desk, people sit on the floor.
    if (a.seat >= seats.length) return { x0: x - 15, x1: x + 15, y0: y - 34, y1: y + 5, feet: y, plate: y + 7 };
    return { x0: x - 15, x1: x + 16, y0: y - 42, y1: y + 8, feet: y + 6, plate: y + 14 };
  }
  function desk(a) {
    const [x, y, dir] = seatAt(a.seat);
    return { x0: x + (dir > 0 ? -2 : -60), x1: x + (dir > 0 ? 60 : 2), y0: y - 56, y1: y + 8 };
  }
  function nameplates(px) {
    const all = options.labels && s / px >= 0.9,
      size = clamp((7 * s) / px, 11, 14) * px,
      pad = 6 * px,
      light = size * 0.5,
      lead = pad + light * 2,
      iconSize = Math.round(size + 4 * px),
      h = Math.ceil(size + 9 * px);
    ctx.font = `bold ${Math.round(size)}px ui-monospace,'Cascadia Mono',monospace`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    // Where names collide the first in this order keeps its place. The selected and pointed-at ones always show.
    const rank = (a) =>
      a.id === options.selected ? 0 : a.id === hover ? 1 : a.state === 'blocked' ? 2 : a.walk ? 4 : 3;
    const crew = room.actors.filter((a) => all || rank(a) < 2).sort((a, b) => rank(a) - rank(b) || a.seat - b.seat);
    if (!crew.length) return;
    const placed = [];
    const faces = room.actors.map((a) => {
      const { x0, x1, y0 } = body(a);
      return { x: X(x0), right: X(x1), y: Y(y0), bottom: Y(y0 + 26) };
    });
    for (const a of crew) {
      const { x0, x1, y0, y1, plate } = body(a);
      // Names stay with their owners instead of gathering at the edge of the picture.
      if (X(x1) <= 0 || X(x0) >= W || Y(y1) <= 0 || Y(y0) >= H) continue;
      const icon = providerIcon(a.provider),
        indent = icon ? lead + iconSize + 4 * px : lead,
        text = shorten(a.nickname, Math.max(94 * s, 96 * px) - indent - pad),
        w = Math.ceil(ctx.measureText(text).width + indent + pad),
        x = clamp(X((x0 + x1) / 2) - (w >> 1), 0, Math.max(0, W - w)),
        top = clamp(Y(plate), 0, H - h);
      const free = (y) =>
        !faces.some((q) => x < q.right && q.x < x + w && y < q.bottom && y + h > q.y) &&
        !placed.some((q) => x < q.x + q.w && q.x < x + w && Math.abs(y - q.y) < h);
      const y = [top, top - h - 2, top + h + 2].find((y) => y >= 0 && y + h <= H && free(y));
      if (y === undefined && rank(a) > 1) continue;
      placed.push({ a, text, icon, indent, x, y: y ?? top, w });
    }
    for (const { a, text, icon, indent, x, y, w } of placed.reverse()) {
      const lit = rank(a) < 2;
      ctx.fillStyle = lit ? '#f3eefb' : '#16131f';
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 5 * px);
      ctx.fill();
      ctx.fillStyle = a.state === 'blocked' ? gold : away.includes(a.state) ? '#8d86a3' : '#62d9a8';
      ctx.beginPath();
      ctx.arc(x + pad + light / 2, y + h / 2, light / 2, 0, 2 * Math.PI);
      ctx.fill();
      if (icon) {
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(icon.canvas, Math.round(x + lead), Math.round(y + (h - iconSize) / 2), iconSize, iconSize);
        ctx.imageSmoothingEnabled = false;
      }
      ctx.fillStyle = lit ? '#231b34' : '#fff6e6';
      ctx.fillText(text, x + indent, y + h / 2);
    }
  }
  function brackets(a) {
    const { x0, x1, y0, y1 } = body(a);
    for (const x of [x0, x1 - 5]) for (const y of [y0, y1 - 1]) block(x, y, 5, 1, gold);
    for (const x of [x0, x1 - 1]) for (const y of [y0, y1 - 5]) block(x, y, 1, 5, gold);
  }

  function paint(fresh) {
    const width = Math.min(3840, Math.round(cssW * (devicePixelRatio || 1))),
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
    // The room keeps the office's own pace, by its clock, while the camera travels at full rate.
    if (fresh && (still || options.board !== drawnBoard || time - stageAt >= 0.04)) {
      drawnBoard = options.board;
      renderRoom(room.actors, time, {
        stats: room.stats,
        weather: options.weather,
        season: options.season,
        book: options.book,
        still,
        phase: room.phase,
        light: options.light,
        board: options.board,
        now: options.now,
        flying: options.flying,
        database: options.database,
        // How far the view has moved right of the room's middle, in room pixels.
        drift: still ? 0 : view.x - middle,
      });
      stageAt = time;
    }
    const x = X(bounds.left),
      y = Y(0),
      w = X(bounds.left + bounds.width) - x,
      h = Y(bounds.height) - y;
    // Whole pixels up close, averaged pixels from a distance.
    ctx.imageSmoothingEnabled = false;
    if (x > 0 || y > 0 || x + w < W || y + h < H) backdrop();
    ctx.imageSmoothingEnabled = s < 1;
    ctx.imageSmoothingQuality = 'medium';
    ctx.drawImage(stage, x, y, w, h);
    const px = W / cssW;
    options.overlay?.(ctx, room.actors, body, X, Y, px, time);
    const chosen = room.actors.find((a) => a.id === options.selected);
    if (chosen) brackets(chosen);
    nameplates(px);
    dirty = false;
    return (busy = !!flight || directed || !!drag?.moved);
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
  // What is under the pointer: { agent } with their id, { fixture } as fixtureAt() names it, or nothing.
  function pick(p) {
    if (!room) return null;
    const x = view.x + (p.x - 0.5) * view.w,
      y = view.y + ((p.y - 0.5) * view.w) / aspect,
      inside = ({ x0, x1, y0, y1 }) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
    // The frontmost body under the pointer wins, then a prop. The rest of a desk stands in for its occupant.
    let found,
      front = -Infinity;
    for (const a of room.actors) {
      const box = body(a);
      if (box.feet >= front && inside(box)) {
        found = a;
        front = box.feet;
      }
    }
    if (found) return { agent: found.id };
    const fixture = fixtureAt(x, y, room.actors);
    if (fixture) return { fixture };
    found = room.actors.find((a) => !a.walk && a.seat < seats.length && inside(desk(a)));
    return found ? { agent: found.id } : null;
  }
  function point(p) {
    const hit = p && pick(p),
      next = hit?.agent ?? null,
      same = next === hover;
    hover = next;
    canvas.style.cursor = drag?.moved ? 'grabbing' : hit ? 'pointer' : 'default';
    if (!same) request();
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
  // Close to the whole room, come to rest on it.
  function settle() {
    if (nearlyWhole(goal.w)) glide(whole(), 250);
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
    point(e.pointerType === 'touch' ? null : p);
    request();
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointerleave', () => {
    if (!touches.size) point(null);
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (!e.deltaY || !room || touches.size) return;
      manual();
      const lines = [1, 16, 400][e.deltaMode],
        force = clamp(e.deltaY * lines * (e.ctrlKey ? 0.01 : 0.0016), -0.5, 0.5);
      glide(scaled(goal, place(e), goal.w * Math.exp(force)), 150, brake);
      clearTimeout(settling);
      settling = setTimeout(settle, 180);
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
      const director = inCharge(),
        time = performance.now();
      for (const each of [follower, screensaver]) each.cue(workers, now, time, initial || still || each !== director);
    },
    // `next` is the office: { actors, stats, phase }.
    draw(next, t, opts = {}) {
      room = next;
      time = t;
      options = opts;
      still = !!opts.still;
      furnish();
      const mode = opts.screen ?? 'off';
      if (mode !== screen) change(mode);
      const moving = paint(true);
      lastDraw = performance.now();
      return moving;
    },
    fit() {
      letGo();
      clearTimeout(settling);
      glide(whole(), 600);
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
  };
}
