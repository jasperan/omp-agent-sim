// A cartridge is a recording as plain data: who was in the office at each moment, by
// numbers instead of names, with times counted from its own start. This file makes, checks
// and packs them. It never touches the page, so the server can use the same rules.
//
// Both directions copy named fields into new objects. What isn't named here can't get
// out through an export, and can't get in through an import.
export const version = 1;
export const modes = ['public', 'educational', 'private'];
export const limits = {
  bytes: 3_500_000, // Of one cartridge as text
  frames: 600,
  workers: 256,
  events: 12,
  notes: 200,
  duration: 31 * 86_400_000,
  link: 6000, // Characters in a link's fragment
};
// The parts of a recording that a private cartridge can hold beyond the public ones.
export const details = {
  names: 'Worker names',
  projects: 'Project names',
  summaries: 'Short activity summaries',
  files: 'File names',
  models: 'Models',
  usage: 'Token totals',
  clock: 'Date and time',
};

const words = (text) => new Set(text.split(' '));
const roles = words('lead agent scout reviewer coder'),
  states = words(
    'editing reading running checking waiting thinking working searching planning delegating blocked error finished stopped quiet offline',
  ),
  outcomes = words('start input ok failed unknown tests-passed finished stopped'),
  cues = words('delegate testing test-failed commit retry-ok large-read edit compact'),
  artifacts = words('create edit commit push pr review deploy container cloud network research compact test read search job'),
  // Someone's own tool can be named after a client or a product, so a public one is just 'tool'.
  tools = words(
    'read find grep glob web_search ast_grep edit write ast_edit bash eval debug task todo wait ask lsp security_scan yield browser computer tool',
  ),
  connections = words('container dsn mcp driver vector'),
  actions = words('query execute rerank embed store recall shape'),
  phases = words('running success failed unknown'),
  statuses = words('done active pending'),
  providers = words('openai anthropic deepseek google'),
  kinds = words('note incident question');
const roleNames = { lead: 'Lead', agent: 'Agent', scout: 'Scout', reviewer: 'Reviewer', coder: 'Coder' };
const anonymousName = /^(?:Lead|Agent|Scout|Reviewer|Coder) \d{1,3}$/,
  anonymousProject = /^Crew \d{1,3}$/;

// Control characters, and those that reorder or hide the text around them.
const hidden = /[\p{Cc}\p{Cs}\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/u;
const hiddenRuns = /[\p{Cc}\p{Cs}\p{Zs}\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]+/gu;
const clean = (value, most) =>
  typeof value === 'string' ? value.replace(hiddenRuns, ' ').trim().slice(0, most).replace(/[\ud800-\udbff]$/, '').trim() : '';

// ---- Reading -------------------------------------------------------------------------

const refuse = (where, why) => {
  throw new Error(`Not a usable cartridge: ${where} ${why}.`);
};
function record(value, where, fields) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) refuse(where, 'should be an object');
  for (const key of Object.keys(value)) if (!Object.hasOwn(fields, key)) refuse(where, `has an unknown field "${clean(key, 24)}"`);
  const row = {};
  for (const [key, read] of Object.entries(fields)) {
    const given = Object.hasOwn(value, key) ? value[key] : undefined;
    const kept = given === undefined ? read.missing?.(`${where}.${key}`) : read(given, `${where}.${key}`);
    if (kept !== undefined) row[key] = kept;
  }
  return row;
}
// Every reader below is for an optional field until `need` makes it a required one.
const need = (read) => Object.assign((value, where) => read(value, where), { missing: (where) => refuse(where, 'is missing') });
const oneOf = (set) => (value, where) => (typeof value === 'string' && set.has(value) ? value : refuse(where, 'has an unknown value'));
const whole = (most) => (value, where) =>
  Number.isSafeInteger(value) && value >= 0 && value <= most ? value : refuse(where, 'is not a number in range');
const text = (most, least = 0) => (value, where) => {
  if (typeof value !== 'string' || value.length < least || value.length > most) refuse(where, `should be text of up to ${most} characters`);
  if (hidden.test(value)) refuse(where, 'contains hidden characters');
  return value;
};
const like = (pattern) => (value, where) => (typeof value === 'string' && pattern.test(value) ? value : refuse(where, 'is not in the expected form'));
const yes = (value, where) => (value === true ? true : refuse(where, 'can only be true'));
const flag = (value, where) => (typeof value === 'boolean' ? value : refuse(where, 'should be true or false'));
const list = (most, read) => (value, where) => {
  if (!Array.isArray(value) || value.length > most) refuse(where, `should be a list of up to ${most}`);
  // Array.from also visits holes, which a list made by hand could have.
  return Array.from(value, (item, i) => read(item, `${where}[${i}]`));
};
const row = (fields) => (value, where) => record(value, where, fields);

