// The Academy: what the journal proves about each worker, a training arena for
// tasks repeated under one set of rules, and who has done similar work before.
import { duration } from '../crew/activity.js';
import { enough, jobs, least, liveTail, profileOf, recommend, tracks, turnsOf } from './academy-record.js';
import { budgets, checks, compare, factors, review, storable, templates } from './academy-arena.js';
import { cleanDrill, createStore, maxBrief, maxTitle, newId } from './academy-store.js';
import { paintPin, pinOf, pins, tierOf, wearPin } from './academy-pins.js';
import { figure } from './academy-art.js';

const plural = (n, one, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const percent = (p) => `${Math.round(p * 100)}%`;
const dollars = [2, 4].map((digits) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: digits, maximumFractionDigits: digits }));
const money = (n) => dollars[n > 0 && n < 0.1 ? 1 : 0].format(n);
const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const gone = new Set(['finished', 'stopped', 'offline']);
const outcomeNames = {
  passed: 'Passed', failed: 'Failed', unproven: 'Not proven', running: 'Running', waiting: 'Waiting for the assignment', lost: 'No longer in the journal',
};
const marks = { passed: '✓', failed: '×', unproven: '?' };
const bonds = { lead: 'worked for them', subagent: 'worked for this one', mail: 'exchanged messages', wait: 'waited for them', files: 'changed the same files' };
const measures = {
  proven: ['Changes proven by tests', 'Ended turns with edits, where the last test run passed and began after them all'],
  tests: ['Test runs passed', 'Of the runs with a confirmed result'],
  repaired: ['Failures repaired', 'The same action failed and later worked'],
  calls: ['Tool calls that worked', 'A failed call can be a sound experiment'],
  finished: ['Turns finished', 'Not stopped or interrupted. Finishing is not succeeding'],
};
const pageSize = 24;

function h(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children.filter((c) => c !== undefined && c !== false && c !== ''));
  return node;
}
function button(label, run, className = '') {
  const node = h('button', className, label);
  node.type = 'button';
  node.onclick = run;
  return node;
}
function keyed(key, node) {
  node.dataset.key = key;
  return node;
}
const hint = (...text) => h('p', 'ac-hint', ...text);
const field = (label, control, note) => h('label', 'ac-field', h('span', '', label), control, note && h('small', '', note));
// Fills a menu without losing the choice, even if that is no longer on offer.
function fill(list, entries, missing = 'No longer available') {
  const chosen = list.value;
  const all = chosen && !entries.some(([value]) => value === chosen) ? [...entries, [chosen, missing]] : entries,
    key = JSON.stringify(all);
  if (list.dataset.entries === key) return;
  list.dataset.entries = key;
  list.replaceChildren(...all.map(([value, label]) => new Option(label, value)));
  list.value = chosen;
}
// A part of the page that is rebuilt only when what it shows has changed. It
// keeps the focus, unsaved input and whatever was unfolded.
function zone(className) {
  const node = h('div', className);
  let last;
  return {
    node,
    show(state, build) {
      const next = JSON.stringify(state);
      if (next === last) return;
      last = next;
      const focused = node.contains(document.activeElement) ? document.activeElement.dataset.key : undefined,
        open = new Set([...node.querySelectorAll('details[open]')].map((d) => d.dataset.key)),
        drafts = [...node.querySelectorAll('input[data-key]:not([type=checkbox]), select[data-key]')].filter((n) => n.value !== (n.defaultValue ?? ''));
      node.replaceChildren(...build().filter(Boolean));
      for (const n of node.querySelectorAll('input, select')) {
        const draft = drafts.find((d) => d.dataset.key === n.dataset.key);
        if (draft && (n.matches('input') || [...n.options].some((o) => o.value === draft.value))) n.value = draft.value;
      }
      for (const d of node.querySelectorAll('details')) if (open.has(d.dataset.key)) d.open = true;
      if (focused) [...node.querySelectorAll('[data-key]')].find((n) => n.dataset.key === focused)?.focus({ preventScroll: true });
    },
  };
}
// A share on a ruler from 0 to 100: a notch for the count, a band for the range
// the true rate plausibly lies in. A short record has a wide band.
function ruler({ k, n, p, low, high }) {
  if (!n) return h('span', 'ac-none', 'Nothing recorded');
  const band = h('i', 'ac-band'),
    notch = h('i', 'ac-notch');
  band.style.left = percent(low);
  band.style.width = `${(high - low) * 100}%`;
  notch.style.left = percent(p);
  const node = h('span', 'ac-ruler', band, notch);
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', `${percent(p)}, 95% interval ${percent(low)} to ${percent(high)}`);
  node.title = `${k} of ${n}. 95% interval ${percent(low)} to ${percent(high)}`;
  return node;
}
function pinArt(pin, blank) {
  const canvas = h('canvas', 'ac-pin');
  canvas.width = 13;
  canvas.height = 14;
  canvas.setAttribute('aria-hidden', 'true');
  paintPin(canvas.getContext('2d'), pin, 6, 5, blank);
  return canvas;
}

