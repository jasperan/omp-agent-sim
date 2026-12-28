import { queue } from './attention.js';
import { rankedCategories } from '../categories.js';
import { incidents } from '../building/incidents.js';
import { hash } from '../crew/profiles.js';
import { pose, snapshot } from './whiteboard.js';

const dayKey = at => new Date(at).toISOString().slice(0, 10);
const waiting = w => w.approval || w.state === 'blocked';
const elapsed = ms => ms < 60000 ? `${Math.max(0, Math.floor(ms / 1000))}s` : `${Math.floor(ms / 60000)}m`;
const metrics = () => ({ finished: 0, failed: 0, passed: 0, edits: 0 });

// Snapshot tails overlap and can contain several results in one millisecond.
// Track multiplicity only at the frontier; never store the underlying records.
function arrivals(list, cursor, since, visit) {
  let at = cursor?.at ?? since, n = cursor?.n ?? Infinity, seen = 0;
  for (const event of list ?? []) {
    if (event.at < at) continue;
    if (event.at > at) {
      at = event.at;
      seen = n = 0;
    }
    if (++seen > n) visit(event);
  }
  return { at, n: Math.max(n, seen) };
}

export function digest(since, days = {}) {
  const people = new Map(), files = new Map(), projects = new Set();
  let partial = false;
  function observe(workers) {
    let changed = false;
    for (const w of workers) {
      if (w.absent || w.state === 'offline') continue;
      let p = people.get(w.id);
      if (!p) {
        p = { ...metrics(), name: w.name, project: w.project, recovered: false, red: false };
        people.set(w.id, p);
      }
      function bump(at, field) {
        const day = days[dayKey(at)] ??= metrics();
        day[field]++;
        p[field]++;
        p.first = Math.min(p.first ?? at, at);
        p.last = Math.max(p.last ?? at, at);
        changed = true;
      }
      if (w.events?.length >= 12 && w.events[0].at > (p.events?.at ?? since)) partial = true;
      p.events = arrivals(w.events, p.events, since, e => {
        if (e.outcome === 'finished') {
          bump(e.at, 'finished');
          p.ended = e.at;
        }
        if (e.outcome === 'failed') {
          bump(e.at, 'failed');
          if (e.state === 'checking' && e.tool === 'bash' || e.artifact === 'test') p.red = true;
        }
        if (e.outcome === 'tests-passed') {
          bump(e.at, 'passed');
          if (p.red) p.recovered = true;
          p.red = false;
          p.covered = Math.max(p.covered ?? 0, e.at - (e.durationMs ?? 0));
        }
      });
      p.changes = arrivals(w.edits, p.changes, since, e => {
        bump(e.at, 'edits');
        p.edited = Math.max(p.edited ?? 0, e.at);
        projects.add(w.project);
        if (!files.has(e.key)) files.set(e.key, new Set());
        files.get(e.key).add(w.id);
      });
    }
    return changed;
  }
  return { since, people, files, projects, observe, gap() { partial = true; }, get partial() { return partial; } };
}

// What to look at first, in this order: who waits for you, what goes wrong between
// agents, failed tests nobody has fixed, finished work to check, and good news.
// Each worker appears once, under the most pressing of its reasons.
const asks = { approval: 'Needs your approval', question: 'Asked you a question', failure: 'Failed, no activity since' };
export function briefing(view, data) {
  const list = [], told = new Set(), here = new Map(view.workers.filter(w => !w.absent).map(w => [w.id, w]));
  const add = (kind, ids, title, text) => {
    list.push({ key: `${kind}:${ids.join()}:${text}`, kind, id: ids.find(id => here.has(id)), title, text });
    for (const id of ids) told.add(id);
  };
  for (const { id, kind, waiting, settling } of queue(view)) {
    if (settling || told.has(id)) continue;
    add('you', [id], here.get(id)?.name, asks[kind] + (waiting ? ` · ${waiting} ${waiting === 1 ? 'agent waits' : 'agents wait'} behind this` : ''));
  }
  for (const { level, ids, text, next } of incidents(view)) {
    // A bottleneck that needs an answer is already at the top.
    if (level !== 'low' && !told.has(ids[0])) add('trouble', [ids[0]], text, next);
  }
  const rest = [...data.people].filter(([id]) => !told.has(id));
  for (const [id, p] of rest) if (p.red) add('red', [id], p.name, 'Tests failed and were not seen to pass again');
  for (const [id, p] of rest) {
    if (told.has(id) || !p.finished || !p.edits) continue;
    if (p.covered === undefined) add('check', [id], p.name, `Finished after ${p.edits} ${p.edits === 1 ? 'edit' : 'edits'} · no test pass recorded in this period`);
    else if (p.edited > p.covered) add('check', [id], p.name, 'Finished · edited files after its last passing test run began');
  }
  for (const [id, p] of rest) if (!told.has(id) && p.recovered) add('good', [id], p.name, 'Fixed a failing test run');
  for (const [id, p] of rest) if (!told.has(id) && p.finished) add('good', [id], p.name, p.passed ? 'Finished · tests passed' : 'Finished its turn');
  return list;
}

