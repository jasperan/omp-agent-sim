// The office tower: a cutaway of the whole building, an elevator to every floor
// and the shared rooms themselves. Every project works in the main studio, which is
// the office's own room, so choosing it hands over through showStudio.
import { box, disc, line } from '../scene/workbench.js';
import { createTower, describe, floors, roomInfo } from './tower-model.js';
import { drawTower } from './tower-facade.js';
import { drawRoom, height, width } from './tower-rooms.js';
import { providerIcon } from '../crew/badges.js';
import { palette } from '../scene/infrastructure.js';
import { openWork, results, rests } from '../crew/work-log.js';
import { isRead } from '../scene/server-room.js';
import { lighting } from '../scene/atmosphere.js';
import { drawBridge, drawWing } from './wing-art.js';
import { wingInfo, wings } from './wing-rooms.js';
import { draw as icon } from '../panels/icons.js';

const { ink, paper, oak, honey, mint } = palette;
const { round, min, max } = Math;
const clamp = (v, a, b) => max(a, min(b, v));
const ease = (k) => k * k * (3 - 2 * k);
const glowing = 60_000; // A floor stays lit this long after its last recorded result.
const zoom = 460, shut = 300, tick = 90, part = 380; // Milliseconds of an elevator ride.
const stroll = 620; // Milliseconds to cross the bridge

