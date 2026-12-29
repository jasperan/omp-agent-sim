import { make } from './ledger-dom.js';
import { categoryName } from '../categories.js';
import { elapsedMs, states, reasons } from './traffic.js';

const clock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
export const time = at => clock.format(at);
export const number = n => Number.isFinite(n) ? n.toLocaleString('en-US') : '—';
export const elapsed = ms => !Number.isFinite(ms) ? '—' : ms < 1000 ? `${number(ms)} ms`
  : ms < 59995 ? `${(ms / 1000).toFixed(2)} s` : ms < 3600000 ? `${Math.floor((ms + 5) / 60000)}m ${Math.floor((ms + 5) % 60000 / 1000)}s`
  : `${Math.floor(ms / 3600000)}h ${Math.floor(ms % 3600000 / 60000)}m`;
const label = (name, value) => make('div', {}, make('dt', {}, name), make('dd', {}, value));
const request = {
  statements: 'Statements', sqlChars: 'SQL characters', originalChars: 'Original characters', queryChars: 'Search characters',
  sent: 'Activity records', agents: 'Agents', offset: 'Offset', limit: 'Result limit', evidence: 'Evidence items', files: 'Files', tags: 'Tags',
  requestBytes: 'Bridge request (B)', queuedMs: 'Queue (ms)', attempt: 'Attempt',
};
const response = {
  rows: 'Rows', responseChars: 'Tool result characters', deliveredChars: 'Delivered characters', returned: 'Items returned', matched: 'Matches',
  topScore: 'Top similarity', stored: 'Stored', duplicates: 'Duplicates', rejected: 'Rejected', purged: 'Purged',
  originals: 'Originals', sessionInputTokens: 'Session tool tokens', sessionSavedTokens: 'Session tokens saved',
  steps: 'Steps', checkpoints: 'Checkpoints', masked: 'Masked', responseBytes: 'Bridge reply (B)',
};
const facts = (op, fields) => Object.entries(fields).filter(([key]) => Number.isFinite(op[key])).map(([key, title]) => label(title, number(op[key])));
const activity = { failures: 'Failed actions', inputTokens: 'Tool input tokens', outputTokens: 'Tool output tokens' };
const recording = { frames: 'Frames', notes: 'Notes' };
const purpose = {
  embed: 'Turn text into a vector', rerank: 'Rank candidate results by relevance', recall: 'Retrieve saved context', store: 'Store a result',
  execute: 'Execute a driver statement', query: 'Read through the driver', shape: 'Shorten a tool result',
};
function tokens(saving) {
  const { input, output, saved, count, returned, net } = saving;
  const share = input ? saved / input : undefined;
  const strip = make('div', { className: 'trace-split', aria: { hidden: true } }, make('span'));
  if (input) strip.firstChild.style.width = `${100 * (1 - share)}%`;
  return make('div', { className: 'trace-saving' },
    make('strong', {}, `~${number(saved)} tokens saved`),
    input ? make('span', {}, `${(share * 100).toFixed(1)}%`) : undefined,
    input ? strip : undefined,
    input ? make('p', {}, `${number(input)} original → ${number(output)} delivered`) : undefined,
    count ? make('p', {}, `${count} read-back${count === 1 ? '' : 's'} · ${number(returned)} tokens · ${number(net)} net`) : undefined);
}
function leg(heading, at, lines, note) {
  return make('section', {}, make('h4', {}, heading, make('time', {}, at === undefined ? '' : time(at))),
    lines.length ? make('dl', {}, ...lines) : undefined, note ? make('p', {}, note) : undefined);
}
export function inspect(row, now) {
  const { op, origin, project, via, detail, features, ms, saving } = row;
  const running = op.phase === 'running', shaped = op.action === 'shape';
  const out = [label('Via', via)];
  if (categoryName(op.category)) out.push(label('Input category', categoryName(op.category)));
  if (op.access) out.push(label('Access', op.access));
  if (op.filter) out.push(label('Filter', op.filter));
  if (features.length) out.push(label('Query shape', features.join(' · ')));
  else if (op.client === 'plugin' && !shaped) out.push(label('Operation', purpose[op.action]));
  out.push(...facts(op, request));
  const back = facts(op, response);
  if (op.path === 'reports') (op.action === 'append' ? out : back).push(...facts(op, activity));
  if (op.path === 'vault') (op.action === 'saveCartridge' ? out : back).push(...facts(op, recording));
  if (op.errorCode) back.unshift(label('Oracle error', op.errorCode));
  if (reasons[op.reason]) back.unshift(label('Reason', reasons[op.reason]));
  if (ms !== undefined) back.unshift(label('Elapsed', elapsed(ms)));
  if (running) back.unshift(label('Elapsed', make('strong', { className: 'trace-timer' }, elapsed(elapsedMs(row, now)))));
  const note = running ? 'Waiting for the outcome.' : op.phase === 'unknown' ? 'No confirmed reply was recorded.'
    : shaped && !saving ? 'No matched delivery. Session totals do not establish savings for this result.'
    : !saving && back.length === Number(ms !== undefined) ? 'Only the outcome was recorded.' : undefined;
  return make('article', { className: 'trace-inspect', data: { phase: op.phase }, aria: { label: 'Selected request' } },
    make('header', {}, make('h3', {}, shaped && op.tool ? `Shorten result · ${op.tool}` : detail),
      make('span', { className: 'trace-state' }, states[op.phase])),
    make('p', { className: 'trace-agent' }, origin, project && project !== origin ? ` / ${project}` : undefined),
    leg(shaped ? '→ Original' : op.phase === 'refused' ? 'Attempt' : '→ Request', running ? op.at : shaped ? undefined : op.startedAt, out),
    leg(running ? '… Pending' : op.phase === 'refused' ? 'Not sent' : op.phase === 'unknown' ? '? Outcome' : op.phase === 'failed' ? '× Failure' : shaped && saving ? '← Delivered' : '← Response',
      running ? undefined : op.deliveredAt ?? op.at, back, note),
    saving ? tokens(saving) : undefined,
    make('footer', {}, make('time', { title: new Date(op.at).toISOString() }, new Date(op.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(new Date(op.at).getFullYear() !== new Date(now).getFullYear() && { year: 'numeric' }) })),
      make('code', {}, op.id)));
}
