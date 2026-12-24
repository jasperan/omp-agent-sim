// Finds the moments worth jumping to in a recording, using only what its
// snapshots hold. `index` is the first snapshot that shows the moment.
export const kinds = ['failure', 'handoff', 'approval', 'input', 'pass'];

function moment(event, worker) {
  if (event.outcome === 'failed')
    return ['failure', event.cue === 'test-failed' ? 'Test failure' : event.tool ? `Failed ${event.tool}` : 'Failed request'];
  if (event.outcome === 'tests-passed') return ['pass', 'Tests passed'];
  if (event.outcome === 'input') return ['input', 'Question asked'];
  if (event.cue === 'delegate') return ['handoff', 'Work handed out'];
  if (event.outcome === 'finished' && worker.parent) return ['handoff', 'Subagent turn finished'];
}

const address = ({ to, at }) => `mail:${to}:${at}`;
// A message first seen on the receiving side later takes its sender's time.
// Tells which new row stands for each of those that vanished.
function moved(mail, before = []) {
  const kept = new Set(mail.map(address)),
    known = new Set(before.map(address)),
    same = new Set();
  for (const old of before) {
    if (!old.received || kept.has(address(old))) continue;
    let nearest;
    for (const letter of mail) {
      const gap = Math.abs(letter.at - old.at),
        key = address(letter);
      if (letter.to !== old.to || gap > 500 || known.has(key) || same.has(key)) continue;
      if (!nearest || gap < nearest.gap) nearest = { gap, key };
    }
    if (nearest) same.add(nearest.key);
  }
  return same;
}

export function bookmarks(frames) {
  const known = new Map(),
    marks = [];
  frames.forEach((frame, index) => {
    const opening = frames[Math.max(0, index - 1)].at;
    for (const worker of frame.workers) {
      const past = known.get(worker.id),
        now = past ?? { told: new Set(), approval: false, mail: undefined };
      const note = (key, kind, label, at) => {
        if (now.told.has(key)) return;
        now.told.add(key);
        // A new face brings along history from before it joined the recording.
        if (past || at >= opening) marks.push({ index, at, kind, label, id: worker.id });
      };
      for (const event of worker.events ?? []) {
        const found = moment(event, worker);
        if (found) note(`${event.at}:${found[0]}:${event.tool}`, ...found, event.at);
      }
      if (worker.mail) {
        for (const key of moved(worker.mail, now.mail)) now.told.add(key);
        for (const letter of worker.mail) note(address(letter), 'handoff', 'Message sent', letter.at);
      }
      // Requests carry no time of their own, so the snapshot's stands in.
      const approval = worker.approval === true;
      if (approval && !now.approval) marks.push({ index, at: frame.at, kind: 'approval', label: 'Approval open', id: worker.id });
      now.approval = approval;
      now.mail = worker.mail;
      known.set(worker.id, now);
    }
  });
  return marks;
}

// Nothing new was recorded between two snapshots. Once people had time to act
// out the first, playback may resume shortly before the second.
const settle = 8000;
export const runUp = 1000;
export const leap = (time, here, next) => (time >= here + settle && time < next - runUp ? next - runUp : time);
