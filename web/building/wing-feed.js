// What the rooms of the east wing may see and touch. Live rooms read this computer's journal.
// The demo and replays get events told from the workers on show, a storage area of
// their own, and people whose ids can never be a live session's.
import { artifactOf } from '../crew/work-log.js';

const none = [];
const maxEvents = 20_000; // The journal's own limit
const byTime = (a, b) => a.at - b.at;
const outcomes = new Set(['ok', 'failed', 'unknown', 'tests-passed']);

// One worker's records in the journal's vocabulary. Fields nobody recorded are left out.
export function eventsOf(w, demo = false) {
  const list = [], repeats = new Map(), confirmed = new Map();
  const who = { v: 1, worker: w.id, project: w.project, scope: w.project };
  if (w.parent) who.parent = w.parent;
  if (w.model) who.model = w.model;
  if (w.role) who.role = w.role;
  // Everyone in the script works through one task a night.
  if (demo) who.task = `${w.id}:turn`;
  function add(kind, at, more = {}) {
    const name = [w.id, at, kind, more.tool ?? '', more.target ?? ''].join(':'), n = repeats.get(name) ?? 0;
    repeats.set(name, n + 1);
    const event = { ...who, id: n ? `${name}:${n}` : name, at, kind };
    for (const [key, value] of Object.entries(more)) if (value !== undefined) event[key] = value;
    list.push(event);
    return event;
  }
  for (const e of w.events ?? []) {
    const { at, tool, cue, outcome, durationMs } = e, facts = { tool: tool || undefined, artifact: artifactOf(e), cue };
    // Only the script promises that the same words mean the same action.
    if (demo && tool) facts.key = `${w.project}:${tool}:${e.intent}`;
    if (outcome === 'start') add('start', at, facts);
    else if (outcome === 'input') add('input', at, facts);
    else if (outcome === 'finished' || outcome === 'stopped') add('finish', at, { outcome });
    else if (outcomes.has(outcome)) {
      const event = add('result', at, { ...facts, outcome, durationMs });
      if (facts.artifact === 'edit' || facts.artifact === 'create') confirmed.set(at, event);
      // Illustrative, like every count in the demo.
      if (e.shortened) add('shorten', at, { tool, category: e.category, saved: e.shortened, input: e.output + e.shortened, output: e.output });
    }
  }
  for (const { at, key } of w.edits ?? []) {
    let event = confirmed.get(at);
    if (!event) confirmed.set(at, event = add('result', at, { artifact: 'edit', outcome: 'ok' }));
    (event.files ??= []).push(key);
  }
  // Letters are kept by their sender, so each is told once.
  for (const { from, to, at } of w.mail ?? []) if (from === w.id) add('mail', at, { target: to });
  for (const target of w.waitingFor ?? []) add('wait', w.at, { target });
  if (w.usage) {
    // A running total, so a later one takes its place.
    const { input, output, cached, mixed } = w.usage;
    const runtime = w.runtime ?? (demo || !w.id.startsWith('cart-') ? 'omp' : undefined);
    const event = add('usage', w.at, { input, output, cache: cached, runtime });
    event.id = `${w.id}:usage`;
    if (mixed) delete event.model;
  }
  return list;
}

// Keeps one array for as long as nothing in it changed, which rooms rely on.
export function createProjection() {
  let list = none, seen;
  let reel, upTo = -1, told = new Map(), met = new Map();
  const state = (w) => {
    const last = w.events?.at(-1);
    return [w.at, w.state, w.model, w.events?.length, last?.at, last?.outcome, w.edits?.length, w.edits?.at(-1)?.at,
      w.mail?.length, w.waitingFor, w.usage?.input, w.usage?.output].join();
  };
  return {
    demo(workers) {
      const now = workers.map((w) => `${w.id} ${state(w)}`).join('|');
      if (now !== seen) {
        seen = now;
        list = workers.flatMap((w) => eventsOf(w, true)).sort(byTime);
      }
      return list;
    },
    // Everything a recording has shown up to this moment, and nothing after it.
    replay(frames, at) {
      let to = frames === reel ? upTo : -1;
      if (to >= 0 && frames[to].at > at) to = -1;
      if (to < 0) {
        told = new Map();
        met = new Map();
      }
      while (to + 1 < frames.length && frames[to + 1].at <= at)
        for (const w of frames[++to].workers) {
          const now = state(w);
          if (met.get(w.id) === now) continue;
          met.set(w.id, now);
          for (const e of eventsOf(w)) told.set(e.id, e);
        }
      if (frames !== reel || to !== upTo) list = [...told.values()].sort(byTime);
      reel = frames;
      upTo = to;
      seen = undefined;
      return list;
    },
  };
}