// Shares of the server's daily sums, never averages of percentages. A day without a
// measure has none.
const sums = ['saved', 'toolInput', 'charsSaved', 'chars', 'avoided', 'cost', 'returned'];
const part = (saved, whole) => whole > 0 ? 100 * saved / whole : undefined;
export function savingsTrend(days, now, span = 14) {
  const list = Array.from({ length: span }, (_, i) => dayKey(now - (span - 1 - i) * 86400000));
  const total = Object.fromEntries(sums.map(key => [key, list.reduce((n, date) => n + (days[date]?.[key] ?? 0), 0)]));
  const shares = d => {
    const net = d.avoided - (d.returned ?? 0);
    return {
      tokens: part(d.saved, d.toolInput),
      chars: part(d.charsSaved, d.chars + d.charsSaved),
      cost: part(net, d.cost + net),
    };
  };
  return { total: shares(total), days: list.map(date => ({ date, ...(days[date] && shares(days[date])) })) };
}

export function models(workers, rates) {
  const rows = new Map();
  for (const w of workers) {
    if (w.absent) continue;
    const model = w.model || w.provider || 'Unreported';
    if (!rows.has(model)) rows.set(model, { model, count: 0, measured: 0, rate: 0, coverage: 0, input: 0, output: 0 });
    const row = rows.get(model);
    row.count++;
    const rate = rates?.get(w.id);
    if (Number.isFinite(rate)) {
      row.measured++;
      row.rate += rate;
    }
    if (Number.isFinite(w.usage?.input) && Number.isFinite(w.usage?.output)) {
      row.coverage++;
      row.input += w.usage.input;
      row.output += w.usage.output;
    }
  }
  return [...rows.values()];
}

