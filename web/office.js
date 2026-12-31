import { createCamera } from './scene/camera.js';
import { createWorld } from './crew/world.js';
import { createMeter, tokenStats } from './panels/rates.js';
import { rankedCategories } from './categories.js';
import { createTraffic, inFlight } from './scene/server-room.js';
import { createResidence } from './crew/residence.js';
import { createInspector } from './panels/inspector.js';
import { showcase } from './demo.js';
import { lighting } from './scene/atmosphere.js';
import { threads } from './scene/threads.js';
import { createTape } from './crew/activity.js';
import { bulletins, fileMap, postOffice } from './panels/bulletins.js';
import { noticeboard } from './panels/noticeboard.js';
import { projector, reel } from './panels/projector.js';
import { createConsole } from './panels/console.js';
import { almanac } from './panels/almanac.js';
import { initChrome } from './panels/chrome.js';
import { createAttention } from './panels/attention.js';
import { createBuilding } from './building/building.js';
import { createShift } from './panels/shift.js';
import { createLayout } from './scene/layout.js';
import { createClouds } from './scene/clouds.js';
import { createLegacy } from './panels/legacy.js';
import { setSeason } from './crew/outfits.js';
import { terminal, changes } from './panels/controls.js';
import { createWing } from './building/wing.js';
import { createJournal, createProjection, isolate, scopedStorage } from './building/wing-feed.js';
import { incidents } from './building/incidents.js';
import { checkBudgets, hasBudgets } from './building/budgets.js';
import { createUtilities } from './building/utilities.js';
import { loadPins, pinOf } from './building/academy-pins.js';
import { createStage } from './scene/effects.js';
import { createSound } from './panels/sound.js';
import { createDock } from './panels/dock.js';
import { travel } from './panels/travel.js';
import { hosted } from './panels/scene-link.js';
import { longest, queue } from './panels/attention.js';
import { clockFace } from './scene/signage.js';
import { waitGraph } from './crew/waits.js';
import { strength } from './scene/atmosphere.js';

const el = (id) => document.getElementById(id);
const logo = el('wordmark').getContext('2d');
const letters = {
  A: [14, 17, 17, 31, 17, 17, 17],
  F: [31, 16, 16, 30, 16, 16, 16],
  T: [31, 4, 4, 4, 4, 4, 4],
  E: [31, 16, 16, 30, 16, 16, 31],
  R: [30, 17, 17, 30, 20, 18, 17],
  H: [17, 17, 17, 31, 17, 17, 17],
  O: [14, 17, 17, 17, 17, 17, 14],
  U: [17, 17, 17, 17, 17, 17, 14],
  S: [15, 16, 16, 14, 1, 1, 30],
  ' ': [],
};
function pixels(rows, x, color) {
  logo.fillStyle = color;
  rows.forEach((row, y) => {
    for (let i = 0; i < 5; i++) if (row & (16 >> i)) logo.fillRect(x + i, y + 2, 1, 1);
  });
}
pixels([6, 12, 24, 24, 25, 15, 6], 1, '#ffb255');
[...'AFTER HOURS'].forEach((ch, i) => pixels(letters[ch], 11 + i * 7, '#ffe0a6'));

const description = {
  editing: 'Editing files',
  reading: 'Reading files',
  running: 'Running a command',
  checking: 'Checking code',
  waiting: 'Waiting',
  thinking: 'Between events',
  working: 'Working',
  searching: 'Searching',
  planning: 'Planning',
  delegating: 'Delegating',
  blocked: 'Needs your input',
  error: 'Tool error',
  finished: 'Finished',
  stopped: 'Stopped',
  quiet: 'No recent activity',
  offline: 'Last seen',
};
const away = ['finished', 'stopped', 'quiet', 'offline'];
const gone = (w) => w.state === 'finished' || w.state === 'stopped';
const active = (w) => !away.includes(w.state);

// The live feed is kept whole while the demo plays; the two never mix.
const feed = { connected: false, available: false, workers: [], memory: {}, connectedIds: [] };
const meter = createMeter(), residence = createResidence();
let returned = false;
const online = () => feed.connected && feed.available;
const query = new URLSearchParams(location.search);
let demo = hosted || query.has('demo');
const scenario = query.get('scene');
const clouds = createClouds();
let cast, previousDemo, hadCloud = false;
let waits = waitGraph([]);
let world, liveWorld, book, season, pageKind,
  view,
  room,
  selected = null;
// Scenery and demo time stop when motion is paused. Real sessions keep their own clock.
let scene = 0,
  demoTime = 0,
  demoEpoch = 0,
  demoTick = 0,
  clockOffset = 0;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
// With browser storage blocked, choices last until the page closes.
const saved = (() => {
  try {
    return localStorage;
  } catch {
    return {};
  }
})();
loadPins(saved);
let motion = saved.motion,
  still = motion ? motion === 'off' : reducedMotion.matches,
  moving = false,
  dirty = true;
for (const [id, fallback] of [['screen', 'off'], ['season', 'auto']]) {
  el(id).value = saved[id] ?? fallback;
  if (!el(id).value) el(id).value = fallback;
}
el('weather').value = saved.weather ?? 'auto';
if (!el('weather').value) el('weather').value = 'auto';
const buffer = reel(), rehearsal = reel(), deliveries = postOffice(), traffic = createTraffic(), stage = createStage(), sound = createSound(saved);
let recorded, board, flying, database, backdropAt = 0;
const player = projector((frame, reset) => {
  recorded = { workers: frame.workers, memory: {}, connectedIds: [] };
  if (reset) {
    world = createWorld({ replay: true });
    clearScene();
  }
  updateLight();
  sync(reset);
}, () => {
  recorded = null;
  closePanel();
  start();
  updateLight();
  el('room').focus();
}, { name: id => person(id)?.name, focus: id => visit(id) });
const now = () => player.at ?? (demo ? demoEpoch + demoTime * 1000 : Date.now() + clockOffset);
const panel = noticeboard({
  close: closePanel, select, redraw: mapTeam, buffer, folded: walkToBoard,
  project(data) {
    closePanel();
    camera.home();
    player.open(data);
  },
});

