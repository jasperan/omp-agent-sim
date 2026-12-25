// The office as a picture on a spare screen: the Ambient view across the whole display, with
// the hour and two counts. It names nobody, since anyone may walk past it.
import { button, h, queue, setText } from './attention.js';

const el = (id) => document.getElementById(id);
const awakeFor = 3000;

export function createAmbient({ leavePanels }) {
  let on = false,
    before,
    full = false,
    lock = null,
    resting,
    plate;
  const time = h('time'),
    busy = h('span'),
    needs = button('', '', () => {
      stop();
      el('attention').click();
    }),
    leave = button('Leave', 'desk-leave', () => stop());

  const screen = el('screen');
  function show(mode) {
    screen.value = mode;
    screen.dispatchEvent(new Event('change'));
  }
  async function stayAwake() {
    try {
      const held = await navigator.wakeLock?.request('screen');
      if (on) lock = held ?? null;
      else held?.release();
    } catch {
      lock = null; // Refused on a low battery, for one. The picture still works.
    }
  }
  function wake() {
    document.body.classList.add('desk-awake');
    clearTimeout(resting);
    resting = setTimeout(() => document.body.classList.remove('desk-awake'), awakeFor);
  }
  const returned = () => document.hidden || stayAwake();
  function key(e) {
    if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    stop();
  }
  function screenChanged() {
    if (full && !document.fullscreenElement) stop();
  }
  async function start({ fullscreen = true } = {}) {
    if (on) return 'Already in desktop mode.';
    before = screen.value;
    leavePanels();
    show('aquarium');
    on = true; // From here on, leaving the Ambient view ends this too.
    document.body.classList.add('desk-mode');
    plate ??= h('aside', 'desk-plate', time, busy, needs, leave);
    plate.setAttribute('aria-label', 'Office at a glance');
    el('stage').append(plate);
    addEventListener('pointermove', wake, { passive: true });
    addEventListener('keydown', key);
    addEventListener('keydown', wake);
    document.addEventListener('visibilitychange', returned);
    document.addEventListener('fullscreenchange', screenChanged);
    wake();
    stayAwake();
    if (!fullscreen || !document.fullscreenEnabled) return 'Desktop mode. Press Escape to leave.';
    try {
      if (!document.fullscreenElement) {
        await el('office').requestFullscreen();
        full = true;
      }
    } catch {
      return 'Desktop mode in this window. The browser did not allow full screen.';
    }
    return 'Desktop mode. Press Escape to leave.';
  }
  function stop() {
    if (!on) return;
    on = false;
    clearTimeout(resting);
    document.body.classList.remove('desk-mode', 'desk-awake');
    plate.remove();
    removeEventListener('pointermove', wake);
    removeEventListener('keydown', key);
    removeEventListener('keydown', wake);
    document.removeEventListener('visibilitychange', returned);
    document.removeEventListener('fullscreenchange', screenChanged);
    lock?.release();
    lock = null;
    if (full && document.fullscreenElement) document.exitFullscreen();
    full = false;
    // Whoever took the camera by hand has left the Ambient view already.
    if (screen.value === 'aquarium' && before !== 'aquarium') show(before);
  }
  return {
    start,
    stop,
    get on() {
      return on;
    },
    get awake() {
      return !!lock && !lock.released;
    },
    update(view, working) {
      if (!on) return;
      if (screen.value !== 'aquarium') return stop();
      const now = new Date(),
        open = queue(view).filter((r) => !r.settling).length;
      setText(time, now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }));
      setText(busy, view.demo ? `Demo · ${working} at work` : view.replay ? `Replay · ${working} at work` : view.online ? `${working} at work` : 'No signal');
      needs.hidden = !open;
      setText(needs, `${open} waiting for you`);
      // A still picture wears into some screens, so the plate moves a little every minute.
      const step = now.getMinutes() % 8;
      plate.style.translate = `${step * 3}px ${-((step * 5) % 8) * 3}px`;
    },
  };
}