const time = whole(limits.duration),
  count = whole(1e6),
  tokens = whole(1e13),
  workerId = like(/^w[1-9]\d{0,2}$/),
  fileKey = like(/^f[1-9]\d{0,4}$/),
  readId = like(/^o[1-9]\d{0,5}$/),
  toolName = like(/^[\w.:-]{1,48}$/);

function fieldsOf(mode) {
  const secret = mode === 'private';
  const tool = secret ? toolName : oneOf(tools);
  const only = (fields) => (secret ? fields : {});
  const event = {
    at: need(time), state: need(oneOf(states)), tool, outcome: need(oneOf(outcomes)), cue: oneOf(cues),
    artifact: oneOf(artifacts), durationMs: time, ...only({ intent: text(80) }),
  };
  return {
    id: need(workerId),
    name: need(secret ? text(48, 1) : like(anonymousName)),
    project: need(secret ? text(64, 1) : like(anonymousProject)),
    parent: need((value, where) => (value === null ? null : workerId(value, where))),
    role: need(oneOf(roles)),
    state: need(oneOf(states)),
    at: need(time),
    tool,
    events: need(list(limits.events, row(event))),
    approval: yes,
    approvalAt: time,
    openTools: list(16, row({ tool: need(tool), at: time, background: yes, ...only({ intent: text(80) }) })),
    report: row({ at: need(time), outcome: need(oneOf(words('passed failed'))) }),
    checklist: row({ at: need(time), done: need(count), total: need(count), items: list(60, row({ status: need(oneOf(statuses)) })) }),
    oracle: list(16, row({
      id: need(readId), path: need(oneOf(connections)), action: oneOf(actions), phase: need(oneOf(phases)), startedAt: time, at: need(time),
    })),
    mail: list(16, row({ from: need(workerId), to: need(workerId), at: need(time), received: flag })),
    waitingFor: list(limits.workers, workerId),
    edits: list(40, row({ at: need(time), key: need(fileKey), ...only({ name: text(80, 1) }) })),
    ...only({
      intent: text(80),
      model: like(/^[A-Za-z\d][\w.:+-]{0,63}$/),
      provider: oneOf(providers),
      usage: row({ input: need(tokens), output: need(tokens), cached: tokens }),
    }),
  };
}
const headFields = (mode) => ({
  v: need((value, where) => (value === version ? version : refuse(where, `is not ${version}, the version this office can play`))),
  mode: need(oneOf(new Set(modes))),
  title: need(text(80, 1)),
  sampled: yes, // Some moments of the recording were left out.
  frames: need(list(limits.frames, (value) => value)),
  notes: need(list(limits.notes, (value) => value)),
  ...(mode === 'public' ? {} : { summary: text(400), tags: list(8, text(24, 1)), scripted: yes }),
  ...(mode === 'private' ? { startedAt: whole(8.64e15) } : {}),
});
const noteFields = {
  at: need(time),
  kind: need(oneOf(kinds)),
  text: need(text(400)),
  worker: workerId,
  choices: list(4, text(160, 1)),
  answer: whole(3),
  why: text(400),
};

