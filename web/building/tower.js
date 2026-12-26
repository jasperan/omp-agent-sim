// Air traffic control: who holds up whom, and trouble the records show between agents.
import { button, elapsed, h, reconcile, setText } from '../panels/attention.js';
import { incidents, kinds, limits } from './incidents.js';
import { waitGraph } from '../crew/waits.js';

export { incidents };

const levels = { high: 'Resolve first', medium: 'Keep an eye on', low: 'Worth knowing' };
const colors = { ink: '#0c2328', ring: '#1f5a57', line: '#7fe6c4', text: '#ffe0a6', stuck: '#ff8f7c', held: '#ffc071', clear: '#8cdcb8' };
const width = 640, height = 300, most = 24;

// How far out a ring lies. The first is a wide one, as most of the names stand on it.
const reach = (ring, rings) => (ring ? (ring + 0.6) / (rings + 0.8) : 0);
// Whoever holds up the others sits in the middle, or on the inner ring if there are
// several. Everyone waiting stands one ring further out for each wait in between.
export function plot(graph) {
  const roots = [...graph.held.keys()].filter((id) => graph.behind(id).circular || !graph.targets.has(id));
  roots.sort((a, b) => graph.behind(b).all.size - graph.behind(a).all.size || (a < b ? -1 : 1));
  const spots = new Map(), queue = [];
  roots.forEach((id, i) => {
    const angle = (i / roots.length) * 2 * Math.PI - Math.PI / 2;
    spots.set(id, { id, ring: roots.length > 1 ? 1 : 0, angle, spread: (2 * Math.PI) / roots.length });
    queue.push(id);
  });
  for (const id of queue) {
    const { ring, angle, spread } = spots.get(id);
    const next = [...graph.behind(id).direct].filter((other) => !spots.has(other)).sort();
    next.forEach((other, i) => {
      const share = spread / next.length;
      spots.set(other, { id: other, ring: ring + 1, angle: angle - spread / 2 + share * (i + 0.5), spread: share });
      queue.push(other);
    });
  }
  const shown = queue.slice(0, most).map((id) => spots.get(id)), rings = Math.max(1, ...shown.map((s) => s.ring));
  for (const spot of shown) {
    const far = reach(spot.ring, rings);
    spot.x = Math.round(width / 2 + Math.cos(spot.angle) * far * (width / 2 - 30));
    spot.y = Math.round(height / 2 + Math.sin(spot.angle) * far * (height / 2 - 14));
  }
  return { spots: shown, rings, hidden: queue.length - shown.length };
}

