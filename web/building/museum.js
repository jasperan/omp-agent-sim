// The museum: what the office has shipped, grown and won. Counts come from the journal.
// Names, notes, links and awards come from whoever curates it, and say so.
import { button, h } from '../panels/attention.js';
import { eventsOf } from './wing-feed.js';
import { rests } from '../crew/work-log.js';
import {
  cleanAward, cleanRelease, createStore, crewOf, dayLength, dayOf, district, edition, editions, exhibits, garden, ingest, mergeState,
  milestones, plural, readState, recordKinds, records, reelFor, releaseEvidence, searchRecords, startOf, storeKey, trophies,
} from './museum-model.js';
import {
  awardsPerPage, bedsPerPage, doors, height, lotsPerPage, paintDistrict, paintGarden, paintHall, paintPicture, paintReleases, paintTrophies,
  pictureHeight, pictureWidth, plinthsPerPage, spots, width,
} from './museum-art.js';
import { demoState } from './museum-demo.js';

const sections = [['hall', 'Hall'], ['releases', 'Releases'], ['garden', 'Garden'], ['gazette', 'Gazette'], ['trophies', 'Trophies'], ['district', 'District'], ['archive', 'Archive']];
const doorNames = { garden: 'Garden', gazette: 'Gazette', releases: 'Releases', trophies: 'Trophies', district: 'District', archive: 'Archive' };
const frameLength = 120, listLength = 40;
const medium = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
const full = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeZone: 'UTC' });
const monthName = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
const onDay = (day) => (day ? medium.format(startOf(day)) : 'Date not recorded');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

const keyed = (node, key) => {
  node.dataset.key = key;
  return node;
};
function time(day) {
  const node = h('time', '', onDay(day));
  if (day) node.dateTime = day;
  return node;
}
function field(label, control, hint) {
  return h('label', '', h('span', '', label), control, ...(hint ? [h('small', '', hint)] : []));
}
function input(name, props) {
  return Object.assign(document.createElement('input'), { name, ...props });
}