// Returns a copy that holds only what this version knows, or throws an Error whose message
// can be shown. A cartridge that says it is public is held to it.
export function readCartridge(value) {
  const mode = value && typeof value === 'object' && Object.hasOwn(value, 'mode') ? value.mode : undefined;
  const cartridge = record(value, 'the cartridge', headFields(mode));
  if (!cartridge.frames.length) refuse('frames', 'is empty');
  const worker = fieldsOf(mode);
  let before = 0;
  const cast = new Set();
  cartridge.frames = cartridge.frames.map((given, i) => {
    const where = `frames[${i}]`,
      frame = record(given, where, { at: need(time), workers: need(list(limits.workers, row(worker))) });
    if (!i && frame.at) refuse(where, 'does not start at 0');
    if (frame.at < before) refuse(where, 'goes back in time');
    before = frame.at;
    const present = new Set();
    for (const { id } of frame.workers) {
      if (present.has(id)) refuse(where, `has ${id} twice`);
      present.add(id);
      cast.add(id);
    }
    for (const { id, parent } of frame.workers) if (parent === id) refuse(where, `has ${id} as their own lead`);
    return frame;
  });
  if (loops(cartridge.frames)) refuse('frames', 'have a team that leads itself');
  const end = before;
  cartridge.notes = cartridge.notes
    .map((given, i) => {
      const where = `notes[${i}]`,
        note = record(given, where, noteFields);
      if (note.at > end) refuse(where, 'lies after the end');
      if (note.worker && !cast.has(note.worker)) refuse(where, 'is about nobody in the recording');
      if (mode === 'public' && (note.text || note.kind === 'question')) refuse(where, 'has text, which a public cartridge leaves out');
      const asks = note.kind === 'question';
      if (asks ? !(note.choices?.length > 1 && note.answer < note.choices.length) : note.choices || note.answer !== undefined || note.why)
        refuse(where, asks ? 'has no answer among its choices' : 'is not a question');
      if (mode !== 'public' && !note.text) refuse(where, 'is empty');
      return note;
    })
    .sort((a, b) => a.at - b.at);
  return cartridge;
}
function loops(frames) {
  for (const { workers } of frames) {
    const parents = new Map(workers.map(({ id, parent }) => [id, parent]));
    const settled = new Set();
    for (const id of parents.keys()) {
      const line = new Set();
      for (let up = id; up && !settled.has(up); up = parents.get(up)) {
        if (line.has(up)) return true;
        line.add(up);
      }
      for (const member of line) settled.add(member);
    }
  }
  return false;
}

// Where the data lies in a standalone page. An import takes it from there as text: the rest
// of the page is neither parsed nor run.
export const pageData = { open: '<script type="application/json" id="cartridge">', close: '</script>' };
export function parseCartridge(source) {
  if (typeof source !== 'string') refuse('the file', 'is not text');
  let json = source.replace(/^\ufeff/, '').trimStart();
  if (json.startsWith('<')) {
    const from = json.indexOf(pageData.open),
      to = json.indexOf(pageData.close, from);
    if (from < 0 || to < 0) refuse('the page', 'holds no cartridge');
    json = json.slice(from + pageData.open.length, to);
  }
  if (json.length > limits.bytes) refuse('the file', 'is too large');
  let value;
  try {
    value = JSON.parse(json);
  } catch {
    refuse('the file', 'is not valid JSON');
  }
  return readCartridge(value);
}

// ---- Making --------------------------------------------------------------------------

// Numbers everyone and everything in the order they first appear. Real identifiers are
// only ever looked up here.
function numbering(prefix) {
  const known = new Map();
  return {
    get size() { return known.size; },
    ids: () => [...known.keys()],
    has: (id) => known.has(id),
    of(id) {
      if (!known.has(id)) known.set(id, `${prefix}${known.size + 1}`);
      return known.get(id);
    },
  };
}
// Who gets which number: everyone in `frames`, in the order they appear.
export function castOf(frames) {
  const people = numbering('w');
  for (const { workers } of frames) for (const { id } of workers) people.of(id);
  return people;
}
const pick = (set, value) => (typeof value === 'string' && set.has(value) ? value : undefined);
const amount = (value, most) => (Number.isSafeInteger(value) && value >= 0 && value <= most ? value : undefined);
function put(target, fields) {
  for (const [key, value] of Object.entries(fields)) if (value !== undefined) target[key] = value;
  return target;
}