function draw(canvas, graph, { spots, rings }, selected) {
  const g = canvas.getContext('2d'), at = new Map(spots.map((s) => [s.id, s]));
  g.fillStyle = colors.ink;
  g.fillRect(0, 0, width, height);
  g.lineWidth = 2;
  g.strokeStyle = colors.ring;
  for (let i = 1; i <= rings + 1; i++) {
    const far = Math.min(1, reach(i, rings));
    g.beginPath();
    g.ellipse(width / 2, height / 2, far * (width / 2 - 6), far * (height / 2 - 6), 0, 0, 2 * Math.PI);
    g.stroke();
  }
  g.fillStyle = colors.ring;
  g.fillRect(width / 2 - 1, 0, 2, height);
  g.fillRect(0, height / 2 - 1, width, 2);
  for (const s of spots) for (const id of graph.targets.get(s.id) ?? []) {
    const t = at.get(id);
    if (!t) continue;
    const far = Math.hypot(t.x - s.x, t.y - s.y);
    if (!far) continue;
    // Dots that grow toward the one being waited for.
    g.fillStyle = graph.behind(s.id).circular && graph.behind(t.id).circular ? colors.stuck : colors.line;
    for (let d = 14; d < far - 12; d += 10) {
      const size = 2 + 2 * Math.round((2 * d) / far);
      g.fillRect(Math.round(s.x + ((t.x - s.x) * d) / far - size / 2), Math.round(s.y + ((t.y - s.y) * d) / far - size / 2), size, size);
    }
  }
  g.font = `20px 'After Hours', monospace`;
  g.textBaseline = 'middle';
  // Names go outward from the middle and make room for each other, and are lettered last.
  const tags = [], hits = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const planes = spots.map(({ x, y }) => ({ x: x - 10, y: y - 10, w: 20, h: 20 }));
  for (const { id, x, y } of [...spots].sort((a, b) => a.y - b.y)) {
    const { circular, all } = graph.behind(id), w = graph.people.get(id);
    if (id === selected) {
      g.strokeStyle = colors.text;
      g.strokeRect(x - 12, y - 12, 24, 24);
    }
    // A plane seen from above: wings, body and tail.
    g.fillStyle = circular ? colors.stuck : all.size ? colors.held : colors.clear;
    g.fillRect(x - 2, y - 8, 4, 16);
    g.fillRect(x - 8, y - 2, 16, 4);
    g.fillRect(x - 4, y + 6, 8, 2);
    const label = `${w.name.length > 13 ? `${w.name.slice(0, 12)}…` : w.name}${all.size ? ` ·${all.size}` : ''}`;
    const w2 = Math.ceil(g.measureText(label).width) + 4, sides = x < width / 2 - 4 ? [-1, 1] : [1, -1];
    let tag;
    for (const drop of [0, 22, -22, 44, -44, 66, -66]) for (const side of sides) {
      const next = { label, x: side > 0 ? x + 12 : x - 12 - w2, y: y - 11 + drop, w: w2, h: 22 };
      if (tag || next.x < 0 || next.x + w2 > width || next.y < 0 || next.y + 22 > height) continue;
      if (!tags.some((t) => hits(t, next)) && !planes.some((p) => hits(p, next))) tag = next;
    }
    tags.push(tag ?? { label, x: Math.max(0, Math.min(width - w2, x + 12)), y: y - 11, w: w2, h: 22 });
  }
  g.textAlign = 'left';
  for (const { x, y, w, h } of tags) {
    g.fillStyle = colors.ink;
    g.fillRect(x, y, w, h);
  }
  g.fillStyle = colors.text;
  for (const { label, x, y, h } of tags) g.fillText(label, x + 2, y + h / 2);
}

