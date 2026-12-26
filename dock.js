// How the controls and panels sit on an upright phone: five keys along the bottom, the rest
// in their "More" sheet, and a panel whose height follows the finger.
import { draw } from './icons.js';

const el = (id) => document.getElementById(id);
const phone = matchMedia('(max-width: 720px) and (orientation: portrait)');
// The keys that leave the bar, and the heights a released panel comes to rest at, in percent.
const spare = ['cinema', 'team', 'building', 'scrapbook', 'full'];
const rests = [36, 58, 88],
  least = 20;

export function createDock({ close }) {
  const controls = el('controls'),
    header = el('tokens').parentElement,
    tools = el('more-tools'),
    caption = el('more').querySelector('summary span'),
    grip = el('grip');
  const pairs = spare.map((id) => {
    const node = el(id),
      button = document.createElement('button'),
      icon = document.createElement('canvas'),
      label = document.createElement('span');
    icon.className = 'icon';
    icon.setAttribute('aria-hidden', 'true');
    draw(icon, node.dataset.icon);
    label.textContent = node.querySelector('span').textContent;
    button.append(icon, label);
    button.onclick = () => {
      el('more').open = false;
      node.click();
    };
    tools.append(button);
    return [node, button];
  });
  // What is pressed or missing on the bar is so in the sheet as well.
  el('more').addEventListener('toggle', () => {
    for (const [node, button] of pairs) {
      button.hidden = node.hidden;
      const pressed = node.getAttribute('aria-pressed');
      if (pressed) button.setAttribute('aria-pressed', pressed);
    }
  });
  function arrange() {
    const more = phone.matches ? 'More' : 'Settings';
    if (phone.matches) el('office').append(controls);
    else header.insertBefore(controls, el('tokens'));
    caption.textContent = more;
    const summary = caption.parentElement;
    summary.title = phone.matches ? 'More controls and settings' : 'Office settings';
    summary.setAttribute('aria-label', summary.title);
  }
  phone.onchange = arrange;
  arrange();

  let height = rests[1],
    from;
  function size(percent) {
    height = Math.max(least, Math.min(rests.at(-1), percent));
    el('stage').style.setProperty('--sheet', `${height}%`);
    grip.setAttribute('aria-valuenow', Math.round(height));
  }
  size(height);
  grip.onpointerdown = (e) => {
    if (e.button) return;
    grip.setPointerCapture(e.pointerId);
    from = { y: e.clientY, height };
  };
  grip.onpointermove = (e) => {
    if (from) size(from.height + ((from.y - e.clientY) / el('stage').clientHeight) * 100);
  };
  grip.onpointerup = grip.onpointercancel = () => {
    if (!from) return;
    from = undefined;
    // Pulled well below its lowest place, the panel goes away.
    if (height < rests[0] - 9) {
      size(rests[1]);
      close();
    } else size(rests.reduce((a, b) => (Math.abs(b - height) < Math.abs(a - height) ? b : a)));
  };
  grip.onkeydown = (e) => {
    const way = { ArrowUp: 1, ArrowDown: -1 }[e.key];
    if (!way) return;
    e.preventDefault();
    const next = way > 0 ? rests.find((r) => r > height + 1) : rests.findLast((r) => r < height - 1);
    if (next) size(next);
  };
}
