import { constants } from 'node:fs';
import { lstat, open, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { attachWaits, identity } from './watcher.mjs';
import { Signals } from './signals.mjs';
import { Postmarks, attachPostmarks } from './postmarks.mjs';

// The live office's clock rules, for sessions without an open link.
const quietAfter = 120_000;
const expireAfter = 30 * 60_000;
const departure = 14_000;

const listed = 30;
const maxFiles = 4096, // Session files considered in one tree
  maxCast = 256, // Session files replayed together
  maxRead = 256 << 20,
  maxLine = 8 << 20,
  maxFrames = 1000,
  maxOutput = 12 << 20;
const chunk = 128 << 10;

// Links are never followed: a directory entry's type describes the link itself.
async function entries(dir) {
  try {
    return await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}
const isFolder = (entry) => entry.isDirectory() && !['local', 'blobs'].includes(entry.name);
const isSession = (entry) => entry.isFile() && entry.name.endsWith('.jsonl') && entry.name !== 'changes.jsonl';

async function leads(root) {
  const files = [];
  for (const project of await entries(root)) {
    if (!isFolder(project)) continue;
    const dir = join(root, project.name);
    for (const entry of await entries(dir)) if (isSession(entry)) files.push(join(dir, entry.name));
  }
  return files;
}
async function team(lead) {
  const files = [],
    folders = [lead.slice(0, -'.jsonl'.length)];
  // Unlike its descendants, the sibling directory didn't come from readdir.
  const sibling = await lstat(folders[0]).catch(() => undefined);
  if (!sibling?.isDirectory()) return { files, complete: true };
  for (let dir; files.length < maxFiles && (dir = folders.pop()); )
    for (const entry of await entries(dir)) {
      if (isFolder(entry)) folders.push(join(dir, entry.name));
      else if (isSession(entry)) files.push(join(dir, entry.name));
    }
  return { files: files.slice(0, maxFiles), complete: files.length <= maxFiles && !folders.length };
}
// Another runtime's session logs, wherever its directories hold them.
async function logs({ root, holds, ignores }) {
  const files = [],
    folders = [root];
  for (let dir; files.length < maxFiles && (dir = folders.pop()); )
    for (const entry of (await entries(dir)).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!ignores.has(entry.name)) folders.push(path);
      } else if (entry.isFile() && holds(path)) files.push(path);
    }
  return { files: files.slice(0, maxFiles), complete: files.length <= maxFiles && !folders.length };
}
// Says whose log a file is, or nothing if it is gone or doesn't say.
function opened(source, file) {
  try {
    return source.open(file);
  } catch {
    return;
  }
}
// The main session with this ID and its subagents' logs.
async function locate(root, sources, id) {
  const lead = (await leads(root)).find((file) => identity(root, file).id === id);
  if (lead) return { lead, ...(await team(lead)), open: (file) => ({ who: identity(root, file) }) };
  for (const source of sources) {
    const { files, complete } = await logs(source),
      lead = source.leads(files).find((file) => source.id(file) === id);
    if (!lead) continue;
    if (opened(source, lead)?.who.parent !== null) return;
    return { lead, files: source.team(lead, files), complete, open: (file) => opened(source, file) };
  }
}
async function measure(files) {
  const found = [];
  await Promise.all(
    files.map(async (file) => {
      const stat = await lstat(file).catch(() => undefined);
      if (stat?.isFile()) found.push({ file, size: stat.size, mtimeMs: stat.mtimeMs });
    }),
  );
  return found;
}

// Reads one session a record at a time. `at` never runs backwards: a message
// can carry the time it was sent, earlier than the records around it. With a
// translator, one logged record can become any number of records.
class Tape {
  record;
  at = 0;
  lost = false; // Some of the requested range could not be read.
  #handle;
  #bytes = Buffer.alloc(0);
  #start = 0;
  #skipping; // The next line break ends a line whose beginning is missing.
  #translate;
  #translated = [];
  constructor(file, from, size, until, translate) {
    this.file = file;
    this.#translate = translate;
    this.offset = from;
    this.size = size;
    this.until = until;
    this.#skipping = from > 0;
  }