const sound = (e) => e?.v === 1 && typeof e.id === 'string' && typeof e.worker === 'string' && typeof e.kind === 'string' && Number.isFinite(e.at);
// The journal on this computer. It is only read when somebody has a use for it.
export function createJournal({ load = (...args) => fetch(...args), clock = Date.now, changed = () => {} } = {}) {
  let events = none, about = {}, cursor, tag, refused = false, stale = true, running = false, asked = -Infinity;
  async function read() {
    running = true;
    asked = clock();
    stale = false;
    try {
      const headers = { 'X-After-Hours': '1' };
      if (tag) headers['If-None-Match'] = tag;
      const reply = await load(cursor === undefined ? './journal' : `./journal?since=${encodeURIComponent(cursor)}`,
        { headers, cache: 'no-store', signal: AbortSignal.timeout(10_000) });
      if (reply.status === 304) return;
      if (reply.status === 403 || reply.status === 404) refused = true;
      if (!reply.ok) return;
      const data = await reply.json(), fresh = data.events.filter(sound);
      const all = data.full === false ? (fresh.length ? [...events, ...fresh] : events) : fresh;
      if (all !== events) events = all.sort(byTime).slice(-maxEvents);
      about = { partial: !!data.partial || all.length > maxEvents, durable: !!data.durable, since: data.since };
      cursor = data.cursor;
      tag = reply.headers.get('ETag') ?? undefined;
      changed();
    } catch {
      stale = true; // Kept as it was, and asked for again later.
    } finally {
      running = false;
    }
  }
  return {
    get events() { return events; },
    get partial() { return !!about.partial; },
    get about() { return about; },
    get refused() { return refused; },
    // The office heard news, so there may be more to read.
    touch() { stale = true; },
    // A new connection may lead to a restarted server.
    reconnect() {
      refused = false;
      stale = true;
    },
    // Asks at most once in `gap` milliseconds, and only if there was news.
    poll(gap) {
      if (running || refused || !stale || clock() - asked < gap) return;
      return read();
    },
  };
}

// `localStorage` for live rooms. What a room keeps in the demo or a replay lasts
// until the page closes and never reaches the real settings.
export function scopedStorage(live, mode) {
  const areas = { demo: new Map(), replay: new Map() };
  const methods = {
    getItem(key) {
      const area = areas[mode()];
      return (area ? area.get(key) : live.getItem ? live.getItem(key) : live[key]) ?? null;
    },
    setItem(key, value) {
      const area = areas[mode()];
      if (area) area.set(key, String(value));
      else live[key] = String(value);
    },
    removeItem(key) {
      const area = areas[mode()];
      if (area) area.delete(key);
      else delete live[key];
    },
  };
  return new Proxy(methods, {
    get: (target, key) => (Object.hasOwn(target, key) ? target[key] : typeof key === 'string' ? target.getItem(key) ?? undefined : undefined),
    set(target, key, value) {
      target.setItem(key, value);
      return true;
    },
    has: (target, key) => typeof key === 'string' && target.getItem(key) !== null,
    deleteProperty(target, key) {
      target.removeItem(key);
      return true;
    },
  });
}

const shown = ['name', 'project', 'role', 'provider', 'model', 'state', 'at', 'tool', 'intent', 'approval', 'approvalAt', 'waitingAt', 'retries', 'events',
  'openTools', 'usage', 'oracle', 'savings', 'checklist', 'report', 'edits', 'casting', 'runtime'];
// Frames from outside, such as a cartridge. Session ids are 16 hex digits and the
// demo's begin with "demo-", so nobody here can stand in for one of them.
export function isolate(frames) {
  if (!Array.isArray(frames) || !frames.length || frames.some((f) => !Number.isFinite(f?.at) || !Array.isArray(f.workers)))
    throw new Error('There is nothing here to play.');
  const names = new Map();
  const alias = (id) => {
    if (typeof id !== 'string') return null;
    if (id.startsWith('cart-')) return id;
    if (!names.has(id)) names.set(id, `replay-${names.size + 1}`);
    return names.get(id);
  };
  return frames.map(({ at, workers }) => ({ at, workers: workers.map((w) => {
    const copy = { id: alias(w.id), parent: alias(w.parent), events: [] };
    for (const key of shown) if (w[key] !== undefined) copy[key] = w[key];
    if (w.waitingFor) copy.waitingFor = w.waitingFor.map(alias);
    if (w.mail) copy.mail = w.mail.map((letter) => ({ ...letter, from: alias(letter.from), to: alias(letter.to) }));
    return copy;
  }) })).sort(byTime);
}
