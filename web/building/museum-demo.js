// An invented past for the demo's four projects, so the museum has something to show.
// It is told relative to the demo's own date and never touches the real collection.
import { dayLength, dayOf, emptyState, startOf } from './museum-model.js';
import { hash } from '../crew/profiles.js';

const names = {
  'night-mail': ['Hazel', 'Robin', 'Theo', 'Iris', 'Bruno', 'Pearl'],
  'field-notes': ['Wren', 'Olive', 'Basil', 'Juno'],
  'tide-tables': ['Marina'],
  'paper-lantern': ['Kenji'],
};
// Days before today, title, note. Without a title the deployment is still in its crate.
const openings = {
  'night-mail': [
    [41, 'First delivery', 'Letters now reach the harbor before the last train leaves.'],
    [24, 'The coast route', 'A second line along the cliffs, with a stop at the lighthouse.'],
    [9, 'Stamp book', 'Every parcel carries its own stamp, and lost ones can be traced.'],
    [3],
  ],
  'field-notes': [[30, 'Pocket edition', 'The journal opens without a signal and catches up later.'], [6]],
  'tide-tables': [[16, 'Spring tides', 'High and low water for forty harbors.']],
};
// How many days back each project goes, and which days of the week it rests.
const calendar = { 'night-mail': [46, 5], 'field-notes': [34, 3], 'tide-tables': [19, 2], 'paper-lantern': [4, 2] };

export function demoState(now) {
  const state = emptyState(), today = startOf(dayOf(now));
  const key = (name) => hash(`demo-regular:${name}`).toString(36);
  for (const [project, crew] of Object.entries(names)) {
    for (const [i, name] of crew.entries()) state.people[key(name)] = { name, role: !i ? 'lead' : 'coder' };
    const [length, rest] = calendar[project], days = (state.days[project] = {});
    for (let ago = length; ago > 0; ago--) {
      if (ago % 7 === rest) continue;
      const n = hash(`${project}${ago}`), row = { work: 14 + (n % 40) };
      if (n % 3) row.commits = 1 + (n % 4);
      if (n % 5) row.passes = 1 + ((n >>> 4) % 3);
      if (n % 9 === 0) row.pulls = 1;
      if (n % 8 === 0) row.reviews = 1;
      if (n % 4 === 0) row.errors = 1 + (n % 3);
      row.by = crew.filter((_, i) => !i || (n >>> i) % 2).map(key);
      days[dayOf(today - ago * dayLength)] = row;
    }
    for (const [ago, title, notes] of openings[project] ?? []) {
      const at = today - ago * dayLength + 15 * 3_600_000, id = `demo-${project}-${ago}`;
      state.deployments.push({ id, project, scope: project, at, last: at, n: 1 + (ago % 2), by: [key(crew[0])], reel: '' });
      if (title) state.releases.push({ id: `${id}-release`, project, title, at, notes, link: '', video: '', deployment: id, reel: '' });
    }
  }
  for (const [project, ago, n, hours] of [['night-mail', 26, 3, 2], ['field-notes', 12, 2, 5], ['night-mail', 2, 4, 1]]) {
    const at = today - ago * dayLength + 11 * 3_600_000, row = state.days[project][dayOf(at)] ??= {};
    state.incidents.push({ id: `demo-incident-${ago}`, project, scope: project, at, last: at + hours * 1_800_000, n, end: at + hours * 3_600_000 });
    row.failed = n;
    row.passes = Math.max(1, row.passes ?? 0);
  }
  state.awards.push({ id: 'demo-award', title: 'Neatest handwriting', at: today - 8 * dayLength, project: 'field-notes', reason: 'For notes that the night shift could read by lamplight.' });
  return state;
}
