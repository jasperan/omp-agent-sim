// Islands share the same footprint and chair sockets. Swapping whole stations
// rather than dragging arbitrary obstacles preserves the navigable aisles.
const colors = [
  ['#468780', '#427484', '#9bc493', '#7cb7b6'],
  ['#93465c', '#9b5b54', '#f4b783', '#e3b795'],
  ['#55558e', '#496090', '#c4a4ca', '#9bbff4'],
  ['#456247', '#527567', '#b5c482', '#a8cf9d'],
];
import { hash } from '../crew/profiles.js';
import { defaultMonitors, designs, drawDesk, workstation } from './desks.js';
const fabrics = ['Harbour', 'Ember', 'Iris', 'Fern'];
const order = [0, 1, 2, 3, 4, 5];
const stations = designs.map(d => d.name.slice(4));
function restore(value) {
  const valid = Array.isArray(value?.desks) && value.desks.length === 6 && order.every(i => value.desks.includes(i));
  return {
    desks: valid ? [...value.desks] : [...order],
    monitors: defaultMonitors.map((count, i) => {
      const n = value?.monitors?.[i];
      return Number.isInteger(n) && n >= 1 && n <= 3 ? n : count;
    }),
    rugs: colors[value?.rug] ?? colors[0],
  };
}
export function createLayout({ storage, redraw }) {
  const dialog = document.createElement('dialog');
  document.getElementById('office').append(dialog);
  dialog.className = 'logbook layout-book';
  dialog.setAttribute('aria-label', 'Arrange the office');
  const title = document.createElement('h2');
  title.textContent = 'Arrange the office';
  const help = document.createElement('p');
  help.textContent = 'Choose two desks to swap them. Set the number of screens below each desk.';
  const desks = document.createElement('section');
  desks.className = 'islands';
  const palette = document.createElement('section');
  const controls = document.createElement('section');
  const feedback = document.createElement('p');
  feedback.setAttribute('role', 'status');
  dialog.append(title, help, desks, palette, feedback, controls);
  let key, draft, current, picked;
  const office = hash(location.pathname.replace(/[^/]*$/, ''));
  function button(parent, label, action) {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = action;
    parent.append(b);
    return b;
  }
  function render() {
    for (const i of order) {
      const { swap, name, preview, counts } = slots[i];
      const rig = workstation(i, null, draft);
      const label = `${i + 1} · ${stations[rig.style]}`;
      swap.setAttribute('aria-pressed', picked === i);
      swap.setAttribute('aria-label', label);
      name.textContent = stations[rig.style];
      counts.setAttribute('aria-label', `${label} screens`);
      for (const b of counts.children) b.setAttribute('aria-pressed', Number(b.value) === rig.screens.length);
      const g = preview.getContext('2d');
      g.clearRect(0, 0, preview.width, preview.height);
      g.save();
      g.translate(24, 84);
      drawDesk(g, rig);
      g.restore();
    }
    for (const [i, rug] of colors.entries()) palette.children[i].setAttribute('aria-pressed', rug === draft.rugs);
    redraw();
  }
  function exchange(i) {
    if (picked == null) {
      picked = i;
      feedback.textContent = `Move the ${stations[draft.desks[i]]} to…`;
    } else {
      const d = draft.desks;
      [d[i], d[picked]] = [d[picked], d[i]];
      feedback.textContent = picked === i ? 'Selection cleared.' : `Exchanged places ${picked + 1} and ${i + 1}.`;
      picked = null;
    }
    render();
  }
  const slots = order.map(i => {
    const slot = document.createElement('div');
    desks.append(slot);
    const swap = button(slot, '', () => exchange(i));
    const preview = document.createElement('canvas');
    preview.width = 96;
    preview.height = 110;
    preview.setAttribute('aria-hidden', 'true');
    const number = document.createElement('span');
    number.textContent = `${i + 1} · `;
    const name = document.createElement('span');
    swap.append(preview, number, name);
    const counts = document.createElement('div');
    counts.setAttribute('role', 'group');
    slot.append(counts);
    for (const n of [1, 2, 3]) {
      const b = button(counts, n, () => {
        draft.monitors[draft.desks[i]] = n;
        render();
      });
      b.value = n;
      b.setAttribute('aria-label', `${n} screen${n === 1 ? '' : 's'}`);
    }
    return { swap, name, preview, counts };
  });
  for (const [i, rug] of colors.entries()) {
    const b = button(palette, fabrics[i], () => { draft.rugs = rug; render(); });
    b.style.borderBottom = `4px solid ${rug[0]}`;
  }
  button(controls, 'Reset', () => { draft = restore(null); picked = null; render(); });
  button(controls, 'Cancel', () => dialog.close());
  button(controls, 'Save layout', () => {
    current = draft;
    try { storage[key] = JSON.stringify({ desks: current.desks, monitors: current.monitors, rug: colors.indexOf(current.rugs) }); }
    catch { feedback.textContent = 'Browser storage unavailable. Layout applied for this visit.'; return; }
    dialog.close();
  });
  dialog.onclose = () => { draft = null; redraw(); };
  function load(mode) {
    const next = `afterHours.layout.1.${office}.${mode}.studio`;
    if (key === next) return;
    if (dialog.open) dialog.close();
    key = next;
    let value;
    try { value = JSON.parse(storage[key]); } catch { /* Start from the house colours. */ }
    current = restore(value);
  }
  function open() {
    feedback.textContent = 'Extra desks repeat this layout. Personal screen choices take priority.';
    picked = null;
    draft = { ...current, desks: current.desks.slice(), monitors: current.monitors.slice() };
    dialog.showModal();
    render();
  }
  return { load, open, get value() { return dialog.open ? draft : current; } };
}
