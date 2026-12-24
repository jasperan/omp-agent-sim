import { createCamera } from './camera.js';
import { createWorld } from './world.js';
import { createMeter, tokenStats } from './rates.js';
import { createTraffic, inFlight, restUploads } from './server-room.js';
import { createResidence } from './residence.js';
import { createInspector } from './inspector.js';
import { showcase } from './demo.js';
import { lighting } from './atmosphere.js';
import { threads } from './threads.js';
import { createTape } from './activity.js';
import { bulletins, fileMap, postOffice } from './bulletins.js';
import { noticeboard } from './noticeboard.js';
import { projector, reel } from './projector.js';
import { createConsole } from './console.js';
import { almanac } from './almanac.js';
import { initChrome } from './chrome.js';
import { createAttention } from './attention.js';
import { createBuilding } from './building.js';
import { createShift } from './shift.js';
import { createLayout } from './layout.js';
import { createClouds } from './clouds.js';
import { createLegacy } from './legacy.js';
import { setSeason } from './outfits.js';
import { terminal, changes } from './controls.js';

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
let demo = query.has('demo');
const scenario = query.get('scene');
const clouds = createClouds();
let project = null, floorWorld, roster, everyone, cast, previousDemo, hadCloud = false;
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
const buffer = reel(), deliveries = postOffice(), traffic = createTraffic();
const uploads = restUploads();
let recorded, board, flying, database;
const player = projector((frame, reset) => {
  recorded = { workers: frame.workers, memory: {}, connectedIds: [] };
  if (reset) {
    world = createWorld({ replay: true });
    clearFloor();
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
  close: closePanel, select, redraw: mapTeam, buffer,
  project(data) {
    closePanel();
    camera.fit();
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
  onShot: shot => { if (shot?.text && el('screen').value === 'cinema') announce(shot.text); },
});
const desk = createConsole(el('console'), { select, board: openBoard, team: showTeam, close: closePanel });
const inspector = createInspector(el('people'), {
  select,
  close: closePanel,
  focusProject,
  follow(id) {
    manual();
    camera.track(id);
  },
  terminal,
  changes,
  scrapbook: id => legacy.open(id),
  replayWorker(id) {
    openBoard('replay');
    panel.replayWorker(id);
  },
  customize(patch) {
    world.customize(selected, patch, now());
    sync();
  },
});
const chromeUI = initChrome(delta => {
  manual();
  camera.zoom(delta);
  dirty = true;
});
const legacy = createLegacy();
const attention = createAttention({ select });
const tower = createBuilding({ select, focusProject, clouds });
const shift = createShift({ select, storage: saved });
const layout = createLayout({ storage: saved, redraw: () => { dirty = true; } });
const back = document.createElement('button');
back.id = 'return-floor';
back.hidden = true;
back.onclick = () => focusProject(null);
el('detail').before(back);

function clearFloor() {
  project = floorWorld = null;
  back.hidden = true;
  previousDemo = undefined;
  clouds.clear();
}
function focusProject(name) {
  manual();
  clearFloor();
  if (name) {
    project = name;
    // A separate seating plan, never a second set of saved preferences.
    floorWorld = createWorld({ replay: true });
    back.textContent = `← ${project}`;
    back.title = `Leave ${project} · return to the main studio`;
    back.hidden = false;
  }
  closePanel();
  camera.fit();
  sync(true);
  announce(project ? `${project} floor` : 'Main studio');
}
function openFromMenu(fn) {
  return () => { el('more').open = false; fn(); };
}
el('attention').onclick = () => attention.open();
el('notify').onclick = openFromMenu(() => attention.preferences());
el('building').onclick = openFromMenu(() => tower.open());
el('scrapbook').onclick = openFromMenu(() => legacy.open(selected));
el('shift').onclick = openFromMenu(() => shift.open());
el('layout').onclick = openFromMenu(() => layout.open());
el('pixel-zoom').onchange = () => {
  manual();
  const pixels = Number(el('pixel-zoom').value);
  if (pixels) camera.pixels(pixels);
  else camera.fit();
  el('more').open = false;
  dirty = true;
};
function mapTeam() {
  overlay = demo || player.active || online()
    ? fileMap(panel.file()) ?? (team ? threads(view.workers, selected) : undefined)
    : undefined;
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
  const current = !demo && !recorded && online(), returning = current && !returned;
  world.sync(returning ? residence.restore(feed.workers) : view.workers, view.memory, now(), initial || returning);
  if (current) {
    returned = true;
    residence.remember(feed.workers);
  }
  const full = [...view.workers, ...world.residents()];
  everyone = { ...view, workers: full.map(world.display) };
  view = everyone;
  if (project) {
    const memory = Object.hasOwn(view.memory, project) ? { [project]: view.memory[project] } : {};
    const workers = full.filter(w => w.project === project);
    floorWorld.sync(workers, memory, now(), initial);
    view = { ...view, memory, workers: workers.map(world.display) };
  }
  if (demo && !recorded) {
    if (!initial && previousDemo !== undefined)
      for (const w of view.workers) for (const e of w.events)
        if (e.at > previousDemo && e.output !== undefined)
          clouds.add({ id: w.id, input: e.input, output: e.output, elapsedMs: e.durationMs });
    previousDemo = now();
  }
  layout.load(project, recorded ? 'replay' : demo ? 'demo' : 'live');
  [roster] = world.floors(now(), scene, still);
  cast = new Map(roster.actors.map(a => [a.id, a]));
  legacy.update({ ...everyone, actors: roster.actors, now: now(), online: online(), demo, replay: player.active });
  for (const a of roster.actors) decorate(a);
  board = bulletins(view.workers);
  flying = deliveries(board.letters, now(), initial || still || (!demo && !recorded && !online()));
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
  panel.update(board, view.workers, demo, player.active, roster.actors);
  desk.update({ ...view, demo, replay: player.active, online: online() });
  book = null;
}
function decorate(a) {
  a.legacy = legacy.get(a.id);
}
function paint(synced = false) {
  if (!synced) [roster] = world.floors(now(), scene, still);
  if (floorWorld) {
    [room] = floorWorld.floors(now(), scene, still);
    for (const a of room.actors) {
      const original = cast.get(a.id);
      if (original) {
        for (const field of ['nickname', 'look', 'outfit', 'garment', 'accessory', 'decor', 'pastime', 'legacy', 'lookExtras'])
          a[field] = original[field];
      } else decorate(a);
    }
  } else {
    room = roster;
    for (const a of room.actors) if (!cast.has(a.id)) {
      cast.set(a.id, a);
      decorate(a);
    }
  }
  if (!book) {
    book = almanac(view.memory, { crew: room.actors, demo });
    book.active = new Set(book.days.map(d => Date.parse(d) / 86400000));
    if (!el('station').hidden) drawStationPage();
  }
  if (document.hidden) { dirty = true; return; }
  dirty = false;
  clouds.motion(still);
  hadCloud = clouds.active();
  if (tower.isOpen) tower.frame(scene, now());
  const at = now();
  const trafficFrame = !still && !demo && !recorded && online() ? uploads(room.actors, view.workers, database, at) : database;
  moving = camera.draw(room, scene, {
    floor: project || 'studio',
    project,
    layout: layout.value,
    legacy: legacy.draw,
    desk: legacy.desk,
    clouds: hadCloud ? clouds.draw : undefined,
    weather: el('weather').value,
    season, book,
    screen: el('screen').value,
    board,
    flying,
    database: trafficFrame,
    now: at,
    light,
    still,
    // Arrow keys and zoom can arrive together before the next animation frame.
    get selected() { return selected; },
    cinematic,
    overlay,
  });
  // Use native frame pacing only while a packet is actually in flight.
  if (!still && (!recorded || player.playing) && trafficFrame && inFlight(trafficFrame.flights, at)) moving = true;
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
function showTotals() {
  const totals = !demo && !recorded && online() && feed.totals;
  el('tokens').hidden = el('reset-tokens').hidden = !totals;
  el('restore-tokens').hidden = !totals || baseline?.since !== totals.counter.since;
  if (!totals) return;
  // Do not charge a lookup already in progress at reset to the new interval.
  if (baseline?.since === totals.counter.since && baseline.pendingDetails && !totals.pendingDetails) {
    const { saved, toolInput, charsSaved, avoided, unpriced } = totals.counter;
    setBaseline({ ...baseline, ...(baseline.pending && { saved, toolInput }), charsSaved, avoided, unpriced, pendingDetails: false });
  }
  const { input, output, tokens, chars, cost, tracking } = tokenStats(totals, baseline);
  const prefix = totals.counter.partial && !tracking ? '≥' : '';
  text('token-in', prefix + digits.format(input));
  text('token-out', prefix + digits.format(output));
  text('stats-period', tracking ? `Since ${baseline.at}` : 'Cumulative');
  showComparison('tool', tokens, digits, 'Tool tokens processed by Oracle Vector Agent: original → returned');
  showComparison('chars', chars, digits, 'All observed OMP tool text, including unchanged results: original → delivered');
  showComparison('cost', cost, usd, 'Estimated without Oracle → reported task cost (USD). Each saved token priced once at the requesting model’s uncached input rate.');
}

function refresh() {
  if (!view) return;
  showTotals();
  el('source').dataset.mode = player.active ? 'replay' : demo ? 'demo' : online() ? 'live' : 'offline';
  text(
    'source',
    player.active ? 'REPLAY' : demo ? 'DEMO' : feed.connected ? (feed.available ? 'LIVE' : 'NO DATA') : feed.lost ? 'OFFLINE' : 'CONNECTING',
  );
  text('mode', demo || player.active ? 'Go live' : 'Play demo');

  const shared = { ...everyone, project, actors: roster.actors, still, selected, online: online(), demo,
    replay: player.active, scene, now: now(), rates: !demo && !recorded && online() ? meter.samples(now()) : undefined };
  attention.update(shared);
  // Keep history and session controls in Crew, but only draw people still here.
  tower.update(roster.home.size ? { ...shared, workers: shared.workers.filter(w => !roster.home.has(w.id)) } : shared);
  shift.update(shared);
  chromeUI({ ...shared, view, screen: el('screen').value, weather: el('weather').value, light });
  const { workers } = view;
  const worker =
    person(selected) ??
    workers.reduce(
      (latest, w) => (!latest || (active(w) !== active(latest) ? active(w) : w.at > latest.at) ? w : latest),
      null,
    );
  tape(worker);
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
            : 'Office quiet · Watching for OMP activity',
    );
    text('fresh', '');
  }
  detail.title = detail.textContent;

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
function updatePanel() {
  if (el('inspector').hidden || el('people').hidden) return;
  inspector.update({
    workers: view.workers,
    actors: room.actors,
    home: room.home,
    project,
    still,
    memory: view.memory,
    connectedIds: view.connectedIds,
    reports: view.reports,
    selected,
    profile: !recorded && selected && world.profile(selected),
    seat: selected && room.actors.find((a) => a.id === selected)?.seat,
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
  const title = { guide: 'Office guide', archive: 'Filing cabinet', memory: 'Office guestbook' }[kind];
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
  if (page === 'notes') { manual(); camera.board(); }
  el('board-title').focus({ preventScroll: true });
  refresh();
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
  if (project && !person(id) && everyone.workers.some(w => w.id === id)) focusProject(null);
  selected = id;
  mapTeam();
  camera.show(id);
  refresh();
}
function select(id) {
  visit(id);
  openPanel();
}

el('overview').onclick = () => {
  manual();
  el('pixel-zoom').value = '0';
  camera.fit();
  dirty = true;
  announce('Whole office');
};
el('crew').onclick = () => (el('inspector').hidden || el('people').hidden ? openPanel() : closePanel());
el('board').onclick = () => (el('bulletin').hidden ? openBoard() : closePanel());
el('team').onclick = () => {
  team = !team;
  if (team) {
    manual();
    selected = null;
    camera.fit();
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
    camera.fit();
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
  updateLight();
  sync();
};
el('light').onchange = () => {
  saved.light = el('light').value;
  updateLight();
  dirty = true;
};
el('weather').onchange = () => {
  saved.weather = el('weather').value;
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
reducedMotion.onchange = (e) => {
  if (motion) return;
  still = e.matches;
  settings();
  wake();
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
    if (demo || recorded || !feed.connected || document.hidden) return;
    clouds.add(JSON.parse(e.data));
    dirty = true;
  });
  stream.addEventListener('generation', (e) => {
    if (demo || recorded || !online()) return;
    const pulse = JSON.parse(e.data);
    meter.pulse(pulse, Date.now() + clockOffset);
    if (!still) {
      world.generation(pulse, now());
      floorWorld?.generation(pulse, now());
    }
  });
  stream.onmessage = (e) => {
    heard();
    const initial = !feed.connected;
    Object.assign(feed, { reports: false }, JSON.parse(e.data), { connected: true, lost: false });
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
  clearFloor();
  world = demo ? createWorld() : (liveWorld ??= createWorld({ live: true }));
  camera.fit();
  selected = null;
  demoTime = demo && query.has('at') ? Math.max(0, Math.min(159.999, Number(query.get('at')) || 0)) : 0;
  demoTick = Math.floor(demoTime);
  demoEpoch = demo && query.has('at') ? Date.UTC(2026, 8, 24, 19) : Date.now();
  if (demo) scene = demoTime;
  sync(true);
}
start();
el('startup').remove();
settings();
wake();
connect();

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
  if (document.hidden) shift.leave(now());
  else refresh();
});
addEventListener('pagehide', () => { if (!document.hidden) shift.leave(now()); });
function frame(at) {
  // Full frame rate while the camera travels, up to 30 Hz for the office.
  if (!document.hidden && (moving || at - last >= 32)) {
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
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
