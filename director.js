// Decides whom the camera films, and tells it as a story: a request for the viewer, a
// failure and its fix, a lead handing out work, a folder on its way back. Snapshots
// announce these moments; what the office then shows decides when each starts and ends.
import { floorWidth, project } from './campus.js';

// The same limits the world uses for walking people in and out.
const newborn = 30_000,
  departure = 14_000;
const recent = 5_000;

// `rank` settles who goes first. `wait` is the share of the long wide hold that has to
// pass before a cue may start a shot: 0 for stories, 1 for asides, which stories interrupt.
const kinds = {
  input: { rank: 100, wait: 0, type: 'portrait' },
  deploy: { rank: 95, wait: 0, type: 'reaction' },
  recovery: { rank: 90, wait: 0, type: 'reaction' },
  reunion: { rank: 82, wait: 0, type: 'group' },
  return: { rank: 80, wait: 0, type: 'handoff' },
  arrival: { rank: 70, wait: 0, type: 'tracking' },
  task: { rank: 70, wait: 0, type: 'portrait' },
  setback: { rank: 66, wait: 0.5, type: 'reaction' },
  rerun: { rank: 65, wait: 0.5, type: 'shoulder' },
  fix: { rank: 64, wait: 0.5, type: 'shoulder' },
  result: { rank: 62, wait: 0.5, type: 'reaction' },
  request: { rank: 60, wait: 0.5, type: 'infrastructure' },
  letter: { rank: 58, wait: 0.5, type: 'handoff' },
  tool: { rank: 40, wait: 1, type: 'portrait' },
  closing: { rank: 20, wait: 0, type: 'closing' },
};
// Nothing holds these up: not a rest, nor a second story just told.
const pressing = 90;
// How far a cue has to outrank the story on screen to cut it short.
const outrank = 20;
// Someone filmed a moment ago gives way to others, unless it is a story of its own.
const familiar = 30;

// `width` and `gap` are room pixels: the least a shot shows, and the space around its
// subjects. `lag` stretches the camera's own pace.
const types = {
  portrait: { width: 320, gap: 40, lag: 1.3 },
  shoulder: { width: 340, gap: 40, lag: 1.3 },
  reaction: { width: 310, gap: 40, lag: 1.3 },
  tracking: { width: 460, gap: 72, lag: 1 },
  handoff: { width: 400, gap: 64, lag: 1 },
  infrastructure: { width: 480, gap: 56, lag: 0.7 },
  group: { width: 440, gap: 64, lag: 1.2 },
  cutaway: { width: 360, gap: 24, lag: 1.7 },
  establishing: { lag: 2, far: true },
  closing: { lag: 2.2, far: true },
};

// `lifetime` is how long a cue may wait or play, and names the cues a pace takes at all.
// A lead alone is worth less time than a walk. Shots are held rather than traded.
const follow = {
  lifetime: {
    task: 7_000,
    arrival: 20_000,
    return: 18_000,
    input: 24_000,
    deploy: 8_000,
    recovery: 8_000,
  },
  hold: 4_000,
  shortest: 7_000,
  longest: 24_000,
  linger: 2_600,
  rest: 8_000,
  cooldown: 20_000,
  lag: 0.62,
};
// The screensaver holds every picture longer. It also welcomes hires without a lead,
// stays while a lead briefs them, and looks in on tool calls after a long wide hold.
export const cinema = {
  lifetime: {
    task: 10_000,
    arrival: 35_000,
    return: 24_000,
    tool: 10_000,
    input: 28_000,
    deploy: 16_000,
    recovery: 16_000,
    reunion: 14_000,
    setback: 14_000,
    fix: 14_000,
    rerun: 14_000,
    result: 12_000,
    request: 10_000,
    letter: 12_000,
    closing: 24_000,
  },
  hold: 5_000,
  shortest: 14_000,
  longest: 45_000,
  linger: 6_000,
  rest: 8_000,
  cooldown: 90_000,
  // How long a hire and their lead may both sit still before the briefing is over.
  briefing: 3_000,
  wide: 40_000,
  // Quiet needed before the office itself is worth a look, and how long that takes.
  scenic: 45_000,
  scene: 13_000,
  lag: 1.1,
  close: true,
};

const away = ['finished', 'stopped', 'quiet', 'offline'];
const here = (w) => !['finished', 'stopped', 'offline'].includes(w.state);
const busy = (w) => !away.includes(w.state);
const asking = (w) => w.approval === true || w.state === 'blocked';
const named = (a) => a.nickname ?? a.name;
const story = (c) => kinds[c.kind].wait < 1;

