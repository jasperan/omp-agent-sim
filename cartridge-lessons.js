// Six short lessons about how agents use Oracle AI Database, as cartridges. They are written,
// not recorded, and say so. Each one shares its ID with a workflow in the Oracle library that
// runs for real when the library is connected.
import { makeCartridge } from './cartridge.js';

const oracle = (action, path = 'driver') => ({ oracle: { path, action } });
const asked = (text, choices, answer, why) => ({ kind: 'question', text, choices, answer, why });
const said = (text) => ({ kind: 'note', text });

// People have an `id`, a role and steps: [from, to, tool, state, outcome, extra]. The numbers
// are seconds. Someone with `leaves` ends there, with `ends` as their last state.
const lessons = [
  {
    id: 'persistence',
    title: 'A thread that outlives its process',
    summary: 'A graph saves a checkpoint in Oracle after every step. Its process stops, and another one carries on from the last step.',
    tags: ['OracleSaver', 'checkpoints', 'LangGraph'],
    cast: [
      { id: 'first', role: 'lead', leaves: 23, ends: 'stopped', steps: [
        [2, 5, 'read', 'reading', 'ok', { artifact: 'read' }],
        [5.4, 7, 'eval', 'running', 'ok', oracle('store')],
        [9, 13, 'edit', 'editing', 'ok', { artifact: 'edit' }],
        [13.4, 15, 'eval', 'running', 'ok', oracle('store')],
        [18, 23, 'bash', 'running', 'unknown'],
      ] },
      { id: 'second', role: 'lead', arrives: 28, leaves: 47, steps: [
        [30, 32, 'eval', 'running', 'ok', oracle('recall')],
        [34, 40, 'bash', 'running', 'ok', { artifact: 'job' }],
        [40.4, 42, 'eval', 'running', 'ok', oracle('store')],
      ] },
    ],
    notes: [
      [5.4, 'first', said('The graph was compiled with OracleSaver. After every step it writes a checkpoint to Oracle: the state, and what comes next.')],
      [23, 'first', asked('The process has stopped in the middle of step three. What does a new process need in order to go on?',
        ['The thread ID', 'The memory of the old process', 'The whole conversation, pasted into a prompt'], 0,
        'The saver finds the latest checkpoint by thread ID. The new process also needs the same graph and access to the same database, and nothing from the old one.')],
      [32, 'second', said('The new process has read the checkpoint. Steps one and two are done, so it begins with step three.')],
    ],
  },
  {
    id: 'recovery',
    title: 'Only the failed step runs again',
    summary: 'Two workers run in the same step and one fails. The finished result is already in Oracle, so the retry leaves it alone.',
    tags: ['OracleSaver', 'recovery', 'LangGraph'],
    cast: [
      { id: 'lead', role: 'lead', leaves: 48, steps: [
        [2, 4, 'task', 'delegating', 'ok', { cue: 'delegate' }],
        [5, 25, 'wait', 'waiting', 'ok'],
        [28, 30, 'eval', 'running', 'ok', oracle('recall')],
        [31, 40, 'wait', 'waiting', 'ok'],
        [42, 45, 'write', 'editing', 'ok', { artifact: 'create' }],
      ] },
      { id: 'maps', role: 'scout', parent: 'lead', arrives: 4, leaves: 17, steps: [
        [7, 13, 'web_search', 'searching', 'ok', { artifact: 'research' }],
        [13.5, 15, 'eval', 'running', 'ok', oracle('store')],
      ] },
      { id: 'prices', role: 'coder', parent: 'lead', arrives: 5, leaves: 41, steps: [
        [8, 19, 'bash', 'running', 'failed'],
        [32, 37, 'bash', 'running', 'ok', { artifact: 'job', cue: 'retry-ok' }],
        [37.5, 39, 'eval', 'running', 'ok', oracle('store')],
      ] },
    ],
    notes: [
      [15, 'maps', said('The scout is done. Its result is saved in Oracle as a pending write of this step, although the step as a whole is not finished yet.')],
      [19, 'prices', asked('The coder failed, so the step failed. The thread is resumed. Who works again?',
        ['Both of them', 'Only the coder', 'Nobody, the thread is lost'], 1,
        'The saver kept the write of the worker that succeeded. LangGraph applies it when the thread is resumed and runs only what is missing.')],
      [39, 'prices', said('Now both results are there, the step is complete and the next checkpoint can be written.')],
    ],
  },
  {
    id: 'approval',
    title: 'A question that can wait',
    summary: 'An agent asks for permission before it deploys. While the question is open, everything it knows rests in Oracle.',
    tags: ['interrupt', 'human in the loop', 'LangGraph'],
    cast: [
      { id: 'lead', role: 'lead', leaves: 49, asks: [12, 32], steps: [
        [2, 5, 'read', 'reading', 'ok', { artifact: 'read' }],
        [6, 9, 'bash', 'checking', 'tests-passed', { artifact: 'test' }],
        [10, 11.5, 'eval', 'running', 'ok', oracle('store')],
        [12, 32, 'ask', 'blocked', 'ok'],
        [33, 34.5, 'eval', 'running', 'ok', oracle('recall')],
        [36, 43, 'bash', 'running', 'ok', { artifact: 'deploy' }],
        [43.5, 45, 'eval', 'running', 'ok', oracle('store')],
      ] },
    ],
    notes: [
      [12, 'lead', said('The node calls interrupt(). The question and the state are saved as a checkpoint, and the graph returns to its caller. Nothing has to keep running.')],
      [32, 'lead', asked('Someone says yes two hours later, on another server. What does the node that asked do?',
        ['It goes on after interrupt(), with its variables as they were', 'It runs again from its first line, and interrupt() returns the answer', 'The graph starts over from its first node'], 1,
        'A checkpoint holds the state of the graph, not the variables of a running function. Whatever comes before interrupt() in that node happens twice, so it should be safe to repeat.')],
      [43, 'lead', said('The deployment comes after interrupt(), so it happens once, and only after a yes.')],
    ],
  },
  {
    id: 'memory',
    title: 'Finding a note by its meaning',
    summary: 'One agent saves what it learned. Later, another finds it with different words, through Oracle AI Vector Search.',
    tags: ['OracleStore', 'vector search', 'memory'],
    cast: [
      { id: 'writer', role: 'lead', leaves: 19, steps: [
        [2, 7, 'read', 'reading', 'ok', { artifact: 'read' }],
        [8, 10, 'eval', 'running', 'ok', oracle('embed')],
        [10.5, 12.5, 'eval', 'running', 'ok', oracle('store')],
      ] },
      { id: 'reader', role: 'lead', arrives: 21, leaves: 45, steps: [
        [24, 26, 'eval', 'running', 'ok', oracle('embed')],
        [26.5, 29, 'eval', 'running', 'ok', oracle('query')],
        [33, 40, 'write', 'editing', 'ok', { artifact: 'create' }],
      ] },
    ],
    notes: [
      [10, 'writer', said('The note says “We ship on Thursdays”. OracleStore turns it into a vector and keeps both in one table.')],
      [26, 'reader', asked('This agent looks for “release day”. No word of that is in the note. Why can it be found?',
        ['The table has a full-text index', 'Someone tagged the note', 'The two vectors lie close together'], 2,
        'An embedding model places texts with a similar meaning near each other. Oracle orders the notes by the distance between the vectors, not by shared words.')],
      [29, 'reader', said('The search is limited to a namespace, such as a team or a user. Notes outside it are never compared.')],
    ],
  },
  {
    id: 'compression',
    title: 'A long result and a short answer',
    summary: 'A tool returns far more than the agent needs. Oracle ranks the passages, and the agent reads the best ones first.',
    tags: ['reranking', 'tokens', 'Oracle Vector Agent'],
    cast: [
      { id: 'lead', role: 'lead', leaves: 43, steps: [
        [2, 8, 'bash', 'running', 'ok', { artifact: 'job' }],
        [9, 12, 'eval', 'running', 'ok', oracle('embed', 'vector')],
        [12.5, 15, 'eval', 'running', 'ok', oracle('rerank', 'vector')],
        [22, 28, 'edit', 'editing', 'ok', { artifact: 'edit' }],
        [30, 36, 'bash', 'checking', 'tests-passed', { artifact: 'test' }],
      ] },
    ],
    notes: [
      [9, 'lead', said('The command printed a long log. Before the agent sees it, it is split into passages, and each of them is compared with what the agent is looking for.')],
      [15, 'lead', asked('Only the best passages reach the agent. What happens to the rest of the log?',
        ['It is thrown away', 'It is saved, and the agent gets a link to it', 'It is summed up by another model'], 1,
        'The agent can open the original whenever the passages are not enough. If shaping or saving fails, it gets the full result instead.')],
      [22, 'lead', said('The log would have been sent again with every later request of this task. A shorter result saves its tokens each time.')],
    ],
  },
  {
    id: 'collaboration',
    title: 'One finding, used by the whole crew',
    summary: 'A scout saves a finding in a shared namespace. Two others read it instead of searching again.',
    tags: ['OracleStore', 'teams', 'shared memory'],
    cast: [
      { id: 'lead', role: 'lead', leaves: 54, steps: [
        [2, 4, 'task', 'delegating', 'ok', { cue: 'delegate' }],
        [5, 22, 'wait', 'waiting', 'ok'],
        [23, 25, 'task', 'delegating', 'ok', { cue: 'delegate' }],
        [26, 46, 'wait', 'waiting', 'ok'],
        [48, 51, 'read', 'reading', 'ok', { artifact: 'review' }],
      ] },
      { id: 'scout', role: 'scout', parent: 'lead', arrives: 4, leaves: 21, steps: [
        [7, 15, 'web_search', 'searching', 'ok', { artifact: 'research' }],
        [16, 18, 'eval', 'running', 'ok', oracle('store')],
      ] },
      { id: 'code', role: 'coder', parent: 'lead', arrives: 25, leaves: 46, steps: [
        [28, 30, 'eval', 'running', 'ok', oracle('query')],
        [32, 42, 'edit', 'editing', 'ok', { artifact: 'edit' }],
      ] },
      { id: 'check', role: 'reviewer', parent: 'lead', arrives: 26, leaves: 45, steps: [
        [29, 31, 'eval', 'running', 'ok', oracle('query')],
        [33, 41, 'read', 'reading', 'ok', { artifact: 'read' }],
      ] },
    ],
    notes: [
      [18, 'scout', said('The finding is saved with its source, so that others can judge whether it still holds.')],
      [30, 'code', asked('Every worker has a thread of its own. Why can the coder read what the scout has saved?',
        ['The store is shared between threads', 'The coder has loaded the checkpoint of the scout', 'The lead has copied it into the prompt'], 0,
        'A checkpoint belongs to one thread. The store is separate from all of them: whoever may use its namespace can read it.')],
      [42, 'code', said('The search was done once. Its result stays in the database after the crew has gone home.')],
    ],
  },
];

