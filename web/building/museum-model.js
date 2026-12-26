// What the museum knows: counts per project and day, incidents, deployments, and
// the releases and awards somebody deliberately named. Pure, apart from the store
// at the end. Dates are UTC days, like everywhere else in the office's history.
import { hash } from '../crew/profiles.js';

export const dayLength = 86_400_000;
export const dayOf = (at) => new Date(at).toISOString().slice(0, 10);
export const startOf = (day) => Date.parse(day);
const version = 1,
  limits = { days: 3000, projects: 200, deployments: 200, incidents: 400, releases: 200, awards: 100, people: 500, crew: 24 };
// Deployment steps closer together than this belong to one deployment.
const oneRollout = 30 * 60_000;

// One day of one project. Everything counted here is a finished call with a known result.
const counters = ['work', 'commits', 'pulls', 'reviews', 'passes', 'failed', 'errors'];
const byArtifact = { commit: 'commits', pr: 'pulls', review: 'reviews' };
const made = new Set(['commit', 'pr', 'review', 'test', 'deploy', 'edit', 'create', 'push']);
const settled = new Set(['ok', 'failed', 'tests-passed']);
export const personKey = (id) => hash(id).toString(36);

export function emptyState() {
  return { v: version, days: {}, carry: {}, marks: {}, trophies: {}, deployments: [], incidents: [], releases: [], awards: [], people: {} };
}
const own = (object, key) => (Object.hasOwn(object, key) ? object[key] : undefined);
// Project names come from directories, so one could be called __proto__.
function put(object, key, value) {
  Object.defineProperty(object, key, { value, enumerable: true, configurable: true, writable: true });
  return value;
}
const sum = (rows, key) => rows.reduce((n, row) => n + (row[key] ?? 0), 0);

// ——— Reading the journal ———
function leads(events) {
  const parents = new Map();
  for (const e of events) if (e.parent) parents.set(e.worker, e.parent);
  return (id) => {
    const line = new Set();
    while (parents.has(id) && !line.has(id)) {
      line.add(id);
      id = parents.get(id);
    }
    return id;
  };
}
// The main session that last worked on a project before a moment. Its recording may show it.
export function reelFor(events, project, at) {
  let last;
  for (const e of events) if (e.project === project && e.kind === 'result' && e.at <= at && !(last?.at > e.at)) last = e;
  return last ? leads(events)(last.worker) : '';
}

export function tally(events) {
  const days = new Map(), deployments = [], incidents = [], passes = [], lead = leads(events), seen = new Set();
  const failing = new Map(), rollout = new Map();
  for (const e of [...events].sort((a, b) => a.at - b.at)) {
    if (e.kind !== 'result' || !settled.has(e.outcome) || !e.project || !Number.isFinite(e.at) || seen.has(e.id)) continue;
    seen.add(e.id);
    const { project, artifact } = e, at = Math.round(e.at), key = JSON.stringify([project, dayOf(at)]), scope = personKey(e.scope || project), person = personKey(e.worker);
    if (!days.has(key)) days.set(key, { project, day: dayOf(at), by: new Set() });
    const row = days.get(key), add = (name) => { row[name] = (row[name] ?? 0) + 1; };
    const place = `${scope} ${project}`;
    if (e.outcome === 'failed') {
      if (artifact !== 'test' && e.cue !== 'test-failed') {
        add('errors');
        continue;
      }
      add('failed');
      const open = failing.get(place);
      if (open) {
        open.n++;
        open.last = at;
      } else {
        const incident = { id: `i${personKey(`${place}|${at}`)}`, project, scope, at, last: at, n: 1 };
        failing.set(place, incident);
        incidents.push(incident);
      }
      continue;
    }
    add('work');
    if (made.has(artifact) || e.outcome === 'tests-passed') row.by.add(person);
    if (e.outcome === 'tests-passed') {
      add('passes');
      passes.push({ project, scope, at });
      const open = failing.get(place);
      if (open) open.end = at;
      failing.delete(place);
    } else if (byArtifact[artifact]) add(byArtifact[artifact]);
    else if (artifact === 'deploy') {
      let last = rollout.get(place);
      if (last && at - last.last <= oneRollout) {
        last.last = at;
        last.n++;
      } else {
        last = { id: `d${personKey(`${place}|${at}`)}`, project, scope, at, last: at, n: 1, by: [], reel: lead(e.worker) };
        rollout.set(place, last);
        deployments.push(last);
      }
      if (!last.by.includes(person)) last.by.push(person);
    }
  }
  return { days: [...days.values()].map(({ by, ...row }) => ({ ...row, by: [...by].slice(0, limits.crew) })), deployments, incidents, passes };
}