el('light').value = saved.light ?? 'local';
if (!el('light').value) el('light').value = 'local';
if (demo) {
  for (const id of ['light', 'weather', 'season', 'screen']) {
    const value = query.get(id);
    if ([...el(id).options].some(o => o.value === value)) el(id).value = value;
  }
  if (query.get('motion') === 'off') still = true;
}
let cinematic = saved.follow === 'on' && !still && el('screen').value === 'off',
  team = false,
  overlay,
  light;
const tape = createTape(el('tape'), select);
const localTime = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
function updateLight() {
  const date = new Date(player.at ?? (demo && query.has('at') ? Date.UTC(2026, 8, 24, 19) + demoTime * 1000 : Date.now()));
  const mode = el('light').value;
  light = lighting(mode, date);
  season = el('season').value === 'auto' ? ['winter', 'spring', 'summer', 'autumn'][Math.floor(((date.getMonth() + 1) % 12) / 3)] : el('season').value;
  setSeason(season);
  const label = mode === 'local' ? localTime.format(date) : el('light').selectedOptions[0].text;
  const clock = el('clock');
  if (label !== clock.textContent) clock.textContent = label;
  clock.title = mode === 'local' ? 'Local time' : 'Lighting override';
}
updateLight();
const camera = createCamera(el('room'), {
  onAgent: select, onManual: manual, onFixture: useFixture,
  onShot: shot => { if (shot?.text && (cinematic || el('screen').value === 'cinema')) announce([shot.title, shot.text].filter(Boolean).join(': ')); },
  onTrack: ids => utilities.followed(ids),
});
const desk = createConsole(el('console'), { select, board: openBoard, team: showTeam, close: closePanel });
const inspector = createInspector(el('people'), {
  select,
  close: closePanel,
  follow(id) {
    manual();
    camera.track(id);
  },
  terminal,
  changes,
  scrapbook: id => legacy.open(id),
  handover: id => utilities.handover([id]),
  spotlight: id => utilities.spotlight(id),
  replayWorker(id) {
    openBoard('replay');
    panel.replayWorker(id);
  },
  customize(patch) {
    // People in a recording may share a name with a real regular.
    if (recorded) return;
    world.customize(selected, patch, now());
    sync();
  },
});
const chromeUI = initChrome(delta => {
  manual();
  camera.zoom(delta);
  dirty = true;
});
createDock({ close: () => closePanel() });
const legacy = createLegacy();
const attention = createAttention({ select });

// The east wing. Rooms get everything they may see through `look` and act through `api`.
const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const journal = createJournal({ changed: () => refresh() }), projection = createProjection();
const showing = () => (player.active ? 'replay' : demo ? 'demo' : 'live');
let look;
// What stands out in the east wing right now, for its art, its keys and the lookout.
const watch = { alerts: 0, warned: false, held: new Set(), notes: {} };
const api = {
  getView: () => look,
  select(id) {
    leaveWing();
    select(id);
  },
  open(id, tab) {
    if (tower.isOpen) tower.close();
    if (!wing.open(id, false, tab)) return;
    journal.touch();
    refresh();
  },
  close: leaveWing,
  // Plays frames from outside the feed. Its people get ids of their own first.
  play(frames) {
    const reel = isolate(frames);
    leaveWing();
    closePanel();
    camera.home();
    player.open({ frames: reel });
  },
  // The recording on show, or this visit so far. The demo never gets the live one.
  frames: () => (player.frames ?? (demo ? rehearsal : buffer).take()).map(({ at, workers }) => ({ at, workers })),
  storage: scopedStorage(saved, showing),
  announce(text) {
    if (wing.isOpen) wing.announce(text);
    else announce(text);
  },
};
const wing = createWing({
  api, state: () => watch,
  back: () => tower.open('wing'),
  left() {
    dirty = true;
    // Someone may have been given a pin in there.
    for (const a of room.actors) decorate(a);
    if (document.activeElement === document.body) el('room').focus({ preventScroll: true });
  },
});
function leaveWing() {
  if (tower.isOpen) tower.close();
  wing.close();
}
const tower = createBuilding({ select, showStudio, clouds, watch: () => watch, openWing(id) {
  wing.open(id, true);
  journal.touch();
  refresh();
} });
el('lookout').onclick = () => api.open(watch.room);
const utilities = createUtilities({ ...api, camera, manual, redraw: mapTeam, tick: step, scene: () => ({ at: demoTime, scene: scenario }) });
// Another window may be showing the office while this tab is behind.
const hidden = () => document.hidden && !utilities.watching;
const shift = createShift({ select, storage: saved, recap() {
  api.wantsRecap = true;
  api.open('arcade');
} });
const layout = createLayout({ storage: saved, redraw: () => { dirty = true; } });

