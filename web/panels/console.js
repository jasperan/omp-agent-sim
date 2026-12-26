// Panels opened from the furniture: the elevator, whiteboard, shelves and trays.
// Briefs live only in this page, and nothing leaves it without a click.
import { hosted } from './scene-link.js';
import { createDispatch } from './dispatch.js';
import { bulletins } from './bulletins.js';

const maxText = 4000;
// Opening a terminal can outlast a message, so allow the server time to answer.
const patience = 20_000;
const unopened = 'No confirmation from the server. The session may or may not have opened, so check before trying again.';
const local = new Set(['localhost', '127.0.0.1']);
const ended = new Set(['finished', 'stopped', 'offline']);
const isLiveSubagent = (w) => !!w.parent && !ended.has(w.state);
const isCurrent = ({ online, demo, replay }) => !!online && !demo && !replay;

export async function openSession(id, request = (...args) => fetch(...args)) {
  let status = 0,
    reply;
  try {
    const response = await request('./launch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-After-Hours': '1' },
      body: JSON.stringify({ id }),
      signal: AbortSignal.timeout(patience),
    });
    status = response.status;
    reply = await response.json();
  } catch {
    if (status >= 400 && status < 500) return { status: 'failed', error: 'The office refused to open a session.' };
    return { status: 'unconfirmed', error: unopened };
  }
  if (reply?.ok === true && typeof reply.session === 'string') return { status: 'opened', session: reply.session };
  if (reply?.ok !== false) return { status: 'unconfirmed', error: unopened };
  return {
    status: status === 504 ? 'unconfirmed' : 'failed',
    error: reply.error || 'The session was not opened.',
  };
}

// A brief can be held for a subagent, but finishing only makes it reviewable.
// status: draft, sending, sent, unconfirmed or failed
// gate:   open (no dependency), waiting, ready or lost
export function createBriefs(onChange, options) {
  const dispatch = createDispatch(() => {}, options);
  const items = []; // Newest first.
  let view = { workers: [], connectedIds: [] },
    serial = 0;

  // Only a finish seen in the live feed counts. An agent that stopped, or left
  // unseen, never releases a brief, and one that resumed work holds it again.
  function check(item) {
    const w = view.workers.find((w) => w.id === item.after);
    if (w?.state === 'finished') {
      item.gate = 'ready';
      item.doneAt = w.at;
    } else if (w) {
      item.gate = w.state === 'stopped' ? 'lost' : 'waiting';
      item.doneAt = undefined;
    } else if (item.gate !== 'ready') item.gate = 'lost';
  }
  const unsent = (item) => item.status === 'draft' || item.status === 'failed';
  const canSend = (item) =>
    unsent(item) &&
    (item.gate === 'open' || item.gate === 'ready') &&
    dispatch.canSend(item.target) &&
    !dispatch.pending(item.target);

  return {
    items,
    canSend,
    linked: (id) => dispatch.canSend(id),
    sync(next) {
      view = next;
      const current = isCurrent(view);
      dispatch.sync({ workers: view.workers, connectedIds: view.connectedIds, online: current, demo: false });
      // Demo, replay and outage snapshots say nothing about a real dependency.
      if (current) for (const item of items) if (item.after && unsent(item)) check(item);
    },
    add({ target, after = '', text: draft }) {
      const text = draft.trim();
      const error = !dispatch.canSend(target)
        ? 'Choose a linked agent.'
        : !text
          ? 'Write a brief first.'
          : text.length > maxText
            ? `Keep briefs under ${maxText} characters.`
            : after && (after === target || !view.workers.some((w) => w.id === after && isLiveSubagent(w)))
              ? 'That subagent is no longer live. Choose another or remove the dependency.'
              : items.some((item) => item.target === target && item.text === text)
                ? 'This brief is already listed for that agent.'
                : undefined;
      if (error) return { ok: false, error };
      const item = { key: ++serial, target, after, text, gate: after ? 'waiting' : 'open', status: 'draft' };
      items.unshift(item);
      return { ok: true, item };
    },
    discard(item) {
      const index = items.indexOf(item);
      if (index < 0 || item.status === 'sending') return false;
      items.splice(index, 1);
      return true;
    },
    async send(item) {
      if (!items.includes(item) || !canSend(item)) return;
      item.status = 'sending';
      item.error = undefined;
      const sent = dispatch.send(item.target, item.text, 'assign');
      onChange();
      await sent;
      const [{ status, error, at }] = dispatch.history(item.target);
      Object.assign(item, { status, error, at });
      onChange();
    },
  };
}

