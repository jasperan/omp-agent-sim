// Coordination trouble that the records themselves show. Nothing here reads
// intent: a shared file is not a conflict, and a repeated command is not a mistake.
import { changed, edited } from './evidence.js';
import { waitGraph } from '../crew/waits.js';

const minute = 60_000;
export const limits = {
  recent: 30 * minute, // Edits, reads and searches older than this are history.
  loop: 15 * minute, // A loop counts as current for this long after its last attempt.
  attempts: 3, // Failures of one command in a row
  repeats: 5, // Successes of one command in a row, only when costly
  cost: 0.5, // Reported USD between the first and last attempt
  tokens: 150_000, // Uncached input plus output in the same span
};
export const kinds = {
  cycle: 'Circular wait',
  bottleneck: 'Bottleneck',
  'stale-read': 'Older read',
  'shared-edit': 'Shared file',
  'duplicate-research': 'Same research',
  'retry-loop': 'Repeated failure',
  'expensive-loop': 'Costly loop',
};
const levels = { high: 0, medium: 1, low: 2 };
const over = new Set(['finished', 'stopped']);
// Calls that are repeated as a matter of course.
const routine = new Set(['wait', 'ask', 'todo', 'task']);
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// Everything that depends on the journal alone. Snapshots reuse it until a new
// list of events arrives.
const studied = new WeakMap();
function study(events) {
  let found = studied.get(events);
  if (found) return found;
  const touches = [], searches = new Map(), runs = [], desks = new Map();
  for (const e of [...events].sort((a, b) => a.at - b.at)) {
    let desk = desks.get(e.worker);
    if (!desk) desks.set(e.worker, (desk = { cost: 0, priced: false, tokens: 0, edits: 0, runs: new Map() }));
    if (e.kind === 'usage') {
      if (Number.isFinite(e.cost)) {
        desk.cost += e.cost;
        desk.priced = true;
      }
      desk.tokens += Math.max(0, (e.input ?? 0) - (e.cache ?? 0)) + (e.output ?? 0);
      continue;
    }
    // A new turn is a new attempt, whatever came before it.
    if (e.kind === 'finish') desk.runs.clear();
    if (e.kind !== 'result') continue;
    if (edited(e)) desk.edits++;
    for (const file of e.files ?? []) touches.push({ at: e.at, id: e.worker, file, edit: changed(e) });
    if (!e.key || routine.has(e.tool)) continue;
    if (e.artifact === 'research') {
      if (!searches.has(e.key)) searches.set(e.key, []);
      searches.get(e.key).push({ at: e.at, id: e.worker });
      continue;
    }
    if (e.outcome === 'unknown') continue;
    const failed = e.outcome === 'failed';
    let run = desk.runs.get(e.key);
    if (run?.failed !== failed) {
      const { cost, tokens, edits } = desk;
      run = { id: e.worker, key: e.key, tool: e.tool, test: e.artifact === 'test', failed, attempts: [], before: { cost, tokens, edits } };
      desk.runs.set(e.key, run);
    }
    run.attempts.push(e.at);
    run.edits = desk.edits - run.before.edits;
    run.tokens = desk.tokens - run.before.tokens;
    run.cost = desk.priced ? desk.cost - run.before.cost : undefined;
  }
  for (const desk of desks.values()) runs.push(...desk.runs.values());
  found = { touches, searches, runs };
  studied.set(events, found);
  return found;
}

// Reads and edits of each file in order. A worker's own list of edits carries the
// file's name and covers the time before the journal was opened.
function filework({ workers, now }, touches) {
  const files = new Map(), seen = new Set();
  const add = ({ at, id, file, edit }, name) => {
    let entry = files.get(file);
    if (!entry) files.set(file, (entry = { key: file, touches: [] }));
    if (name) entry.name = name;
    const key = `${id}:${file}:${at}:${edit}`;
    if (seen.has(key) || at > now) return;
    seen.add(key);
    entry.touches.push({ at, id, edit });
  };
  for (const w of workers) for (const { at, key, name } of w.edits ?? []) add({ at, id: w.id, file: key, edit: true }, name);
  for (const touch of touches) add(touch);
  for (const { touches } of files.values()) touches.sort((a, b) => a.at - b.at);
  return files.values();
}