function clearScene() {
  previousDemo = undefined;
  clouds.clear();
  stage.clear();
}
function showStudio() {
  manual();
  closePanel();
  camera.home();
  announce('Main studio');
}
function openFromMenu(fn) {
  return () => { el('more').open = false; fn(); };
}
el('attention').onclick = () => attention.open();
el('notify').onclick = openFromMenu(() => attention.preferences());
el('building').onclick = openFromMenu(() => tower.open());
el('scrapbook').onclick = openFromMenu(() => legacy.open(selected));
el('shift').onclick = openFromMenu(() => shift.open());
el('omp-usage').onclick = openFromMenu(() => api.open('laboratory', 'usage'));
el('saved-inputs').onclick = el('oracle-label').onclick = () => api.open('laboratory', 'savings');
el('layout').onclick = openFromMenu(() => layout.open());
el('pixel-zoom').onchange = () => {
  manual();
  const pixels = Number(el('pixel-zoom').value);
  if (pixels) camera.pixels(pixels);
  else camera.home();
  el('more').open = false;
  dirty = true;
};
function mapTeam() {
  const lines = fileMap(panel.file()) ?? (team ? threads(view.workers, selected) : undefined);
  overlay = demo || player.active || online() ? utilities.overlay(view.workers, lines) : undefined;
  dirty = true;
}
function manual() {
  if (!cinematic && el('screen').value === 'off') return;
  el('screen').value = saved.screen = 'off';
  cinematic = false;
  saved.follow = 'off';
  settings();
  announce('Manual camera');
}

function sync(initial = false) {
  const before = person(selected)?.state;
  view = recorded ?? (demo
    ? showcase(demoTime, now(), scenario)
    : {
        ...feed,
        // Without a feed, nobody can be shown as busy.
        workers: online() ? feed.workers : feed.workers.map((w) => (gone(w) ? w : { ...w, state: 'offline', approval: false })),
        connectedIds: online() ? feed.connectedIds : [],
      });
  if (demo && !recorded) rehearsal.add(view.workers, now(), 0, initial);
  const current = !demo && !recorded && online(), returning = current && !returned;
  world.sync(returning ? residence.restore(feed.workers) : view.workers, view.memory, now(), initial || returning);
  if (current) {
    returned = true;
    residence.remember(feed.workers);
  }
  // Every project shares this one room, whoever is at work or resting.
  view = { ...view, workers: [...view.workers, ...world.residents()].map(world.display) };
  if (demo && !recorded) {
    if (!initial && previousDemo !== undefined)
      for (const w of view.workers) for (const e of w.events)
        if (e.at > previousDemo && e.output !== undefined) {
          clouds.add({ id: w.id, input: e.input, output: e.output, elapsedMs: e.durationMs, saved: e.shortened, category: e.category });
        }
    previousDemo = now();
  }
  clouds.settle(view.workers, initial || returning || hidden());
  layout.load(recorded ? 'replay' : demo ? 'demo' : 'live');
  [room] = world.floors(now(), scene, still);
  cast = new Set(room.actors.map(a => a.id));
  legacy.update({ ...view, actors: room.actors, now: now(), online: online(), demo, replay: player.active });
  waits = waitGraph(view.workers);
  for (const a of room.actors) decorate(a);
  board = bulletins(view.workers);
  flying = deliveries(board.letters, now(), initial || still || (!demo && !recorded && !online()));
  stage.note(view.workers, now(), initial || returning || still || hidden() || !(current || recorded || demo));
  database = traffic(current || recorded || demo ? view.workers : [], now(), initial || still || !(current || recorded || demo));
  updateDesk();
  if (selected && !view.workers.some((w) => w.id === selected)) selected = null;
  camera.cue(view.workers, now(), initial || (!demo && !recorded && !online()));
  mapTeam();
  paint(true);
  const worker = person(selected);
  if (worker && before && worker.state !== before) announce(`${worker.name}: ${description[worker.state]}`);
  refresh();
}
function updateDesk() {
  panel.update(board, view.workers, demo, player.active, room.actors);
  desk.update({ ...view, demo, replay: player.active, online: online() });
  book = null;
}
function decorate(a) {
  a.legacy = legacy.get(a.id);
  a.holds = waits.behind(a.id).all.size;
  a.pin = demo || player.active ? undefined : pinOf(a.id);
}
function paint(synced = false) {
  if (!synced) [room] = world.floors(now(), scene, still);
  for (const a of room.actors) if (!cast.has(a.id)) {
    cast.add(a.id);
    decorate(a);
  }
  if (!book) {
    book = almanac(view.memory, { crew: room.actors, demo });
    book.active = new Set(book.days.map(d => Date.parse(d) / 86400000));
    if (!el('station').hidden) drawStationPage();
  }
  if (hidden()) { dirty = true; return; }
  dirty = false;
  clouds.motion(still);
  hadCloud = clouds.active();
  if (tower.isOpen) tower.frame(scene, now());
  if (wing.isOpen) {
    wing.frame(scene);
    // Hardly anything of the office shows behind a room, unless a small window has it too.
    const at = performance.now();
    if (!utilities.watching && at - backdropAt < 250) return;
    backdropAt = at;
  }
  const at = now();
  sound.typing(room.actors);
  moving = camera.draw(room, scene, {
    effect: stage.at(at, camera.sweeping || flying.length > 0),
    layout: layout.value,
    legacy: legacy.draw,
    desk: legacy.desk,
    clouds: hadCloud ? clouds.draw : undefined,
    weather: el('weather').value,
    season, book,
    screen: el('screen').value,
    board,
    flying,
    database,
    now: at,
    light,
    still,
    // Arrow keys and zoom can arrive together before the next animation frame.
    get selected() { return selected; },
    cinematic,
    overlay,
  });
  // Use native frame pacing only while a trail of light is on its way.
  if (!still && (!recorded || player.playing) && database && inFlight(database.flights, at)) moving = true;
}