// Folds a journal window into the state. The same window can be read any number of
// times, by any number of tabs: a day keeps its fullest count. Returns whether it changed.
export function ingest(state, events, { memory = {}, workers = [], now = Date.now() } = {}) {
  const before = JSON.stringify(state), found = tally(events.filter((e) => e.at <= now + dayLength));
  const day = (project, date) => {
    const kept = own(state.carry, project);
    if (kept && date <= kept.until) return;
    const days = own(state.days, project) ?? put(state.days, project, {});
    return (days[date] ??= {});
  };
  for (const row of found.days) {
    const entry = day(row.project, row.day);
    if (!entry) continue;
    for (const name of counters) if (row[name] > (entry[name] ?? 0)) entry[name] = row[name];
    const by = [...new Set([...(entry.by ?? []), ...row.by])].slice(0, limits.crew);
    if (by.length) entry.by = by;
  }
  for (const [project, stats] of Object.entries(memory)) for (const date of stats.days ?? []) if (isDay(date)) day(project, date);
  for (const next of found.deployments) {
    const old = state.deployments.find((d) => d.project === next.project && d.scope === next.scope &&
      next.at <= d.last + oneRollout && next.last >= d.at - oneRollout);
    if (!old) state.deployments.push(next);
    else Object.assign(old, { at: Math.min(old.at, next.at), last: Math.max(old.last, next.last), n: Math.max(old.n, next.n),
      by: [...new Set([...old.by, ...next.by])].slice(0, limits.crew) });
  }
  for (const next of found.incidents) {
    // An incident that nobody saw end goes on, even if its first failure has left the journal.
    const old = state.incidents.find((i) => i.project === next.project && i.scope === next.scope &&
      next.last >= i.at && next.at <= (i.end ?? Infinity));
    if (!old) state.incidents.push(next);
    else {
      Object.assign(old, { at: Math.min(old.at, next.at), last: Math.max(old.last, next.last), n: Math.max(old.n, next.n) });
      if (next.end) old.end = next.end;
    }
  }
  for (const incident of state.incidents) if (!incident.end) {
    const pass = found.passes.find((p) => p.project === incident.project && p.scope === incident.scope && p.at > incident.last);
    if (pass) incident.end = pass.at;
  }
  const mentioned = new Set(Object.values(state.days).flatMap((days) => Object.values(days).flatMap((d) => d.by ?? [])));
  for (const w of workers) {
    const key = personKey(w.id);
    if (!w.name || !mentioned.has(key)) continue;
    const person = { name: String(w.name).slice(0, 60), role: String(w.role ?? '').slice(0, 30) };
    if (state.people[key]?.name !== person.name || state.people[key]?.role !== person.role) state.people[key] = person;
  }
  trim(state);
  award(state, memory);
  return JSON.stringify(state) !== before;
}

