// Bookmarks on moments worth another look. Storage keeps a time and the viewer's own note,
// nothing about the work. The snapshots around a moment stay in this page's memory.
import { bookmarks } from './bookmarks.js';

const store = 'after-hours:moments',
  most = 50,
  clipsKept = 6,
  noteLength = 120;
const before = 45_000,
  after = 60_000;

// The snapshots from shortly before `at` until shortly after it. Nothing when the
// recording starts later than the moment itself.
export function clip(frames, at) {
  if (!frames.length || frames[0].at > at || frames.at(-1).at < at - before) return;
  const from = Math.max(0, frames.findLastIndex((f) => f.at <= at - before)),
    to = frames.findLastIndex((f) => f.at <= at + after);
  return frames.slice(from, to + 1);
}

function read(text) {
  try {
    const rows = JSON.parse(text);
    if (!Array.isArray(rows)) return [];
    return rows
      .filter((row) => Number.isSafeInteger(row?.at) && row.at > 0 && row.at < 8.64e15)
      .map(({ at, note }) => ({ at, note: typeof note === 'string' ? note.slice(0, noteLength) : '' }))
      .slice(0, most);
  } catch {
    return [];
  }
}

// `api.storage` changes with the source on show, so a demo or replay keeps its own list.
export function createMoments(api) {
  const clips = new Map(), // `source:at` -> snapshots, oldest first
    settling = new Set();
  let source = 'live',
    text,
    rows = [];
  const key = (at) => `${source}:${at}`;
  function list() {
    const saved = api.storage[store];
    if (saved !== text) {
      text = saved;
      rows = read(saved ?? '[]');
    }
    return rows;
  }
  function save(next) {
    text = JSON.stringify(next);
    rows = next;
    try {
      api.storage[store] = text;
      return true;
    } catch {
      return false;
    }
  }
  function capture(at) {
    const frames = clip(api.frames(), at);
    if (!frames) return;
    clips.set(key(at), frames);
    if (clips.size > clipsKept) clips.delete(clips.keys().next().value);
  }
  return {
    list,
    // Tells whether the moment is new and kept beyond this page.
    add(at, note = '') {
      at = Math.round(at);
      if (list().some((row) => row.at === at)) return { added: false };
      capture(at);
      settling.add(key(at));
      const next = [{ at, note: note.trim().slice(0, noteLength) }, ...list()].sort((a, b) => b.at - a.at).slice(0, most);
      return { added: true, saved: save(next) };
    },
    remove(at) {
      clips.delete(key(at));
      settling.delete(key(at));
      save(list().filter((row) => row.at !== at));
    },
    frames: (at) => clips.get(key(at)) ?? clip(api.frames(), at),
    // What the recording itself says went wrong or asked for someone, newest first.
    found: () =>
      bookmarks(api.frames())
        .filter(({ kind }) => kind !== 'pass' && kind !== 'handoff')
        .slice(-12)
        .reverse(),
    // Takes the snapshots that followed a moment, once they have been recorded.
    update(view) {
      source = view.demo ? 'demo' : view.replay ? 'replay' : 'live';
      for (const each of settling) {
        const [from, at] = each.split(':');
        if (from !== source || view.now < Number(at) + after) continue;
        settling.delete(each);
        capture(Number(at));
      }
    },
  };
}
