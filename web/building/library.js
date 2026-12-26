// The knowledge library: solutions with their evidence, passed on by hand, and graphs that
// run for real. Everything is kept in Oracle once the viewer has connected it. In the demo
// and in replays the shelves stay closed and nothing is asked of the server.
import { button, h, setText } from '../panels/attention.js';
import { playable } from './cartridge.js';
import { brief, passes, shelvesOf, sinceEvidence } from './proof.js';
import { requestVault, vaultHere } from './vault.js';

const clock = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const when = (at) => clock.format(at);
const percent = new Intl.NumberFormat('en-US', { style: 'percent' });
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const setup = ['npm run vault:install', 'npm run vault:configure', 'npm run vault:model -- model.onnx', 'npm run vault:doctor', 'AFTER_HOURS_VAULT=1 npm start'];

function field(label, control, hint) {
  return h('label', 'library-field', h('span', '', label), control, ...(hint ? [h('small', '', hint)] : []));
}
function input(name, most, { area, required, placeholder = '' } = {}) {
  const node = h(area ? 'textarea' : 'input');
  Object.assign(node, { name, maxLength: most, required: !!required, placeholder, autocomplete: 'off' });
  if (area) node.rows = area;
  return node;
}
function form(className, submit, ...children) {
  const node = h('form', className, ...children);
  node.onsubmit = (e) => {
    e.preventDefault();
    submit(e.submitter);
  };
  return node;
}
function submit(label) {
  const node = h('button', '', label);
  node.type = 'submit';
  return node;
}