// Old days fold into a running total, so nothing a project has earned is lost.
function trim(state) {
  for (const list of ['deployments', 'incidents', 'releases', 'awards'])
    state[list] = state[list].sort((a, b) => a.at - b.at).slice(-limits[list]);
  const all = Object.entries(state.days).flatMap(([project, days]) => Object.entries(days).map(([date, row]) => ({ project, date, row })));
  if (all.length > limits.days) {
    all.sort((a, b) => (a.date < b.date ? -1 : 1));
    for (const { project, date, row } of all.slice(0, all.length - limits.days)) {
      const kept = own(state.carry, project) ?? put(state.carry, project, { until: '', days: 0, passes: 0 });
      Object.assign(kept, { until: date, days: kept.days + 1, passes: kept.passes + (row.passes ?? 0) });
      delete state.days[project][date];
    }
  }
  const people = Object.keys(state.people);
  for (const key of people.slice(0, Math.max(0, people.length - limits.people))) delete state.people[key];
}

// ——— Milestones and trophies ———
// The garden grows by these alone. Being busy is not one of them.
export const milestones = {
  started: 'First recorded work',
  passed: 'First verified test pass',
  reviewed: 'First review handed in',
  opened: 'First pull request',
  comeback: 'First recovery from failed tests',
  deployed: 'First confirmed deployment',
  released: 'First named release',
  week: '7 active days',
  passes25: '25 verified test passes',
  month: '30 active days',
  released3: '3 named releases',
  passes100: '100 verified test passes',
  quarter: '90 active days',
};
const growth = [1, 2, 4, 6, 8, 10, 12];
export const stageOf = (count) => growth.filter((n) => count >= n).length;

export const trophies = {
  green: ['Green lamp', 'A first verified test pass'],
  phoenix: ['Back from red', 'Failed tests, then a verified pass in the same checkout'],
  door: ['Open door', 'A first pull request'],
  glass: ['Second pair of eyes', 'A first review handed in'],
  rocket: ['Ribbon cutting', 'A first confirmed deployment'],
  star: ['Opening night', 'A first release, named by you'],
  crew: ['Full table', 'Five contributors to one project in a day'],
  shield: ['Clean sweep', 'Five verified passes in a day without a failed run'],
  week: ['Seven lanterns', 'Seven active days on one project'],
  moon: ['Full moon', 'Thirty active days on one project'],
  laurel: ['One hundred', 'A hundred verified passes in one project'],
  city: ['Three doors down', 'Releases or deployments in three projects'],
};