export function mount(root, api) {
  const style = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('../styles/museum.css', import.meta.url).href });
  const tabs = h('div', 'museum-tabs'), note = h('p', 'museum-note'), body = h('div', 'museum-body'), status = h('p', 'museum-status');
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', 'Museum rooms');
  status.setAttribute('role', 'status');
  for (const [id, name] of sections) tabs.append(keyed(button(name, '', () => go(id)), id));
  const museum = h('div', 'museum', tabs, note, status, body);
  root.append(style, museum);

  let view, store, mode, epoch, shownAt = 0, revision = 0, readEvents, readAt = 0, readDay, written, repaint, destroyed = false, asking = 0;
  const started = performance.now();
  const ui = { section: 'hall', release: undefined, project: undefined, trophy: undefined, day: undefined, form: undefined, removing: false,
    beds: 0, lots: 0, plinths: 0, awards: 0, query: '', kind: '', filter: '', month: '', shown: listLength };
  // A shared viewer has no journal, only what the workers on this page have done.
  const told = new Map();
  let projected = [];

  const still = () => view?.still ?? reduced.matches;
  const hourNow = () => view.light?.hour ?? new Date(view.now).getHours();
  const live = () => mode === 'live';
  const readOnly = () => mode === 'replay';
  const today = () => dayOf(view.now);
  const busy = () => new Set(view.workers.filter((w) => !rests(w)).map((w) => w.project));

  // ——— Records ———
  function choose() {
    const next = view.replay ? 'replay' : view.demo ? 'demo' : 'live', reel = next === 'replay' ? api.frames()[0]?.at : undefined;
    // A recording is somebody's past. It gets a collection of its own, which nobody keeps.
    if (mode === next && epoch === reel && !(next === 'replay' && view.now < shownAt)) return;
    mode = next;
    epoch = reel;
    readEvents = undefined;
    told.clear();
    Object.assign(ui, { release: undefined, project: undefined, trophy: undefined, day: undefined, form: undefined, removing: false, beds: 0, lots: 0, plinths: 0, awards: 0 });
    say('');
    const key = storeKey(location.pathname);
    store = createStore(mode === 'replay' ? {} : { storage: api.storage, key, seed: mode === 'demo' ? demoState(view.now) : undefined });
    revision++;
  }
  function events() {
    if (!live() || view.local) return view.events ?? [];
    return projected;
  }
  function read() {
    const at = performance.now(), day = today();
    if (live() && !view.local) {
      const size = told.size;
      for (const w of view.workers) for (const e of eventsOf(w)) if (!told.has(e.id)) told.set(e.id, e);
      for (const id of told.keys()) {
        if (told.size <= 5000) break;
        told.delete(id);
      }
      if (told.size !== size) projected = [...told.values()];
    }
    const now = events();
    if (readEvents && readDay === day && at - readAt < (now === readEvents ? 10_000 : 1000)) return;
    readEvents = now;
    readAt = at;
    if (readDay !== day) revision++;
    readDay = day;
    if (store.change((state) => ingest(state, now, { memory: view.memory, workers: view.workers, now: view.now }))) revision++;
  }
  // A change somebody made here, as opposed to one the journal told.
  function curate(edit) {
    store.change((state) => {
      edit(state);
      ingest(state, events(), { memory: view.memory, workers: view.workers, now: view.now });
    });
    revision++;
    render(true);
  }
  function say(text) {
    status.textContent = text;
  }

  // ——— Getting around ———
  function go(section, choice = {}) {
    Object.assign(ui, { section, form: undefined, removing: false }, choice);
    say('');
    render(true);
    museum.scrollIntoView?.({ block: 'nearest' });
  }
  function pick(choice, words) {
    Object.assign(ui, choice, { form: undefined, removing: false });
    render(true);
    api.announce(words);
  }

  // ——— Pictures ———
  function scene(label, paint, hot = []) {
    const canvas = h('canvas'), stage = h('canvas'), out = canvas.getContext('2d'), g = stage.getContext('2d');
    stage.width = width;
    stage.height = height;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', label);
    repaint = () => {
      if (!canvas.isConnected) return;
      // Whole pixels first; the browser only ever makes the result smaller.
      const scale = Math.min(4, Math.max(1, Math.ceil((canvas.clientWidth * (devicePixelRatio || 1)) / width)));
      if (canvas.width !== width * scale) {
        canvas.width = width * scale;
        canvas.height = height * scale;
      }
      paint(g, still() ? 0 : (performance.now() - started) / 1000);
      out.imageSmoothingEnabled = false;
      out.drawImage(stage, 0, 0, canvas.width, canvas.height);
    };
    const inner = h('div', 'museum-stage', canvas, ...hot.map(({ x, y, w, h: tall, key, name, words, small, pressed, act }) => {
      const node = keyed(button('', 'museum-spot', act), key);
      node.append(h('span', '', name, ...(small ? [h('small', '', small)] : [])));
      if (words) node.setAttribute('aria-label', words);
      if (pressed !== undefined) node.setAttribute('aria-pressed', pressed);
      Object.assign(node.style, { left: `${(x / width) * 100}%`, top: `${(y / height) * 100}%`, width: `${(w / width) * 100}%`, height: `${(tall / height) * 100}%` });
      return node;
    }));
    return h('div', 'museum-scene', inner);
  }
  // Steps through a row of exhibits that is longer than its room.
  function pager(name, page, total, each, turn) {
    if (total <= each) return [];
    const last = Math.ceil(total / each) - 1;
    const back = keyed(button('Previous', '', () => turn(page - 1)), `${name}-back`), next = keyed(button('Next', '', () => turn(page + 1)), `${name}-next`);
    back.disabled = !page;
    next.disabled = page === last;
    return [h('div', 'museum-pager', back, h('span', '', `${page * each + 1}–${Math.min(total, (page + 1) * each)} of ${total}`), next)];
  }
  const clampPage = (page, total, each) => Math.max(0, Math.min(page, Math.ceil(total / each) - 1));
  function heading(text) {
    const node = keyed(h('h3', '', text), 'heading');
    node.tabIndex = -1;
    return node;
  }
  const projectLink = (project) => keyed(button(project, 'museum-link', () => go('garden', { project, beds: Infinity })), `project-${project}`);

  // ——— Evidence ———
  function facts(found) {
    const rows = [
      ['Active days', found.days], ['Commits', found.commits], ['Verified test passes', found.passes], ['Failed test runs', found.failed],
      ['Pull requests', found.pulls], ['Reviews', found.reviews], ['Confirmed deployments', found.deployments],
    ].filter(([, n]) => n);
    if (!rows.length) return [h('p', 'museum-empty', 'No work on this project was recorded for this stretch.')];
    return [h('dl', 'museum-facts', ...rows.map(([name, n]) => h('div', '', h('dt', '', name), h('dd', '', String(n))))),
      h('p', 'museum-fine', `Recorded since ${onDay(found.since)}. Work outside the office isn’t counted.`)];
  }
  function crew(found) {
    const { known, strangers } = crewOf(store.state, found.by);
    if (!known.length && !strangers) return [];
    const names = known.map(({ name, role }) => h('li', '', name, ...(role ? [h('small', '', role)] : [])));
    if (strangers) names.push(h('li', '', plural(strangers, 'other session'), h('small', '', 'name not recorded')));
    return [h('h4', '', 'Contributors'), h('ul', 'museum-crew', ...names)];
  }

  // ——— Recordings ———
  const around = (frames, at) => frames.filter((f) => f.at >= at - 600_000 && f.at <= at + 120_000);
  const seenHere = (at, frames = api.frames()) => frames.length > 0 && frames[0].at <= at && frames.at(-1).at >= at;
  async function play(item) {
    if (seenHere(item.at)) return api.play(around(api.frames(), item.at));
    const serial = ++asking;
    say('Looking for the recording…');
    try {
      const reply = await fetch(`./recordings?id=${encodeURIComponent(item.reel)}`, { headers: { 'X-After-Hours': '1' } });
      if (!reply.ok) throw new Error(reply.status === 429 ? 'Another recording is loading. Try again shortly.' : 'The saved session is no longer available.');
      const { frames } = await reply.json(), part = around(frames, item.at);
      if (destroyed || serial !== asking) return;
      if (!part.length) throw new Error('The saved session no longer reaches back to this release.');
      say('');
      api.play(part);
    } catch (e) {
      if (!destroyed && serial === asking) say(e.message);
    }
  }
  function outside(label, href) {
    const node = h('a', '', label);
    Object.assign(node, { href, target: '_blank', rel: 'noopener noreferrer' });
    return node;
  }

  // ——— The rooms ———
  function hall() {
    const { state } = store, beds = garden(state), all = exhibits(state), papers = editions(state), paper = edition(state, today());
    const won = Object.keys(trophies).map((kind) => ({ kind, earned: Object.hasOwn(state.trophies, kind) }));
    const lots = district(state, events(), view.now, busy(), beds.slice(0, 2)), months = new Set(papers.map((day) => day.slice(0, 7))).size;
    const words = { garden: plural(beds.length, 'project'), gazette: plural(papers.length, 'edition'), releases: plural(all.length, 'exhibit'),
      trophies: `${won.filter((t) => t.earned).length} of ${won.length}`, district: plural(beds.length, 'site'), archive: plural(months, 'month') };
    const picture = scene('The museum’s entrance hall, with a cat asleep on the bench', (g, p) =>
      paintHall(g, { beds, release: all[0], trophies: won, lots, hour: hourNow(), editions: papers.length, drawers: months }, p),
    doors.map((door) => ({ ...door, key: `door-${door.id}`, name: doorNames[door.id], small: words[door.id], words: `${doorNames[door.id]}, ${words[door.id]}`, act: () => go(door.id) })));
    const news = [];
    if (paper.lead.kind !== 'quiet') news.push(['In today’s paper', paper.lead.headline, () => go('gazette', { day: today() })]);
    if (all[0]) news.push(['Newest exhibit', `${all[0].title}, ${all[0].project}`, () => go('releases', { release: all[0].id })]);
    const sprouting = beds.find((b) => b.growsAt && b.growsAt - b.earned.length === 1);
    if (sprouting) news.push(['About to grow', `${sprouting.project}, one milestone away`, () => go('garden', { project: sprouting.project, beds: Infinity })]);
    return [picture, news.length
      ? h('ul', 'museum-news', ...news.map(([label, text, act], i) => h('li', '', h('small', '', label), keyed(button(text, 'museum-link', act), `news-${i}`))))
      : h('p', 'museum-empty', 'The rooms fill up as projects reach milestones. Nothing has been recorded yet.')];
  }

  function releases() {
    const { state } = store, all = exhibits(state), at = all.findIndex((e) => e.id === ui.release);
    if (at >= 0) ui.plinths = Math.floor(at / plinthsPerPage);
    ui.plinths = clampPage(ui.plinths, all.length, plinthsPerPage);
    const items = all.slice(ui.plinths * plinthsPerPage, (ui.plinths + 1) * plinthsPerPage), chosen = all[at] ?? items[0];
    const nodes = [scene(`The release hall. ${items.map((e) => `${e.title}, ${e.project}`).join('. ') || 'Its plinths are empty.'}`,
      (g, p) => paintReleases(g, { items, selected: chosen?.id }, p),
      items.map((item, i) => ({ ...spots.releases(i), key: `exhibit-${item.id}`, name: item.title, small: item.project, words: `${item.title}, ${item.project}, ${onDay(dayOf(item.at))}`,
        pressed: item === chosen, act: () => pick({ release: item.id }, `${item.title}, ${item.project}`) }))),
    ...pager('plinths', ui.plinths, all.length, plinthsPerPage, (page) => {
      Object.assign(ui, { plinths: page, release: undefined, form: undefined });
      render(true);
    })];
    if (ui.form) return [...nodes, ui.form];
    const add = keyed(button('Add a release', 'museum-add', () => openRelease()), 'add');
    if (!chosen) return [...nodes, heading('No releases yet'),
      h('p', '', 'A confirmed deployment arrives here as a crate, and you decide whether it deserves a name. Commits and pushes never count as releases. If something shipped where the office couldn’t see it, add it yourself.'),
      ...(readOnly() ? [] : [add])];
    const named = chosen.kind === 'release', found = releaseEvidence(state, events(), chosen), tools = [];
    if (seenHere(chosen.at) || (live() && view.local && chosen.reel)) tools.push(keyed(button('Play the recording', '', () => play(chosen)), 'play'));
    if (named && chosen.video) tools.push(outside('Watch the video', chosen.video));
    if (named && chosen.link) tools.push(outside('Release page', chosen.link));
    if (!readOnly()) {
      if (named) tools.push(keyed(button('Edit', '', () => openRelease(chosen)), 'edit'), ...remove('Take down', 'releases', chosen.id));
      else tools.push(keyed(button('Name this release', 'museum-add', () => openRelease({ project: chosen.project, at: chosen.at, deployment: chosen.id, reel: chosen.reel })), 'name'));
      tools.push(add);
    }
    const deployment = named && state.deployments.find((d) => d.id === chosen.deployment);
    nodes.push(h('article', 'museum-label', heading(chosen.title),
      h('p', 'museum-meta', projectLink(chosen.project), ' ', time(dayOf(chosen.at)), ' ',
        !named ? 'Confirmed by its deployment, not named yet' : deployment ? 'Named by the curator, backed by a confirmed deployment' : 'Named by the curator, no deployment on record'),
      ...(named && chosen.notes ? [h('p', 'museum-prose', chosen.notes)] : []),
      ...(tools.length ? [h('div', 'museum-tools', ...tools)] : []),
      h('h4', '', 'What the records show'), ...facts(found), ...crew(found)));
    return nodes;
  }

  function gardenRoom() {
    const { state } = store, all = garden(state), at = all.findIndex((b) => b.project === ui.project);
    if (at >= 0) ui.beds = Math.floor(at / bedsPerPage);
    ui.beds = clampPage(ui.beds, all.length, bedsPerPage);
    const beds = all.slice(ui.beds * bedsPerPage, (ui.beds + 1) * bedsPerPage), chosen = all[at] ?? beds[0];
    const nodes = [scene(`The glasshouse. ${beds.map((b) => `${b.project}, ${plural(b.earned.length, 'milestone')}`).join('. ') || 'Its planters are empty.'}`,
      (g, p) => paintGarden(g, { beds, hour: hourNow() }, p),
      beds.map((bed, i) => ({ ...spots.garden(i), key: `bed-${bed.project}`, name: bed.project, small: plural(bed.earned.length, 'milestone'), pressed: bed === chosen,
        act: () => pick({ project: bed.project }, `${bed.project}, ${plural(bed.earned.length, 'milestone')}`) }))),
    ...pager('beds', ui.beds, all.length, bedsPerPage, (page) => {
      Object.assign(ui, { beds: page, project: undefined });
      render(true);
    })];
    if (!chosen) return [...nodes, heading('Nothing planted yet'), h('p', '', 'Each project gets a planter the first time its work is recorded.')];
    const grows = chosen.growsAt ? `${plural(chosen.growsAt - chosen.earned.length, 'more milestone')} until it grows again.` : 'Fully grown.';
    const dates = (kind) => h('li', '', h('span', '', milestones[kind]), time(chosen.marks[kind]));
    nodes.push(h('article', 'museum-label', heading(chosen.project),
      h('p', 'museum-prose', `Size ${chosen.stage} of 7. ${grows} Milestones make it taller, named releases flower and confirmed deployments bear fruit. Staying busy does nothing.`),
      h('div', 'museum-tools', ...(chosen.blooms || chosen.fruit ? [keyed(button('See its releases', '', () => {
        const first = exhibits(state).find((e) => e.project === chosen.project);
        go('releases', { release: first?.id });
      }), 'its-releases')] : []), keyed(button('See its building', '', () => go('district', { project: chosen.project, lots: Infinity })), 'its-building')),
      h('div', 'museum-columns',
        h('section', '', h('h4', '', 'Reached'), h('ul', 'museum-dates', ...[...chosen.earned].sort((a, b) => (chosen.marks[a] < chosen.marks[b] ? -1 : 1)).map(dates))),
        ...(chosen.next.length ? [h('section', '', h('h4', '', 'Still to come'), h('ul', 'museum-dates', ...chosen.next.map((kind) => h('li', '', milestones[kind]))))] : []))));
    return nodes;
  }

  function gazette() {
    const { state } = store, days = [...new Set([...editions(state), today()])].sort();
    if (!days.includes(ui.day)) ui.day = days.at(-1);
    const at = days.indexOf(ui.day), paper = edition(state, ui.day), { lead } = paper;
    const turn = (day) => pick({ day }, `Edition of ${onDay(day)}`);
    const back = keyed(button('Earlier', '', () => turn(days[at - 1])), 'earlier'), next = keyed(button('Later', '', () => turn(days[at + 1])), 'later'), jump = keyed(h('select'), 'edition');
    back.disabled = !at;
    next.disabled = at === days.length - 1;
    jump.setAttribute('aria-label', 'Edition');
    jump.append(...[...days].reverse().map((day) => new Option(onDay(day), day, false, day === ui.day)));
    jump.onchange = () => turn(jump.value);

    const picture = h('canvas');
    picture.width = pictureWidth;
    picture.height = pictureHeight;
    picture.setAttribute('role', 'img');
    picture.setAttribute('aria-label', 'A drawing for the lead story');
    const plot = garden(state).filter((b) => b.project === lead.project), day = (e) => dayOf(e.at) === ui.day && e.project === lead.project;
    const trophy = lead.kind === 'trophy' && Object.keys(trophies).find((kind) => lead.headline.includes(trophies[kind][0]));
    paintPicture(picture.getContext('2d', { willReadFrequently: true }), { ...lead, figure: trophy || 'award' },
      { release: exhibits(state).find((e) => day(e) && e.kind === lead.kind), bed: plot[0], lot: district(state, [], startOf(ui.day), new Set(), plot)[0] });

    const story = ({ headline, text }) => h('article', '', h('h4', '', headline), h('p', '', text));
    const trouble = paper.incidents.map((i) => h('li', '', h('strong', '', i.project), ' ',
      `${plural(i.n, 'failed test run')}. ${i.open ? 'No verified pass had followed by the end of the day.' : 'A verified pass followed the same way.'}`));
    if (paper.errors) trouble.push(h('li', '', `${plural(paper.errors, 'other tool call')} ended in an error. Most need no fixing, so they are only counted.`));
    const { known, strangers } = crewOf(state, paper.by), numbers = paper.projects.filter((p) => p.work || p.failed || p.errors);
    const head = (name) => h('th', '', name);
    return [h('div', 'museum-pager', back, jump, next),
      h('article', 'gazette',
        h('header', '', keyed(Object.assign(h('h3', '', 'The After Hours Gazette'), { tabIndex: -1 }), 'heading'),
          h('p', '', h('span', '', `No. ${at + 1}`), h('span', '', full.format(startOf(ui.day))), h('span', '', ui.day === today() ? 'Still being written' : 'Final edition'))),
        h('div', 'gazette-lead', h('div', '', h('h4', '', lead.headline), h('p', '', lead.text)), h('figure', '', picture)),
        h('div', 'gazette-columns',
          ...paper.stories.map(story),
          h('section', '', h('h4', '', 'Incidents'), trouble.length ? h('ul', '', ...trouble) : h('p', '', 'No failed tests or tool calls on record.')),
          ...(numbers.length ? [h('section', '', h('h4', '', 'In numbers'), h('div', 'gazette-table', h('table', '',
            h('thead', '', h('tr', '', head('Project'), head('Passes'), head('Failed'), head('Commits'))),
            h('tbody', '', ...numbers.map((p) => h('tr', '', h('td', '', p.project), ...[p.passes, p.failed, p.commits].map((n) => h('td', '', String(n ?? 0)))))))))] : []),
          ...(known.length || strangers ? [h('section', '', h('h4', '', 'On shift'), h('p', '', [...known.map((p) => p.name), ...(strangers ? [plural(strangers, 'other session')] : [])].join(', ')))] : [])),
        h('footer', '', 'Written from the office journal. Editions close at midnight UTC.'))];
  }

  function cabinet() {
    const { state } = store, awards = [...state.awards].sort((a, b) => b.at - a.at), kinds = Object.keys(trophies);
    const at = awards.findIndex((a) => a.id === ui.trophy);
    if (at >= 0) ui.awards = Math.floor(at / awardsPerPage);
    ui.awards = clampPage(ui.awards, awards.length, awardsPerPage);
    const shelf = awards.slice(ui.awards * awardsPerPage, (ui.awards + 1) * awardsPerPage), won = kinds.map((kind) => ({ kind, earned: Object.hasOwn(state.trophies, kind) }));
    const chosen = awards[at]?.id ?? (kinds.includes(ui.trophy) ? ui.trophy : won.find((t) => t.earned)?.kind ?? kinds[0]), award = awards.find((a) => a.id === chosen);
    const nodes = [scene(`The trophy cabinet. ${won.filter((t) => t.earned).length} of ${won.length} trophies earned, ${plural(awards.length, 'award')} given.`,
      (g, p) => paintTrophies(g, { awards: shelf, trophies: won, selected: chosen }, p),
      [...shelf.map((a, i) => ({ ...spots.awards(i), key: `award-${a.id}`, name: a.title, words: `${a.title}, awarded by the curator`, pressed: a.id === chosen, act: () => pick({ trophy: a.id }, a.title) })),
        ...won.map(({ kind, earned }, i) => ({ ...spots.trophies(i), key: `trophy-${kind}`, name: trophies[kind][0], words: `${trophies[kind][0]}, ${earned ? 'earned' : 'not earned yet'}`,
          pressed: kind === chosen, act: () => pick({ trophy: kind }, trophies[kind][0]) }))]),
    ...pager('awards', ui.awards, awards.length, awardsPerPage, (page) => {
      Object.assign(ui, { awards: page, trophy: undefined, form: undefined });
      render(true);
    })];
    if (ui.form) return [...nodes, ui.form];
    const give = readOnly() ? [] : [keyed(button('Award a trophy', 'museum-add', () => openAward()), 'award')];
    if (award) return [...nodes, h('article', 'museum-label', heading(award.title),
      h('p', 'museum-meta', ...(award.project ? [projectLink(award.project), ' '] : []), time(dayOf(award.at)), ' Awarded by the curator'),
      ...(award.reason ? [h('p', 'museum-prose', award.reason)] : []),
      h('div', 'museum-tools', ...(readOnly() ? [] : [keyed(button('Edit', '', () => openAward(award)), 'edit'), ...remove('Take back', 'awards', award.id)]), ...give))];
    const win = state.trophies[chosen];
    return [...nodes, h('article', 'museum-label', heading(trophies[chosen][0]),
      h('p', 'museum-meta', ...(win ? [...(win.project ? [projectLink(win.project), ' '] : []), time(win.day), ' Earned on the records'] : ['Not earned yet'])),
      h('p', 'museum-prose', `${trophies[chosen][1]}.`), h('div', 'museum-tools', ...give),
      h('p', 'museum-fine', 'The two lower shelves fill themselves from the journal. The top shelf is for awards you give.'))];
  }

  function districtRoom() {
    const { state } = store, plots = garden(state), at = plots.findIndex((b) => b.project === ui.project);
    if (at >= 0) ui.lots = Math.floor(at / lotsPerPage);
    ui.lots = clampPage(ui.lots, plots.length, lotsPerPage);
    const lots = district(state, events(), view.now, busy(), plots.slice(ui.lots * lotsPerPage, (ui.lots + 1) * lotsPerPage)), chosen = lots.find((l) => l.project === ui.project) ?? lots[0];
    const progress = (l) => (l.broken ? 'tests failing' : l.building ? 'under construction' : l.storeys.length ? 'open' : 'foundations laid');
    const nodes = [scene(`The building district. ${lots.map((l) => `${l.project}, ${plural(l.storeys.length, 'storey')}, ${progress(l)}`).join('. ') || 'Only empty lots.'}`,
      (g, p) => paintDistrict(g, { lots, hour: hourNow() }, p),
      lots.map((lot, i) => ({ ...spots.district(i), key: `lot-${lot.project}`, name: lot.project, small: plural(lot.storeys.length, 'storey'), words: `${lot.project}, ${plural(lot.storeys.length, 'storey')}, ${progress(lot)}`,
        pressed: lot === chosen, act: () => pick({ project: lot.project }, `${lot.project}, ${progress(lot)}`) }))),
    ...pager('lots', ui.lots, plots.length, lotsPerPage, (page) => {
      Object.assign(ui, { lots: page, project: undefined });
      render(true);
    })];
    if (!chosen) return [...nodes, heading('Empty lots'), h('p', '', 'Building starts with a project’s first recorded work.')];
    const { stage, storeys, since } = chosen, parts = [
      ['Steel frame', 'a commit', stage.frame], ['Brick walls', 'a verified test pass', stage.walls], ['Roof beam on the hoist', 'a pull request', stage.hoist],
    ].map(([part, proof, done]) => {
      const row = h('li', '', h('span', '', part), h('small', '', done ? `In place: ${proof} is on record` : `Waits for ${proof}`));
      row.dataset.done = done;
      return row;
    });
    const top = [...storeys].reverse();
    return [...nodes, h('article', 'museum-label', heading(chosen.project),
      h('p', 'museum-prose', `Each named release or confirmed deployment finishes a storey. Work recorded since then goes into the next one.${chosen.broken ? ' The barrier is up because its last recorded test run failed.' : ''}`),
      h('div', 'museum-columns',
        h('section', '', h('h4', '', 'The next storey'), h('ul', 'museum-parts', ...parts), ...facts(since)),
        h('section', '', h('h4', '', 'Finished'), top.length
          ? h('ol', 'museum-dates', ...top.slice(0, 12).map((e) => h('li', '', keyed(button(e.title, 'museum-link', () => go('releases', { release: e.id })), `storey-${e.id}`), time(dayOf(e.at)))))
          : h('p', 'museum-empty', 'Nothing has shipped yet.'), ...(top.length > 12 ? [h('p', 'museum-fine', `And ${top.length - 12} older ones in the release hall.`)] : []))))];
  }

  function archive() {
    const { state } = store, all = records(state), months = new Map(), rows = h('ul', 'museum-records'), count = h('p', 'museum-fine'), more = keyed(button('Show more', '', () => {
      ui.shown += listLength;
      list();
    }), 'more');
    for (const r of all) {
      const month = r.day ? r.day.slice(0, 7) : 'undated';
      months.set(month, (months.get(month) ?? 0) + 1);
    }
    if (ui.month && !months.has(ui.month)) ui.month = '';
    function open(r) {
      if (r.kind === 'release' || r.kind === 'deployment') go('releases', { release: r.id });
      else if (r.kind === 'trophy') go('trophies', { trophy: r.id });
      else if (r.kind === 'milestone') go('garden', { project: r.project });
      else go('gazette', { day: r.day });
    }
    function list() {
      const found = searchRecords(all, { query: ui.query, kind: ui.kind, project: ui.filter, month: ui.month });
      count.textContent = found.length === all.length ? plural(all.length, 'record') : `${found.length} of ${plural(all.length, 'record')}`;
      rows.replaceChildren(...found.slice(0, ui.shown).map((r) => {
        const row = h('li', '', time(r.day), keyed(button(r.title, 'museum-link', () => open(r)), `record-${r.kind}-${r.project}-${r.id}`), h('small', '', [r.project, r.text].filter(Boolean).join(' · ')));
        row.dataset.kind = r.kind;
        return row;
      }));
      more.hidden = found.length <= ui.shown;
      for (const drawer of drawers.children) drawer.setAttribute('aria-pressed', drawer.dataset.month === ui.month);
    }
    const drawers = h('div', 'museum-drawers', ...[...months].map(([month, n]) => {
      const drawer = keyed(button('', '', () => {
        ui.month = ui.month === month ? '' : month;
        ui.shown = listLength;
        list();
      }), `month-${month}`);
      drawer.dataset.month = month;
      drawer.append(h('span', '', month === 'undated' ? 'Undated' : monthName.format(startOf(`${month}-01`))), h('small', '', plural(n, 'record')));
      return drawer;
    }));
    drawers.setAttribute('role', 'group');
    drawers.setAttribute('aria-label', 'Months');
    const search = keyed(input('query', { type: 'search', value: ui.query, autocomplete: 'off' }), 'search');
    const kind = keyed(h('select'), 'kind'), project = keyed(h('select'), 'filter');
    kind.append(new Option('Everything', ''), ...Object.entries(recordKinds).map(([id, name]) => new Option(name, id)));
    project.append(new Option('All projects', ''), ...[...new Set(all.map((r) => r.project).filter(Boolean))].sort().map((name) => new Option(name, name)));
    kind.value = ui.kind;
    project.value = ui.filter;
    if (project.selectedIndex < 0) project.value = ui.filter = '';
    search.oninput = kind.onchange = project.onchange = () => {
      Object.assign(ui, { query: search.value, kind: kind.value, filter: project.value, shown: listLength });
      list();
    };
    list();
    return [heading('Archive'), h('div', 'museum-search', field('Search', search), field('Kind', kind), field('Project', project)),
      ...(months.size ? [drawers] : []), count, rows, more,
      ...(all.length ? [] : [h('p', 'museum-empty', 'The drawers are empty. Records are filed here as they arrive.')]), ...backup()];
  }
  function backup() {
    if (readOnly()) return [];
    const file = input('archive', { type: 'file', accept: 'application/json,.json' });
    file.onchange = async () => {
      const [chosen] = file.files;
      if (!chosen) return;
      try {
        if (chosen.size > 4 << 20) throw new Error('That file is too large for a museum archive.');
        const saved = await chosen.text().then(JSON.parse).catch(() => {});
        if (destroyed) return;
        if (saved?.museum !== 'after-hours' || saved.state?.v !== 1) throw new Error('That file is not a museum archive.');
        curate((state) => mergeState(state, readState(saved.state)));
        say('The archive has been added to this collection.');
      } catch (e) {
        say(e.message);
      }
      file.value = '';
    };
    const save = keyed(button('Save a copy', '', () => {
      const link = h('a'), href = URL.createObjectURL(new Blob([JSON.stringify({ museum: 'after-hours', state: store.state })], { type: 'application/json' }));
      Object.assign(link, { href, download: `museum-${mode === 'demo' ? 'demo-' : ''}${today()}.json` }).click();
      setTimeout(() => URL.revokeObjectURL(href), 10_000);
    }), 'save');
    return [h('section', 'museum-backup', h('h4', '', 'Safekeeping'),
      h('p', '', mode === 'demo' ? 'The demo’s collection lasts until you close the page.' : 'The collection is kept in this browser and goes when its site data does. A copy holds project names, contributor names and your notes.'),
      h('div', 'museum-tools', save, field('Add a saved copy', file)))];
  }

  // ——— Curating ———
  function remove(label, list, id) {
    if (!ui.removing) return [keyed(button(label, '', () => {
      ui.removing = true;
      render(true);
      body.querySelector('[data-key=keep]')?.focus();
    }), 'remove')];
    return [keyed(button(`${label} for good`, 'museum-danger', () => {
      Object.assign(ui, { removing: false, release: undefined, trophy: undefined });
      curate((state) => { state[list] = state[list].filter((o) => o.id !== id); });
      focusHeading();
    }), 'remove'), keyed(button('Keep it', '', () => {
      ui.removing = false;
      render(true);
    }), 'keep')];
  }
  const focusHeading = () => body.querySelector('[data-key=heading]')?.focus({ preventScroll: true });
  // A day already over is meant whole; today only goes as far as now.
  const momentOf = (day) => (day === today() ? Math.floor(view.now) : startOf(day) + dayLength - 1);
  function form(title, fields, submit, cancel) {
    const node = h('form', 'museum-form', h('h3', '', title), ...fields,
      h('div', 'museum-tools', Object.assign(button('Save', 'museum-add'), { type: 'submit' }), button('Cancel', '', () => {
        ui.form = undefined;
        render(true);
        body.querySelector(`[data-key=${cancel}]`)?.focus();
      })));
    node.onsubmit = (e) => {
      e.preventDefault();
      submit(Object.fromEntries(new FormData(node)));
    };
    ui.form = node;
    ui.removing = false;
    say('');
    render(true);
    node.querySelector('input, select, textarea').focus();
  }
  function projectField(value, required) {
    const names = h('datalist');
    names.id = 'museum-projects';
    names.append(...garden(store.state).map((b) => new Option(b.project)));
    const control = input('project', { value: value ?? '', maxLength: 80, required, autocomplete: 'off' });
    control.setAttribute('list', names.id);
    return h('div', '', field('Project', control), names);
  }
  function openRelease(old = {}) {
    const { state } = store, taken = new Set(state.releases.filter((r) => r.id !== old.id).map((r) => r.deployment));
    const deployment = Object.assign(h('select'), { name: 'deployment' });
    deployment.append(new Option('None on record', ''), ...state.deployments.filter((d) => !taken.has(d.id)).sort((a, b) => b.at - a.at)
      .map((d) => new Option(`${d.project}, ${onDay(dayOf(d.at))}`, d.id, false, d.id === old.deployment)));
    const date = input('day', { type: 'date', required: true, max: today(), value: dayOf(old.at ?? view.now) }), project = projectField(old.project, true);
    const agree = () => {
      const d = state.deployments.find((d) => d.id === deployment.value);
      date.disabled = !!d;
      if (!d) return;
      date.value = dayOf(d.at);
      project.querySelector('input').value = d.project;
    };
    deployment.onchange = agree;
    agree();
    const notes = Object.assign(h('textarea'), { name: 'notes', maxLength: 600, rows: 3, value: old.notes ?? '' });
    const link = (name, value) => input(name, { type: 'url', value: value ?? '', maxLength: 500, placeholder: 'https://', pattern: 'https?://.+' });
    form(old.id ? 'Edit release' : 'Name a release', [
      field('Release name', input('title', { value: old.title ?? '', maxLength: 80, required: true, autocomplete: 'off' })), project,
      field('Confirmed deployment', deployment, 'Sets the project and the date'), field('Date', date),
      field('What changed', notes), field('Release page', link('link', old.link)), field('Video or recording', link('video', old.video)),
    ], (data) => {
      const d = store.state.deployments.find((d) => d.id === data.deployment), day = d ? undefined : data.day;
      // The hour counts as well, so an unchanged date keeps it.
      const at = d ? d.at : old.id && day === dayOf(old.at) ? old.at : momentOf(day), name = d ? d.project : data.project.trim();
      const release = cleanRelease({ ...data, project: name, id: old.id ?? crypto.getRandomValues(new Uint32Array(2)).join('-'), at,
        reel: d?.reel || (live() ? reelFor(events(), name, at) : '') });
      if (!release) return say('A release needs a name, a project and a date.');
      if ((data.link && !release.link) || (data.video && !release.video)) return say('Links must be complete web addresses, starting with https://.');
      Object.assign(ui, { form: undefined, release: release.id });
      curate((state) => { state.releases = [...state.releases.filter((r) => r.id !== release.id), release]; });
      focusHeading();
      say(`${release.title} is on show.`);
    }, old.id ? 'edit' : 'add');
  }
  function openAward(old = {}) {
    const reason = Object.assign(h('textarea'), { name: 'reason', maxLength: 300, rows: 2, value: old.reason ?? '' });
    form(old.id ? 'Edit award' : 'Award a trophy', [
      field('Name on the plate', input('title', { value: old.title ?? '', maxLength: 60, required: true, autocomplete: 'off' })), projectField(old.project, false),
      field('Date', input('day', { type: 'date', required: true, max: today(), value: dayOf(old.at ?? view.now) })), field('What for', reason),
    ], (data) => {
      const award = cleanAward({ ...data, id: old.id ?? crypto.getRandomValues(new Uint32Array(2)).join('-'), at: old.id && data.day === dayOf(old.at) ? old.at : momentOf(data.day) });
      if (!award) return say('An award needs a name and a date.');
      Object.assign(ui, { form: undefined, trophy: award.id });
      curate((state) => { state.awards = [...state.awards.filter((a) => a.id !== award.id), award]; });
      focusHeading();
      say(`${award.title} is in the cabinet.`);
    }, old.id ? 'edit' : 'award');
  }

  // ——— Showing it ———
  const rooms = { hall, releases, garden: gardenRoom, gazette, trophies: cabinet, district: districtRoom, archive };
  function describe() {
    if (store.failed) return 'This browser couldn’t save the collection. It lasts until you close the page.';
    if (mode === 'demo') return 'Demo. The releases and history on show are made up.';
    if (mode === 'replay') return 'Replay. The museum shows only what this recording holds and keeps none of it.';
    if (!view.local) return 'The journal stays on the office’s own computer. This collection holds what this browser has seen.';
    return view.partial ? 'Some earlier records are missing from the journal, so counts may be low.' : '';
  }
  // Busy sites and freshly playable moments change without a new record.
  function mood() {
    const parts = [...busy()].sort();
    if (ui.section === 'releases') {
      const frames = api.frames();
      for (const { id, at } of [...store.state.releases, ...store.state.deployments]) if (seenHere(at, frames)) parts.push(id);
    }
    return parts.join('|');
  }
  function render(asked = false) {
    const text = describe();
    if (note.textContent !== text) note.textContent = text;
    note.hidden = !text;
    const signature = `${ui.section}/${revision}/${mode}/${view.local}/${mood()}`;
    if (!asked) {
      if (signature === written) return;
      // Nobody's typing or open list is interrupted by news. The next update tries again.
      if (body.contains(document.activeElement) && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
    }
    written = signature;
    for (const tab of tabs.children) tab.setAttribute('aria-pressed', tab.dataset.key === ui.section);
    const key = body.contains(document.activeElement) ? document.activeElement.dataset.key : undefined, left = body.querySelector('.museum-scene')?.scrollLeft ?? 0, same = body.dataset.section === ui.section;
    repaint = undefined;
    body.dataset.section = ui.section;
    body.replaceChildren(...rooms[ui.section]());
    const strip = body.querySelector('.museum-scene');
    if (strip && same) strip.scrollLeft = left;
    repaint?.();
    // On narrow screens the scene is wider than the page, so bring the chosen exhibit along.
    const chosen = strip && strip.scrollWidth > strip.clientWidth && strip.querySelector('[aria-pressed=true]');
    if (chosen && asked) {
      const { offsetLeft, offsetWidth } = chosen;
      if (offsetLeft < strip.scrollLeft || offsetLeft + offsetWidth > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = offsetLeft - (strip.clientWidth - offsetWidth) / 2;
    }
    if (key) (body.querySelector(`[data-key="${CSS.escape(key)}"]:not(:disabled)`) ?? body.querySelector('[data-key=heading]'))?.focus({ preventScroll: true });
  }
  const clock = setInterval(() => {
    if (repaint && !still() && !document.hidden) repaint();
  }, frameLength);
  const sized = new ResizeObserver(() => repaint?.());
  sized.observe(body);

  let calm, hour;
  return {
    update(next) {
      view = next;
      choose();
      shownAt = view.now;
      read();
      render();
      const nowHour = Math.floor(hourNow());
      if (still() && (calm !== true || hour !== nowHour)) repaint?.();
      calm = still();
      hour = nowHour;
    },
    destroy() {
      destroyed = true;
      clearInterval(clock);
      sized.disconnect();
      root.replaceChildren();
    },
  };
}
