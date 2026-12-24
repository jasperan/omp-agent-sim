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
export function projector(display, exit) {
  const seek = el('seek'), play = el('play'), stampEl = el('timecode');
  let frames, index, time, playing = false, partial;
  function toggle(on) {
    playing = on;
    play.textContent = on ? 'Pause' : 'Play';
  }
  function show(to, reset) {
    index = to;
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
    open(data) {
      frames = data.frames;
      partial = data.truncated;
      seek.max = frames.length - 1;
      play.disabled = frames.length < 2;
      el('transport').hidden = false;
      show(0, true);
      play.focus();
    },
    advance(elapsed) {
      if (!playing) return;
      time = Math.min(frames.at(-1).at, time + elapsed * 1000 * Number(el('speed').value));
      let to = index;
      while (to + 1 < frames.length && frames[to + 1].at <= time) to++;
      if (to !== index) show(to, false);
    },
  };
}
