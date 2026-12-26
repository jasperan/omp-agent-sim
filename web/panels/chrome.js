// The controls around the canvas: pixel type, toolbar art, the radio and the weather window.
import { strength } from '../scene/atmosphere.js';
import { draw } from './icons.js';
import { typeface } from './typeface.js';

const el = (id) => document.getElementById(id);

const signals = {
  live: { lamp: '#a6ffdc', dial: '#24504f', needle: '#a6ffdc', title: 'Receiving live OMP events' },
  demo: { lamp: '#ffc071', dial: '#5d4038', needle: '#ffe0a6', title: 'Scripted demo · Not live activity' },
  replay: { lamp: '#7fa2c4', dial: '#34486a', needle: '#f6e3bb', title: 'Recorded snapshots · Not live activity' },
  offline: { lamp: '#70423a', dial: '#2a2444', needle: '#5a5280', title: 'No live signal' },
};
export const signal = ({ online, demo, replay }) => (replay ? 'replay' : demo ? 'demo' : online ? 'live' : 'offline');

const skies = {
  sun: 'Clear', moon: 'Clear night', rain: 'Rain', storm: 'Storm', snow: 'Snow', fog: 'Fog', wind: 'Wind', heat: 'Heat',
};
// The same forecast the windows are painted from, named once it is more there than not.
export function conditions(scene, weather, night) {
  for (const kind of ['storm', 'snow', 'rain', 'fog', 'wind', 'heat']) if (strength(kind, scene, weather) >= 0.5) return kind;
  return night >= 0.5 ? 'moon' : 'sun';
}

const quiet = ['finished', 'stopped', 'quiet', 'offline'];

// A button's data-key is both the hint shown on hover and the key that presses it.
// Keys handled elsewhere are shown with data-hint instead.
// Letters only act while the office or its toolbar has focus, never over a form or a panel.
function shortcut(e, zoom) {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  const { target } = e;
  if (target !== document.body && !target.closest?.('#frame, #office > header, #controls')) return;
  if (target.closest('select, input, textarea')) return;
  const key = e.key === '=' ? '+' : e.key.toUpperCase();
  if (key === '+' || key === '-') {
    e.preventDefault();
    zoom(key === '+' ? 1 : -1);
    return;
  }
  if (e.repeat) return;
  const button = [...document.querySelectorAll('[data-key]')].find((b) => b.dataset.key === key && !b.hidden && !b.disabled);
  if (!button) return;
  e.preventDefault();
  button.click();
}

export function initChrome(zoom) {
  // The type is built here rather than fetched, so nothing has to load before the signs can be read.
  const face = new FontFace('After Hours', typeface(), { weight: '100 900' });
  document.fonts.add(face);
  face.load();
  for (const holder of document.querySelectorAll('[data-icon]')) {
    const canvas = document.createElement('canvas');
    canvas.className = 'icon';
    canvas.setAttribute('aria-hidden', true);
    draw(canvas, holder.dataset.icon);
    holder.prepend(canvas);
    holder.dataset.name = holder.querySelector('span').textContent;
  }
  addEventListener('keydown', e => shortcut(e, zoom));

  let tuned, sky;
  return function update({ view, still, weather, scene, light, selected, online, demo, replay }) {
    el('office').toggleAttribute('data-still', !!still);

    // The needle climbs with the number of people at work in this snapshot.
    const mode = signal({ online, demo, replay }), { lamp, dial, needle, title } = signals[mode];
    const busy = mode === 'offline' ? 0 : view.workers.filter((w) => !quiet.includes(w.state)).length;
    const station = `${mode} ${Math.min(busy, 6)}`;
    if (station !== tuned) {
      tuned = station;
      const ctx = draw(el('receiver'), 'radio', { L: lamp, D: dial });
      ctx.fillStyle = needle;
      ctx.fillRect(9 + Math.min(busy, 6), 5, 1, 3);
      el('source').title = title;
    }

    const outside = conditions(scene, weather, light.night);
    if (outside !== sky) {
      sky = outside;
      draw(el('sky'), sky);
      el('sky').title = `Office weather: ${skies[sky]}`;
      el('sky').setAttribute('aria-label', el('sky').title);
    }

    // Team lines need a team. Never take the button from under someone using it.
    const team = el('team');
    team.hidden =
      team.getAttribute('aria-pressed') !== 'true' && team !== document.activeElement && !view.workers.some((w) => w.parent);

    const subject = el('subject'), label = selected ? 'Selected' : view.workers.length ? 'Latest' : '';
    if (subject.textContent !== label) subject.textContent = label;
  };
}
