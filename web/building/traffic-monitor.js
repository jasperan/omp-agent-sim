import { make, options, roster, away, refill } from './ledger-dom.js';
import { describe, elapsedMs, groupName, inWindow, readBacks, savingsOf, snapshotRows, states } from './traffic.js';
import { elapsed, inspect, number, time } from './traffic-detail.js';
import { compact, date, sameDay, metrics, operations } from './traffic-overview.js';
import { demonstration } from './traffic-demo.js';

const button = (text, onclick, className = '') => make('button', { type: 'button', className, onclick }, text);
function select(label, entries, onchange) {
  const node = make('select', { aria: { label }, onchange });
  options(node, entries);
  return node;
}
const status = [['', 'All outcomes'], ...Object.entries(states), ['saved', 'Tokens saved']];
const paths = [['', 'All sources'], ['vector', 'Vector Agent'], ['driver', 'Driver'], ['dsn', 'Direct'], ['mcp', 'Oracle MCP'],
  ['container', 'Container'], ['reports', 'Reports'], ['vault', 'Library']];
const sorts = [['', 'Running first'], ['slow', 'Slowest'], ['saved', 'Most saved']];
const windows = [['', 'All times'], ['5', 'Last 5 min'], ['60', 'Last hour'], ['1440', 'Last day']];
const pageSize = 50;
const narrow = () => matchMedia('(max-width: 860px)').matches;

function paintRow(item, row, now) {
  const { op, origin, route, detail, key, via } = row;
  item.dataset.key = key;
  item.dataset.phase = op.phase;
  const stamp = new Date(op.at).toLocaleString();
  const who = origin === route ? origin : `${origin} · ${route}`;
  const duration = elapsed(elapsedMs(row, now)), amount = number(op.savedTokens);
  item.setAttribute('aria-label', `${stamp}, ${detail}, ${who}, ${states[op.phase]}, elapsed ${duration}, tokens saved ${amount}`);
  item.replaceChildren(make('time', { title: stamp }, sameDay(op.at, now) ? undefined : make('small', {}, date(op.at)), time(op.at)),
    make('span', { className: 'trace-title', title: `${detail} · ${origin} · ${via}` }, make('b', {}, detail), make('small', {}, who)),
    make('span', { className: 'trace-state' }, states[op.phase]), make('span', { className: duration === '—' ? 'missing' : '' }, duration),
    make('span', { title: amount, className: op.savedTokens === undefined ? 'missing' : 'trace-amount' }, compact(op.savedTokens)));
}

