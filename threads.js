// A line is an observed parent relationship, not an estimate of progress.
// A selected worker narrows the map to its ancestors and its own team.
export function teamLinks(workers, selected) {
  const roster = new Map(workers.map((w) => [w.id, w]));
  const lineage = new Set();
  for (let w = roster.get(selected); w && !lineage.has(w.id); w = roster.get(w.parent)) lineage.add(w.id);
  return workers.filter(
    (w) => roster.has(w.parent) && w.id !== w.parent && (!selected || lineage.has(w.id) || w.parent === selected),
  );
}

// A wait has a direction and requires explicit evidence, even within a team.
export function waitLinks(workers, selected) {
  const edges = [];
  for (const w of workers) {
    if (w.absent || w.state === 'offline') continue;
    for (const id of w.waitingFor ?? []) {
      if (w.id === id || (selected && w.id !== selected && id !== selected)) continue;
      edges.push({ parent: w.id, id, wait: true });
    }
  }
  return edges;
}

// The recorded waits around one worker: everyone it waits for, directly or through others,
// and everyone who waits for it. `ends` are the last in the chain, who wait for nobody.
// In a `loop` the worker ends up waiting for itself. Unknown targets are left out.
export function dependencies(workers, id) {
  const present = new Set(workers.map((w) => w.id));
  if (!present.has(id)) return;
  const edges = waitLinks(workers).filter((edge) => present.has(edge.id));
  function reach(from, to) {
    const seen = new Set([id]);
    // A set also visits what is added to it on the way.
    for (const here of seen) for (const edge of edges) if (edge[from] === here) seen.add(edge[to]);
    return seen;
  }
  const ahead = reach('parent', 'id'),
    behind = reach('id', 'parent');
  const links = edges.filter(
    (edge) => (ahead.has(edge.parent) && ahead.has(edge.id)) || (behind.has(edge.parent) && behind.has(edge.id)),
  );
  ahead.delete(id);
  behind.delete(id);
  const waits = new Set(edges.map((edge) => edge.parent));
  return {
    id,
    links,
    ahead: [...ahead],
    behind: [...behind],
    ends: [...ahead].filter((other) => !waits.has(other)),
    loop: [...ahead].some((other) => behind.has(other)),
  };
}

// Dims the room except around the people in `ids`. It is painted small and enlarged, which
// also softens its edges. Signs and requests are drawn later, so they stay bright for everyone.
const coarse = 8;
let shade;
export function dim(ids) {
  return (g, actors, body, X, Y) => {
    shade ??= document.createElement('canvas');
    const { width, height } = g.canvas,
      w = Math.ceil(width / coarse),
      h = Math.ceil(height / coarse),
      mask = shade.getContext('2d');
    if (shade.width !== w || shade.height !== h) {
      shade.width = w;
      shade.height = h;
    }
    mask.globalCompositeOperation = 'copy';
    mask.fillStyle = '#0b1020a6';
    mask.fillRect(0, 0, w, h);
    mask.globalCompositeOperation = 'destination-out';
    mask.fillStyle = '#000';
    for (const actor of actors) {
      if (!ids.has(actor.id)) continue;
      const { x0, x1, y0, y1 } = body(actor),
        left = X(x0 - 26),
        right = X(x1 + 26),
        top = Y(y0 - 20),
        bottom = Y(y1 + 14);
      mask.beginPath();
      mask.ellipse((left + right) / 2 / coarse, (top + bottom) / 2 / coarse, (right - left) / 2 / coarse,
        (bottom - top) / 2 / coarse, 0, 0, Math.PI * 2);
      mask.fill();
    }
    g.save();
    g.imageSmoothingEnabled = true;
    g.drawImage(shade, 0, 0, w * coarse, h * coarse);
    g.restore();
  };
}

// Draw behind labels and selection corners, in the camera's projected pixels.
export function threads(workers, selected) {
  return cords(teamLinks(workers, selected).concat(waitLinks(workers, selected)));
}
export function cords(links) {
  if (!links.length) return;
  const visible = new Map();
  return (g, actors, body, X, Y, px) => {
    visible.clear();
    for (const actor of actors) visible.set(actor.id, actor);
    g.save();
    for (const link of links) {
      const lead = visible.get(link.parent),
        member = visible.get(link.id);
      if (!lead || !member) continue;
      const a = body(lead),
        b = body(member);
      const x = X((a.x0 + a.x1) / 2),
        y = Y(a.feet),
        u = X((b.x0 + b.x1) / 2),
        v = Y(b.feet);
      const lift = Math.min(42 * px, Math.hypot(u - x, v - y) * 0.19) * (link.wait ? -1 : 1);
      const color = link.wait ? '#83e7ff' :
        link.state === 'blocked' || link.state === 'error'
          ? '#ff967b'
          : link.state === 'finished'
            ? '#97ffcf'
            : link.state === 'stopped'
              ? '#bcb1c3'
              : '#ffe59a';
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo((x + u) / 2, (y + v) / 2 + lift, u, v);
      g.setLineDash([]);
      g.lineWidth = 3.5 * px;
      g.strokeStyle = '#122339bf';
      g.stroke();
      if (!link.wait) g.setLineDash([5 * px, 4 * px]);
      g.lineWidth = 1.8 * px;
      g.strokeStyle = color;
      g.stroke();
      g.fillStyle = '#152435';
      g.fillRect(x - 4 * px, y - 4 * px, 8 * px, 8 * px);
      g.fillRect(u - 4 * px, v - 4 * px, 8 * px, 8 * px);
      g.fillStyle = color;
      g.fillRect(x - 2 * px, y - 2 * px, 4 * px, 4 * px);
      g.fillRect(u - 2 * px, v - 2 * px, 4 * px, 4 * px);
      if (link.wait) {
        g.save();
        g.translate((x + u) / 2, (y + v + lift) / 2);
        g.rotate(Math.atan2(v - y, u - x));
        g.beginPath();
        g.moveTo(7 * px, 0);
        g.lineTo(-5 * px, -5 * px);
        g.lineTo(-5 * px, 5 * px);
        g.closePath();
        g.strokeStyle = '#122339';
        g.stroke();
        g.fill();
        g.restore();
      }
    }
    g.restore();
  };
}
