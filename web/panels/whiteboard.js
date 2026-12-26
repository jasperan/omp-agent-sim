// The office whiteboard as a readable page: a taped lane for each project, a
// card for each worker, their open notes, and a tray for the finished ones.
// Nodes are kept between updates, so focus survives and only observed changes move.
import { projectTape } from './bulletins.js';
import { emblem } from '../scene/emblems.js';
import { accessory, faceware } from '../crew/clothes.js';
import { sprite } from '../crew/workers.js';

const ink = '#201c37';
const labels = { done: 'Done', active: 'In progress', pending: 'Open' };
const clock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });

function node(tag, style, ...content) {
  const element = document.createElement(tag);
  element.className = style;
  element.append(...content);
  return element;
}
function write(element, text) {
  if (element.textContent !== text) element.textContent = text;
  element.hidden = !text;
}
function arrange(parent, wanted) {
  let at = parent.firstChild;
  for (const child of wanted) {
    if (child === at) at = at.nextSibling;
    else parent.insertBefore(child, at);
  }
  while (at) {
    const next = at.nextSibling;
    at.remove();
    at = next;
  }
}
// The style sheet decides whether there is motion. Without any, this ends at once.
async function play(element, name) {
  element.classList.add(name);
  await Promise.allSettled(element.getAnimations().map((a) => a.finished));
  element.classList.remove(name);
}

export function snapshot() {
  const canvas = node('canvas', 'mugshot');
  canvas.width = canvas.height = 32;
  canvas.setAttribute('aria-hidden', 'true');
  return canvas;
}
export function pose(canvas, actor, name) {
  const key = actor ? JSON.stringify([actor.look, actor.outfit, actor.role, actor.accessory, actor.lookExtras]) : name;
  if (canvas.dataset.key === key) return;
  canvas.dataset.key = key;
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, 32, 32);
  if (actor) {
    g.drawImage(sprite(actor), 244, 4, 32, 32, 0, 0, 32, 32);
    accessory(g, actor.accessory, 15, 17);
    faceware(g, actor, 15, 17);
  } else {
    // Not in the room, so no face is made up for them.
    g.fillStyle = ink;
    g.font = 'bold 20px monospace';
    g.textAlign = 'center';
    g.fillText(name[0], 16, 23);
  }
}

