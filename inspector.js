import { wardrobe } from './wardrobe.js';
import { providerIcon } from './badges.js';
import { createDispatch } from './dispatch.js';
import { resultLabel } from './activity.js';

const states = {
  reading: 'Reading',
  searching: 'Searching',
  editing: 'Editing',
  running: 'Running a command',
  checking: 'Checking',
  planning: 'Planning',
  delegating: 'Delegating',
  waiting: 'Waiting',
  blocked: 'Needs your input',
  thinking: 'Between events',
  working: 'Working',
  error: 'Tool error',
  finished: 'Finished',
  stopped: 'Stopped',
  quiet: 'Idle',
  offline: 'Offline',
};
const inactive = new Set(['finished', 'stopped', 'quiet', 'offline']);
const urgent = (w) => w.state === 'blocked' || w.state === 'error';

function h(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}
function setText(node, value) {
  if (node.textContent !== value) node.textContent = value;
}
function ago(at, now) {
  const seconds = Math.max(0, Math.floor((now - at) / 1000));
  if (seconds < 5) return 'now';
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}
function setTime(node, at, now) {
  node.hidden = !at;
  if (!at) return;
  const date = new Date(at),
    iso = date.toISOString();
  if (node.dateTime !== iso) {
    node.dateTime = iso;
    node.title = date.toLocaleString();
  }
  setText(node, ago(at, now));
}
const action = (e) => [e.tool, e.intent].filter(Boolean).join(' · ');
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export function createInspector(container, { select, close, customize }) {
  let view = { workers: [], memory: {}, connectedIds: [], selected: null, demo: false, online: false };
  let worker,
    historyKey = '';
  const drafts = new Map();
  const personal = wardrobe(h, customize);
  const local = ['127.0.0.1', 'localhost'].includes(location.hostname);
  const dispatch = createDispatch((id) => {
    if (worker?.id === id) {
      paintControl();
      paintReceipts();
    }
  });
  const names = new Map();
  const label = (w) => (names.get(w.name) > 1 ? `${w.name} · ${w.id.slice(-5)}` : w.name);

  const title = h('h2');
  title.tabIndex = -1;
  const closeButton = h('button', 'ah-close', '×');
  closeButton.type = 'button';
  closeButton.setAttribute('aria-label', 'Close inspector');
  closeButton.onclick = () => close();

  const status = h('strong', 'ah-status'),
    statusTime = h('time');
  const place = h('p', 'ah-muted'),
    now = h('p', 'ah-now');
  const resultText = h('span'),
    resultTime = h('time'),
    result = h('p', 'ah-result', resultText, ' ', resultTime);
  const count = h('strong'),
    reported = h('time'),
    meter = h('meter');
  meter.setAttribute('aria-label', 'Completed checklist items');
  const checklist = h('div', 'ah-checklist', h('span', '', 'Last checklist · ', count), reported, meter);
  checklist.title = 'Items OMP reported done, not an estimate of remaining work';
  const tools = h('ol', 'ah-history ah-open');
  const toolCount = h('h3');
  const running = h('div', '', toolCount, tools);
  let previousTools;
  const parentLinks = h('span', 'ah-links'),
    parentLine = h('p', 'ah-relation', 'Reports to ', parentLinks);
  const childLinks = h('span', 'ah-links'),
    childLine = h('p', 'ah-relation', 'Team ', childLinks);
  const history = h('ol', 'ah-history'),
    historyEmpty = h('p', 'ah-muted', 'No recorded actions yet.');

  const message = h('textarea');
  message.rows = 3;
  message.maxLength = 4000;
  const send = h('button', 'ah-send', 'Assign task');
  send.type = 'submit';
  const delivery = h('select');
  delivery.setAttribute('aria-label', 'Delivery');
  delivery.add(new Option('Next turn', 'assign'));
  delivery.add(new Option('Steer now', 'steer'));
  const help = h('p', 'ah-muted');
  delivery.onchange = () => {
    setText(send, delivery.value === 'assign' ? 'Assign task' : 'Steer now');
    setText(
      help,
      delivery.value === 'assign'
        ? 'Starts now if idle, otherwise after this turn.'
        : 'Sends real input into the current turn.',
    );
  };
  delivery.onchange();
  const form = h('form', 'ah-form', message, h('div', 'ah-actions', delivery, send), help);
  const receipts = h('ol', 'ah-history');
  const access = h('p', 'ah-muted'),
    notice = h('p', 'ah-notice');
  notice.setAttribute('role', 'status');
  const setup = h(
    'details',
    'ah-setup',
    h('summary', '', 'Enable local assignments'),
    h('p', '', 'With the plugin installed, start OMP on a separate local port:'),
    h('code', '', 'AFTER_HOURS_CONTROL=1 OMP_AGENT_SIM_PORT=4320 omp'),
    h(
      'p',
      '',
      'Open http://127.0.0.1:4320/ on this computer. Only opt in on a trusted machine. Assignments can run tools.',
    ),
  );
  const memory = h('p', 'ah-muted');
  const taskDesk = h('div', '', h('h3', '', 'Task desk'), access, form, notice, receipts, setup);
  const detail = h(
    'section',
    'ah-detail',
    h('p', 'ah-state', status, ' ', statusTime),
    place,
    now,
    running,
    result,
    checklist,
    parentLine,
    childLine,
    personal.root,
    taskDesk,
    h('h3', '', 'Recent actions'),
    history,
    historyEmpty,
    memory,
  );

  const crewSummary = h('span', 'ah-muted'),
    crew = h('div', 'ah-crew');
  const crewEmpty = h('p', 'ah-muted');
  const legend = h('p', 'ah-muted ah-legend');
  const body = h(
    'div',
    'ah-body',
    legend,
    detail,
    h('section', '', h('h3', '', 'Crew ', crewSummary), crew, crewEmpty),
  );
  const root = h('aside', 'ah-inspector', h('header', '', title, closeButton), body);
  root.tabIndex = -1;
  root.setAttribute('aria-label', 'Agent inspector');
  container.replaceChildren(root);

  function go(id) {
    select(id);
    body.scrollTop = 0;
    title.focus({ preventScroll: true });
  }
  // Reuse and reorder nodes so a snapshot never replaces the focused link.
  function reconcile(parent, items, create, paint) {
    const focused = parent.contains(document.activeElement) ? document.activeElement : null;
    const existing = new Map([...parent.children].map((node) => [node.dataset.key, node]));
    items.forEach((item, index) => {
      let node = existing.get(item.id);
      existing.delete(item.id);
      if (!node) {
        node = create(item);
        node.dataset.key = item.id;
      }
      if (parent.children[index] !== node) parent.insertBefore(node, parent.children[index] ?? null);
      paint(node, item);
    });
    for (const node of existing.values()) node.remove();
    if (focused && document.activeElement !== focused)
      (focused.isConnected ? focused : title).focus({ preventScroll: true });
  }
  function link(w) {
    const node = h('button', 'ah-link', h('span'), h('small'));
    node.type = 'button';
    node.onclick = () => go(w.id);
    return node;
  }
  function paintName(node, w) {
    const icon = providerIcon(w.provider);
    const name = label(w);
    if (node.textContent === name && node.firstElementChild?.title === icon?.name) return;
    node.textContent = name;
    if (!icon) return;
    const image = h('canvas', 'ah-provider');
    image.width = image.height = 48;
    image.title = icon.name;
    image.setAttribute('role', 'img');
    image.setAttribute('aria-label', icon.name);
    image.getContext('2d').drawImage(icon.canvas, 0, 0, 48, 48);
    node.prepend(image);
  }
  function paintLink(node, w) {
    paintName(node.firstChild, w);
    setText(node.lastChild, `${states[w.state] ?? w.state}${dispatch.canSend(w.id) ? ' · linked' : ''}`);
    node.dataset.state = w.state;
    if (w.id === view.selected) node.setAttribute('aria-current', 'true');
    else node.removeAttribute('aria-current');
  }
  function links(parent, workers) {
    reconcile(parent, workers, link, paintLink);
  }

  function paintCrew() {
    const departments = new Map();
    for (const w of view.workers) {
      if (!departments.has(w.project)) departments.set(w.project, []);
      departments.get(w.project).push(w);
    }
    reconcile(
      crew,
      [...departments].map(([id, workers]) => ({ id, workers })),
      ({ id }) => h('div', 'ah-department', h('h4', '', id), h('div', 'ah-links')),
      (node, { workers }) => {
        const children = new Map(workers.map((w) => [w.id, []]));
        for (const w of workers) children.get(w.parent)?.push(w);
        const ordered = [],
          seen = new Set();
        function add(w, depth) {
          if (seen.has(w.id)) return;
          seen.add(w.id);
          ordered.push({ ...w, depth });
          for (const child of children.get(w.id)) add(child, depth + 1);
        }
        for (const w of workers) if (!children.has(w.parent)) add(w, 0);
        if (ordered.length < workers.length) for (const w of workers) add(w, 0);
        reconcile(node.lastChild, ordered, link, (button, w) => {
          paintLink(button, w);
          button.style.setProperty('--level', Math.min(4, w.depth));
          button.classList.toggle('ah-child', w.depth > 0);
        });
      },
    );
    const attention = view.workers.filter(urgent).length;
    setText(
      crewSummary,
      attention
        ? `${attention} need${attention === 1 ? 's' : ''} attention`
        : `${view.workers.filter((w) => !inactive.has(w.state)).length} active`,
    );
    crewEmpty.hidden = view.workers.length > 0;
    setText(
      crewEmpty,
      view.demo ? 'Between shifts.' : view.online ? 'No agents here right now.' : 'Waiting for the watcher.',
    );
  }
  function paintOpen(calls) {
    running.hidden = !calls?.length;
    if (running.hidden) return;
    if (calls !== previousTools) {
      previousTools = calls;
      setText(toolCount, `Open tools · ${calls.length}`);
      tools.replaceChildren(
        ...calls.map((call) => {
          const time = h('time');
          setTime(time, call.at, view.now);
          const timing = h(
            'small',
            '',
            call.background ? 'Background' : 'Foreground',
            call.at ? ' · started ' : ' · start not recorded',
            time,
          );
          return h('li', '', h('span', 'ah-action', action(call)), timing);
        }),
      );
    }
    for (const time of tools.querySelectorAll('time[datetime]'))
      setText(time, ago(Date.parse(time.dateTime), view.now));
  }
  function paintHistory() {
    const key = JSON.stringify([worker.id, worker.events]);
    if (key !== historyKey) {
      historyKey = key;
      history.replaceChildren(
        ...[...worker.events].reverse().map((event) => {
          const time = h('time');
          setTime(time, event.at, view.now);
          const outcome = h('span', 'ah-outcome', resultLabel(event));
          outcome.dataset.outcome = event.outcome;
          return h(
            'li',
            '',
            h('span', 'ah-action', action(event) || states[event.state] || 'Activity'),
            h('small', '', outcome, ' ', time),
          );
        }),
      );
    }
    for (const time of history.querySelectorAll('time[datetime]'))
      setText(time, ago(Date.parse(time.dateTime), view.now));
    history.hidden = !worker.events.length;
    historyEmpty.hidden = !history.hidden;
  }
  function paintControl() {
    const linked = dispatch.canSend(worker.id);
    taskDesk.hidden = !!view.replay;
    if (view.replay) return;
    form.hidden = !linked && !message.value && !form.contains(document.activeElement);
    send.disabled = !linked || dispatch.pending(worker.id);
    message.setAttribute('aria-label', `Task for ${label(worker)}`);
    message.placeholder = `Brief for ${label(worker)}`;
    access.hidden = linked;
    setText(
      access,
      view.demo
        ? 'Demo only. Assign tasks in a linked local session.'
        : !local
          ? 'Shared view only. Assign tasks in the local office.'
          : !view.online
            ? 'Watcher offline. Your draft stays here.'
            : 'Read-only. This worker is not linked for assignments.',
    );
    setup.hidden = linked || view.demo || !view.online || !local;
  }
  function paintReceipts() {
    const log = dispatch.history(worker.id);
    receipts.hidden = !log.length;
    const status = { sending: 'Sending…', sent: 'Accepted', unconfirmed: 'Unconfirmed', failed: 'Not sent' };
    receipts.replaceChildren(
      ...log.map((entry) => {
        const time = h('time');
        const date = new Date(entry.at);
        time.dateTime = date.toISOString();
        time.textContent = date.toLocaleTimeString();
        const line = h('small', '', `${entry.mode === 'steer' ? 'Steer' : 'Task'} · ${status[entry.status]} `, time);
        const item = h('li', '', line, h('span', 'ah-action', entry.text));
        if (entry.error) item.append(h('small', '', entry.error));
        item.dataset.outcome = entry.status;
        return item;
      }),
    );
    setText(notice, log.length ? status[log[0].status] : '');
  }
  function paintMemory() {
    memory.hidden = view.demo || view.replay;
    if (memory.hidden) return;
    const stats = view.memory[worker.project] ?? {};
    setText(
      memory,
      `Trophy shelf for ${worker.project}: ${plural(stats.completed ?? 0, 'completed session')}, ` +
        `${plural(stats.passed ?? 0, 'confirmed test pass', 'confirmed test passes')}, largest team ${stats.peak ?? 0}. ` +
        `${worker.name} has ${plural(worker.visits, 'recorded visit')}.`,
    );
  }
  function paintWorker() {
    const stale = !view.demo && !view.online;
    paintName(title, worker);
    personal.update(view, worker.role);
    setText(
      status,
      stale || worker.state === 'offline' ? 'Offline, last seen' : worker.approval ? 'Waiting for your approval' :
        worker.absent ? `Last seen · ${states[worker.state]}` : (states[worker.state] ?? worker.state),
    );
    status.dataset.state = stale ? 'offline' : worker.state;
    setTime(statusTime, worker.at, view.now);
    const reads = stale || worker.absent ? [] : worker.oracle ?? [];
    const read = reads.findLast((op) => op.phase === 'running') ?? reads.at(-1);
    const database = read && `Oracle · ${read.path === 'dsn' ? 'DSN' : read.path === 'mcp' ? 'MCP' : 'container'} read · ${read.phase}`;
    setText(place, [`${worker.role} in ${worker.project}`, database].filter(Boolean).join(' · '));
    checklist.hidden = !worker.checklist;
    if (worker.checklist) {
      const { at, done, total } = worker.checklist;
      setText(count, `${done}/${total} done`);
      setTime(reported, at, view.now);
      meter.max = total;
      meter.value = done;
    }

    const doing = action(worker);
    paintOpen(stale ? undefined : worker.openTools);
    now.hidden = !running.hidden || !doing || stale || inactive.has(worker.state) || worker.state === 'thinking';
    setText(now, doing);
    const evidence = worker.events.findLast((e) => e.outcome !== 'start' && e.outcome !== 'input');
    result.hidden = !evidence;
    if (evidence) {
      const what = action(evidence);
      setText(resultText, `Last result: ${resultLabel(evidence)}${what ? ` · ${what}` : ''}`);
      result.dataset.outcome = evidence.outcome;
      setTime(resultTime, evidence.at, view.now);
    }

    links(
      parentLinks,
      view.workers.filter((w) => w.id === worker.parent),
    );
    links(
      childLinks,
      view.workers.filter((w) => w.parent === worker.id),
    );
    parentLine.hidden = !parentLinks.children.length;
    childLine.hidden = !childLinks.children.length;
    paintHistory();
    paintControl();
    paintMemory();
  }
  function update(next) {
    const previous = worker?.id,
      focused = detail.contains(document.activeElement);
    view = next;
    dispatch.sync(view);
    names.clear();
    for (const w of view.workers) names.set(w.name, (names.get(w.name) ?? 0) + 1);
    worker = view.workers.find((w) => w.id === view.selected);
    legend.hidden = !view.team;
    setText(
      legend,
      worker
        ? 'Showing this worker’s lead chain and direct team.'
        : 'Lines join leads to their subagents. Select a worker to trace a branch or assign a task.',
    );
    if (worker?.id !== previous) {
      message.value = drafts.get(worker?.id) ?? '';
      delivery.value = 'assign';
      delivery.onchange();
      body.scrollTop = 0;
      if (worker) paintReceipts();
    }
    detail.hidden = !worker;
    if (worker) paintWorker();
    else title.textContent = view.team ? 'Team map' : 'Crew';
    if (focused && !worker) title.focus({ preventScroll: true });
    paintCrew();
  }

  message.oninput = () => {
    drafts.set(worker.id, message.value);
    setText(notice, '');
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const id = worker.id,
      draft = message.value;
    if (!draft.trim()) return message.focus();
    if (send.disabled) return;
    const result = await dispatch.send(id, draft, delivery.value);
    if (result.ok && !result.pending && drafts.get(id) === draft) {
      drafts.delete(id);
      if (worker?.id === id) message.value = '';
    }
    if (worker?.id === id && result.error) setText(notice, result.error);
  };
  root.onkeydown = (e) => {
    if (e.key === 'Escape' && !e.isComposing) {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.target === message) e.stopPropagation();
  };
  // Double-clicking to select text should not reach the stage's fullscreen shortcut.
  root.ondblclick = (e) => e.stopPropagation();

  update(view);
  return { update };
}