// `frames` are the office's own: [{ at, workers }]. `mode` decides what may leave:
//   public       activity only. Nobody's words except the title.
//   educational  the same, and the author's title, summary, tags and notes.
//   private      also the `keep` details the author chose, as { names: true, … }.
// `epoch` is the date of the frames' time 0, for frames that count from their own start.
export function makeCartridge(frames, { mode = 'public', title = '', summary = '', tags = [], notes = [], keep = {}, scripted, epoch = 0 } = {}) {
  if (!modes.includes(mode)) throw new Error('Choose how much this cartridge may show.');
  if (!frames?.length) throw new Error('There is nothing recorded yet.');
  const kept = mode === 'private' ? keep : {},
    start = frames[0].at,
    end = frames.at(-1).at - start,
    chosen = sample(frames, kept.summaries || kept.files);
  if (end > limits.duration) throw new Error('A cartridge holds up to 31 days. Choose a shorter part.');
  // Tenths of a second pace the office well and say little about when something happened.
  const tick = (at) => Math.min(Math.round((at - start) / 100) * 100, limits.duration);
  const during = (at) => Number.isFinite(at) && at >= start;
  const since = (at) => (during(at) ? tick(at) : 0);
  const people = castOf(chosen),
    crews = numbering('Crew '),
    files = numbering('f'),
    reads = numbering('o'),
    names = new Map(),
    called = {};
  for (const { workers } of chosen)
    for (const { id, role } of workers) {
      if (names.has(id)) continue;
      const label = roleNames[role] ?? 'Agent';
      called[label] = (called[label] ?? 0) + 1;
      names.set(id, `${label} ${called[label]}`);
    }
  if (people.size > 999) throw new Error('A cartridge holds up to 999 workers. Choose a shorter part.');
  const tool = (name) =>
    !name ? undefined : tools.has(name) ? name : kept.summaries && /^[\w.:-]{1,48}$/.test(name) ? name : 'tool';
  const intent = (value) => (kept.summaries ? clean(value, 80) || undefined : undefined);
  const known = (id) => (people.has(id) ? people.of(id) : undefined);
  const some = (rows) => (rows?.length ? rows : undefined);

  const worker = (w) => {
    const row = {
      id: people.of(w.id),
      name: (kept.names && clean(w.name, 48)) || names.get(w.id),
      // Counted before it is replaced, so that a crew keeps its number in every mode.
      project: crews.of(w.project),
      parent: known(w.parent) ?? null,
      role: pick(roles, w.role) ?? 'agent',
      state: pick(states, w.state) ?? 'working',
      at: since(w.at),
      // What happened before the recording began is not part of it.
      events: (w.events ?? []).filter((e) => during(e.at) && states.has(e.state) && outcomes.has(e.outcome)).slice(-limits.events).map((e) =>
        put({ at: tick(e.at), state: e.state, outcome: e.outcome }, {
          tool: tool(e.tool), cue: pick(cues, e.cue), artifact: pick(artifacts, e.artifact),
          durationMs: amount(e.durationMs, limits.duration), intent: intent(e.intent),
        })),
    };
    if (kept.projects) row.project = clean(w.project, 64) || row.project;
    return put(row, {
      tool: tool(w.tool),
      intent: intent(w.intent),
      approval: w.approval === true || undefined,
      approvalAt: w.approval === true ? since(w.approvalAt) : undefined,
      openTools: some(w.openTools?.slice(-16).map((call) =>
        put({ tool: tool(call.tool) ?? 'tool' }, {
          at: call.at === undefined ? undefined : since(call.at), background: call.background === true || undefined, intent: intent(call.intent),
        }))),
      report: w.report && during(w.report.at) && ['passed', 'failed'].includes(w.report.outcome)
        ? { at: tick(w.report.at), outcome: w.report.outcome } : undefined,
      checklist: plan(w.checklist),
      oracle: some(w.oracle?.filter((o) => during(o.at) && connections.has(o.path) && phases.has(o.phase)).slice(-16).map((o) =>
        put({ id: reads.of(`${w.id}:${o.id}`), path: o.path, phase: o.phase, at: tick(o.at) }, {
          action: pick(actions, o.action), startedAt: o.startedAt === undefined ? undefined : since(o.startedAt),
        }))),
      mail: some(w.mail?.filter((m) => during(m.at) && known(m.from) && known(m.to)).slice(-16).map((m) =>
        put({ from: known(m.from), to: known(m.to), at: tick(m.at) }, { received: typeof m.received === 'boolean' ? m.received : undefined }))),
      waitingFor: some(w.waitingFor?.map(known).filter(Boolean).slice(0, limits.workers)),
      edits: some(w.edits?.filter((e) => during(e.at) && e.key).slice(-40).map((e) =>
        put({ at: tick(e.at), key: files.of(e.key) }, { name: kept.files ? clean(e.name, 80) || undefined : undefined }))),
      model: kept.models && /^[A-Za-z\d][\w.:+-]{0,63}$/.test(w.model) ? w.model : undefined,
      provider: kept.models ? pick(providers, w.provider) : undefined,
      usage: kept.usage && w.usage ? spent(w.usage) : undefined,
    });
  };
  function plan(checklist) {
    const done = amount(checklist?.done, 1e6),
      total = amount(checklist?.total, 1e6);
    if (done === undefined || total === undefined) return;
    const items = checklist.items?.filter(({ status }) => statuses.has(status)).slice(0, 60).map(({ status }) => ({ status }));
    return put({ at: since(checklist.at), done, total }, { items: some(items) });
  }
  const spent = ({ input, output, cached }) =>
    amount(input, 1e13) === undefined || amount(output, 1e13) === undefined ? undefined : put({ input, output }, { cached: amount(cached, 1e13) });

  const cartridge = {
    v: version,
    mode,
    title: clean(title, 80) || 'Office recording',
    ...(chosen.length < frames.length && { sampled: true }),
    frames: chosen.map(({ at, workers }) => ({ at: tick(at), workers: workers.slice(0, limits.workers).map(worker) })),
    // A public cartridge marks the moment without repeating what was written about it.
    notes: notes
      .filter(({ kind }) => mode !== 'public' || kind !== 'question')
      .map((note) => written(note, mode))
      .filter((note) => (mode === 'public' || note.text) && note.at <= tick(start + end))
      .slice(0, limits.notes),
  };
  if (mode !== 'public') {
    const labels = tags.map((tag) => clean(tag, 24)).filter(Boolean).slice(0, 8);
    if (labels.length) cartridge.tags = labels;
    if (clean(summary, 400)) cartridge.summary = clean(summary, 400);
    if (scripted) cartridge.scripted = true;
  }
  if (kept.clock && epoch + start > 1e12) cartridge.startedAt = Math.round(epoch + start);
  // Whatever this office makes, it can also read.
  return readCartridge(cartridge);

  // Notes come with the recording's own times and worker IDs, like its frames.
  function written({ at, kind, text, worker, choices, answer, why }) {
    const note = put({ at: since(at), kind: pick(kinds, kind) ?? 'note', text: mode === 'public' ? '' : clean(text, 400) }, { worker: known(worker) });
    if (note.kind === 'question')
      put(note, { choices: choices?.map((choice) => clean(choice, 160)), answer, why: clean(why, 400) || undefined });
    return note;
  }
}

