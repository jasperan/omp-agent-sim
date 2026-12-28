// Ways to look at the office that belong to no single room: keeping a group in the picture,
// a light on one project or one chain of waits, handovers, bookmarks and spare screens.
// office.js makes one of these at start-up; the utility room is its front panel.
import { button, h, queue, requests, setText } from '../panels/attention.js';
import { rests } from '../crew/work-log.js';
import { cords, dependencies, dim } from '../scene/threads.js';
import { handover } from '../panels/handover.js';
import { createAmbient } from '../panels/ambient.js';
import { createMoments } from '../panels/moments.js';
import { createPalette } from '../panels/palette.js';
import { createPip } from '../panels/pip.js';
import { utilityRoom } from './utility-room.js';
import { readScene, sceneLink } from '../panels/scene-link.js';
import { wings } from './wing-rooms.js';

const el = (id) => document.getElementById(id);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const noteFor = 6000;

// The office's own controls, pressed where they are.
const controls = [
  ['attention', 'Next request', 'needs you approval question failure', 'N'],
  ['crew', 'Crew', 'people agents'],
  ['board', 'Whiteboard', 'notes tests mail files replay'],
  ['building', 'Building', 'floors rooms elevator'],
  ['team', 'Team map', 'lines parents waits'],
  ['shift', 'Shift report', 'since you left savings models'],
  ['scrapbook', 'Scrapbook', 'badges'],
  ['cinema', 'Follow handoffs', 'camera automatic'],
  ['overview', 'Fit the crew, or the whole building', 'zoom office camera reset'],
  ['motion', 'Pause or resume motion', 'animation still'],
  ['sound', 'Sound on or off', 'audio rain chime mute quiet'],
  ['full', 'Full screen', 'window'],
  ['mode', 'Switch between live and demo', 'play demo go live'],
  ['layout', 'Arrange the office', 'furniture desks rugs monitors screens'],
  ['notify', 'Alerts', 'notifications quiet hours'],
  ['guide', 'Office guide', 'help'],
  ['memory', 'Guestbook & milestones', 'visitors trophies'],
];

let current;
// The room draws what the one instance knows.
export const mount = (root, api) => utilityRoom(root, api, current);

