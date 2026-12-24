import { createCamera } from './camera.js';
import { createWorld } from './world.js';
import { createMeter } from './rates.js';
import { createTraffic } from './server-room.js';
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
let demo = location.search === '?demo';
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
  names = saved.names !== 'off',
  moving = false,
  dirty = true;
for (const [id, fallback] of [['screen', 'off'], ['season', 'auto']]) {
  el(id).value = saved[id] ?? fallback;
  if (!el(id).value) el(id).value = fallback;
}
el('weather').value = saved.weather ?? 'auto';
if (!el('weather').value) el('weather').value = 'auto';
const buffer = reel(), deliveries = postOffice(), traffic = createTraffic();
let recorded, board, flying, database;
const player = projector((frame, reset) => {
  recorded = { workers: frame.workers, memory: {}, connectedIds: [] };
  if (reset) world = createWorld({ replay: true });
  updateLight();
  sync(reset);
}, () => {
  recorded = null;
  closePanel();
  start();
  updateLight();
  el('room').focus();
});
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
let cinematic = saved.follow === 'on' && !still && el('screen').value === 'off',
  team = false,
  overlay,
  light;
const tape = createTape(el('tape'), select);
const localTime = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
function updateLight() {
  const date = new Date(player.at ?? Date.now());
  const mode = el('light').value;
  light = lighting(mode, date);
  season = el('season').value === 'auto' ? ['winter', 'spring', 'summer', 'autumn'][Math.floor(((date.getMonth() + 1) % 12) / 3)] : el('season').value;
  const label = mode === 'local' ? localTime.format(date) : el('light').selectedOptions[0].text;
  const clock = el('clock');
  if (label !== clock.textContent) clock.textContent = label;
  clock.title = mode === 'local' ? 'Local time' : 'Lighting override';
}
updateLight();
const camera = createCamera(el('room'), { onAgent: select, onManual: manual, onFixture: useFixture });
const desk = createConsole(el('console'), { select, board: openBoard, team: showTeam, close: closePanel });
const inspector = createInspector(el('people'), {
  select,
  close: closePanel,
  customize(patch) {
    world.customize(selected, patch, now());
    view.workers = view.workers.map(world.display);
    board = bulletins(view.workers);
    updateDesk();
    paint();
    refresh();
  },
});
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
    ? showcase(demoTime, now())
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
  const residents = world.residents();
  view = { ...view, workers: [...view.workers, ...residents].map(world.display) };
  board = bulletins(view.workers);
  flying = deliveries(board.letters, now(), initial || still || demo || (!recorded && !online()));
  database = traffic(current || recorded ? view.workers : [], now(), initial || still || !(current || recorded));
  updateDesk();
  if (selected && !view.workers.some((w) => w.id === selected)) selected = null;
  camera.cue(view.workers, now(), initial || (!demo && !recorded && !online()));
  mapTeam();
  paint();
  const worker = person(selected);
  if (worker && before && worker.state !== before) announce(`${worker.name}: ${description[worker.state]}`);
  refresh();
}
function updateDesk() {
  panel.update(board, view.workers, demo, player.active);
  desk.update({ ...view, demo, replay: player.active, online: online() });
  book = null;
}
function paint() {
  [room] = world.floors(now(), scene, still);
  if (!book) {
    book = almanac(view.memory, { crew: room.actors, demo });
    book.active = new Set(book.days.map(d => Date.parse(d) / 86400000));
    if (!el('station').hidden) drawStationPage();
  }
  dirty = false;
  moving = camera.draw(room, scene, {
    weather: el('weather').value,
    season, book,
    screen: still ? 'off' : el('screen').value,
    board,
    flying,
    database,
    now: now(),
    light,
    still,
    labels: names && !(el('screen').value !== 'off' && document.body.classList.contains('idle')),
    selected,
    cinematic,
    overlay,
  });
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
function showRate() {
  const live = !demo && !recorded && online();
  const { label, detail } = meter.read(live ? feed.workers : null, Date.now() + clockOffset);
  const rate = el('rate');
  rate.hidden = !!(demo || recorded);
  text('rate', label);
  if (rate.title !== detail) rate.title = detail;
}

function refresh() {
  if (!view) return;
  showRate();
  el('source').dataset.mode = player.active ? 'replay' : demo ? 'demo' : online() ? 'live' : 'offline';
  text(
    'source',
    player.active ? 'REPLAY' : demo ? 'DEMO' : feed.connected ? (feed.available ? 'OMP LIVE' : 'NO DATA') : feed.lost ? 'OFFLINE' : 'CONNECTING',
  );
  text('mode', demo || player.active ? 'Go live' : 'Play demo');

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
    const line = ` · ${description[worker.state]}${worker.intent && active(worker) ? ` · ${worker.intent}` : ''}`;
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
    memory: view.memory,
    connectedIds: view.connectedIds,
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
  el('board-title').focus({ preventScroll: true });
  refresh();
}
function hideBoard() {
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
  visit(id);
  openPanel();
}

el('overview').onclick = () => {
  manual();
  camera.fit();
  dirty = true;
  announce('Whole office');
};
el('in').onclick = () => {
  manual();
  camera.zoom(1);
  dirty = true;
};
el('out').onclick = () => {
  manual();
  camera.zoom(-1);
  dirty = true;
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
  announce(team ? 'Team map on. Lines connect leads to their subagents.' : 'Team map off');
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
  announce('Following new delegations and returns');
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
  dirty = true;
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
el('labels').onclick = () => {
  names = !names;
  saved.names = names ? 'on' : 'off';
  settings();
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
  if (!still && el('screen').value !== 'off') el('office').dataset.screen = el('screen').value;
  else delete el('office').dataset.screen;
  el('screen').disabled = still;
  el('resume').hidden = !still;
  el('cinema').hidden = still;
  el('cinema').title = cinematic ? 'Stop following' : 'Follow handoffs';
  el('cinema').setAttribute('aria-pressed', cinematic);
  text('labels', names ? 'Hide names' : 'Show names');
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
  else if (e.key === '+' || e.key === '=') el('in').click();
  else if (e.key === '-') el('out').click();
  else if (e.key === '0') el('overview').click();
  else return;
  e.preventDefault();
};
addEventListener('keydown', (e) => {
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
  stream.addEventListener('generation', (e) => {
    if (demo || recorded || !online()) return;
    const pulse = JSON.parse(e.data);
    meter.pulse(pulse, Date.now() + clockOffset);
    if (!still) world.generation(pulse, now());
  });
  stream.onmessage = (e) => {
    heard();
    const initial = !feed.connected;
    Object.assign(feed, JSON.parse(e.data), { connected: true, lost: false });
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
  world = demo ? createWorld() : (liveWorld ??= createWorld({ live: true }));
  camera.fit();
  selected = null;
  demoEpoch = Date.now();
  demoTime = demoTick = 0;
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
setInterval(showRate, 120);
let last = performance.now();
document.addEventListener('visibilitychange', () => {
  // Chrome suspends requestAnimationFrame in background tabs. Don't charge
  // the first frame back for time when the viewer couldn't see the office.
  last = performance.now();
  dirty = true;
});
function frame(at) {
  // Full frame rate only while the camera travels; the office itself runs at about 20 frames a second.
  if (!document.hidden && (moving || at - last >= 46)) {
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
    } else if (!still || moving || dirty) paint();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
