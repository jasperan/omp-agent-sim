import { duration } from '../crew/activity.js';
import { bookmarks, kinds, leap, runUp } from './bookmarks.js';

// An in-page reel for a shared viewer. Keep only the snapshots this page saw;
// no token pulses, assignments, disk storage or reconstruction across outages.
export function reel() {
  const frames = [];
  let size = 0;
  return {
    add(workers, at, length, reset) {
      if (reset) {
        frames.length = 0;
        size = 0;
      }
      if (!workers.length && !frames.length) return;
      frames.push({ workers, at: Math.max(at, frames.at(-1)?.at ?? 0), length });
      size += length;
      while (frames.length > 240 || size > 4_000_000) size -= frames.shift().length;
    },
    get count() { return frames.length; },
    take: () => frames.slice(),
  };
}

const el = (id) => document.getElementById(id);
const stamp = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const titles = { failure: 'Failure', handoff: 'Handoff', approval: 'Approval', input: 'Question', pass: 'Test pass' };
function button(style, label, click) {
  const b = document.createElement('button');
  b.className = style;
  b.textContent = label;
  b.onclick = click;
  return b;
}

// `name` gives a worker's shown name, `focus` turns the office to them.
export function projector(display, exit, { name = () => undefined, focus = () => {} } = {}) {
  const seek = el('seek'), play = el('play'), stampEl = el('timecode');
  let frames, index, time, playing = false, partial;
  let marks = [], skipping = true,
    cursor; // The bookmark playback is running up to

  // Ticks behind the slider, one row per kind.
  const track = document.createElement('div'),
    ticks = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  track.className = 'track';
  ticks.setAttribute('preserveAspectRatio', 'none');
  ticks.setAttribute('aria-hidden', 'true');
  seek.before(track);
  track.append(ticks, seek);

  const cues = document.createElement('div'),
    readout = document.createElement('span');
  cues.className = 'cues';
  cues.setAttribute('role', 'group');
  cues.setAttribute('aria-label', 'Replay bookmarks');
  readout.className = 'cue-readout';
  const back = button('cue', '‹ Bookmark', () => jump(before()));
  back.setAttribute('aria-label', 'Previous bookmark');
  const chips = kinds.map((kind) => {
    const chip = button('cue', '', () => jump(after(kind)));
    chip.dataset.kind = kind;
    return chip;
  });
  const quiet = button('cue', 'Skip quiet', () => {
    skipping = !skipping;
    quiet.setAttribute('aria-pressed', skipping);
  });
  quiet.title = 'Shorten stretches without new snapshots';
  quiet.setAttribute('aria-pressed', skipping);
  cues.append(back, ...chips, quiet, readout);
  el('transport').append(cues);

  const after = (kind) => marks.find((m) => m.kind === kind && m.index > (cursor ?? index));
  const before = () => marks.findLast((m) => m.index < (cursor ?? index));
  function offer() {
    // Stay focusable: a keyboard user may just have used the last one.
    back.setAttribute('aria-disabled', !before());
    for (const chip of chips) chip.setAttribute('aria-disabled', !after(chip.dataset.kind));
  }
  function jump(mark) {
    if (!mark) return;
    // While playing, start just ahead so the moment is acted out.
    const rolling = playing && mark.index > 0;
    show(rolling ? mark.index - 1 : mark.index, true);
    if (rolling) {
      time = Math.max(time, frames[mark.index].at - runUp);
      cursor = mark.index;
      toggle(true);
      offer();
    }
    focus(mark.id);
  }
  function describe() {
    const here = marks.filter((m) => m.index === index);
    const text = here.slice(0, 2).map(({ label, id }) => [label, name(id)].filter(Boolean).join(' · '));
    if (here.length > 2) text.push(`${here.length - 2} more`);
    readout.textContent = text.join(', ');
  }
  function annotate() {
    marks = bookmarks(frames);
    ticks.setAttribute('viewBox', `0 0 ${Math.max(1, frames.length - 1)} ${kinds.length}`);
    ticks.replaceChildren(...kinds.map((kind, row) => {
      const path = document.createElementNS(ticks.namespaceURI, 'path'),
        at = new Set(marks.filter((m) => m.kind === kind).map((m) => m.index));
      path.dataset.kind = kind;
      path.setAttribute('d', [...at].map((i) => `M${i} ${row}v1`).join(''));
      return path;
    }));
    for (const chip of chips) {
      const { kind } = chip.dataset,
        count = marks.filter((m) => m.kind === kind).length;
      chip.textContent = `${titles[kind]} ${count}`;
      chip.setAttribute('aria-label', `Next ${titles[kind].toLowerCase()}, ${count} recorded`);
    }
  }
  function toggle(on) {
    playing = on;
    play.textContent = on ? 'Pause' : 'Play';
    readout.setAttribute('aria-live', on ? 'off' : 'polite');
  }
  function show(to, reset) {
    index = to;
    if (reset || to >= cursor) cursor = undefined;
    const frame = frames[to];
    if (reset) time = frame.at;
    seek.value = to;
    const end = to === frames.length - 1;
    if (end || reset) toggle(false);
    el('previous').disabled = to === 0;
    el('next').disabled = end;
    const label = `${partial ? 'Partial · ' : ''}${stamp.format(frame.at)} · ${to + 1}/${frames.length}`;
    stampEl.textContent = label;
    stampEl.title = new Date(frame.at).toLocaleString();
    seek.setAttribute('aria-valuetext', label);
    display(frame, reset);
    offer();
    describe();
  }
  el('previous').onclick = () => show(index - 1, true);
  el('next').onclick = () => show(index + 1, true);
  seek.oninput = () => show(+seek.value, true);
  play.onclick = () => {
    if (index === frames.length - 1) show(0, true);
    toggle(!playing);
  };
  el('leave-replay').onclick = () => {
    frames = undefined;
    toggle(false);
    el('transport').hidden = true;
    exit();
  };
  return {
    get active() { return !!frames; },
    get playing() { return playing; },
    get at() { return frames && time; },
    get frames() { return frames; },
    open(data) {
      frames = data.frames;
      partial = data.truncated;
      seek.max = frames.length - 1;
      play.disabled = frames.length < 2;
      el('transport').hidden = false;
      annotate();
      // `focus` in the data opens the reel where that worker first appears.
      const start = data.focus ? frames.findIndex((f) => f.workers.some((w) => w.id === data.focus)) : 0;
      show(Math.max(0, start), true);
      if (data.focus && start >= 0) focus(data.focus);
      play.focus();
    },
    advance(elapsed) {
      if (!playing) return;
      time = Math.min(frames.at(-1).at, time + elapsed * 1000 * Number(el('speed').value));
      if (skipping && index + 1 < frames.length) {
        const to = leap(time, frames[index].at, frames[index + 1].at);
        if (to > time) readout.textContent = `Skipped ${duration(Math.round(to - time))} without new snapshots`;
        time = to;
      }
      let to = index;
      while (to + 1 < frames.length && frames[to + 1].at <= time) to++;
      if (to !== index) show(to, false);
    },
  };
}