export function mount(root, { select }) {
  const canvas = h('canvas', 'scope'), caption = h('p', 'scope-note'), status = h('p');
  canvas.width = width;
  canvas.height = height;
  canvas.setAttribute('role', 'img');
  const bays = Object.entries(levels).map(([level, label]) => {
    const list = h('ol', 'strips'), node = h('section', 'bay', h('h3', '', label), list);
    node.dataset.level = level;
    return { level, node, list };
  });
  const heading = h('h3', '', 'Incidents');
  heading.tabIndex = -1;
  const holding = h('tbody'), table = h('table', 'holding',
    h('thead', '', h('tr', '', ...['Agent', 'Waits for', 'Held up directly', 'In all'].map((text) => {
      const cell = h('th', '', text);
      cell.scope = 'col';
      return cell;
    }))), holding);
  const pattern = h('section', '', h('h3', '', 'Holding pattern'), table,
    h('p', 'fine', '“In all” also counts agents who wait for someone who waits. They may have other waits of their own.'));
  const coverage = h('p', 'fine');
  const rules = h('details', 'fine', h('summary', '', 'What the tower looks for'), h('ul', '',
    h('li', '', 'Waits count only when a session records whom it waits for. A handoff alone is not a wait.'),
    h('li', '', `Shared files, older reads and repeated lookups cover the last ${limits.recent / 60_000} minutes. They show an order of events, not a conflict.`),
    h('li', '', 'Reads through a search or a shell command are not tied to a file, so an agent may know more than its strip says.'),
    h('li', '', `A repeated failure is one command failing ${limits.attempts} times in a row. It is costly from $${limits.cost.toFixed(2)} or ${limits.tokens.toLocaleString('en-US')} uncached tokens reported in between.`)));
  const room = h('div', 'coordination', h('figure', 'scope-frame', canvas, caption), heading, status, ...bays.map((bay) => bay.node), pattern, coverage, rules);
  root.append(room);
  let view, drawn, stopped = false;

  const name = (id) => view.workers.find((w) => w.id === id)?.name ?? 'Someone who left';
  function create(item) {
    const lines = h('ol', 'trail'), crew = h('div', 'crew-links'), next = h('p');
    const node = h('li', 'strip', h('details', '', h('summary', '', h('b'), h('span'), h('time')), next, lines, crew));
    node.dataset.kind = item.kind;
    return node;
  }
  function paint(node, item) {
    const [summary, next, lines, crew] = node.firstChild.children, [kind, text, time] = summary.children;
    setText(kind, kinds[item.kind]);
    setText(text, item.text);
    setText(time, item.at ? `${elapsed(view.now - item.at)} ago` : '');
    setText(next, item.next);
    reconcile(lines, item.evidence.map((row, i) => ({ ...row, key: String(i) })),
      () => h('li', '', h('time'), h('span')), (line, { at, id, text }) => {
        setText(line.firstChild, at ? `${elapsed(view.now - at)} ago` : 'Now');
        setText(line.lastChild, `${name(id)} · ${text}`);
      }, heading);
    reconcile(crew, item.ids.filter((id) => view.workers.some((w) => w.id === id)).map((id) => ({ id })),
      ({ id }) => button('', '', () => select(id)), (link, { id }) => setText(link, `Go to ${name(id)}`), summary);
  }
  function row() {
    const link = button('', '');
    return h('tr', '', h('td', '', link), h('td'), h('td'), h('td'));
  }
  function show() {
    const { people, targets, held } = view.graph, seen = view.online || view.demo || view.replay;
    const found = incidents(view), ids = new Set([...held.keys(), ...targets.keys()]);
    setText(status, !seen ? 'The watcher is offline, so nothing can be checked.'
      : found.length ? `${found.length} found in the records. Open a strip for its evidence.`
      : 'No incident found in the records shown here.');
    for (const { level, node, list } of bays) {
      const items = found.filter((item) => item.level === level);
      node.hidden = !items.length;
      reconcile(list, items, create, paint, heading);
    }
    const lined = seen ? [...ids].map((id) => ({ id, ...view.graph.behind(id) })) : [];
    lined.sort((a, b) => b.all.size - a.all.size || name(a.id).localeCompare(name(b.id)));
    pattern.hidden = !lined.length;
    reconcile(holding, lined, row, (node, { id, direct, all }) => {
      const [who, waits, near, total] = node.children;
      setText(who.firstChild, people.get(id).name);
      who.firstChild.onclick = () => select(id);
      setText(waits, [...(targets.get(id) ?? [])].map(name).join(', ') || '—');
      setText(near, String(direct.size));
      setText(total, String(all.size));
    }, heading);
    setText(coverage, view.demo ? 'The demo tells a scripted story. No agent is really waiting.'
      : view.partial ? 'The journal is incomplete, so some incidents may be missing.'
      : view.events?.length ? 'Based on the activity journal and the crew’s recorded waits.'
      : 'No journal is available here, so only waits and recorded edits can be checked.');

    const map = plot(seen ? view.graph : waitGraph([]));
    const sign = JSON.stringify([view.selected, map.spots.map(({ id, x, y }) => [id, x, y, name(id), view.graph.behind(id).all.size, [...(targets.get(id) ?? [])]])]);
    if (sign === drawn) return;
    drawn = sign;
    draw(canvas, view.graph, map, view.selected);
    const text = map.spots.length ? `${map.spots.length} agents on the scope${map.hidden ? `, ${map.hidden} more in the table` : ''}. Dots lead toward the one being waited for.`
      : seen ? 'Clear skies. Nobody records a wait right now.' : 'No signal.';
    setText(caption, text);
    canvas.setAttribute('aria-label', `Radar of recorded waits. ${text}`);
  }
  // The pixel face may arrive after the first picture.
  document.fonts?.ready.then(() => {
    drawn = undefined;
    if (view && !stopped) show();
  });
  return {
    update(next) {
      view = { ...next, graph: waitGraph(next.workers) };
      show();
    },
    destroy() {
      stopped = true;
      room.remove();
    },
  };
}
