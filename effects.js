// The office's large effects: a paper plane when a lead hands out work, and the lights at
// a desk whose tests passed or failed. Each follows a recorded change. They play one at a
// time, and those that waited too long are left out.
import { box, disc, line } from './workbench.js';
import { door, project } from './campus.js';

export const lengths = { handoff: 1900, passed: 1500, failed: 1100 };
const fresh = 5_000,
  newborn = 10_000,
  patience = 7_000,
  most = 4;

export function createStage() {
  let known,
    waiting = [],
    playing = null;
  return {
    // Reads a snapshot. The first one, and any after a `reset`, only shows how things stand.
    note(workers, now, reset = false) {
      const quiet = reset || !known,
        before = known,
        present = new Set(workers.filter((w) => !w.absent).map((w) => w.id));
      known = new Map();
      if (quiet) {
        waiting = [];
        playing = null;
      }
      for (const w of workers) {
        const was = before?.get(w.id);
        // Losing the feed is no news about anybody.
        if (w.absent || w.state === 'offline') {
          if (was) known.set(w.id, was);
          continue;
        }
        const { report } = w;
        known.set(w.id, { report: report?.at });
        if (quiet || waiting.length >= most) continue;
        if (!was && present.has(w.parent) && now - (w.events[0]?.at ?? w.at) < newborn)
          waiting.push({ kind: 'handoff', id: w.id, from: w.parent, asked: now });
        else if (was && report && report.at !== was.report && now - report.at < fresh)
          waiting.push({ kind: report.outcome === 'passed' ? 'passed' : 'failed', id: w.id, asked: now });
      }
    },
    // What plays now, as { kind, id, from, k } with `k` from 0 to 1, or null. Nothing new
    // begins while something else of that size is on show.
    at(now, busy = false) {
      if (playing && (now < playing.start || now - playing.start >= lengths[playing.kind])) playing = null;
      if (!playing && !busy) {
        waiting = waiting.filter((item) => now >= item.asked && now - item.asked < patience);
        const next = waiting.shift();
        if (next) playing = { ...next, start: now };
      }
      return playing && { ...playing, k: (now - playing.start) / lengths[playing.kind] };
    },
    clear() {
      known = undefined;
      waiting = [];
      playing = null;
    },
  };
}

const ink = '#201c37',
  paper = '#fff3cd',
  gold = '#ffc170';
// From the lead's paws to wherever the new subagent is, which may still be the elevator.
export function paperPlane(g, { from, id, k }, actors, seatAt) {
  const place = (who) => {
    const a = actors.find((a) => a.id === who);
    if (a) return a.walk ? [a.walk.x, a.walk.y] : seatAt(a.seat);
  };
  const start = place(from);
  if (!start) return;
  const [x, y] = start,
    [u, v] = place(id) ?? project(door),
    rise = Math.min(74, 26 + Math.hypot(u - x, v - y) * 0.2),
    X = (t) => x + (u - x) * t,
    Y = (t) => y - 40 + (v - y) * t - rise * 4 * t * (1 - t);
  const t = k * k * (3 - 2 * k);
  g.save();
  g.globalAlpha = Math.min(1, k * 8, (1 - k) * 8);
  for (let i = 1; i < 12; i++) {
    const at = t - i * 0.028;
    if (at > 0 && i % 2) box(g, Math.round(X(at)), Math.round(Y(at)), 2, 2, i < 6 ? gold : '#ffc17088');
  }
  const ahead = Math.min(1, t + 0.02),
    dir = u < x ? -1 : 1,
    tilt = Math.round(Math.max(-4, Math.min(4, ((Y(ahead) - Y(t)) / (Math.abs(X(ahead) - X(t)) || 1)) * 4)));
  g.translate(Math.round(X(t)), Math.round(Y(t)));
  g.scale(dir, 1);
  // A folded dart: the far wing, the near wing and the keel between them.
  line(g, -8, -4 - tilt, 9, tilt, 4, ink);
  line(g, -7, 4 - tilt, 9, tilt, 5, ink);
  line(g, -7, -4 - tilt, 8, tilt, 2, '#d9cba6');
  line(g, -6, 3 - tilt, 8, tilt, 3, paper);
  line(g, -6, 1 - tilt, 7, tilt, 1, '#c98350');
  g.restore();
  if (k > 0.86) {
    g.save();
    g.globalAlpha = (1 - k) * 7;
    disc(g, Math.round(u), Math.round(v - 40), 9, 6, '#ffc17066');
    g.restore();
  }
}
