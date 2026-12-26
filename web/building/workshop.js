// The evidence factory: a folder for every turn, with what was recorded and what was not.
import { button, elapsed, h, reconcile, setText } from '../panels/attention.js';
import { deliverables, entry } from './evidence.js';

const stamps = {
  passed: 'Last tests passed',
  stale: 'Edited since tests',
  failed: 'Last tests failed',
  missing: 'No tests recorded',
  none: 'No file changes',
};
const states = { open: 'Open', finished: 'Turn finished', stopped: 'Turn stopped' };
const marks = { done: 'Done', active: 'In progress', pending: 'Open' };
const page = 12, lines = 60;
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 });
const digits = new Intl.NumberFormat('en-US');
const clock = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function mount(root, { select }) {
  const heading = h('h3', '', 'Folders'), status = h('p'), shelf = h('ol', 'cases');
  heading.tabIndex = -1;
  const project = h('select'), only = h('input');
  project.append(new Option('All projects', ''));
  only.type = 'checkbox';
  const more = button('Show older folders', '', () => {
    limit += page;
    paint();
  });
  const room = h('div', 'coordination',
    h('p', '', 'Each folder holds one turn of a lead and the teammates who began during it. Whoever began later has a folder of their own. Stamps repeat what the records show. They don’t vouch for the work.'),
    h('div', 'case-tools', h('label', '', 'Project ', project), h('label', '', only, ' Only folders with gaps')),
    heading, status, shelf, more,
    h('p', 'fine', 'Files changed by shell commands are often not recorded. A passing run covers only what that command tested. A gap means that no record was found, not that the work was skipped.'));
  root.append(room);
  let view, limit = page, seen = [], made;
  project.onchange = only.onchange = () => {
    limit = page;
    paint();
  };
  const name = (id) => view.workers.find((w) => w.id === id)?.name ?? 'Someone who left';

  function create(folder) {
    const body = h('div', 'case-body');
    const details = h('details', '', h('summary', '', h('strong'), h('span', 'case-goal'), h('span', 'case-stamp'), h('span', 'case-gaps'), h('span', 'case-spend'), h('time')), body);
    details.ontoggle = () => {
      if (details.open) fill(body, folders().get(node.dataset.key));
    };
    const node = h('li', 'case', details);
    node.dataset.case = '';
    return node;
  }
  const folders = () => new Map(seen.map((f) => [f.id, f]));
  function paintCase(node, f) {
    const [summary, body] = node.firstChild.children, [title, goal, stamp, gaps, spend, time] = summary.children;
    node.dataset.project = f.project;
    node.dataset.evidence = f.evidence;
    setText(title, name(f.lead) === f.project ? f.project : `${name(f.lead)} · ${f.project}`);
    setText(goal, f.objective ? f.objective.map((item) => item.text).join(' · ') : 'Objective not recorded');
    setText(stamp, f.evidence === 'missing' && f.tests.length ? 'Tests ran elsewhere' : stamps[f.evidence]);
    setText(gaps, f.gaps.length ? count(f.gaps.length, 'gap') : 'No gaps found');
    spend.dataset.spend = f.cost ?? '';
    setText(spend, f.cost === undefined ? 'Cost not reported' : `${f.spend.priced < f.spend.reports ? '≥' : ''}${usd.format(f.cost)} reported`);
    setText(time, `${states[f.state]} · ${clock.format(f.from)} · ${elapsed(f.to - f.from)}`);
    if (node.firstChild.open) fill(body, f);
  }

  // Redrawn only when the folder itself changed, so reading and focus are left alone.
  function fill(body, f) {
    if (!f) return;
    const sign = JSON.stringify([f.to, f.events.length, f.gaps, f.objective, f.files.map((x) => x.name), f.team.map((t) => name(t.id))]);
    if (body.dataset.sign === sign) return;
    body.dataset.sign = sign;
    const focused = body.contains(document.activeElement) ? document.activeElement.dataset.worker : undefined;
    const section = (title, ...children) => h('section', '', h('h4', '', title), ...children);
    const list = (tag, rows) => h(tag, '', ...rows.map((row) => h('li', '', ...[row].flat())));
    const person = (id) => {
      const link = button(name(id), '', () => select(id));
      link.dataset.worker = id;
      link.disabled = !view.workers.some((w) => w.id === id);
      return link;
    };
    const time = (at) => h('time', '', clock.format(at));
    const facts = h('dl', 'case-facts', ...[
      ['Tests', f.tests.length ? `${count(f.tests.filter((t) => t.passed).length, 'pass', 'passes')}, ${count(f.tests.filter((t) => !t.passed).length, 'failure')}` : 'None recorded'],
      ['Edits after tests began', f.evidence === 'missing' || f.evidence === 'failed' ? 'Not established' : String(f.late)],
      ['Review', f.reviews.length ? `${name(f.reviews.at(-1).worker)}, ${clock.format(f.reviews.at(-1).at)}` : 'None recorded'],
      ['Delivery', f.delivered.length ? [...new Set(f.delivered.map((e) => entry(e, name)))].join(', ') : 'None recorded'],
    ].map(([term, text]) => h('div', '', h('dt', '', term), h('dd', '', text))));
    const told = f.events.map((e) => [e, entry(e, name)]).filter(([, text]) => text), cut = told.length - lines;
    const usage = f.usage.length ? h('table', '', h('thead', '', h('tr', '', ...['Agent', 'Input', 'Output', 'Cost'].map((text) => h('th', '', text)))),
      h('tbody', '', ...f.usage.map((u) => h('tr', '', ...[name(u.id), digits.format(u.input), digits.format(u.output),
        u.priced ? `${u.priced < u.reports ? '≥' : ''}${usd.format(u.cost)}` : '—'].map((text) => h('td', '', text)))))) : h('p', '', 'None reported.');
    body.replaceChildren(
      h('div', 'crew-links', person(f.lead)),
      ...(f.gaps.length ? [section('Missing or out of date', list('ul', f.gaps))] : [h('p', '', 'Tests, review and delivery are all recorded, and no recorded edit came after them.')]),
      ...(f.objective ? [section('Last recorded checklist', list('ul', f.objective.map((item) => `${marks[item.status]}: ${item.text}`)))] : []),
      facts,
      section(`Files · ${f.files.length}`, f.files.length ? list('ul', f.files.map((x) => `${x.name ?? 'Name not recorded'} · ${count(x.edits, 'edit')} by ${[...x.by].map(name).join(', ')}`)) : h('p', '', f.unnamed ? 'No file was recorded for these edits.' : 'No changes recorded.')),
      section(`Handoffs · ${f.team.length}`, f.team.length ? list('ul', f.team.map((t) => [person(t.id), h('span', '', `${clock.format(t.from)} · ${t.outcome === 'finished' ? 'finished' : t.outcome === 'stopped' ? 'stopped' : 'no end recorded'}`)])) : h('p', '', 'No teammate worked in this turn.'),
        ...(f.mail ? [h('p', '', `${count(f.mail, 'message')} sent. Contents are not kept here.`)] : [])),
      section(view.replay ? 'Reported usage · each session’s running total' : 'Reported usage', usage),
      section('Chronology', ...(cut > 0 ? [h('p', '', `${count(cut, 'earlier entry', 'earlier entries')} left out.`)] : []),
        list('ol', told.slice(-lines).map(([e, text]) => [time(e.at), h('span', '', `${name(e.worker)} · ${text}`)]))));
    if (focused) ([...body.querySelectorAll('button')].find((b) => b.dataset.worker === focused && !b.disabled) ?? heading).focus({ preventScroll: true });
  }

  function paint() {
    const { folders: all, empty } = made, labels = [...new Set(all.map((f) => f.project))].sort();
    if (labels.join('\n') !== project.dataset.labels) {
      const chosen = project.value;
      project.dataset.labels = labels.join('\n');
      project.replaceChildren(new Option('All projects', ''), ...labels.map((label) => new Option(label, label)));
      project.value = labels.includes(chosen) ? chosen : '';
    }
    const wanted = all.filter((f) => (!project.value || f.project === project.value) && (!only.checked || f.gaps.length));
    seen = wanted.slice(0, limit);
    more.hidden = wanted.length <= limit;
    setText(status, !view.events?.length ? (view.online || view.demo || view.replay ? 'No journal entries are available here yet.' : 'The watcher is offline.')
      : [wanted.length ? `${seen.length} of ${count(wanted.length, 'folder')}` : 'No folder matches', empty && `${count(empty, 'turn')} without tool results left out`,
        view.partial && 'The journal is incomplete', view.demo && 'Illustrative demo records'].filter(Boolean).join(' · '));
    reconcile(shelf, seen.map((f) => Object.assign(f, { key: f.id })), create, paintCase, heading);
  }
  let last;
  // What a folder takes from the crew: names, team links, checklists and file names.
  const roster = ({ workers }) => JSON.stringify(workers.map((w) => [w.id, w.name, w.parent, w.checklist?.at, w.edits?.at(-1)?.at]));
  return {
    update(next) {
      view = next;
      // The clock alone changes nothing in a folder.
      const facts = [next.events, roster(next), next.partial, next.online, next.replay];
      if (last?.every((fact, i) => fact === facts[i])) return;
      last = facts;
      made = deliverables({ ...next, events: next.events ?? [] });
      paint();
    },
    destroy() {
      room.remove();
    },
  };
}