const text = (id, value) => {
  const node = el(id);
  if (node.textContent !== value) node.textContent = value;
};
const announce = (value) => text('announce', value);
const person = (id) => (id ? view?.workers.find((w) => w.id === id) : undefined);
function ago(at) {
  const s = Math.max(0, Math.round((now() - at) / 1000));
  return s < 5
    ? 'just now'
    : s < 60
      ? `${s}s ago`
      : s < 3600
        ? `${Math.floor(s / 60)}m ago`
        : `${Math.floor(s / 3600)}h ago`;
}

// Requests of the demo are no news to someone who comes back from it.
let heardMode;
// Everything around the canvas, drawn from the same snapshot as the canvas.
const digits = new Intl.NumberFormat('en-US');
let baseline;
try { baseline = JSON.parse(sessionStorage.tokenBaseline); } catch { /* New tab or storage unavailable. */ }
function setBaseline(mark) {
  baseline = mark;
  try {
    if (mark) sessionStorage.tokenBaseline = JSON.stringify(mark);
    else sessionStorage.removeItem('tokenBaseline');
  } catch { /* Keep tracking in memory. */ }
}
el('reset-tokens').onclick = openFromMenu(() => {
  const { counter, partialSavings, pendingDetails } = feed.totals;
  setBaseline({ ...counter, pending: partialSavings, pendingDetails, at: new Date().toLocaleTimeString() });
  showTotals();
  announce('Counting usage and Oracle savings from now in this tab');
});
el('restore-tokens').onclick = openFromMenu(() => {
  setBaseline();
  showTotals();
  announce('Showing cumulative usage and Oracle savings');
});
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 4 });
function showComparison(id, { before, after, reduction }, format, description) {
  const label = value => value == null ? '—' : format.format(value);
  text(`${id}-before`, label(before));
  text(`${id}-after`, label(after));
  text(id === 'tool' ? 'token-saved' : `${id}-saved`, reduction);
  el(`${id}-stat`).title = `${description}${before == null || after == null ? '' : ` · Saved ${label(before - after)}`}`;
}
const compactTokens = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
function showInputs(ranked) {
  el('saved-inputs').hidden = !ranked.length;
  if (!ranked.length) return;
  const list = el('tool-leader');
  while (list.childElementCount > ranked.length) list.lastChild.remove();
  ranked.forEach(([label, amount], i) => {
    let entry = list.children[i];
    if (!entry) {
      entry = list.appendChild(document.createElement('span'));
      entry.append(document.createTextNode(''), document.createElement('b'));
    }
    const value = compactTokens.format(amount);
    const name = label + ' ';
    if (entry.firstChild.data !== name) entry.firstChild.data = name;
    if (entry.lastChild.textContent !== value) entry.lastChild.textContent = value;
  });
  text('input-count', ranked.length === 1 ? 'Details →' : `All ${ranked.length} →`);
}
function showTotals() {
  const totals = !demo && !recorded && online() && feed.totals;
  el('tokens').hidden = el('reset-tokens').hidden = !totals;
  el('restore-tokens').hidden = !totals || baseline?.since !== totals.counter.since;
  if (!totals) return;
  // Do not charge a lookup already in progress at reset to the new interval.
  if (baseline?.since === totals.counter.since && baseline.pendingDetails && !totals.pendingDetails) {
    const { saved, toolInput, charsSaved, avoided, reread, returned, unpriced, byCategory } = totals.counter;
    setBaseline({ ...baseline, ...(baseline.pending && { saved, toolInput }), charsSaved, avoided, reread, returned, unpriced, byCategory, pendingDetails: false });
  }
  const { input, output, tokens, chars, cost, avoided, reread, returned, tracking } = tokenStats(totals, baseline);
  // Before anything is counted, a shelf of zeros only takes room from the office.
  if (!input && !output && !tracking) el('tokens').hidden = el('reset-tokens').hidden = true;
  const prefix = totals.counter.partial && !tracking ? '≥' : '';
  text('token-in', prefix + digits.format(input));
  text('token-out', prefix + digits.format(output));
  text('stats-period', tracking ? `Since ${baseline.at}` : 'Cumulative');
  showComparison('tool', tokens, digits, 'Tool tokens processed by Oracle Vector Agent: original → returned');
  const ranked = rankedCategories(totals.counter.byCategory, tracking ? baseline.byCategory : undefined);
  showInputs(ranked);
  if (ranked.length) el('tool-stat').title += '\nMatched tokens removed by input:\n' + ranked.map(([name, n]) => `${name}: ${digits.format(n)}`).join('\n');
  showComparison('chars', chars, digits, 'All observed OMP tool text, including unchanged results: original → delivered');
  showComparison('cost', cost, usd, 'Estimated without Oracle → reported task cost (USD). Saved tokens are priced as new input once, then as cache reads for every later reply until a compaction. Reading originals back is taken off.');
  if (cost.before != null && avoided > 0)
    el('cost-stat').title += `: ${usd.format(avoided - reread)} at first, ${usd.format(reread)} on later replies, less ${usd.format(returned)} for reading originals back`;
}

