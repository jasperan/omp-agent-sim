// What waits for a person: permission to go on, an answer, or a look at a failure.
// The three are separate signals. An agent can need permission while it reports
// `running`, and can have a question open at the same time.
import { waitGraph } from '../crew/waits.js';

const settleTime = 30_000, // An agent usually reacts to a failed tool sooner than this.
  longCall = 10 * 60_000,
  finishFresh = 5 * 60_000;
// Calls that are expected to stay open: a question, a wait and a delegation.
const patient = new Set(['ask', 'wait', 'task']);

// Seven by seven pixels, most significant bit on the left.
export const kinds = {
  approval: { label: 'Approval', text: 'Needs your approval', color: '#ffc071', rows: [126, 127, 126, 96, 96, 96, 96] },
  question: { label: 'Question', text: 'Asked you a question', color: '#9bd7ff', rows: [28, 54, 6, 12, 8, 0, 8] },
  failure: { label: 'Failure', text: 'Failed, no activity since', color: '#ff8f7c', rows: [0, 99, 54, 28, 54, 99, 0] },
  long: { label: 'Long call', text: 'Open for a long time', color: '#c7bfe6', rows: [127, 62, 28, 8, 28, 62, 127] },
};
const rank = Object.keys(kinds);

export function elapsed(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h ${minutes % 60}m` : `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

// Every open request, approvals first. Within a kind, whoever holds up the most
// agents comes first, then the longest wait. `waiting` counts the recorded waits
// behind the agent, direct or not. `at` is missing when the start was not recorded. A failure is `settling` while
// the agent may still be about to react to it.
export function requests({ workers, now, online, demo, replay }) {
  const list = [];
  if (!online && !demo && !replay) return list;
  for (const w of workers) {
    if (w.absent || w.state === 'offline') continue;
    const add = (kind, at, about = '') =>
      list.push({
        key: `${w.id}:${kind}:${at ?? ''}`,
        id: w.id,
        kind,
        at,
        about,
        settling: kind === 'failure' && now - at < settleTime,
      });
    if (w.approval === true) add('approval', w.approvalAt, w.state === 'blocked' ? '' : w.intent);
    if (w.state === 'blocked') {
      const ask = w.openTools?.find((call) => call.tool === 'ask');
      add('question', ask?.at ?? w.at, ask?.intent ?? w.intent);
    } else {
      // After a while the watcher calls a failed agent quiet. The failure stands
      // until something newer is recorded.
      const last = w.events.at(-1);
      if (w.state === 'error') add('failure', w.at, w.intent);
      else if (w.state === 'quiet' && last?.outcome === 'failed') add('failure', last.at, last.intent);
    }
  }
  if (!list.length) return list;
  const graph = waitGraph(workers);
  for (const item of list) item.waiting = graph.behind(item.id).all.size;
  return list.sort(
    (a, b) => rank.indexOf(a.kind) - rank.indexOf(b.kind) || b.waiting - a.waiting || (a.at ?? Infinity) - (b.at ?? Infinity) || 0,
  );
}

export const isLong = (call, now) => !patient.has(call.tool) && !!call.at && now - call.at >= longCall;
// Only how long a call has been open, never whether it is stuck. A call that
// still needs permission is not running at all.
export function longCalls({ workers, now, online, demo, replay }) {
  if (!online && !demo && !replay) return [];
  return workers
    .filter((w) => !w.absent && !w.approval && w.state !== 'offline')
    .flatMap((w) =>
      (w.openTools ?? [])
        .filter((call) => isLong(call, now))
        .map((call) => ({
          key: `${w.id}:long:${call.tool}:${call.at}`,
          id: w.id,
          kind: 'long',
          at: call.at,
          about: [call.tool, call.intent].filter(Boolean).join(' · '),
        })),
    )
    .sort((a, b) => a.at - b.at);
}

// The calls that have been open the longest, one for each agent. What is expected to stay
// open is left out, and so is a call that still needs permission.
export function longest(workers, now, most = 3, from = 10_000) {
  return workers
    .filter((w) => !w.absent && !w.approval && w.state !== 'offline')
    .flatMap((w) => {
      const calls = (w.openTools ?? []).filter((call) => !patient.has(call.tool) && call.at && now - call.at >= from);
      return calls.length ? [{ id: w.id, name: w.name, ...calls.reduce((a, b) => (b.at < a.at ? b : a)) }] : [];
    })
    .sort((a, b) => a.at - b.at)
    .slice(0, most);
}
// What a browser tab says of open requests. Whole minutes, because a tab in the background
// may be woken only once a minute.
export function tabTitle(items, now, name) {
  if (!items.length) return name;
  const waited = now - Math.min(...items.map((r) => r.at ?? now));
  return [`(${items.length}) needs you`, waited >= 60_000 && elapsed(waited).split(' ')[0], name].filter(Boolean).join(' · ');
}

// Failures someone has dealt with. Approvals and questions cannot be cleared by
// hand: they leave the list when they are answered. Worker ids are digests, so
// this says nothing about the work.
const clearedStore = 'after-hours:cleared',
  keepCleared = 200;
const isDemo = (key) => key.startsWith('demo-');
let cleared;
function readCleared() {
  try {
    const keys = JSON.parse(localStorage.getItem(clearedStore));
    return Array.isArray(keys) ? keys.filter((key) => typeof key === 'string') : [];
  } catch {
    return [];
  }
}
export function clear({ key, kind }) {
  if (kind !== 'failure') return;
  cleared ??= new Set(readCleared());
  cleared.add(key);
  if (isDemo(key)) return;
  // Another tab may have saved since.
  const keys = [...new Set([...readCleared(), key])].slice(-keepCleared);
  try {
    localStorage.setItem(clearedStore, JSON.stringify(keys));
  } catch {
    // Without storage it stays cleared until the page closes.
  }
}
// The open requests that nobody has cleared. A recording shows all it recorded.
export function queue(view) {
  cleared ??= new Set(readCleared());
  const list = requests(view);
  return view.replay ? list : list.filter(({ key }) => !cleared.has(key));
}

const defaults = {
  on: false,
  approval: true,
  question: true,
  failure: true,
  finished: false,
  long: false,
  away: true,
  about: false,
  title: true,
  quiet: false,
  urgent: false,
};
const hours = { from: '22:00', until: '07:00' };
const clockTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const prefsStore = 'after-hours:notifications';
export function readPreferences(text) {
  let saved;
  try {
    saved = JSON.parse(text);
  } catch {
    // Damaged settings fall back to the defaults.
  }
  const prefs = { ...defaults, ...hours };
  for (const key of Object.keys(defaults)) if (typeof saved?.[key] === 'boolean') prefs[key] = saved[key];
  for (const key of Object.keys(hours)) if (clockTime.test(saved?.[key])) prefs[key] = saved[key];
  return prefs;
}
const spoken = (time) => new Date(`2000-01-01T${time}`).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
// Quiet hours follow this computer's clock and may run past midnight. The same
// start and end leaves no quiet time at all.
export function isQuiet({ quiet, from, until }, date) {
  if (!quiet) return false;
  const time = [date.getHours(), date.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':');
  return from <= until ? time >= from && time < until : time >= from || time < until;
}

// Everything in a live snapshot that could be worth a notification.
export function alerts(view, open) {
  const list = open.filter((r) => !r.settling);
  list.push(...longCalls(view));
  for (const w of view.workers) {
    if (w.parent || w.absent) continue;
    const end = w.events.findLast((e) => e.outcome === 'finished');
    if (end && view.now - end.at < finishFresh)
      list.push({ key: `${w.id}:finished:${end.at}`, id: w.id, kind: 'finished', at: end.at, about: '' });
  }
  return list;
}

export function h(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}
export function setText(node, value) {
  if (node.textContent !== value) node.textContent = value;
}
export function button(label, className, onclick) {
  const node = h('button', className);
  node.textContent = label;
  node.type = 'button';
  node.onclick = onclick;
  return node;
}
export function mark(canvas, kind) {
  canvas.hidden = !kind;
  if (!kind || canvas.dataset.kind === kind) return;
  canvas.dataset.kind = kind;
  canvas.width = canvas.height = 7;
  const g = canvas.getContext('2d');
  g.fillStyle = kinds[kind].color;
  kinds[kind].rows.forEach((bits, y) => {
    for (let x = 0; x < 7; x++) if (bits & (64 >> x)) g.fillRect(x, y, 1, 1);
  });
}
// Reuse and reorder nodes so a snapshot never replaces the focused control.
export function reconcile(parent, items, create, paint, fallback) {
  const focused = parent.contains(document.activeElement) ? document.activeElement : null;
  const existing = new Map([...parent.children].map((node) => [node.dataset.key, node]));
  items.forEach((item, index) => {
    const key = item.key ?? item.id;
    let node = existing.get(key);
    existing.delete(key);
    if (!node) {
      node = create(item);
      node.dataset.key = key;
    }
    if (parent.children[index] !== node) parent.insertBefore(node, parent.children[index] ?? null);
    paint(node, item);
  });
  for (const node of existing.values()) node.remove();
  if (focused && document.activeElement !== focused)
    (focused.isConnected ? focused : fallback).focus({ preventScroll: true });
}

export function createAttention({ select }) {
  const toolbar = document.getElementById('attention'),
    count = document.getElementById('attention-count'),
    pageTitle = document.title;
  let view = { workers: [], now: 0, online: false, demo: false, replay: false },
    open = [],
    selected = null,
    visited = null,
    source,
    heard = new Set(), // Requests already announced to a screen reader.
    known, // Alerts in the last live snapshot, undefined before the first.
    refused = false;
  const shown = new Map(), // Request key -> its notification while that is open.
    held = new Map(); // What came up during quiet hours, by key.
  const prefs = (() => {
    try {
      return readPreferences(localStorage.getItem(prefsStore));
    } catch {
      return readPreferences(null);
    }
  })();
  const granted = () => globalThis.Notification?.permission === 'granted';
  const person = (id) => view.workers.find((w) => w.id === id);
  const waiting = () => open.filter((r) => !r.settling);

  const title = h('h2');
  title.id = 'triage-title';
  title.tabIndex = -1;
  const closeButton = button('×', 'ah-close', () => dialog.close());
  closeButton.setAttribute('aria-label', 'Close');
  const status = h('p', 'ah-muted'),
    rows = h('ol', 'ah-requests'),
    longRows = h('ol', 'ah-requests');
  const long = h(
    'section',
    '',
    h('h3', '', 'Open for a long time'),
    longRows,
    h('p', 'ah-muted', 'Elapsed time only. A long call is not necessarily stuck.'),
  );
  const list = h('div', '', status, rows, long);

  function option(key, label) {
    const box = h('input');
    box.type = 'checkbox';
    box.dataset.key = key;
    box.checked = prefs[key];
    box.onchange = () => {
      prefs[key] = box.checked;
      save();
      paint();
    };
    return h('label', 'ah-option', box, h('span', '', label));
  }
  const master = h('input'),
    support = h('p', 'ah-muted');
  master.type = 'checkbox';
  support.setAttribute('role', 'status');
  master.onchange = async () => {
    refused = false;
    if (master.checked && globalThis.Notification?.permission === 'default') await Notification.requestPermission();
    prefs.on = master.checked && granted();
    save();
    paint();
  };
  const trial = button('Send a test', '', () => notify('After Hours', 'Notifications are working.', 'test', () => {}));
  const choices = h(
    'fieldset',
    '',
    h('legend', '', 'Tell me when'),
    option('approval', 'An agent needs approval'),
    option('question', 'An agent asks a question'),
    option('failure', 'A failure has no activity after it for 30 seconds'),
    option('finished', 'A main session finishes its turn'),
    option('long', 'A tool has been open for 10 minutes'),
  );
  const manner = h(
    'fieldset',
    '',
    h('legend', '', 'How'),
    option('away', 'Only while I am in another tab or app'),
    option('about', 'Include what the agent was doing'),
  );
  function hour(key, label) {
    const field = h('input');
    field.type = 'time';
    field.dataset.key = key;
    field.value = prefs[key];
    field.onchange = () => {
      if (clockTime.test(field.value)) prefs[key] = field.value;
      field.value = prefs[key];
      save();
      paint();
    };
    return h('label', 'ah-option', h('span', '', label), field);
  }
  const during = h('div', 'quiet-hours', hour('from', 'From'), hour('until', 'Until'), option('urgent', 'Let approvals and questions through')),
    silence = h('p', 'ah-muted');
  const night = h('fieldset', '', h('legend', '', 'Quiet hours'), option('quiet', 'Hold notifications at certain hours'), during, silence);
  const settings = h(
    'div',
    'ah-settings',
    h('label', 'ah-option', master, h('strong', '', 'Browser notifications')),
    support,
    choices,
    manner,
    night,
    trial,
    h('fieldset', '', h('legend', '', 'In this page'), option('title', 'Show how many need you, and for how long, in the tab title')),
    h('p', 'ah-muted', 'Settings stay in this browser. Demos and replays never notify.'),
  );

  let page = 'queue';
  const jump = button('Next', 'ah-send', next),
    swap = button('', '', () => show(page === 'queue' ? 'settings' : 'queue'));
  jump.title = 'Next request (N)';
  const dialog = h(
    'dialog',
    'ah-triage',
    h('header', '', title, closeButton),
    h('div', 'ah-triage-body', list, settings),
    h('footer', '', swap, jump),
  );
  dialog.setAttribute('aria-labelledby', title.id);
  const live = h('p', 'ah-unseen');
  live.setAttribute('role', 'status');
  // Inside the office, so both still show while it is full screen.
  document.getElementById('office').append(dialog, live);
  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close();
  };
  // The page has shortcuts of its own, and Escape there also closes its panels.
  dialog.onkeydown = (e) => {
    e.stopPropagation();
    if (e.ctrlKey || e.metaKey || e.altKey || page !== 'queue') return;
    if (e.key.toLowerCase() === 'n') {
      e.preventDefault();
      return next();
    }
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!step) return;
    const all = [...list.querySelectorAll('.ah-request')];
    if (!all.length) return;
    e.preventDefault();
    const at = all.indexOf(document.activeElement);
    all[at < 0 ? (step > 0 ? 0 : all.length - 1) : (at + step + all.length) % all.length].focus();
  };
  addEventListener('storage', (e) => {
    if (e.key === prefsStore) {
      Object.assign(prefs, readPreferences(e.newValue));
      const boxes = settings.querySelectorAll('input[data-key]');
      for (const box of boxes)
        if (box.type === 'checkbox') box.checked = prefs[box.dataset.key];
        else box.value = prefs[box.dataset.key];
    } else if (e.key === clearedStore) cleared = new Set([...(cleared ?? [])].filter(isDemo).concat(readCleared()));
    else return;
    refresh();
  });

  function save() {
    try {
      localStorage.setItem(prefsStore, JSON.stringify(prefs));
    } catch {
      // Without storage the choice lasts until the page closes.
    }
  }
  function say(text) {
    // The same words twice in a row are otherwise not read again.
    live.textContent = live.textContent === text ? `${text}\u00a0` : text;
  }
  function visit(id) {
    visited = selected = id;
    if (dialog.open) dialog.close();
    select(id);
  }
  function notify(heading, body, tag, act) {
    try {
      const note = new Notification(heading, { body, tag: `after-hours:${tag}`, silent: true });
      note.onclick = () => {
        window.focus();
        note.close();
        act();
      };
      return note;
    } catch {
      // Some phones expose the constructor but only let service workers notify.
      refused = true;
      paint();
    }
  }

  function tell(news) {
    if (!prefs.on || !granted()) return held.clear();
    let wanted = news.filter((item) => prefs[item.kind]);
    if (isQuiet(prefs, new Date())) {
      const through = (item) => prefs.urgent && (item.kind === 'approval' || item.kind === 'question');
      for (const item of wanted) if (!through(item)) held.set(item.key, item);
      wanted = wanted.filter(through);
    } else if (held.size) {
      // Only what is still open. The rest was settled overnight.
      wanted = [...held.values(), ...wanted];
      held.clear();
    }
    if (prefs.away && !document.hidden && document.hasFocus()) return;
    if (wanted.length > 3) {
      const people = new Set(wanted.map((item) => item.id)).size;
      notify('After Hours', `${wanted.length} updates from ${people} agent${people === 1 ? '' : 's'}`, 'several', openQueue);
      return;
    }
    for (const item of wanted) {
      const w = person(item.id),
        what = item.kind === 'finished' ? 'Finished its turn' : kinds[item.kind].text;
      const note = notify(
        `${w.name} · ${w.project}`,
        prefs.about && item.about ? `${what}: ${item.about}` : what,
        `${item.id}:${item.kind}`,
        () => {
          if (person(item.id)) visit(item.id);
        },
      );
      if (note && kinds[item.kind]) shown.set(item.key, note);
    }
  }
  function watch() {
    if (view.demo || view.replay || !view.online) return;
    const current = alerts(view, open),
      keys = new Set(current.map((item) => item.key));
    if (known) {
      for (const key of held.keys()) if (!keys.has(key)) held.delete(key);
      tell(current.filter((item) => !known.has(item.key)));
    }
    known = keys;
    // What was answered or cleared no longer needs its notification.
    for (const [key, note] of shown) {
      if (keys.has(key)) continue;
      note.close();
      shown.delete(key);
    }
  }
  function announce() {
    if (!seen()) return;
    const next = view.demo ? 'demo' : view.replay ? 'replay' : 'live',
      urgent = open.filter((r) => r.kind !== 'failure');
    const news = source === next && !view.replay ? urgent.filter((r) => !heard.has(r.key)) : [];
    source = next;
    heard = new Set(urgent.map((r) => r.key));
    if (news.length) say(news.map((r) => `${person(r.id).name}: ${kinds[r.kind].text}`).join('. '));
  }

  const seen = () => view.online || view.demo || view.replay;
  const describe = (items) =>
    rank
      .map((kind) => [kinds[kind].label.toLowerCase(), items.filter((r) => r.kind === kind).length])
      .filter(([, n]) => n)
      .map(([label, n]) => `${n} ${label}${n === 1 ? '' : 's'}`)
      .join(', ');

  function create(item) {
    const node = h('li', '', button('', 'ah-request', () => visit(item.id)));
    node.firstChild.append(h('canvas'), h('strong'), h('time'), h('span'));
    mark(node.firstChild.firstChild, item.kind);
    if (item.kind === 'failure') {
      const done = button('Clear', 'ah-clear', () => {
        clear(item);
        refresh();
      });
      done.title = 'Take this failure off the list';
      node.append(done);
    }
    return node;
  }
  function paintRow(node, item) {
    const w = person(item.id),
      [, name, time, text] = node.firstChild.children;
    setText(name, w.name);
    setText(time, item.at ? elapsed(view.now - item.at) : 'Start not recorded');
    const what = item.settling ? 'Just failed, may still react' : item.kind === 'long' ? '' : kinds[item.kind].text;
    const behind = item.waiting && `${item.waiting} ${item.waiting === 1 ? 'agent waits' : 'agents wait'} behind this`;
    setText(text, [w.project, what, behind, item.about].filter(Boolean).join(' · '));
    if (item.kind !== 'failure') return;
    node.lastChild.hidden = !!view.replay;
    node.lastChild.setAttribute('aria-label', `Clear the failure of ${w.name}`);
  }
  function paint() {
    if (!dialog.open) return;
    const slow = longCalls(view),
      items = waiting();
    list.hidden = page !== 'queue';
    settings.hidden = page === 'queue';
    setText(title, page === 'queue' ? 'Needs you' : 'Alerts');
    setText(swap, page === 'queue' ? 'Notification settings' : 'Back to the list');
    jump.hidden = page !== 'queue';
    jump.disabled = !items.length;
    setText(
      status,
      !seen()
        ? 'The watcher is offline, so open requests cannot be checked.'
        : view.replay
          ? open.length
            ? 'As recorded at this moment. Nothing here can be answered.'
            : 'Nobody was waiting for you at this moment.'
          : !open.length
            ? 'Nobody needs you right now.'
            : 'Approvals and questions leave this list once they are answered in the session.',
    );
    reconcile(rows, open, create, paintRow, title);
    long.hidden = !slow.length;
    reconcile(longRows, slow, create, paintRow, title);

    const permission = globalThis.Notification?.permission;
    master.checked = prefs.on && permission === 'granted';
    master.disabled = !permission || permission === 'denied';
    choices.disabled = manner.disabled = night.disabled = trial.disabled = !master.checked;
    during.hidden = !prefs.quiet;
    setText(
      silence,
      !prefs.quiet
        ? 'Off. Notifications come at any time.'
        : prefs.from === prefs.until
          ? 'Both times are the same, so nothing is held.'
          : isQuiet(prefs, new Date())
            ? `Quiet until ${spoken(prefs.until)}. What is still open then is announced once.`
            : `Quiet from ${spoken(prefs.from)} to ${spoken(prefs.until)} on this computer’s clock.`,
    );
    setText(
      support,
      refused
        ? 'This browser did not accept a notification from a web page.'
        : !permission || !isSecureContext
          ? 'Not available on this page. Browsers only allow notifications over HTTPS or on localhost.'
          : permission === 'denied'
            ? 'Blocked in this browser. Allow notifications in its site settings first.'
            : 'Names and projects can appear on your lock screen. This page has to stay open.',
    );
  }
  function show(next) {
    page = next;
    if (!dialog.open) dialog.showModal();
    paint();
    title.focus({ preventScroll: true });
  }
  function openQueue() {
    show('queue');
  }

  function next() {
    const ids = [...new Set(waiting().map((r) => r.id))];
    if (!ids.length) {
      say(seen() ? 'Nobody needs you right now.' : 'The watcher is offline.');
      return false;
    }
    const at = ids.includes(selected) ? ids.indexOf(selected) : ids.indexOf(visited),
      id = ids[(at + 1) % ids.length];
    const reasons = open.filter((r) => r.id === id && !r.settling).map((r) => kinds[r.kind].text);
    say(`${person(id).name}: ${reasons.join(', ')}`);
    visit(id);
    return true;
  }

  function refresh() {
    open = queue(view);
    const items = waiting(),
      total = seen() ? String(items.length) : '–',
      label = !seen()
        ? 'Needs you: unknown while the watcher is offline'
        : items.length
          ? `Needs you: ${describe(items)}`
          : 'Needs you: nobody';
    setText(count, total);
    if (toolbar.title !== label) {
      toolbar.title = label;
      toolbar.setAttribute('aria-label', label);
    }
    toolbar.dataset.kind = items[0]?.kind ?? 'none';
    const heading = prefs.title && !view.demo && !view.replay ? tabTitle(items, view.now, pageTitle) : pageTitle;
    if (document.title !== heading) document.title = heading;
    watch();
    announce();
    paint();
  }
  function update(next) {
    view = next;
    selected = view.selected ?? null;
    refresh();
  }
  return { update, open: openQueue, next, preferences: () => show('settings') };
}