// Confirmed edits still in the feed, by project and then file, newest first.
export function projectFiles(workers) {
  const projects = new Map();
  for (const w of workers) {
    for (const { key, name, at } of w.edits ?? []) {
      if (!projects.has(w.project)) projects.set(w.project, new Map());
      const files = projects.get(w.project);
      if (!files.has(key)) files.set(key, { key, name, at, changes: 0, authors: new Map() });
      const file = files.get(key);
      file.changes++;
      file.at = Math.max(file.at, at);
      const author = file.authors.get(w.id) ?? { id: w.id, changes: 0, at };
      author.changes++;
      author.at = Math.max(author.at, at);
      file.authors.set(w.id, author);
    }
  }
  const recent = (a, b) => b.at - a.at;
  return [...projects]
    .map(([project, files]) => {
      const list = [...files.values()].sort(recent);
      for (const file of list) file.authors = [...file.authors.values()].sort(recent);
      return { project, at: list[0].at, files: list };
    })
    .sort(recent);
}

function h(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}
function setText(node, value) {
  if (node.textContent !== value) node.textContent = value;
}
function button(className, label, click) {
  const node = h('button', className, label);
  node.type = 'button';
  node.onclick = click;
  return node;
}
function clock(at) {
  const date = new Date(at),
    node = h('time', '', date.toLocaleTimeString());
  node.dateTime = date.toISOString();
  node.title = date.toLocaleString();
  return node;
}
function status() {
  const node = h('p', 'ah-notice');
  node.setAttribute('role', 'status');
  return node;
}
const changes = (n) => `${n} ${n === 1 ? 'change' : 'changes'}`;