const dated = (at) => (at ? dayOf(at) : undefined);
function award(state, memory) {
  const mark = (project, kind, day) => {
    const marks = own(state.marks, project) ?? put(state.marks, project, {});
    // An empty date means the records do not say when. A later finding never postpones one.
    if (day !== undefined && (marks[kind] === undefined || (marks[kind] && day && day < marks[kind]))) marks[kind] = day;
  };
  const win = (kind, day, project) => {
    if (day !== undefined && !Object.hasOwn(state.trophies, kind)) state.trophies[kind] = { day, project };
  };
  for (const project of projectNames(state)) {
    const days = Object.entries(own(state.days, project) ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)), kept = own(state.carry, project);
    const first = (key) => days.find(([, d]) => d[key])?.[0];
    const nth = (n) => {
      const before = kept?.days ?? 0;
      return before >= n ? '' : days[n - before - 1]?.[0];
    };
    const told = own(memory, project)?.passed ?? 0;
    const passed = (n) => {
      let total = kept?.passes ?? 0;
      if (total >= n) return '';
      for (const [day, d] of days) if ((total += d.passes ?? 0) >= n) return day;
      return told >= n ? '' : undefined;
    };
    const releases = state.releases.filter((r) => r.project === project).sort((a, b) => a.at - b.at);
    const shipped = state.deployments.filter((d) => d.project === project).sort((a, b) => a.at - b.at);
    const back = state.incidents.filter((i) => i.project === project && i.end).sort((a, b) => a.end - b.end)[0];
    mark(project, 'started', kept ? '' : days[0]?.[0]);
    mark(project, 'passed', passed(1));
    mark(project, 'reviewed', first('reviews'));
    mark(project, 'opened', first('pulls'));
    mark(project, 'comeback', dated(back?.end));
    mark(project, 'deployed', dated(shipped[0]?.at));
    mark(project, 'week', nth(7));
    mark(project, 'month', nth(30));
    mark(project, 'quarter', nth(90));
    mark(project, 'passes25', passed(25));
    mark(project, 'passes100', passed(100));
    // Releases are somebody's own words, so taking one down takes its milestone along.
    const marks = own(state.marks, project);
    for (const [kind, n] of [['released', 1], ['released3', 3]])
      if (marks) {
        if (releases[n - 1]) marks[kind] = dayOf(releases[n - 1].at);
        else delete marks[kind];
      }
    for (const [day, d] of days) {
      if ((d.by?.length ?? 0) >= 5) win('crew', day, project);
      if (d.passes >= 5 && !d.failed) win('shield', day, project);
    }
  }
  for (const [kind, mark] of [['green', 'passed'], ['phoenix', 'comeback'], ['door', 'opened'], ['glass', 'reviewed'], ['rocket', 'deployed'],
    ['week', 'week'], ['moon', 'month'], ['laurel', 'passes100']]) {
    const found = Object.entries(state.marks).filter(([, m]) => m[mark] !== undefined).sort(([, a], [, b]) => (a[mark] < b[mark] ? -1 : 1));
    if (found.length) win(kind, found[0][1][mark], found[0][0]);
  }
  delete state.trophies.star;
  const opening = [...state.releases].sort((a, b) => a.at - b.at)[0];
  if (opening) win('star', dayOf(opening.at), opening.project);
  delete state.trophies.city;
  const doors = new Map();
  for (const { project, at } of [...state.releases, ...state.deployments].sort((a, b) => a.at - b.at)) if (!doors.has(project)) doors.set(project, at);
  const third = [...doors][2];
  if (third) win('city', dayOf(third[1]), third[0]);
}

export function projectNames(state) {
  return [...new Set([...Object.keys(state.days), ...Object.keys(state.carry), ...Object.keys(state.marks),
    ...state.releases.map((r) => r.project), ...state.deployments.map((d) => d.project)])];
}
const lastDay = (state, project) => Object.keys(own(state.days, project) ?? {}).reduce((a, b) => (a > b ? a : b), own(state.carry, project)?.until ?? '');

// ——— Exhibits ———
// What the records say about one project between two moments. The journal is exact.
// Days that have left it are counted whole, except the one the window opens on.
// The day the journal opens on may be incomplete there, so its fullest count stands,
// unless the window begins or ends inside it. Then only the journal can tell it apart.
export function evidence(state, events, project, from, to) {
  const total = { commits: 0, pulls: 0, reviews: 0, passes: 0, failed: 0, deployments: 0, by: [], days: 0, since: undefined };
  const by = new Set(), active = new Set();
  let oldest = Infinity;
  for (const e of events) if (e.at < oldest) oldest = e.at;
  const edge = oldest === Infinity ? '9999' : dayOf(oldest), first = from === -Infinity ? '' : dayOf(from),
    cut = first === edge || dayOf(to) === edge;
  const count = (row, date) => {
    for (const key of ['commits', 'pulls', 'reviews', 'passes', 'failed']) total[key] += row[key] ?? 0;
    for (const person of row.by ?? []) by.add(person);
    active.add(date);
  };
  const inside = events.filter((e) => e.project === project && e.at > from && e.at <= to && (cut ? dayOf(e.at) >= edge : dayOf(e.at) > edge));
  for (const row of tally(inside).days) count(row, row.day);
  for (const [date, row] of Object.entries(own(state.days, project) ?? {}))
    if ((cut ? date < edge : date <= edge) && date <= dayOf(to) && date > first) count(row, date);
  total.deployments = state.deployments.filter((d) => d.project === project && d.at > from && d.at <= to).length;
  total.by = [...by];
  total.days = active.size;
  total.since = [...active].sort()[0];
  return total;
}
export function crewOf(state, keys) {
  const known = new Map(), strangers = keys.filter((key) => !state.people[key]).length;
  // A regular comes back as a new session, under the same name.
  for (const key of keys) if (state.people[key]) known.set(state.people[key].name, state.people[key]);
  return { known: [...known.values()], strangers };
}

