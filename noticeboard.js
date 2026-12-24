import { createWhiteboard } from './whiteboard.js';

const el = (id) => document.getElementById(id);
const titles = { notes: 'Whiteboard', tests: 'Build station', mail: 'Mail room', files: 'Shared files', replay: 'Time machine' };
const time = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
function node(tag, style, ...content) {
  const element = document.createElement(tag);
  element.className = style;
  element.append(...content);
  return element;
}
function button(label, click) {
  const b = node('button', 'board-link', label);
  b.onclick = click;
  return b;
}
function clock(at) {
  const t = node('time', '', time.format(at));
  t.title = new Date(at).toLocaleString();
  return t;
}
const hint = (s) => node('p', 'ah-muted', s);
async function archive(id) {
  const response = await fetch('./recordings' + (id ? '?id=' + encodeURIComponent(id) : ''), {
    headers: { 'X-After-Hours': '1' },
  });
  if (!response.ok) throw new Error(response.status === 429 ? 'Another reel is loading. Try again shortly.' : 'Saved sessions unavailable.');
  return response.json();
}

export function noticeboard({ close, select, redraw, project, buffer, folded }) {
  const body = el('board-body'), title = el('board-title'), tabs = document.querySelectorAll('.shelves button');
  let page, data, chosen, generation = 0, signature, notice, listing;
  const wall = createWhiteboard(select);
  // The whiteboard opens across the whole stage until somebody folds it.
  let wide = true;
  const fold = button('', () => {
    wide = !wide;
    unfold();
    folded(!wide);
  });
  fold.id = 'fold';
  fold.className = '';
  el('shut').before(fold);
  function unfold() {
    fold.hidden = page !== 'notes';
    fold.textContent = wide ? 'Fold' : 'Unfold';
    fold.setAttribute('aria-label', wide ? 'Fold the whiteboard to the side' : 'Unfold the whiteboard');
    el('bulletin').toggleAttribute('data-wide', wide && page === 'notes');
  }
  const name = (w) => data.names.get(w.id);
  const link = (w) => button(name(w), () => select(w.id));
  const section = (w, at) => node('div', 'board-line', link(w), clock(at));
  const file = () => data.board.shared.find((f) => f.key === chosen) ?? data.board.shared[0];
  const local = ['127.0.0.1', 'localhost'].includes(location.hostname);

  function tests({ runs }) {
    if (!runs.length) return [hint('No confirmed test result for this crew. A successful command alone doesn’t count.')];
    const nodes = [hint('Last confirmed run per worker. The monitor shows the most recent result.')];
    for (const w of runs) {
      const { at, outcome, passed, failed } = w.report;
      const counts = [passed != null && `${passed} passed`, failed != null && `${failed} failed`].filter(Boolean);
      nodes.push(section(w, at), node('strong', 'test-' + outcome, [outcome === 'passed' ? 'Passed' : 'Failed', ...counts].join(' · ')));
    }
    return nodes;
  }
  function mail({ letters }) {
    const nodes = [hint('An inbox record means OMP logged the message on the receiving side. It does not mean the worker read it.')];
    for (const { from, to, at, received } of [...letters.values()].sort((a, b) => b.at - a.at)) {
      const endpoint = (id) => data.names.has(id) ? link({ id }) : 'Unknown';
      nodes.push(node('div', 'board-line', endpoint(from), ' → ', endpoint(to)), clock(at), hint(received ? 'Logged in inbox' : 'Sent · no inbox record'));
    }
    if (!letters.size) nodes.push(hint('No matched sends yet.'));
    return nodes;
  }
  function files({ shared }) {
    const nodes = [hint('Select a file to connect its editors. Shared edits don’t necessarily overlap or conflict.')];
    if (!shared.length) nodes.push(hint('No matching files among the crew’s recent confirmed edits.'));
    for (const f of shared) {
      const b = button(`${f.name ?? 'File'} · ${f.key.slice(0, 5)}`, () => {
        chosen = f.key;
        markFile();
        redraw();
      });
      b.dataset.file = f.key;
      nodes.push(b);
      for (const { worker, at } of f.authors.values()) nodes.push(section(worker, at));
    }
    return nodes;
  }
  function markFile() {
    const current = file()?.key;
    for (const b of body.querySelectorAll('[data-file]')) b.setAttribute('aria-pressed', b.dataset.file === current);
  }
  async function thread(id) {
    const serial = generation;
    notice.textContent = 'Reading session…';
    try {
      const result = await archive(id);
      if (serial !== generation) return;
      if (!result.frames.length) notice.textContent = 'No recorded activity in this session.';
      else project(result);
    } catch (e) {
      if (serial === generation) notice.textContent = e.message;
    }
  }
  // Opens the saved session a worker belongs to where they first appear. Shared
  // viewers, and sessions without a log, get the snapshots this page has seen.
  async function replayWorker(id) {
    if (page !== 'replay') show('replay');
    if (data.demo || data.replay) return;
    const serial = generation, name = data.names.get(id) ?? 'this worker';
    notice.textContent = `Looking for ${name}…`;
    const line = new Set([id]);
    let lead = id;
    for (let up = data.crew.get(id)?.parent; up && !line.has(up); up = data.crew.get(up)?.parent) line.add(lead = up);
    // The server reads one recording at a time.
    await listing;
    let result, trouble;
    if (local && serial === generation) {
      try {
        result = await archive(lead);
      } catch (e) {
        trouble = e.message;
      }
    }
    if (serial !== generation) return;
    const shows = (reel) => reel?.frames.some((f) => f.workers.some((w) => w.id === id));
    if (!shows(result)) result = { frames: buffer.take() };
    if (shows(result)) project({ ...result, focus: id });
    else notice.textContent = trouble ?? `No snapshots of ${name}${local ? '' : ' from this visit. Saved session logs are local only'}.`;
  }
  async function recordings() {
    const serial = generation;
    if (data.replay || data.demo) {
      body.replaceChildren(hint(data.demo
        ? 'Return to OMP LIVE to replay actual sessions.'
        : 'Use the playback bar to step through snapshots, jump to the next recorded failure, handoff, approval, question or test pass, or go live.'));
      return;
    }
    notice = hint('');
    notice.role = 'status';
    const recent = button('Replay this visit', () => project({ frames: buffer.take() }));
    recent.disabled = !buffer.count;
    const status = hint(local ? 'Loading local recordings…' : 'Saved session logs are local only.');
    body.replaceChildren(notice, recent, hint('Up to 240 live snapshots since this page connected. No typing or assignment controls in replay.'), status);
    try {
      if (!local) return;
      const list = await archive();
      if (generation !== serial) return;
      status.textContent = list.length ? 'Saved sessions · most recent first' : 'No saved sessions found.';
      for (const entry of list) {
        const row = button(entry.name + ' · ' + entry.id.slice(-5), async () => {
          row.disabled = true;
          await thread(entry.id);
          row.disabled = false;
        });
        row.append(node('small', '', new Date(entry.at).toLocaleString()));
        body.append(row);
      }
    } catch (e) {
      status.textContent = e.message;
    }
  }
  function render() {
    if (page === 'replay') return (listing = recordings());
    if (page === 'notes') return wall.update(data.board, data.crew, data.names, data.actors);
    const nodes = ({ files, tests, mail })[page](data.board);
    // Avoid interrupting keyboard navigation when an unrelated tool updates.
    const next = nodes.map((n) => n.textContent).join('\n') + [...data.names.keys()].join();
    if (next === signature) return;
    signature = next;
    body.replaceChildren(...nodes);
    if (page === 'files') markFile();
  }
  function show(which) {
    generation++;
    page = which;
    title.textContent = titles[which];
    for (const tab of tabs) tab.setAttribute('aria-pressed', tab.dataset.page === page);
    signature = undefined;
    body.scrollTop = 0;
    unfold();
    if (page === 'notes') {
      wall.clear();
      body.replaceChildren(wall.root);
    }
    render();
    redraw();
  }
  for (const tab of tabs) tab.onclick = () => show(tab.dataset.page);
  el('shut').onclick = close;
  return {
    show,
    replayWorker,
    hide() { page = undefined; generation++; },
    file: () => page === 'files' && file(),
    update(board, workers, demo, replay, actors = []) {
      const counts = new Map();
      for (const w of workers) counts.set(w.name, (counts.get(w.name) ?? 0) + 1);
      const names = new Map(workers.map((w) => [w.id, counts.get(w.name) > 1 ? `${w.name} · ${w.id.slice(-5)}` : w.name]));
      data = { board, names, demo, replay, actors, crew: new Map(workers.map((w) => [w.id, w])) };
      if (page === 'replay') {
        const recent = body.querySelector('button');
        if (recent) recent.disabled = !buffer.count;
      } else if (page) render();
    },
  };
}
