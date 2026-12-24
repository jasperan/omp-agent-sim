// What stays when a shift ends: friendships, milestones, desk mementos and the
// scrapbook. It only counts what the feed confirms, and never tokens or tool calls.
import { anniversary, dayLength, dayOf, openBook, plainExtras, socialSeat, storeName } from './legacy-book.js';
import { createScrapbook } from './scrapbook.js';
import { drawKeepsakes, drawPost } from './legacy-art.js';
import { hash } from './profiles.js';

// Shifts shared before two people count as lunch companions.
const companions = 3,
  friendLimit = 4,
  longAway = 7;
// Active days, or recorded visits, that earn the next commemorative pin.
const pinSteps = [
  [2, 'back'],
  [7, 'week'],
  [30, 'month'],
  [100, 'century'],
];
const awards = [
  ['days', [7, 30, 90, 365]],
  ['completed', [1, 10, 50, 100, 250]],
  ['passed', [1, 25, 100, 250]],
  ['tasks', [10, 100, 500]],
];
const plantSteps = [1, 3, 7, 14, 30, 60, 120],
  albumSteps = [1, 5, 15, 40];
// These live on the desk, so changing them is not a change of clothes.
const deskThings = new Set(['mug', 'chair', 'plant']);

const steps = (n, marks) => marks.filter((mark) => n >= mark).length;
const own = (object, key) => (object && Object.hasOwn(object, key) ? object[key] : undefined);
const nobody = Object.freeze({
  friends: Object.freeze([]), milestones: Object.freeze([]),
  days: 0, visits: 0, shifts: 0, pins: 0, touches: 0, trophy: false, anniversary: '', back: 0,
});

function wornBy(actor, extras = actor.lookExtras) {
  const worn = plainExtras(extras);
  for (const thing of deskThings) delete worn[thing];
  const { look, outfit = look, garment = 0, accessory = 0 } = actor;
  return { look, outfit, garment, accessory, extras: worn };
}

