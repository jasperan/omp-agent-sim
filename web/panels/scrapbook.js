// The scrapbook on paper: a photo album, one page per resident and the history
// of the office. Everybody goes by the nickname they have in the room.
import { banner, certificate, flat, photograph, plant, souvenir } from './legacy-art.js';
import { dayLength, socialSeat } from './legacy-book.js';
import { accessories, garments } from '../crew/clothes.js';
import { extras as closet } from '../crew/outfits.js';
import { animals } from '../crew/names.js';

const desks = ['Back left', 'Back middle', 'Back right', 'Front left', 'Front middle', 'Front right'];
const pastimes = {
  any: 'Whatever is free', arcade: 'Arcade', nap: 'A nap', sofa: 'Chatting on the sofa',
  coffee: 'Coffee', book: 'Reading by the library', train: 'Train spotting',
};
const roles = { lead: 'Lead', agent: 'Agent', scout: 'Scout', reviewer: 'Reviewer', coder: 'Coder' };
const milestones = {
  shift: 'First finished shift',
  test: 'First confirmed test pass',
  crew: 'Every member of the crew finished',
  friend: 'Found a lunch companion',
  back: 'Returning resident',
  week: 'Seven visits or active days',
  month: 'Thirty visits or active days',
  century: 'One hundred visits or active days',
  comeback: 'Back after a week or more away',
};
const awardNames = {
  days: ['active day', 'active days'],
  completed: ['finished session', 'finished sessions'],
  passed: ['confirmed test pass', 'confirmed test passes'],
  tasks: ['checklist item done', 'checklist items done'],
};
const notes = {
  live: 'Kept in this browser only: nicknames, looks, project names, counts and dates. Never prompts, messages or files.',
  demo: 'Demo scrapbook. Its history is scripted and stays apart from your office.',
  replay: 'Scrapbooks are not part of recordings.',
};

const dates = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
const plural = (n, [one, many]) => `${n} ${n === 1 ? one : many}`;
const visits = ['visit', 'visits'],
  shared = ['shared shift', 'shared shifts'];

