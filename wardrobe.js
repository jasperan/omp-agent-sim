import { sprite, colors } from './workers.js';
import { keepsake, box } from './workbench.js';

import { animals } from './names.js';
import { garments, accessories, accessory, clothes } from './clothes.js';

const jackets = ['Lagoon', 'Honey', 'Poppy', 'Iris', 'Tangerine', 'Fern',
  'Rose', 'Chai', 'Lake', 'Lacquer', 'Lilac', 'Jade', 'Brick', 'Denim', 'Toast', 'Slate', 'Orchid', 'Matcha'];
const objects = ['Pocket radio', 'Coffee mug', 'Sketchbooks', 'Goldfish', 'Saturn', 'Mushroom lamp'];
const breaks = {
  any: 'Surprise me',
  arcade: 'Arcade',
  nap: 'Nap',
  sofa: 'Chat on the sofa',
  coffee: 'Coffee',
  book: 'Read by the library',
  train: 'Train spotting',
};
const desks = [
  'Any free desk',
  '1 · Back left',
  '2 · Back middle',
  '3 · Back right',
  '4 · Front left',
  '5 · Front middle',
  '6 · Front right',
];

function jacket(g, i) {
  const [, , , , , l, m, d] = colors[i];
  box(g, 3, 10, 26, 13, '#0f1f30');
  box(g, 7, 7, 18, 19, '#0f1f30');
  box(g, 4, 11, 24, 11, m);
  box(g, 8, 8, 16, 17, d);
  box(g, 9, 9, 14, 14, m);
  box(g, 10, 8, 12, 3, l);
  box(g, 12, 7, 8, 3, d);
  box(g, 15, 11, 2, 12, l);
  box(g, 4, 19, 3, 2, l);
  box(g, 25, 19, 3, 2, l);
}

export function wardrobe(h, customize) {
  const preview = h('canvas');
  preview.width = 40;
  preview.height = 64;
  const caption = h('span');
  const root = h('details', 'ah-wardrobe', h('summary', '', preview, h('span', '', 'Personalize', caption)));
  const options = [];
  function palette(key, label, names, paint) {
    const group = h('fieldset', '', h('legend', '', label));
    root.append(group);
    names.forEach((name, i) => {
      const canvas = h('canvas');
      canvas.width = canvas.height = 32;
      paint(canvas.getContext('2d'), i);
      const button = h('button', '', canvas);
      button.title = name;
      button.setAttribute('aria-label', name);
      button.onclick = () => customize({ [key]: i });
      options.push({ key, i, button });
      group.append(button);
    });
  }
  palette('look', 'Character', animals, (g, look) => g.drawImage(sprite({ look }), 244, 4, 32, 32, 0, 0, 32, 32));
  palette('outfit', 'Fabric color', jackets, jacket);
  palette('decor', 'On the desk', objects, (g, kind) => {
    g.translate(16, 28);
    keepsake(g, kind);
  });
  function choice(key, label, entries) {
    const menu = h('select');
    for (const [value, name] of entries) menu.add(new Option(name, value));
    menu.onchange = () => customize({ [key]: key === 'pastime' ? menu.value : Number(menu.value) });
    root.append(h('label', '', label, menu));
    return menu;
  }
  const entries = (labels) => labels.map((label, i) => [i, label]);
  const clothing = choice('garment', 'Clothing', entries(garments));
  const hat = choice('accessory', 'Accessory', entries(accessories));
  const desk = choice(
    'seat',
    'Favorite seat',
    desks.map((name, i) => [i - 1, name]),
  );
  const pastime = choice('pastime', 'On breaks', Object.entries(breaks));
  const note = h('p', 'ah-muted');
  root.append(note);
  let previous;
  function update({ profile, seat }, role) {
    root.hidden = !profile;
    if (!profile) return;
    const { look, outfit, decor } = profile;
    const next = [look, outfit, decor, profile.garment, profile.accessory, profile.seat, profile.pastime, seat, role].join(':');
    if (previous === next) return;
    previous = next;
    caption.textContent = `${animals[look]} · ${jackets[outfit]}`;
    const g = preview.getContext('2d');
    g.clearRect(0, 0, 40, 64);
    g.drawImage(sprite({ look, outfit, role }), 80, 0, 40, 64, 0, 0, 40, 64);
    clothes(g, profile, 19, 40);
    accessory(g, profile.accessory, 19, 21);
    clothing.value = profile.garment;
    hat.value = profile.accessory;
    for (const { key, i, button } of options) button.setAttribute('aria-pressed', profile[key] === i);
    desk.value = profile.seat;
    pastime.value = profile.pastime;
    const where = seat == null ? 'Away' : seat < 6 ? `Desk ${seat + 1}` : 'Social seating';
    note.textContent = `${where} · ${profile.seat >= 0 && profile.seat !== seat ? 'Favorite requested when available.' : 'Preferences stay in this browser.'}`;
  }
  return { root, update };
}