// Named releases, and deployments nobody has named yet. Newest first.
export function exhibits(state) {
  const named = new Set(state.releases.map((r) => r.deployment).filter(Boolean));
  return [
    ...state.releases.map((r) => ({ ...r, kind: 'release' })),
    ...state.deployments.filter((d) => !named.has(d.id)).map((d) => ({ ...d, kind: 'deployment', title: 'Unnamed deployment' })),
  ].sort((a, b) => b.at - a.at);
}
const previous = (list, item) => list.filter((other) => other.project === item.project && other.id !== item.id && other.at < item.at)
  .reduce((at, other) => Math.max(at, other.at), -Infinity);
// A release covers the work since the release before it.
export const releaseEvidence = (state, events, item) =>
  evidence(state, events, item.project, previous(item.kind === 'deployment' ? exhibits(state) : state.releases, item), item.at);

export function garden(state) {
  return projectNames(state).map((project) => {
    const marks = own(state.marks, project) ?? {}, earned = Object.keys(milestones).filter((kind) => marks[kind] !== undefined);
    return {
      project, seed: hash(project), marks, earned, stage: Math.max(1, stageOf(earned.length)),
      growsAt: growth.find((n) => n > earned.length),
      next: Object.keys(milestones).filter((kind) => marks[kind] === undefined),
      blooms: state.releases.filter((r) => r.project === project).length,
      fruit: state.deployments.filter((d) => d.project === project).length,
      last: lastDay(state, project),
    };
  }).sort((a, b) => (a.last === b.last ? (a.project < b.project ? -1 : 1) : a.last > b.last ? -1 : 1));
}

// A building gains a storey when something ships. Work since then is the storey on top.
export function district(state, events, now, busy = new Set(), plots = garden(state)) {
  return plots.map(({ project, seed, last }) => {
    const storeys = exhibits(state).filter((e) => e.project === project).reverse(),
      since = evidence(state, events, project, storeys.at(-1)?.at ?? -Infinity, now);
    const stage = { frame: since.commits > 0, walls: since.passes > 0, hoist: since.pulls > 0 };
    return {
      project, seed, storeys, since, stage, last, busy: busy.has(project),
      broken: state.incidents.some((i) => i.project === project && !i.end && now - i.last < 7 * dayLength),
      building: since.days > 0 && !!last && now - startOf(last) < 7 * dayLength,
    };
  });
}

// ——— The newspaper ———
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export { plural };
const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