export function mount(root, { getView, announce, play }) {
  const sheet = h('link');
  sheet.rel = 'stylesheet';
  sheet.href = new URL('../styles/library.css', import.meta.url);
  const gone = new AbortController();
  const ask = (action, payload) => requestVault(action, payload, { signal: gone.signal });
  let view = getView(), state = 'new', // new, asking, closed, open
    items = [], stored = [], shelves = [], runs = [], seen, roster;

  // ---- Closed ----
  const why = h('p'), retry = button('Look again', '', () => look());
  const commands = h('pre', 'library-setup', setup.join('\n'));
  commands.tabIndex = 0;
  const closed = h('section', '',
    h('h3', '', 'The shelves are closed'), why,
    h('p', '', 'Connected to Oracle AI Database, this room keeps solutions together with the test runs behind them. Search them by meaning, copy one for an agent, or hand it to another project. It is off by default, and only what you approve is stored.'),
    h('h4', '', 'To open it, from a checkout of After Hours'), commands,
    h('p', '', 'It needs uv, a database user of its own and an embedding model. The model file is an ONNX export with its tokenizer built in, such as all-MiniLM-L6-v2. Skip that step if another database user shares a model with this one. If something is missing, the doctor prints the SQL for both.'), retry);

  // ---- Shelves ----
  const status = h('p', 'library-status');
  status.setAttribute('role', 'status');
  const shelf = h('select'), query = input('query', 400, { placeholder: 'What went wrong, in your own words' }), stale = h('input'), results = h('ol', 'library-list');
  query.type = 'search';
  stale.type = 'checkbox';
  const about = h('p', 'library-status');
  shelf.onchange = () => {
    pickEvidence();
    search();
  };
  stale.onchange = () => search();
  const finder = form('library-tools', () => search(),
    field('Shelf', shelf), field('Search', query), h('label', '', stale, ' Include stale'), submit('Search'));
  const here = () => shelves.find(({ scope }) => scope === shelf.value);

  // ---- A new package ----
  const proof = h('fieldset', 'library-proof'), preview = h('div', 'library-preview');
  const write = form('library-form', (by) => prepare(by),
    field('Title', input('title', 120, { required: true })),
    field('Problem', input('problem', 1000, { area: 2 })),
    field('Solution', input('solution', 12_000, { area: 7, required: true })),
    h('div', 'library-pair',
      field('Applies to', input('applies', 200, { placeholder: 'Node 22, Linux' })),
      field('Version', input('version', 80, { placeholder: 'Commit or release' }))),
    field('Tags', input('tags', 200), 'Up to eight, separated by commas.'), proof, submit('Prepare'));
  const adding = h('details', '', h('summary', '', 'Add a package'), write, preview);
  let replaces;

  // ---- Graphs that run ----
  const lessons = h('ol', 'library-list'), run = h('div', 'library-run'), earlier = h('ul', 'library-actions');
  const past = h('section', '', h('h4', '', 'Earlier runs, read back from Oracle'), earlier);
  past.hidden = true;
  run.tabIndex = -1;
  const open = h('div', 'library',
    h('h3', '', 'Shelves'), finder, about, status, results, adding,
    h('h3', '', 'Run it for real'),
    h('p', '', 'Six small LangGraph graphs. Every step you see was saved by OracleSaver before the next one began. They use made-up facts, and no model is called.'),
    lessons, run, past);
  closed.hidden = open.hidden = true;
  root.append(sheet, closed, open);

  // ---- Doing things ----
  // One request per control at a time. A failure is said where the viewer is looking.
  async function act(control, doing, work, place = status) {
    if (control?.disabled) return;
    if (control) control.disabled = true;
    setText(place, doing);
    delete place.dataset.failed;
    try {
      const said = await work();
      if (!gone.signal.aborted) setText(place, said ?? '');
    } catch (error) {
      if (gone.signal.aborted) return;
      setText(place, error.message);
      place.dataset.failed = '';
    } finally {
      if (control) control.disabled = false;
    }
  }
  const shut = () => (view.demo ? 'You’re in the demo, which never connects to a database.'
    : view.replay ? 'You’re watching a recording. Go back to the live office to open the shelves.'
      : view.local === false || !vaultHere() ? 'The library only opens on the computer that runs After Hours.' : undefined);

  async function look() {
    state = 'asking';
    retry.disabled = true;
    setText(why, 'Asking the server…');
    try {
      const { enabled, ready, reason } = await ask('status');
      state = ready ? 'open' : 'closed';
      setText(why, enabled ? reason ?? '' : 'No database is connected.');
    } catch (error) {
      if (gone.signal.aborted) return;
      state = 'closed';
      setText(why, error.message);
    }
    if (gone.signal.aborted) return;
    retry.disabled = false;
    show();
    if (state !== 'open') return;
    act(null, 'Opening the shelves…', async () => {
      ({ items: stored } = await ask('listShelves'));
      fillShelves();
      const { items: graphs } = await ask('listShowcases');
      lessons.replaceChildren(...graphs.map(lesson));
      await listRuns();
      return find();
    });
  }
  // One shelf for each checkout that the journal has seen at work or that has been filled.
  function fillShelves() {
    shelves = shelvesOf(view.events ?? [], view.workers, stored);
    const sign = JSON.stringify(shelves.map(({ scope, label }) => [scope, label]));
    if (sign !== shelf.dataset.sign) {
      const chosen = shelf.value;
      shelf.dataset.sign = sign;
      shelf.replaceChildren(...shelves.map(({ scope, label }) => new Option(label, scope)));
      // Whoever is in the office now most likely brought the question.
      shelf.value = (shelves.find(({ scope }) => scope === chosen) ?? shelves.find(({ who }) => who.length) ?? shelves[0])?.scope ?? '';
    }
    pickEvidence();
  }

  const search = () => act(finder.querySelector('[type=submit]'), 'Searching…', find);
  async function find() {
    if (!shelf.value) {
      results.replaceChildren();
      return 'No shelves yet. A checkout gets one once the journal has seen somebody work in it.';
    }
    const asked = query.value.trim(), scope = shelf.value;
    const found = await ask('searchPackages', { scope, query: asked, stale: stale.checked });
    if (scope !== shelf.value) return;
    items = found.items;
    results.replaceChildren(...items.map(card));
    return items.length ? `${count(items.length, 'package')}${asked ? ', nearest meaning first' : ', newest first'}`
      : asked ? 'Nothing on this shelf yet.' : 'This shelf is empty. Add a package below.';
  }

  const stamps = (item) => {
    const own = item.evidence.findLast(({ scope }) => scope === item.scope), other = item.evidence.at(-1);
    return [
      own ? `Tests passed ${when(own.at)}, seen by the journal` : other ? `Tests passed ${when(other.at)}, but in another checkout` : 'Unverified: no test run attached',
      item.checkedAt && `Checked by hand ${when(item.checkedAt)}`,
      item.status === 'stale' && `Stale: ${item.reason}`,
      item.uses ? `Used ${count(item.uses, 'time')}` : 'Not used yet',
      item.from && `Copied from ${shelves.find(({ scope }) => scope === item.from.scope)?.label ?? item.from.project}`,
      item.score !== undefined && `${percent.format(item.score)} similar`,
    ].filter(Boolean).join(' · ');
  };
  // What the records say about its files since, in words, and whether that is a warning.
  function since(item) {
    const found = sinceEvidence(item, { events: view.events ?? [], partial: view.partial }),
      after = item.checkedAt ? 'after its last check' : 'after its tests began';
    if (found?.kind === 'changed') return [`A file behind this was edited ${when(found.at)}, ${after}.`, true];
    if (found?.kind === 'unnamed') return [`Something in this checkout was edited ${when(found.at)}, ${after}. The record doesn’t say which file.`, true];
    if (found) return ['The records are incomplete, so its files may have been edited since.', true];
    if (item.evidence.some(({ scope }) => scope === item.scope)) return ['No later edit to its files is recorded.', false];
    return [item.evidence.length ? 'Its tests ran in another checkout. Nothing here has confirmed it.' : 'Nothing recorded backs this up. Treat it as somebody’s word.', true];
  }
  const facts = (item) => h('dl', 'library-facts', ...[
    ['Applies to', item.applies], ['Version', item.version], ['Tags', item.tags.join(', ')], ['Saved', item.savedAt && when(item.savedAt)],
  ].filter(([, text]) => text).map(([term, text]) => h('div', '', h('dt', '', term), h('dd', '', text))));
  const words = (item) => [
    ...(item.problem ? [h('h4', '', 'Problem'), h('p', 'library-text', item.problem)] : []),
    h('h4', '', 'Solution'), h('p', 'library-text', item.solution), facts(item)];

  function card(item) {
    const node = h('li', 'library-card'), note = h('p', 'library-status'), stamp = h('small', '', stamps(item));
    note.setAttribute('role', 'status');
    node.dataset.status = item.status;
    const { scope, id } = item;
    const again = (next) => {
      items = items.map((old) => (old.id === id ? next : old));
      const fresh = card(next);
      node.replaceWith(fresh);
      const details = fresh.querySelector('details');
      details.open = true;
      details.firstChild.focus();
    };
    const doing = (label, busy, work) => {
      const control = button(label, '', () => act(control, busy, work, note));
      return control;
    };
    const copy = doing('Copy for an agent', 'Copying…', async () => {
      await navigator.clipboard.writeText(brief(item)).catch(() => {
        throw new Error('The browser did not allow copying. Nothing was counted.');
      });
      const { package: used } = await ask('usePackage', { scope, id });
      Object.assign(item, used);
      setText(stamp, stamps(item));
      return 'Copied. Paste it into a message or a task.';
    });
    const target = h('select');
    target.setAttribute('aria-label', 'Checkout to hand it to');
    target.append(...shelves.filter((other) => other.scope !== scope).map((other) => new Option(other.label, other.scope)));
    const hand = doing('Hand over', 'Copying it to the other shelf…', async () => {
      const to = shelves.find((other) => other.scope === target.value);
      await ask('handPackage', { scope, id, to: to.scope, toProject: to.project });
      item.uses++;
      setText(stamp, stamps(item));
      return `${to.label} has its own copy now.`;
    });
    const reason = input('reason', 200, { placeholder: 'Why it no longer holds' });
    reason.setAttribute('aria-label', 'Why it is stale');
    const retire = doing('Mark stale', 'Marking it…', async () => {
      if (!reason.value.trim()) throw new Error('Say why, so that the next reader knows.');
      again({ ...(await ask('markPackage', { scope, id, status: 'stale', reason: reason.value })).package });
    });
    const newer = runs[0]?.at > Math.max(0, ...item.evidence.filter((run) => run.scope === scope).map(({ at }) => at)) ? runs[0] : undefined;
    const renew = doing(newer ? 'Attach the latest passing tests' : 'I checked, it still holds', 'Saving…', async () => {
      again((await ask('markPackage', { scope, id, status: 'current', evidence: newer ? [newer.event] : [] })).package);
    });
    const revise = button('Write a new version', '', () => {
      for (const name of ['title', 'problem', 'solution', 'applies', 'version']) write.elements[name].value = item[name] ?? '';
      write.elements.tags.value = item.tags.join(', ');
      replaces = { scope, id };
      preview.replaceChildren(h('p', '', `This will replace “${item.title}”, which is then marked stale.`));
      adding.open = true;
      write.elements.solution.focus();
    });
    let sure = false;
    const remove = doing('Remove', '', async () => {
      if (!sure) {
        sure = true;
        remove.textContent = 'Remove for good';
        return 'Press again to delete it from Oracle.';
      }
      await ask('removePackage', { scope, id });
      items = items.filter((old) => old.id !== id);
      node.remove();
      setText(status, `Removed “${item.title}”.`);
      query.focus();
    });
    const [doubt, warn] = item.status === 'current' ? since(item) : [];
    const body = h('div', 'library-body', ...words(item),
      ...(doubt ? [h('p', warn ? 'library-warning' : '', doubt)] : []),
      h('div', 'library-actions', copy, revise, ...(target.options.length ? [h('span', '', target, hand)] : [])),
      h('div', 'library-actions', ...(item.status === 'stale' ? [renew] : [...(newer ? [renew] : []), h('span', '', reason, retire)]), remove), note);
    if (item.status === 'stale') hand.disabled = true;
    node.append(h('details', '', h('summary', '', h('strong', '', item.title), stamp), body));
    return node;
  }

  // ---- Adding ----
  function pickEvidence() {
    const chosen = new Set([...proof.querySelectorAll('input:checked')].map(({ value }) => value));
    const place = here(), twins = shelves.filter(({ project }) => project === place?.project).length > 1;
    setText(about, !place ? '' : [place.who.length ? `Here now: ${place.who.join(', ')}.` : 'Nobody from this checkout is here now.',
      twins && `Another checkout is also named ${place.project}. They share nothing unless you hand it over.`].filter(Boolean).join(' '));
    runs = passes(view.events ?? [], shelf.value);
    proof.replaceChildren(h('legend', '', 'Evidence'), ...(runs.length ? runs.map((run) => {
      const box = h('input');
      box.type = 'checkbox';
      box.value = run.event;
      box.checked = chosen.has(run.event);
      const who = view.workers.find(({ id }) => id === run.worker)?.name ?? 'Someone who left';
      return h('label', '', box, ` ${who}: tests passed ${new Date(run.at).toLocaleString()}`,
        ...(run.during ? [h('small', '', ` ${count(run.during, 'edit')} made while it ran, which it may have missed`)] : []));
    }) : [h('p', '', 'The journal has no passing test run for this checkout. You can still add the package. It will be marked unverified.')]));
  }
  function prepare(control) {
    const said = h('p', 'library-status');
    said.setAttribute('role', 'status');
    preview.replaceChildren(said);
    act(control, 'Masking anything that looks like a secret…', async () => {
      const value = (name) => write.elements[name].value;
      const place = here();
      if (!place) throw new Error('Choose a shelf first.');
      const picked = runs.filter((run) => proof.querySelector(`input[value="${CSS.escape(run.event)}"]`)?.checked);
      const { ticket, masked, preview: item } = await ask('preparePackage', {
        scope: place.scope, project: place.project, title: value('title'), problem: value('problem'), solution: value('solution'), applies: value('applies'), version: value('version'),
        tags: value('tags').split(',').map((tag) => tag.trim()).filter(Boolean), evidence: picked.map(({ event }) => event),
        ...(replaces?.scope === place.scope && { replaces: replaces.id }),
      });
      const yes = button('Put it on the shelf', '', () => act(yes, 'Saving…', async () => {
        await ask('approvePackage', { ticket });
        replaces = undefined;
        write.reset();
        preview.replaceChildren();
        adding.open = false;
        ({ items: stored } = await ask('listShelves'));
        fillShelves();
        query.value = '';
        setText(status, `Saved “${item.title}”. ${await find()}`);
        announce(`Saved ${item.title}`);
        shelf.focus();
      }, said));
      const no = button('Discard', '', () => act(no, 'Discarding…', async () => {
        await ask('discardPackage', { ticket });
        preview.replaceChildren();
        write.elements.title.focus();
      }, said));
      preview.replaceChildren(h('h4', '', `${item.title} · for ${place.label}`), ...words(item),
        h('p', '', item.evidence.length ? `${count(item.evidence.length, 'passing test run')} attached, confirmed by the server’s journal.` : 'Unverified: no test run attached.'),
        h('p', '', `${masked ? `${count(masked, 'part')} looked like a secret or personal detail and became “…”.` : 'Nothing looked like a secret.'} Read it through. Masking can miss things.`),
        h('div', 'library-actions', yes, no), said);
      yes.focus();
      return 'Not on the shelf until you say so. An unanswered draft is deleted after a day.';
    }, said);
  }

  // ---- Running graphs ----
  function lesson({ id, title, teaches, ask: opening }) {
    const text = opening && input('input', 200, { required: true });
    if (text) {
      text.value = opening.input;
      text.setAttribute('aria-label', opening.text);
    }
    const node = form('library-tools', (control) => advance(control, 'startShowcase', { showcase: id, ...(text && { input: text.value }) }),
      ...(text ? [field(opening.text, text)] : []), submit('Run'));
    return h('li', 'library-card', h('strong', '', title), h('p', '', teaches), node);
  }
  async function listRuns() {
    const { items: runs } = await ask('listCheckpoints');
    past.hidden = !runs.length;
    // One without a date is the operator's own graph. It can be watched, not answered.
    earlier.replaceChildren(...runs.map(({ id, title, at }) => {
      const open = button(at ? `${title}, ${new Date(at).toLocaleString()}` : title, '', () =>
        (at ? advance(open, 'readShowcase', { run: id }) : act(open, 'Reading its checkpoints…', () => watchRun(id))));
      return h('li', '', open);
    }));
  }
  async function watchRun(id) {
    const { cartridge } = await ask('loadCheckpoint', { id });
    play(playable(cartridge));
  }
  function advance(control, action, payload) {
    const said = h('p', 'library-status');
    said.setAttribute('role', 'status');
    run.append(said);
    act(control, 'Running…', async () => {
      const result = await ask(action, payload);
      paintRun(result);
      run.focus();
      if (action === 'startShowcase') await listRuns();
    }, said);
  }
  function paintRun({ run: id, title, status: at, steps, ask: next, result }) {
    const said = h('p', 'library-status');
    said.setAttribute('role', 'status');
    const watch = button('Watch it in the office', '', () => act(watch, 'Reading its checkpoints…', () => watchRun(id), said));
    const forget = button('Delete this run', '', () => act(forget, 'Deleting…', async () => {
      await ask('removeShowcase', { run: id });
      run.replaceChildren(h('p', '', 'The run and its checkpoints are gone.'));
      run.focus();
      await listRuns();
    }, said));
    const answers = next && h('div', 'library-ask', h('p', '', next.text),
      ...(next.input ? [answer(next, id)] : []),
      h('div', 'library-actions', ...(next.choices ?? []).map((choice) => {
        const pick = button(choice, '', () => advance(pick, 'continueShowcase', { run: id, input: choice }));
        return pick;
      })));
    run.replaceChildren(
      h('h4', '', `${title} · ${{ waiting: 'waiting for you', broken: 'stopped by an error', done: 'finished' }[at]}`),
      h('ol', 'library-steps', ...steps.map(({ label }) => h('li', '', label))),
      ...(result ? [h('div', 'library-lines', ...result.lines.map((line) => h('p', '', line))),
        h('dl', 'library-facts', ...result.facts.map(({ label, value }) => h('div', '', h('dt', '', label), h('dd', '', value))))] : []),
      ...(answers ? [answers] : []), h('div', 'library-actions', watch, forget), said);
  }
  function answer(next, id) {
    const text = input('input', 200, { required: true, placeholder: next.input });
    text.setAttribute('aria-label', next.text);
    return form('library-tools', (control) => advance(control, 'continueShowcase', { run: id, input: text.value }), text, submit('Send'));
  }

  // ---- Keeping up ----
  function show() {
    const reason = shut();
    if (reason) setText(why, reason);
    open.hidden = !!reason || state !== 'open';
    closed.hidden = !open.hidden;
    retry.hidden = !!reason;
  }
  return {
    update(next) {
      const before = view;
      view = next;
      if (!shut() && (state === 'new' || (state === 'closed' && (before.demo || before.replay)))) look();
      show();
      if (open.hidden) return;
      const crew = view.workers.map(({ id, name, absent }) => `${id} ${name} ${absent}`).join('\n');
      if (view.events === seen && crew === roster) return;
      // Not while somebody is choosing.
      if (proof.contains(document.activeElement) || document.activeElement === shelf) return;
      seen = view.events;
      roster = crew;
      fillShelves();
    },
    destroy() {
      gone.abort();
      sheet.remove();
      closed.remove();
      open.remove();
    },
  };
}