// An even selection of a long recording. The first and the last moment always stay. Sizes
// are estimates of the text a row becomes.
const share = limits.bytes * 0.8;
function sample(frames, wordy) {
  const rows = (list, each) => (list?.length ?? 0) * each;
  const told = (list, key) => (wordy ? (list?.reduce((n, row) => n + Math.min(80, row[key]?.length ?? 0) + 12, 0) ?? 0) : 0);
  const sizes = frames.map(({ workers }) => workers.reduce((n, w) => n + 240 + rows(w.events, 140) + told(w.events, 'intent') +
    rows(w.openTools, 80) + told(w.openTools, 'intent') + rows(w.edits, 40) + told(w.edits, 'name') + rows(w.mail, 60) +
    rows(w.checklist?.items, 24) + rows(w.oracle, 110) + rows(w.waitingFor, 7), 24));
  for (let stride = 1; ; stride *= 2) {
    const last = frames.length - 1,
      keeps = (i) => i % stride === 0 || i === last;
    let size = 0,
      n = 0;
    for (let i = 0; i <= last; i++) if (keeps(i)) {
      size += sizes[i];
      n++;
    }
    if (n <= 2 || (size <= share && n <= limits.frames)) return stride === 1 ? frames : frames.filter((_, i) => keeps(i));
  }
}

// The part between the two cuts, with the moment in effect at either end.
export function cut(frames, from, to) {
  const first = Math.max(0, frames.findLastIndex((f) => f.at <= from)),
    part = frames.filter((f, i) => i >= first && f.at <= to);
  part[0] = { ...part[0], at: Math.max(from, part[0].at) };
  if (part.at(-1).at < to) part.push({ ...part.at(-1), at: to });
  return part;
}

// ---- Playing -------------------------------------------------------------------------

// A Thursday evening, for recordings that don't say when they were made.
export const evening = new Date(2026, 8, 24, 19).getTime();
const prefix = 'cart-';
export const castId = (id) => prefix + id;
export const epochOf = (cartridge) => cartridge.startedAt ?? evening;
export const lengthOf = ({ frames }) => frames.at(-1).at;