export function editions(state) {
  const days = new Set();
  for (const rows of Object.values(state.days)) for (const day of Object.keys(rows)) days.add(day);
  for (const { at } of [...state.releases, ...state.deployments]) days.add(dayOf(at));
  return [...days].sort();
}
export function edition(state, day) {
  const on = (at) => at !== undefined && dayOf(at) === day;
  const projects = Object.keys(state.days).filter((name) => Object.hasOwn(state.days[name], day))
    .map((project) => ({ project, ...state.days[project][day] }))
    .sort((a, b) => (b.passes ?? 0) + (b.commits ?? 0) - (a.passes ?? 0) - (a.commits ?? 0) || (b.work ?? 0) - (a.work ?? 0) || (a.project < b.project ? -1 : 1));
  const stories = [], tell = (kind, project, headline, text) => stories.push({ kind, project, headline, text });
  const named = new Set(state.releases.map((r) => r.deployment).filter(Boolean));
  for (const r of state.releases.filter((r) => on(r.at)))
    tell('release', r.project, `${r.project} opens ${r.title}`, r.notes || 'The release went on show in the museum today, named by the curator.');
  for (const d of state.deployments.filter((d) => on(d.at) && !named.has(d.id)))
    tell('deployment', d.project, `${d.project} is deployed`, `The deployment reported success${d.n > 1 ? ` over ${plural(d.n, 'step')}` : ''}. It has no name yet; its crate waits in the release hall.`);
  for (const i of state.incidents.filter((i) => on(i.end)))
    tell('comeback', i.project, `${i.project} is green again`, `${plural(i.n, 'failed test run')} came first. The next verified run in the same checkout passed.`);
  for (const [kind, { day: won, project }] of Object.entries(state.trophies)) if (won === day && kind !== 'star')
    tell('trophy', project, `“${trophies[kind][0]}” joins the cabinet`, `${trophies[kind][1]}: ${project} got there.`);
  for (const a of state.awards.filter((a) => on(a.at))) tell('award', a.project, `The curator awards “${a.title}”`, a.reason || 'No reason was written down.');
  for (const [project, marks] of Object.entries(state.marks)) {
    const grown = ['week', 'month', 'quarter', 'passes25', 'passes100'].filter((kind) => marks[kind] === day);
    if (grown.length) tell('garden', project, `${project} reaches ${listed(grown.map((kind) => milestones[kind]))}`, 'Its plant in the glasshouse has another milestone to show for it.');
  }
  const pulls = projects.filter((p) => p.pulls);
  if (pulls.length) tell('pulls', pulls[0].project, `${plural(sum(pulls, 'pulls'), 'pull request')} opened`, `In ${listed(pulls.map((p) => p.project))}.`);
  if (!stories.length) {
    const top = projects[0];
    if (top?.passes) tell('tests', top.project, `${top.project} keeps the lamp green`, `${plural(top.passes, 'verified test pass', 'verified test passes')}${top.failed ? ` and ${plural(top.failed, 'failed run')}` : ''} on record.`);
    else if (top?.work) tell('work', top.project, `Steady work on ${top.project}`, `${plural(top.work, 'call')} finished with a known result. Nothing shipped.`);
    else if (top) tell('work', top.project, `Lights on at ${top.project}`, 'The office remembers that somebody worked here. The details were not recorded.');
    else tell('quiet', '', 'A quiet day at the office', 'Nothing was recorded.');
  }
  const incidents = state.incidents.filter((i) => dayOf(i.at) <= day && (on(i.at) || on(i.end) || on(i.last)))
    .map((i) => ({ ...i, open: !i.end || dayOf(i.end) > day })).sort((a, b) => b.open - a.open || a.at - b.at);
  return {
    day, lead: stories[0], stories: stories.slice(1), incidents, projects,
    errors: sum(projects, 'errors'),
    totals: Object.fromEntries(counters.map((key) => [key, sum(projects, key)])),
    by: [...new Set(projects.flatMap((p) => p.by ?? []))],
  };
}