export function monitor(root) {
  let view, source, paused, selected, pinned, rows = [], visible = [], shown = pageSize, asOf;
  let page, failed, request, polled = -Infinity, stamp, evidence, names, grouped = false, group, lastDetail, cast;
  const search = make('input', { type: 'search', placeholder: 'Search agent, query type, error…', aria: { label: 'Search traffic' }, oninput: filter });
  const origin = select('Source', paths, filter), phase = select('Outcome', status, filter), sort = select('Order', sorts, filter);
  const windowSize = select('Time window', windows, filter);
  const hold = button('Pause', () => {
    paused = !paused;
    hold.textContent = paused ? 'Resume' : 'Pause';
    hold.setAttribute('aria-pressed', paused);
    if (paused) stop();
    else { polled = -Infinity; update(view); }
    notice();
  }, 'trace-hold');
  const statusLine = make('span', { role: 'status' });
  const summary = make('div', { className: 'trace-summary' });
  const table = make('div', { className: 'trace-rows', role: 'group', aria: { label: 'Oracle requests. Use up and down arrows to select.' }, onkeydown: navigate });
  const more = button('', () => {
    const first = visible[shown];
    shown += pageSize;
    renderList();
    choose(first, true);
    nodes.get(first.key).focus();
  }, 'trace-more');
  const latest = button('Back to latest ↑', () => { table.scrollTop = 0; pinned = false; renderList(); nodes.get(selected)?.focus(); }, 'trace-latest');
  latest.hidden = true;
  table.onscroll = () => { if (!table.scrollTop) latest.hidden = true; };
  const list = make('div', { className: 'trace-list' }, make('div', { className: 'trace-columns', aria: { hidden: true } },
    ...['Time', 'Operation / agent', 'Outcome', 'Elapsed', 'Gross'].map(text => make('span', {}, text))), table, latest);
  const detail = make('div', { className: 'trace-detail' });
  const back = button('← All requests', () => {
    root.classList.remove('inspecting');
    nodes.get(selected)?.focus();
  }, 'trace-back');
  const workspace = make('div', { className: 'trace-workspace' }, list, make('div', { className: 'trace-side' }, back, detail));
  const groups = make('div', { className: 'trace-groups' });
  const empty = make('div', { className: 'trace-empty' });
  const toggle = button('By operation', () => drill(!grouped), 'trace-toggle');
  const clearGroup = button('', () => drill(false), 'trace-clear');
  const filters = button('Filters', () => {
    tools.classList.toggle('expanded');
    filters.setAttribute('aria-expanded', tools.classList.contains('expanded'));
  }, 'trace-filters');
  const tools = make('div', { className: 'trace-tools' }, search, filters, origin, phase, windowSize, sort, toggle);
  const bar = make('div', { className: 'trace-watch' }, statusLine, hold);
  const foot = make('p', { className: 'trace-note' });
  root.append(summary, tools, clearGroup, workspace, groups, empty, foot);
  const nodes = new Map();
  function drill(showGroups, name) {
    grouped = showGroups;
    group = name;
    toggle.textContent = grouped ? 'Request list' : 'By operation';
    filter(true);
    (grouped ? groups.querySelector('button') : nodes.get(selected))?.focus();
  }
  function notice() {
    const message = failed ? 'Update failed · retrying' : source === 'demo' ? 'Illustrative traffic' : source === 'replay' ? 'Recorded calls'
      : source === 'shared' ? 'Shared view' : !page ? 'Loading traffic…' : !view.online ? 'Last seen' : page.trimmed ? `Latest ${page.limit} + active` : 'Observed calls';
    const text = paused ? `Paused at ${time(asOf)}` : message;
    if (statusLine.textContent !== text) statusLine.textContent = text;
    statusLine.dataset.state = paused || failed ? 'held' : 'ready';
  }
  function navigate(e) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const index = visible.findIndex(row => row.key === e.target.dataset.key);
    if (index < 0) return;
    e.preventDefault();
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? Math.min(shown, visible.length) - 1 : index + (e.key === 'ArrowUp' ? -1 : 1);
    const row = visible[next];
    if (row && next < shown) { choose(row, true); nodes.get(row.key).focus(); }
  }
  function choose(row, pin, open) {
    pinned = pin;
    if (selected !== row.key) {
      const last = nodes.get(selected);
      if (last) { last.removeAttribute('aria-current'); last.tabIndex = -1; }
    }
    selected = row.key;
    const next = nodes.get(row.key);
    next.tabIndex = 0;
    next.setAttribute('aria-current', 'true');
    const mark = JSON.stringify([row.op, row.origin, row.project]);
    if (mark !== lastDetail || (row.op.ref && evidence !== lastEvidence)) {
      if (mark !== lastDetail) detail.parentElement.scrollTop = 0;
      detail.replaceChildren(inspect(row, asOf));
      lastDetail = mark;
      lastEvidence = evidence;
    }
    if (open && narrow()) {
      root.classList.add('inspecting');
      back.focus();
      back.scrollIntoView({ block: 'nearest' });
    }
  }
  let lastEvidence;
  // Reconcile by operation, keeping both a reader's top row and keyboard focus.
  function renderList() {
    const focus = table.contains(document.activeElement) && document.activeElement;
    const anchor = table.scrollTop > 0 && [...table.children].find(el => el.offsetTop + el.offsetHeight > table.scrollTop);
    const offset = anchor && anchor.offsetTop - table.scrollTop;
    const batch = visible.slice(0, shown), wanted = new Set(batch.map(r => r.key));
    for (const [key, node] of nodes) if (!wanted.has(key)) { node.remove(); nodes.delete(key); }
    for (const [i, row] of batch.entries()) {
      let item = nodes.get(row.key);
      if (!item) {
        item = button('', () => choose(item.row, true, true), 'trace-row');
        item.tabIndex = -1;
        nodes.set(row.key, item);
      }
      if (item.row !== row || row.op.phase === 'running') paintRow(item, row, asOf);
      item.row = row;
      if (table.children[i] !== item) table.insertBefore(item, table.children[i] ?? null);
    }
    if (shown < visible.length) {
      more.textContent = `Show ${Math.min(pageSize, visible.length - shown)} more`;
      if (!more.isConnected) table.append(more);
    } else more.remove();
    if (anchor?.isConnected && anchor.offsetTop - offset !== table.scrollTop) {
      table.scrollTop = anchor.offsetTop - offset;
      latest.hidden = false;
    }
    const current = (pinned || focus || anchor) && nodes.get(selected)?.row;
    choose(current || batch[0], !!current && pinned);
    if (focus && focus !== document.activeElement) (focus.isConnected ? focus : nodes.get(selected)).focus({ preventScroll: true });
  }
  function filter(event) {
    if (event) {
      shown = pageSize;
      pinned = false;
      table.scrollTop = 0;
      latest.hidden = true;
      root.classList.remove('inspecting');
    }
    const terms = search.value.toLowerCase().trim().split(/\s+/);
    const since = windowSize.value ? asOf - Number(windowSize.value) * 60000 : -Infinity;
    const matching = rows.filter(row => (!group || groupName(row) === group) && (!origin.value || row.op.path === origin.value) &&
      (!phase.value || (phase.value === 'saved' ? row.op.savedTokens > 0 : row.op.phase === phase.value)) && terms.every(term => row.text.includes(term)));
    visible = inWindow(matching, since, sort.value, asOf);
    const position = visible.findIndex(r => r.key === selected);
    if (pinned && position >= shown) shown = position + 1;
    if (position < 0) root.classList.remove('inspecting');
    clearGroup.hidden = !group;
    if (group) clearGroup.textContent = `${group} ×`;
    filters.textContent = [origin, phase, windowSize, sort].some(e => e.value) ? 'Filters •' : 'Filters';
    const loading = source === 'live' && !page;
    summary.hidden = loading;
    if (!loading) summary.replaceChildren(...metrics(visible, since, asOf));
    workspace.hidden = grouped || !visible.length;
    groups.hidden = !grouped || !visible.length;
    empty.hidden = !!visible.length;
    if (!visible.length) {
      const title = rows.length ? 'No matching requests' : loading ? failed ? 'Traffic unavailable' : 'Reading traffic…' : 'No Oracle requests yet';
      const clear = button('Clear filters', () => { search.value = origin.value = phase.value = sort.value = windowSize.value = ''; group = undefined; filter(true); search.focus(); });
      empty.replaceChildren(make('h3', {}, title), rows.length ? clear : make('p', {}, loading ? 'Waiting for the local office.' : source === 'replay'
        ? 'This frame contains no Oracle calls.' : 'Run a query with SQLcl from an agent or let Vector Agent shorten a tool result.'),
        !rows.length && source === 'live' && !loading ? make('a', { href: '?demo&room=laboratory', target: '_blank', rel: 'noopener' }, 'Explore sample calls ↗') : undefined);
      return;
    }
    if (grouped) refill(groups, operations(visible, name => drill(false, name)));
    else renderList();
  }
  let refs;
  function account() {
    if (!refs || evidence !== view.events) {
      evidence = view.events;
      refs = readBacks(evidence ?? []);
    }
    for (const row of rows) row.saving = savingsOf(row.op, refs.get(row.op.ref) ?? []);
  }
  function show(ops) {
    const workers = new Map(view.workers.map(w => [w.id, w]));
    asOf = view.now;
    names = roster(view);
    rows = ops.map(op => describe(op, workers));
    account();
    filter();
    notice();
  }
  async function poll() {
    polled = performance.now();
    const controller = request = new AbortController();
    try {
      const url = page ? `./oracle-traffic?since=${encodeURIComponent(page.cursor)}` : './oracle-traffic';
      const reply = await fetch(url, { cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) });
      if (!reply.ok) throw new Error(`Traffic: ${reply.status}`);
      const next = reply.status === 204 ? undefined : await reply.json();
      if (request !== controller || paused) return;
      failed = false;
      if (next) { page = next; show(page.rows); }
    } catch {
      if (request !== controller) return;
      failed = true;
      if (!page) filter();
    } finally {
      if (request === controller) { request = undefined; notice(); }
    }
  }
  function stop() {
    request?.abort();
    request = undefined;
  }
  function update(next) {
    view = next;
    const mode = view.replay ? 'replay' : view.demo ? 'demo' : away(view) ? 'shared' : 'live';
    if (mode !== source) {
      stop();
      source = mode;
      stamp = page = selected = group = lastDetail = undefined;
      paused = pinned = failed = false;
      hold.textContent = 'Pause';
      hold.setAttribute('aria-pressed', false);
      polled = -Infinity;
      foot.textContent = (mode === 'shared' || mode === 'replay' ? 'Recent agent signals only. ' : 'Observed calls only. SQL, binds and row values stay private. ')
        + 'Times include the client. Savings are estimated tokens before read-backs.';
      if (mode === 'live') show([]);
    }
    if (paused || root.hidden || document.hidden) return;
    if (mode === 'live') {
      if (page && names !== roster(view)) show(page.rows);
      if (!request && performance.now() - polled >= 1500) poll();
      notice();
    } else {
      const key = mode === 'demo' ? Math.floor(view.now / 1000) : view.workers;
      if (key !== stamp) {
        stamp = key;
        if (mode === 'demo' && !cast) cast = view.workers.map(w => w.id);
        show(mode === 'demo' ? demonstration(view.workers, view.now, cast) : snapshotRows(view.workers));
      }
    }
    if (evidence !== view.events) {
      account();
      if (visible.length) summary.replaceChildren(...metrics(visible, windowSize.value ? asOf - Number(windowSize.value) * 60000 : -Infinity, asOf));
    }
    if (view.now - asOf >= 1000) {
      asOf = view.now;
      if (windowSize.value || (sort.value === 'slow' && visible.some(r => r.op.phase === 'running'))) filter();
      else for (const item of nodes.values()) if (item.row.op.phase === 'running') paintRow(item, item.row, asOf);
    }
    if (nodes.has(selected)) {
      const row = nodes.get(selected).row;
      if (row.op.ref && lastEvidence !== evidence && !workspace.hidden) choose(row, pinned);
      const timer = detail.querySelector('.trace-timer');
      if (timer) timer.textContent = elapsed(elapsedMs(row, asOf));
    }
  }
  return { bar, update, stop };
}
