// One stamp per log record, oldest on the left. No slots for future events.
const stamps = {
  start: ['Started', '#86bee5', [0, 32, 48, 56, 48, 32, 0]],
  ok: ['Completed', '#78eac2', [0, 1, 3, 70, 108, 56, 16]],
  failed: ['Failed', '#ff9079', [0, 99, 54, 28, 54, 99, 0]],
  'tests-passed': ['Tests passed', '#a8ef87', [8, 28, 127, 62, 28, 54, 34]],
  finished: ['Turn finished', '#dfc0ff', [124, 126, 126, 64, 64, 64, 64]],
  stopped: ['Stopped', '#e6acb7', [0, 62, 62, 62, 62, 62, 0]],
  input: ['Asked for input', '#ffd37e', [28, 54, 6, 12, 8, 0, 8]],
  unknown: ['Outcome unknown', '#a4babc', [0, 0, 0, 62, 0, 0, 0]],
};
export function duration(ms) {
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60_000) return `${Math.floor(ms / 100) / 10} s`;
  return `${Math.floor(ms / 60000)}m ${Math.floor(ms / 1000) % 60}s`;
}
export function resultLabel(event) {
  if (event.cue === 'compact') return 'Context compacted';
  const [name] = stamps[event.outcome] ?? stamps.unknown;
  const ms = event.elapsedMs ?? event.durationMs;
  return Number.isFinite(ms) ? `${name} · ${duration(ms)}` : name;
}
export function stamp(canvas, event) {
  const [, color, rows] = stamps[event.outcome] ?? stamps.unknown;
  if (canvas.dataset.outcome !== event.outcome) {
    canvas.dataset.outcome = event.outcome;
    canvas.width = canvas.height = 7;
    const g = canvas.getContext('2d');
    g.fillStyle = color;
    rows.forEach((bits, y) => {
      for (let x = 0; x < 7; x++) if (bits & (64 >> x)) g.fillRect(x, y, 1, 1);
    });
  }
  canvas.title = [new Date(event.at).toLocaleTimeString(), event.tool, event.intent, resultLabel(event)]
    .filter(Boolean)
    .join(' · ');
}
export function createTape(button, select) {
  let previous;
  button.onclick = () => select(previous.id);
  return (worker) => {
    if (previous === worker) return;
    previous = worker;
    const events = worker?.events;
    button.hidden = !events?.length;
    if (button.hidden) return;
    button.setAttribute('aria-label', `Recent actions for ${worker.name}, oldest first. Open details`);
    while (button.children.length > events.length) button.lastChild.remove();
    events.forEach((event, i) =>
      stamp(button.children[i] ?? button.appendChild(document.createElement('canvas')), event),
    );
  };
}