// The keys are kept while their calls change, so that focus and a press in progress survive.
function showLongest(workers) {
  const box = el('longest'), calls = longest(workers, now());
  while (box.children.length > calls.length) box.lastChild.remove();
  calls.forEach(({ id, name, tool, intent, at }, i) => {
    let key = box.children[i];
    if (!key) {
      key = box.appendChild(document.createElement('button'));
      key.append(document.createElement('span'), document.createElement('b'));
      key.onclick = () => select(key.dataset.id);
    }
    const [who, time] = key.children, label = `${name} · ${tool}`, clock = clockFace(now() - at);
    key.dataset.id = id;
    if (who.textContent !== label) who.textContent = label;
    if (time.textContent !== clock) time.textContent = clock;
    key.title = [label, intent, 'Open details'].filter(Boolean).join(' · ');
  });
}
function refresh() {
  if (!view) return;
  showTotals();
  el('source').dataset.mode = player.active ? 'replay' : demo ? 'demo' : online() ? 'live' : 'offline';
  text(
    'source',
    player.active ? 'REPLAY' : demo ? 'DEMO' : feed.connected ? (feed.available ? 'LIVE' : 'NO DATA') : feed.lost ? 'OFFLINE' : 'CONNECTING',
  );
  text('mode', player.active && demo ? 'Back to demo' : demo || player.active ? 'Go live' : 'Play demo');
  text('leave-replay', demo ? 'Back to demo' : 'Go live');

  const shared = { ...view, light, actors: room.actors, still, selected, online: online(), demo,
    replay: player.active, scene, now: now(), rates: !demo && !recorded && online() ? meter.samples(now()) : undefined };
  attention.update(shared);
  sound.requests(queue(shared).filter(r => !r.settling).map(r => r.key), heardMode !== showing());
  heardMode = showing();
  const weather = el('weather').value;
  sound.weather(Math.max(strength('rain', scene, weather), strength('storm', scene, weather)), still || hidden());
  // Whoever went home keeps their history, but only people still here are on show.
  const workers = room.home.size ? view.workers.filter(w => !room.home.has(w.id)) : view.workers;
  tower.update({ ...shared, workers });
  shift.update(shared);
  look = { ...shared, replay: player.active, local: local && !view.totals?.shared, partial: false, events: [], ...evidence() };
  keepWatch();
  wing.update(look);
  utilities.update(look);
  chromeUI({ ...shared, view, screen: el('screen').value, weather: el('weather').value, light });
  const worker =
    person(selected) ??
    workers.reduce(
      (latest, w) => (!latest || (active(w) !== active(latest) ? active(w) : w.at > latest.at) ? w : latest),
      null,
    );
  tape(worker);
  showLongest(workers);
  const detail = el('detail');
  if (worker) {
    const name = document.createElement('strong'),
      parent = person(worker.parent);
    name.textContent = parent ? `${parent.name} / ${worker.name}` : worker.name;
    const line = ` · ${room.home.has(worker.id) ? 'At home' : description[worker.state]}${worker.intent && active(worker) ? ` · ${worker.intent}` : ''}`;
    if (detail.textContent !== name.textContent + line) detail.replaceChildren(name, line);
    text('fresh', ago(worker.at));
  } else {
    text(
      'detail',
      demo
        ? 'Between shifts'
        : player.active ? 'No workers at this snapshot' : !feed.connected
          ? feed.lost
            ? 'Watcher not responding · Reconnecting'
            : 'Connecting to watcher'
          : !feed.available
            ? 'OMP sessions folder unavailable'
            : 'Office quiet · Watching for agent activity',
    );
    text('fresh', '');
  }
  detail.title = detail.textContent;
  // Someone who has just installed this needs the next step, not an empty room.
  el('empty').hidden = Boolean(worker || demo || player.active || !local || !feed.connected || saved.emptyNote || !el('inspector').hidden);

  const totals = Object.values(view.memory);
  const sum = (key) => totals.reduce((n, s) => n + s[key], 0),
    completed = sum('completed'),
    passed = sum('passed');
  text(
    'stats',
    [
      `${workers.filter(active).length} active`,
      completed && `${completed} finished`,
      passed && `${passed} test ${passed === 1 ? 'pass' : 'passes'}`,
    ]
      .filter(Boolean)
      .join(' · '),
  );

  updatePanel();
}
// Live rooms read the journal. The demo and recordings only ever see their own people.
function evidence() {
  if (player.active) return { events: projection.replay(player.frames, now()), partial: true };
  if (demo) return { events: projection.demo(view.workers) };
  if (!local || view.totals?.shared) return;
  // Without a visitor, only limits and two people at once give a reason to look.
  if (online() && !hidden()) {
    if (wing.isOpen) journal.poll(5000);
    else if (hasBudgets(saved) || view.workers.filter(active).length > 1) journal.poll(60_000);
  }
  const { events, partial, about } = journal;
  return { events, partial, journal: about };
}
function keepWatch() {
  const found = incidents(look).filter(i => i.level !== 'low'), warnings = checkBudgets(look, api);
  watch.alerts = found.length;
  watch.warned = warnings.length > 0;
  watch.held = new Set(found.flatMap(i => i.ids));
  watch.notes = { ...(found.length && { tower: { text: `${found.length} to check`, mark: `${found.length}` } }),
    ...(watch.warned && { treasury: { text: warnings.some(w => w.level === 'over') ? 'Over limit' : 'Near limit', mark: '!' } }) };
  watch.room = found.length ? 'tower' : 'treasury';
  const button = el('lookout'), all = [...found, ...warnings];
  button.hidden = !all.length;
  if (!all.length) return;
  button.dataset.level = found[0]?.level === 'high' || warnings.some(w => w.level === 'over') ? 'high' : 'medium';
  text('lookout-label', found.length ? 'To check' : 'Budget');
  text('lookout-count', String(all.length));
  button.title = [found.length ? 'Control tower' : 'Power station', ...all.slice(0, 3).map(i => i.text), ...(all.length > 3 ? [`and ${all.length - 3} more`] : [])].join('\n');
  button.setAttribute('aria-label', `${found.length ? 'Control tower' : 'Budget'}: ${all.length} to check. ${all[0].text}`);
}
function updatePanel() {
  if (el('inspector').hidden || el('people').hidden) return;
  inspector.update({
    workers: view.workers,
    actors: room.actors,
    home: room.home,
    still,
    memory: view.memory,
    connectedIds: view.connectedIds,
    reports: view.reports,
    selected,
    profile: !recorded && selected && world.profile(selected),
    seat: selected && room.actors.find((a) => a.id === selected && a.hasDesk)?.seat,
    team,
    demo,
    replay: player.active,
    online: player.active || online(),
    now: now(),
  });
}

