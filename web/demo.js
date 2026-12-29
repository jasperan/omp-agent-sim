// A scripted evening in the same shape as the live feed. It repeats every
// `loop` seconds and opens at `opening`, when the desks are busy.
const loop = 160,
  opening = 24,
  departure = 14;
const states = {
  read: 'reading',
  grep: 'searching',
  find: 'searching',
  web_search: 'searching',
  edit: 'editing',
  write: 'editing',
  bash: 'running',
  test: 'checking',
  lsp: 'checking',
  todo: 'planning',
  task: 'delegating',
  wait: 'waiting',
  ask: 'blocked',
};
// `test` is a bash call that the watcher would recognize as a test run.
const step = (at, seconds, tool, intent, outcome = tool === 'test' ? 'tests-passed' : 'ok') => ({
  at,
  end: at + seconds,
  tool: tool === 'test' ? 'bash' : tool,
  intent,
  outcome,
  state: states[tool],
});

const lead = (project, steps, extra) => ({
  id: `demo-${project}`,
  name: project,
  parent: null,
  project,
  role: 'lead',
  steps,
  ...extra,
});
const child = (project, name, role, arrives, leaves, steps) => ({
  id: `demo-${project}-${name}`,
  name,
  parent: `demo-${project}`,
  project,
  role,
  arrives,
  leaves,
  steps,
});