export function mount(root, api) {
  const link = h('link');
  link.rel = 'stylesheet';
  link.href = new URL('../styles/academy.css', import.meta.url).href;

  let view = api.getView();
  const store = createStore(() => ({ place: api.storage, mode: view.replay ? 'replay' : view.demo ? 'demo' : 'live' }));
  let page = 'records',
    data = { turns: [], units: [], byWorker: new Map(), names: new Map() },
    state = store.read(),
    rows = new Map(), // Drill -> its runs as they stand now
    source, // What `data` was made from
    unit, // Whose record is open
    drill, // Which drill is open
    editing = false,
    limit = pageSize,
    by = Object.keys(factors);
  const tried = new Map(); // Pins tried on in the demo

  const cover = hint(),
    pane = h('div', 'ac-pane'),
    notice = h('p', 'ac-notice');
  notice.setAttribute('role', 'status');
  const tabs = Object.entries({ records: 'Crew records', arena: 'Training arena', match: 'Who has done this' }).map(([key, label]) => {
    const tab = button(label, () => turn(key));
    tab.dataset.page = key;
    return tab;
  });
  const bar = h('div', 'ac-tabs', ...tabs);
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Academy sections');
  const shell = h('div', 'ac', bar, cover, notice, pane);
  // Typing here is not a shortcut of the office.
  shell.onkeydown = (e) => {
    if (e.key !== 'Escape' && e.target.matches('input, textarea, select')) e.stopPropagation();
  };
  root.append(link, shell);

  function say(text) {
    notice.textContent = text;
    if (text) api.announce(text);
  }
  function save(edit) {
    if (!store.change(edit)) say('This browser refused to store that. It lasts until the page closes.');
    state = store.read();
    refresh(true);
  }
  const name = (id) =>
    data.names.get(id) ?? state.links.find((l) => l.members.includes(id))?.label ??
    (state.runs.find((r) => r.worker === id)?.label || `Session ${id.slice(-5)}`);
  const scopeOf = (t) => t.scope ?? t.project;
  const turnLabel = (t) =>
    `${when.format(t.start)} · ${name(t.worker)} · ${duration((t.end ?? t.last) - t.start)}${t.edits ? ` · ${plural(t.edits, 'edit')}` : ''}`;
  const projects = () => {
    const found = new Map(data.turns.map((t) => [scopeOf(t), t.project])),
      count = new Map();
    for (const label of found.values()) count.set(label, (count.get(label) ?? 0) + 1);
    // Two checkouts can carry the same name.
    return [...found].map(([scope, label]) => [scope, count.get(label) > 1 ? `${label} · ${scope.slice(0, 5)}` : label]).sort((a, b) => a[1].localeCompare(b[1]));
  };

  // ---- Evidence ----
  function gather() {
    const { events = [], workers } = view;
    if (source?.events === events && source.workers === workers && (!view.replay || source.now === view.now)) return false;
    const known = view.replay ? events.filter((e) => e.at <= view.now) : events,
      tail = liveTail(workers, known, view.demo),
      stamp = `${known.length} ${tail.length} ${tail.at(-1)?.at} ${workers.map((w) => `${w.id} ${w.name} ${w.state}`).join()}`;
    const same = source?.events === events && source.stamp === stamp;
    source = { events, workers, now: view.now, stamp };
    if (same) return false;
    const turns = turnsOf([...known, ...tail]),
      counts = new Map();
    for (const w of workers) counts.set(w.name, (counts.get(w.name) ?? 0) + 1);
    data = {
      turns,
      since: turns[0]?.start,
      names: new Map(workers.map((w) => [w.id, counts.get(w.name) > 1 ? `${w.name} · ${w.id.slice(-5)}` : w.name])),
      byWorker: new Map(workers.map((w) => [w.id, w])),
    };
    return true;
  }
  function arrange() {
    const last = new Map(data.byWorker.keys().map((id) => [id, 0]));
    for (const t of data.turns) last.set(t.worker, Math.max(last.get(t.worker) ?? 0, t.last));
    const linked = new Set(state.links.flatMap((l) => l.members));
    const units = [
      ...state.links.map((l) => ({ key: l.id, label: l.label, members: l.members, link: true })),
      ...[...last.keys()].filter((id) => !linked.has(id)).map((id) => ({ key: id, label: name(id), members: [id] })),
    ];
    for (const u of units) {
      u.here = u.members.find((id) => data.byWorker.has(id) && !gone.has(data.byWorker.get(id).state));
      u.last = Math.max(0, ...u.members.map((id) => last.get(id) ?? 0));
    }
    data.units = units.sort((a, b) => !!b.here - !!a.here || b.last - a.last);
    data.profiles = new Map();
  }
  function profile(u) {
    let p = data.profiles.get(u.key);
    if (!p) {
      p = profileOf(u.members, data.turns, view.workers);
      p.arena = state.runs.filter((r) => r.receipt?.outcome === 'passed' && u.members.includes(r.worker)).length;
      data.profiles.set(u.key, p);
    }
    return p;
  }
  // Settles what the journal has settled. In a replay nothing is written down.
  function grade() {
    const taken = new Set(state.runs.map((r) => r.turn).filter(Boolean)),
      fresh = [];
    rows = new Map();
    for (const d of state.drills) {
      const found = review(d, state.runs.filter((r) => r.drill === d.id), data.turns, { now: view.now, partial: view.partial, taken });
      rows.set(d.id, found.rows);
      if (found.changed) fresh.push(...found.rows);
    }
    if (!fresh.length || view.replay) return;
    const next = new Map(fresh.map((r) => [r.id, storable(r)]));
    store.change((s) => {
      s.runs = s.runs.map((r) => (next.has(r.id) ? { ...r, ...next.get(r.id), picked: r.picked } : r));
    });
    state = store.read();
    data.profiles = new Map(); // A run just passed may earn a pin.
  }

  // ---- Pins ----
  const isLive = () => !view.demo && !view.replay;
  const colorOf = (p) => tracks[p.favorite ?? 'research'].color;
  // The journal forgets old work, but a pin once earned stays earned.
  function earned(u, p) {
    const held = { ...state.awards[u.key] },
      fresh = {};
    for (const [kind, pin] of Object.entries(pins)) {
      const tier = tierOf(pin, pin.count(p));
      if (tier > (held[kind]?.tier ?? 0)) held[kind] = fresh[kind] = { tier, at: view.now };
    }
    if (Object.keys(fresh).length && !view.replay) {
      store.change((s) => { s.awards[u.key] = { ...s.awards[u.key], ...fresh }; });
      state = store.read();
      const on = wearing(u);
      if (on && fresh[on.kind]) wear(u, on.kind, fresh[on.kind].tier, p);
    }
    return held;
  }
  const wearing = (u) => (isLive() ? u.members.map(pinOf).find(Boolean) : tried.get(u.key));
  function wear(u, kind, tier, p) {
    const pin = kind && { kind, tier, color: colorOf(p) };
    if (isLive()) wearPin(u.members, pin, api.storage);
    else if (pin) tried.set(u.key, pin);
    else tried.delete(u.key);
  }
  const portrait = (u) => {
    const id = u.here ?? u.members.findLast((m) => data.byWorker.has(m)) ?? u.members.at(-1);
    return figure(id, data.byWorker.get(id), wearing(u), view.replay);
  };

  // ---- Crew records ----
  const search = h('input');
  search.type = 'search';
  search.placeholder = 'Name, project or model';
  search.setAttribute('aria-label', 'Search crew records');
  search.oninput = () => { limit = pageSize; drawRecords(); };
  const people = zone('ac-people'),
    file = zone('ac-file');
  const records = h('div', 'ac-split', h('div', 'ac-side', search, people.node), file.node);

  function kindLine(u) {
    const p = profile(u);
    return p.specialty ? tracks[p.specialty].title : p.confirmed >= enough ? 'Generalist' : 'No specialty yet';
  }
  function drawRecords() {
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    const found = data.units.filter((u) => {
      if (!words.length) return true;
      const p = profile(u),
        text = [u.label, ...p.projects, ...p.models, ...p.roles, ...u.members.map(name), kindLine(u)].join(' ').toLowerCase();
      return words.every((w) => text.includes(w));
    });
    if (!data.units.some((u) => u.key === unit)) unit = data.units[0]?.key;
    const shown = found.slice(0, limit);
    people.show([unit, found.length, limit, shown.map((u) => [u.key, u.label, !!u.here, kindLine(u), wearing(u), data.byWorker.get(u.here)?.project])], () => [
      ...shown.map((u) => {
        const p = profile(u);
        const row = button('', () => {
          unit = u.key;
          say('');
          drawRecords();
          if (matchMedia('(max-width: 720px)').matches) file.node.scrollIntoView({ block: 'start' });
        }, 'ac-person');
        row.append(portrait(u), h('span', '', h('strong', '', u.label), h('small', '', kindLine(u)),
          h('small', '', [u.here ? 'Here now' : u.last && date.format(u.last), p.projects[0] ?? data.byWorker.get(u.members[0])?.project].filter(Boolean).join(' · '))));
        row.setAttribute('aria-pressed', u.key === unit);
        return keyed(u.key, row);
      }),
      found.length > limit && keyed('more', button(`Show ${Math.min(pageSize, found.length - limit)} more of ${found.length - limit}`, () => { limit += pageSize; drawRecords(); })),
      !found.length && hint(data.units.length ? 'Nobody matches.' : 'Nobody has worked here yet. A record opens with the first session.'),
    ]);
    const u = data.units.find((x) => x.key === unit);
    if (!u) return file.show(null, () => []);
    const p = profile(u),
      held = earned(u, p),
      others = data.units.filter((x) => x.key !== u.key);
    file.show([u, held, wearing(u), { ...p, colleagues: [...p.colleagues].map(([id, how]) => [name(id), ...how]) }, others.length, view.replay], () => drawFile(u, p, held, others));
  }

  function facts(entries) {
    return h('dl', 'ac-facts', ...entries.filter(([, value]) => value).map(([label, value]) => h('div', '', h('dt', '', label), h('dd', '', value))));
  }
  function drawFile(u, p, held, others) {
    const most = Math.max(1, ...Object.values(p.skill));
    const art = portrait(u);
    art.classList.add('ac-large');
    const title = h('h3', '', u.label);
    const head = h('header', 'ac-head', art, h('div', '', title,
      h('p', 'ac-line', p.specialty
        ? `${tracks[p.specialty].title}. ${percent(p.skill[p.specialty] / p.confirmed)} of ${plural(p.confirmed, 'confirmed result')} came from ${tracks[p.specialty].name.toLowerCase()}.`
        : p.confirmed >= enough ? `Generalist. No kind of work makes up 40% of ${plural(p.confirmed, 'confirmed result')}.`
          : `${plural(p.confirmed, 'confirmed result')} on record. A specialty needs ${enough}.`),
      facts([
        ['Experience', [plural(p.turns, 'turn'), plural(p.days, 'active day'), u.members.length > 1 && plural(u.members.length, 'linked session')].filter(Boolean).join(', ')],
        ['On record', p.first && (date.format(p.first) === date.format(p.last) ? date.format(p.first) : `${date.format(p.first)} to ${date.format(p.last)}`)],
        [p.projects.length === 1 ? 'Project' : 'Projects', p.projects.slice(0, 6).join(', ') + (p.projects.length > 6 ? ` and ${p.projects.length - 6} more` : '')],
        [p.models.length === 1 ? 'Model' : 'Models', p.models.join(', ')],
      ]),
      u.here && keyed('visit', button('Go to their desk', () => api.select(u.here)))));

    const skills = h('table', 'ac-skills', h('caption', 'unseen', 'Confirmed results by kind of work'), h('tbody', '',
      ...Object.entries(tracks).map(([key, t]) => {
        const fillBar = h('i');
        fillBar.style.width = `${(p.skill[key] / most) * 100}%`;
        fillBar.style.background = t.color;
        const head = h('th', '', t.name);
        head.scope = 'row';
        return h('tr', '', head, h('td', 'ac-bar', p.skill[key] ? fillBar : ''), h('td', 'ac-num', p.skill[key].toLocaleString()));
      })));
    const reliability = h('table', 'ac-measures', h('caption', 'unseen', 'Reliability'), h('tbody', '', ...Object.entries(measures).map(([key, [label, note]]) => {
      const s = p.reliability[key],
        head = h('th', '', label, h('small', '', note));
      head.scope = 'row';
      return h('tr', '', head, h('td', '', ruler(s)), h('td', 'ac-num', s.n ? `${s.k} of ${s.n}` : ''));
    })));

    const mates = [...p.colleagues].map(([id, how]) => ({ id, how: [...how] })).sort((a, b) => b.how.length - a.how.length);
    const worn = wearing(u);
    const shelf = h('ul', 'ac-shelf', ...Object.entries(pins).map(([kind, pin]) => {
      const tier = held[kind]?.tier ?? 0,
        n = pin.count(p),
        next = pin.steps[tier];
      const art = pinArt({ kind, tier: tier || 1, color: colorOf(p) }, !tier);
      const progress = next ? `${Math.min(n, next)} of ${next} ${pin.unit}` : `${n} ${pin.unit}`;
      const text = h('span', '', h('strong', '', pin.name), h('small', '', progress));
      if (!tier || view.replay) return h('li', tier ? '' : 'ac-locked', art, text);
      const on = worn?.kind === kind;
      const toggle = keyed(`pin-${kind}`, button('', () => {
        wear(u, on ? undefined : kind, tier, p);
        say(on ? `${u.label} took off the ${pin.name.toLowerCase()}.` : `${u.label} now wears the ${pin.name.toLowerCase()}.`);
        drawRecords();
      }));
      toggle.append(art, text, h('em', '', on ? 'Worn' : 'Wear'));
      toggle.setAttribute('aria-pressed', on);
      return h('li', '', toggle);
    }));

    return [
      head,
      h('section', '', h('h4', '', 'Work confirmed'), skills),
      h('section', '', h('h4', '', 'Reliability'), reliability,
        hint(`The band is a 95% interval: the shorter the record, the wider it gets.${p.unknown ? ` ${plural(p.unknown, 'call')} ended without a known outcome and count for neither side.` : ''}`)),
      h('section', '', h('h4', '', 'Works with'), mates.length
        ? h('ul', 'ac-mates', ...mates.slice(0, 12).map(({ id, how }) => {
            const there = data.units.find((x) => x.members.includes(id));
            const who = there ? keyed(`mate-${id}`, button(name(id), () => { unit = there.key; drawRecords(); }, 'ac-link')) : name(id);
            return h('li', '', who, h('small', '', how.map((x) => bonds[x]).join(', ')));
          }), mates.length > 12 && h('li', '', `and ${mates.length - 12} more`))
        : hint('No handoff, message or shared file is on record.')),
      h('section', '', h('h4', '', 'Pins'), shelf,
        hint(view.demo ? 'Demo pins last until you leave the demo.' : 'Pins stand for the counts shown and nothing else. A worn pin shows in the office. Its color is that of their most frequent work.')),
      identity(u, others),
    ];
  }

  // Only the viewer can say that two sessions are the same worker.
  function identity(u, others) {
    const section = h('section', '', h('h4', '', 'Same worker, several sessions'),
      hint('Every session has its own record. A shared name proves nothing, so sessions are joined only if you link them.'));
    if (view.replay) return section;
    if (u.link) {
      const title = h('input');
      title.value = u.label;
      title.maxLength = 60;
      title.setAttribute('aria-label', 'Name of the linked worker');
      title.onchange = () => {
        const label = title.value.trim();
        if (label) save((s) => { const l = s.links.find((x) => x.id === u.key); if (l) l.label = label; });
      };
      section.append(field('Name', keyed(`name-${u.key}`, title)), h('ul', 'ac-members', ...u.members.map((id) => h('li', '', `${name(id) === u.label ? 'Session' : name(id)} · ${id.slice(-5)}`,
        keyed(`unlink-${id}`, button('Unlink', () => {
          wear({ members: [id], key: id }, undefined);
          const rest = u.members.filter((m) => m !== id);
          save((s) => {
            s.links = s.links.flatMap((l) => (l.id !== u.key ? [l] : rest.length > 1 ? [{ ...l, members: rest }] : []));
            if (rest.length < 2) delete s.awards[u.key];
          });
        }))))));
    }
    const mine = new Set(u.members.map((id) => data.byWorker.get(id)?.name ?? u.label));
    const list = keyed(`others-${u.key}`, h('select')),
      join = keyed('link-join', button('Link', () => {
        const other = data.units.find((x) => x.key === list.value);
        if (!other) return;
        const base = u.link ? u : other.link ? other : u,
          key = base.link ? base.key : newId(),
          members = [...u.members, ...other.members],
          worn = wearing(u) ?? wearing(other);
        const label = base.label;
        save((s) => {
          s.links = [...s.links.filter((l) => l.id !== u.key && l.id !== other.key), { id: key, label, members }];
          // Whatever either of them had earned, the linked worker keeps.
          const best = {};
          for (const from of [u.key, other.key, key])
            for (const [kind, got] of Object.entries(s.awards[from] ?? {})) if (!(best[kind]?.tier >= got.tier)) best[kind] = got;
          for (const from of [u, other]) if (from.link) delete s.awards[from.key];
          if (Object.keys(best).length) s.awards[key] = best;
          unit = key;
        });
        if (worn) {
          const u = data.units.find((x) => x.key === key);
          if (u) wear(u, worn.kind, worn.tier, profile(u));
        }
        drawRecords();
        say(`Linked. ${plural(members.length, 'session')} now share one record.`);
      }));
    // Namesakes come first, marked as no more than that.
    const alike = (x) => x.members.some((id) => mine.has(data.byWorker.get(id)?.name ?? x.label));
    list.append(new Option('Choose a session', ''), ...others.toSorted((a, b) => alike(b) - alike(a)).slice(0, 200).map((x) => {
      const project = data.turns.findLast((t) => x.members.includes(t.worker))?.project ?? data.byWorker.get(x.members[0])?.project;
      return new Option([x.label, project, x.last && date.format(x.last), alike(x) && 'same name'].filter(Boolean).join(' · '), x.key);
    }));
    list.setAttribute('aria-label', 'Session to link');
    if (others.length) section.append(h('div', 'ac-row', list, join));
    return section;
  }

  // ---- Training arena ----
  const drills = zone('ac-people'),
    sheet = zone('ac-sheet'),
    results = zone('ac-results'),
    entry = createEntry(),
    form = createForm();
  const arenaMain = h('div', 'ac-file', form.node, sheet.node, entry.node, results.node);
  const arena = h('div', 'ac-split', h('div', 'ac-side',
    keyed('new-drill', button('New drill', () => { editing = true; form.start(); drawArena(); form.focus(); }, 'ac-main')), drills.node), arenaMain);

  function createForm() {
    const title = h('input'), brief = h('textarea'), scope = h('select'), repeats = h('input');
    let replacing,
      kept; // The project of the drill being edited, which may be off the record by now
    title.maxLength = maxTitle;
    title.required = true;
    brief.maxLength = maxBrief;
    brief.rows = 5;
    brief.placeholder = 'Exactly what every setup will be told';
    Object.assign(repeats, { type: 'number', min: 1, max: 20, value: 3 });
    const rules = Object.entries(checks).map(([key, { name }]) => {
      const box = h('input');
      box.type = 'checkbox';
      box.value = key;
      return { key, box, node: h('label', 'ac-check', box, name) };
    });
    const caps = Object.entries(budgets).map(([key, { name, unit }]) => {
      const input = h('input');
      Object.assign(input, { type: 'number', min: 0, step: 'any', placeholder: 'No limit' });
      return { key, input, node: field(`${name}, ${unit}`, input) };
    });
    const starters = h('div', 'ac-row', ...templates.map((t) => button(t.title, () => {
      put({ ...t, budget: { minutes: t.minutes } });
      title.focus();
    })));
    const node = h('form', 'ac-form',
      h('h3', '', 'New drill'),
      hint('A drill is one task and the rules it is graded by. Rules lock with the first run, so every run is held to the same ones.'),
      h('div', '', h('span', 'ac-label', 'Start from'), starters),
      field('Title', title), field('Brief', brief, 'Kept in this browser, and sent to nobody until you do it yourself.'),
      h('fieldset', '', h('legend', '', 'A run passes when'), ...rules.map((r) => r.node)),
      h('fieldset', 'ac-caps', h('legend', '', 'and stays within'), ...caps.map((c) => c.node)),
      hint('Budgets decide the grade. They do not stop an agent.'),
      h('div', 'ac-caps', field('Project', scope), field('Runs per setup', repeats)),
      h('div', 'ac-row', Object.assign(h('button', 'ac-main', 'Save drill'), { type: 'submit' }), button('Cancel', () => { editing = false; drawArena(); })));
    const put = (d) => {
      title.value = d.title ?? '';
      brief.value = d.brief ?? '';
      repeats.value = d.repeats ?? 3;
      for (const { key, box } of rules) box.checked = d.checks?.includes(key) ?? false;
      for (const { key, input } of caps) input.value = d.budget?.[key] ?? '';
    };
    node.onsubmit = (e) => {
      e.preventDefault();
      const label = scope.selectedOptions[0]?.textContent;
      const made = cleanDrill({
        id: replacing ?? newId(), title: title.value, brief: brief.value, repeats: Number(repeats.value),
        checks: rules.filter((r) => r.box.checked).map((r) => r.key),
        budget: Object.fromEntries(caps.map((c) => [c.key, Number(c.input.value)])),
        scope: scope.value, project: scope.value ? label : '',
      });
      if (!made) return say(title.value.trim() ? 'Choose at least one rule a run has to meet.' : 'Give the drill a title.');
      editing = false;
      drill = made.id;
      save((s) => { s.drills = [...s.drills.filter((d) => d.id !== made.id), made]; });
      drawArena();
      say(`Saved “${made.title}”.`);
    };
    return {
      node,
      focus: () => title.focus(),
      start(d, keep = false) {
        replacing = keep ? d.id : undefined;
        node.querySelector('h3').textContent = keep ? 'Edit drill' : 'New drill';
        put(d ?? { checks: ['after', 'finish'] });
        kept = d?.project;
        if (d?.scope) scope.add(new Option(d.project, d.scope));
        scope.value = d?.scope ?? '';
        this.offer();
      },
      offer: () => fill(scope, [['', 'Any project'], ...projects()], kept),
    };
  }

  const open = () => state.drills.find((d) => d.id === drill);
  const fits = (d, scope, project) => !d.scope || (scope ? scope === d.scope : project === d.project || project === d.scope);
  function createEntry() {
    const worker = h('select'), past = h('select'), context = h('input'), same = h('input'), why = hint();
    context.maxLength = 60;
    context.placeholder = 'For example: with repo map';
    same.type = 'checkbox';
    const enter = (more) => {
      const d = open(),
        run = { id: newId(), drill: d.id, context: context.value.trim(), same: same.checked, picked: true, ...more };
      save((s) => s.runs.push(run));
      same.checked = false;
    };
    const go = button('Copy brief and go to their desk', async () => {
      const d = open(), id = worker.value;
      if (!d || !data.byWorker.has(id) || waiting(id)) return;
      try {
        await navigator.clipboard.writeText(d.brief);
      } catch {
        return say('The brief could not be copied. Select it above, copy it, then try again.');
      }
      enter({ worker: id, label: name(id), armed: view.now });
      worker.value = '';
      say('Brief copied. Paste it into Assign task and send it yourself.');
      api.select(id);
    }, 'ac-main');
    const add = button('Add this turn', () => {
      const t = data.turns.find((x) => x.id === past.value);
      if (!t) return;
      enter({ worker: t.worker, label: name(t.worker), turn: t.id, start: t.start });
      say('Run added.');
      past.value = '';
      drawArena();
    });
    worker.onchange = past.onchange = () => drawArena();
    const live = h('div', 'ac-way', h('h5', '', 'Give it to somebody now'), field('Worker', worker), go, why);
    const node = h('section', 'ac-entry', h('h4', '', 'Enter a run'),
      h('div', 'ac-caps', field('What was different about the context', context, 'Your note. The journal cannot see it.'),
        h('label', 'ac-check', same, 'Same starting point as the other runs')),
      h('div', 'ac-ways', live,
        h('div', 'ac-way', h('h5', '', 'Add a turn that is over'), field('Turn', past), add,
          hint('Only you know whether that turn was given this brief. The journal keeps no prompts.'))));
    return {
      node,
      draw(d) {
        const taken = new Set(state.runs.map((r) => r.turn));
        const scopes = new Map(data.turns.map((t) => [t.worker, t.scope]));
        fill(worker, [['', 'Choose a worker'], ...view.workers.filter((w) => !gone.has(w.state) && fits(d, scopes.get(w.id), w.project))
          .map((w) => [w.id, `${name(w.id)} · ${w.project}${w.model ? ` · ${w.model}` : ''}`])]);
        fill(past, [['', 'Choose a turn'], ...data.turns.filter((t) => t.ended && !taken.has(t.id) && fits(d, t.scope, t.project))
          .slice(-150).reverse().map((t) => [t.id, turnLabel(t)])]);
        const reason = view.demo ? 'Demo only. Add finished turns to see how grading works.'
          : !view.local ? 'Shared view only. Open the office on its own computer to assign work.'
            : !view.online ? 'The office is offline.'
              : !d.brief ? 'This drill has no brief to copy.'
                : waiting(worker.value) ? 'They already have a run waiting for its assignment.'
                  : 'The first turn they begin after this counts as the run. Nothing is sent until you press Send at their desk, which needs a linked session.';
        why.textContent = reason;
        go.disabled = view.demo || !view.local || !view.online || !d.brief || !worker.value || waiting(worker.value);
        add.disabled = !past.value;
      },
    };
  }
  const waiting = (id) => !!id && state.runs.some((r) => r.worker === id && !r.turn && !r.receipt);

  function drawArena() {
    if (!state.drills.some((d) => d.id === drill)) drill = state.drills.at(-1)?.id;
    const d = open();
    const replay = view.replay;
    form.node.hidden = !editing || replay;
    if (editing) form.offer();
    arena.querySelector('[data-key=new-drill]').hidden = replay;
    drills.show([drill, editing, state.drills.map((x) => [x.id, x.title, rows.get(x.id)?.map((r) => r.outcome)])], () => state.drills.toReversed().map((x) => {
      const all = rows.get(x.id) ?? [],
        row = button('', () => { drill = x.id; editing = false; say(''); drawArena(); }, 'ac-drill');
      row.append(h('strong', '', x.title), h('small', '', all.length ? `${plural(all.length, 'run')}, ${all.filter((r) => r.outcome === 'passed').length} passed` : 'No runs yet'));
      row.setAttribute('aria-pressed', !editing && x.id === drill);
      return keyed(x.id, row);
    }));
    const show = !editing && !!d;
    sheet.node.hidden = editing;
    results.node.hidden = !show;
    entry.node.hidden = !show || replay;
    if (!d) return sheet.show(replay, () => [h('h3', '', 'No drills yet'),
      hint(replay ? 'Drills are not part of recordings. Go live to open the arena.' : 'Write down one task and how to tell that it was done. Then give it to different models, roles, teams or contexts, several times each, and compare what the journal proves.')]);
    const runs = rows.get(d.id) ?? [];
    sheet.show([d, runs.length, replay], () => drawSheet(d, runs));
    if (!show) return;
    entry.draw(d);
    results.show([d, by, replay, runs.map((r) => [r.id, r.picked, r.outcome, r.results, r.end, r.context, r.same, r.outcome === 'running' && Math.floor((view.now - r.start) / 30000)])], () => drawResults(d, runs));
  }
  function drawSheet(d, runs) {
    let sure = false;
    const copy = button('Copy brief', async () => {
      try {
        await navigator.clipboard.writeText(d.brief);
        say('Brief copied.');
      } catch {
        getSelection().selectAllChildren(brief);
        say('Selected. Copy it with the keyboard.');
      }
    });
    const brief = h('p', 'ac-brief', d.brief);
    const drop = keyed('drop', button('Delete drill', () => {
      if (!sure && runs.length) {
        sure = true;
        drop.textContent = `Delete it with ${plural(runs.length, 'run')}?`;
        return;
      }
      save((s) => { s.drills = s.drills.filter((x) => x.id !== d.id); s.runs = s.runs.filter((r) => r.drill !== d.id); });
      drawArena();
    }));
    const limits = Object.entries(d.budget).map(([key, n]) => `${budgets[key].name.toLowerCase()} within ${n.toLocaleString()} ${budgets[key].unit}`);
    return [
      h('h3', '', d.title),
      d.brief ? brief : hint('No brief written. Add finished turns, or copy this drill and write one.'),
      h('ul', 'ac-rules', ...d.checks.map((key) => h('li', '', checks[key].name)), ...limits.map((x) => h('li', '', x[0].toUpperCase() + x.slice(1))), d.project && h('li', '', `Only in ${d.project}`)),
      !view.replay && h('div', 'ac-row', d.brief && copy,
        !runs.length && button('Edit', () => { editing = true; form.start(d, true); drawArena(); form.focus(); }),
        button('Copy as new drill', () => { editing = true; form.start(d); drawArena(); form.focus(); }), drop),
    ];
  }

  // Each run stands where its time puts it, on the lane of its setup.
  function track(d, lanes) {
    const cap = d.budget.minutes * 60000 || 0,
      longest = Math.max(cap, ...lanes.flatMap((l) => l.runs.map((r) => r.end - r.start)), 1) * 1.06;
    const node = h('ol', 'ac-track');
    for (const lane of lanes) {
      const ends = [], // Where each row of markers is free again
        field = h('div', 'ac-lane');
      if (cap) {
        const line = h('i', 'ac-cap');
        line.style.left = `${(cap / longest) * 100}%`;
        field.append(line);
      }
      for (const r of lane.runs.toSorted((a, b) => a.end - a.start - b.end + b.start)) {
        const at = ((r.end - r.start) / longest) * 100;
        let level = ends.findIndex((x) => x <= at);
        if (level < 0) level = ends.length;
        ends[level] = at + 5;
        const mark = keyed(`mark-${r.id}`, button(marks[r.outcome], () => {
          const row = results.node.querySelector(`details[data-key="run-${r.id}"]`);
          row.open = true;
          row.querySelector('summary').focus();
          row.scrollIntoView({ block: 'nearest' });
        }));
        mark.dataset.outcome = r.outcome;
        mark.style.left = `${at}%`;
        mark.style.top = `${6 + level * 24}px`;
        mark.title = `${r.label}: ${outcomeNames[r.outcome].toLowerCase()} after ${duration(r.end - r.start)}`;
        mark.setAttribute('aria-label', mark.title);
        field.append(mark);
      }
      field.style.height = `${8 + ends.length * 24}px`;
      node.append(h('li', '', h('span', '', lane.name, h('small', '', ` ${plural(lane.runs.length, 'run')}${lane.runs.length < d.repeats ? `, ${d.repeats - lane.runs.length} to go` : ''}`)), field));
    }
    return h('figure', 'ac-field-day', node, h('figcaption', '', h('span', '', '0'), cap ? h('span', '', `Dashed line: limit of ${plural(d.budget.minutes, 'minute')}`) : '', h('span', '', duration(Math.round(longest)))));
  }
  function drawResults(d, runs) {
    const { lanes, picked, left, verdict } = compare(runs, by),
      nodes = [h('h4', '', 'Results')];
    if (!runs.length) return [...nodes, hint(`Enter ${plural(d.repeats, 'run')} with each setup you want to compare.`)];
    const toggles = h('div', 'ac-row', h('span', 'ac-label', 'Compare by'), ...Object.entries(factors).map(([key, { name }]) => {
      const b = keyed(`by-${key}`, button(name, () => {
        by = Object.keys(factors).filter((x) => (x === key ? !by.includes(x) : by.includes(x)));
        drawArena();
      }));
      b.setAttribute('aria-pressed', by.includes(key));
      return b;
    }));
    if (lanes.length) {
      const span = (s, format) => (s ? format(s.mid) : '–');
      const head = h('tr', '', ...['Setup', 'Passed', '95% interval', 'Median time', 'Median cost', 'Cost per pass'].map((x) => h('th', '', x)));
      nodes.push(toggles, track(d, lanes), h('p', 'ac-verdict', verdict.text),
        h('div', 'ac-scroll', h('table', 'ac-table', h('thead', '', head), h('tbody', '', ...lanes.map((l) => {
          const th = h('th', '', l.name);
          th.scope = 'row';
          return h('tr', '', th, h('td', '', `${l.share.k} of ${l.share.n}`), h('td', '', ruler(l.share)),
            h('td', '', span(l.time, (ms) => duration(Math.round(ms)))), h('td', '', span(l.cost, (n) => money(n))), h('td', '', l.each === undefined ? '–' : money(l.each)));
        })))));
      const loose = lanes.flatMap((l) => l.runs).filter((r) => !r.same).length,
        mixed = by.length < Object.keys(factors).length;
      nodes.push(hint([
        left ? `${plural(picked, 'run')} compared. You left out ${left}.` : `All ${plural(picked, 'finished run')} compared.`,
        'Medians cover passing runs. Cost per pass includes the failed ones.',
        'A run without the evidence a rule needs is not proven, and does not count as a pass.',
        loose && `${plural(loose, 'run')} without a confirmed same starting point.`,
        mixed && 'Setups that differ in other ways are grouped together.',
        lanes.some((l) => l.runs.some((r) => r.partial)) && 'Some records were missing when these were graded.',
      ].filter(Boolean).join(' ')));
    }
    nodes.push(h('h4', '', 'Runs'), h('ul', 'ac-runs', ...runs.toReversed().map((r) => drawRun(d, r))));
    return nodes;
  }
  function drawRun(d, r) {
    const done = marks[r.outcome] !== undefined;
    const setup = ['model', 'role', 'team', 'context'].map((key) => (key === 'context' && !r.context ? '' : factors[key].of(r))).filter(Boolean).join(' · ');
    const pick = keyed(`pick-${r.id}`, h('input'));
    pick.type = 'checkbox';
    pick.checked = r.picked !== false;
    pick.disabled = !done || view.replay;
    pick.setAttribute('aria-label', `Compare the run by ${r.label}`);
    pick.onchange = () => save((s) => { const x = s.runs.find((x) => x.id === r.id); if (x) x.picked = pick.checked; });
    const spent = done || r.outcome === 'running' ? [
      duration((r.end ?? view.now) - r.start),
      r.replies ? (r.priced === r.replies ? money(r.cost) : r.priced ? `${money(r.cost)} or more` : 'cost not reported') : 'usage not reported',
      r.replies ? `${r.output.toLocaleString()} output tokens` : '',
      r.failed ? plural(r.failed, 'failed call') : '',
      r.inputs ? `asked you ${r.inputs === 1 ? 'once' : `${r.inputs} times`}` : '',
    ].filter(Boolean).join(' · ') : '';
    const box = keyed(`run-${r.id}`, h('details', '',
      h('summary', '', h('b', 'ac-outcome', outcomeNames[r.outcome]), h('span', '', r.label, h('small', '', done || r.outcome === 'running' ? setup : r.context ?? ''))),
      ...(r.results.length ? [h('ul', 'ac-checks', ...r.results.map(({ name, met }) => {
        const li = h('li', '', name, h('small', '', met === undefined ? (r.outcome === 'running' ? 'open' : 'no evidence') : met ? 'met' : 'not met'));
        li.dataset.met = met ?? 'unknown';
        return li;
      }))] : []),
      r.outcome === 'waiting' && hint(`Send the brief to ${r.label}. The first turn they begin afterwards is graded.`),
      r.outcome === 'lost' && hint('The journal dropped this turn before it could be graded.'),
      spent && hint(spent),
      r.start && hint(`Began ${when.format(r.start)}. ${r.same ? 'You confirmed the same starting point.' : 'Same starting point not confirmed.'}`),
      !view.replay && keyed(`drop-${r.id}`, button('Remove run', () => save((s) => { s.runs = s.runs.filter((x) => x.id !== r.id); })))));
    const row = h('li', '', pick, box);
    row.dataset.outcome = r.outcome;
    return row;
  }

  // ---- Who has done this ----
  const job = h('select'), where = h('select'), like = h('select'), who = h('select'),
    ranking = zone('ac-ranking');
  job.append(...Object.entries(jobs).map(([key, { name }]) => new Option(name, key)));
  who.append(new Option('Model and role', 'setup'), new Option('Worker', 'worker'));
  like.append(new Option('Any files', ''));
  job.onchange = where.onchange = like.onchange = who.onchange = () => drawMatch();
  const match = h('div', 'ac-match', h('div', 'ac-caps',
    field('Work to do', job), field('Project', where), field('Touching the same files as', like), field('Suggest a', who)), ranking.node);
  function drawMatch() {
    fill(where, [['', 'Any project'], ...projects()]);
    fill(like, [['', 'Any files'], ...data.turns.filter((t) => t.files.size && (!where.value || scopeOf(t) === where.value)).slice(-100).reverse().map((t) => [t.id, turnLabel(t)])]);
    const regular = (id) => state.links.find((l) => l.members.includes(id))?.id ?? id;
    const found = recommend(data.turns, {
      job: job.value, scope: where.value, like: data.turns.find((t) => t.id === like.value), by: who.value, regular,
    });
    ranking.show([job.value, who.value, found.similar, found.rows.map((r) => [r.key, r.share, r.cost, r.duration]), data.units.map((u) => [u.key, u.label, u.here])], () => {
      const { means } = jobs[job.value];
      if (!found.rows.length) return [h('p', 'ac-empty', 'No ended turn like this is on record. Widen the project or the files, or run a drill in the arena.')];
      const best = found.rows[0].ranked && found.rows[0].share.k > 0 ? found.rows[0] : undefined;
      const label = (r) => (who.value === 'setup' ? r.parts.join(' · ') : data.units.find((u) => u.key === r.key)?.label ?? name(r.key));
      return [
        h('p', 'ac-verdict', best
          ? `${label(best)} has the strongest record: ${best.share.k} of ${plural(best.share.n, 'similar turn')} proven.`
          : `No suggestion yet. It takes ${least} similar turns with proof among them.`),
        hint(`Proven means ${means}. Ranked by the low end of the interval. The turns were not the same task, so this shows a track record and not a cause. Use the arena to compare on equal terms.`),
        h('ol', 'ac-ranks', ...found.rows.slice(0, 12).map((r) => {
          const u = who.value === 'worker' ? data.units.find((x) => x.key === r.key) : undefined,
            here = who.value === 'setup'
              ? view.workers.find((w) => !gone.has(w.state) && `${w.model ?? 'model not recorded'}\n${w.role ?? 'role not recorded'}` === r.key)?.id : u?.here;
          const trials = who.value === 'setup' ? state.runs.filter((x) => x.receipt && [x.receipt.model || 'model not recorded', x.receipt.role || 'role not recorded'].join('\n') === r.key) : [];
          return h('li', r.ranked ? '' : 'ac-few', u ? portrait(u) : '', h('div', '',
            h('strong', '', label(r)),
            h('small', '', [`${r.share.k} of ${r.share.n} proven`, !r.ranked && `too few to rank`,
              r.duration !== undefined && `median ${duration(Math.round(r.duration))}`,
              r.cost !== undefined && `median ${money(r.cost)}${r.priced < r.proven.length ? ` (${r.priced} priced)` : ''}`,
              trials.length && `arena ${trials.filter((x) => x.receipt.outcome === 'passed').length} of ${trials.length}`].filter(Boolean).join(' · ')),
            r.proven.length > 0 && keyed(`why-${r.key}`, h('details', '', h('summary', '', 'Turns behind this'), h('ul', '', ...r.proven.slice(-6).reverse().map((t) => h('li', '', turnLabel(t), h('small', '', ` ${t.project}`)))))),
          ), ruler(r.share), here ? keyed(`go-${r.key}`, button('Go to desk', () => api.select(here))) : h('small', '', 'Not here now'));
        })),
      ];
    });
  }

  // ---- The room ----
  const pages = { records: [records, drawRecords], arena: [arena, drawArena], match: [match, drawMatch] };
  function draw() {
    const { demo, replay, local, partial } = view;
    cover.textContent = replay ? 'Replay. Records show what had happened by this moment, and nothing here is saved.'
      : demo ? 'Demo. The story is scripted, and drills and pins last until you leave it.'
        : !local ? 'This shared view has no journal. It covers only the latest actions of those in the office.'
          : data.since ? `From the journal since ${date.format(data.since)}.${partial ? ' Some records are missing, so counts are at least these.' : ''}`
            : 'The journal is empty so far.';
    pages[page][1]();
  }
  function turn(to) {
    page = to;
    for (const tab of tabs) tab.setAttribute('aria-pressed', tab.dataset.page === page);
    say('');
    pane.replaceChildren(pages[page][0]);
    draw();
  }
  function refresh(force = false) {
    if (gather() || force) arrange();
    grade();
    draw();
  }
  let mode = '';
  function update(next) {
    view = next;
    const now = `${view.demo} ${view.replay}`;
    const moved = mode !== now;
    if (moved) {
      mode = now;
      source = undefined;
      editing = false;
      tried.clear();
    }
    // Another tab may have changed what is kept.
    const before = state;
    state = store.read();
    if (!moved) return refresh(state !== before);
    gather();
    arrange();
    // Whoever is selected in the office has their record open.
    unit = data.units.find((u) => u.members.includes(view.selected))?.key;
    grade();
    draw();
  }
  update(view);
  turn(page);
  return {
    update,
    destroy() {
      link.remove();
      shell.remove();
    },
  };
}