const testing = (e) => e.artifact === 'test' || e.cue === 'testing' || (e.state === 'checking' && e.tool === 'bash');
const succeeded = (e) => e.outcome === 'ok' || e.outcome === 'tests-passed';

// Captions report what was recorded. None of them guesses at a reason or a feeling.
const results = {
  passed: 'Tests passed',
  commit: 'Committed the changes',
  push: 'Pushed a branch',
  pr: 'Opened a pull request',
  review: 'Finished a review',
  container: 'Container work done',
  'retry-ok': 'Failed before, worked this time',
};
const verbs = {
  editing: 'Editing',
  reading: 'Reading',
  searching: 'Searching',
  running: 'Running a command',
  checking: 'Checking the code',
  planning: 'Planning',
  waiting: 'Waiting',
};
const captions = {
  input: (host) => (host.approval ? 'Needs your permission' : 'Has a question for you'),
  deploy: () => 'Deployment succeeded',
  recovery: () => 'Tests failed, now they pass',
  reunion: () => 'The whole team has finished',
  return: (host, child) => (child ? `${named(child)} has finished` : 'A teammate has finished'),
  arrival: (host, child) => (child && child !== host ? `${named(child)} joins the team` : 'Starting a session'),
  task: () => 'Handing out work',
  setback: () => 'Tests failed',
  fix: () => 'Editing after the failure',
  rerun: () => 'Running the tests again',
  result: (host, child, detail) => results[detail],
  request: () => 'Calling the database',
  letter: (host, child) => (child ? `Message to ${named(child)}` : 'Sending a message'),
  tool: (host) => verbs[host.state] ?? 'At work',
  closing: () => 'Nobody is working right now',
};

// Places worth a look of their own, in room pixels.
const [annexX, annexY] = project([floorWidth, -68]);
const cloud = { x: annexX - 3, y: annexY - 8 };
const servers = { x0: cloud.x - 62, x1: cloud.x + 66, y0: cloud.y - 24, y1: cloud.y + 92 };
const counter = { x0: 164, x1: 262, y0: 98, y1: 190 };
const windows = { x0: 356, x1: 566, y0: 24, y1: 146 };
// The train crosses the skyline in the first seconds of its loop.
const trainLoop = 94,
  trainShown = [2, 11];
const company = {
  arcade: 'A round at the arcade',
  coffee: 'Coffee break',
  sofa: 'On the sofa',
  nap: 'Fast asleep',
  book: 'Reading in the lounge',
  train: 'Watching the trains',
  chat: 'A chat on the sofa',
  chess: 'A game of chess',
  toast: 'Coffee together',
  cheer: 'Two at the arcade',
  plant: 'Watering the plants',
  gather: 'A shared screen',
  watch: 'Watching the test run',
};
// A little scene between two people says more than where they are.
const pastime = (a) => a.social?.kind ?? a.action;

