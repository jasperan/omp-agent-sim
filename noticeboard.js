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

export function noticeboard({ close, select, redraw, project, buffer }) {
  const body = el('board-body'), title = el('board-title'), tabs = document.querySelectorAll('.shelves button');
  let page, data, chosen, generation = 0, signature;
  const name = (w) => data.names.get(w.id);
  const link = (w) => button(name(w), () => select(w.id));
  const section = (w, at) => node('div', 'board-line', link(w), clock(at));
  const file = () => data.board.shared.find((f) => f.key === chosen) ?? data.board.shared[0];
  const local = ['127.0.0.1', 'localhost'].includes(location.hostname);

  function notes({ plans }) {
    if (!plans.length) return [hint('No checklist reported by this crew yet.')];
    const nodes = [];
    for (const w of plans) {
      const { at, total, done, items } = w.checklist;
      nodes.push(section(w, at), hint(`${done}/${total} items done · last report`));
      if (!items?.length) continue;
      const list = node('ol', 'pins');
      for (const [i, item] of items.entries()) {
        const status = { done: 'Done', active: 'In progress', pending: 'Open' }[item.status];
        list.append(node('li', item.status, node('b', '', status), item.text || `Item ${i + 1}`));
      }
      nodes.push(list);
      if (!items[0].text) nodes.push(hint('Note text is local only.'));
    }
    return nodes;
  }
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
  async function recordings() {
    const serial = generation;
    if (data.replay || data.demo) {
      body.replaceChildren(hint(data.demo ? 'Return to OMP LIVE to replay actual sessions.' : 'Use the playback bar to step through snapshots or go live.'));
      return;
    }
    const recent = button('Replay this visit', () => project({ frames: buffer.take() }));
    recent.disabled = !buffer.count;
    const status = hint(local ? 'Loading local recordings…' : 'Saved session logs are local only.');
    body.replaceChildren(recent, hint('Up to 240 live snapshots since this page connected. No typing or assignment controls in replay.'), status);
    try {
      if (!local) return;
      const list = await archive();
      if (generation !== serial) return;
      status.textContent = list.length ? 'Saved sessions · most recent first' : 'No saved sessions found.';
      const message = hint('');
      message.role = 'status';
      body.append(message);
      for (const entry of list) {
        const row = button(entry.name + ' · ' + entry.id.slice(-5), async () => {
          row.disabled = true;
          message.textContent = 'Reading session…';
          try {
            const result = await archive(entry.id);
            if (serial !== generation) return;
            if (!result.frames.length) message.textContent = 'No recorded activity in this session.';
            else project(result);
          } catch (e) {
            message.textContent = e.message;
          } finally {
            row.disabled = false;
          }
        });
        row.append(node('small', '', new Date(entry.at).toLocaleString()));
        body.append(row);
      }
    } catch (e) {
      status.textContent = e.message;
    }
  }
  function render() {
    if (page === 'replay') return recordings();
    const nodes = ({ notes, files, tests, mail })[page](data.board);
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
    render();
    redraw();
  }
  for (const tab of tabs) tab.onclick = () => show(tab.dataset.page);
  el('shut').onclick = close;
  return {
    show,
    hide() { page = undefined; generation++; },
    file: () => page === 'files' && file(),
    update(board, workers, demo, replay) {
      const counts = new Map();
      for (const w of workers) counts.set(w.name, (counts.get(w.name) ?? 0) + 1);
      const names = new Map(workers.map((w) => [w.id, counts.get(w.name) > 1 ? `${w.name} · ${w.id.slice(-5)}` : w.name]));
      data = { board, names, demo, replay };
      if (page === 'replay') {
        const recent = body.querySelector('button');
        if (recent) recent.disabled = !buffer.count;
      } else if (page) render();
    },
  };
}