const cast = [
  lead('night-mail', [
    step(2, 4, 'todo', 'Planning the delivery routes'),
    step(8, 5, 'read', 'Reading the route table'),
    step(15, 3, 'task', 'Handing out the first routes'),
    step(27, 3, 'task', 'Bringing in more help'),
    step(42, 3, 'task', 'Opening a second desk'),
    step(48, 62, 'wait', 'Waiting for the crew'),
    step(113, 6, 'read', 'Reading the returned work'),
    step(121, 9, 'edit', 'Joining the routes'),
    step(132, 8, 'test', 'Running the full test suite'),
    step(143, 6, 'write', 'Writing the handover'),
  ]),
  child('night-mail', 'MapRoutes', 'scout', 17, 38, [
    step(19, 5, 'find', 'Finding route handlers'),
    step(25, 4, 'grep', 'Tracing the callers'),
    step(30, 6, 'read', 'Reading the dispatcher'),
  ]),
  child('night-mail', 'TypeCheck', 'coder', 18, 70, [
    step(20, 6, 'read', 'Reading shared types'),
    step(28, 7, 'lsp', 'Checking references'),
    step(37, 10, 'edit', 'Tightening the types'),
    step(49, 6, 'bash', 'Building the package', 'failed'),
    step(58, 5, 'edit', 'Fixing the import'),
    step(64, 4, 'bash', 'Building the package'),
  ]),
  child('night-mail', 'PaperTrail', 'agent', 29, 84, [
    step(31, 8, 'web_search', 'Looking up postal codes'),
    step(41, 9, 'read', 'Reading the old notes'),
    step(53, 14, 'write', 'Drafting the guide'),
    step(70, 10, 'edit', 'Trimming the guide'),
  ]),
  child('night-mail', 'Review', 'reviewer', 30, 112, [
    step(33, 9, 'read', 'Reviewing the dispatcher'),
    step(45, 8, 'grep', 'Looking for missed cases'),
    step(56, 12, 'read', 'Reviewing the type changes'),
    step(72, 9, 'lsp', 'Checking diagnostics'),
    step(86, 20, 'read', 'Reviewing the guide'),
  ]),
  child('night-mail', 'RunTests', 'coder', 31, 96, [
    step(34, 8, 'edit', 'Adding route tests'),
    step(44, 7, 'test', 'Running route tests', 'failed'),
    step(55, 9, 'edit', 'Fixing the time zone'),
    step(67, 8, 'test', 'Running route tests'),
    step(80, 11, 'edit', 'Covering empty mailbags'),
  ]),
  // These two join the group on the floor.
  child('night-mail', 'StampBook', 'coder', 44, 78, [
    step(46, 6, 'read', 'Reading the stamp schema'),
    step(54, 10, 'edit', 'Adding stamp validation'),
    step(67, 7, 'test', 'Running stamp tests'),
  ]),
  child('night-mail', 'LastPost', 'agent', 45, 104, [
    step(48, 7, 'find', 'Finding the slow query'),
    step(58, 12, 'bash', 'Timing the night run'),
    step(73, 10, 'edit', 'Caching the lookup'),
    step(86, 12, 'bash', 'Timing the night run again'),
  ]),

  lead('field-notes', [
    step(4, 6, 'read', 'Reading the field journal'),
    step(12, 3, 'task', 'Splitting up the journal'),
    step(22, 36, 'ask', 'Choosing a date format'),
    step(60, 8, 'edit', 'Applying the chosen format'),
    step(70, 30, 'wait', 'Waiting for the importer'),
    step(102, 6, 'read', 'Reading the importer'),
    step(110, 3, 'task', 'Asking for a proofread'),
    step(115, 31, 'wait', 'Waiting for the proofread'),
    step(149, 6, 'todo', 'Planning the next chapter'),
  ]),
  child('field-notes', 'MapReader', 'scout', 14, 44, [
    step(16, 7, 'find', 'Finding map references'),
    step(25, 6, 'grep', 'Matching place names'),
    step(33, 8, 'read', 'Reading the map index'),
  ]),
  child('field-notes', 'InkWell', 'coder', 15, 98, [
    step(17, 8, 'read', 'Reading the importer'),
    step(27, 9, 'edit', 'Parsing the entries'),
    step(38, 5, 'bash', 'Importing a sample', 'failed'),
    step(47, 11, 'edit', 'Handling torn pages'),
    step(60, 6, 'bash', 'Importing a sample', 'failed'),
    step(68, 6, 'edit', 'Adding importer tests'),
    step(77, 6, 'bash', 'Importing a sample'),
    step(86, 8, 'test', 'Running importer tests'),
  ]),
  child('field-notes', 'Proofread', 'reviewer', 112, 144, [
    step(114, 10, 'read', 'Reviewing the importer'),
    step(127, 6, 'lsp', 'Checking diagnostics'),
    step(135, 6, 'grep', 'Looking for stray dates'),
  ]),

  lead('tide-tables', [
    step(3, 7, 'read', 'Reading the tide model'),
    step(13, 9, 'edit', 'Smoothing the curve'),
    step(25, 8, 'bash', 'Plotting a week', 'failed'),
    step(37, 8, 'read', 'Reading the plot code'),
    step(48, 12, 'edit', 'Fixing the axis'),
    step(63, 7, 'bash', 'Plotting a week'),
    step(74, 9, 'web_search', 'Looking up harbor records'),
    step(87, 13, 'edit', 'Adding the harbor offsets'),
    step(103, 9, 'test', 'Running the tide tests'),
    step(117, 8, 'todo', 'Planning the moon phases'),
    step(129, 8, 'grep', 'Finding phase helpers'),
    step(141, 12, 'edit', 'Adding the moon phases'),
  ], { job: { at: 44, end: 138, intent: 'Rendering the tide maps' } }),

  // Two quiet sessions show the break areas without inventing tool events.
  lead(
    'greenhouse',
    [step(-220, 7, 'read', 'Reading the seed catalogue'), step(-211, 9, 'write', 'Saving the planting calendar')],
    { quiet: true },
  ),
  lead(
    'paper-lantern',
    [
      step(-300, 8, 'read', 'Reading the lantern sketches'),
      step(-285, 12, 'edit', 'Folding the frame'),
      step(-265, 9, 'test', 'Running the fold tests'),
    ],
    { quiet: true },
  ),
];