export function createDirector(pace = follow) {
  let known = new Map(),
    cues = [],
    shot = null,
    info = null,
    serial = 0;
  // When the last shot ended, and since when nothing else has been going on.
  let ended = -Infinity,
    quietSince = null,
    working = false;
  // Asides alternate with scenery, so a busy office does not hide the place itself.
  let sinceScenery = 0,
    scenes = 0,
    lastScene = '',
    portraits = 0,
    lastProject;
  let filmed = new Map(),
    noticed = new WeakSet();

  function cancel() {
    cues = [];
    shot = info = quietSince = null;
    ended = -Infinity;
    sinceScenery = 0;
    lastProject = undefined;
    filmed.clear();
  }

  function add(kind, host, child, time, detail) {
    if (!pace.lifetime[kind]) return;
    cues = cues.filter((c) => c.kind !== kind || c.host !== host || c.child !== child);
    cues.push({ kind, host, child, detail, at: time, seen: false, moved: -Infinity });
  }

  // What one worker's new events say. Returns whether their tests are still failing.
  function read(w, seen, trouble, now, time, silent) {
    const tell = (kind, detail) => add(kind, w.id, undefined, time, detail);
    for (const e of w.events) {
      if (e.at <= seen) continue;
      const fresh = !silent && now - e.at < recent;
      if (e.outcome === 'failed' && (e.cue === 'test-failed' || testing(e))) {
        trouble = true;
        if (fresh) tell('setback');
      } else if (e.outcome === 'tests-passed') {
        if (fresh) tell(trouble ? 'recovery' : 'result', 'passed');
        trouble = false;
      }
      if (!fresh) continue;
      if (succeeded(e)) {
        const what = e.artifact === 'deploy' ? 'deploy' : (e.artifact ?? e.cue);
        if (what === 'deploy') tell('deploy');
        else if (e.outcome === 'ok' && Object.hasOwn(results, what ?? '')) tell('result', what);
        else if (e.cue === 'retry-ok') tell('result', e.cue);
      }
      if (!here(w)) continue;
      if (e.state === 'delegating') {
        if (e.outcome === 'start') tell('task');
        continue;
      }
      if (!e.tool || e.outcome === 'unknown') continue;
      if (trouble && e.outcome === 'start') {
        if (testing(e)) tell('rerun');
        else if (e.state === 'editing') tell('fix');
      }
      tell('tool');
    }
    return trouble;
  }

  // `now` is the clock of the workers' events, `time` the clock of follow(). An
  // initial snapshot only records where everyone stands.
  function cue(workers, now, time, initial = false) {
    const before = known,
      present = new Map(workers.map((w) => [w.id, w]));
    known = new Map();
    if (initial) cancel();
    for (const w of workers) {
      const was = before.get(w.id),
        seen = was?.seen ?? 0;
      const silent = initial || w.state === 'offline' || was?.state === 'offline';
      const trouble = read(w, seen, was?.trouble ?? false, now, time, silent);
      known.set(w.id, {
        state: w.state,
        asking: asking(w),
        seen: Math.max(seen, w.events.at(-1)?.at ?? 0),
        trouble: trouble && here(w),
      });
      if (silent) continue;
      if (asking(w) && (was ? !was.asking : now - w.at < recent)) add('input', w.id, undefined, time);
      const host = present.get(w.parent),
        led = host && here(host);
      if (!led && !pace.wide) continue;
      // A hire without a lead is the host of their own arrival.
      if (!was && w.state !== 'stopped' && now - (w.events[0]?.at ?? w.at) < newborn)
        add('arrival', led ? host.id : w.id, w.id, time);
      if (!led || w.state !== 'finished' || (was && !here(was)) || now - w.at >= departure) continue;
      add('return', host.id, w.id, time);
      const team = workers.filter((o) => o.parent === host.id && !o.absent);
      if (team.length > 1 && team.every((o) => o.state === 'finished'))
        add('reunion', host.id, undefined, time, team.map((o) => o.id));
    }
    // Once somebody answers the call, the walk is the story.
    cues = cues.filter(
      (c) => c.kind !== 'task' || !cues.some((o) => o.kind === 'arrival' && o.host === c.host && o.at >= c.at),
    );
    const connected = workers.length > 0 && workers.every((w) => w.state !== 'offline'),
      active = workers.some(busy);
    if (!initial && working && !active && connected) add('closing', null, undefined, time);
    working = active;
  }

  // Letters and database calls in flight, each worth one cue.
  function notice({ flying = [], database } = {}, time) {
    for (const letter of flying) {
      if (noticed.has(letter)) continue;
      noticed.add(letter);
      add('letter', letter.from, letter.to, time);
    }
    for (const flight of database?.flights ?? []) {
      if (noticed.has(flight)) continue;
      noticed.add(flight);
      if (!flight.returning) add('request', flight.worker, undefined, time);
    }
  }

  function running(c, actors, find, time) {
    if (c.kind === 'reunion' && cues.some((o) => o.kind === 'return' && o.host === c.host)) c.at = time;
    if (time - c.at > pace.lifetime[c.kind]) return false;
    if (c.kind === 'closing') return !actors.some(busy);
    const child = c.child && find(c.child),
      host = find(c.host);
    if (host?.state === 'offline' || child?.state === 'offline') return false;
    if (c.kind === 'input') return !host || asking(host);
    if (['tool', 'fix', 'rerun', 'request'].includes(c.kind)) return !host || here(host);
    if (c.kind === 'arrival') {
      // New hires wait inside the elevator, unseen, until it is their turn.
      c.seen ||= !!child;
      if (!c.seen || child?.walk || (pace.briefing && host?.walk)) {
        if (c.seen) c.moved = time;
        return true;
      }
      return !!pace.briefing && time - c.moved < pace.briefing;
    }
    if (c.kind === 'return') {
      if (child && child.state !== 'finished') return false;
      const carrying = child?.action === 'folder';
      c.seen ||= carrying;
      return carrying || !c.seen;
    }
    return true;
  }
  const rankOf = (c, time) => {
    const { rank } = kinds[c.kind];
    return rank < 70 && time - filmed.get(c.host) < pace.cooldown ? rank - familiar : rank;
  };
  // The first of the highest rank.
  function best(time, wanted) {
    let found = null,
      top = -Infinity;
    for (const c of cues) {
      const rank = rankOf(c, time);
      if (rank <= top || !wanted(c)) continue;
      found = c;
      top = rank;
    }
    return found;
  }

  // An `aside` shows a tool call or the scenery. Any story may interrupt it.
  function open(cue, time, second) {
    if (shot) wrap(time);
    sinceScenery++;
    return {
      id: ++serial,
      host: cue.host,
      aside: !story(cue),
      second,
      at: time,
      rank: kinds[cue.kind].rank,
      variant: cue.kind === 'tool' && portraits++ % 2 ? 'shoulder' : undefined,
      until: time + pace.shortest,
      limit: time + pace.longest,
      cast: new Set(),
    };
  }
  function wrap(time) {
    if (shot.host) filmed.set(shot.host, time);
    lastProject = info?.project ?? lastProject;
    info = null;
  }

  // The office itself: people on a break, a passing train, or the whole rooftop.
  function scenery(actors, scene, time) {
    const options = [];
    for (const [action, text] of Object.entries(company)) {
      const cast = actors.filter((a) => pastime(a) === action);
      if (cast.length) options.push({ name: action, type: 'cutaway', text, cast: cast.map((a) => a.id) });
    }
    const clock = scene.time % trainLoop;
    if (clock >= trainShown[0] && clock <= trainShown[1])
      options.push({ name: 'express', type: 'cutaway', text: 'A train goes by', marks: [windows] });
    if (scene.cat) options.push({ name: 'cat', type: 'cutaway', text: 'The office cat', cat: true });
    options.push(
      { name: 'rooftop', type: 'establishing', text: 'After Hours' },
      { name: 'counter', type: 'cutaway', text: 'The coffee corner', marks: [counter] },
      { name: 'servers', type: 'cutaway', text: 'The server room', marks: [servers] },
    );
    const fresh = options.filter((o) => o.name !== lastScene);
    const view = fresh.find((o) => o.cast?.length > 1) ?? fresh[scenes++ % fresh.length];
    lastScene = view.name;
    sinceScenery = 0;
    return {
      id: ++serial,
      host: null,
      aside: true,
      scenery: view,
      second: false,
      at: time,
      rank: 10,
      until: time + pace.scene,
      limit: time + pace.scene,
      cast: new Set(),
    };
  }
  function filmScenery(find, scene, time) {
    const { name, type, text, cast, marks, cat } = shot.scenery;
    info ??= describe('scenery', type, time, { title: '', text, ids: cast ?? [], name });
    if (type === 'establishing') return null;
    if (cat) return scene.cat ? [around(scene.cat, 24)] : [];
    return marks ?? cast.map(find).filter((a) => a && pastime(a) === name);
  }
  const around = ({ x, y }, r) => ({ x0: x - r, x1: x + r, y0: y - r, y1: y + r / 2 });

  function describe(kind, type, time, rest) {
    const { width, gap, lag, far = false } = types[type];
    return {
      id: shot.id,
      at: time,
      kind,
      type,
      // Only the slow camera comes this close.
      ...(pace.close && { width, gap }),
      lag: pace.lag * lag * (rest.project && lastProject && rest.project !== lastProject ? 1.4 : 1),
      far,
      ...rest,
    };
  }
  function announce(c, host, child, time) {
    const type = (c.kind === 'tool' && shot.variant) || kinds[c.kind].type;
    const text = captions[c.kind](host, child, c.detail);
    if (info?.kind === c.kind && info.text === text) return;
    const ids = [c.host, c.child].filter(Boolean);
    info = describe(c.kind, type, time, { title: host ? named(host) : '', text, ids, project: host?.project });
  }

  // Who and what belongs in the picture: actors, { seat } for a chair someone is heading
  // for, { desk } for a workstation, or a plain { x0, x1, y0, y1 } in room pixels.
  // An empty list holds the last picture; null means the whole office. `scene` is what
  // else the office shows: { flying, database, now, time, cat }.
  function follow(actors, time, scene = {}) {
    quietSince ??= time;
    notice(scene, time);
    if (!shot && !cues.length && !pace.scenic) return null;
    const find = (id) => actors.find((a) => a.id === id);
    cues = cues.filter((c) => running(c, actors, find, time));
    const pending = (c) =>
      c.kind === 'reunion' ? cues.some((o) => o.kind === 'return' && o.host === c.host) : c.kind === 'return' && !c.seen;
    const ready = (c) => (c.host === null || find(c.host)) && !pending(c);
    const telling = (c) => story(c) && ready(c);
    if (shot) {
      const next = shot.aside
        ? best(time, telling)
        : time - shot.at >= pace.hold &&
          best(time, (c) => c.host !== shot.host && telling(c) && rankOf(c, time) >= shot.rank + outrank);
      if (next) shot = open(next, time, false);
    }
    if (shot) {
      if (time < shot.limit && !shot.scenery && cues.some((c) => c.host === shot.host && telling(c)))
        shot.until = Math.max(shot.until, time + pace.linger);
      if (time >= shot.until) {
        // One other team may follow directly. After that the office gets a rest.
        const next = best(
          time,
          (c) => c.host !== shot.host && telling(c) && (kinds[c.kind].rank >= pressing || (!shot.second && !shot.aside)),
        );
        if (next) shot = open(next, time, true);
        else {
          wrap(time);
          shot = null;
          ended = quietSince = time;
        }
      }
    } else {
      const rested = ({ kind }) =>
        kinds[kind].rank >= pressing || time >= ended + Math.max(pace.rest, (pace.wide ?? 0) * kinds[kind].wait);
      const next = best(time, (c) => rested(c) && ready(c)),
        overdue = sinceScenery >= 2;
      if (next && !(pace.scenic && overdue && !story(next))) shot = open(next, time, false);
      else if (pace.scenic && time >= ended + pace.wide && (next || time - quietSince >= pace.scenic))
        shot = scenery(actors, scene, time);
    }
    if (!shot) return null;
    if (shot.scenery) return filmScenery(find, scene, time);

    const live = cues.filter((c) => c.host === shot.host && (shot.aside || story(c)) && ready(c));
    if (!live.length) return info?.far ? null : [];
    const lead = live.reduce((a, b) => (kinds[b.kind].rank >= kinds[a.kind].rank ? b : a));
    shot.rank = kinds[lead.kind].rank;
    const host = find(shot.host);
    announce(lead, host, lead.child && find(lead.child), time);
    if (!host) return null;
    const marks = [host];
    if (info.type === 'shoulder' && !host.walk) marks.push({ desk: host.seat });
    // A lead on the way to a briefing also walks back, so their seat stays in the picture.
    if (pace.briefing && host.walk && live.some((c) => c.kind === 'arrival')) marks.push({ seat: host.seat });
    for (const { kind, child, detail } of live) {
      if (kind === 'reunion') {
        for (const id of detail) {
          const a = find(id);
          if (a && !marks.includes(a)) marks.push(a);
        }
      }
      if (kind === 'request') marks.push(servers);
      const a = child && find(child);
      if (!a) continue;
      if (kind === 'letter' && !scene.flying?.some((l) => l.from === shot.host && l.to === child)) {
        // The envelope has landed. Stay with whoever it was for.
        if (lead.kind === 'letter') marks.shift();
      }
      if (!marks.includes(a)) marks.push(a);
      if (kind === 'arrival') {
        shot.cast.add(child);
        marks.push({ seat: a.seat });
      }
    }
    // Those who have just sat down stay in the picture while others walk in.
    for (const id of shot.cast) {
      const a = find(id);
      if (a && !a.walk) marks.push(a);
    }
    return marks;
  }

  // What is on screen, for captions and framing, or null for the plain wide view.
  return { cue, follow, cancel, shot: () => (shot ? info : null) };
}

// Carries a view { x, y, w } toward a moving target. Three equal lags in a row start
// and stop softly, never overshoot, and take any frame rate. Position and width move
// in step, so a zoom between two views inside the room stays inside it. `lag` is in seconds.
export function createDolly({ x, y, w }, lag = 0.38) {
  const stages = Array.from({ length: 3 }, () => ({ x, y, w }));
  return {
    // The returned view is updated in place by the next step.
    step(to, seconds, pace = lag) {
      const k = 1 - Math.exp(-seconds / pace);
      let ahead = to;
      for (const stage of stages) {
        for (const key of ['x', 'y', 'w']) stage[key] += (ahead[key] - stage[key]) * k;
        ahead = stage;
      }
      return ahead;
    },
    near: (to) => stages.every((stage) => ['x', 'y', 'w'].every((key) => Math.abs(stage[key] - to[key]) < 0.1)),
  };
}