// ——— The archive ———
export const recordKinds = { release: 'Releases', deployment: 'Deployments', trophy: 'Trophies', milestone: 'Milestones', incident: 'Incidents', edition: 'Newspapers' };
export function records(state) {
  const list = exhibits(state).map((e) => ({ kind: e.kind, at: e.at, day: dayOf(e.at), project: e.project, id: e.id, title: e.kind === 'release' ? e.title : 'Confirmed deployment', text: e.notes ?? '' }));
  for (const [kind, { day, project }] of Object.entries(state.trophies)) list.push({ kind: 'trophy', day, project, id: kind, title: trophies[kind][0], text: trophies[kind][1] });
  for (const a of state.awards) list.push({ kind: 'trophy', at: a.at, day: dayOf(a.at), project: a.project, id: a.id, title: a.title, text: a.reason });
  for (const [project, marks] of Object.entries(state.marks))
    for (const [kind, day] of Object.entries(marks)) list.push({ kind: 'milestone', day, project, id: kind, title: milestones[kind], text: '' });
  for (const i of state.incidents) {
    const day = dayOf(i.at), after = i.end && Math.round((startOf(dayOf(i.end)) - startOf(day)) / dayLength);
    list.push({ kind: 'incident', at: i.at, day, project: i.project, id: i.id, title: plural(i.n, 'failed test run'),
      text: !i.end ? 'No later pass on record' : after ? `Passed again after ${plural(after, 'day')}` : 'Passed again the same day' });
  }
  for (const day of editions(state)) {
    const { lead } = edition(state, day);
    list.push({ kind: 'edition', day, project: '', id: day, title: lead.headline, text: '' });
  }
  const rank = Object.keys(recordKinds);
  return list.sort((a, b) => (a.day === b.day ? (b.at ?? 0) - (a.at ?? 0) || rank.indexOf(a.kind) - rank.indexOf(b.kind) : a.day > b.day ? -1 : 1));
}
export function searchRecords(list, { query = '', kind = '', project = '', month = '' } = {}) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((r) => (!kind || r.kind === kind) && (!project || r.project === project) && (!month || (r.day ? r.day.startsWith(month) : month === 'undated')) &&
    (!words.length || words.every((word) => `${r.title} ${r.project} ${r.text} ${r.day}`.toLowerCase().includes(word))));
}

