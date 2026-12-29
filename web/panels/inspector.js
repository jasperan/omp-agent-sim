import { wardrobe } from '../crew/wardrobe.js';
import { categorySuffix } from '../categories.js';
import { providerIcon } from '../crew/badges.js';
import { createDispatch } from './dispatch.js';
import { duration, resultLabel, stamp } from '../crew/activity.js';
import { emblem } from '../scene/emblems.js';
import { paintSignal, signal, signalNames } from '../scene/signage.js';
import { pose, snapshot } from './whiteboard.js';
import { button, elapsed, h, isLong, kinds, mark, queue, reconcile, setText } from './attention.js';
import { createPortrait, matches, recentFiles, timeline } from './crew-file.js';
import { callName, isRead } from '../scene/server-room.js';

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
const shortHistory = 5,
  shownFiles = 6,
  shownStamps = 5,
  reportPage = 50, // Rows the server sends at a time.
  reportPatience = 30_000;
const reportTime = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  }),
  reportWindow = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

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
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

export function createInspector(
  container,
  { select, close, customize, follow, terminal, changes, scrapbook, replayWorker, handover, spotlight },
) {
  let view = { workers: [], memory: {}, connectedIds: [], selected: null, demo: false, online: false };
  let worker,
    present = [],
    needs = new Map(), // Worker id -> their open requests.
    historyKey = '',
    wholeHistory = false,
    report; // The open activity report: { id, offset, data, failed, request }.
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
  const closeButton = button('×', 'ah-close', () => close());
  closeButton.setAttribute('aria-label', 'Close inspector');

  // Who this is.
  const photo = h('canvas', 'ah-portrait'),
    portrait = createPortrait(photo);
  photo.setAttribute('role', 'img');
  const place = h('p', 'ah-place'),
    model = h('p', 'ah-muted'),
    status = h('strong', 'ah-status'),
    statusTime = h('time'),
    linkState = h('p', 'ah-control');
  const card = h(
    'div',
    'ah-card',
    photo,
    h('div', '', place, model, h('p', 'ah-state', status, ' ', statusTime), linkState),
  );

  // What can be done from here.
  const act = (text, run) => button(text, '', () => run(worker.id));
  const followButton = act('Follow', follow),
    terminalButton = act('Terminal', terminal),
    taskButton = button('Task', '', () => {
      taskDesk.scrollIntoView({ block: 'nearest' });
      (form.hidden ? setup.firstElementChild : message).focus();
    }),
    changesButton = act('Changes', changes),
    replayButton = button('Replay', '', () => replayWorker(leadOf(worker).id)),
    scrapbookButton = act('Scrapbook', scrapbook),
    reportButton = button('Activity report', 'ah-report-open', openReport),
    // Both answer in words, shown under the buttons until someone else is opened.
    spotlightButton = act('Waits', (id) => answer(id, spotlight(id))),
    handoverButton = act('Copy handover', (id) => answer(id, handover(id))),
    answered = h('p', 'ah-notice');
  spotlightButton.title = 'Light up who this agent waits for, and who waits for them';
  handoverButton.title = 'Copy what this page recorded about this agent. Nothing is sent anywhere.';
  handoverButton.className = 'ah-handover';
  answered.setAttribute('role', 'status');
  async function answer(id, reply) {
    const text = await reply;
    if (worker?.id === id) setText(answered, text);
  }
  const actions = h(
    'div',
    'ah-tools',
    followButton,
    terminalButton,
    taskButton,
    changesButton,
    replayButton,
    scrapbookButton,
    spotlightButton,
    handoverButton,
    reportButton,
  );
  // What this page cannot do for this worker is kept out of the way, together with why.
  const linkable = [terminalButton, taskButton, changesButton, replayButton],
    lockedTools = h('div', 'ah-tools'),
    lockedReason = h('p', 'ah-muted'),
    locked = h('details', 'ah-locked', h('summary', '', 'Needs a linked session'), lockedReason, lockedTools);
  function sortTools() {
    for (const node of linkable) {
      const home = node.disabled ? lockedTools : actions;
      if (node.parentElement === home) continue;
      const after = linkable.slice(linkable.indexOf(node) + 1).find((other) => other.parentElement === home);
      home.insertBefore(node, after ?? (node.disabled ? null : scrapbookButton));
    }
    locked.hidden = !linkable.some((node) => node.disabled && !node.hidden);
  }
  actions.setAttribute('role', 'group');
  actions.setAttribute('aria-label', 'Agent actions');

  // What they need and do.
  const needRows = h('ol', 'ah-needs'),
    needHelp = h('p', 'ah-muted'),
    need = h('div', 'ah-need', needRows, needHelp);
  const now = h('p', 'ah-now'),
    tools = h('ol', 'ah-history ah-open'),
    longHelp = h('p', 'ah-muted', 'Elapsed time only. A long call is not necessarily stuck.');
  const count = h('strong'),
    reported = h('time'),
    meter = h('meter');
  meter.setAttribute('aria-label', 'Completed checklist items');
  const checklist = h('div', 'ah-checklist', h('span', '', 'Checklist · ', count), reported, meter);
  checklist.title = 'Items OMP reported done, not an estimate of remaining work';

  // Who and what they are connected to.
  function relation(text) {
    const links = h('span', 'ah-links');
    return { links, line: h('p', 'ah-relation', h('span', '', text), links) };
  }
  const parent = relation('Reports to'),
    team = relation('Team'),
    awaited = relation('Waiting for'),
    friends = relation('Often works with'),
    teamLabel = team.line.firstChild;
  // Waits are recorded by the session, not assumed from who reports to whom.
  teamLabel.title = awaited.line.title = 'Waits are the ones the session recorded';
  const files = h('ol', 'ah-files'),
    filesHelp = h('p', 'ah-muted'),
    filesBox = h('div', '', h('h3', '', 'Recent files'), files, filesHelp);
  const strip = h('ol', 'ah-strip');
  strip.setAttribute('aria-hidden', 'true');
  const history = h('ol', 'ah-history ah-timeline'),
    historyEmpty = h('p', 'ah-muted', 'No recorded actions yet.'),
    moreHistory = button('', 'ah-more', () => {
      wholeHistory = !wholeHistory;
      paintHistory();
    });

  // Saved tool activity, only read when someone asks for it.
  const reportTitle = h('h3', '', 'Activity report'),
    reportRefresh = button('Refresh', '', () => loadReport(report.offset)),
    reportClose = button('Close', '', () => {
      closeReport();
      paintReport();
      reportButton.focus();
    }),
    reportStatus = h('p', 'ah-notice'),
    reportTotals = h('dl', 'ah-facts'),
    reportNote = h('p', 'ah-muted'),
    reportRows = h('ol', 'ah-history ah-timeline'),
    reportRange = h('p', 'ah-muted'),
    newer = button('Newer', '', () => loadReport(Math.max(0, report.offset - reportPage))),
    older = button('Older', '', () => loadReport(report.offset + reportPage)),
    pager = h('div', 'ah-report-pages', newer, reportRange, older),
    reportResult = h('div', '', reportTotals, reportNote, reportRows, pager),
    reportBox = h(
      'section',
      'ah-report',
      h('div', 'ah-report-head', reportTitle, reportRefresh, reportClose),
      reportStatus,
      reportResult,
    );
  reportTitle.id = 'ah-report-title';
  reportTitle.tabIndex = -1;
  reportBox.setAttribute('aria-labelledby', reportTitle.id);
  reportStatus.setAttribute('role', 'status');
  reportClose.setAttribute('aria-label', 'Close activity report');
  reportRefresh.setAttribute('aria-label', 'Refresh activity report');
  newer.setAttribute('aria-label', 'Newer actions');
  older.setAttribute('aria-label', 'Older actions');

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
  access.id = 'ah-access';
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

  const facts = h('dl', 'ah-facts'),
    technical = h('details', 'ah-technical', h('summary', '', 'Technical details'), facts, memory);
  const fact = new Map();
  function setFact(name, value) {
    let row = fact.get(name);
    if (!row) {
      row = h('div', '', h('dt', '', name), h('dd'));
      fact.set(name, row);
      facts.append(row);
    }
    row.hidden = !value;
    if (value) setText(row.lastChild, value);
  }

  const detail = h(
    'section',
    'ah-detail',
    card,
    actions,
    locked,
    answered,
    need,
    h('h3', '', 'Current activity'),
    now,
    tools,
    longHelp,
    checklist,
    parent.line,
    team.line,
    awaited.line,
    friends.line,
    filesBox,
    h('h3', '', 'Recent activity'),
    strip,
    history,
    moreHistory,
    historyEmpty,
    reportBox,
    taskDesk,
    personal.root,
    technical,
  );

  const crewLabel = h('span', '', 'Crew '),
    crewSummary = h('span', 'ah-muted'),
    crew = h('div', 'ah-crew');
  const crewEmpty = h('p', 'ah-muted');
  const search = h('input', 'ah-search');
  search.type = 'search';
  search.placeholder = 'Name, project, role or model';
  search.title = 'Search the crew (/)';
  search.setAttribute('aria-label', 'Search the crew by name, project, role or model');
  const legend = h('p', 'ah-muted ah-legend');
  const body = h(
    'div',
    'ah-body',
    legend,
    detail,
    h('section', '', h('h3', '', crewLabel, crewSummary), search, crew, crewEmpty),
  );
  const root = h('aside', 'ah-inspector ah-crew-file', h('header', '', title, closeButton), body);
  root.tabIndex = -1;
  root.setAttribute('aria-label', 'Agent inspector');
  container.replaceChildren(root);

  function go(id) {
    select(id);
    body.scrollTop = 0;
    title.focus({ preventScroll: true });
  }
  // Only main sessions have recordings, which include their subagents.
  function leadOf(w) {
    const seen = new Set();
    while (!seen.has(w.id)) {
      seen.add(w.id);
      w = view.workers.find((other) => other.id === w.parent) ?? w;
    }
    return w;
  }

  function link(w) {
    const node = button('', 'ah-link', () => go(w.id)),
      name = h('span', 'ah-name'),
      icon = h('canvas', 'ah-mark'),
      state = h('small');
    node.parts = { name, icon, state };
    node.append(name, h('span', 'ah-doing', icon, state));
    return node;
  }
  // In the crew list everybody also has a face, their rank and their last few actions.
  function crewRow(w) {
    const node = link(w),
      face = snapshot(),
      boss = h('strong', 'ah-boss', 'Boss'),
      signalMark = h('canvas', 'ah-signal'),
      tape = h('span', 'ah-tape');
    signalMark.setAttribute('aria-hidden', 'true');
    tape.setAttribute('aria-hidden', 'true');
    node.prepend(face);
    node.parts.name.after(boss);
    node.parts.icon.before(signalMark);
    node.append(tape);
    Object.assign(node.parts, { face, boss, signalMark, tape });
    return node;
  }
  function paintRow(node, w) {
    const { face, boss, signalMark, tape, icon } = node.parts,
      stale = !view.demo && !view.online,
      kind = stale ? 'offline' : signal(w),
      events = w.events.slice(-shownStamps);
    paintLink(node, w);
    pose(face, view.actors?.find((a) => a.id === w.id), w.name);
    paintSignal(signalMark, kind);
    node.dataset.signal = kind;
    signalMark.title = signalNames[kind];
    // The sharper mark of an open request says it already.
    signalMark.hidden = !icon.hidden;
    boss.hidden = w.role !== 'lead';
    while (tape.children.length > events.length) tape.firstChild.remove();
    events.forEach((event, i) => stamp(tape.children[i] ?? tape.appendChild(h('canvas')), event));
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
  const whereabouts = (w) => view.home.has(w.id) ? 'At home' : (states[w.state] ?? w.state);
  function paintLink(node, w) {
    const { name, icon, state } = node.parts,
      open = needs.get(w.id) ?? [];
    paintName(name, w);
    mark(icon, open[0]?.kind);
    const what = open.length
      ? open.map((r) => kinds[r.kind].label).join(' and ') + (open[0].at ? ` · ${elapsed(view.now - open[0].at)}` : '')
      : whereabouts(w);
    setText(state, `${what}${dispatch.canSend(w.id) ? ' · linked' : ''}`);
    node.dataset.state = w.state;
    node.dataset.need = open[0]?.kind ?? '';
    node.toggleAttribute('data-awaited', w.awaited === true);
    if (w.id === view.selected) node.setAttribute('aria-current', 'true');
    else node.removeAttribute('aria-current');
  }
  function paintLinks({ links, line }, workers) {
    reconcile(links, workers, link, paintLink, title);
    line.hidden = !workers.length;
  }

  function paintCrew() {
    const query = search.value.trim(),
      shown = present.filter((w) =>
        matches(
          w,
          query,
          [
            whereabouts(w),
            w.role === 'lead' && 'Boss',
            ...(needs.get(w.id) ?? []).map((r) => kinds[r.kind].label),
          ]
            .filter(Boolean)
            .join(' '),
        ),
      );
    const departments = new Map();
    for (const w of shown) {
      if (!departments.has(w.project)) departments.set(w.project, []);
      departments.get(w.project).push(w);
    }
    reconcile(
      crew,
      [...departments].map(([id, workers]) => ({ id, workers })),
      ({ id }) =>
        h(
          'div',
          'ah-department',
          h('h4', '', emblem(id), id),
          h('div', 'ah-links'),
        ),
      (node, { workers }) => {
        const children = new Map(workers.map((w) => [w.id, []]));
        for (const w of workers) children.get(w.parent)?.push(w);
        const ordered = [],
          seen = new Set();
        function add(w, depth, session) {
          if (seen.has(w.id)) return;
          seen.add(w.id);
          const divided = ordered.length > 0 && ordered.at(-1).session !== session;
          ordered.push({ ...w, depth, session, divided });
          for (const child of children.get(w.id)) add(child, depth + 1, session);
        }
        // A search can hide the lead, so its team is kept together by session.
        const sessions = Map.groupBy(
          workers.filter((w) => !children.has(w.parent)),
          (w) => leadOf(w).id,
        );
        for (const [session, members] of sessions) for (const w of members) add(w, 0, session);
        if (ordered.length < workers.length) for (const w of workers) add(w, 0, leadOf(w).id);
        reconcile(
          node.lastChild,
          ordered,
          crewRow,
          (row, w) => {
            paintRow(row, w);
            row.style.setProperty('--level', Math.min(4, w.depth));
            row.classList.toggle('ah-child', w.depth > 0);
            row.classList.toggle('ah-session', w.divided);
          },
          title,
        );
      },
      title,
    );
    const waiting = new Set();
    for (const [id, open] of needs) if (open.some((r) => !r.settling)) waiting.add(id);
    // Search results are worth reading out; who is active changes all the time.
    crewSummary.setAttribute('aria-live', query ? 'polite' : 'off');
    setText(
      crewSummary,
      query
        ? `${shown.length} of ${present.length}`
        : waiting.size
          ? `${waiting.size} need${waiting.size === 1 ? 's' : ''} you`
          : `${present.filter((w) => !inactive.has(w.state)).length} active`,
    );
    search.hidden = !present.length;
    crewEmpty.hidden = shown.length > 0;
    setText(
      crewEmpty,
      query && present.length
        ? `Nobody matches “${query}”.`
        : view.demo
          ? 'Between shifts.'
          : view.online
            ? 'No agents here right now.'
            : 'Waiting for the watcher.',
    );
  }

  function paintNeeds(open) {
    need.hidden = !open.length;
    reconcile(
      needRows,
      open,
      (r) => {
        const icon = h('canvas', 'ah-mark');
        mark(icon, r.kind);
        const row = h('li', '', icon, h('strong', '', kinds[r.kind].text), h('time'), h('span'));
        row.dataset.need = r.kind;
        return row;
      },
      (row, r) => {
        setText(row.children[2], r.at ? elapsed(view.now - r.at) : 'Start not recorded');
        setText(row.lastChild, r.settling ? 'Just failed, may still react' : r.about);
      },
      title,
    );
    const answerable = open.some((r) => r.kind !== 'failure') && !view.replay && !view.demo;
    needHelp.hidden = !answerable;
    setText(
      needHelp,
      terminalButton.disabled ? 'Answer in its OMP session.' : 'Answer in its OMP session. Terminal takes you there.',
    );
  }
  function paintOpen(calls = []) {
    tools.hidden = !calls.length;
    const seen = new Map();
    let long = false;
    const rows = calls.map((call) => {
      // Two calls of a tool can start in the same millisecond.
      const id = `${call.tool}:${call.at ?? ''}:${call.background}`,
        n = seen.get(id) ?? 0;
      seen.set(id, n + 1);
      return { ...call, key: `${id}:${n}` };
    });
    reconcile(
      tools,
      rows,
      () => h('li', '', h('span', 'ah-action'), h('small')),
      (row, call) => {
        setText(row.firstChild, action(call));
        const slow = isLong(call, view.now) && !worker.approval;
        long ||= slow;
        row.classList.toggle('ah-long', slow);
        const time = call.at ? `Open for ${elapsed(view.now - call.at)}` : 'Start not recorded';
        setText(row.lastChild, call.background ? `${time} · in the background` : time);
      },
      title,
    );
    longHelp.hidden = !long;
  }
  function paintFiles() {
    const all = recentFiles(worker.edits);
    filesBox.hidden = !all.length;
    if (filesBox.hidden) return;
    reconcile(
      files,
      all.slice(0, shownFiles),
      () => h('li', '', h('span', 'ah-action'), h('small', '', h('span'), h('time')), h('p', 'ah-relation', h('span', '', 'Also edited by'), h('span', 'ah-links'))),
      (row, file) => {
        const [name, info, shared] = row.children;
        setText(name, file.name ?? `File ${file.key.slice(0, 5)}`);
        setText(info.firstChild, file.times > 1 ? `${file.times} edits · ` : '');
        setTime(info.lastChild, file.at, view.now);
        const others = view.workers.filter((w) => w.id !== worker.id && w.edits?.some((e) => e.key === file.key));
        paintLinks({ links: shared.lastChild, line: shared }, others);
      },
      title,
    );
    const nameless = all.some((file) => !file.name),
      rest = all.length - shownFiles;
    filesHelp.hidden = !nameless && rest <= 0;
    setText(
      filesHelp,
      [rest > 0 && `${plural(rest, 'more file')}.`, nameless && 'File names are only shown on the local page.']
        .filter(Boolean)
        .join(' '),
    );
  }
  function paintHistory() {
    const key = JSON.stringify([worker.id, wholeHistory, worker.events]);
    if (key !== historyKey) {
      historyKey = key;
      const rows = timeline(worker.events);
      strip.replaceChildren(
        ...rows.toReversed().map((event) => {
          const dot = h('li');
          dot.dataset.outcome = event.outcome;
          dot.title = [action(event), resultLabel(event)].filter(Boolean).join(' · ');
          return dot;
        }),
      );
      history.replaceChildren(
        ...rows.slice(0, wholeHistory ? rows.length : shortHistory).map((event) => {
          const time = h('time');
          setTime(time, event.at, view.now);
          const outcome = h('span', 'ah-outcome', resultLabel(event));
          outcome.dataset.outcome = event.outcome;
          const row = h(
            'li',
            '',
            h('span', 'ah-action', action(event) || states[event.state] || 'Activity'),
            h('small', '', outcome, ' · ', time),
          );
          row.dataset.outcome = event.outcome;
          return row;
        }),
      );
      moreHistory.hidden = rows.length <= shortHistory;
      moreHistory.setAttribute('aria-expanded', wholeHistory);
      setText(moreHistory, wholeHistory ? 'Show less' : `Show all ${rows.length}`);
    }
    for (const time of history.querySelectorAll('time[datetime]'))
      setText(time, ago(Date.parse(time.dateTime), view.now));
    strip.hidden = history.hidden = !worker.events.length;
    historyEmpty.hidden = !history.hidden;
  }

  const reportable = () => local && !view.demo && !view.replay &&
    (view.reports === true || (Array.isArray(view.reports) && view.reports.includes(worker?.id)));
  function openReport() {
    if (!report) {
      report = { id: worker.id, offset: 0 };
      loadReport(0);
    }
    reportBox.scrollIntoView({ block: 'start' });
    reportTitle.focus({ preventScroll: true });
  }
  function closeReport() {
    report?.request?.abort();
    report = undefined;
    reportTotals.replaceChildren();
    reportRows.replaceChildren();
  }
  async function loadReport(offset) {
    const current = report;
    if (current.request || !reportable() || !view.online) return;
    const request = (current.request = new AbortController());
    paintReport();
    let data;
    try {
      const response = await fetch(`./activity-report?id=${current.id}&offset=${offset}`, {
        cache: 'no-store',
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(reportPatience)]),
      });
      if (response.ok) data = await response.json();
    } catch {
      // Without data the report says that it could not be loaded.
    }
    // It was closed, or someone else was selected, in the meantime.
    if (report !== current) return;
    current.request = undefined;
    current.failed = !data;
    const turned = pager.contains(document.activeElement);
    if (data) {
      // Older rows can expire between two pages.
      if (offset && !data.rows.length) {
        const last = Math.max(0, Math.floor((data.total - 1) / reportPage) * reportPage);
        if (last < offset) return loadReport(last);
      }
      current.offset = offset;
      current.data = data;
      fillReport(data);
    }
    paintReport();
    // The new rows, or why there are none, start at the top.
    if (turned) reportTitle.focus();
  }
  function fillReport({ total, failed, input, output, elapsedMs, firstAt, lastAt, retentionDays, rows }) {
    if (!total) return;
    const totals = [
      ['Actions', total.toLocaleString()],
      ['Failed', failed.toLocaleString()],
      ['Output tokens', output.toLocaleString()],
      ['Input tokens', input.toLocaleString()],
      ['Tool time', elapsedMs < 60_000 ? duration(elapsedMs) : elapsed(elapsedMs)],
      ['Period', reportWindow.formatRange(firstAt, lastAt)],
    ];
    reportTotals.replaceChildren(...totals.map(([name, value]) => h('div', '', h('dt', '', name), h('dd', '', value))));
    setText(
      reportNote,
      'Totals add up recorded values only. Tool time counts overlapping calls separately. ' +
        `“est.” marks tokens counted with o200k_base, not reported by the session. Kept for ${retentionDays} days.`,
    );
    const tokens = (name, n, source) =>
      Number.isFinite(n) && `${name} ${n.toLocaleString()}${source === 'o200k_base' ? ' est.' : ''}`;
    reportRows.replaceChildren(
      ...rows.map((row) => {
        const time = h('time', '', reportTime.format(row.at)),
          outcome = h('span', 'ah-outcome', resultLabel({ outcome: row.outcome, durationMs: row.elapsedMs })),
          counts = [tokens('Output', row.output, row.outputSource), tokens('Input', row.input, row.inputSource)]
            .filter(Boolean)
            .join(' · ');
        time.dateTime = new Date(row.at).toISOString();
        time.title = new Date(row.at).toLocaleString();
        outcome.dataset.outcome = row.outcome;
        const item = h('li', '', h('span', 'ah-action', row.tool), h('small', '', outcome, ' · ', time));
        if (counts) item.append(h('p', 'ah-muted', `${counts} tokens`));
        item.dataset.outcome = row.outcome;
        return item;
      }),
    );
  }
  function paintReport() {
    reportButton.hidden = !reportable();
    reportBox.hidden = !report;
    reportButton.disabled = !view.online && !report;
    reportButton.title = reportButton.disabled ? 'Watcher offline' : 'Saved tool activity of this agent';
    if (!report) return;
    const { data, offset, failed, request } = report,
      total = data?.total ?? 0;
    reportBox.setAttribute('aria-busy', !!request);
    reportRefresh.disabled = !view.online;
    reportResult.hidden = !total;
    setText(
      reportStatus,
      request
        ? 'Loading…'
        : failed
          ? data
            ? 'Could not load the report. Showing what was loaded before.'
            : 'Could not load the report. Refresh to try again.'
          : data && !total
            ? `No saved actions for this agent. Actions are kept for ${data.retentionDays} days.`
            : '',
    );
    pager.hidden = total <= reportPage;
    newer.disabled = !view.online || !offset;
    older.disabled = !view.online || offset + reportPage >= total;
    if (total)
      setText(
        reportRange,
        request
          ? 'Loading…'
          : `${(offset + 1).toLocaleString()}–${(offset + data.rows.length).toLocaleString()} of ${total.toLocaleString()}`,
      );
  }

  // Why this page cannot reach the selected session, if it cannot.
  function unreachable() {
    if (view.demo) return 'Demo only. Assign tasks in a linked local session.';
    if (view.replay) return 'This is a recording. Go live to reach the session.';
    if (!local) return 'Shared view only. Assign tasks in the local office.';
    if (!view.online) return 'Watcher offline. Your draft stays here.';
    if (!view.connectedIds.includes(worker.id)) return 'Read-only. This worker is not linked for assignments.';
  }
  function paintControl() {
    const reason = unreachable(),
      linked = dispatch.canSend(worker.id);
    setText(linkState, reason ? (view.replay ? 'Recording' : 'View only') : 'Linked on this computer');
    linkState.classList.toggle('ah-linked', !reason);
    for (const node of [terminalButton, changesButton]) {
      node.disabled = !!reason;
      node.title = reason ?? '';
      if (reason) node.setAttribute('aria-describedby', access.id);
      else node.removeAttribute('aria-describedby');
    }
    replayButton.hidden = !!view.replay;
    replayButton.disabled = !local || !view.online || !!view.demo;
    replayButton.title = view.demo
      ? 'The demo has no recording'
      : !local
        ? 'Recordings are only available on the local page'
        : worker.parent
          ? 'Replay the main session this agent worked in'
          : 'Replay this session';

    form.hidden = !linked && !message.value && !form.contains(document.activeElement);
    send.disabled = !linked || dispatch.pending(worker.id);
    message.setAttribute('aria-label', `Task for ${label(worker)}`);
    message.placeholder = `Brief for ${label(worker)}`;
    access.hidden = linked;
    setText(access, reason ?? 'This agent has finished and takes no more tasks.');
    setup.hidden = !reason || view.demo || !view.online || !local;
    taskDesk.hidden = taskButton.hidden = !!view.replay;
    taskButton.disabled = form.hidden && setup.hidden;
    taskButton.title = taskButton.disabled ? access.textContent : '';
    const held = linkable.includes(document.activeElement) && document.activeElement;
    sortTools();
    if (held?.disabled) title.focus({ preventScroll: true });
    setText(lockedReason, reason ?? '');
    lockedReason.hidden = !reason;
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
  function paintFacts(stale) {
    const calls = stale || worker.absent ? [] : (worker.oracle ?? []);
    const call = calls.findLast((op) => op.phase === 'running') ?? calls.at(-1);
    const oracle = call?.action === 'shape'
      ? Number.isFinite(call.savedTokens) ? `${call.savedTokens.toLocaleString()} tokens saved${categorySuffix(call.category)}` : 'Result reduction · no measurement'
      : call && `${callName(call)} · ${call.phase}`;
    const { usage } = worker;
    setFact('Session', worker.id);
    setFact('Model', worker.model);
    setFact('Provider', providerIcon(worker.provider)?.name);
    setFact('State', worker.state);
    setFact('Last event', new Date(worker.at).toLocaleString());
    setFact(
      'Reported tokens',
      usage &&
        `${usage.partial ? 'At least ' : ''}${usage.input.toLocaleString()} in` +
          `${usage.cached === undefined ? '' : `, ${usage.cached.toLocaleString()} of them cached`} · ` +
          `${usage.output.toLocaleString()} out${usage.mixed ? ' · several models' : ''}`,
    );
    setFact('Oracle read', call && isRead(call) && oracle);
    setFact('Oracle call', call && !isRead(call) && oracle);
  }
  function paintWorker() {
    const stale = !view.demo && !view.online,
      open = needs.get(worker.id) ?? [],
      actor = view.actors?.find((a) => a.id === worker.id);
    paintName(title, worker);
    portrait.update({
      actor: actor ?? { ...view.profile, role: worker.role },
      request: open[0]?.kind,
      state: stale ? 'offline' : worker.state,
      still: view.still,
    });
    photo.setAttribute('aria-label', `Portrait of ${worker.name}`);
    personal.update(view, worker.role);
    followButton.disabled = view.home.has(worker.id);
    setText(place, `${capital(worker.role)} · ${worker.project}`);
    const maker = worker.model ?? providerIcon(worker.provider)?.name;
    model.hidden = !maker;
    if (maker) setText(model, maker);
    setText(
      status,
      stale || worker.state === 'offline'
        ? 'Offline, last seen'
        : worker.approval
          ? 'Waiting for your approval'
          : worker.absent && !view.home.has(worker.id)
            ? `Last seen · ${states[worker.state]}`
            : whereabouts(worker),
    );
    status.dataset.state = stale ? 'offline' : worker.approval ? 'approval' : worker.state;
    setTime(statusTime, worker.at, view.now);

    paintControl();
    paintNeeds(open);
    checklist.hidden = !worker.checklist;
    if (worker.checklist) {
      const { at, done, total } = worker.checklist;
      setText(count, `${done}/${total} done`);
      setTime(reported, at, view.now);
      meter.max = total;
      meter.value = done;
    }
    const calls = stale || worker.absent ? [] : worker.openTools,
      doing = action(worker);
    paintOpen(calls);
    const quiet = stale || worker.absent || inactive.has(worker.state);
    now.hidden = !!calls?.length;
    setText(
      now,
      quiet
        ? 'Nothing in progress.'
        : worker.state === 'thinking'
          ? 'Between recorded events.'
          : worker.state === 'error'
            ? 'Nothing recorded since the failure.'
            : `${doing || states[worker.state]} · ${elapsed(view.now - worker.at)}`,
    );

    const known = (ids = []) => ids.map((id) => view.workers.find((w) => w.id === id)).filter(Boolean);
    paintLinks(parent, known([worker.parent]));
    // Whoever this worker waits for leads their team, marked in blue. Only waits for
    // others get a line of their own.
    const waits = quiet ? [] : known(worker.waitingFor),
      members = present.filter((w) => w.parent === worker.id),
      due = members.filter((w) => waits.includes(w));
    paintLinks(team, [...due.map((w) => ({ ...w, awaited: true })), ...members.filter((w) => !due.includes(w))]);
    setText(teamLabel, due.length ? `Team · waiting for ${due.length}` : 'Team');
    paintLinks(awaited, waits.filter((w) => !due.includes(w)));
    paintLinks(friends, known(actor?.legacy?.friends));
    paintFiles();
    paintHistory();
    paintReport();
    paintFacts(stale);
    paintMemory();
  }
  function update(next) {
    const previous = worker?.id,
      focused = detail.contains(document.activeElement);
    view = next;
    // Whoever went home after a long quiet spell is off the lists until new work comes in.
    present = view.workers.filter((w) => !view.home.has(w.id));
    dispatch.sync(view);
    names.clear();
    for (const w of view.workers) names.set(w.name, (names.get(w.name) ?? 0) + 1);
    needs = Map.groupBy(queue(view), (r) => r.id);
    worker = view.workers.find((w) => w.id === view.selected);
    if (report && (report.id !== worker?.id || !reportable())) {
      if (reportBox.contains(document.activeElement)) title.focus({ preventScroll: true });
      closeReport();
    }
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
      wholeHistory = false;
      setText(answered, '');
      body.scrollTop = 0;
      if (worker) paintReceipts();
    }
    detail.hidden = !worker;
    root.dataset.paper = worker ? 'folder' : 'clipboard';
    crewLabel.hidden = !worker && !view.team; // The panel is already titled Crew.
    if (worker) paintWorker();
    else {
      portrait.update();
      title.textContent = view.team ? 'Team map' : 'Crew';
    }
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
  search.oninput = () => paintCrew();
  search.onkeydown = (e) => {
    if (e.isComposing) return;
    const first = crew.querySelector('.ah-link');
    if (e.key === 'Escape' && search.value) {
      e.stopPropagation();
      search.value = '';
      paintCrew();
    } else if (e.key === 'Enter') first?.click();
    else if (e.key === 'ArrowDown') first?.focus();
    else return;
    e.preventDefault();
  };
  crew.onkeydown = (e) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key],
      rows = [...crew.querySelectorAll('.ah-link')],
      at = rows.indexOf(document.activeElement);
    if (!step || at < 0) return;
    e.preventDefault();
    (rows[at + step] ?? (step < 0 ? search : rows[at])).focus();
  };
  root.onkeydown = (e) => {
    const typing = e.target.matches('input, textarea, select');
    if (e.key === 'Escape' && !e.isComposing) {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (typing) e.stopPropagation();
    else if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !search.hidden) {
      e.preventDefault();
      search.focus();
      search.select();
    }
  };
  // Double-clicking to select text should not reach the stage's fullscreen shortcut.
  root.ondblclick = (e) => e.stopPropagation();

  update(view);
  return { update };
}