let opener;
function showTeam() {
  if (!team) el('team').click();
  else openPanel();
}
function useFixture(hit) {
  if (typeof hit === 'string') return openBoard(hit);
  const { kind, id } = hit;
  if (kind === 'team') return showTeam();
  if (kind === 'monitor' || kind === 'phone') {
    select(id);
    if (kind === 'phone') el('people').querySelector('textarea')?.focus();
    return;
  }
  openStation(kind, id);
}

const guide = [
  ['Whiteboard · Assign work', 'assign'], ['Elevator · New session', 'launch'],
  ['Bookshelf · Project files', 'files'], ['Filing cabinet · Finished sessions', 'archive'],
  ['Clock · Replay', 'replay'], ['Projector · Team map', 'team'], ['Calendar · Guestbook', 'memory'],
];
function drawStationPage() {
  const root = el('station-body');
  const focus = root.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  const content = document.createDocumentFragment();
  function add(tag, value) {
    const node = document.createElement(tag);
    node.textContent = value;
    content.append(node);
    return node;
  }
  function link(label, key, go) {
    const button = add('button', label);
    button.dataset.key = key;
    button.onclick = go;
  }
  if (pageKind === 'guide') {
    add('p', 'Select a worker or monitor to see their session. The red phone opens messaging; the brass tray shows confirmed changes.');
    for (const [label, kind] of guide) link(label, kind, () => useFixture(kind === 'replay' ? kind : { kind }));
    add('p', 'Gold crowns mark leads. A flag means permission is pending; a question light means OMP asked for input. A brief check marks a successful result.');
    add('p', 'The stats bar compares original → returned tool tokens and characters. Task cost compares an estimate without Oracle to reported spend. ≥ and ~ mark partial coverage. Reset token stats in Settings to start a new interval.');
    add('p', 'Press N for the next request. Team map: dashed lines link teams; solid cyan arrows point to recorded wait targets.');
    add('p', 'Greetings, games and naps are scenery, not activity reports. The lobby briefing marks a new delegation, not a recorded conversation.');
    link('East wing · Waits, proof, costs and more', 'wing', () => tower.open('wing'));
    add('p', 'Building shows every floor. A bridge leads from it to the east wing, where nine rooms work with the records of the office. A red key on the bar appears when agents hold each other up or a spending limit is close.');
    add('h3', 'Worker trays');
    for (const w of view.workers) link(`${w.name} · ${w.project}`, w.id, () => openStation('tray', w.id));
  } else if (pageKind === 'archive') {
    link('Browse recordings & replay', 'replay', () => openBoard('replay'));
    const finished = view.workers.filter(gone);
    add('h3', 'Finished or stopped this visit');
    if (!finished.length) add('p', 'No finished sessions observed yet.');
    for (const w of finished) link(`${w.name} · ${w.project} · ${description[w.state]}`, w.id, () => select(w.id));
  } else {
    add('p', player.active ? 'Office memory is not part of recordings.' : demo ? 'Demo keepsakes · separate from your history' : 'From saved OMP sessions');
    add('h3', 'Trophy shelf');
    add('p', `${book.completed} completed sessions · ${book.passed} verified test passes · largest team ${book.peak}`);
    add('p', `${book.tasks} checklist items recorded complete. Finished checklists stack up as folders on the shelf.`);
    add('h3', 'Project postcards');
    for (const project of book.projects) add('p', project);
    add('h3', 'Active dates · UTC');
    for (const day of book.days.slice().reverse()) add('time', day).dateTime = day;
    if (!book.days.length) add('p', 'No recorded dates.');
    add('h3', 'Regulars');
    for (const guest of book.guests) add('p', `${guest.name} · ${guest.project} · ${guest.visits} visits`);
    if (!book.guests.length) add('p', 'No recorded visitors.');
  }
  root.replaceChildren(content);
  if (focus) [...root.querySelectorAll('button')].find(b => b.dataset.key === focus)?.focus({ preventScroll: true });
}
function openStation(kind, id) {
  if (el('inspector').hidden) opener = el('more').open ? el('more').firstElementChild : document.activeElement;
  el('more').open = false;
  hideBoard();
  el('people').hidden = true;
  el('inspector').hidden = false;
  el('crew').setAttribute('aria-expanded', false);
  pageKind = kind;
  const title = { guide: 'Office guide', archive: 'Filing cabinet', memory: 'Guestbook & milestones' }[kind];
  if (!title) {
    el('console').hidden = false;
    desk.open(kind, id);
  } else {
    el('station').hidden = false;
    text('station-title', title);
    drawStationPage();
    el('station-title').focus({ preventScroll: true });
  }
  mapTeam();
}
el('assign').onclick = () => openStation('assign', selected);
el('guide').onclick = el('show-guide').onclick = () => openStation('guide');
el('memory').onclick = () => openStation('memory');
el('close-station').onclick = closePanel;
function openBoard(page = 'notes') {
  el('console').hidden = el('station').hidden = true;
  if (el('inspector').hidden) opener = document.activeElement;
  selected = null;
  el('inspector').hidden = el('bulletin').hidden = false;
  el('people').hidden = true;
  el('crew').setAttribute('aria-expanded', false);
  el('board').setAttribute('aria-expanded', true);
  panel.show(page);
  // Unfolded, the board covers the office. Beside it, the camera goes up to the wall.
  if (page === 'notes' && !el('bulletin').hasAttribute('data-wide')) walkToBoard(true);
  el('board-title').focus({ preventScroll: true });
  refresh();
}
function walkToBoard(there) {
  if (there) manual();
  camera.board(there);
}
function hideBoard() {
  if (!el('bulletin').hidden) camera.board(false);
  el('console').hidden = el('station').hidden = true;
  panel.hide();
  el('board').setAttribute('aria-expanded', false);
  el('bulletin').hidden = true;
  el('people').hidden = false;
}
function openPanel() {
  if (!el('inspector').hidden && !el('people').hidden) return;
  if (el('inspector').hidden) opener = document.activeElement;
  hideBoard();
  el('inspector').hidden = false;
  el('crew').setAttribute('aria-expanded', true);
  mapTeam();
  refresh();
  el('people').firstElementChild.focus({ preventScroll: true });
}
function closePanel() {
  const inside = el('inspector').contains(document.activeElement);
  hideBoard();
  el('inspector').hidden = true;
  el('crew').setAttribute('aria-expanded', false);
  selected = null;
  mapTeam();
  refresh();
  if (inside) (opener?.isConnected && opener !== document.body ? opener : el('room')).focus({ preventScroll: true });
}
function visit(id) {
  manual();
  selected = id;
  mapTeam();
  camera.show(id);
  refresh();
}
function select(id) {
  const from = !still && id !== selected && !hidden() && !wing.isOpen && !tower.isOpen && camera.spot(id);
  visit(id);
  openPanel();
  const panel = el('people').firstElementChild;
  if (from) travel(room.actors.find(a => a.id === id), from, panel.querySelector('.ah-portrait'), panel);
}

