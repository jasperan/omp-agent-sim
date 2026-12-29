// The rooms of the east wing. Each is a module of its own, fetched when somebody first
// walks in, so a room that fails to open leaves the rest of the office alone.
import { drawVignette } from './wing-art.js';
import { wingInfo } from './wing-rooms.js';
import { palette as outdoors } from '../scene/city-art.js';
import { lighting } from '../scene/atmosphere.js';

const tall = 72; // Height of the view into the room, in its own pixels.

function make(tag, props, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
const resting = new Set(['quiet', 'finished', 'stopped', 'offline']);

// `state` tells the art what is going on: { alerts, warned, held }. `back` leads to
// the building, `left` runs once nobody is in a room.
export function createWing({ api, state, back, left, load = (id) => import(`./${id}.js`) }) {
  let view, room, visit = 0, scene = 0, fromBuilding = false, drawn;
  const canvas = make('canvas', { className: 'wing-art' }), g = canvas.getContext('2d');
  canvas.setAttribute('role', 'img');
  const title = make('h2', { id: 'wing-title', tabIndex: -1 }), source = make('span', { className: 'tower-source' }),
    about = make('p', { className: 'wing-about' }),
    leave = make('button', { type: 'button', className: 'tower-back wing-back', textContent: 'Building' }),
    close = make('button', { type: 'button', className: 'tower-close wing-close', textContent: '×', title: 'Close room' }),
    status = make('p', { className: 'unseen' }), hall = make('div', { className: 'wing-hall' });
  close.setAttribute('aria-label', 'Close room');
  status.setAttribute('role', 'status');
  const dialog = make('dialog', { className: 'ah-wing' },
    make('header', {}, title, source, leave, close), hall, status);
  dialog.setAttribute('aria-labelledby', 'wing-title');
  document.body.append(dialog);

  function fail(error) {
    console.error(`Room ${room.id}:`, error);
    retire();
    room.root.dataset.state = 'failed';
    const again = make('button', { type: 'button', textContent: 'Try again', onclick: () => enter(room.id) });
    const note = make('div', { className: 'wing-fault' },
      make('h3', { textContent: 'This room didn’t open' }),
      make('p', { textContent: 'Everything else in the office still works. If trying again doesn’t help, reload the page.' }), again);
    note.setAttribute('role', 'alert');
    room.root.replaceChildren(note);
  }
  // A room that breaks while leaving must not keep the next one shut.
  function retire() {
    const { made } = room;
    room.made = undefined;
    try {
      made?.destroy();
    } catch (error) {
      console.error(`Room ${room.id}:`, error);
    }
  }
  function refresh() {
    if (!room.made) return;
    try {
      room.made.update(view);
    } catch (error) {
      fail(error);
    }
  }
  function label() {
    const mode = view.replay ? 'Replay' : view.demo ? 'Demo' : view.online ? 'Live' : 'Last seen';
    if (source.textContent !== mode) source.textContent = mode;
    source.dataset.mode = mode.toLowerCase();
  }

  function draw() {
    const w = canvas.clientWidth;
    if (!w) return;
    // Whole pixels only, two of them on a desk and fewer on a phone.
    const scale = w < 560 ? 1.5 : 2, wide = Math.ceil(w / scale), ratio = Math.max(1, Math.round(scale * (devicePixelRatio || 1)));
    if (canvas.width !== wide * ratio || canvas.height !== tall * ratio) {
      canvas.width = wide * ratio;
      canvas.height = tall * ratio;
    }
    const { alerts, warned, held } = state(), crew = view.workers.filter((w) => !resting.has(w.state) || w.approval);
    const looks = new Map((view.actors ?? []).map((a) => [a.id, a.outfit ?? a.look]));
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawVignette(g, room.id, wide, tall, {
      t: view.still ? 0 : scene, sky: outdoors(view.light ?? lighting()), active: crew.length, alerts, warned,
      crew: crew.map(({ id }) => ({ id, look: looks.get(id), held: held.has(id) })),
    });
    drawn = scene;
  }

  async function enter(id, tab) {
    const info = wingInfo.get(id), turn = ++visit;
    if (room) retire();
    const root = make('div', { className: 'wing' });
    root.dataset.room = id;
    root.dataset.state = 'loading';
    root.append(make('p', { className: 'wing-wait', textContent: 'Unlocking the door…' }));
    room = { id, root };
    title.textContent = info.name;
    about.textContent = info.about;
    canvas.setAttribute('aria-label', `A look into the ${info.name.toLowerCase()}`);
    dialog.dataset.room = id;
    hall.replaceChildren(canvas, about, root);
    hall.scrollTop = 0;
    label();
    if (!dialog.open) dialog.showModal();
    title.focus({ preventScroll: true });
    draw();
    try {
      const { mount } = await load(id);
      if (turn !== visit) return;
      root.replaceChildren();
      const made = await mount(root, api, tab);
      if (turn !== visit) return made?.destroy();
      room.made = made;
      root.dataset.state = 'ready';
      refresh();
    } catch (error) {
      if (turn === visit) fail(error);
      else console.error(`Room ${id}:`, error);
    }
  }
  function depart() {
    if (!room) return;
    visit++;
    retire();
    room = undefined;
    hall.replaceChildren();
    delete dialog.dataset.room;
    left();
  }
  function exit() {
    depart();
    if (dialog.open) dialog.close();
  }
  function home() {
    exit();
    back();
  }

  leave.onclick = home;
  close.onclick = exit;
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) exit();
  });
  // The office behind has keys of its own and must not hear these.
  dialog.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key !== 'Escape' || e.defaultPrevented || !fromBuilding) return;
    e.preventDefault();
    home();
  });
  // Closing is told late, when the next room may already be open.
  dialog.addEventListener('close', () => dialog.open || depart());
  new ResizeObserver(() => room && draw()).observe(canvas);

  return {
    get isOpen() { return dialog.open; },
    get room() { return room?.id; },
    // `building` says that the visitor came through the building, and goes back there.
    open(id, building = false, tab) {
      if (!wingInfo.has(id)) return false;
      if (!dialog.open || building) fromBuilding = building;
      if (room?.id !== id || room.root.dataset.state === 'failed' || tab) enter(id, tab);
      return true;
    },
    close: exit,
    announce(text) {
      status.textContent = text;
    },
    // The office's latest picture, about once a second.
    update(next) {
      view = next;
      if (!room) return;
      label();
      refresh();
      if (room && view.still) draw();
    },
    // Every paint of the office. The art moves at a third of its pace.
    frame(at) {
      scene = at;
      if (room && !view.still && !(Math.abs(at - drawn) < 0.09)) draw();
    },
  };
}