function h(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}
function date(day) {
  const at = new Date(day * dayLength),
    node = h('time', '', dates.format(at));
  node.dateTime = at.toISOString().slice(0, 10);
  return node;
}
function drawing(width, height, paint) {
  const canvas = h('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.style.width = `${width * 2}px`;
  canvas.setAttribute('aria-hidden', 'true');
  paint(canvas.getContext('2d'));
  return canvas;
}

// `source()` returns the current records. Nothing is built before the first visit.
export function createScrapbook(source) {
  let dialog, title, note, tabs, body, opener,
    page = 'album',
    signature,
    data;
  // Photos are painted once per outfit and moved from one rendering to the next.
  const photos = new Map();

  function photo(place, row, worn = row.worn.at(-1)) {
    const key = JSON.stringify([place, row.key, row.role, worn]);
    let canvas = photos.get(key);
    if (!canvas) {
      canvas = photograph(h('canvas', 'sb-photo'), row.key, worn, row.role, 2);
      canvas.setAttribute('aria-hidden', 'true');
      photos.set(key, canvas);
    }
    return canvas;
  }
  function turn(to) {
    page = to;
    render();
    body.scrollTop = 0;
    title.focus({ preventScroll: true });
  }
  function link(key, className, to, ...children) {
    const button = h('button', className, ...children);
    button.type = 'button';
    button.dataset.key = key;
    button.onclick = () => turn(to);
    return button;
  }
  const inOffice = (row) => data.present.has(row.key);
  const section = (heading, ...children) => h('section', '', h('h3', '', heading), ...children);

  function album() {
    const rows = [...data.residents.values()].sort(
      (a, b) => inOffice(b) - inOffice(a) || b.last - a.last || (a.alias < b.alias ? -1 : 1),
    );
    if (!rows.length) return [h('p', 'sb-empty', 'Nobody has a page yet. The first resident to work here gets one.')];
    const card = (row) =>
      link(
        row.key, 'sb-card', row.key,
        photo('album', row),
        h('strong', '', row.alias),
        h('small', '', row.project),
        h('small', '', inOffice(row) ? 'In the office' : date(row.last)),
      );
    const done = rows.filter((row) => row.shifts),
      others = rows.filter((row) => !row.shifts);
    const pages = [];
    if (done.length) pages.push(section('Finished a shift here', h('div', 'sb-album', ...done.map(card))));
    if (others.length) pages.push(section('No finished shift recorded yet', h('div', 'sb-album', ...others.map(card))));
    return pages;
  }

  function favorite(row) {
    const most = Math.max(...row.sits);
    if (!most) return 'Not settled yet';
    const seat = row.sits[row.seat] === most ? row.seat : row.sits.indexOf(most);
    // The book counts every desk beyond the regular ones together.
    return seat === socialSeat ? 'Extra desks' : `Desk ${seat + 1} · ${desks[seat]}`;
  }
  function outfitName({ look, garment, accessory, extras }) {
    const more = Object.entries(extras).map(([kind, i]) => closet[kind]?.names[i]);
    return [animals[look], garments[garment], accessory ? accessories[accessory] : '', ...more].filter(Boolean).join(' · ');
  }
  function resident(row) {
    const legacy = data.summarize(row),
      mates = data.mates(row),
      facts = h('dl', 'sb-facts');
    const fact = (label, ...value) => facts.append(h('div', '', h('dt', '', label), h('dd', '', ...value)));
    fact('First recorded', date(row.first));
    fact(inOffice(row) ? 'Last recorded activity' : 'Last seen', date(row.last));
    fact('Time here', [plural(row.days, awardNames.days), row.visits && `${plural(row.visits, visits)} on record`,
      `${plural(row.shifts, ['shift', 'shifts'])} finished`].filter(Boolean).join(' · '));
    fact('Favorite workstation', favorite(row));
    fact('Preferred break', pastimes[row.pastime] ?? pastimes.any);
    const projects = [...new Set([row.project, ...row.projects])];
    fact(projects.length > 1 ? 'Projects visited' : 'Project', projects.join(', '));

    const parts = [
      h('div', 'sb-hero',
        h('figure', '', photo('page', row), h('figcaption', '', row.alias)),
        h('div', '', h('p', 'sb-role', `${roles[row.role] ?? 'Agent'}${inOffice(row) ? ' · in the office now' : ''}`), facts)),
    ];
    if (projects.length > 1)
      parts.push(h('p', 'sb-hint', 'Other projects are those with recorded sessions under the same worker name.'));
    if (legacy.anniversary) parts.unshift(h('p', 'sb-party', `${legacy.anniversary} since the first page of this book!`));

    parts.push(section('Teammates', mates.length
      ? h('div', 'sb-mates', ...mates.map(({ row: mate, n }) =>
          link(`mate-${mate.key}`, 'sb-mate', mate.key, photo('mate', mate),
            h('span', '', h('strong', '', mate.alias), h('small', '', plural(n, shared)),
              n >= data.companions ? h('small', 'sb-friend', 'Lunch companion') : ''))))
      : h('p', 'sb-hint', 'No shared shifts yet. A shift is shared by the members of a crew, and by people who edit the same file.')));

    const marks = Object.entries(row.marks).filter(([kind]) => milestones[kind]).sort(([, a], [, b]) => a - b);
    parts.push(section('Milestones', marks.length
      ? h('ol', 'sb-marks', ...marks.map(([kind, day]) => {
          const item = h('li', '', h('span', '', milestones[kind]), h('small', '', day ? date(day) : 'Before this book began'));
          item.dataset.kind = kind;
          return item;
        }))
      : h('p', 'sb-hint', 'The first ones come with a finished shift, a confirmed test pass or a second visit.')));

    parts.push(section('Wardrobe history', h('ol', 'sb-wardrobe', ...row.worn.toReversed().map((worn, i) =>
      h('li', '', photo(`worn-${i}`, row, worn), h('span', '', outfitName(worn)), h('small', '', date(worn.day)))))));
    return parts;
  }

  function project({ name, days, first, anniversary, ...stats }) {
    const exhibits = h('div', 'sb-exhibits');
    if (stats.banner) exhibits.append(drawing(15, 28, (g) => banner(flat(g, 1), 0, stats.banner)));
    if (stats.souvenir) exhibits.append(drawing(15, 28, (g) => souvenir(g, stats.seed, 7, 26)));
    for (const award of stats.awards) {
      const label = plural(award.n, awardNames[award.kind]);
      exhibits.append(h('figure', '', drawing(11, 14, (g) => certificate(flat(g), 0, award)), h('figcaption', '', label)));
    }
    return h('li', '',
      h('strong', '', name),
      h('small', '', ...(days ? ['Since ', date(first), ` · ${plural(days, awardNames.days)}`] : ['No recorded dates'])),
      anniversary ? h('p', 'sb-party', `${anniversary} since its first recorded day!`) : '',
      exhibits);
  }
  function office() {
    const { office } = data;
    if (!office) return [h('p', 'sb-empty', 'No office history has been recorded yet.')];
    const growth = h('div', 'sb-hero');
    if (office.plant) growth.append(drawing(34, 50, (g) => plant(g, 16, 46, office.plant, 0)));
    growth.append(h('div', '',
      h('p', '', office.days ? h('span', '', `${plural(office.days, awardNames.days)} on record, the first on `, date(office.first), '.') : 'No active days on record.'),
      h('p', 'sb-hint', office.growsAt ? `The plant on the library grows with active days. It changes next at ${office.growsAt}.` : 'The plant on the library is fully grown.'),
      h('p', 'sb-hint', 'Days are UTC dates with recorded activity. Tokens and tool calls earn nothing.')));
    const parts = [section('The office', growth)];
    if (office.anniversary) parts.unshift(h('p', 'sb-party', `${office.anniversary} since the first recorded day of this office!`));
    parts.push(section('Projects', h('ul', 'sb-projects', ...office.projects.map(project))));
    return parts;
  }

  // The part of the records a page shows. An unrelated change redraws nothing.
  function stamp() {
    const row = data.residents.get(page);
    const shown = page === 'office' ? data.office
      : row ? [row, inOffice(row), data.mates(row).map((m) => m.row.alias)]
        : [...data.residents.values()].map((r) => [r.key, r.alias, r.last, !!r.shifts, inOffice(r), r.worn.at(-1)]);
    return JSON.stringify([page, data.mode, data.today, shown]);
  }
  function render() {
    data = source();
    if (page !== 'album' && page !== 'office' && !data.residents.has(page)) page = 'album';
    const next = stamp();
    if (next === signature) return;
    signature = next;
    const replay = data.mode === 'replay',
      row = data.residents.get(page);
    title.textContent = row && !replay ? row.alias : 'Scrapbook';
    note.textContent = notes[data.mode];
    tabs.hidden = replay;
    for (const tab of tabs.children) tab.setAttribute('aria-pressed', tab.dataset.key === `tab-${page}`);
    const focused = body.contains(document.activeElement) ? document.activeElement.dataset.key : undefined;
    body.replaceChildren(...(replay
      ? [h('p', 'sb-empty', 'Go live to open the scrapbook of your office.')]
      : row ? resident(row) : page === 'office' ? office() : album()));
    if (focused) {
      const again = [...body.querySelectorAll('button')].find((b) => b.dataset.key === focused);
      (again ?? title).focus({ preventScroll: true });
    }
  }

  function build() {
    title = h('h2');
    title.id = 'scrapbook-title';
    title.tabIndex = -1;
    note = h('p', 'sb-note');
    const close = h('button', 'sb-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close scrapbook');
    close.onclick = () => dialog.close();
    tabs = h('nav', 'sb-tabs', link('tab-album', '', 'album', 'Photo album'), link('tab-office', '', 'office', 'Office history'));
    tabs.setAttribute('aria-label', 'Scrapbook pages');
    body = h('div', 'sb-body');
    dialog = h('dialog', 'scrapbook', h('div', 'sb-book', h('header', '', title, tabs, close), body, note));
    dialog.setAttribute('aria-labelledby', title.id);
    // Escape closes the book, not the panel behind it.
    dialog.onkeydown = (e) => e.stopPropagation();
    dialog.onclick = (e) => {
      if (e.target === dialog) dialog.close();
    };
    dialog.onclose = () => {
      photos.clear();
      body.replaceChildren();
      signature = undefined;
      // The menu that opened the book may have closed since.
      if (!opener?.checkVisibility?.()) document.getElementById('room')?.focus({ preventScroll: true });
    };
    document.body.append(dialog);
  }

  return {
    open(key) {
      if (!dialog) build();
      if (!dialog.open) opener = document.activeElement;
      page = key ?? 'album';
      signature = undefined;
      render();
      if (!dialog.open) dialog.showModal();
      body.scrollTop = 0;
      title.focus({ preventScroll: true });
    },
    refresh() {
      if (dialog?.open) render();
    },
  };
}
