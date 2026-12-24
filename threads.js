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

// Draw behind labels and selection corners, in the camera's projected pixels.
export function threads(workers, selected) {
  const links = teamLinks(workers, selected).concat(waitLinks(workers, selected));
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