export function createConsole(root, { select, board, team, close }, options = {}) {
  const { host = globalThis.location?.hostname, request } = options;
  let view = { workers: [], connectedIds: [], demo: false, replay: false, online: false };
  let kind, subject;
  const labels = new Map(); // Kept after an agent leaves, for briefs that name it.
  const name = (id) => labels.get(id) ?? 'Departed agent';
  const project = (id) => view.workers.find((w) => w.id === id)?.project;
  const briefs = createBriefs(paint, { host, ...(request && { request }) });

  const title = h('h2');
  title.id = 'console-title';
  title.tabIndex = -1;
  const header = h('header', '', title);
  if (close) {
    const shut = button('ah-close', '×', () => close());
    shut.setAttribute('aria-label', 'Close panel');
    header.append(shut);
  }
  const access = h('p', 'ah-muted'),
    body = h('div', 'ah-body');
  const aside = h('aside', 'ah-inspector', header, body);
  aside.setAttribute('aria-labelledby', title.id);
  root.replaceChildren(aside);

  // A choice that stops being available stays visible instead of silently
  // turning into another agent, or into no dependency at all.
  function fill(list, first, workers, chosen = list.value) {
    const entries = [['', first], ...workers.map((w) => [w.id, `${name(w.id)} · ${w.project}`])];
    if (chosen && !workers.some((w) => w.id === chosen)) entries.push([chosen, `${name(chosen)} · unavailable`]);
    const key = JSON.stringify(entries);
    if (list.dataset.key !== key) {
      list.dataset.key = key;
      list.replaceChildren(...entries.map(([value, label]) => new Option(label, value)));
    }
    list.value = chosen;
  }
  const linkedWorkers = () => view.workers.filter((w) => briefs.linked(w.id));
  function refusal(verb) {
    if (view.replay) return `Replay is read-only. Go live to ${verb}.`;
    if (view.demo) return hosted ? `This is the public demo. Install After Hours to ${verb}.` : `Demo only. Go live to ${verb}.`;
    if (!local.has(host)) return `Shared view only. Use the local office to ${verb}.`;
    if (!view.online) return `Watcher offline. You can ${verb} once it reconnects.`;
    if (!linkedWorkers().length)
      return `Read-only. No agent here is linked. Select a worker to see how to enable local assignments.`;
  }

  // Elevator
  const origin = h('select'),
    ask = button('ah-send', 'Open new session…', () => confirm(origin.value));
  const question = h('p'),
    launchNotice = status();
  const go = button('ah-send', 'Open session', launch),
    stay = button('', 'Cancel', () => {
      asking = '';
      paint();
      ask.focus();
    });
  const confirmation = h('div', '', question, h('div', 'ah-actions', go, stay));
  confirmation.tabIndex = -1;
  confirmation.setAttribute('role', 'group');
  confirmation.setAttribute('aria-label', 'Confirm new session');
  const elevator = h(
    'div',
    'ah-form',
    h('p', 'ah-muted', 'Starts a separate OMP session in a linked agent’s folder, in a detached tmux terminal. The current session keeps running.'),
    h('label', 'ah-field', 'Folder of ', origin),
    h('div', 'ah-actions', ask),
    confirmation,
    launchNotice,
  );
  let asking = '',
    launching = false;
  origin.onchange = () => {
    asking = '';
    setText(launchNotice, '');
    paint();
  };
  function confirm(id) {
    if (launching || !briefs.linked(id)) return;
    asking = id;
    setText(launchNotice, '');
    paint();
    // Not the button: a second Enter must not count as the confirmation.
    confirmation.focus();
  }
  async function launch() {
    const id = asking;
    if (launching || !id || !briefs.linked(id)) return;
    asking = '';
    launching = true;
    setText(launchNotice, 'Opening…');
    paint();
    title.focus({ preventScroll: true });
    const result = await openSession(id, request);
    launching = false;
    // The server confirms the terminal, not that OMP has finished loading in it.
    setText(
      launchNotice,
      result.status === 'opened'
        ? `Terminal started. Attach with: tmux attach -t ${result.session}`
        : result.error,
    );
    paint();
  }
  function paintLaunch() {
    const workers = linkedWorkers();
    fill(origin, 'Choose an agent', workers);
    if (asking && !briefs.linked(asking)) {
      asking = '';
      setText(launchNotice, 'That agent is no longer linked. Nothing was opened.');
    }
    ask.disabled = launching || !briefs.linked(origin.value);
    origin.disabled = launching;
    ask.parentNode.hidden = !!asking;
    confirmation.hidden = !asking;
    if (asking)
      setText(question, `Open a new OMP session in ${name(asking)}’s ${project(asking)} folder? It can run tools on this computer.`);
  }

  // Whiteboard
  const target = h('select'),
    after = h('select'),
    message = h('textarea');
  message.rows = 4;
  message.maxLength = maxText;
  message.placeholder = 'What needs doing?';
  message.setAttribute('aria-label', 'Brief');
  const review = h('button', 'ah-send', 'Add for review');
  review.type = 'submit';
  const mapButton = button('board-link', 'Show team map', () => team());
  const form = h(
    'form',
    'ah-form',
    h('label', 'ah-field', 'Assign to ', target),
    message,
    h('label', 'ah-field', 'Wait for ', after),
    h('div', 'ah-actions', review),
    h('p', 'ah-muted', 'Adding a brief sends nothing. You send each one yourself, after any subagent it waits for has finished.'),
  );
  const assignNotice = status(),
    cards = h('ol', 'ah-history'),
    held = h('div', '', h('h3', '', 'Briefs on this page'), cards);
  const whiteboard = h(
    'div',
    '',
    form,
    assignNotice,
    held,
    h('div', 'ah-links', button('board-link', 'Read crew checklists', () => board('notes')), mapButton),
  );
  const painters = new Map(); // Brief -> repaint its card
  target.onchange = after.onchange = () => paint();
  message.oninput = () => setText(assignNotice, '');
  form.onsubmit = (e) => {
    e.preventDefault();
    if (review.disabled) return;
    const result = briefs.add({ target: target.value, after: after.value, text: message.value });
    setText(assignNotice, result.ok ? 'Added below. Nothing has been sent.' : result.error);
    if (!result.ok) return;
    message.value = after.value = '';
    cards.prepend(card(result.item));
    paint();
  };
  function remove(item, node) {
    if (!briefs.discard(item)) return false;
    painters.delete(item);
    node.remove();
    return true;
  }
  function card(item) {
    const heading = h('strong'),
      state = h('small'),
      problem = h('small');
    const send = button('ah-send', 'Send now', async () => {
      await briefs.send(item);
      if (document.activeElement === document.body && !aside.closest('[hidden]')) drop.focus();
    });
    const edit = button('', 'Edit', () => {
      if (message.value.trim()) return setText(assignNotice, 'Add or clear the draft above first.');
      if (!remove(item, node)) return;
      message.value = item.text;
      fill(target, '', [], item.target);
      fill(after, '', [], item.after);
      setText(assignNotice, '');
      paint();
      message.focus();
    });
    const drop = button('', 'Cancel', () => {
      const settled = item.status === 'sent' || item.status === 'unconfirmed';
      if (!remove(item, node)) return;
      setText(assignNotice, settled ? '' : 'Cancelled. Nothing was sent.');
      paint();
      title.focus({ preventScroll: true });
    });
    const inspect = button('board-link', '', () => select(item.after));
    const node = h(
      'li',
      '',
      heading,
      state,
      h('span', 'ah-action', item.text),
      problem,
      inspect,
      h('div', 'ah-actions', send, edit, drop),
    );
    let gate = item.gate;
    painters.set(item, () => {
      const settled = item.status === 'sent' || item.status === 'unconfirmed',
        sending = item.status === 'sending',
        dependency = name(item.after);
      setText(heading, `To ${name(item.target)}`);
      node.dataset.outcome = item.status;
      const gates = {
        open: 'Not sent. Review it, then send.',
        waiting: `Waiting for ${dependency} to finish. It will not send itself.`,
        ready: item.doneAt && `${dependency} finished at ${new Date(item.doneAt).toLocaleTimeString()}. Check the result, then review this brief.`,
        lost: `${dependency} stopped or left without a confirmed finish. Edit this brief or cancel it.`,
      };
      setText(
        state,
        {
          sending: 'Sending…',
          sent: item.at && `Accepted · ${new Date(item.at).toLocaleTimeString()}`,
          unconfirmed: 'Unconfirmed. Check the agent before writing this again.',
          failed: `Not sent. ${gates[item.gate]}`,
        }[item.status] ?? gates[item.gate],
      );
      const unlinked = !settled && !sending && !briefs.linked(item.target);
      setText(problem, item.error ?? (unlinked ? 'This agent is not linked right now.' : ''));
      problem.hidden = !problem.textContent;
      setText(inspect, `Inspect ${dependency}`);
      inspect.hidden = settled || !item.after || !view.workers.some((w) => w.id === item.after);
      send.hidden = settled;
      send.disabled = !briefs.canSend(item);
      edit.hidden = drop.hidden = sending;
      if (settled) edit.hidden = true;
      setText(drop, settled ? 'Clear' : 'Cancel');
      if (gate !== item.gate) {
        gate = item.gate;
        if (gate === 'ready') setText(assignNotice, `${dependency} finished. A brief for ${name(item.target)} is ready to review.`);
      }
    });
    return node;
  }
  function paintAssign() {
    fill(target, 'Choose an agent', linkedWorkers());
    const crew = view.workers.filter((w) => isLiveSubagent(w) && w.id !== target.value);
    fill(after, 'Nothing', crew);
    after.disabled = !crew.length && !after.value;
    review.disabled = !briefs.linked(target.value);
    held.hidden = !briefs.items.length;
    mapButton.hidden = !crew.length;
    for (const repaint of painters.values()) repaint();
  }

  // Shelves and desk trays
  const shelf = h('div');
  let signature;
  function paintFiles() {
    const owner = kind === 'tray' ? view.workers.find((w) => w.id === subject) : undefined;
    const projects = projectFiles(kind === 'tray' ? (owner ? [owner] : []) : view.workers);
    const shared = bulletins(view.workers).shared.some((file) => kind === 'files' || file.authors.has(subject));
    const next = JSON.stringify([kind, subject, !!owner, shared, projects, projects.map((p) => p.files.map((f) => f.authors.map((a) => name(a.id))))]);
    if (next === signature) return;
    signature = next;
    const focused = shelf.contains(document.activeElement) ? document.activeElement.dataset.focus : undefined;
    const link = (id, key) => {
      const node = button('board-link', name(id), () => select(id));
      node.dataset.focus = key;
      return node;
    };
    const nodes = [];
    if (kind === 'tray' && !owner) nodes.push(h('p', 'ah-muted', 'This worker has left the office.'));
    else if (!projects.length) nodes.push(h('p', 'ah-muted', 'No recent confirmed edits.'));
    else nodes.push(h('p', 'ah-muted', 'Recent confirmed edits. Diffs and file contents are not recorded here.'));
    if (owner && !projects.length) nodes.push(link(owner.id, 'owner'));
    for (const { project, files } of projects) {
      nodes.push(h('h3', '', project));
      const list = h('ol', 'ah-history');
      for (const file of files) {
        const item = h(
          'li',
          '',
          h('strong', '', file.name ?? `File · ${file.key.slice(0, 5)}`),
          h('small', '', changes(file.changes)),
        );
        for (const { id, changes: n, at } of file.authors)
          item.append(h('div', 'board-line', link(id, `${file.key}:${id}`), h('small', '', changes(n)), clock(at)));
        list.append(item);
      }
      nodes.push(list);
    }
    if (shared) {
      const compare = button('board-link', 'Compare files with several editors', () => board('files'));
      compare.dataset.focus = 'compare';
      nodes.push(compare);
    }
    shelf.replaceChildren(...nodes);
    if (focused)
      ([...shelf.querySelectorAll('button')].find((node) => node.dataset.focus === focused) ?? title).focus({
        preventScroll: true,
      });
  }

  const panels = {
    launch: { title: () => 'New session', node: elevator, paint: paintLaunch, verb: 'open a session' },
    assign: { title: () => 'Assign work', node: whiteboard, paint: paintAssign, verb: 'send briefs' },
    files: { title: () => 'Project files', node: shelf, paint: paintFiles },
    tray: { title: () => `${name(subject)}’s tray`, node: shelf, paint: paintFiles },
  };
  function paint() {
    if (!kind) return;
    const panel = panels[kind];
    setText(title, panel.title());
    panel.paint();
    let reason;
    if (panel.verb) {
      reason = refusal(panel.verb);
      // An outage or a lost link keeps drafts and results in sight.
      panel.node.hidden = view.demo || view.replay || !local.has(host);
      if (kind === 'assign' && panel.node.hidden && briefs.items.length) reason += ' Your unsent briefs stay on this page.';
    } else if (!view.online && !view.demo && !view.replay) reason = 'Watcher offline. Showing the last known edits.';
    access.hidden = !reason;
    setText(access, reason ?? '');
  }

  aside.onkeydown = (e) => {
    if (e.key !== 'Escape') {
      if (e.target === message) e.stopPropagation();
    } else if (e.isComposing) e.stopPropagation();
    else if (kind === 'launch' && asking) {
      e.preventDefault();
      e.stopPropagation();
      stay.click();
    } else if (close) {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };
  // Double-clicking to select text should not reach the stage's fullscreen shortcut.
  aside.ondblclick = (e) => e.stopPropagation();

  return {
    // Unhide root first, so the heading can take focus.
    open(next, id = '') {
      kind = next;
      subject = id;
      asking = '';
      if (kind === 'launch' && !launching && briefs.linked(id)) {
        fill(origin, 'Choose an agent', linkedWorkers(), id);
        setText(launchNotice, '');
      }
      if (kind === 'assign' && briefs.linked(id) && (!target.value || !message.value.trim()))
        fill(target, 'Choose an agent', linkedWorkers(), id);
      body.replaceChildren(access, panels[kind].node);
      body.scrollTop = 0;
      paint();
      title.focus({ preventScroll: true });
    },
    update(next) {
      view = next;
      const counts = new Map();
      for (const w of view.workers) counts.set(w.name, (counts.get(w.name) ?? 0) + 1);
      for (const w of view.workers) labels.set(w.id, counts.get(w.name) > 1 ? `${w.name} · ${w.id.slice(-5)}` : w.name);
      // Held briefs follow their dependency even while the panel is closed.
      briefs.sync(view);
      if (!aside.closest('[hidden]')) paint();
    },
  };
}