el('palette').onclick = openFromMenu(() => utilities.palette());
el('overview').onclick = () => {
  manual();
  el('pixel-zoom').value = '0';
  dirty = true;
  announce(camera.fit() ? 'The whole building' : 'The crew');
};
el('crew').onclick = () => (el('inspector').hidden || el('people').hidden ? openPanel() : closePanel());
el('board').onclick = () => (el('bulletin').hidden ? openBoard() : closePanel());
el('team').onclick = () => {
  team = !team;
  if (team) {
    manual();
    selected = null;
    camera.home();
    openPanel();
  }
  el('team').setAttribute('aria-pressed', team);
  mapTeam();
  updatePanel();
  announce(team ? 'Team map on. Dotted lines show teams; blue arrows show recorded waits.' : 'Team map off');
};
el('cinema').onclick = () => {
  if (cinematic) {
    manual();
    camera.home();
    return;
  }
  el('screen').value = saved.screen = 'off';
  cinematic = true;
  saved.follow = 'on';
  camera.cue(view.workers, now(), true);
  settings();
  announce('Following handoffs, requests, deployments and test recoveries');
};
el('screen').onchange = () => {
  cinematic = false;
  saved.follow = 'off';
  saved.screen = el('screen').value;
  el('more').open = false;
  settings();
  wake();
};
el('season').onchange = () => {
  saved.season = el('season').value;
  camera.sweep();
  updateLight();
  sync();
};
el('light').onchange = () => {
  saved.light = el('light').value;
  camera.sweep();
  updateLight();
  dirty = true;
};
el('weather').onchange = () => {
  saved.weather = el('weather').value;
  camera.sweep();
  dirty = true;
};
el('resume').onclick = el('motion').onclick = () => {
  still = !still;
  motion = still ? 'off' : 'on';
  settings();
  try {
    saved.motion = motion;
  } catch {
    // A read-only storage area still permits a per-tab choice.
  }
};
el('sound').onclick = () => {
  const on = sound.toggle();
  el('sound').setAttribute('aria-pressed', on);
  text('sound', on ? 'Turn off sound' : 'Turn on sound');
  refresh();
};
if (sound.on) {
  el('sound').setAttribute('aria-pressed', true);
  text('sound', 'Turn off sound');
}
reducedMotion.onchange = (e) => {
  if (motion) return;
  still = e.matches;
  settings();
  wake();
};
el('empty-demo').onclick = () => {
  el('mode').click();
  el('room').focus();
};
el('empty-shut').onclick = () => {
  try {
    saved.emptyNote = 'closed';
  } catch {
    // Without storage it returns with the next visit.
  }
  el('empty').hidden = true;
  el('room').focus();
};
el('mode').onclick = () => {
  if (player.active) {
    el('more').open = false;
    return el('leave-replay').click();
  }
  closePanel();
  demo = !demo;
  history.replaceState(null, '', demo ? '?demo' : location.pathname);
  el('more').open = false;
  start();
};
function settings() {
  if (still) {
    cinematic = false;
    document.body.classList.remove('idle');
  }
  if (el('screen').value !== 'off') el('office').dataset.screen = el('screen').value;
  else delete el('office').dataset.screen;
  el('resume').hidden = !still;
  el('cinema').hidden = still;
  el('cinema').title = cinematic ? 'Stop following' : 'Follow handoffs, requests, deployments and test recoveries';
  el('cinema').setAttribute('aria-label', el('cinema').title);
  el('cinema').setAttribute('aria-pressed', cinematic);
  text('motion', still ? 'Resume motion' : 'Pause motion');
  dirty = true;
}
el('full').hidden = !document.fullscreenEnabled;
el('full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : el('office').requestFullscreen());
document.onfullscreenchange = () => {
  const label = document.fullscreenElement ? 'Leave full screen' : 'Full screen';
  el('full').title = label;
  el('full').setAttribute('aria-label', label);
  dirty = true;
};

el('room').onkeydown = (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (step) {
    const crew = [...room.actors].sort((a, b) => a.seat - b.seat);
    if (crew.length) {
      const at = crew.findIndex((a) => a.id === selected);
      const next = crew[at < 0 ? (step > 0 ? 0 : crew.length - 1) : (at + step + crew.length) % crew.length];
      visit(next.id);
      announce(`${next.nickname}: ${description[next.state]}`);
    }
  } else if (e.key === 'Enter') selected ? select(selected) : openPanel();
  else if (e.key === '0') el('overview').click();
  else return;
  e.preventDefault();
};
addEventListener('keydown', (e) => {
  if (e.defaultPrevented || document.querySelector('dialog[open]')) return;
  if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.repeat &&
      !e.target.closest?.('input,textarea,select,[contenteditable]')) {
    e.preventDefault();
    attention.next();
    return;
  }
  if (e.key !== 'Escape') return;
  if (el('more').open) {
    const inside = el('more').contains(document.activeElement);
    el('more').open = false;
    if (inside) el('more').firstElementChild.focus();
  } else if (!el('inspector').hidden || selected) closePanel();
});
addEventListener('pointerdown', (e) => {
  if (!el('more').contains(e.target)) el('more').open = false;
});

