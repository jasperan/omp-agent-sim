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
  thinking: 'Thinking',
  working: 'Working',
  error: 'Tool error',
  finished: 'Finished',
  stopped: 'Stopped',
  quiet: 'No recent activity',
  offline: 'Offline',
};
const outcomes = {
  start: 'Started',
  ok: 'Completed',
  failed: 'Failed',
  'tests-passed': 'Tests passed',
  finished: 'Session finished',
  stopped: 'Stopped',
  input: 'Asked for input',
  unknown: 'No result recorded',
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

export function createInspector(container, { select, close }) {
  let view = { workers: [], memory: {}, connectedIds: [], selected: null, demo: false, online: false };
  let worker,
    historyKey = '';
  const drafts = new Map(),
    notices = new Map(),
    pending = new Set();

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
  const parentLinks = h('span', 'ah-links'),
    parentLine = h('p', 'ah-relation', 'Reports to ', parentLinks);
  const childLinks = h('span', 'ah-links'),
    childLine = h('p', 'ah-relation', 'Team ', childLinks);
  const history = h('ol', 'ah-history'),
    historyEmpty = h('p', 'ah-muted', 'No recorded actions yet.');

  const message = h('textarea');
  message.rows = 3;
  message.maxLength = 4000;
  const steer = h('button', 'ah-send', 'Steer now'),
    follow = h('button', 'ah-send', 'Follow up');
  steer.type = follow.type = 'submit';
  steer.value = 'steer';
  follow.value = 'followUp';
  steer.title = 'Send into the current turn';
  follow.title = 'Send after the current turn';
  const form = h('form', 'ah-form', message, h('div', 'ah-actions', steer, follow));
  const access = h('p', 'ah-muted'),
    notice = h('p', 'ah-notice');
  notice.setAttribute('role', 'status');
  const setup = h(
    'details',
    'ah-setup',
    h('summary', '', 'Enable steering'),
    h('p', '', 'Run the office with control enabled:'),
    h('code', '', 'AFTER_HOURS_CONTROL=1 node server.mjs'),
    h('p', '', 'Start the OMP session with the extension:'),
    h('code', '', 'omp -e /absolute/path/after-hours-extension.mjs'),
  );
  const memory = h('p', 'ah-muted');
  const detail = h(
    'section',
    'ah-detail',
    h('p', 'ah-state', status, ' ', statusTime),
    place,
    now,
    result,
    parentLine,
    childLine,
    h('h3', '', 'Recent actions'),
    history,
    historyEmpty,
    h('h3', '', 'Message'),
    access,
    form,
    notice,
    setup,
    memory,
  );

  const crewSummary = h('span', 'ah-muted'),
    crew = h('div', 'ah-crew');
  const crewEmpty = h('p', 'ah-muted');
  const body = h('div', 'ah-body', detail, h('section', '', h('h3', '', 'Crew ', crewSummary), crew, crewEmpty));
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
  function paintLink(node, w) {
    setText(node.firstChild, w.name);
    setText(node.lastChild, states[w.state] ?? w.state);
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
      (node, { workers }) => links(node.lastChild, workers),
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
  function paintHistory() {
    const key = JSON.stringify([worker.id, worker.events]);
    if (key !== historyKey) {
      historyKey = key;
      history.replaceChildren(
        ...[...worker.events].reverse().map((event) => {
          const time = h('time');
          setTime(time, event.at, view.now);
          const outcome = h('span', 'ah-outcome', outcomes[event.outcome] ?? outcomes.unknown);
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
    const linked = !view.demo && view.online && view.connectedIds.includes(worker.id);
    // Losing the connection must not remove a message the user is writing.
    form.hidden = !linked && !message.value && !form.contains(document.activeElement);
    const busy = pending.has(worker.id);
    for (const button of [steer, follow]) button.setAttribute('aria-disabled', !linked || busy);
    message.setAttribute('aria-label', `Message to ${worker.name}`);
    message.placeholder = `Message ${worker.name}`;
    access.hidden = linked;
    setText(
      access,
      view.demo
        ? 'Demo agents cannot receive messages.'
        : view.online
          ? 'Read-only. This session is not connected for steering.'
          : 'The watcher is offline. Messages cannot be sent.',
    );
    setup.hidden = linked || view.demo || !view.online;
    const current = notices.get(worker.id);
    setText(notice, current?.text ?? '');
    notice.dataset.kind = current?.kind ?? '';
  }
  function paintMemory() {
    memory.hidden = view.demo;
    if (view.demo) return;
    const stats = view.memory[worker.project] ?? {},
      visits = stats.visits ?? {};
    const own = Object.hasOwn(visits, worker.name) ? visits[worker.name] : 0;
    setText(
      memory,
      `Trophy shelf for ${worker.project}: ${plural(stats.completed ?? 0, 'completed session')}, ` +
        `${plural(stats.passed ?? 0, 'confirmed test pass', 'confirmed test passes')}, largest team ${stats.peak ?? 0}. ` +
        `${worker.name} has ${plural(own, 'recorded visit')}.`,
    );
  }
  function paintWorker() {
    const stale = !view.demo && !view.online;
    setText(title, worker.name);
    setText(
      status,
      stale || worker.state === 'offline' ? 'Offline, last seen' : (states[worker.state] ?? worker.state),
    );
    status.dataset.state = stale ? 'offline' : worker.state;
    setTime(statusTime, worker.at, view.now);
    setText(place, `${worker.role} in ${worker.project}`);

    const doing = action(worker);
    now.hidden = !doing || stale || inactive.has(worker.state) || worker.state === 'thinking';
    setText(now, doing);
    const evidence = worker.events.findLast((e) => e.outcome !== 'start' && e.outcome !== 'unknown');
    result.hidden = !evidence;
    if (evidence) {
      const what = action(evidence);
      setText(resultText, `Last result: ${outcomes[evidence.outcome]}${what ? ` · ${what}` : ''}`);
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
    worker = view.workers.find((w) => w.id === view.selected);
    if (worker?.id !== previous) message.value = drafts.get(worker?.id) ?? '';
    detail.hidden = !worker;
    if (worker) paintWorker();
    else setText(title, 'Crew');
    if (focused && !worker) title.focus({ preventScroll: true });
    paintCrew();
  }

  message.oninput = () => {
    drafts.set(worker.id, message.value);
    if (!pending.has(worker.id) && notices.delete(worker.id)) paintControl();
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const { id, name } = worker,
      draft = message.value,
      text = draft.trim(),
      mode = e.submitter?.value ?? 'steer';
    if (pending.has(id) || view.demo || !view.online || !view.connectedIds.includes(id)) return;
    if (!text) {
      message.focus();
      return;
    }
    pending.add(id);
    notices.set(id, { kind: 'pending', text: `Sending to ${name}…` });
    paintControl();
    let reply;
    try {
      const response = await fetch('./steer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-After-Hours': '1' },
        body: JSON.stringify({ id, text, mode }),
      });
      reply = await response.json();
    } catch {
      reply = { ok: false, error: 'No confirmation from the server. The message may or may not have arrived.' };
    }
    pending.delete(id);
    if (reply.ok) {
      notices.set(
        id,
        reply.pending
          ? { kind: 'pending', text: 'Submitted · acceptance not confirmed' }
          : { kind: 'ok', text: mode === 'steer' ? `Sent to ${name}.` : `Follow-up queued for ${name}.` },
      );
      if (drafts.get(id) === draft) {
        drafts.delete(id);
        if (worker?.id === id) message.value = '';
      }
    } else notices.set(id, { kind: 'error', text: reply.error || 'The message was not accepted.' });
    if (worker?.id === id) paintControl();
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