// The cartridge as the office's own frames. No session has an ID like these, so nothing
// about a recording can be taken for someone who is here now.
export function playable(cartridge) {
  const start = epochOf(cartridge),
    at = (ms) => start + ms,
    timed = (rows, extra) => rows?.map((row) => ({ ...row, ...(row.at !== undefined && { at: at(row.at) }), ...extra?.(row) }));
  return cartridge.frames.map((frame) => ({
    at: at(frame.at),
    workers: frame.workers.map((w) => ({
      ...w,
      id: castId(w.id),
      parent: w.parent && castId(w.parent),
      at: at(w.at),
      tool: w.tool ?? '',
      intent: w.intent ?? '',
      approval: w.approval === true,
      events: timed(w.events, (e) => ({ tool: e.tool ?? '', intent: e.intent ?? '' })),
      ...(w.approvalAt !== undefined && { approvalAt: at(w.approvalAt) }),
      ...(w.openTools && { openTools: timed(w.openTools, (call) => ({ intent: call.intent ?? '' })) }),
      ...(w.report && { report: { ...w.report, at: at(w.report.at) } }),
      ...(w.checklist && { checklist: { ...w.checklist, at: at(w.checklist.at) } }),
      ...(w.oracle && { oracle: timed(w.oracle, (o) => o.startedAt !== undefined && { startedAt: at(o.startedAt) }) }),
      ...(w.mail && { mail: timed(w.mail, (m) => ({ from: castId(m.from), to: castId(m.to) })) }),
      ...(w.waitingFor && { waitingFor: w.waitingFor.map(castId) }),
      ...(w.edits && { edits: timed(w.edits) }),
    })),
  }));
}
// The notes of a cartridge, for the frames that playable() returns.
export const playableNotes = (cartridge) =>
  cartridge.notes.map((note) => ({ ...note, at: epochOf(cartridge) + note.at, ...(note.worker && { worker: castId(note.worker) }) }));

// ---- Links ---------------------------------------------------------------------------

// A link carries a short public clip in its fragment, which browsers never send to a server.
export const linkKey = '#cartridge=';
async function pump(bytes, transform, most) {
  const reader = new Blob([bytes]).stream().pipeThrough(transform).getReader(),
    chunks = [];
  let size = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    size += part.value.length;
    if (size > most) {
      await reader.cancel();
      refuse('the link', 'unpacks to too much');
    }
    chunks.push(part.value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}
async function packed(cartridge) {
  const bytes = await pump(new TextEncoder().encode(JSON.stringify(cartridge)), new CompressionStream('deflate-raw'), limits.bytes);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return linkKey + btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
const before = 20_000,
  after = 15_000;
// The moments around `at`, made public whatever they were. Fewer of them if they don't fit.
export async function clipLink(frames, { at = frames[0].at, title } = {}) {
  const here = Math.max(0, frames.findLastIndex((f) => f.at <= at));
  let from = here,
    to = here;
  while (from && frames[from - 1].at >= at - before) from--;
  while (to < frames.length - 1 && frames[to + 1].at <= at + after) to++;
  for (;;) {
    const link = await packed(makeCartridge(frames.slice(from, to + 1), { title }));
    if (link.length <= limits.link) return { link, frames: to - from + 1 };
    if (from === to) throw new Error('This moment has too many workers for a link. Export a file instead.');
    // Each half keeps the moment itself.
    from = Math.ceil((from + here) / 2);
    to = Math.floor((to + here) / 2);
  }
}
export async function readClip(hash) {
  const code = hash.slice(linkKey.length);
  if (!hash.startsWith(linkKey) || code.length > limits.link || !/^[\w-]+$/.test(code)) refuse('the link', 'is damaged');
  let json;
  try {
    const bytes = Uint8Array.from(atob(code.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
    json = new TextDecoder('utf-8', { fatal: true }).decode(await pump(bytes, new DecompressionStream('deflate-raw'), 1 << 20));
  } catch (error) {
    if (error.message.startsWith('Not a usable')) throw error;
    refuse('the link', 'is damaged');
  }
  const cartridge = parseCartridge(json);
  if (cartridge.mode !== 'public') refuse('the link', 'is not a public clip');
  return cartridge;
}