let idle;
function wake() {
  document.body.classList.remove('idle');
  clearTimeout(idle);
  idle = setTimeout(() => {
    if (still) return;
    if (el('more').open || !el('inspector').hidden) wake();
    else document.body.classList.add('idle');
  }, 4000);
}
for (const type of ['pointermove', 'pointerdown', 'wheel', 'keydown', 'focusin'])
  addEventListener(type, wake, { passive: true });

// The server ticks every 15 seconds, so a quiet office is not a lost one.
let watchdog;
function heard() {
  clearTimeout(watchdog);
  watchdog = setTimeout(() => {
    lost();
    stream.close();
    connect();
  }, 40000);
}
function lost() {
  meter.clear();
  if (!demo && !recorded) clouds.clear();
  const was = feed.connected;
  feed.connected = false;
  feed.lost = true;
  if (demo || recorded) return;
  if (was) sync();
  else refresh();
}
let stream;
function connect() {
  stream = new EventSource('./events');
  stream.addEventListener('tick', (e) => {
    const time = Number(e.data);
    if (time > 1e12) clockOffset = time - Date.now();
    heard();
  });
  stream.addEventListener('tool-tokens', (e) => {
    if (demo || recorded || !feed.connected || hidden()) return;
    clouds.add(JSON.parse(e.data));
    dirty = true;
  });
  // Sent once, as it happens, so reconnecting never brings an old one back.
  stream.addEventListener('shortened', (e) => {
    if (demo || recorded || !feed.connected || hidden()) return;
    clouds.shortened(JSON.parse(e.data));
    dirty = true;
  });
  stream.addEventListener('generation', (e) => {
    if (demo || recorded || !online()) return;
    const pulse = JSON.parse(e.data);
    meter.pulse(pulse, Date.now() + clockOffset);
    if (!still) world.generation(pulse, now());
  });
  stream.onmessage = (e) => {
    heard();
    const initial = !feed.connected;
    Object.assign(feed, { reports: false }, JSON.parse(e.data), { connected: true, lost: false });
    if (initial) journal.reconnect();
    else journal.touch();
    if (feed.available) buffer.add(feed.workers, Date.now() + clockOffset, e.data.length, initial);
    if (!demo && !recorded) sync(initial);
  };
  stream.onerror = () => {
    lost();
    // The browser retries dropped connections itself, but gives up on refused ones.
    if (stream.readyState === EventSource.CLOSED) {
      clearTimeout(watchdog);
      watchdog = setTimeout(connect, 5000);
    }
  };
  heard();
}

function start() {
  clearScene();
  world = demo ? createWorld() : (liveWorld ??= createWorld({ live: true }));
  camera.home();
  selected = null;
  demoTime = demo && query.has('at') ? Math.max(0, Math.min(159.999, Number(query.get('at')) || 0)) : 0;
  demoTick = Math.floor(demoTime);
  demoEpoch = demo && query.has('at') ? Date.UTC(2026, 8, 24, 19) : Date.now();
  if (demo) scene = demoTime;
  sync(true);
}
start();
// A link can lead straight into a room. A shared clip travels in the fragment, which
// the arcade reads and clears itself.
function arrive() {
  if (location.hash.startsWith('#cartridge=')) api.open('arcade');
  else if (query.has('room')) api.open(query.get('room'));
}
addEventListener('hashchange', () => { if (location.hash.startsWith('#cartridge=')) arrive(); });
el('startup').remove();
settings();
wake();
arrive();
if (hosted) el('mode').hidden = true;
else connect();

setInterval(() => {
  updateLight();
  dirty = true;
  refresh();
}, 1000);
let last = performance.now();
document.addEventListener('visibilitychange', () => {
  // Chrome suspends requestAnimationFrame in background tabs. Don't charge
  // the first frame back for time when the viewer couldn't see the office.
  last = performance.now();
  dirty = true;
  if (hidden()) shift.leave(now());
  else refresh();
});
addEventListener('pagehide', () => { if (!document.hidden) shift.leave(now()); });
function step(at) {
  // Full frame rate while the camera travels, up to 30 Hz for the office.
  if (!hidden() && (moving || at - last >= 32)) {
    const elapsed = Math.max(0, Math.min(0.15, (at - last) / 1000));
    last = at;
    if (player.playing) player.advance(elapsed);
    if (!still && (!recorded || player.playing)) {
      scene += elapsed;
      if (demo) demoTime += elapsed;
    }
    if (demo && demoTick !== Math.floor(demoTime)) {
      demoTick = Math.floor(demoTime);
      sync();
    } else if (!still || moving || dirty || (hadCloud && clouds.expired())) paint();
  }
}
function frame(at) {
  step(at);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