export function createUtilities(api) {
  const { camera, manual, announce } = api;
  const sheet = h('link');
  sheet.rel = 'stylesheet';
  sheet.href = new URL('../styles/utilities.css', import.meta.url);
  document.head.append(sheet);

  let view = { workers: [], actors: [], events: [], now: Date.now() },
    here = [], // Everyone in the feed; residents remembered from earlier stay out.
    seen,
    source,
    started = false;
  // Whom the room is lit for: { project } or { chain }. `lit` holds their ids.
  let lens = null,
    lit = null,
    deps = null;
  // Whom the camera keeps in the picture: { ids, label, lens }, the last if it came with a light.
  let group = null;
  const line = { since: Date.now(), drops: 0, online: undefined, changed: undefined };

  const person = (id) => here.find((w) => w.id === id);
  const name = (id) => person(id)?.name ?? 'someone';
  const names = (ids) => (ids.length > 3 ? `${ids.slice(0, 2).map(name).join(', ')} and ${ids.length - 2} more` : ids.map(name).join(', '));
  const projects = () => [...new Set(here.map((w) => w.project))].sort((a, b) => a.localeCompare(b));
  const crewOf = (project) => here.filter((w) => w.project === project).map((w) => w.id);
  const working = () => here.filter((w) => !rests(w)).length;

  // Small signs over the office for what is switched on, and short answers to a command.
  let signs, answer, fading;
  function sign(text, title, off) {
    const node = button(text, 'util-sign', off);
    node.title = title;
    node.setAttribute('aria-label', `${text}. ${title}`);
    node.append(h('b', '', '×'));
    return node;
  }
  function showSigns() {
    if (!signs) {
      if (!group && !lens) return;
      signs = h('div', 'util-signs');
      signs.setAttribute('role', 'group');
      signs.setAttribute('aria-label', 'What the view is set to');
      el('stage').append(signs);
    }
    const next = [];
    if (lens) next.push(sign(lens.project !== undefined ? `Focus · ${lens.project}` : `Waits · ${name(lens.chain)}`, 'Light the whole office again', clear));
    if (group) next.push(sign(lens && group.lens === lens ? 'Camera following' : `Following ${group.label}`, 'Stop following', () => camera.track()));
    const focused = signs.contains(document.activeElement);
    signs.replaceChildren(...next);
    if (focused) (signs.firstElementChild ?? el('room')).focus({ preventScroll: true });
  }
  async function note(reply) {
    const text = await reply;
    if (!text) return;
    announce(text);
    answer ??= h('p', 'util-note');
    setText(answer, text);
    el('stage').append(answer);
    clearTimeout(fading);
    fading = setTimeout(() => answer.remove(), noteFor);
  }

  // ——— Following and light ———
  function follow(ids, label = names(ids)) {
    manual();
    if (!camera.track(ids)) return 'None of them are in the room right now.';
    group = { ids, label };
    showSigns();
    return `Following ${label}. Drag the office to stop.`;
  }
  function followed(ids) {
    group = ids && { ids, label: names(ids) };
    showSigns();
  }
  function relight() {
    let ids = null;
    deps = null;
    if (lens?.project !== undefined) ids = crewOf(lens.project);
    else if (lens) {
      deps = dependencies(here, lens.chain);
      if (deps?.links.length) ids = [lens.chain, ...deps.ahead, ...deps.behind];
      else lens = null; // Nobody waits any more.
    }
    lit = ids && new Set(ids);
    return ids;
  }
  function clear() {
    const ours = lens && group?.lens === lens;
    lens = lit = deps = null;
    if (ours) camera.track();
    showSigns();
    api.redraw();
  }
  function light(next) {
    lens = next;
    const ids = relight();
    if (ids?.length) {
      const label = next.project ?? `the waits around ${name(next.chain)}`;
      follow(ids, label);
      if (group) group.lens = next;
    }
    showSigns();
    api.redraw();
  }
  function focus(project) {
    if (!crewOf(project).length) return `Nobody from ${project} is here.`;
    light({ project });
    return `Focus on ${project}. Everyone else is dimmed, and requests stay visible.`;
  }
  function spotlight(id) {
    if (lens?.chain === id) {
      clear();
      return 'The whole office is lit again.';
    }
    const found = dependencies(here, id);
    if (!found?.links.length) return `No open waits are recorded for ${name(id)}.`;
    light({ chain: id });
    return explain(found);
  }
  // Only recorded waits, in words.
  function explain({ id, ahead, behind, ends, loop }) {
    const parts = [];
    if (ahead.length) parts.push(`${name(id)} waits for ${names(ahead)}.`);
    if (behind.length) parts.push(`${names(behind)} ${behind.length === 1 ? 'waits' : 'wait'} for ${name(id)}.`);
    if (loop) parts.push('These waits form a loop.');
    const asks = new Set(requests(view).map((r) => r.id)),
      needy = [...ends, id].filter((other) => asks.has(other));
    if (needy.length) parts.push(`${names(needy)} ${needy.length === 1 ? 'needs' : 'need'} you.`);
    return parts.join(' ');
  }

  // ——— Copying ———
  async function copy(text, done) {
    try {
      await navigator.clipboard.writeText(text);
      return done;
    } catch {
      const field = h('textarea', 'util-text');
      field.readOnly = true;
      field.rows = Math.min(24, text.split('\n').length + 1);
      field.value = text;
      field.setAttribute('aria-label', 'Text to copy');
      const dialog = h('dialog', 'util-copy', h('h2', '', 'Copy this yourself'),
        h('p', '', 'The browser refused the clipboard. The text is selected: press Ctrl+C or ⌘C.'), field,
        button('Close', '', () => dialog.close()));
      dialog.onkeydown = (e) => e.stopPropagation();
      dialog.onclose = () => dialog.remove();
      document.body.append(dialog);
      dialog.showModal();
      field.focus();
      field.select();
      return 'The browser refused the clipboard. Copy the text from the window instead.';
    }
  }
  function handOver(ids) {
    if (!view.local && !view.demo) return Promise.resolve('Handovers can only be copied on the computer that runs the sessions.');
    const text = handover({ ...view, workers: here }, ids);
    return copy(text, `${view.demo ? 'Demo handover' : 'Handover'} for ${names(ids)} copied. It is only on your clipboard; read it before you share it.`);
  }
  function link() {
    const { at, scene } = api.scene(),
      demo = view.demo && !view.replay;
    const address = sceneLink({
      demo, at, scene, still: view.still, cam: camera.where(), project: lens?.project,
      ...Object.fromEntries(['light', 'weather', 'season', 'screen'].map((id) => [id, el(id).value])),
    });
    return copy(address, demo ? 'Link to this demo scene copied.' : 'Link copied. It opens the demo with this light and weather, and holds nothing from your sessions.');
  }

  // ——— Bookmarks ———
  const moments = createMoments(api);
  function mark(text, at = view.now) {
    const { added, saved } = moments.add(at, text);
    if (!added) return 'That moment is bookmarked already.';
    return view.demo || view.replay ? 'Bookmarked until you leave this view.'
      : saved ? 'Moment bookmarked in this browser.' : 'Bookmarked until this page closes.';
  }
  function revisit(at, room) {
    const frames = moments.frames(at);
    if (!frames) return 'This page did not see that moment. Look for it under Replay on the whiteboard.';
    const live = !view.demo && !view.replay;
    api.close();
    api.play(frames);
    if (room) api.open(room);
    return `Replaying from ${new Date(frames[0].at).toLocaleTimeString()}.${live ? ' Live work goes on meanwhile.' : ''}`;
  }

  // ——— Other screens ———
  const summary = () => {
    const open = queue(view).filter((r) => !r.settling).length,
      from = view.replay ? 'Replay · ' : view.demo ? 'Demo · ' : view.online ? '' : 'No signal · ';
    return `${from}${working()} at work${open ? ` · ${open} waiting for you` : ''}`;
  };
  const pip = createPip({ canvas: el('room'), tick: api.tick, summary });
  const ambient = createAmbient({
    leavePanels() {
      api.close();
      el('close-station').click();
    },
  });

  // ——— The palette ———
  function commands() {
    const list = [],
      add = (group, title, run, more) => list.push({ group, title, run, ...more });
    const chosen = person(view.selected);
    if (chosen) {
      add('Selected', `Follow ${chosen.name}`, () => follow([chosen.id]));
      add('Selected', `Show who ${chosen.name} waits for`, () => spotlight(chosen.id), { words: 'spotlight dependencies blocked' });
      add('Selected', `Copy handover for ${chosen.name}`, () => handOver([chosen.id]), { words: 'evidence summary' });
    }
    if (lens) add('View', 'Light the whole office', clear, { words: 'clear focus spotlight' });
    if (group) add('View', 'Stop following', () => void camera.track());
    for (const [id, title, words, key] of controls) {
      const node = el(id);
      if (!node || node.hidden) continue;
      const hint = key ?? node.dataset.key;
      add('Office', title, () => node.click(), { words, hint, deep: !hint });
    }
    for (const { id, name: title, about } of wings) add('Room', title, () => api.open(id), { words: `${id} ${about}` });
    add('View', 'Bookmark this moment', () => mark(''), { words: 'incident remember', keep: true });
    if (pip.supported) add('View', pip.open ? 'Close the small window' : 'Small window above other apps', () => pip.toggle(), { words: 'picture in picture pip float' });
    add('View', ambient.on ? 'Leave desktop mode' : 'Desktop mode', () => (ambient.on ? ambient.stop() : ambient.start()), { words: 'ambient spare screen kiosk wallpaper' });
    add('View', 'Copy a link to this scene', link, { words: 'share url', keep: true });
    const known = projects();
    for (const project of known) {
      const ids = crewOf(project);
      add('Project', `Focus on ${project}`, () => focus(project), { hint: plural(ids.length, 'agent'), deep: known.length > 8 });
      add('Project', `Copy handover for ${project}`, () => handOver(ids), { deep: true, words: 'evidence project' });
    }
    for (const w of here) {
      const words = [w.project, w.role, w.model, w.state].filter(Boolean).join(' ');
      add('Person', w.name, () => void api.select(w.id), { hint: w.project, words, deep: here.length > 12 });
      add('Person', `Follow ${w.name}`, () => follow([w.id]), { hint: w.project, words, deep: true });
      add('Person', `Show who ${w.name} waits for`, () => spotlight(w.id), { words: `${words} spotlight dependencies`, deep: true });
      add('Person', `Copy handover for ${w.name}`, () => handOver([w.id]), { words, deep: true });
      const team = here.filter((other) => other.parent === w.id).map((other) => other.id);
      if (team.length) add('Person', `Follow ${w.name}’s team`, () => follow([w.id, ...team], `${w.name}’s team`), { hint: plural(team.length + 1, 'agent'), words, deep: true });
    }
    for (const id of ['light', 'weather', 'season', 'screen']) {
      const select = el(id);
      for (const { value, text } of select.options)
        add('Setting', `${{ light: 'Light', weather: 'Weather', season: 'Season', screen: 'View' }[id]}: ${text}`, () => {
          select.value = value;
          select.dispatchEvent(new Event('change'));
        }, { deep: true, hint: select.value === value ? 'on' : '' });
    }
    return list;
  }
  const palette = createPalette(commands, note);

  function applyLink() {
    const wanted = readScene(location.search);
    if (wanted.ambient) ambient.start({ fullscreen: false });
    if (!view.demo || view.replay) return;
    // A place in the room is more exact than the crowd the project's light would follow.
    if (wanted.project && crewOf(wanted.project).length) light({ project: wanted.project });
    if (wanted.cam) camera.look(wanted.cam);
  }
  function update(next) {
    const from = next.demo ? 'demo' : next.replay ? 'replay' : 'live';
    view = next;
    if (view.workers !== seen) {
      seen = view.workers;
      here = seen.filter((w) => !w.absent);
      if (from === 'live') line.changed = view.now;
      // Ids and projects of one source mean nothing in another.
      if (source !== undefined && source !== from) {
        if (lens) clear();
        if (group) camera.track();
      }
      if (lens) {
        const before = lit,
          ids = relight();
        if (!lens) {
          showSigns();
          api.redraw();
        } else if (before.size !== lit.size || ids.some((id) => !before.has(id))) {
          if (group?.lens === lens && ids.length) {
            const { label } = group;
            camera.track(ids);
            if (group) Object.assign(group, { label, lens });
            showSigns();
          }
          api.redraw();
        }
      }
    }
    source = from;
    if (from === 'live') {
      if (line.online && !view.online) line.drops++;
      if (line.online !== view.online) line.since = Date.now();
      line.online = view.online;
    }
    moments.update(view);
    pip.update();
    ambient.update(view, working());
    if (!started) {
      started = true;
      // office.js is still starting up while it draws the first snapshot.
      queueMicrotask(applyLink);
    }
  }

  return (current = {
    update,
    // Whether someone is looking at the office although its tab is in the background.
    get watching() {
      return pip.open;
    },
    // What to draw over the room, on top of `lines` from the team map.
    overlay(workers, lines) {
      if (!lit) return lines;
      const layers = [dim(lit), deps && cords(deps.links), lines].filter(Boolean);
      return (...args) => {
        for (const layer of layers) layer(...args);
      };
    },
    followed,
    follow,
    focus,
    spotlight,
    clear,
    handover: handOver,
    link,
    mark,
    revisit,
    moments,
    pip,
    ambient,
    line,
    note,
    palette: palette.open,
    people: () => here,
    projects,
    get lens() {
      return lens;
    },
    destroy() {
      clearTimeout(fading);
      palette.destroy();
      pip.close();
      ambient.stop();
      signs?.remove();
      answer?.remove();
      sheet.remove();
      current = undefined;
    },
  });
}