  async next() {
    for (;;) {
      if (this.#translated.length) return this.#show(this.#translated.shift());
      const start = this.#start,
        end = this.#bytes.indexOf(10, start);
      if (end === -1) {
        if (await this.#fill()) continue;
        this.record = undefined;
        return this.close();
      }
      this.#start = end + 1;
      if (this.#skipping) {
        this.#skipping = false;
        continue;
      }
      let record;
      try {
        record = JSON.parse(this.#bytes.toString('utf8', start, end));
      } catch {
        continue; /* skip damaged lines */
      }
      if (!record || typeof record !== 'object') continue;
      if (!this.#translate) return this.#show(record);
      this.#translated = this.#translate(record);
    }
  }
  #show(record) {
    const at = Date.parse(record.timestamp);
    if (at > this.at) this.at = Math.min(at, this.until);
    this.record = record;
  }
  async #fill() {
    let rest = this.#bytes.subarray(this.#start);
    if (rest.length > maxLine) {
      rest = rest.subarray(0, 0);
      this.#skipping = this.lost = true;
    }
    // Growing with the unfinished line keeps long lines linear.
    const length = Math.min(Math.max(chunk, rest.length), this.size - this.offset);
    if (length <= 0) return false;
    const bytes = Buffer.allocUnsafe(rest.length + length);
    rest.copy(bytes);
    let read = 0;
    try {
      this.#handle ??= await open(this.file, constants.O_RDONLY | constants.O_NOFOLLOW);
      read = (await this.#handle.read(bytes, rest.length, length, this.offset)).bytesRead;
    } catch {
      /* The session was removed or replaced. */
    }
    if (!read) {
      this.lost = true;
      return false;
    }
    this.offset += read;
    this.#bytes = bytes.subarray(0, rest.length + read);
    this.#start = 0;
    return true;
  }
  async close() {
    const handle = this.#handle;
    this.#handle = undefined;
    this.#bytes = Buffer.alloc(0);
    this.#start = 0;
    this.size = this.offset;
    await handle?.close();
  }
}

// One session's place in the recording. `face` is its serialized worker, so
// frames share unchanged text and can never alter one another.
class Actor {
  team = 0; // Latest activity among its unfinished descendants
  parent;
  expires = Infinity; // When a running Oracle read exceeds its time limit
  #face;
  constructor({ who, translator }, { file, size }, from, until) {
    this.who = who;
    this.partial = from > 0;
    this.headless = this.partial && !translator; // A translator states what the header holds.
    this.signals = new Signals(!who.parent);
    this.signals.partial = this.partial;
    this.marks = new Postmarks(who);
    this.tape = new Tape(file, from, size, until, translator?.());
  }
  async start() {
    if (this.headless) {
      // The skipped part still holds the working directory and agent type.
      const { file, offset, until } = this.tape;
      const head = new Tape(file, 0, offset, until);
      try {
        for (await head.next(); head.record; await head.next()) {
          const { type, agent } = head.record;
          if (type === 'session' || type === 'session_init') this.marks.push(head.record);
          if (type === 'session_init') this.signals.assign(agent);
          if (type === 'session_init' || type === 'message') break;
        }
      } finally {
        await head.close();
      }
    }
    await this.tape.next();
  }
  async step() {
    this.signals.push(this.tape.record);
    this.marks.push(this.tape.record);
    this.#face = undefined;
    await this.tape.next();
  }
  // Until a tail reaches a whole turn, its state would be a guess.
  get known() {
    return !this.partial || this.signals.anchored;
  }
  face(now) {
    if (this.#face && now < this.expires) return this.#face;
    this.expires = this.signals.oracleExpiry(now);
    const { state, at, role, provider, tool, intent, events, done, pending, approval, openTools, checklist, report } =
      this.signals;
    const { model, usage, waits, approvalAt } = this.signals;
    const { edits, mail } = this.marks;
    return (this.#face = JSON.stringify({
      ...this.who,
      state,
      at,
      role,
      provider,
      tool,
      intent,
      events,
      approval: !done && approval,
      approvalAt: done ? undefined : approvalAt,
      model: model ?? undefined,
      usage,
      waits,
      openTools: !done && pending ? openTools : undefined,
      retries: done ? undefined : this.signals.retries,
      oracle: this.signals.oracleReads(now, !done && pending),
      checklist,
      report,
      edits: edits.length ? edits : undefined,
      mail: mail.length ? mail : undefined,
    }));
  }
}

// Who was in the office at one moment, and when that next changes by itself.
function look(actors, now) {
  const cast = [];
  let due = Infinity,
    bytes = 0;
  for (const actor of actors) actor.team = 0;
  // A delegating parent writes nothing while its team works.
  for (const { parent, signals } of actors)
    if (parent && signals.state && !signals.done)
      for (let up = parent; up; up = up.parent) up.team = Math.max(up.team, signals.at);
  for (const actor of actors) {
    const { state, at, done, pending } = actor.signals;
    if (!state || !actor.known) continue;
    const team = state === 'waiting' || state === 'delegating' ? actor.team : 0,
      since = Math.max(at, team),
      leaves = since + (done ? departure : expireAfter);
    if (now > leaves) continue;
    const rests = !done && !pending && !team && state !== 'waiting' && state !== 'blocked',
      quiet = rests && now > since + quietAfter;
    const face = actor.face(now);
    due = Math.min(due, 1 + (rests && !quiet ? since + quietAfter : leaves), actor.expires);
    cast.push({ face, quiet });
    bytes += face.length;
  }
  return { at: now, cast, bytes, due };
}
const same = (a, b) =>
  a.length === b.length && a.every(({ face, quiet }, i) => quiet === b[i].quiet && face === b[i].face);

// Keeps an even sample of the changes seen so far without knowing how many
// will come: when full, it drops every other frame and doubles its stride.
class Reel {
  frames = [];
  stride = 1;
  #bytes = 0;
  #changes = 0;
  #last;
  add(frame) {
    if (this.#last ? same(this.#last.cast, frame.cast) : !frame.cast.length) return;
    this.#last = frame;
    if (this.#changes++ % this.stride) return;
    this.frames.push(frame);
    this.#bytes += frame.bytes;
    while (this.frames.length > maxFrames || (this.#bytes > maxOutput && this.frames.length > 2)) {
      this.frames = this.frames.filter((_, i) => i % 2 === 0);
      this.stride *= 2;
      this.#bytes = this.frames.reduce((sum, { bytes }) => sum + bytes, 0);
    }
  }
  // The recording always ends on the final state.
  finish() {
    if (this.#last && this.frames.at(-1) !== this.#last) this.frames.push(this.#last);
    return this.frames.map(({ at, cast }) => {
      const workers = cast.map(({ face, quiet }) => {
        const worker = JSON.parse(face);
        if (quiet) {
          worker.state = 'quiet';
          delete worker.waits;
        }
        return worker;
      });
      attachPostmarks(workers);
      attachWaits(workers);
      return { at, workers };
    });
  }
}

// Recent main sessions that hold at least one message, newest first. `sources`
// are the logs of other runtimes, as runtimeSources() returns them.
export async function recordings(root, { sources = [] } = {}) {
  const files = await measure(await leads(root)),
    found = [];
  for (const source of sources)
    for (const row of await measure(source.leads((await logs(source)).files))) files.push({ ...row, source });
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);
  for (const { file, size, mtimeMs, source } of files) {
    if (found.length === listed) break;
    const { who, translator } = (source ? opened(source, file) : { who: identity(root, file) }) ?? {};
    if (!who || who.parent) continue;
    const tape = new Tape(file, 0, size, Infinity, translator?.());
    try {
      do await tape.next();
      while (tape.record && tape.record.type !== 'message');
      if (!tape.record) continue;
    } finally {
      await tape.close();
    }
    const { id, name, project, runtime } = who;
    found.push({ id, name, project, at: Math.round(mtimeMs), ...(runtime && { runtime }) });
  }
  return found;
}

// Replays a main session and its subagents through the live rules, merged by
// recorded time. An ID only selects among the main sessions found under root.
// When the tree exceeds the read budget, the frames cover its latest part.
export async function replay(root, id, { budget = maxRead, sources = [] } = {}) {
  const place = await locate(root, sources, id);
  if (!place) return null;
  const until = Date.now(),
    { lead, files, complete, open } = place,
    found = (await measure([lead, ...files])).flatMap((row) => {
      const known = open(row.file);
      return known ? [{ ...row, known }] : [];
    }),
    latest = new Map(found.map(({ file, mtimeMs }) => [file, mtimeMs])),
    owners = new Map(found.map(({ file, known }) => [known.who.id, { file, parent: known.who.parent }]));
  if (!latest.has(lead)) return null;
  // A parent counts as recent for as long as its subagents write.
  for (const { known, mtimeMs } of found)
    for (let up = owners.get(known.who.parent); up; up = owners.get(up.parent))
      latest.set(up.file, Math.max(latest.get(up.file), mtimeMs));
  found.sort(
    (a, b) =>
      (b.file === lead) - (a.file === lead) ||
      latest.get(b.file) - latest.get(a.file) ||
      a.file.length - b.file.length, // A parent's path is shorter than its child's.
  );

  const actors = [];
  let truncated = !complete,
    opening = 0; // Before this, omitted sessions may have been present.
  for (const source of found) {
    // No single session may use up what the rest of the team needs.
    const share = Math.ceil(budget / 2);
    if (actors.length === maxCast || (source.size && !share)) {
      opening = Math.max(opening, latest.get(source.file) + departure);
      truncated = true;
      continue;
    }
    const from = Math.max(0, source.size - share);
    budget -= source.size - from;
    if (from) truncated = true;
    actors.push(new Actor(source.known, source, from, until));
  }
  const byId = new Map(actors.map((actor) => [actor.who.id, actor]));
  for (const actor of actors) actor.parent = byId.get(actor.who.parent);

  const reel = new Reel();
  let due = Infinity;
  const capture = (now) => {
    const frame = look(actors, now);
    due = frame.due;
    if (now >= opening && !actors.some((actor) => !actor.known && actor.tape.record)) reel.add(frame);
  };
  try {
    for (const actor of actors) await actor.start();
    if (actors[0].tape.lost && !actors[0].tape.record) return null;
    for (let clock = 0; ; ) {
      let first;
      for (const actor of actors)
        if (actor.tape.record && !(first && first.tape.at <= actor.tape.at)) first = actor;
      const to = first ? first.tape.at : until + 1;
      if (to > clock) {
        // Everything recorded at this instant is in, so it makes one picture.
        capture(clock);
        while (due < to) capture(due);
        if (!first) break;
        clock = to;
      }
      await first.step();
    }
  } finally {
    await Promise.all(actors.map(({ tape }) => tape.close()));
  }
  if (reel.stride > 1 || actors.some(({ tape }) => tape.lost)) truncated = true;
  return { frames: reel.finish(), truncated };
}