export function createWhiteboard(select) {
  const strings = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  strings.setAttribute('class', 'strings');
  strings.setAttribute('aria-hidden', 'true');
  const empty = node('p', 'ah-muted', 'No checklist reported by this crew yet.'),
    key = node('p', 'cord-key'),
    wall = node('div', 'lanes'),
    root = node('div', 'wall', strings, empty, key, wall);
  const lanes = new Map(),
    cards = new Map();
  let cords = [],
    chosen, // The card under the pointer or with the focus. Only its cords hang on the wall.
    actors = [],
    names = new Map(),
    since = Infinity; // The latest report on the wall. A cleared wall fills up silently.

  function lane(project) {
    let found = lanes.get(project);
    if (found) return found;
    const crew = node('div', 'crew'),
      count = node('summary', ''),
      filed = node('ol', 'pins'),
      tray = node('details', 'tray', count, filed);
    const el = node('section', 'lane', node('h3', 'tape', emblem(project), project), crew, tray);
    el.style.setProperty('--tape', projectTape(project));
    found = { el, crew, count, filed, tray, cards: [] };
    lanes.set(project, found);
    return found;
  }
  function card(id) {
    let found = cards.get(id);
    if (found) return found;
    const face = snapshot(),
      name = node('button', 'board-link'),
      flag = node('strong', 'flag'),
      progress = node('p', 'ah-muted'),
      relation = node('p', 'relation'),
      pins = node('ol', 'pins'),
      local = node('p', 'ah-muted', 'Note text is local only.');
    name.onclick = () => select(id);
    const el = node('article', 'plan', node('header', '', face, name, flag), progress, relation, pins, local);
    found = { el, face, name, flag, progress, relation, pins, local, notes: new Map(), at: since };
    cards.set(id, found);
    return found;
  }

  function place({ cards, filed, tray, count }) {
    const done = [];
    for (const { notes, pins } of cards) {
      const open = [];
      for (const note of notes.values()) (note.status === 'done' && !note.filing ? done : open).push(note.el);
      arrange(pins, open);
      pins.hidden = !open.length;
    }
    arrange(filed, done);
    // Keep the tray in sight while a note is on its way there.
    const coming = cards.some(({ notes }) => [...notes.values()].some((note) => note.filing));
    tray.hidden = !done.length && !coming;
    write(count, `Archive tray · ${done.length} done`);
  }
  async function file(note, home) {
    const from = note.el.getBoundingClientRect(),
      to = home.count.getBoundingClientRect();
    note.el.style.setProperty('--dx', `${Math.round(to.left + 12 - from.left)}px`);
    note.el.style.setProperty('--dy', `${Math.round(to.top - from.top)}px`);
    await play(note.el, 'filed');
    note.filing = false;
    place(home);
  }

  // Returns the notes that were added or checked off since the last report.
  function plan(card, checklist) {
    const before = card.notes,
      later = checklist?.at > card.at,
      seen = new Map(),
      fresh = [],
      filing = [];
    card.notes = new Map();
    for (const [i, { text, status }] of (checklist?.items ?? []).entries()) {
      const nth = seen.get(text) ?? 0;
      seen.set(text, nth + 1);
      const id = text ? `${nth}:${text}` : i;
      let note = before.get(id);
      if (!note) {
        const face = snapshot(),
          label = node('b', '');
        note = { face, label, el: node('li', '', label, node('span', '', text || `Item ${i + 1}`), face), filing: false };
        if (later && status !== 'done') fresh.push(note);
      } else if (status === 'done' && note.status !== 'done' && later) {
        note.filing = true;
        filing.push(note);
      } else if (status !== 'done') note.filing = false;
      if (note.status !== status) {
        note.el.classList.remove(note.status);
        note.el.classList.add(status);
        note.status = status;
      }
      write(note.label, labels[status]);
      card.notes.set(id, note);
    }
    card.at = checklist?.at ?? 0;
    return { fresh, filing };
  }

  function drape() {
    if (!root.offsetWidth) return;
    const lines = [];
    for (const { from, to, waiting } of cords) {
      if (from !== chosen && to !== chosen) continue;
      const a = cards.get(from)?.el,
        b = cards.get(to)?.el;
      if (!a || !b) continue;
      const x = a.offsetLeft + (a.offsetWidth >> 1), y = a.offsetTop,
        u = b.offsetLeft + (b.offsetWidth >> 1), v = b.offsetTop;
      const path = document.createElementNS(strings.namespaceURI, 'path');
      path.setAttribute('class', waiting ? 'waiting' : 'team');
      // A wait hangs beside the cord of the same pair and ends in a knot.
      const side = waiting ? 14 : 0, lift = waiting ? 18 : 26;
      path.setAttribute('d', `M${x + side} ${y}C${x + side} ${y - lift} ${u + side} ${v - lift} ${u + side} ${v}`);
      lines.push(path);
      if (!waiting) continue;
      const knot = document.createElementNS(strings.namespaceURI, 'path');
      knot.setAttribute('class', 'knot');
      knot.setAttribute('d', `M${u + side - 4} ${v - 8}h8v8h-8z`);
      lines.push(knot);
    }
    strings.replaceChildren(...lines);
    const joined = new Set(cords.filter((c) => c.from === chosen || c.to === chosen).flatMap((c) => [c.from, c.to]));
    for (const [id, { el }] of cards) el.classList.toggle('tied', joined.has(id));
  }
  function choose(target) {
    const el = target?.closest?.('.plan'),
      next = el && [...cards].find(([, card]) => card.el === el)?.[0];
    if (next === chosen) return;
    chosen = next;
    drape();
  }
  // Leaving with the pointer returns to whoever has the focus.
  root.onpointerover = (e) => choose(e.target.closest('.plan') ?? document.activeElement);
  root.onpointerleave = () => choose(root.contains(document.activeElement) && document.activeElement);
  root.addEventListener('focusin', (e) => choose(e.target));
  root.addEventListener('focusout', (e) => root.contains(e.relatedTarget) || choose());
  new ResizeObserver(drape).observe(root);

  function faces() {
    const present = new Map(actors.map((a) => [a.id, a]));
    for (const [id, { face, notes }] of cards) {
      const actor = present.get(id),
        name = names.get(id);
      pose(face, actor, name);
      for (const note of notes.values()) {
        pose(note.face, actor, name);
        note.el.title = name;
      }
    }
  }

  function update(board, crew, shownNames, cast) {
    names = shownNames;
    actors = cast;
    const planned = new Set(board.plans.map((w) => w.id)),
      shown = new Set(planned);
    cords = board.cords.filter((c) => c.waiting || planned.has(c.from) || planned.has(c.to));
    for (const { from, to } of cords) shown.add(from).add(to);
    for (const id of cards.keys()) if (!shown.has(id)) cards.delete(id);

    for (const home of lanes.values()) home.cards = [];
    const moves = [];
    // Leads first. Everyone else keeps the order of the feed.
    const members = [...crew.values()].filter((w) => shown.has(w.id)).sort((a, b) => !!a.parent - !!b.parent);
    for (const w of members) {
      const home = lane(w.project),
        c = card(w.id),
        { checklist } = w;
      home.cards.push(c);
      write(c.name, names.get(w.id));
      write(c.flag, w.approval ? 'Approval open' : w.state === 'blocked' ? 'Question open' : '');
      write(c.progress, checklist ? `${checklist.done}/${checklist.total} done · Last report ${clock.format(checklist.at).replace(/\s/g, '\u00a0')}` : '');
      const open = cords.filter((o) => o.from === w.id && o.waiting).map((o) => names.get(o.to)),
        lead = cords.find((o) => o.to === w.id && !o.waiting);
      write(
        c.relation,
        [lead && `Handed out by ${names.get(lead.from)}`, open.length && `Waiting for ${open.join(', ')}`]
          .filter(Boolean)
          .join('. '),
      );
      c.local.hidden = !checklist?.items?.length || !!checklist.items[0].text;
      moves.push({ home, ...plan(c, checklist) });
    }
    since = board.plans[0]?.checklist.at ?? 0;
    for (const [project, home] of lanes) if (!home.cards.length) lanes.delete(project);
    const order = [...lanes].sort(([a], [b]) => (a < b ? -1 : 1));
    arrange(wall, order.map(([, home]) => home.el));
    for (const [, home] of order) {
      arrange(home.crew, home.cards.map((c) => c.el));
      place(home);
    }
    empty.hidden = order.length > 0;
    write(
      key,
      [
        cords.length && 'Point at a card to see its cords.',
        cords.some((c) => !c.waiting) && 'Gold: work handed out by that lead.',
        cords.some((c) => c.waiting) && 'Blue: a recorded wait, knotted at the teammate waited for.',
      ]
        .filter(Boolean)
        .join(' '),
    );
    for (const { home, fresh, filing } of moves) {
      for (const note of fresh) play(note.el, 'fresh');
      for (const note of filing) file(note, home);
    }
    drape();
    // The room seats its newcomers right after this update.
    queueMicrotask(faces);
  }
  return {
    root,
    update,
    // What changed while nobody was looking is not acted out later.
    clear() {
      cards.clear();
      lanes.clear();
      since = Infinity;
    },
  };
}
