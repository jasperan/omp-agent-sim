// The machine that plays cartridges: the real office on a small screen, with a deck to run
// it by, the moments worth jumping to and everyone who is there. The arcade and the
// standalone page show the same one. It draws from the cartridge alone and asks for nothing.
import { createCamera } from '../scene/camera.js';
import { createWorld } from '../crew/world.js';
import { createTraffic, inFlight } from '../scene/server-room.js';
import { bulletins, postOffice } from '../panels/bulletins.js';
import { almanac } from '../panels/almanac.js';
import { lighting } from '../scene/atmosphere.js';
import { bookmarks, leap } from '../panels/bookmarks.js';
import { resultLabel } from '../crew/activity.js';
import { pose, snapshot } from '../panels/whiteboard.js';
import { drawMarquee } from './cartridge-art.js';
import { lengthOf, playable, playableNotes } from './cartridge.js';

const states = {
  editing: 'Editing files', reading: 'Reading files', running: 'Running a command', checking: 'Checking code',
  waiting: 'Waiting', thinking: 'Between events', working: 'Working', searching: 'Searching', planning: 'Planning',
  delegating: 'Delegating', blocked: 'Needs an answer', error: 'Tool error', finished: 'Finished', stopped: 'Stopped',
  quiet: 'No recent activity', offline: 'Last seen',
};
const seasons = ['winter', 'spring', 'summer', 'autumn'];
const noteNames = { note: 'Note', incident: 'Incident', question: 'Question' };
const noteTime = 6000; // How long a note shows if playback doesn't stop for it

export function h(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}
export function button(label, action, click) {
  const node = h('button', '', label);
  node.type = 'button';
  if (action) node.dataset.action = action;
  node.onclick = click;
  return node;
}
export function clock(ms) {
  const s = Math.floor(ms / 1000),
    two = (n) => String(n).padStart(2, '0');
  return s < 3600 ? `${Math.floor(s / 60)}:${two(s % 60)}` : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}
