// Fifteen seconds of a recording: its best few moments one after the other, with everything
// between them left out. Only what the snapshots hold is shown, in the order it happened.
import { bookmarks } from './bookmarks.js';
import { cut } from '../building/cartridge.js';

export const recapTime = 15_000;
const most = 5,
  apart = recapTime / most,
  runIn = 1000; // Shown ahead of each moment.

function moments(frames) {
  // Test runs that passed after the same worker's tests had failed.
  const broken = new Set(),
    fixed = new Set(),
    read = new Map(),
    found = [];
  for (const { workers } of frames)
    for (const { id, events = [] } of workers) {
      for (const e of events) {
        if (e.at <= (read.get(id) ?? 0)) continue;
        const tests = e.cue === 'test-failed' || e.artifact === 'test' || (e.state === 'checking' && e.tool === 'bash');
        if (e.outcome === 'failed' && tests) broken.add(id);
        if (e.outcome === 'tests-passed' && broken.delete(id)) fixed.add(`${id}:${e.at}`);
      }
      read.set(id, Math.max(read.get(id) ?? 0, events.at(-1)?.at ?? 0));
    }
  const add = (score, at, id, text) => found.push({ score, at, worker: id, text });
  for (const { kind, label, at, id } of bookmarks(frames)) {
    if (kind === 'pass') {
      if (fixed.has(`${id}:${at}`)) add(5, at, id, 'A failing test run was fixed');
      else add(3, at, id, 'Tests passed');
    }
    if (label === 'Work handed out') add(2, at, id, 'Work was handed out');
    if (label === 'Subagent turn finished') add(3, at, id, 'A subagent finished');
    if (label === 'Message sent') add(1, at, id, 'A message changed hands');
  }
  // Bookmarks leave out leads who finish. A recap ends with them.
  const told = new Set();
  frames.forEach(({ workers }, i) => {
    for (const w of workers) {
      if (w.parent) continue;
      for (const { at, outcome } of w.events ?? []) {
        if (outcome !== 'finished' || at < frames[Math.max(0, i - 1)].at || told.has(`${w.id}:${at}`)) continue;
        told.add(`${w.id}:${at}`);
        add(4, at, w.id, 'A session finished its turn');
      }
    }
  });
  return found;
}

const times = new Set(['at', 'startedAt', 'approvalAt', 'waitingAt']);
function retime(value, map) {
  if (Array.isArray(value)) return value.map((item) => retime(item, map));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, times.has(key) && Number.isFinite(item) ? map(item) : retime(item, map)]),
  );
}

// `frames` as the office keeps them. Returns new ones that start at the same time and last
// for `recapTime`, with a note at each moment, or nothing where nothing stands out.
export function makeRecap(frames) {
  const start = frames[0]?.at,
    end = frames.at(-1)?.at,
    chosen = [];
  if (!(end > start)) return;
  for (const moment of moments(frames).sort((a, b) => b.score - a.score || b.at - a.at)) {
    if (moment.at < start || moment.at > end) continue;
    // Two of a kind are enough to show a busy evening.
    if (chosen.filter(({ text }) => text === moment.text).length > 1) continue;
    if (chosen.length < most && chosen.every(({ at }) => Math.abs(at - moment.at) >= apart)) chosen.push(moment);
  }
  if (!chosen.length) return;
  chosen.sort((a, b) => a.at - b.at);

  // Each scene is a stretch of the recording, [from, to], and where it lands in the recap.
  const share = recapTime / chosen.length,
    scenes = [];
  let out = start;
  for (const { at } of chosen) {
    const from = Math.max(start, at - runIn, scenes.at(-1)?.to ?? start),
      to = Math.max(from, Math.min(end, at - runIn + share));
    scenes.push({ from, to, out });
    out += to - from;
  }
  // Whatever lies between two scenes happens in no time at the end of the first.
  const map = (at) => {
    const scene = scenes.findLast(({ from }) => at >= from);
    return scene ? scene.out + Math.min(at, scene.to) - scene.from : start - (scenes[0].from - at);
  };
  const shown = scenes.flatMap(({ from, to, out }) =>
    cut(frames, from, to).map(({ at, workers }) => ({ at: out + at - from, workers: retime(workers, map) })),
  );
  if (shown.at(-1).at < start + recapTime) shown.push({ ...shown.at(-1), at: start + recapTime });
  return { frames: shown, notes: chosen.map(({ at, worker, text }) => ({ at: map(at), kind: 'note', text, worker })) };
}
