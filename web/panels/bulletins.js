import { hash } from '../crew/profiles.js';
import { teamLinks, waitLinks } from '../scene/threads.js';

// Each project keeps one color of washi tape, on the wall and on the panel.
const tapes = ['#ff8271', '#4fc4a0', '#ffbe5c', '#69b2e6', '#a78ce2', '#ec86ae', '#a9c758', '#c9734f'];
export const projectTape = (project) => tapes[hash(project) % tapes.length];

// Recorded relations only: who handed work to whom, and who waits for whom.
// OMP logs no order between checklist items, so none is tied between them.
function relations(workers) {
  const present = workers.filter((w) => !w.absent),
    ids = new Set(present.map((w) => w.id));
  return [...teamLinks(present), ...waitLinks(present).filter((link) => ids.has(link.id))].map(({ parent, id, wait }) => ({
    from: parent,
    to: id,
    waiting: wait === true,
  }));
}

// Only retained, successful operations are joined. Two different timestamps
// do not establish an overlap in time, much less a conflict.
export function bulletins(workers) {
  const files = new Map(), letters = new Map(), runs = [], plans = [], pins = [], owners = [];
  let archived = 0;
  for (const w of workers) {
    if (w.report) runs.push(w);
    if (w.checklist) plans.push(w);
    for (const edit of w.edits ?? []) {
      let file = files.get(edit.key);
      if (!file) {
        file = { key: edit.key, name: edit.name, authors: new Map(), at: edit.at };
        files.set(edit.key, file);
      }
      file.at = Math.max(file.at, edit.at);
      if (!(file.authors.get(w.id)?.at >= edit.at)) file.authors.set(w.id, { worker: w, at: edit.at });
    }
    for (const letter of w.mail ?? []) letters.set(`${letter.from}:${letter.to}:${letter.at}`, letter);
  }
  plans.sort((a, b) => b.checklist.at - a.checklist.at);
  // `owners` runs parallel to `pins`. Finished notes lie in the archive tray.
  for (const w of plans) {
    for (const { status } of w.checklist.items ?? []) {
      if (status === 'done') archived++;
      else if (pins.length < 10) {
        pins.push(status);
        owners.push(w);
      }
    }
  }
  runs.sort((a, b) => b.report.at - a.report.at);
  const shared = [...files.values()].filter((f) => f.authors.size > 1).sort((a, b) => b.at - a.at);
  return { pins, owners, archived, cords: relations(workers), plans, shared, runs, letters };
}

export const flightTime = 3200;
export function postOffice() {
  const seen = new Map();
  let flying = [], previous;
  return function deliveries(letters, now, reset) {
    if (reset) {
      flying = [];
      seen.clear();
    }
    for (const [id, at] of seen) if (now - at > 5000) seen.delete(id);
    flying = flying.filter((item) => now - item.start < flightTime);
    for (const [id, letter] of letters) {
      if (now - letter.at > 5000) continue;
      if (seen.has(id)) {
        // A later inbound record upgrades the same flight, not a second send.
        if (letter.received) {
          const item = flying.find((f) => f.from === letter.from && f.to === letter.to && f.at === letter.at);
          if (item) item.received = true;
        }
        continue;
      }
      if (!reset && now < letter.at) continue;
      seen.set(id, letter.at);
      if (reset) continue;
      // Sometimes the inbound side is visible first. The matched pair replaces
      // that row with the sender's timestamp; don't mistake it for another send.
      if (letter.received && previous) {
        let replaced = false;
        for (const [key, old] of previous) {
          if (old.received && !letters.has(key) && old.from === letter.from && old.to === letter.to && Math.abs(old.at - letter.at) <= 500) {
            replaced = true;
            break;
          }
        }
        if (replaced) continue;
      }
      flying.push({ ...letter, start: now });
    }
    previous = letters;
    return flying;
  };
}

// Draw spokes from the selected file to its editors, not an all-to-all mesh.
export function fileMap(file) {
  if (!file) return;
  const points = [];
  return (g, actors, body, X, Y, px) => {
    points.length = 0;
    let x = 0, y = 0;
    for (const actor of actors) {
      if (!file.authors.has(actor.id)) continue;
      const a = body(actor), u = X((a.x0 + a.x1) / 2), v = Y(a.feet);
      x += u;
      y += v;
      points.push([u, v]);
    }
    if (points.length < 2) return;
    x = Math.round(x / points.length);
    y = Math.round(y / points.length + 20 * px);
    g.save();
    g.beginPath();
    for (const [u, v] of points) {
      g.moveTo(x, y);
      g.lineTo(u, v);
    }
    g.strokeStyle = '#162035';
    g.lineWidth = 4 * px;
    g.stroke();
    g.strokeStyle = '#82f7ed';
    g.lineWidth = 2 * px;
    g.stroke();
    g.translate(x, y);
    g.scale(px, px);
    g.fillStyle = '#172437';
    g.fillRect(-8, -10, 16, 20);
    g.fillStyle = '#94f3e7';
    g.fillRect(-6, -8, 12, 16);
    g.fillStyle = '#246673';
    g.fillRect(-4, -4, 8, 2);
    g.fillRect(-4, 0, 6, 2);
    g.restore();
  };
}