function set(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

// `still` tells whether motion is paused. With `wheel` the picture zooms under the mouse
// wheel; without, the page scrolls. `onChange` hears that the time or the selection changed.
export function createPlayer(root, { still = () => false, wheel = false, onChange = () => {} } = {}) {
  const tube = h('canvas', 'machine-tube'),
    marquee = h('canvas'),
    name = h('h3', '', 'Night Shift'),
    label = h('p', 'machine-label'),
    card = h('section', 'machine-card'),
    said = h('p', 'unseen');
  tube.tabIndex = 0;
  tube.setAttribute('role', 'application');
  tube.setAttribute('aria-label', 'The recorded office. Left and right arrows choose a worker, space plays or pauses.');
  marquee.setAttribute('aria-hidden', 'true');
  said.setAttribute('aria-live', 'polite');
  card.hidden = true;
  drawMarquee(marquee);

  const play = button('Play', 'play', () => (playing ? pause() : resume())),
    back = button('|‹', 'previous', () => step(-1)),
    next = button('›|', 'next', () => step(1)),
    stamp = h('output', 'machine-time'),
    seek = h('input'),
    speed = h('select'),
    stops = h('input'),
    track = h('div', 'machine-track'),
    ticks = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const closer = button('+', 'closer', () => camera.zoom(1)),
    further = button('−', 'further', () => camera.zoom(-1));
  closer.setAttribute('aria-label', 'Zoom in');
  further.setAttribute('aria-label', 'Zoom out');
  back.setAttribute('aria-label', 'Previous snapshot');
  next.setAttribute('aria-label', 'Next snapshot');
  play.className = 'machine-play';
  Object.assign(seek, { type: 'range', name: 'seek', min: 0, step: 100, value: 0 });
  seek.setAttribute('aria-label', 'Position in the recording');
  seek.oninput = () => {
    pause();
    show(Number(seek.value));
  };
  speed.name = 'speed';
  speed.setAttribute('aria-label', 'Playback speed');
  for (const n of [1, 2, 4, 16]) speed.append(new Option(`${n}×`, n));
  Object.assign(stops, { type: 'checkbox', name: 'stops', checked: true });
  ticks.setAttribute('preserveAspectRatio', 'none');
  ticks.setAttribute('aria-hidden', 'true');
  track.append(ticks, seek);

  const moments = h('ol', 'machine-moments'),
    crew = h('ul', 'machine-crew'),
    person = h('section', 'machine-person'),
    screen = h('div', 'machine-screen', tube, card),
    deck = h('div', 'machine-deck', play, h('div', 'machine-steps', back, next), h('div', 'machine-steps', further, closer), track, stamp, speed, h('label', 'machine-stops', stops, 'Stop at notes'));
  const cabinet = h('section', 'machine', h('header', 'machine-marquee', marquee, name), label, screen, deck, said),
    papers = h('div', 'machine-papers',
      h('section', '', h('h3', '', 'Moments'), moments),
      h('section', '', h('h3', '', 'In the office'), crew, person));
  cabinet.setAttribute('aria-label', 'Night Shift, a machine that plays recordings of the office');
  root.append(cabinet, papers);

  if (!wheel) screen.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) e.stopImmediatePropagation();
  }, { capture: true });
  tube.onkeydown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !cartridge) return;
    const way = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (e.key === ' ') play.click();
    else if (way && view.length) {
      const at = view.findIndex((w) => w.id === selected);
      select(view[at < 0 ? (way > 0 ? 0 : view.length - 1) : (at + way + view.length) % view.length].id, true);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const camera = createCamera(tube, { onAgent: (id) => select(id) }),
    rows = new Map(),
    answers = new Map(),
    // The keepsakes on the wall belong to an office's own history, which isn't recorded.
    book = Object.assign(almanac({}, { demo: true }), { active: new Set() });
  let cartridge, frames, notes, start, end, flowing = false;
  let world, room, view = [], board, flying, database, deliveries, traffic, light, season;
  let index = 0, time = 0, playing = false, passed = 0, selected = null;
  let held, heldUntil;
  let raf = 0, last = 0, scene = 0, dirty = false, moving = false, gone = false;

  function load(given, { at = 0 } = {}) {
    cartridge = given;
    frames = playable(cartridge);
    notes = playableNotes(cartridge);
    start = frames[0].at;
    end = lengthOf(cartridge);
    answers.clear();
    seek.max = Math.max(end, 1);
    play.disabled = back.disabled = next.disabled = frames.length < 2;
    set(label, `${cartridge.title}${cartridge.scripted ? ' · Written lesson, not a recording' : ''}`);
    pause();
    list();
    camera.home();
    // A recap runs through. Its notes are captions, not stops.
    if (flowing !== !!cartridge.tags?.includes('recap')) {
      flowing = !flowing;
      stops.checked = !flowing;
    }
    show(Math.min(at, end));
  }
  // The moments that the snapshots show by themselves, and what the author wrote down.
  function list() {
    const names = new Map(frames.flatMap(({ workers }) => workers.map((w) => [w.id, w.name])));
    const found = [
      ...bookmarks(frames).map(({ index, kind, label, id }) => ({ at: frames[index].at, kind, label, id })),
      ...notes.map((note) => ({ at: note.at, kind: note.kind, label: note.text || noteNames[note.kind], id: note.worker, note })),
    ].sort((a, b) => a.at - b.at);
    moments.replaceChildren(...found.map(({ at, kind, label, id, note }) => {
      const go = button('', '', () => {
        pause();
        if (id) selected = id;
        show(at - start);
        hold(note);
      });
      go.append(h('time', '', clock(at - start)), h('span', '', label), h('small', '', names.get(id) ?? ''));
      go.dataset.kind = kind;
      return h('li', '', go);
    }));
    if (!found.length) moments.append(h('li', 'machine-none', 'No failures, handoffs, questions or test passes were recorded.'));
    ticks.setAttribute('viewBox', `0 0 ${Math.max(end, 1)} 2`);
    ticks.replaceChildren(...[...new Set(found.map(({ kind }) => kind))].map((kind) => {
      const path = document.createElementNS(ticks.namespaceURI, 'path'),
        at = new Set(found.filter((m) => m.kind === kind).map((m) => m.at - start));
      path.dataset.kind = kind;
      path.setAttribute('d', [...at].map((x) => `M${x} ${noteNames[kind] ? 0 : 1}v1`).join(''));
      return path;
    }));
  }

  // Jumps to a time. Nothing that led up to it is acted out.
  function show(ms) {
    time = start + ms;
    index = Math.max(0, frames.findLastIndex((frame) => frame.at <= time));
    passed = notes.filter((note) => note.at < time || (note.at === time && time > start)).length;
    world = createWorld({ replay: true });
    deliveries = postOffice();
    traffic = createTraffic();
    release();
    sync(true);
  }
  function step(way) {
    pause();
    const to = Math.max(0, Math.min(frames.length - 1, index + way));
    show(frames[to].at - start);
  }
  function sync(initial = false) {
    const { workers } = frames[index],
      paused = still();
    world.sync(workers, {}, time, initial);
    view = [...workers, ...world.residents()].map(world.display);
    [room] = world.floors(time, scene, paused);
    board = bulletins(view);
    flying = deliveries(board.letters, time, initial || paused);
    database = traffic(view, time, initial || paused);
    const date = new Date(time);
    light = lighting('local', date);
    season = seasons[Math.floor(((date.getMonth() + 1) % 12) / 3)];
    if (selected && !view.some((w) => w.id === selected)) selected = null;
    describe();
    draw();
  }
  function advance(elapsed) {
    const due = notes[passed],
      rate = Number(speed.value);
    time = Math.min(start + end, time + elapsed * 1000 * rate);
    if (index + 1 < frames.length) time = Math.max(time, leap(time, frames[index].at, frames[index + 1].at));
    // Neither a fast tape nor a quiet stretch runs past something that was written down.
    if (due && due.at <= time) {
      passed++;
      if (due.text) {
        if (stops.checked) {
          time = Math.max(due.at, frames[index].at);
          pause();
        }
        hold(due);
      }
    }
    let to = index;
    while (to + 1 < frames.length && frames[to + 1].at <= time) to++;
    if (to !== index) {
      index = to;
      sync();
    }
    if (time >= start + end) pause();
    progress();
  }
  function resume() {
    if (!cartridge) return;
    if (time >= start + end) show(0);
    release();
    playing = true;
    last = performance.now();
    set(play, 'Pause');
    draw();
  }
  function pause() {
    playing = false;
    set(play, 'Play');
  }

  function release() {
    held = undefined;
    card.hidden = true;
  }
  function hold(note) {
    if (!note?.text) return;
    held = note;
    heldUntil = playing ? performance.now() + noteTime : Infinity;
    if (note.worker) selected = note.worker;
    const title = h('strong', '', noteNames[note.kind]),
      go = button('Continue', 'continue', resume);
    go.className = 'machine-go';
    card.dataset.kind = note.kind;
    card.replaceChildren(title, h('p', '', note.text));
    if (note.choices) {
      const verdict = h('p', 'machine-verdict'),
        options = note.choices.map((choice, i) => button(choice, 'answer', () => {
          answers.set(note, i);
          judge();
          set(said, verdict.textContent);
        }));
      const judge = () => {
        const given = answers.get(note);
        if (given === undefined) return;
        options.forEach((option, i) => {
          option.setAttribute('aria-pressed', i === given);
          if (i === note.answer) option.dataset.right = '';
        });
        set(verdict, [given === note.answer ? 'That’s right.' : `Not quite. The answer is: ${note.choices[note.answer]}.`, note.why].filter(Boolean).join(' '));
      };
      judge();
      card.append(h('div', 'machine-answers', ...options), verdict);
    } else set(said, `${noteNames[note.kind]}. ${note.text}`);
    card.append(go);
    card.hidden = false;
    describe();
    draw();
  }

  function select(id, aloud = false) {
    selected = id === selected && !aloud ? null : id;
    if (selected) camera.show(selected);
    describe();
    draw();
    const w = view.find((one) => one.id === selected);
    if (aloud && w) set(said, `${w.name}, ${doing(w)}`);
  }
  const doing = (w) => (w.approval ? 'Needs approval' : states[w.state]);
  // In the room everybody goes by a nickname. The recording knows them by the name after it.
  const recorded = (id) => frames[index].workers.find((w) => w.id === id)?.name;
  function describe() {
    const present = new Set();
    for (const w of view) {
      present.add(w.id);
      let row = rows.get(w.id);
      if (!row) {
        const face = snapshot(),
          who = h('span'),
          what = h('small'),
          open = button('', '', () => select(w.id));
        open.append(face, who, what);
        row = { face, who, what, open, item: h('li', '', open) };
        rows.set(w.id, row);
        crew.append(row.item);
      }
      pose(row.face, room.actors.find((a) => a.id === w.id), w.name);
      set(row.who, recorded(w.id) ? `${w.name} · ${recorded(w.id)}` : w.name);
      set(row.what, w.absent ? 'Not in this snapshot' : doing(w));
      row.open.setAttribute('aria-pressed', w.id === selected);
    }
    for (const [id, { item }] of rows) if (!present.has(id)) {
      item.remove();
      rows.delete(id);
    }
    inspect(view.find((w) => w.id === selected));
    progress();
  }
  function inspect(w) {
    person.hidden = !w;
    if (!w) return;
    const facts = h('dl');
    const fact = (label, value) => value && facts.append(h('div', '', h('dt', '', label), h('dd', '', value)));
    const other = (id) => view.find((one) => one.id === id)?.name;
    fact('Now', doing(w));
    fact('Tool', [w.tool, w.intent].filter(Boolean).join(' · '));
    fact('Project', w.project);
    fact('Lead', w.parent && (other(w.parent) ?? 'Not in this snapshot'));
    fact('Waits for', w.waitingFor?.map(other).filter(Boolean).join(', '));
    fact('Checklist', w.checklist && `${w.checklist.done} of ${w.checklist.total} done`);
    fact('Last tests', w.report && (w.report.outcome === 'passed' ? 'Passed' : 'Failed'));
    fact('Model', w.model);
    fact('Tokens', w.usage && `${w.usage.input.toLocaleString()} in · ${w.usage.output.toLocaleString()} out`);
    person.replaceChildren(h('h4', '', `${w.name}${recorded(w.id) ? ` · ${recorded(w.id)}` : ''}`), facts,
      h('ol', '', ...w.events.slice(-6).reverse().map((e) =>
        h('li', '', h('time', '', clock(e.at - start)), h('span', '', [e.tool, e.intent].filter(Boolean).join(' · ') || states[e.state]), h('small', '', resultLabel(e))))));
  }
  function progress() {
    const ms = time - start,
      text = `${clock(ms)} / ${clock(end)}`;
    if (stamp.textContent !== text) {
      stamp.textContent = text;
      seek.setAttribute('aria-valuetext', `${clock(ms)} of ${clock(end)}`);
    }
    seek.value = ms;
    onChange();
  }

  function draw() {
    dirty = true;
    raf ||= requestAnimationFrame(tick);
  }
  function tick(now) {
    raf = 0;
    if (gone || !world) return;
    const elapsed = Math.max(0, Math.min(0.15, (now - last) / 1000)),
      paused = still();
    if (moving || dirty || now - last >= 32) {
      last = now;
      if (playing) {
        if (!paused) scene += elapsed;
        advance(elapsed);
        if (held && now > heldUntil) release();
      }
      dirty = false;
      [room] = world.floors(time, scene, paused);
      moving = camera.draw(room, scene, {
        board, book, flying, database, light, season, selected, now: time, still: paused, weather: 'clear', screen: 'off',
      });
      if (playing && !paused && inFlight(database.flights, time)) moving = true;
      cabinet.dataset.ready = '';
    }
    if (playing || moving || dirty) raf ||= requestAnimationFrame(tick);
  }

  return {
    load,
    pause,
    toggle: () => play.click(),
    seek: show,
    select,
    // The place in the recording, in milliseconds, and whom the viewer looks at, as in the cartridge.
    get at() { return Math.round(time - start); },
    get selected() { return selected; },
    get playing() { return playing; },
    refresh: draw,
    destroy() {
      gone = true;
      cancelAnimationFrame(raf);
      cabinet.remove();
      papers.remove();
    },
  };
}
