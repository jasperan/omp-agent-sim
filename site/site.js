// The front page works without this. It adds the office's own lettering, the copy button
// and the demo, which loads only once somebody asks for it.
import { typeface } from './demo/panels/typeface.js';

const face = new FontFace('After Hours', typeface(), { weight: '100 900' });
face.load().then(() => {
  document.fonts.add(face);
  document.documentElement.classList.add('lettered');
}, () => {});

const copy = document.getElementById('copy'), command = document.getElementById('command');
let settle;
copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText(command.textContent);
    copy.textContent = 'Copied';
  } catch {
    getSelection().selectAllChildren(command);
    copy.textContent = 'Press Ctrl+C';
  }
  clearTimeout(settle);
  settle = setTimeout(() => (copy.textContent = 'Copy'), 2000);
};

const glass = document.getElementById('glass'), open = document.getElementById('open');
// Without this script, on a phone or in a new tab it is a plain link to the demo.
open.onclick = (event) => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || matchMedia('(max-width: 720px)').matches) return;
  event.preventDefault();
  glass.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  if (glass.querySelector('iframe')) return;
  const frame = document.createElement('iframe');
  frame.src = 'demo/?light=night&weather=clear&season=winter&at=40';
  frame.title = 'After Hours, live demo';
  frame.allow = 'fullscreen; clipboard-write';
  frame.onload = () => {
    glass.classList.add('open');
    document.getElementById('about').textContent = 'Its crew and their work are made up. Hold Ctrl or ⌘ and scroll to zoom.';
    frame.focus({ preventScroll: true });
  };
  glass.append(frame);
};