export function createShift({ select, storage, recap }) {
  const key = `afterHours.shift.1.${hash(location.pathname.replace(/[^/]*$/, ''))}`;
  let saved;
  try { saved = JSON.parse(storage[key]); } catch { /* First visit or unavailable storage. */ }
  const days = saved?.days ?? {};
  const shift = digest(saved?.until || Date.now(), days);
  let report = shift, away, pending = !!saved?.until, view, last;
  if (pending) shift.gap();
  const dialog = document.createElement('dialog');
  dialog.className = 'logbook';
  dialog.setAttribute('aria-label', 'Shift report');
  const header = document.createElement('header'), title = document.createElement('h2'),
    content = document.createElement('section'), close = document.createElement('button');
  title.tabIndex = -1;
  close.className = 'close';
  close.textContent = '×';
  close.setAttribute('aria-label', 'Close shift report');
  close.onclick = () => dialog.close();
  header.append(title, close);
  dialog.append(header, content);
  document.getElementById('office').append(dialog);
  const make = (tag, className, ...children) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.append(...children);
    return node;
  };
  function add(tag, value) {
    const node = make(tag, '', value);
    content.append(node);
    return node;
  }
  const clock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
  const mugs = new Map();
  function mug(id, name) {
    if (!mugs.has(id)) mugs.set(id, snapshot());
    pose(mugs.get(id), view.actors?.find(a => a.id === id), name);
    return mugs.get(id);
  }
  function stamp(kind, text, n) {
    const node = make('span', 'stamp', n > 1 ? `${text} ×${n}` : text);
    node.dataset.kind = kind;
    return node;
  }
  // The card itself: totals along the top, then a line and its stamps for each worker.
  function timecard(data, note) {
    const people = [...data.people].filter(([, p]) => p.finished || p.failed || p.passed);
    const count = field => [...data.people.values()].reduce((n, p) => n + p[field], 0);
    const shared = [...data.files.values()].filter(s => s.size > 1).length;
    const tally = (label, n) => make('div', '', make('dt', '', label), make('dd', '', String(n)));
    const card = make('div', 'timecard', make('p', '', note), make('dl', 'tallies',
      tally('Finished', count('finished')), tally('Test passes', count('passed')),
      tally('Failures', count('failed')), tally('Files changed', data.files.size)));
    if (data.files.size) card.append(make('p', '', `Across ${data.projects.size} ${data.projects.size === 1 ? 'project' : 'projects'} · ${shared} edited by more than one agent`));
    if (people.length) card.append(make('ul', 'punches', ...people.map(([id, p]) => {
      const stamps = make('span', 'stamps');
      if (p.finished) stamps.append(stamp('finished', 'Finished', p.finished));
      if (p.passed) stamps.append(stamp('passed', p.recovered ? 'Fixed, tests pass' : 'Tests pass', p.passed));
      if (p.failed) stamps.append(stamp('failed', 'Failed', p.failed));
      const from = clock.format(p.first), to = clock.format(p.last);
      return make('li', '', mug(id, p.name), make('span', '', make('strong', '', p.name),
        make('small', '', `${p.project} · ${from === to ? from : `${from}–${to}`}`)), stamps);
    })));
    else card.append(make('p', '', 'Nothing stamped yet.'));
    content.append(card);
  }
  // A short list to start from. Everything else is on the card below it.
  const tags = { you: 'Needs you', trouble: 'Incident', red: 'Tests', check: 'Check', good: 'Done' };
  function brief(data) {
    const items = briefing(view, data), shown = items.slice(0, 7);
    add('h3', 'Start here');
    if (!shown.length) {
      return add('p', !view.online && !synthetic() ? 'The watcher is offline, so nothing can be checked.'
        : data.partial ? 'Nothing needs you in what was recorded. Some records are missing.' : 'Nothing needs you right now.');
    }
    content.append(make('ol', 'briefing', ...shown.map(({ key, kind, id, title, text }) => {
      const row = make('button', '', make('strong', '', text), make('span', '', title ?? 'An agent'), make('b', '', tags[kind]));
      row.dataset.brief = key;
      row.disabled = id === undefined;
      row.onclick = () => { dialog.close(); select(id); };
      const item = make('li', '', row);
      item.dataset.kind = kind;
      return item;
    })));
    if (items.length > shown.length) add('small', `${items.length - shown.length} more, less pressing. They are on the card below or in Needs you.`);
  }
  const percent = n => n === undefined ? '—' : `${n > 0 ? '−' : n < 0 ? '+' : ''}${n > 0 && n < 0.1 ? '<0.1' : Number(Math.abs(n).toFixed(1))}%`;
  function trends(record) {
    const { total, days: list } = savingsTrend(record, view.now);
    add('h3', 'Oracle savings by day · UTC');
    if (Object.values(total).every(n => n === undefined)) return add('p', 'No savings measured in the last 14 days.');
    const row = make('div', 'trends');
    for (const [key, label] of [['tokens', 'Tool tokens'], ['chars', 'Tool output'], ['cost', 'Task cost']]) {
      const bars = make('div', 'bars', ...list.map(day => {
        const bar = make('i'), n = day[key];
        if (n === undefined) bar.dataset.empty = '';
        else bar.style.height = `${Math.max(0, Math.min(100, n))}%`;
        bar.title = `${day.date}: ${n === undefined ? 'not measured' : percent(n)}`;
        return bar;
      }));
      bars.setAttribute('role', 'img');
      const known = list.filter(day => day[key] !== undefined);
      bars.setAttribute('aria-label', known.map(day => `${day.date} ${percent(day[key])}`).join(', ') || 'Not measured');
      const figure = make('figure', '', make('figcaption', '', label, make('b', '', percent(total[key]))), bars,
        make('small', 'ends', make('span', '', list[0].date.slice(5)), make('span', '', list.at(-1).date.slice(5))));
      figure.dataset.key = key;
      row.append(figure);
    }
    content.append(row);
    add('small', view.demo ? 'Illustrative demo figures.' : 'Total saved over the 14 days, with one bar per day from 0 to 100%. Kept on the computer running the office.');
    const counts = {};
    for (const { date } of list) {
      for (const [key, n] of Object.entries(record[date]?.byCategory ?? {})) counts[key] = (counts[key] ?? 0) + n;
    }
    const ranked = rankedCategories(counts);
    if (ranked.length) {
      add('h3', 'Tokens removed by input · 14 days');
      add('p', ranked.map(([name, n]) => `${name} ${n.toLocaleString()}`).join('  ·  '));
    }
  }
  function table(heads, rows) {
    const cells = (tag, list) => make('tr', '', ...list.map(text => make(tag, '', text)));
    content.append(make('table', 'ledger', make('thead', '', cells('th', heads)), make('tbody', '', ...rows.map(row => cells('td', row)))));
  }
  const synthetic = () => view.demo || view.replay;
  function save(now) {
    for (const date of Object.keys(days).sort().slice(0, -14)) delete days[date];
    try { storage[key] = JSON.stringify({ until: now, days }); } catch { /* Private browsing. */ }
  }
  function draw() {
    const { workers, now, rates } = view;
    const { worker: focused, brief: read } = document.activeElement?.dataset ?? {};
    content.replaceChildren();
    const data = synthetic() ? digest(0) : report;
    if (synthetic()) data.observe(workers);
    title.textContent = synthetic() ? (view.demo ? 'Demo shift' : 'Replay snapshot') : data === away || saved?.until ? 'Since you left' : 'This shift';
    if (!synthetic() && away && !pending) {
      const toggle = add('button', data === shift ? 'Since you left' : 'Whole shift');
      toggle.onclick = () => { report = report === shift ? away : shift; draw(); };
    }
    brief(data);
    timecard(data, synthetic() ? 'Recent events only · not saved in shift history'
      : `From ${new Date(data.since).toLocaleString()} · ${data.partial || !view.online ? 'Partial coverage: disconnected or missing records' : 'Observed activity only'}`);
    const film = add('button', 'Make a 15-second recap');
    film.className = 'recap';
    film.title = 'The best moments this page has seen, as a cartridge in the arcade';
    film.onclick = () => { dialog.close(); recap(); };
    add('h3', 'Open requests & long-running tools');
    let any = false;
    const names = new Map(workers.map(w => [w.id, w.name]));
    for (const w of workers) {
      if (w.absent || w.state === 'offline') continue;
      const notes = [];
      if (waiting(w)) {
        if (w.approval) notes.push('approval' + (w.approvalAt ? ` ${elapsed(now - w.approvalAt)}` : ''));
        if (w.state === 'blocked') notes.push(`question ${elapsed(now - w.at)}`);
      }
      for (const call of w.openTools ?? []) if (call.tool !== 'ask' && now - call.at >= 60000) notes.push(`${call.tool} ${elapsed(now - call.at)}`);
      const targets = w.waitingFor?.map(id => names.get(id)).filter(Boolean);
      if (targets?.length) notes.push(`waiting for ${targets.join(', ')}`);
      if (!notes.length) continue;
      any = true;
      const button = add('button', `${w.name} · ${notes.join(' · ')}`);
      button.dataset.worker = w.id;
      button.onclick = () => { dialog.close(); select(w.id); };
      if (focused === w.id) button.focus({ preventScroll: true });
    }
    if (!any) add('p', 'None observed');
    if (read) [...content.querySelectorAll('[data-brief]')].find(row => row.dataset.brief === read)?.focus({ preventScroll: true });
    if (!view.replay) trends(view.demo ? view.savingsDays : view.totals?.daily ?? {});
    add('h3', 'Model comparison');
    table(['Model', 'Tokens/s', 'Input', 'Output'], models(workers, view.demo ? view.modelRates : rates).map(m => [m.model,
      m.measured ? `${m.rate.toFixed(1)} (${m.measured}/${m.count})` : '—',
      m.coverage ? `${m.input.toLocaleString()} (${m.coverage}/${m.count})` : '—', m.coverage ? m.output.toLocaleString() : '—']));
    add('small', `${view.demo ? 'Illustrative demo figures. ' : ''}In brackets: agents measured out of agents present. Rates may be estimated from streamed text. A dash means not reported.`);
    if (synthetic()) return;
    add('h3', 'Previous shifts · UTC');
    const entries = Object.entries(days).sort().reverse();
    if (!entries.length) add('p', 'No observed outcomes recorded yet.');
    else table(['Day', 'Finished', 'Edits', 'Failures', 'Passes'], entries.map(([date, d]) => [date, ...[d.finished, d.edits, d.failed, d.passed].map(String)]));
    add('small', 'This browser stores daily counts for 14 active days. No names, file paths or tool content are saved in this report.');
  }
  function open() {
    draw();
    if (dialog.open) return;
    dialog.showModal();
    title.focus({ preventScroll: true });
  }
  function resume() {
    if (!view || synthetic() || document.hidden || !view.online) return;
    if (!pending) return;
    pending = false;
    const since = away ?? shift;
    if (view.now - since.since >= 1800000) {
      report = since;
      open();
    } else if (away) {
      away = null;
      report = shift;
    }
  }
  return {
    open,
    update(next) {
      view = next;
      if (!synthetic()) {
        if (view.online) {
          if (last !== view.workers) {
            last = view.workers;
            if (shift.observe(last)) save(view.now);
            away?.observe(last);
          }
        } else if (view.lost || view.connected) {
          shift.gap();
          away?.gap();
        }
        resume();
      }
      if (dialog.open) draw();
    },
    leave(now) {
      if (!view || synthetic()) return;
      pending = true;
      away = digest(now);
      if (!view.online) away.gap();
      save(now);
    },
  };
}
