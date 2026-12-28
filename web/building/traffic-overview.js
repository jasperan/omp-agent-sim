import { make } from './ledger-dom.js';
import { groupsOf, measures } from './traffic.js';
import { elapsed, number, time } from './traffic-detail.js';

const short = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
export const compact = n => n >= 100000 ? short.format(n) : number(n);
const calendar = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
export const date = at => calendar.format(at);
export const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();

// A mirrored strip: starts above, completed successes and failures below.
// A call already running when the window opens isn't a new start in that window.
function volume(rows, since, now) {
  const n = 36, out = Array(n).fill(0), back = Array(n).fill(0), failed = Array(n).fill(0);
  let first = since, last = now;
  if (!Number.isFinite(since)) {
    first = Infinity;
    last = -Infinity;
    for (const { op } of rows) {
      first = Math.min(first, op.startedAt ?? op.at);
      last = Math.max(last, op.phase === 'running' ? now : op.at);
    }
  }
  const span = Math.max(1, last - first), bin = at => Math.min(n - 1, Math.floor(n * (at - first) / span));
  for (const { op } of rows) {
    if (op.phase === 'refused') continue;
    const start = op.startedAt ?? op.at;
    if (start >= first) out[bin(start)]++;
    if (op.phase === 'success') back[bin(op.at)]++;
    if (op.phase === 'failed') failed[bin(op.at)]++;
  }
  const peak = Math.max(...out, ...back.map((v, i) => v + failed[i]), 1);
  const bar = (value, errors = 0) => {
    const node = make('i');
    node.style.height = `${Math.ceil((value + errors) / peak * 100)}%`;
    if (errors) {
      const marker = make('i');
      marker.style.height = `${100 * errors / (value + errors)}%`;
      node.append(marker);
    }
    return node;
  };
  const title = rows.length ? `${new Date(first).toLocaleString()} – ${new Date(last).toLocaleString()} · peak ${peak} per bin` : 'No activity';
  const format = sameDay(first, last) ? time : date;
  const chart = make('div', { className: 'trace-volume', title, role: 'img', aria: { label: `Starts above, successes and failures below. ${title}` } },
    make('div', {}, ...out.map(v => bar(v))), make('div', {}, ...back.map((v, i) => bar(v, failed[i]))),
    make('small', {}, rows.length ? `${format(first)} – ${format(last)}` : 'No activity'));
  if (rows.length) chart.onpointermove = e => {
    const rect = chart.firstChild.getBoundingClientRect();
    const i = Math.max(0, Math.min(n - 1, Math.floor(n * (e.clientX - rect.left) / rect.width)));
    const at = first + i * span / n;
    chart.title = `${date(at)} ${time(at)} · ${out[i]} started · ${back[i]} succeeded · ${failed[i]} failed`;
  };
  return chart;
}

export function metrics(rows, since, now) {
  const m = measures(rows), sent = rows.length - m.refused;
  let returned = 0, reads = 0;
  for (const { saving } of rows) if (saving?.count) {
    returned += saving.returned;
    reads += saving.count;
  }
  const net = m.saved - returned;
  const savingsNote = reads ? `${compact(net)} net` : `${m.measured} measured`;
  const stat = (title, value, note, color, exact = value) => make('div', { className: color, title: `${title}: ${exact} · ${note}` },
    make('span', {}, title), make('b', {}, value), make('small', {}, note));
  return [volume(rows, since, now), stat('Requests', number(sent), `${m.running} running`, 'sent'),
    stat('Succeeded', number(m.success), `${m.refused} not sent`, 'received'),
    stat('Failed', number(m.failed), `${sent - m.running - m.success - m.failed} unconfirmed`, m.failed ? 'failed' : ''),
    stat('Median time', elapsed(m.median), `${m.timed} timed`, ''),
    stat('Gross saved', m.measured ? compact(m.saved) : '—', savingsNote, net < 0 ? 'failed' : 'saved', m.measured ? number(m.saved) : '—')];
}

export function operations(rows, drill) {
  const labels = ['Source · operation', 'Calls', 'Running', 'Failed', 'Failure rate', 'Median', 'P95', 'Slowest', 'Gross saved'];
  const body = make('tbody');
  for (const g of groupsOf(rows)) {
    const settled = g.success + g.failed;
    const action = make('button', { type: 'button', onclick: () => drill(g.name), data: { key: g.name } }, g.name);
    const values = [g.count - g.refused, g.running, g.failed, settled ? `${Number((100 * g.failed / settled).toFixed(1))}%` : '—',
      elapsed(g.median), elapsed(g.p95), elapsed(g.slowest), g.measured ? number(g.saved) : '—'];
    body.append(make('tr', {}, make('th', { scope: 'row' }, action),
      ...values.map((v, i) => make('td', { data: { label: labels[i + 1] }, className: i === 2 && g.failed ? 'failed' : '' }, v))));
  }
  return make('table', {}, make('caption', {}, 'Select an operation to inspect its calls. Failure rates use confirmed outcomes. Times use completed, timed calls only.'),
    make('thead', {}, make('tr', {}, ...labels.map(l => make('th', { scope: 'col' }, l)))), body);
}