function make(tag, props, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
// Lettering is set in canvas pixels, like the office's nameplates. Returns the space taken by names.
function lettering(g, labels, scale, px) {
  const placed = [];
  g.textBaseline = 'middle';
  for (const { text, x, y, size, color, bg, width: space, align = 'center', name } of labels) {
    if (!name && size * scale < 8.5 * px) continue;
    const tall = round(name ? max(10 * px, size * scale) : size * scale), pad = bg ? round(tall * 0.4) : 0;
    g.font = `bold ${tall}px ui-monospace,'Cascadia Mono',monospace`;
    const each = g.measureText('0').width, fits = space ? Math.floor((space * scale) / each) : Infinity;
    const shown = text.length > fits ? text.slice(0, max(1, fits - 1)) + '…' : text;
    const w = shown.length * each + 2 * pad, left = align === 'left' ? x * scale : x * scale - w / 2, top = y * scale - tall * 0.7;
    if (name) placed.push({ x: left, y: top, w, h: tall * 1.4 });
    if (bg) {
      g.fillStyle = bg;
      g.beginPath();
      g.roundRect(left, top, w, tall * 1.4, 3 * px);
      g.fill();
    }
    g.fillStyle = color;
    g.textAlign = 'left';
    g.fillText(shown, left + pad, y * scale);
  }
  return placed;
}
// Brass doors across the whole view, with the floor dial over them.
function elevatorDoors(g, closed, dial) {
  const half = round(320 * closed);
  for (const side of [0, 1]) {
    const x = side ? width - half : 0, edge = side ? x : half - 6;
    box(g, x, 0, half, height, '#b86f49');
    for (let i = 0; i < 9; i++) {
      const X = side ? x + 14 + i * 36 : half - 32 - i * 36;
      box(g, X, 58, 18, height - 92, '#9c5a44');
      box(g, X, 58, 18, 2, honey);
      box(g, X + 8, 76, 2, height - 128, oak);
    }
    box(g, edge, 0, 6, height, ink);
    box(g, side ? edge + 6 : edge - 3, 0, 3, height, honey);
  }
  if (closed < 1) return;
  disc(g, 320, 34, 62, 26, ink);
  disc(g, 320, 34, 59, 23, honey);
  disc(g, 320, 34, 55, 20, '#1b2f45');
  for (let i = 0; i <= 6; i++) {
    const a = Math.PI * (1 + i / 6);
    disc(g, round(320 + 45 * Math.cos(a)), round(42 + 20 * Math.sin(a)), 2, 2, paper);
  }
  const a = Math.PI * (1 + clamp(dial, 0, 1));
  line(g, 320, 42, round(320 + 38 * Math.cos(a)), round(42 + 17 * Math.sin(a)), 3, mint);
  disc(g, 320, 42, 4, 3, paper);
}

// `openWing` lets a visitor into a room of the east wing, and `watch` tells what is up there:
// { alerts, warned, held, notes }, where a room's note is { text, mark }.
export function createBuilding({ showStudio, select, clouds, openWing, watch }) {
  const tower = createTower();
  let view = { workers: [], actors: [], memory: {}, now: Date.now() },
    actors = new Map(), scene = 0, updatedAt = 0;
  let place = 'tower', ride = null, hover = null, pointer = null, hits = [];
  let raf = 0, sized = 0, ratio = 1, toured;
  tower.update(view);

  const stage = document.createElement('canvas');
  stage.width = width;
  stage.height = height;
  const g = stage.getContext('2d');
  const canvas = make('canvas', { className: 'tower-canvas' });
  canvas.setAttribute('role', 'img');
  const out = canvas.getContext('2d', { alpha: false });
  const title = make('h2', { id: 'tower-title', textContent: 'Building', tabIndex: -1 }),
    source = make('span', { className: 'tower-source' }),
    back = make('button', { type: 'button', className: 'tower-back', textContent: 'Whole building', hidden: true }),
    leave = make('button', { type: 'button', className: 'tower-close', textContent: '×', title: 'Close building' }),
    panel = make('div', { className: 'tower-panel' }),
    caption = make('section', { className: 'tower-caption' }),
    status = make('p', { className: 'unseen' });
  leave.setAttribute('aria-label', 'Close building');
  panel.setAttribute('role', 'navigation');
  panel.setAttribute('aria-label', 'Elevator buttons');
  status.setAttribute('role', 'status');
  // The notes in parts, so that news in one never moves the buttons of another.
  const parts = Object.fromEntries(['intro', 'running', 'here', 'record'].map((key) => [key, make('div', {})]));
  caption.append(...Object.values(parts));
  const dialog = make(
    'dialog',
    { className: 'ah-tower' },
    make('header', {}, title, source, back, leave),
    make('div', { className: 'tower-body' }, make('div', { className: 'tower-view' }, canvas), panel, caption),
    status,
  );
  dialog.setAttribute('aria-labelledby', 'tower-title');
  document.body.append(dialog);

  // ——— What the records say, floor by floor ———
  const clock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const connected = () => !!(view.demo || view.replay || view.online);
  const now = () => (view.still ? view.now : view.now + max(0, scene - updatedAt) * 1000);
  const working = () => view.workers.filter((w) => !rests(w));
  const worker = (id) => view.workers.find((w) => w.id === id);
  function providers() {
    const found = new Map();
    for (const w of working()) {
      const entry = found.get(w.provider ?? null) ?? { provider: w.provider ?? null, workers: 0, streaming: false, tps: 0 };
      entry.workers++;
      // A stream without a current rate lights the lamp but adds no rate.
      const tps = view.rates?.get(w.id);
      if (tps !== undefined || actors.get(w.id)?.keyframe !== undefined) entry.streaming = true;
      entry.tps += tps ?? 0;
      found.set(entry.provider, entry);
    }
    return [...found.values()].sort((a, b) => !a.provider - !b.provider || b.workers - a.workers);
  }
  // For the displays in the operations room: busiest first, then the longest record.
  function projects() {
    const found = new Map(), memory = view.memory ?? {};
    const entry = (name) => {
      if (!found.has(name)) found.set(name, { name, active: 0, last: undefined, completed: memory[name]?.completed ?? 0 });
      return found.get(name);
    };
    for (const w of view.workers) {
      const q = entry(w.project);
      if (!rests(w)) q.active++;
      for (const r of results(w)) if (r.kind === 'test' && r.result !== 'ended' && !(q.last?.at > r.at)) q.last = r;
    }
    for (const name of Object.keys(memory)) entry(name);
    return [...found.values()]
      .sort((a, b) => b.active - a.active || b.completed - a.completed || a.name.localeCompare(b.name))
      .map(({ name, active, last }) => ({ name, active, test: last && (last.result === 'done' ? 'passed' : 'failed') }));
  }
  const oracle = () => working().flatMap((w) => (w.oracle ?? []).filter((op) => op.phase === 'running'));
  function lit(f) {
    if (f.id === 'operations') return working().length > 0;
    if (f.type === 'studio') return working().length > 0 || tower.on(f.id, scene).length > 0;
    const { open, log } = tower.facts(f.id);
    return tower.on(f.id, scene).length > 0 || (connected() && (open.length > 0 || (!!log[0] && now() - log[0].at < glowing)));
  }
  const tally = (log, kind, result = 'done') => log.filter((r) => r.kind === kind && r.result === result).length;
  function sceneFor(f, { open, log }) {
    switch (f.id) {
      case 'studio': {
        const desks = Array(12).fill(false);
        for (const q of tower.on('studio', scene)) if (!q.off && q.phase === 'at' && q.slot < 12) desks[q.slot] = true;
        return { desks };
      }
      case 'ci': return { pass: tally(log, 'test'), fail: tally(log, 'test', 'failed') };
      case 'git': return { commits: tally(log, 'commit'), pushing: open.some((o) => o.kind === 'push') };
      case 'dock': return { boxes: tally(log, 'container') };
      case 'exchange': return { providers: providers() };
      case 'operations': return { projects: projects() };
      case 'archive': return { boxes: tally(log, 'compact') };
    }
  }

  // ——— Painting ———
  // What is drawn at a point of the stage, frontmost first.
  const under = (p) => p && hits.findLast((h) => p.x >= h.x && p.x < h.x + h.w && p.y >= h.y && p.y < h.y + h.h);
  function paintPlace(id) {
    const labels = [], p = view.still ? 0 : scene, still = !!view.still;
    if (id === 'wing') {
      const looks = new Map([...actors].map(([id, a]) => [id, a.outfit ?? a.look])), { held, notes, ...state } = watch(), crew = working();
      hits = drawWing(g, { p, hover, labels, notes, light: view.light ?? lighting(), now: view.now,
        state: { ...state, active: crew.length, crew: crew.map((w) => ({ id: w.id, look: looks.get(w.id), held: held.has(w.id) })) } });
    } else if (id === 'tower') {
      hits = drawTower(g, tower, { p, scene, hover, labels, lit, sceneFor, actor: (id) => actors.get(id),
        light: view.light ?? lighting(), now: view.now });
      const { x, y, w, h } = drawBridge(g, 529, 111, hover === 'bridge');
      labels.push({ text: 'To the east wing', x: x + w / 2, y: y + 30.5, size: 6.2, color: '#ffedc4' });
      hits.push({ x, y, w, h, place: 'wing' });
    } else {
      const here = tower.on(id, scene), moving = here.find((q) => q.phase !== 'at');
      const doors = !moving ? 0 : moving.phase === 'in' ? clamp(3 - moving.k * 6, 0, 1) : clamp(moving.k * 6 - 4.6, 0, 1);
      const people = here.map((q) => {
        const w = worker(q.id);
        return { ...q, actor: actors.get(q.id), working: openWork(w).length > 0 };
      });
      hits = drawRoom(g, id, people, tower.facts(id), {
        now: now(), p, still, doors, labels, providers: providers(), projects: projects(), oracle: oracle().length,
        floors: floors.map((f) => ({ level: f.level, side: f.side, lit: lit(f) })),
      });
      hits.unshift({ x: 108, y: 92, w: 58, h: 84, back: true });
    }
    // A name shows only while the pointer is on that very person, who may walk away from it.
    const met = under(pointer), named = met?.worker && worker(met.worker);
    if (named) labels.push({ text: named.name, ...met.plate, size: 6.5, color: paper, bg: '#16131f', width: 110, name: true });
    return labels;
  }
  // Token clouds rise from the people drawn here, wherever they are standing.
  function receipts(placed, scale, px) {
    if (!clouds?.active()) return;
    const bodies = new Map();
    for (const { worker: id, x, y, w, h } of hits) {
      if (!id) continue;
      const b = bodies.get(id) ?? { id, x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
      b.x0 = min(b.x0, x);
      b.x1 = max(b.x1, x + w);
      b.y0 = min(b.y0, y);
      b.y1 = max(b.y1, y + h);
      // Clouds clear a tall sprite by its feet. The facade's figures are far smaller,
      // so there the top of the head alone sets the height.
      b.feet = place === 'tower' ? b.y0 + 95 : b.y1;
      bodies.set(id, b);
    }
    const at = (n) => round(n * scale);
    clouds.draw(out, [...bodies.values()], (b) => b, at, at, px, scene, placed);
  }
  function measure() {
    const w = canvas.clientWidth;
    if (!w) return false;
    ratio = devicePixelRatio || 1;
    sized = min(1920, max(320, round(w * ratio)));
    const h = round((sized * height) / width);
    if (canvas.width !== sized || canvas.height !== h) {
      canvas.width = sized;
      canvas.height = h;
    }
    return true;
  }
  const smooth = () => {
    out.imageSmoothingEnabled = sized < width;
    out.imageSmoothingQuality = 'high';
  };
  function draw() {
    if (!dialog.open || !measure()) return;
    const at = performance.now(), scale = sized / width, px = sized / canvas.clientWidth;
    smooth();
    if (!ride) {
      const labels = paintPlace(place);
      out.drawImage(stage, 0, 0, sized, canvas.height);
      return receipts(lettering(out, labels, scale, px), scale, px);
    }
    if (ride.stroll) return cross(at);
    const age = at - ride.start, { closeAt, rideFor } = ride, arrive = closeAt + shut + rideFor;
    if (age >= closeAt + shut && !ride.changed) {
      ride.changed = true;
      if (ride.to === 'studio') return enter();
      place = ride.to;
      refresh();
    }
    if (age >= arrive + part) {
      ride = null;
      return draw();
    }
    paintPlace(place);
    if (age >= closeAt) {
      const closed = age < closeAt + shut ? ease((age - closeAt) / shut) : age < arrive ? 1 : 1 - ease((age - arrive) / part);
      elevatorDoors(g, closed, ride.a + (ride.b - ride.a) * ease(clamp((age - closeAt - shut) / rideFor, 0, 1)));
    }
    // The way in from the street: close up on the chosen windows.
    const k = ride.rect && !ride.changed ? ease(clamp(age / zoom, 0, 1)) : 0;
    if (!k) return out.drawImage(stage, 0, 0, sized, canvas.height);
    const { x, y, w, h } = ride.rect, sw = width + (max(w, (h * width) / height) - width) * k, sh = (sw * height) / width;
    const cx = 320 + (x + w / 2 - 320) * k, cy = 180 + (y + h / 2 - 180) * k;
    out.drawImage(stage, clamp(cx - sw / 2, 0, width - sw), clamp(cy - sh / 2, 0, height - sh), sw, sh, 0, 0, sized, canvas.height);
  }
  // Over the bridge the two houses pass by side by side. Going into a room, the view closes in on it.
  function cross(at) {
    const k = clamp((at - ride.start) / ride.stroll, 0, 1), { to, rect } = ride;
    if (k === 1) {
      ride = null;
      if (rect) return visit(to);
      place = to;
      refresh();
      return draw();
    }
    const move = ease(k);
    paintPlace(place);
    if (rect) {
      const w = width + (rect.w - width) * move, h = (w * height) / width;
      const x = clamp(320 + (rect.x + rect.w / 2 - 320) * move - w / 2, 0, width - w), y = clamp(180 + (rect.y + rect.h / 2 - 180) * move - h / 2, 0, height - h);
      return out.drawImage(stage, x, y, w, h, 0, 0, sized, canvas.height);
    }
    const side = to === 'wing' ? 1 : -1, far = round(sized * move);
    out.drawImage(stage, -side * far, 0, sized, canvas.height);
    paintPlace(to);
    out.drawImage(stage, side * (sized - far), 0, sized, canvas.height);
  }
  // Rides run at the display's own rate; everything else waits for the office.
  function animate() {
    raf = 0;
    draw();
    if (dialog.open && ride) raf = requestAnimationFrame(animate);
  }
  const wake = () => (raf ||= requestAnimationFrame(animate));

  // ——— Getting around ———
  const dial = (id) => (tower.floor(id)?.level ?? 0) / floors[0].level;
  const nameOf = (id) => (id === 'tower' ? 'The whole building' : id === 'wing' ? 'The east wing' : tower.floor(id).name);
  function visit(id) {
    dialog.close();
    openWing(id);
  }
  // Rooms of the east wing open on a page of their own.
  function call(id) {
    if (ride) return;
    const rect = place === 'wing' && !view.still && hits.find((hit) => hit.wing === id);
    if (!rect) return visit(id);
    ride = { to: id, start: performance.now(), stroll: zoom, rect };
    hover = null;
    wake();
  }
  function enter() {
    dialog.close();
    showStudio();
  }
  function go(id) {
    if (ride && !ride.changed && ride.to === id) return;
    if (!ride && id === place) return;
    const f = tower.floor(id);
    status.textContent = f ? `Going to ${f.name}` : nameOf(id);
    if (view.still) {
      if (id === 'studio') return enter();
      place = id;
      ride = null;
      refresh();
      return draw();
    }
    if (id === 'wing' || place === 'wing') {
      ride = { to: id, start: performance.now(), stroll };
      hover = null;
      refresh();
      return wake();
    }
    const from = place, levels = Math.abs((f?.level ?? 0) - (tower.floor(from)?.level ?? 0));
    const rect = from === 'tower' && id !== 'tower' ? hits.find((hit) => hit.floor === id) : undefined;
    ride = { to: id, start: performance.now(), closeAt: rect ? zoom - 80 : 0, rideFor: clamp(levels * tick, 240, 900), rect, a: dial(from), b: dial(id), changed: false };
    hover = null;
    refresh();
    wake();
  }
  function reveal(id) {
    hover = id;
    if (place === 'wing') refresh();
    draw();
  }
  function pick(id) {
    dialog.close();
    select(id);
  }

  // ——— The elevator panel and the notes beside the view ———
  const written = new Map(), plates = new Map(), keys = new Map();
  // Rebuilds a part only when its content changes, and keeps the keyboard's place in it.
  function fill(node, signature, build) {
    if (written.get(node) === signature) return;
    written.set(node, signature);
    const key = node.contains(document.activeElement) ? document.activeElement.dataset.key : undefined;
    const { scrollTop } = node;
    node.replaceChildren(...build());
    node.scrollTop = scrollTop;
    if (key) (node.querySelector(`[data-key="${CSS.escape(key)}"]`) ?? title).focus({ preventScroll: true });
  }
  const people = (n) => `${n} ${n === 1 ? 'person' : 'people'}`;
  function state(f) {
    if (f.type === 'studio') {
      const busy = working().length, off = view.workers.length - busy;
      return [busy && `${busy} at work`, off && `${off} resting`].filter(Boolean).join(', ') || 'Quiet';
    }
    const { open } = tower.facts(f.id), here = tower.on(f.id, scene).length;
    if (open.length) return describe(open.at(-1).kind);
    return here ? people(here) : f.id === 'operations' ? 'Displays' : 'Nobody here';
  }
  function button(label, key, act) {
    const node = make('button', { type: 'button', onclick: act });
    node.append(...[label].flat());
    node.dataset.key = key;
    return node;
  }
  panel.append(...floors.map(({ id, number, name }) => {
    const node = button([make('b', { textContent: number }), make('span', { textContent: name }), make('small', {})], id, () => go(id));
    node.onpointerenter = node.onfocus = () => place === 'tower' && !ride && reveal(id);
    node.onpointerleave = node.onblur = () => hover === id && !ride && reveal(null);
    plates.set(id, node);
    return node;
  }), make('h3', { textContent: 'East wing' }), make('div', { className: 'wing-keys' }, ...wings.map(({ id, name, hint }) => {
    const art = make('canvas', {}), node = button([art, make('span', { textContent: name })], `wing-${id}`, () => call(id));
    icon(art, id);
    art.setAttribute('aria-hidden', 'true');
    node.dataset.room = id;
    node.title = hint;
    node.onpointerenter = node.onfocus = () => place === 'wing' && !ride && reveal(id);
    node.onpointerleave = node.onblur = () => hover === id && !ride && reveal(null);
    keys.set(id, node);
    return node;
  })));
  function refresh() {
    const goal = ride ? ride.to : place, f = tower.floor(place);
    const mode = view.replay ? 'Replay' : view.demo ? 'Demo' : view.online ? 'Live' : 'Last seen';
    if (source.textContent !== mode) source.textContent = mode;
    source.dataset.mode = mode.toLowerCase();
    back.hidden = goal === 'tower';
    title.textContent = goal === 'wing' ? 'East wing' : 'Building';

    const rows = floors.map((floor) => ({ floor, text: state(floor), lit: lit(floor) }));
    for (const { floor, text, lit } of rows) {
      const node = plates.get(floor.id), small = node.lastChild;
      if (small.textContent !== text) small.textContent = text;
      node.dataset.lit = lit;
      if (floor.id === goal) node.setAttribute('aria-current', 'true');
      else node.removeAttribute('aria-current');
    }

    const { notes: flags } = watch();
    for (const { id, name, hint } of wings) {
      const node = keys.get(id), note = flags[id];
      if (node.title === (note?.text ?? hint)) continue;
      node.title = note?.text ?? hint;
      if (note) node.dataset.note = note.mark;
      else delete node.dataset.note;
      node.setAttribute('aria-label', note ? `${name}, ${note.text}` : name);
    }
    if (place !== toured) {
      toured = place;
      // On a phone the keys are far down the panel.
      if (place === 'wing') panel.scrollTop = panel.scrollHeight;
    }
    if (place === 'wing') {
      canvas.setAttribute('aria-label', 'Cutaway of the east wing, nine rooms on three floors.');
      for (const key of ['running', 'here', 'record']) fill(parts[key], '', () => []);
      const room = wingInfo.get(hover);
      return fill(parts.intro, `wing|${room?.id}`, () => [
        make('h3', { textContent: room?.name ?? 'The east wing' }),
        make('p', { textContent: room?.about ?? 'Nine rooms that work with the records of the office. Choose one to go in.' }),
      ]);
    }
    if (!f) {
      const active = working().length, bright = rows.filter((r) => r.lit).length;
      const text = !connected() ? 'No live feed. Everyone is shown where they were last seen: off shift.'
        : active ? `${active} at work, ${bright} of ${rows.length} floors lit.` : 'All quiet tonight.';
      canvas.setAttribute('aria-label', `Cutaway of the building. ${text}`);
      for (const key of ['running', 'here', 'record']) fill(parts[key], '', () => []);
      return fill(parts.intro, `tower|${text}`, () => [
        make('h3', { textContent: text }),
        make('p', { textContent: 'Every project works together in the main studio. People take the elevator to a shared room while their latest recorded work belongs there; the ride is staged, the work is not. Idle workers rest in the chill annex, then head home after five minutes.' }),
      ]);
    }
    const { open, log } = tower.facts(f.id), here = tower.on(f.id, scene).map((q) => worker(q.id)).filter(Boolean);
    const { about } = roomInfo.get(f.id);
    const notes = [];
    if (f.id === 'exchange') {
      const list = providers().map((q) => `${providerIcon(q.provider)?.name ?? 'Other'}: ${q.workers}${q.tps ? `, ${q.tps.toFixed(1)} tok/s` : q.streaming ? ', streaming' : ''}`);
      notes.push(list.length ? `Agents by provider. ${list.join('. ')}.` : 'No provider in use.');
    }
    if (f.id === 'operations') {
      const calls = oracle(), noun = calls.every(isRead) ? 'read' : 'call';
      notes.push(calls.length ? `Oracle room: ${calls.length} ${noun}${calls.length === 1 ? '' : 's'} running.` : 'Oracle room: no reads running.');
    }
    const running = open.slice(-6).map((o) => `${o.worker.name}: ${describe(o.kind)}${o.background ? ' in the background' : ''}`),
      done = log.slice(0, 10);
    canvas.setAttribute('aria-label', `${f.name}. ${people(here.length)} here.`);
    fill(parts.intro, JSON.stringify([f.id, notes]), () => [make('h3', { textContent: f.name }), make('p', { textContent: about }), ...notes.map((textContent) => make('p', { textContent }))]);
    fill(parts.running, JSON.stringify(running), () =>
      running.length ? [make('h4', { textContent: 'Under way' }), make('ul', {}, ...running.map((textContent) => make('li', { textContent })))] : []);
    fill(parts.here, JSON.stringify([f.id, here.map((w) => [w.id, w.name])]), () => {
      if (!here.length) return [];
      const first = here.slice(0, 24), nodes = [
        make('h4', { textContent: 'Here now' }),
        make('div', { className: 'tower-people' }, ...first.map((w) => button(w.name, w.id, () => pick(w.id)))),
      ];
      if (here.length > first.length) nodes.push(make('p', { textContent: `And ${here.length - first.length} more. The crew list has everyone.` }));
      return nodes;
    });
    fill(parts.record, JSON.stringify([f.id, done.map((r) => [r.worker.name, r.kind, r.result, r.at])]), () => {
      if (!done.length) return roomInfo.get(f.id).kinds.length ? [make('p', { textContent: 'Nothing on record here yet.' })] : [];
      return [make('h4', { textContent: 'On record' }), make('ul', { className: 'tower-record' }, ...done.map((r) => {
        const row = make('li', {}, make('span', { textContent: `${describe(r.kind, r.result)}, ${r.worker.name}` }), make('time', { textContent: clock.format(r.at), dateTime: new Date(r.at).toISOString() }));
        row.dataset.result = r.result;
        return row;
      }))];
    });
  }

  // ——— Input ———
  function locate(e) {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * width, y: ((e.clientY - r.top) / r.height) * height };
  }
  let touched;
  canvas.addEventListener('pointermove', (e) => {
    // A finger has no hover.
    pointer = e.pointerType === 'touch' ? null : locate(e);
    if (ride) return;
    const hit = under(locate(e)), next = hit?.floor ?? hit?.wing ?? (hit?.place ? 'bridge' : null);
    canvas.style.cursor = hit ? 'pointer' : 'default';
    canvas.title = hit?.back ? 'Back to the whole building' : !hit || hit.worker ? '' : hit.wing ? wingInfo.get(hit.wing).name : nameOf(hit.floor ?? hit.place);
    const key = `${next}|${hit?.worker}`;
    if (key === touched) return;
    touched = key;
    reveal(next);
  });
  canvas.addEventListener('click', (e) => {
    if (ride) return;
    const hit = under(locate(e));
    if (hit?.wing) call(hit.wing);
    else if (hit?.place) go(hit.place);
    else if (hit?.floor) go(hit.floor);
    else if (hit?.back) go('tower');
    else if (hit?.worker) pick(hit.worker);
  });
  canvas.addEventListener('pointerleave', () => {
    pointer = null;
    touched = undefined;
    if (!ride) reveal(null);
  });
  back.onclick = () => {
    go('tower');
    title.focus({ preventScroll: true });
  };
  leave.onclick = () => dialog.close();
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  // The office behind has keys of its own and must not hear these. Escape steps
  // back to the street first.
  dialog.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key !== 'Escape') return;
    if (place === 'tower' && !ride) return;
    e.preventDefault();
    if (place === 'tower') {
      ride = null;
      refresh();
      draw();
    } else go('tower');
  });
  dialog.addEventListener('close', () => {
    cancelAnimationFrame(raf);
    raf = 0;
    ride = hover = pointer = null;
    place = 'tower';
    // Back from a room, whoever opened the building may have lost their place on the page.
    if (document.activeElement === document.body) document.getElementById('building').focus({ preventScroll: true });
  });
  new ResizeObserver(() => !ride && draw()).observe(canvas);

  return {
    get isOpen() {
      return dialog.open;
    },
    // `floor` can name a special floor, such as 'ci', or the east wing to open on.
    open(floor) {
      if (dialog.open) return floor && go(floor);
      place = roomInfo.has(floor) || floor === 'wing' ? floor : 'tower';
      tower.settle();
      refresh();
      dialog.showModal();
      title.focus({ preventScroll: true });
      draw();
    },
    close: () => dialog.close(),
    // The office's latest snapshot. Cheap while the tower is closed.
    update(next) {
      view = { ...view, ...next };
      actors = new Map((view.actors ?? []).map((a) => [a.id, a]));
      if (Number.isFinite(view.scene)) scene = view.scene;
      updatedAt = scene;
      tower.update(view);
      if (!dialog.open) return;
      tower.step(scene, now());
      refresh();
      if (!ride) draw();
    },
    // Every paint of the office, with its scene time in seconds and, if known, the time shown.
    frame(at, time) {
      if (!dialog.open) return;
      scene = at;
      if (Number.isFinite(time)) {
        view.now = time;
        updatedAt = at;
      }
      tower.step(scene, now());
      refresh();
      if (!ride) draw();
    },
  };
}