export function createLegacy() {
  const live = { book: openBook(storeName()), met: new Set(), walls: new Map() },
    // The demo keeps its scripted history in memory, apart from the real one.
    demo = { book: openBook(), met: new Set(), walls: new Map(), days: new Map() };
  let side = live,
    replay = false,
    now = Date.now(),
    today = dayOf(now);
  // By worker id, and by resident key: the id of whoever is in the office.
  const known = new Map(),
    present = new Map();
  let vacant = [];

  function observe({ actor, worker, row, fresh }) {
    const { book } = side,
      day = dayOf(worker.at),
      events = worker.events ?? [];
    book.put(row, 'alias', actor.nickname);
    book.put(row, 'role', worker.role);
    book.put(row, 'project', worker.project);
    book.put(row, 'pastime', actor.pastime ?? 'any');
    book.wear(row, wornBy(actor), day);
    book.visit(row, worker.project);
    book.put(row, 'visits', Math.max(row.visits, actor.visits ?? 0));
    if (fresh && side === demo) {
      book.put(row, 'days', Math.max(1, row.visits));
      book.put(row, 'first', day - 2 * row.visits);
    }
    if (day > row.last) {
      const gap = day - row.last;
      if (gap >= longAway) {
        book.put(row, 'backDay', day);
        book.put(row, 'backGap', gap);
        book.mark(row, 'comeback', day);
      }
      book.put(row, 'last', day);
      book.put(row, 'days', row.days + 1);
    }
    if (events.length) book.put(row, 'first', Math.min(row.first, dayOf(events[0].at)));
    if (worker.state === 'finished') {
      const shift = hash(actor.id).toString(36);
      if (row.done !== shift) {
        book.put(row, 'done', shift);
        book.put(row, 'shifts', row.shifts + 1);
      }
      book.mark(row, 'shift', day);
    }
    // Only a result OMP confirmed as a test pass earns the trophy.
    const pass = events.find((e) => e.outcome === 'tests-passed')?.at ??
      (worker.report?.outcome === 'passed' ? worker.report.at : undefined);
    if (pass) book.mark(row, 'test', dayOf(pass));
    for (const [n, kind] of pinSteps)
      if (Math.max(row.days, row.visits) >= n) book.mark(row, kind, fresh ? 0 : day);
    if (worker.absent || actor.chill !== undefined || !Number.isInteger(actor.seat)) return;
    const seat = Math.min(actor.seat, socialSeat);
    if (seat !== row.seat || day > row.seatDay) {
      const sits = row.sits.slice();
      sits[seat]++;
      book.put(row, 'sits', sits);
      book.put(row, 'seat', seat);
      book.put(row, 'seatDay', day);
    }
    if (seat < socialSeat) book.put(row, 'desk', seat);
  }

  // Working together means the same crew, or confirmed edits to the same file.
  // Every pair of sessions counts once, however long it lasts.
  function collaborate(here) {
    const { book, met } = side,
      groups = new Map();
    const join = (key, person) => {
      if (!groups.has(key)) groups.set(key, new Set());
      groups.get(key).add(person);
    };
    const working = new Map();
    for (const person of here) if (!person.worker.absent) working.set(person.actor.id, person);
    for (const person of working.values()) {
      const { worker } = person,
        lead = working.get(worker.parent);
      if (lead && lead !== person) {
        join(`crew:${worker.parent}`, lead);
        join(`crew:${worker.parent}`, person);
      }
      for (const { key } of worker.edits ?? []) join(`file:${key}`, person);
    }
    for (const [key, group] of groups) {
      const members = [...group];
      for (let i = 1; i < members.length; i++)
        for (let j = 0; j < i; j++) {
          const [a, b] = members[i].actor.id < members[j].actor.id ? [members[i], members[j]] : [members[j], members[i]];
          const ids = `${a.actor.id}|${b.actor.id}`;
          if (met.has(ids) || a.row === b.row) continue;
          met.add(ids);
          const day = dayOf(Math.max(a.worker.at, b.worker.at));
          // The scripted crew has met on its scripted visits before.
          book.pair(a.row, b.row, hash(ids).toString(36), day, side === demo ? Math.min(a.row.visits, b.row.visits) : 0);
          if (a.row.mates[b.row.key].n >= companions) for (const { row } of [a, b]) book.mark(row, 'friend', day);
        }
      if (!key.startsWith('crew:')) continue;
      const lead = working.get(key.slice(5)),
        crew = members.filter((person) => person !== lead);
      if (crew.length > 1 && crew.every(({ worker }) => worker.state === 'finished'))
        book.mark(lead.row, 'crew', dayOf(Math.max(...crew.map(({ worker }) => worker.at))));
    }
  }

  function mates(row) {
    return Object.entries(row.mates)
      .map(([key, { n, day }]) => ({ row: side.book.residents.get(key), n, day }))
      .filter((mate) => mate.row)
      .sort((a, b) => b.n - a.n || b.day - a.day);
  }
  function summarize(row) {
    const returns = Math.max(row.days, row.visits),
      close = mates(row).filter(({ n }) => n >= companions);
    return {
      friends: close.map((mate) => present.get(mate.row.key)).filter(Boolean).slice(0, friendLimit),
      milestones: Object.keys(row.marks),
      days: row.days,
      visits: row.visits,
      shifts: row.shifts,
      pins: steps(returns, pinSteps.map(([n]) => n)),
      // Photo, hanging ivy, then paper cranes.
      touches: steps(returns, [3, 7, 30]),
      trophy: Object.hasOwn(row.marks, 'test'),
      anniversary: anniversary(row.first, today),
      back: row.backDay === today ? row.backGap : 0,
      photo: close[0]?.row.worn.at(-1) ?? row.worn.at(-1),
    };
  }

  function chronicle(memory) {
    const { book } = side,
      all = new Set(),
      projects = [];
    for (const [name, { completed = 0, passed = 0, tasks = 0, days = [] }] of Object.entries(memory)) {
      let dates = days.map((day) => Date.parse(day) / dayLength).filter(Number.isInteger);
      if (side === demo) {
        if (!demo.days.has(name)) demo.days.set(name, completed);
        dates = Array.from({ length: demo.days.get(name) }, (_, i) => today - demo.days.get(name) + i);
      }
      for (const day of dates) all.add(day);
      const stats = { name, seed: hash(name), completed, passed, tasks, ...book.active(name, dates) };
      stats.awards = awards
        .map(([kind, marks]) => {
          const tier = steps(stats[kind], marks);
          return { kind, tier, n: marks[tier - 1] };
        })
        .filter(({ tier }) => tier);
      stats.anniversary = stats.days ? anniversary(stats.first, today) : '';
      if (stats.days >= 3 || completed >= 5) stats.banner = { seed: stats.seed, tier: steps(stats.days, [14, 60]) };
      stats.souvenir = stats.days >= 7;
      projects.push(stats);
    }
    // Longest companions first: time together, not the amount of work.
    projects.sort((a, b) => b.days - a.days || (a.name < b.name ? -1 : 1));
    const { first, days } = book.opened([...all].sort((a, b) => a - b));
    return {
      projects, first, days,
      plant: steps(days, plantSteps),
      growsAt: plantSteps.find((n) => n > days),
      anniversary: days ? anniversary(first, today) : '',
    };
  }
  // The parts of the history that hang in the room, as few numbers as it takes.
  // The floor of one project shows only what belongs to that project.
  function exhibit({ plant, album, projects, anniversary }, name) {
    if (name) {
      projects = projects.filter((p) => p.name === name);
      anniversary = '';
      plant = steps(projects[0]?.days ?? 0, plantSteps);
    }
    return {
      plant,
      album: steps(album, albumSteps),
      frames: projects
        .flatMap(({ seed, awards }) => awards.map(({ kind, tier }) => ({ seed, kind, tier })))
        .sort((a, b) => b.tier - a.tier)
        .slice(0, 3),
      banners: projects.filter((p) => p.banner).slice(0, 3).map((p) => p.banner),
      souvenirs: projects.filter((p) => p.souvenir).slice(0, 3).map(({ seed }) => seed),
      party: !!(anniversary || projects.some((p) => p.anniversary)),
    };
  }
  // The art is painted once and kept until something in it changes.
  function wallOf(name = '') {
    const { office, walls } = side;
    let hung = walls.get(name);
    if (hung?.office === office) return hung.wall;
    const wall = exhibit(office, name),
      key = JSON.stringify(wall);
    hung = { office, key, wall: hung?.key === key ? hung.wall : wall };
    walls.set(name, hung);
    return hung.wall;
  }

  function update(next) {
    known.clear();
    present.clear();
    vacant = [];
    replay = !!next.replay;
    now = next.now ?? Date.now();
    today = dayOf(now);
    // Recordings can be of anyone's past. They neither read nor write the book.
    if (replay) return page.refresh();
    side = next.demo ? demo : live;
    const { book } = side,
      watching = next.demo || next.online,
      workers = new Map((next.workers ?? []).map((w) => [w.id, w])),
      here = [];
    for (const actor of next.actors ?? []) {
      const worker = workers.get(actor.id);
      // Right after a switch the actors may still be those of the other office.
      if (!worker || actor.seed === undefined || actor.id.startsWith('demo-') !== !!next.demo) continue;
      const key = actor.seed.toString(36);
      let row = book.residents.get(key);
      const fresh = !row;
      if (fresh && !watching) continue;
      row ??= book.admit(key, dayOf(worker.at), wornBy(actor));
      here.push({ actor, worker, row, fresh });
      if (!worker.absent || !present.has(key)) present.set(key, actor.id);
    }
    if (watching) {
      for (const person of here) observe(person);
      for (const { actor, row } of here)
        for (const [name, stats] of Object.entries(next.memory ?? {}))
          if (own(stats.visits, actor.name)) book.visit(row, name);
      collaborate(here);
    }
    if (Object.keys(next.memory ?? {}).length) {
      side.office = chronicle(next.memory);
      side.office.album = 0;
      for (const { shifts } of book.residents.values()) side.office.album += shifts > 0;
    }
    book.save();
    for (const { actor, row } of here) known.set(actor.id, summarize(row));
    for (const row of book.residents.values())
      if (row.desk >= 0 && !present.has(row.key) && !(vacant[row.desk]?.last >= row.last)) vacant[row.desk] = row;
    vacant = vacant.map((row) => row && summarize(row));
    page.refresh();
  }

  // Applies a change of extras at once. Regular traits arrive with the next update.
  function wear(id, extras, at = Date.now()) {
    if (replay || !known.has(id)) return;
    for (const [key, who] of present) {
      if (who !== id) continue;
      const { book } = side,
        row = book.residents.get(key);
      book.wear(row, wornBy(row.worn.at(-1), extras), dayOf(at));
      book.save();
      page.refresh();
    }
  }

  const page = createScrapbook(() => ({
    mode: replay ? 'replay' : side === demo ? 'demo' : 'live',
    today,
    office: side.office,
    residents: side.book.residents,
    present,
    mates,
    summarize,
    companions,
  }));

  return {
    update,
    wear,
    get: (id) => known.get(id) ?? nobody,
    open(id) {
      let key;
      for (const [resident, who] of present) if (who === id) key = resident;
      page.open(key);
    },
    // Wall and shelf keepsakes, between the furniture and the people. `project`
    // names the floor on show, if it is not the shared one.
    draw(ctx, actors, p, { still = false, project } = {}) {
      if (!replay && side.office) drawKeepsakes(ctx, wallOf(project), p, still);
    },
    // The memory post beside desk `index`, in the station's own mirrored coordinates.
    // Desks people have left are those of the shared floor.
    desk(ctx, index, owner, p, { still = false, project } = {}) {
      if (replay) return;
      const legacy = owner ? known.get(owner.id) : project ? undefined : vacant[index];
      if (legacy) drawPost(ctx, legacy, p, still);
    },
  };
}
