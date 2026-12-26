// A plain-text handover of what this page saw a worker do, for whoever takes over. It only
// repeats records, says where each part ends, and never fills a gap with a guess.
import { resultLabel } from '../crew/activity.js';
import { elapsed, kinds, requests } from './attention.js';

const line = (text) => String(text).replace(/\s+/g, ' ').trim();
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const mode = ({ demo, replay, online }) =>
  demo ? 'DEMO. Invented work, not evidence of anything.'
  : replay ? 'REPLAY. A recorded moment, not the current state.'
  : online ? 'LIVE.' : 'OFFLINE. The last state this page received.';

function section(w, view, open, clock) {
  const { now, workers } = view,
    names = new Map(workers.map((other) => [other.id, other.name]));
  const out = [`## ${line(w.name)} · ${line(w.project)}`, `- Session ${w.id} · ${line(w.role)}${w.model ? ` · ${line(w.model)}` : ''}`];
  const add = (label, text) => out.push(`- ${label}: ${line(text)}`);
  if (w.parent) add('Reports to', names.get(w.parent) ?? 'a session no longer here');
  add('State', `${w.state}, recorded ${elapsed(now - w.at)} earlier`);
  for (const r of open)
    if (r.id === w.id)
      add('Open', [kinds[r.kind].text, r.at && `for ${elapsed(now - r.at)}`, r.about].filter(Boolean).join(' · '));
  for (const call of w.openTools ?? [])
    add('In progress', [call.tool, call.intent, call.at && elapsed(now - call.at)].filter(Boolean).join(' · '));
  const awaited = w.waitingFor?.map((id) => names.get(id)).filter(Boolean);
  if (awaited?.length) add('Waiting for', awaited.join(', '));

  if (w.checklist) {
    add('Checklist', `${w.checklist.done} of ${w.checklist.total} reported done at ${clock(w.checklist.at)}`);
    for (const item of w.checklist.items ?? [])
      if (item.text && item.status !== 'done') out.push(`  - ${item.status === 'active' ? 'In progress' : 'Open'}: ${line(item.text)}`);
  }
  const edits = w.edits ?? [];
  if (w.report) {
    const later = edits.filter((e) => e.at > w.report.at).length;
    add('Last test result', `${w.report.outcome} at ${clock(w.report.at)}${later ? ` · ${plural(later, 'change')} recorded after it` : ' · no change recorded after it'}`);
  } else add('Last test result', 'none recorded');
  if (w.usage) add('Reported tokens', `${w.usage.partial ? 'at least ' : ''}${w.usage.input} in, ${w.usage.output} out`);

  const files = new Map();
  for (const { key, name, at } of edits) {
    const file = files.get(key) ?? { name, n: 0, at };
    file.n++;
    file.at = Math.max(file.at, at);
    files.set(key, file);
  }
  out.push('', '### Recorded file changes');
  if (!files.size) out.push('None recorded.');
  for (const { name, n, at } of files.values()) out.push(`- ${line(name ?? 'unnamed file')} · ${plural(n, 'change')}, last at ${clock(at)}`);

  const events = w.events ?? [];
  out.push('', '### Last recorded actions, oldest first');
  if (!events.length) out.push('None recorded.');
  for (const e of events)
    out.push(`- ${clock(e.at)} ${line([e.tool, e.intent, resultLabel(e)].filter(Boolean).join(' · '))}`);

  // The journal reaches further back than the snapshot, where it was loaded.
  const journal = (view.events ?? []).filter((e) => e.worker === w.id);
  if (journal.length) {
    const results = journal.filter((e) => e.kind === 'result'),
      count = (outcome) => results.filter((e) => e.outcome === outcome).length,
      first = journal.reduce((at, e) => Math.min(at, e.at), Infinity),
      costs = journal.filter((e) => Number.isFinite(e.cost));
    out.push('', `### Journal since ${clock(first)}${view.partial ? ' (incomplete)' : ''}`,
      `- ${plural(results.length, 'result')}: ${count('ok')} ok, ${count('tests-passed')} passing test ${count('tests-passed') === 1 ? 'run' : 'runs'}, ${count('failed')} failed`);
    if (costs.length) add('Reported cost', `$${costs.reduce((n, e) => n + e.cost, 0).toFixed(4)}`);
  }
  return out;
}

export function handover(view, ids) {
  const clock = (at) => new Date(at).toLocaleString();
  const people = ids.map((id) => view.workers.find((w) => w.id === id)).filter(Boolean),
    open = requests(view);
  return [
    '# Handover from After Hours',
    `${mode(view)} Copied for ${clock(view.now)}.`,
    'This lists only what the office recorded: at most the last few actions of each agent, not whole sessions. A missing record does not mean it did not happen. Check the work itself before relying on it.',
    ...people.flatMap((w) => ['', ...section(w, view, open, clock)]),
    '',
  ].join('\n');
}
