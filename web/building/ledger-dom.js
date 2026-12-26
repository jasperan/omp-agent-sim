// Small DOM helpers the treasury and the laboratory share. Text only, never markup.
import { midnight } from './economy.js';

export function make(tag, props = {}, ...children) {
  const { data, aria, role, ...rest } = props, node = Object.assign(document.createElement(tag), rest);
  if (role) node.setAttribute('role', role);
  for (const key in data) node.dataset[key] = data[key];
  for (const key in aria) node.setAttribute(`aria-${key}`, aria[key]);
  node.append(...children.filter((child) => child !== undefined && child !== ''));
  return node;
}
// Replaces what `place` holds. Whoever is on a control with a data-key stays on it.
export function refill(place, ...children) {
  const key = place.contains(document.activeElement) ? document.activeElement.dataset.key : undefined;
  place.replaceChildren(...children.filter((child) => child !== undefined && child !== ''));
  if (key !== undefined) [...place.querySelectorAll('[data-key]')].find((node) => node.dataset.key === key)?.focus();
}
// `columns` are [heading, numeric, explanation]. The first cell of a row is its heading.
export function table(caption, columns, rows) {
  const head = make('tr', {}, ...columns.map(([label, numeric, title = '']) => make('th', { scope: 'col', className: numeric ? 'n' : '', title }, label)));
  const body = rows.map((cells) => make('tr', {}, ...cells.map((cell, i) => {
    const node = make(i ? 'td' : 'th', { className: columns[i][1] ? 'n' : '' }, cell);
    if (!i) node.scope = 'row';
    return node;
  })));
  return make('table', {}, make('caption', {}, caption), make('thead', {}, head), make('tbody', {}, ...body));
}
export const figures = (entries) => make('dl', { className: 'eco-figures' }, ...entries.filter(Boolean).map(([label, value, note]) =>
  make('div', {}, make('dt', {}, label), make('dd', {}, value), note && make('p', {}, note))));
export function field(label, control) {
  return make('label', {}, make('span', {}, label), control);
}
export function options(select, entries, value = select.value) {
  select.replaceChildren(...entries.map(([id, label]) => make('option', { value: id }, label)));
  select.value = value;
  if (select.selectedIndex < 0 && entries.length) select.selectedIndex = 0;
}
// A row of buttons of which one is pressed.
export function choice(label, entries, value, choose) {
  const node = make('div', { className: 'eco-choice', role: 'group', aria: { label } });
  for (const [id, text] of entries) node.append(make('button', { type: 'button', aria: { pressed: id === value }, onclick() {
    for (const other of node.children) other.setAttribute('aria-pressed', other === this);
    choose(id);
  } }, text));
  return node;
}
export function stylesheet() {
  return make('link', { rel: 'stylesheet', href: new URL('../styles/economy.css', import.meta.url).href });
}
const clock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }),
  dated = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
export const when = (at, now) => (new Date(at).toDateString() === new Date(now).toDateString() ? clock : dated).format(at);
export const nameOf = (view, id) => view.workers.find((w) => w.id === id)?.name;
// Changes only when a table could read differently.
export const roster = (view) => view.workers.map((w) => `${w.id}\0${w.name}`).join('\n');

// A shared viewer gets no journal, which is not the same as an empty one.
export const away = (view) => !view.demo && !view.replay && !view.local;
// The notice above the figures says what they are based on.
export function basis(view) {
  if (view.demo) return 'Demo. Every figure here is illustrative, not a measurement.';
  if (view.replay) return 'Replay. Only what this recording holds is counted. Many recordings carry no costs.';
  if (away(view)) return 'Costs and usage stay on the computer that runs After Hours. Open the office there to see them.';
  if (view.partial) return 'The journal is incomplete, so totals are lower bounds.';
  return '';
}
const day = 86_400_000;
export const periods = [['day', 'Today'], ['week', '7 days'], ['all', 'Everything kept']];
export function periodStart(period, now) {
  const start = midnight(now);
  return period === 'day' ? start : period === 'week' ? midnight(start - 6 * day + day / 2) : 0;
}
