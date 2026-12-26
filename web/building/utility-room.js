// The utility room: a front panel for everything in utilities.js. Its forms are built once
// and only their lists follow the office, so a snapshot never takes a choice away.
import { button, elapsed, h, reconcile, setText } from '../panels/attention.js';
import { duration } from '../crew/activity.js';
import { vitals } from '../crew/vitals.js';

const refind = 5000;

function options(select, rows) {
  const signature = JSON.stringify(rows);
  if (select.dataset.rows === signature) return;
  select.dataset.rows = signature;
  const { value } = select;
  select.replaceChildren(...rows.map(([id, text]) => new Option(text, id)));
  if (rows.some(([id]) => id === value)) select.value = value;
  select.disabled = !rows.length;
}
function field(text, control) {
  return h('label', 'util-field', h('span', '', text), control);
}
function section(title, ...children) {
  return h('section', 'util-section', h('h3', '', title), ...children);
}

export function utilityRoom(root, api, tools) {
  let view = api.getView(),
    people = [];
  const status = h('p', 'util-status');
  status.setAttribute('role', 'status');
  // A longer answer stays here. What changes the office is shown there instead.
  async function tell(reply) {
    setText(status, (await reply) ?? '');
  }
  function show(text) {
    api.close();
    tools.note(text);
  }

  // ——— Following ———
  const project = h('select'),
    focus = button('Focus on it', '', () => show(tools.focus(project.value))),
    chosen = new Set(),
    crew = h('div', 'util-crew'),
    together = button('Follow together', '', () => show(tools.follow([...chosen]))),
    clear = button('Light the whole office', '', () => {
      tools.clear();
      tell('The whole office is lit again.');
    });
  crew.setAttribute('role', 'group');
  crew.setAttribute('aria-label', 'Agents to follow together');
  crew.tabIndex = -1;
  const waits = h('div', 'util-waits'),
    noWaits = h('p', '', 'No open waits are recorded.');
  waits.tabIndex = -1;
  const watching = section('Watch a group',
    h('div', 'util-row', field('Project', project), focus, clear),
    h('p', '', 'Focus frames the project and dims everyone else. Requests stay bright, whoever they come from.'),
    crew, h('div', 'util-row', together));
  const chains = section('Who waits for whom', waits, noWaits);

  // ——— Handover ———
  const whom = h('select'),
    handOver = button('Copy handover', '', () => {
      const [kind, id] = [whom.value.slice(0, 1), whom.value.slice(2)];
      tell(tools.handover(kind === 'w' ? [id] : people.filter((w) => w.project === id).map((w) => w.id)));
    });
  const handing = section('Evidence handover', h('div', 'util-row', field('About', whom), handOver),
    h('p', '', 'Copies state, open requests, tests, file names and recent actions as text, with the gaps named. It goes to your clipboard and nowhere else.'));

  // ——— Health ———
  const feed = h('p'),
    test = button('Test the watcher', '', async () => {
      const start = performance.now();
      try {
        const reply = await fetch('./health', { signal: AbortSignal.timeout(5000) });
        tell(reply.ok ? `The watcher answered in ${Math.max(1, Math.round(performance.now() - start))} ms.` : `The watcher answered with error ${reply.status}.`);
      } catch {
        tell('The watcher did not answer within five seconds.');
      }
    }),
    body = h('tbody');
  body.tabIndex = -1;
  const heads = ['Agent', 'Signal', 'Last record', 'Failed', 'Typical call', 'Not reported'];
  const health = section('Session health', h('div', 'util-row', feed, test),
    h('div', 'util-table', h('table', '', h('thead', '', h('tr', '', ...heads.map((text) => h('th', '', text)))), body)),
    h('p', '', 'From the recent actions on this page. Failed counts results, typical call is the median. Silence is not proof that a session is stuck.'));

  // ——— Bookmarks ———
  const note = h('input'),
    add = button('Bookmark this moment', '', () => {
      tell(tools.mark(note.value));
      note.value = '';
      paintMoments();
    }),
    saved = h('ol', 'util-moments'),
    found = h('ol', 'util-moments'),
    noFound = h('p', '', 'No failure, approval or question in what this page has seen.');
  note.type = 'text';
  note.maxLength = 120;
  note.placeholder = 'Optional note';
  note.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) add.click();
  };
  saved.tabIndex = found.tabIndex = -1;
  const keeping = section('Incident bookmarks', h('div', 'util-row', field('Note', note), add), saved,
    h('h4', '', 'Seen since you opened the page'), found, noFound,
    h('p', '', 'This browser stores the time and your note. The replay itself lasts until the page closes, so make a cartridge to keep one.'));

  // ——— Screens ———
  const small = button('', '', () => tell(tools.pip.toggle())),
    desktop = button('Desktop mode', '', () => {
      api.close();
      tools.note(tools.ambient.start());
    }),
    link = button('Copy a link to this scene', '', () => tell(tools.link())),
    find = button('Find anything · Ctrl K', '', () => tools.palette()),
    smallHelp = h('p');
  const screens = section('Other screens', h('div', 'util-row', small, desktop, link, find), smallHelp,
    h('p', '', 'Desktop mode fills a spare screen, keeps it awake where the browser allows and names nobody. Scene links open the demo and never hold anything from your sessions.'));

  root.append(h('div', 'util-room', status, watching, chains, handing, health, keeping, screens));

  function paintCrew() {
    for (const id of chosen) if (!people.some((w) => w.id === id)) chosen.delete(id);
    reconcile(crew, people, ({ id }) => {
      const box = h('input');
      box.type = 'checkbox';
      box.onchange = () => {
        if (box.checked) chosen.add(id);
        else chosen.delete(id);
        together.disabled = !chosen.size;
      };
      return h('label', '', box, h('span'), h('small'));
    }, (node, w) => {
      setText(node.children[1], w.name);
      setText(node.children[2], w.project);
    }, crew);
    together.disabled = !chosen.size;
  }
  function paintWaits() {
    const known = new Map(people.map((w) => [w.id, w.name]));
    const rows = people
      .map((w) => ({ id: w.id, name: w.name, ahead: (w.waitingFor ?? []).filter((id) => known.has(id)) }))
      .filter((row) => row.ahead.length);
    reconcile(waits, rows, ({ id }) => button('', '', () => show(tools.spotlight(id))), (node, { name, ahead }) =>
      setText(node, `${name} → ${ahead.slice(0, 3).map((id) => known.get(id)).join(', ')}${ahead.length > 3 ? ` and ${ahead.length - 3} more` : ''}`), waits);
    noWaits.hidden = rows.length > 0;
  }
  function paintHealth() {
    const { line } = tools,
      ago = (at) => elapsed(view.now - at);
    setText(feed,
      view.demo ? 'The demo needs no connection.'
      : view.replay ? 'A recording. These are its sessions, not the live ones.'
      : `${view.online ? 'Connected' : 'No signal'} for ${elapsed(Date.now() - line.since)} · ${line.drops} ${line.drops === 1 ? 'interruption' : 'interruptions'} since the page opened${line.changed ? ` · last change ${ago(line.changed)} ago` : ''}`);
    const names = new Map(people.map((w) => [w.id, w.name]));
    reconcile(body, vitals(people, view.now), ({ id }) => {
      const open = button('', '', () => {
        api.close();
        api.select(id);
      });
      return h('tr', '', h('td', '', open), ...heads.slice(1).map(() => h('td')));
    }, (row, v) => {
      row.dataset.kind = v.kind;
      const [who, ...cells] = row.children;
      setText(who.firstChild, names.get(v.id));
      const texts = [v.text, `${ago(v.at)} ago`, v.results ? `${v.failures} of ${v.results}` : '—',
        v.median === undefined ? '—' : duration(v.median), v.missing.join(', ') || '—'];
      texts.forEach((text, i) => setText(cells[i], text));
    }, body);
  }
  let foundAt = -Infinity;
  function paintMoments() {
    reconcile(saved, tools.moments.list().map((row) => ({ ...row, key: String(row.at) })), ({ at }) => {
      const remove = button('×', '', () => {
        tools.moments.remove(at);
        paintMoments();
      });
      remove.setAttribute('aria-label', 'Remove this bookmark');
      const go = (room) => {
        const text = tools.revisit(at, room);
        if (tools.moments.frames(at)) tools.note(text);
        else tell(text);
      };
      return h('li', '', h('time', '', new Date(at).toLocaleString()), h('span'),
        button('Replay', '', () => go()), button('Make a cartridge', '', () => go('arcade')), remove);
    }, (row, { note: text }) => setText(row.children[1], text), saved);
    if (performance.now() - foundAt < refind) return;
    foundAt = performance.now();
    const names = new Map(people.map((w) => [w.id, w.name]));
    const rows = tools.moments.found().map((m) => ({ ...m, key: `${m.id}:${m.at}:${m.kind}` }));
    reconcile(found, rows, ({ at, label }) =>
      h('li', '', h('time', '', new Date(at).toLocaleTimeString()), h('span'),
        button('Bookmark', '', () => {
          tell(tools.mark(label, at));
          paintMoments();
        })), (row, { id, label }) => setText(row.children[1], [label, names.get(id)].filter(Boolean).join(' · ')), found);
    noFound.hidden = rows.length > 0;
  }
  function update(next) {
    view = next;
    people = tools.people();
    const known = tools.projects();
    options(project, known.map((name) => [name, name]));
    options(whom, [...people.map((w) => [`w:${w.id}`, `${w.name} · ${w.project}`]), ...known.map((name) => [`p:${name}`, `Everyone in ${name}`])]);
    focus.disabled = !known.length;
    clear.hidden = !tools.lens;
    handOver.disabled = !people.length || (!view.local && !view.demo);
    handOver.title = !view.local && !view.demo ? 'Only on the computer that runs the sessions' : '';
    small.disabled = !tools.pip.supported;
    setText(small, tools.pip.open ? 'Close the small window' : 'Small window above other apps');
    setText(smallHelp, tools.pip.supported ? 'The small window keeps moving while this tab is in the background. Keep the tab open.'
      : 'This browser cannot keep a page above other windows. Chrome and Edge on a computer can.');
    paintCrew();
    paintWaits();
    paintHealth();
    paintMoments();
  }
  update(view);
  return {
    update,
    destroy() {
      root.replaceChildren();
    },
  };
}