// The same faces every night, whoever happens to walk in first.
for (const [i, look] of [3, 13, 11, 5, 15, 7, 9, 12, 6, 14, 8, 1, 10, 16, 17].entries()) cast[i].casting = look;

// What the trophy shelves held before tonight.
const history = {
  'night-mail': {
    completed: 46,
    passed: 31,
    peak: 7,
    visits: {
      'night-mail': 12,
      MapRoutes: 9,
      TypeCheck: 7,
      PaperTrail: 4,
      Review: 11,
      RunTests: 8,
      StampBook: 2,
      LastPost: 1,
    },
  },
  'field-notes': {
    completed: 17,
    passed: 9,
    peak: 3,
    visits: { 'field-notes': 6, MapReader: 4, InkWell: 5, Proofread: 3 },
  },
  'tide-tables': { completed: 5, passed: 6, peak: 0, visits: { 'tide-tables': 5 } },
  'paper-lantern': { completed: 3, passed: 2, peak: 0, visits: { 'paper-lantern': 3 } },
};

function portray({ steps, arrives, leaves, quiet, job, ...who }, clock, origin) {
  const night = Math.floor(clock / loop),
    time = clock % loop;
  if (arrives !== undefined && (time < arrives || time >= leaves + departure)) return;
  const events = [],
    stamp = (seconds) => origin + seconds * 1000;
  let state = 'thinking',
    at = stamp(night * loop + (arrives ?? 0)),
    tool = '',
    intent = '',
    retries;
  // Leads stay all night, so their recent history reaches into the last loop.
  const first = quiet ? 0 : arrives === undefined ? night - 1 : night,
    last = quiet ? 0 : night;
  for (let n = first; n <= last; n++)
    for (const s of steps) {
      const start = n * loop + s.at,
        end = n * loop + s.end;
      if (start > clock) break;
      const call = { state: s.state, tool: s.tool, intent: s.intent };
      if (s.state === 'checking' && s.tool === 'bash') call.artifact = 'test';
      if (s.tool === 'write') call.artifact = 'create';
      at = stamp(start);
      ({ state, tool, intent } = call);
      events.push({ at, ...call, outcome: s.state === 'blocked' ? 'input' : 'start' });
      if (end > clock) break;
      at = stamp(end);
      events.push({ at, ...call, outcome: s.outcome, durationMs: (end - start) * 1000,
        input: 12 + s.intent.length, output: 4 + (s.end * 131 + s.intent.length) % 791 });
      // Illustrative, like every count here: Oracle shortened what these reads returned.
      // Only the long ones, so that the news of it stays an exception.
      if (s.tool === 'read' && s.outcome === 'ok' && (s.end + who.name.length) % 3 === 0) {
        events.at(-1).shortened = 193 + (s.end * 73 + who.name.length * 113) % 2760;
        events.at(-1).category = /readme|docs|guide/i.test(s.intent) ? 'docs' : 'source';
      }
      if (s.outcome === 'failed') retries = { about: s.intent, count: retries?.about === s.intent ? retries.count + 1 : 1, at };
      else if (retries?.about === s.intent) retries = undefined;
      if (s.outcome === 'failed') state = 'error';
      else {
        state = 'thinking';
        tool = intent = '';
      }
    }
  const shaped = events.filter((e) => e.shortened).slice(-3);
  if (time >= leaves) {
    state = 'finished';
    at = stamp(night * loop + leaves);
    tool = intent = '';
    events.push({ at, state, tool, intent, outcome: 'finished' });
  }
  const worker = { ...who, state: quiet ? 'quiet' : state, at, tool, intent, events: events.slice(-12) };
  if (shaped.length) worker.oracle = shaped.map(({ at, shortened, category }) => ({
    id: `${who.id}-${at}`, path: 'vector', action: 'shape', phase: 'success', startedAt: at, at, savedTokens: shortened, category,
  }));
  // Illustrative, like the demo's tool counts.
  if (state === 'finished' && !quiet)
    worker.savings = { at, tokens: 58 + (leaves % 23), chars: 41 + (leaves % 31), cost: 9 + (leaves % 13) };
  // Props in the scripted story use only steps already reached in this loop.
  if (tool && state !== 'error') worker.openTools = [{ tool, at, intent }];
  if (job && time >= job.at && time < job.end)
    (worker.openTools ??= []).push({ tool: 'bash', at: stamp(night * loop + job.at), intent: job.intent, background: true });
  if (retries?.count > 1 && time < leaves) worker.retries = { count: retries.count, at: retries.at };
  const run = events.findLast((e) => e.state === 'checking' && e.tool === 'bash' && e.outcome !== 'start');
  if (run) worker.report = { at: run.at, outcome: run.outcome === 'tests-passed' ? 'passed' : 'failed' };
  const plan = events.findLast((e) => e.tool === 'todo' && e.outcome === 'ok');
  if (plan && who.name === 'night-mail') {
    worker.checklist = {
      at: plan.at, done: 1, total: 4, items: [
        { text: 'Plan the delivery routes', status: 'done' },
        { text: 'Trace the route handlers', status: 'active' },
        { text: 'Check the stamp schema', status: 'pending' },
        { text: 'Run the night shift tests', status: 'pending' },
      ],
    };
  }
  if (['TypeCheck', 'StampBook'].includes(who.name))
    worker.edits = events.filter((e) => e.tool === 'edit' && e.outcome === 'ok')
      .map(({ at }) => ({ at, name: 'stamps.ts', key: 'demo-stamps' }));
  return worker;
}

