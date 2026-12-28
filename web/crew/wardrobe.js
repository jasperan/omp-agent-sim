import { sprite, colors } from './workers.js';
import { keepsake, box } from '../scene/workbench.js';

import { animals } from './names.js';
import { garments, accessories, accessory, clothes, faceware } from './clothes.js';
import {
  closet, decode, dropPreset, earn, encode, extras, extrasFor, goCasual, keepPreset, milestones, setUniform, starters, wear,
} from './outfits.js';

const jackets = ['Lagoon', 'Honey', 'Poppy', 'Iris', 'Tangerine', 'Fern',
  'Rose', 'Chai', 'Lake', 'Lacquer', 'Lilac', 'Jade', 'Brick', 'Denim', 'Toast', 'Slate', 'Orchid', 'Matcha'];
const objects = ['Pocket radio', 'Coffee mug', 'Sketchbooks', 'Goldfish', 'Saturn', 'Mushroom lamp'];
const breaks = {
  any: 'Surprise me',
  arcade: 'Arcade',
  nap: 'Nap',
  sofa: 'Chat on the sofa',
  coffee: 'Coffee',
  book: 'Read in the chill annex',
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

// Standing, as in the office, with the bag they take on a walk.
function portrait(canvas, a) {
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, 40, 64);
  g.drawImage(sprite(a), 80, 0, 40, 64, 0, 0, 40, 64);
  clothes(g, { ...a, walk: true }, 19, 40);
  accessory(g, a.accessory, 19, 21);
  faceware(g, a, 19, 21);
}
const commemorative = (i) => extras.special.names[i];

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
  function menuOf(parent, label, entries, change) {
    const menu = h('select');
    for (const [value, name] of entries) menu.add(new Option(name, value));
    menu.onchange = () => change(menu.value);
    parent.append(h('label', '', label, menu));
    return menu;
  }
  const choice = (key, label, entries) =>
    menuOf(root, label, entries, (value) => customize({ [key]: key === 'pastime' ? value : Number(value) }));
  const entries = (labels) => labels.map((label, i) => [i, label]);
  const clothing = choice('garment', 'Clothing', entries(garments));
  const hat = choice('accessory', 'Accessory', entries(accessories));
  const desk = choice(
    'seat',
    'Favorite seat',
    desks.map((name, i) => [i - 1, name]),
  );
  const monitors = choice('monitors', 'Screens', entries(['Desk default', '1 screen', '2 screens', '3 screens']));
  const pastime = choice('pastime', 'On breaks', Object.entries(breaks));
  const note = h('p', 'ah-muted');
  root.append(note);

  // Kept by outfits.js. An empty patch makes the office dress everyone again.
  let id, code;
  const more = h('div');
  const unlocked = h('p', 'ah-unlocked');
  more.append(unlocked);
  const menus = {};
  for (const [field, { label, names }] of Object.entries(extras))
    menus[field] = menuOf(more, label, entries(names), (value) => {
      wear(id, { [field]: Number(value) });
      customize({});
    });
  function action(label, run) {
    const button = h('button', '', label);
    button.type = 'button';
    button.onclick = run;
    return button;
  }
  const say = (text) => {
    if (message.textContent !== text) message.textContent = text;
  };
  function putOn(look) {
    const fits = wear(id, look.extras);
    customize(look.traits);
    say(fits ? '' : 'The commemorative outfit has to be earned first, so it was left out.');
  }

  const sets = h('fieldset', 'ah-sets', h('legend', '', 'Presets'));
  for (const { name, traits, extras } of starters) sets.append(action(name, () => putOn({ traits, extras: { special: 0, ...extras } })));
  const shelf = h('div', 'ah-shelf');
  const keep = action('Save this look', () => {
    (closet(id).presets.includes(code) ? dropPreset : keepPreset)(id, code);
    customize({});
  });
  more.append(sets, shelf, keep);

  const uniform = action('', () => {
    const { uniform, extras } = closet(id);
    setUniform(id, uniform ? null : { outfit: own.outfit, garment: own.garment, patch: extras.patch });
    customize({});
  });
  const joins = h('input');
  joins.type = 'checkbox';
  joins.onchange = () => {
    goCasual(id, !joins.checked);
    customize({});
  };
  const joining = h('label', '', 'Wears the team uniform', joins);
  more.append(uniform, joining);

  const field = h('input', 'ah-code');
  field.maxLength = 60;
  field.spellcheck = false;
  field.autocomplete = 'off';
  // Typing is not a shortcut. Escape still closes the inspector.
  field.onkeydown = (e) => {
    if (e.key !== 'Escape') e.stopPropagation();
    if (e.key === 'Enter') useCode();
  };
  function useCode() {
    const look = decode(field.value);
    if (!look) return say('That is not a complete appearance code.');
    field.value = code;
    putOn(look);
  }
  const copy = action('Copy', async () => {
    field.value = code;
    try {
      await navigator.clipboard.writeText(code);
      say('Copied. It holds the look only: no name, project or session.');
    } catch {
      // Browsers offer the clipboard on secure pages only.
      field.focus();
      field.select();
      say('Selected. Copy it from here.');
    }
  });
  const message = h('p', 'ah-muted');
  message.setAttribute('role', 'status');
  more.append(h('label', '', 'Appearance code', field), h('div', 'ah-codes', copy, action('Wear this code', useCode)), message);
  root.append(more);

  let own, shelved;
  function updateMore(kept) {
    const latest = encode({ ...own, ...kept.extras });
    if (field.value === code || !field.value) field.value = latest;
    code = latest;
    for (const [key, menu] of Object.entries(menus)) menu.value = kept.extras[key];
    [...menus.special.options].forEach((option, i) => {
      const locked = i > 0 && !(kept.earned & (1 << i));
      option.disabled = locked;
      option.text = locked ? `${commemorative(i)} · ${milestones[i].need}` : commemorative(i);
    });
    keep.textContent = kept.presets.includes(code) ? 'Forget this look' : 'Save this look';
    uniform.textContent = kept.uniform ? 'Retire the team uniform' : 'Dress this project’s crew alike';
    joining.hidden = !kept.uniform;
    joins.checked = !kept.casual;
    shelf.hidden = !kept.presets.length;
    if (shelved === kept.presets.join()) return;
    shelved = kept.presets.join();
    shelf.replaceChildren(
      ...kept.presets.map((saved, i) => {
        const canvas = h('canvas'),
          look = decode(saved);
        canvas.width = 40;
        canvas.height = 64;
        portrait(canvas, { ...look.traits, lookExtras: look.extras });
        const button = action(canvas, () => putOn(look));
        button.title = `Saved look ${i + 1}: ${animals[look.traits.look]}, ${jackets[look.traits.outfit]}`;
        button.setAttribute('aria-label', button.title);
        return button;
      }),
    );
  }

  let previous;
  function update({ profile, seat, selected, memory }, role) {
    root.hidden = !profile;
    if (!profile) return;
    if (id !== selected) {
      id = selected;
      field.value = unlocked.textContent = '';
      say('');
    }
    const { look, outfit, decor } = profile;
    own = profile;
    const fresh = earn(id, memory),
      kept = closet(id);
    if (fresh.length) unlocked.textContent = `New in the closet: ${fresh.map(commemorative).join(', ')}`;
    unlocked.hidden = !unlocked.textContent;
    more.hidden = !kept;
    const next = JSON.stringify([profile, seat, role, id, kept]);
    if (previous === next) return;
    previous = next;
    caption.textContent = `${animals[look]} · ${jackets[outfit]}`;
    const team = kept?.casual ? undefined : kept?.uniform;
    portrait(preview, { ...profile, role, outfit: team?.outfit ?? outfit, garment: team?.garment ?? profile.garment, lookExtras: extrasFor(id) });
    if (kept) updateMore(kept);
    clothing.value = profile.garment;
    hat.value = profile.accessory;
    for (const { key, i, button } of options) button.setAttribute('aria-pressed', profile[key] === i);
    desk.value = profile.seat;
    monitors.value = profile.monitors;
    pastime.value = profile.pastime;
    const where = seat == null ? 'Away' : `Desk ${seat + 1}`;
    const about = team
      ? 'In the team uniform. Their own clothes are kept for later.'
      : profile.seat >= 0 && profile.seat !== seat
        ? 'Favorite requested when available.'
        : 'Preferences stay in this browser.';
    note.textContent = `${where} · ${about}`;
  }
  return { root, update };
}