// ——— Curating ———
const text = (value, length) => (typeof value === 'string' ? value.trim().slice(0, length) : '');
const whole = (n) => Number.isSafeInteger(n) && n >= 0;
const isDay = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s));
export function webAddress(value) {
  try {
    const url = new URL(text(value, 500));
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}
export function cleanRelease(o) {
  const project = text(o?.project, 80), title = text(o?.title, 80);
  if (!project || !title || !whole(o.at) || !text(o.id, 40)) return;
  return { id: text(o.id, 40), project, title, at: o.at, notes: text(o.notes, 600), link: webAddress(o.link), video: webAddress(o.video),
    deployment: text(o.deployment, 40), reel: text(o.reel, 200) };
}
export function cleanAward(o) {
  const title = text(o?.title, 60);
  if (!title || !whole(o.at) || !text(o.id, 40)) return;
  return { id: text(o.id, 40), title, at: o.at, project: text(o.project, 80), reason: text(o.reason, 300) };
}

// Storage and imported files are read the same way: anything unexpected is dropped.
export function readState(source) {
  const state = emptyState();
  if (source?.v !== version) return state;
  const object = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {}), list = (o) => (Array.isArray(o) ? o : []);
  const people = (o) => list(o).filter((k) => typeof k === 'string' && k.length < 12).slice(0, limits.crew);
  for (const [project, days] of Object.entries(object(source.days)).slice(0, limits.projects)) {
    const rows = put(state.days, project.slice(0, 80), {});
    for (const [date, row] of Object.entries(object(days))) {
      if (!isDay(date)) continue;
      rows[date] = {};
      for (const key of counters) if (whole(row?.[key]) && row[key]) rows[date][key] = row[key];
      if (people(row?.by).length) rows[date].by = people(row.by);
    }
  }
  for (const [project, o] of Object.entries(object(source.carry)))
    if (isDay(o?.until) && whole(o.days) && whole(o.passes)) put(state.carry, project.slice(0, 80), { until: o.until, days: o.days, passes: o.passes });
  for (const [project, o] of Object.entries(object(source.marks))) {
    const marks = put(state.marks, project.slice(0, 80), {});
    for (const kind of Object.keys(milestones)) if (o?.[kind] === '' || isDay(o?.[kind])) marks[kind] = o[kind];
  }
  for (const kind of Object.keys(trophies)) {
    const o = object(source.trophies)[kind];
    if (o && (o.day === '' || isDay(o.day))) state.trophies[kind] = { day: o.day, project: text(o.project, 80) };
  }
  for (const [name, extra] of [['deployments', (o) => ({ by: people(o.by), reel: text(o.reel, 200) })], ['incidents', (o) => (whole(o.end) ? { end: o.end } : {})]])
    state[name] = list(source[name]).filter((o) => o && text(o.id, 40) && text(o.project, 80) && whole(o.at) && whole(o.last) && whole(o.n))
      .map((o) => ({ id: text(o.id, 40), project: text(o.project, 80), scope: text(o.scope, 40), at: o.at, last: o.last, n: o.n, ...extra(o) }));
  state.releases = list(source.releases).map(cleanRelease).filter(Boolean);
  state.awards = list(source.awards).map(cleanAward).filter(Boolean);
  for (const [key, o] of Object.entries(object(source.people)))
    if (key.length < 12 && text(o?.name, 60)) put(state.people, key, { name: text(o.name, 60), role: text(o.role, 30) });
  return state;
}
// Brings a saved archive into this one. Counts keep the higher figure, as with two tabs.
export function mergeState(state, other) {
  for (const [project, days] of Object.entries(other.days)) {
    const rows = own(state.days, project) ?? put(state.days, project, {}), kept = own(state.carry, project);
    for (const [date, row] of Object.entries(days)) {
      if (kept && date <= kept.until) continue;
      const entry = (rows[date] ??= {});
      for (const key of counters) if (row[key] > (entry[key] ?? 0)) entry[key] = row[key];
      const by = [...new Set([...(entry.by ?? []), ...(row.by ?? [])])].slice(0, limits.crew);
      if (by.length) entry.by = by;
    }
  }
  for (const [project, marks] of Object.entries(other.marks)) {
    const ours = own(state.marks, project) ?? put(state.marks, project, {});
    for (const [kind, day] of Object.entries(marks)) if (ours[kind] === undefined || (day && ours[kind] && day < ours[kind])) ours[kind] = day;
  }
  for (const [project, kept] of Object.entries(other.carry)) if (!own(state.carry, project) && !Object.keys(own(state.days, project) ?? {}).some((day) => day <= kept.until)) put(state.carry, project, kept);
  for (const [kind, won] of Object.entries(other.trophies)) state.trophies[kind] ??= won;
  for (const name of ['deployments', 'incidents', 'releases', 'awards']) {
    const known = new Set(state[name].map((o) => o.id));
    state[name].push(...other[name].filter((o) => !known.has(o.id)));
  }
  for (const [key, person] of Object.entries(other.people)) state.people[key] ??= person;
}

// ——— Keeping it ———
// `storage` is the browser's, or nothing at all for a demo or a recording. The text on
// disk is read again before every change, so a second tab never loses its own.
export function createStore({ storage, key, seed } = {}) {
  let state = seed ?? emptyState(), saved, failed = false;
  function read() {
    if (!storage) return;
    let disk;
    try {
      disk = storage[key];
    } catch {
      return; // Blocked storage: this page is all there is.
    }
    if (disk === undefined || disk === saved) return;
    saved = disk;
    try {
      state = readState(JSON.parse(disk));
    } catch {
      state = emptyState();
    }
  }
  function change(edit) {
    read();
    if (edit(state) === false) return false;
    if (storage) {
      const text = JSON.stringify(state);
      try {
        storage[key] = text;
        saved = text;
        failed = false;
      } catch {
        failed = true; // Full or blocked. The next change tries again.
      }
    }
    return true;
  }
  read();
  return { get state() { return state; }, get failed() { return failed; }, change };
}
// A shared link keeps its access key in the path, so only a digest of it is used.
export const storeKey = (path) => `after-hours:museum:${hash(path.replace(/[^/]*$/, '')).toString(36)}`;
