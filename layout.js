// Islands share the same footprint and chair sockets. Swapping whole stations
// rather than dragging arbitrary obstacles preserves the navigable aisles.
const colors = [
  ['#468780', '#427484', '#9bc493', '#7cb7b6'],
  ['#93465c', '#9b5b54', '#f4b783', '#e3b795'],
  ['#55558e', '#496090', '#c4a4ca', '#9bbff4'],
  ['#456247', '#527567', '#b5c482', '#a8cf9d'],
];
import { hash } from './profiles.js';
import { designs } from './desks.js';
const fabrics = ['Harbour', 'Ember', 'Iris', 'Fern'];
const order = [0, 1, 2, 3, 4, 5];
const stations = designs.map(d => d.name.slice(4));
function restore(value, project) {
  const valid = Array.isArray(value?.desks) && value.desks.length === 6 && order.every(i => value.desks.includes(i));
  const hash = [...(project ?? '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 0);
  return {
    desks: valid ? [...value.desks] : [...order],
    rugs: colors[value?.rug] ?? colors[hash % colors.length],
  };
}
export function createLayout({ storage, redraw }) {
  const dialog = document.createElement('dialog');
  document.getElementById('office').append(dialog);
  dialog.className = 'logbook layout-book';
  dialog.setAttribute('aria-label', 'Office layout');
  const title = document.createElement('h2');
  const help = document.createElement('p');
  help.textContent = 'Choose two workstations to exchange them. Seats and walkways stay in place.';
  const desks = document.createElement('section');
  desks.className = 'islands';
  const palette = document.createElement('section');
  const controls = document.createElement('section');
  const feedback = document.createElement('p');
  feedback.setAttribute('role', 'status');
  dialog.append(title, help, desks, palette, feedback, controls);
  let key, floor, draft, current, picked;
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
      const button = desks.children[i];
      button.setAttribute('aria-pressed', picked === i);
      button.textContent = `${i + 1} · ${stations[draft.desks[i]]}`;
    }
    for (const [i, rug] of colors.entries()) palette.children[i].setAttribute('aria-pressed', rug === draft.rugs);
    redraw();
  }
  for (const i of order) button(desks, '', () => {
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
  });
  for (const [i, rug] of colors.entries()) {
    const b = button(palette, fabrics[i], () => { draft.rugs = rug; render(); });
    b.style.borderBottom = `4px solid ${rug[0]}`;
  }
  button(controls, 'Reset', () => { draft = restore(null, floor); picked = null; render(); });
  button(controls, 'Cancel', () => dialog.close());
  button(controls, 'Save layout', () => {
    current = draft;
    try { storage[key] = JSON.stringify({ desks: current.desks, rug: colors.indexOf(current.rugs) }); }
    catch { feedback.textContent = 'Browser storage unavailable. Layout applied for this visit.'; return; }
    dialog.close();
  });
  dialog.onclose = () => { draft = null; redraw(); };
  function load(project, mode) {
    const next = `afterHours.layout.1.${office}.${mode}.${project ? hash(project) : 'studio'}`;
    if (key === next) return;
    if (dialog.open) dialog.close();
    key = next;
    floor = project;
    let value;
    try { value = JSON.parse(storage[key]); } catch { /* Start from the floor's own colours. */ }
    current = restore(value, project);
  }
  function open() {
    title.textContent = floor || 'Main studio';
    feedback.textContent = 'Back row 1–3 · front row 4–6';
    picked = null;
    draft = { ...current, desks: current.desks.slice() };
    dialog.showModal();
    render();
  }
  return { load, open, get value() { return dialog.open ? draft : current; } };
}