// Keep nowMs - seconds*1000 constant between calls, so events keep their times.
export function showcase(seconds, nowMs = Date.now(), scenario) {
  const clock = opening + seconds,
    origin = Math.round(nowMs - seconds * 1000) - opening * 1000;
  const times = (at) => Math.floor((clock - at) / loop) + 1;
  const workers = [],
    memory = structuredClone(history);
  for (const member of cast) {
    const worker = portray(member, clock, origin);
    if (worker) workers.push(worker);
    if (member.quiet) continue;
    const stats = memory[member.project];
    if (member.arrives !== undefined) {
      stats.completed += times(member.leaves);
      stats.visits[member.name] += times(member.arrives);
    }
    for (const s of member.steps) if (s.outcome === 'tests-passed') stats.passed += times(s.end);
  }
  if (scenario === 'crowd' || scenario === 'sleep' || scenario === 'changeover') {
    workers.length = 0;
    for (let i = 0; i < (scenario === 'sleep' ? 8 : 50); i++) {
      const project = ['glasshouse', 'highline', 'port', 'park', 'north'][Math.floor(i / 10)];
      const name = i % 10 === 0 ? project : `Station ${i}`;
      const who = i % 10 === 0 ? lead(project, []) : child(project, name, 'coder', 0, loop, []);
      const activity = ['read', 'edit', 'web_search', 'test', 'grep'][i % 5];
      const off = opening + 5 + Math.floor(i / 2), resume = off + 48;
      if (scenario === 'changeover') {
        who.steps = [step(0, off, activity, 'Preparing the release'), step(resume, loop - resume, activity, 'Verifying the release')];
      } else if (scenario === 'crowd') who.steps = [step(0, loop, activity, 'Working on the release')];
      const worker = portray(who, clock, origin);
      if (scenario === 'sleep') Object.assign(worker, { state: 'quiet', at: origin - 200000 });
      if (scenario === 'changeover' && clock % loop >= off && clock % loop < resume) worker.state = 'quiet';
      if (scenario === 'crowd' && i % 17 === 0) Object.assign(worker, { approval: true, approvalAt: worker.at });
      workers.push(worker);
    }
  }
  if (scenario === 'incident' || scenario === 'server') {
    const tools = ['container', 'test', 'cloud', 'network', 'commit', 'push', 'pr', 'deploy', 'review', 'job'];
    for (const [i, artifact] of tools.entries()) {
      const who = child('night-mail', `Dispatch${i}`, 'coder', 0, loop, []);
      const start = Math.floor(clock / 20) * 20 - i % 4;
      const at = n => origin + (start + n) * 1000;
      const events = [];
      const record = (n, kind, outcome) => {
        if (at(n) > nowMs) return;
        const event = { at: at(n), artifact: kind, outcome, tool: 'bash', state: kind === 'test' ? 'checking' : 'running' };
        if (outcome !== 'start') Object.assign(event, {
          input: 10 + i * 5, output: 24 + i * 17 + n, durationMs: event.at - events.at(-1).at,
        });
        events.push(event);
      };
      record(0, 'test', 'start');
      record(2, 'test', 'failed');
      record(7, 'test', 'start');
      record(11, 'test', 'tests-passed');
      record(13, artifact, 'start');
      record(16, artifact, artifact === 'test' ? 'tests-passed' : 'ok');
      const last = events.at(-1), running = last.outcome === 'start';
      const w = { id: who.id, project: who.project, name: who.name, parent: who.parent, role: who.role,
        at: last.at, state: running ? last.state : last.outcome === 'failed' ? 'error' : 'thinking', events };
      if (running) {
        w.tool = 'bash';
        w.openTools = [{ tool: 'bash', at: last.at }];
        if (i === 0) Object.assign(w, { approval: true, approvalAt: last.at });
      }
      const result = events.findLast(e => e.artifact === 'test' && e.outcome !== 'start');
      if (result) w.report = { at: result.at, outcome: result.outcome === 'failed' ? 'failed' : 'passed' };
      if (scenario === 'server') {
        const since = Math.floor((clock + i) / 8) * 8 - i;
        const done = clock - since >= 5;
        w.oracle = [{ id: `${i}-${since}`, path: i % 2 ? 'driver' : 'container', ...(i % 2 && { action: 'rerank' }), phase: done ? 'success' : 'running',
          startedAt: origin + since * 1000, at: origin + (since + (done ? 5 : 0)) * 1000 }];
      }
      workers.push(w);
    }
  }
  // Illustrative too, for the model comparison in Shift.
  const modelRates = new Map();
  for (const [i, w] of workers.entries()) {
    w.model = ['opus', 'gpt', 'gemini'][i % 3];
    w.provider = ['anthropic', 'openai', 'google'][i % 3];
    w.usage = { input: 14000 + ((i * 3701) % 23000) + Math.floor(clock) * 110, output: 900 + ((i * 577) % 2600) + Math.floor(clock) * 9 };
    if (w.state === 'thinking' || w.openTools) modelRates.set(w.id, 34 + ((i * 17) % 41));
    if (w.state === 'waiting') w.waitingFor = workers.filter(t => t.parent === w.id && t.state !== 'finished').map(t => t.id);
  }
  // Two illustrative weeks for the Shift report, with a quiet day in each.
  const savingsDays = {};
  for (let i = 0; i < 14; i++) if (i % 7 !== 3) {
    const toolInput = 9000 + ((i * 37) % 11) * 700, chars = toolInput * 4, cost = 2 + (i % 5) * 0.4;
    const saved = Math.round(toolInput * (0.42 + ((i * 5) % 7) * 0.05)), charsSaved = Math.round(chars * (0.5 + ((i * 3) % 5) * 0.12));
    savingsDays[new Date(nowMs - i * 86400000).toISOString().slice(0, 10)] =
      { saved, toolInput, charsSaved, chars, avoided: cost * (0.08 + ((i * 2) % 6) * 0.03), cost,
        byCategory: { test: Math.floor(saved * 0.4), source: Math.floor(saved * 0.3), git: Math.floor(saved * 0.18), search: Math.floor(saved * 0.12) } };
  }
  return { workers, memory, connectedIds: [], available: true, savingsDays, modelRates };
}
