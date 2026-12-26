// Whoever is picked in the office is seen on the way into the panel: a small copy of the
// face goes from the desk to the frame it ends up in.
import { pose, snapshot } from './whiteboard.js';

const side = 64,
  time = 240;

// `from` is a point in the window, `panel` whatever slides in with the `frame` inside it.
export function travel(actor, from, frame, panel) {
  if (!actor || !from || !frame?.getClientRects().length) return;
  const end = frame.getBoundingClientRect(),
    // The panel may still be on its way itself. Aim for where it stops.
    { m41, m42 } = new DOMMatrixReadOnly(getComputedStyle(panel).transform),
    x = end.left - m41 + end.width / 2 - side / 2,
    y = end.top - m42 + end.height * 0.42 - side / 2;
  const face = snapshot();
  face.className = 'traveller';
  pose(face, actor, actor.nickname);
  document.getElementById('office').append(face);
  const options = { duration: time, easing: 'steps(10)' };
  // Visible only while the animation is in effect.
  face
    .animate(
      [
        { visibility: 'visible', transform: `translate(${from.x - side / 2}px, ${from.y - side / 2}px) scale(0.8)` },
        { visibility: 'visible', transform: `translate(${x}px, ${y}px) scale(1.25)` },
      ],
      options,
    )
    .finished.finally(() => face.remove());
  frame.animate([{ opacity: 0 }, { opacity: 0, offset: 0.9 }, { opacity: 1 }], options);
}