const none = [];
export function incidents(view) {
  const { workers, now, online, demo, replay } = view;
  if (!online && !demo && !replay) return [];
  const list = [], known = new Map(workers.map((w) => [w.id, w]));
  const name = (id) => known.get(id)?.name ?? 'Someone who left';
  const names = (ids) => {
    const all = [...ids].map(name);
    return all.length > 3 ? `${all.slice(0, 2).join(', ')} and ${all.length - 2} others`
      : all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0];
  };
  const graph = waitGraph(workers);
  const add = (kind, level, key, ids, rest) =>
    list.push({ key: `${kind}:${key}`, kind, level, ids: [...ids], waiting: 0, evidence: [], ...rest });

  const circular = new Set(graph.cycles.flat());
  for (const circle of graph.cycles) {
    const stuck = new Set(circle.flatMap((id) => [...graph.behind(id).all]));
    for (const id of circle) stuck.delete(id);
    add('cycle', 'high', [...circle].sort().join(), circle, {
      text: `${names(circle)} wait for each other${stuck.size ? `, with ${count(stuck.size, 'agent')} behind them` : ''}`,
      waiting: circle.length + stuck.size,
      next: 'None of these waits can end by itself. Message or stop one of them.',
      evidence: circle.map((id) => ({ id, text: `Waits for ${names([...graph.targets.get(id)])}` })),
    });
  }
  for (const [id, { direct, all }] of graph.held) {
    if (circular.has(id)) continue;
    const w = graph.people.get(id);
    const [reason, next] = w.approval ? ['needs your approval', 'Answer the approval in its session.']
      : w.state === 'blocked' ? ['asked you a question', 'Answer the question in its session.']
      : w.state === 'error' ? ['failed and has not gone on', 'Look at the failure first.']
      : w.state === 'quiet' ? ['has no recent activity', 'Check whether it is still running.']
      : over.has(w.state) ? ['has already ended its turn', 'Check whether its result was delivered.'] : [];
    // Someone who waits in turn only passes the delay on.
    if (!reason && (graph.targets.has(id) || all.size < 2)) continue;
    add('bottleneck', reason ? 'high' : 'medium', id, [id, ...all], {
      text: reason ? `${w.name} ${reason} while ${count(all.size, 'agent waits', 'agents wait')}`
        : `${count(all.size, 'agent')} wait for ${w.name}`,
      at: w.approval ? w.approvalAt : w.at,
      waiting: all.size,
      next: next ?? 'Let it finish before giving it more work.',
      evidence: [...all].map((other) => ({
        id: other,
        text: direct.has(other) ? `Waits for ${w.name}` : `Waits through ${names([...graph.targets.get(other)])}`,
      })),
    });
  }

  const { touches, searches, runs } = study(view.events ?? none);
  const since = now - limits.recent;
  for (const file of filework(view, touches)) {
    const label = file.name ?? 'the same file';
    const last = new Map(); // What each worker last saw of this file
    let stale, latest;
    for (const touch of file.touches) {
      const seen = last.get(touch.id);
      if (touch.edit) {
        const missed = seen && file.touches.findLast((t) => t.edit && t.id !== touch.id && t.at > seen.at && t.at < touch.at);
        if (missed) stale = { seen, missed, touch };
        latest = touch;
      }
      last.set(touch.id, touch);
    }
    const trail = (rows) => rows.map(({ at, id, edit }) => ({ at, id, text: `${edit ? 'Changed' : 'Read'} ${file.name ?? 'the file'}` }));
    if (stale?.touch.at >= since) {
      const { seen, missed, touch } = stale;
      add('stale-read', 'medium', file.key, [touch.id, missed.id], {
        text: `${name(touch.id)} changed ${label} after ${name(missed.id)} did, with no newer read recorded`,
        at: touch.at,
        next: 'Compare the two changes before building on either.',
        evidence: trail([seen, missed, touch]),
      });
      continue;
    }
    if (!(latest?.at >= since)) continue;
    const edits = file.touches.filter((t) => t.edit && t.at >= since), authors = new Set(edits.map((t) => t.id));
    if (authors.size > 1) {
      const turns = edits.filter((t, i) => i && t.id !== edits[i - 1].id).length;
      add('shared-edit', turns > 1 ? 'medium' : 'low', file.key, authors, {
        text: `${names(authors)} ${turns > 1 ? 'keep changing' : 'changed'} ${label}`,
        at: latest.at,
        next: turns > 1 ? 'Agree on one owner for this file.' : 'Check that the later edit kept the earlier one.',
        evidence: trail(edits.slice(-8)),
      });
      continue;
    }
    // Work went on elsewhere from a copy that has since been changed.
    for (const [id, seen] of last) {
      const w = known.get(id);
      if (!w || id === latest.id || seen.at >= latest.at || seen.at < since || w.absent || over.has(w.state) || w.state === 'quiet') continue;
      const later = w.edits?.findLast((e) => e.at > latest.at) ??
        touches.findLast((t) => t.id === id && t.edit && t.at > latest.at);
      if (!later) continue;
      add('stale-read', 'low', `${file.key}:${id}`, [id, latest.id], {
        text: `${name(id)} read ${label} before ${name(latest.id)} changed it, and has edited other files since`,
        at: later.at,
        next: 'Ask for a fresh read if the change matters to that work.',
        evidence: [...trail([seen, latest]), { at: later.at, id, text: `Changed ${later.name ?? 'another file'}` }],
      });
    }
  }
  for (const [key, all] of searches) {
    const rows = all.filter((s) => s.at >= since && s.at <= now), ids = new Set(rows.map((s) => s.id));
    if (ids.size < 2 && rows.length < limits.attempts) continue;
    add('duplicate-research', 'low', key, ids, {
      text: ids.size > 1 ? `${names(ids)} looked up the same thing` : `${names(ids)} looked up the same thing ${rows.length} times`,
      at: rows.at(-1).at,
      next: ids.size > 1 ? 'Have one of them share what was found.' : 'Check whether the earlier answer was lost.',
      evidence: rows.slice(-8).map(({ at, id }) => ({ at, id, text: 'Looked it up' })),
    });
  }
  for (const run of runs) {
    const { id, attempts, edits, cost, tokens, failed } = run, w = known.get(id), last = attempts.at(-1);
    if (!w || w.absent || over.has(w.state) || last > now || now - last > limits.loop) continue;
    const costly = cost >= limits.cost || tokens >= limits.tokens;
    if (failed ? attempts.length < limits.attempts : !costly || edits || attempts.length < limits.repeats) continue;
    const waiting = graph.behind(id).all.size;
    const spent = cost > 0 ? `${usd.format(cost)} reported` : `${tokens.toLocaleString('en-US')} tokens reported`;
    const what = run.test ? 'the same test command' : run.tool === 'bash' ? 'the same command' : `the same ${run.tool || 'tool'} call`;
    add(costly ? 'expensive-loop' : 'retry-loop', costly || !edits ? 'high' : 'medium', `${id}:${run.key}`, [id], {
      text: `${w.name} ran ${what} ${attempts.length} times${failed ? ' and it failed each time' : ''}${costly ? `, ${spent} meanwhile` : ''}${waiting ? `. ${count(waiting, 'agent waits', 'agents wait')} for it` : ''}`,
      at: last,
      waiting,
      next: edits ? 'It changes files between attempts. See whether the failure changes too.' : 'No edit was recorded between attempts. Another try may well end the same way.',
      evidence: attempts.slice(-8).map((at) => ({ at, id, text: failed ? 'Failed' : 'Succeeded' })),
    });
  }
  return list.sort((a, b) => levels[a.level] - levels[b.level] || b.waiting - a.waiting || (b.at ?? now) - (a.at ?? now));
}
