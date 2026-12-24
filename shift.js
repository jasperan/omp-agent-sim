import { hash } from './profiles.js';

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
        changed = true;
      }
      if (w.events?.length >= 12 && w.events[0].at > (p.events?.at ?? since)) partial = true;
      p.events = arrivals(w.events, p.events, since, e => {
        if (e.outcome === 'finished') bump(e.at, 'finished');
        if (e.outcome === 'failed') {
          bump(e.at, 'failed');
          if (e.state === 'checking' && e.tool === 'bash' || e.artifact === 'test') p.red = true;
        }
        if (e.outcome === 'tests-passed') {
          bump(e.at, 'passed');
          if (p.red) p.recovered = true;
          p.red = false;
        }
      });
      p.changes = arrivals(w.edits, p.changes, since, e => {
        bump(e.at, 'edits');
        projects.add(w.project);
        if (!files.has(e.key)) files.set(e.key, new Set());
        files.get(e.key).add(w.id);
      });
    }
    return changed;
  }
  return { since, people, files, projects, observe, gap() { partial = true; }, get partial() { return partial; } };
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

export function createShift({ select, storage }) {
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
  const content = document.createElement('section'), close = document.createElement('button');
  close.textContent = 'Close';
  close.onclick = () => dialog.close();
  dialog.append(close, content);
  document.getElementById('office').append(dialog);
  function add(tag, value) {
    const node = document.createElement(tag);
    node.textContent = value;
    content.append(node);
    return node;
  }
  const synthetic = () => view.demo || view.replay;
  function save(now) {
    for (const date of Object.keys(days).sort().slice(0, -14)) delete days[date];
    try { storage[key] = JSON.stringify({ until: now, days }); } catch { /* Private browsing. */ }
  }
  function draw() {
    const { workers, now, rates } = view;
    const focused = document.activeElement?.dataset.worker;
    content.replaceChildren();
    const data = synthetic() ? digest(0) : report;
    if (synthetic()) data.observe(workers);
    add('h2', synthetic() ? (view.demo ? 'Demo shift' : 'Replay snapshot') : data === away || saved?.until ? 'Since you left' : 'This shift');
    if (!synthetic() && away && !pending) {
      const toggle = add('button', data === shift ? 'Since you left' : 'Whole shift');
      toggle.onclick = () => { report = report === shift ? away : shift; draw(); };
    }
    if (!synthetic()) add('p', `From ${new Date(data.since).toLocaleString()} · ${data.partial || !view.online ? 'Partial coverage: disconnected or missing records' : 'Observed activity only'}`);
    else add('p', 'Recent events only · not saved in shift history');
    const shared = [...data.files.values()].filter(s => s.size > 1).length;
    add('strong', `${data.files.size} files changed across ${data.projects.size} projects · ${shared} edited by multiple agents`);
    for (const p of data.people.values()) {
      const parts = [];
      if (p.finished) parts.push(`${p.finished} finished`);
      if (p.failed) parts.push(`${p.failed} failed ${p.failed === 1 ? 'result' : 'results'}`);
      if (p.passed) parts.push(`${p.passed} test ${p.passed === 1 ? 'pass' : 'passes'}${p.recovered ? ' (pass after failure)' : ''}`);
      if (parts.length) add('p', `${p.name} · ${p.project} — ${parts.join(', ')}`);
    }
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
    add('h3', 'Model comparison');
    add('p', 'Current streams · reported session tokens. Coverage is agents with a live rate / agents present. Rates may be estimated from streamed text. A dash means not reported.');
    for (const m of models(workers, rates)) {
      const speed = m.measured ? `${m.rate.toFixed(1)} tok/s (${m.measured}/${m.count})` : '— tok/s';
      const usage = m.coverage ? `${m.input.toLocaleString()} in · ${m.output.toLocaleString()} out (${m.coverage}/${m.count})` : '— usage';
      add('p', `${m.model} · ${speed} · ${usage}`);
    }
    if (synthetic()) return;
    add('h3', 'Previous shifts · UTC');
    const entries = Object.entries(days).sort().reverse();
    if (!entries.length) add('p', 'No observed outcomes recorded yet.');
    for (const [date, d] of entries) add('p', `${date} · ${d.finished} finished · ${d.edits} edits · ${d.failed} failures · ${d.passed} test passes`);
    add('small', 'This browser stores daily counts for 14 active days. No names, file paths or tool content are saved in this report.');
  }
  function open() {
    draw();
    if (!dialog.open) dialog.showModal();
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
