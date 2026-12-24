import { createCamera } from './camera.js';
import { createWorld } from './world.js';
import { createInspector } from './inspector.js';
import { showcase } from './demo.js';
import { lighting } from './atmosphere.js';
import { threads } from './threads.js';
import { createTape } from './activity.js';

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
const online = () => feed.connected && feed.available;
let demo = location.search === '?demo';
let world,
  view,
  room,
  selected = null;
// Scenery and demo time stop when motion is paused. Real sessions keep their own clock.
let scene = 0,
  demoTime = 0,
  demoEpoch = 0,
  demoTick = 0,
  clockOffset = 0;
let still = matchMedia('(prefers-reduced-motion: reduce)').matches;
// With browser storage blocked, choices last until the page closes.
const saved = (() => {
  try {
    return localStorage;
  } catch {
    return {};
  }
})();
let names = saved.names !== 'off',
  moving = false,
  dirty = true;
el('weather').value = saved.weather ?? 'auto';
if (!el('weather').value) el('weather').value = 'auto';
const now = () => (demo ? demoEpoch + demoTime * 1000 : Date.now() + clockOffset);

el('light').value = saved.light ?? 'local';
if (!el('light').value) el('light').value = 'local';
let cinematic = saved.follow === 'on' && !still,
  team = false,
  overlay,
  light;
const tape = createTape(el('tape'), select);
const localTime = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
function updateLight() {
  const date = new Date();
  const mode = el('light').value;
  light = lighting(mode, date);
  const label = mode === 'local' ? localTime.format(date) : el('light').selectedOptions[0].text;
  const clock = el('clock');
  if (label !== clock.textContent) clock.textContent = label;
  clock.title = mode === 'local' ? 'Local time' : 'Lighting override';
}
updateLight();
const camera = createCamera(el('room'), { onAgent: select, onManual: manual });
const inspector = createInspector(el('inspector'), {
  select,
  close: closePanel,
  customize(patch) {
    world.customize(selected, patch, now());
    paint();
    updatePanel();
  },
});
function mapTeam() {
  overlay = team && (demo || online()) ? threads(view.workers, selected) : undefined;
  dirty = true;
}
function manual() {
  if (!cinematic) return;
  cinematic = false;
  saved.follow = 'off';
  settings();
  announce('Manual camera');
}

function sync(initial = false) {
  const before = person(selected)?.state;
  view = demo
    ? showcase(demoTime, now())
    : {
        ...feed,
        // Without a feed, nobody can be shown as busy.
        workers: online() ? feed.workers : feed.workers.map((w) => (gone(w) ? w : { ...w, state: 'offline' })),
        connectedIds: online() ? feed.connectedIds : [],
      };
  if (selected && !view.workers.some((w) => w.id === selected)) selected = null;
  world.sync(view.workers, view.memory, now(), initial);
  camera.cue(view.workers, now(), initial || (!demo && !online()));
  mapTeam();
  paint();
  const worker = person(selected);
  if (worker && before && worker.state !== before) announce(`${worker.name}: ${description[worker.state]}`);
  refresh();
}
function paint() {
  [room] = world.floors(now(), scene, still);
  dirty = false;
  moving = camera.draw(room, scene, {
    weather: el('weather').value,
    light,
    still,
    labels: names,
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
function refresh() {
  if (!view) return;
  el('source').dataset.mode = demo ? 'demo' : online() ? 'live' : 'offline';
  text(
    'source',
    demo ? 'DEMO' : feed.connected ? (feed.available ? 'OMP LIVE' : 'NO DATA') : feed.lost ? 'OFFLINE' : 'CONNECTING',
  );
  text('mode', demo ? 'Go live' : 'Play demo');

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
        : !feed.connected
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
  if (el('inspector').hidden) return;
  inspector.update({
    workers: view.workers,
    memory: view.memory,
    connectedIds: view.connectedIds,
    selected,
    profile: selected && world.profile(selected),
    seat: selected && room.actors.find((a) => a.id === selected)?.seat,
    team,
    demo,
    online: online(),
    now: now(),
  });
}

let opener;
function openPanel() {
  if (!el('inspector').hidden) return;
  opener = document.activeElement;
  el('inspector').hidden = false;
  el('crew').setAttribute('aria-expanded', true);
  refresh();
  el('inspector').firstElementChild.focus({ preventScroll: true });
}
function closePanel() {
  const inside = el('inspector').contains(document.activeElement);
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
el('crew').onclick = () => (el('inspector').hidden ? openPanel() : closePanel());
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
  cinematic = true;
  saved.follow = 'on';
  camera.cue(view.workers, now(), true);
  settings();
  announce('Following new delegations and returns');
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
el('motion').onclick = () => {
  still = !still;
  settings();
};
matchMedia('(prefers-reduced-motion: reduce)').onchange = (e) => {
  still = e.matches;
  settings();
};
el('mode').onclick = () => {
  demo = !demo;
  history.replaceState(null, '', demo ? '?demo' : location.pathname);
  el('more').open = false;
  start();
};
function settings() {
  if (still) cinematic = false;
  el('cinema').disabled = still;
  el('cinema').title = still ? 'Resume motion to follow handoffs' : cinematic ? 'Stop following' : 'Follow handoffs';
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
      announce(`${next.name}: ${description[next.state]}`);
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
  const was = feed.connected;
  feed.connected = false;
  feed.lost = true;
  if (demo) return;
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
    if (!demo && !still && online()) world.generation(JSON.parse(e.data), now());
  });
  stream.onmessage = (e) => {
    heard();
    const initial = !feed.connected;
    Object.assign(feed, JSON.parse(e.data), { connected: true, lost: false });
    if (!demo) sync(initial);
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
  world = createWorld();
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
let last = performance.now();
function frame(at) {
  // Full frame rate only while the camera travels; the office itself runs at about 20 frames a second.
  if (moving || at - last >= 46) {
    const elapsed = Math.min(1, (at - last) / 1000);
    last = at;
    if (!still) {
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
