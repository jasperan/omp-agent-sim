// The office tower: a cutaway of the whole building, an elevator to every floor
// and the special floors themselves. The main studio and the project floors are
// the office's own rooms, so choosing one hands over through focusProject.
import { box, disc, line } from './workbench.js';
import { createTower, describe, roomInfo } from './tower-model.js';
import { drawTower, layout } from './tower-facade.js';
import { drawRoom, height, width } from './tower-rooms.js';
import { providerIcon } from './badges.js';
import { hash } from './profiles.js';
import { palette } from './infrastructure.js';
import { openWork, results, rests } from './work-log.js';
import { isRead } from './server-room.js';

const { ink, paper, oak, honey, mint } = palette;
const { round, min, max } = Math;
const clamp = (v, a, b) => max(a, min(b, v));
const ease = (k) => k * k * (3 - 2 * k);
const glowing = 60_000; // A floor stays lit this long after its last recorded result.
const zoom = 460, shut = 300, tick = 90, part = 380; // Milliseconds of an elevator ride.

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

export function createBuilding({ focusProject, select, clouds }) {
  const tower = createTower();
  let view = { workers: [], actors: [], memory: {}, now: Date.now() },
    actors = new Map(), scene = 0, updatedAt = 0;
  let place = 'tower', ride = null, hover = null, pointer = null, hits = [];
  let scroll = 0, aim = 0, total = height, raf = 0, sized = 0, ratio = 1;
  tower.update(view);

  const stage = document.createElement('canvas');
  stage.width = width;
  stage.height = height;
  const g = stage.getContext('2d');
  const canvas = make('canvas', { className: 'tower-canvas' });
  canvas.setAttribute('role', 'img');
  const out = canvas.getContext('2d', { alpha: false });
  const title = make('h2', { id: 'tower-title', textContent: 'The tower', tabIndex: -1 }),
    source = make('span', { className: 'tower-source' }),
    back = make('button', { type: 'button', className: 'tower-back', textContent: 'Whole tower', hidden: true }),
    leave = make('button', { type: 'button', className: 'tower-close', textContent: '×', title: 'Leave the tower' }),
    panel = make('div', { className: 'tower-panel' }),
    caption = make('section', { className: 'tower-caption' }),
    status = make('p', { className: 'unseen' });
  leave.setAttribute('aria-label', 'Leave the tower');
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
  function projects() {
    return tower.floors.filter((f) => f.type === 'project').map(({ project }) => {
      const crew = view.workers.filter((w) => w.project === project);
      let last;
      for (const w of crew) for (const r of results(w)) if (r.kind === 'test' && r.result !== 'ended' && !(last?.at > r.at)) last = r;
      return { name: project, active: crew.filter((w) => !rests(w)).length, test: last && (last.result === 'done' ? 'passed' : 'failed') };
    }).sort((a, b) => b.active - a.active);
  }
  const oracle = () => working().flatMap((w) => (w.oracle ?? []).filter((op) => op.phase === 'running'));
  function lit(f) {
    if (f.id === 'operations') return working().length > 0;
    if (f.type === 'studio') return working().length > 0 || tower.on(f.id, scene).length > 0;
    if (f.type === 'project') return working().some((w) => w.project === f.project);
    const { open, log } = tower.facts(f.id);
    return tower.on(f.id, scene).length > 0 || (connected() && (open.length > 0 || (!!log[0] && now() - log[0].at < glowing)));
  }
  const tally = (log, kind, result = 'done') => log.filter((r) => r.kind === kind && r.result === result).length;
  function sceneFor(f, { open, log }) {
    if (f.type === 'project')
      return {
        seed: hash(f.project),
        trophies: view.memory?.[f.project]?.completed ?? 0,
        active: tower.on(f.id, scene).filter((q) => q.phase === 'at').length,
      };
    switch (f.id) {
      case 'studio': {
        const desks = Array(6).fill(false);
        for (const a of actors.values()) if (a.seat < 6 && !a.walk && !rests(a)) desks[a.seat] = true;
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
    if (id === 'tower') {
      const drawn = drawTower(g, tower, round(scroll), { p, scene, hover, labels, lit, sceneFor, actor: (id) => actors.get(id) });
      total = drawn.total;
      hits = drawn.hits;
    } else {
      const here = tower.on(id, scene), moving = here.find((q) => q.phase !== 'at');
      const doors = !moving ? 0 : moving.phase === 'in' ? clamp(3 - moving.k * 6, 0, 1) : clamp(moving.k * 6 - 4.6, 0, 1);
      const people = here.map((q) => {
        const w = worker(q.id);
        return { ...q, actor: actors.get(q.id), working: openWork(w).length > 0 };
      });
      hits = drawRoom(g, id, people, tower.facts(id), {
        now: now(), p, still, doors, labels, providers: providers(), projects: projects(), oracle: oracle().length,
        floors: tower.floors.map(({ level, side, id: floor }) => ({ level, side, lit: lit(tower.floor(floor)) })),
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
    aim = clamp(aim, 0, max(0, total - height));
    scroll = view.still || Math.abs(aim - scroll) < 1 ? aim : scroll + (aim - scroll) * 0.3;
    smooth();
    if (!ride) {
      const labels = paintPlace(place);
      out.drawImage(stage, 0, 0, sized, canvas.height);
      return receipts(lettering(out, labels, scale, px), scale, px);
    }
    const age = at - ride.start, { closeAt, rideFor } = ride, arrive = closeAt + shut + rideFor;
    if (age >= closeAt + shut && !ride.changed) {
      ride.changed = true;
      if (ride.to !== 'tower' && !roomInfo.has(ride.to)) return enter(ride.to);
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
  // Rides and scrolling run at the display's own rate; everything else waits for the office.
  function animate() {
    raf = 0;
    draw();
    if (dialog.open && (ride || Math.abs(aim - scroll) >= 1)) raf = requestAnimationFrame(animate);
  }
  const wake = () => (raf ||= requestAnimationFrame(animate));

  // ——— Getting around ———
  const dial = (id) => (id === 'tower' ? 0 : (tower.floor(id)?.level ?? 0) / (tower.floors[0]?.level || 1));
  function enter(id) {
    const { project } = tower.floor(id) ?? {};
    dialog.close();
    focusProject(project ?? null);
  }
  function go(id) {
    if (ride && !ride.changed && ride.to === id) return;
    if (!ride && id === place) return;
    const f = tower.floor(id);
    status.textContent = id === 'tower' ? 'The whole tower' : `Going to ${f.name}`;
    if (view.still) {
      if (id !== 'tower' && f.type !== 'room') return enter(id);
      place = id;
      ride = null;
      refresh();
      return draw();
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
    const rect = id && layout(tower.floors).rects.find((r) => r.floor.id === id);
    if (rect && place === 'tower') aim = clamp(aim, rect.y + rect.h - height + 20, max(0, rect.y - 10));
    draw();
    if (place === 'tower') wake();
  }
  function pick(id) {
    dialog.close();
    select(id);
  }

  // ——— The elevator panel and the notes beside the view ———
  const written = new Map(), plates = new Map();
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
    if (f.type === 'project') {
      const n = working().filter((w) => w.project === f.project).length;
      return n ? `${n} at work` : 'Dark';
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
  function refresh() {
    const goal = ride ? ride.to : place, f = tower.floor(place);
    const mode = view.replay ? 'Replay' : view.demo ? 'Demo' : view.online ? 'Live' : 'Last seen';
    if (source.textContent !== mode) source.textContent = mode;
    source.dataset.mode = mode.toLowerCase();
    back.hidden = goal === 'tower';

    const rows = tower.floors.map((floor) => ({ floor, text: state(floor), lit: lit(floor) }));
    fill(panel, JSON.stringify([tower.hidden, rows.map((r) => [r.floor.id, r.floor.number])]), () => {
      plates.clear();
      const buttons = rows.map(({ floor }) => {
        const node = button([make('b', { textContent: floor.number }), make('span', { textContent: floor.name }), make('small', {})], floor.id, () => go(floor.id));
        node.onpointerenter = node.onfocus = () => place === 'tower' && !ride && reveal(floor.id);
        node.onpointerleave = node.onblur = () => hover === floor.id && !ride && reveal(null);
        plates.set(floor.id, node);
        return node;
      });
      if (tower.hidden) buttons.push(make('p', { textContent: `${tower.hidden} more quiet ${tower.hidden === 1 ? 'project has' : 'projects have'} no floor at the moment.` }));
      return buttons;
    });
    for (const { floor, text, lit } of rows) {
      const node = plates.get(floor.id), small = node.lastChild,
        shown = floor.type === 'room' || (view.project ?? undefined) !== floor.project ? text : `${text}, open now`;
      if (small.textContent !== shown) small.textContent = shown;
      node.dataset.lit = lit;
      if (floor.id === goal) node.setAttribute('aria-current', 'true');
      else node.removeAttribute('aria-current');
    }

    if (!f) {
      const active = working().length, floors = rows.filter((r) => r.lit).length;
      const text = !connected() ? 'No live feed. Everyone is shown where they were last seen: off shift.'
        : active ? `${active} at work, ${floors} of ${rows.length} floors lit.` : 'All quiet tonight.';
      canvas.setAttribute('aria-label', `Cutaway of the office tower. ${text}`);
      for (const key of ['running', 'here', 'record']) fill(parts[key], '', () => []);
      return fill(parts.intro, `tower|${text}`, () => [
        make('h3', { textContent: text }),
        make('p', { textContent: 'Choose a floor to ride there. People take the elevator to where their latest recorded work belongs; the ride is staged, the work is not. Idle workers rest in the chill annex, then head home after five minutes.' }),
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
  let drag = null, touched;
  canvas.addEventListener('pointermove', (e) => {
    // A finger has no hover.
    pointer = e.pointerType === 'touch' ? null : locate(e);
    if (ride) return;
    if (drag) {
      drag.far ||= Math.abs(e.clientY - drag.y) > 5;
      if (drag.far && place === 'tower') {
        scroll = aim = clamp(drag.from + ((drag.y - e.clientY) * height) / canvas.clientHeight, 0, max(0, total - height));
        draw();
      }
      return;
    }
    const hit = under(locate(e)), next = hit?.floor ?? null;
    canvas.style.cursor = hit ? 'pointer' : 'default';
    canvas.title = hit?.back ? 'Back to the whole tower' : hit?.floor && !hit.worker ? tower.floor(hit.floor)?.name ?? '' : '';
    const key = `${next}|${hit?.worker}`;
    if (key === touched) return;
    touched = key;
    hover = next;
    draw();
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button || ride) return;
    drag = { y: e.clientY, from: scroll, far: false };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointerup', (e) => {
    const { far } = drag ?? { far: true };
    drag = null;
    if (far || ride) return;
    const hit = under(locate(e));
    if (hit?.floor) go(hit.floor);
    else if (hit?.back) go('tower');
    else if (hit?.worker) pick(hit.worker);
  });
  canvas.addEventListener('pointercancel', () => (drag = null));
  canvas.addEventListener('pointerleave', () => {
    pointer = null;
    touched = undefined;
    if (!ride) reveal(null);
  });
  canvas.addEventListener('wheel', (e) => {
    if (place !== 'tower' || ride || total <= height) return;
    e.preventDefault();
    aim = clamp(aim + e.deltaY * [0.6, 18, 300][e.deltaMode], 0, total - height);
    wake();
  }, { passive: false });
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
    ride = drag = hover = pointer = null;
    place = 'tower';
  });
  new ResizeObserver(() => !ride && draw()).observe(canvas);

  return {
    get isOpen() {
      return dialog.open;
    },
    // `floor` can name a special floor, such as 'ci', to open on.
    open(floor) {
      if (dialog.open) return floor && go(floor);
      place = roomInfo.has(floor) ? floor : 'tower';
      scroll = aim = 0;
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