function snapshot({ id, role, parent = null, steps, arrives = 0, leaves, ends = 'finished', asks }, now) {
  if (now < arrives || now > leaves + 14) return;
  const ms = (seconds) => Math.round(seconds * 1000),
    worker = { id, project: 'lesson', parent, role, state: 'thinking', at: ms(arrives), events: [] };
  const reads = [];
  for (const [n, [from, to, tool, state, outcome, extra]] of steps.entries()) {
    if (from > now) break;
    const { oracle, artifact, cue } = extra ?? {},
      open = to > now;
    worker.events.push({ at: ms(from), tool, state, outcome: tool === 'ask' ? 'input' : 'start', ...(cue === 'delegate' && !open && { cue }) });
    if (oracle) reads.push({ id: n, ...oracle, phase: open ? 'running' : 'success', startedAt: ms(from), at: ms(open ? from : to) });
    if (open) {
      Object.assign(worker, { state, tool, at: ms(from), openTools: [{ tool, at: ms(from) }] });
      break;
    }
    worker.events.push({ at: ms(to), tool, state, outcome, artifact, ...(cue && cue !== 'delegate' && { cue }), durationMs: ms(to - from) });
    Object.assign(worker, { at: ms(to), state: outcome === 'failed' ? 'error' : 'thinking' });
    if (outcome === 'tests-passed') worker.report = { at: ms(to), outcome: 'passed' };
  }
  if (now >= leaves) {
    Object.assign(worker, { state: ends, at: ms(leaves), tool: '', openTools: undefined });
    worker.events.push({ at: ms(leaves), state: ends, outcome: ends });
  }
  if (asks && now >= asks[0] && now < asks[1]) Object.assign(worker, { approval: true, approvalAt: ms(asks[0]) });
  if (reads.length) worker.oracle = reads.slice(-4);
  return worker;
}
function record({ cast, notes, ...about }) {
  const moments = new Set([0]);
  for (const { steps, arrives, leaves } of cast) {
    for (const [from, to] of steps) moments.add(from).add(to);
    if (arrives) moments.add(arrives);
    moments.add(leaves).add(leaves + 4);
  }
  const frames = [...moments].sort((a, b) => a - b).map((now) => ({
    at: Math.round(now * 1000),
    workers: cast.map((person) => snapshot(person, now)).filter(Boolean),
  }));
  return makeCartridge(frames, {
    ...about, mode: 'educational', scripted: true,
    notes: notes.map(([at, worker, note]) => ({ at: Math.round(at * 1000), worker, ...note })),
  });
}
export const shelf = lessons.map(({ id, title, summary }) => ({ id, title, summary }));
export const lesson = (id) => record(lessons.find((one) => one.id === id));
