// The cartridge arcade: record what the office shows, look at exactly what others would
// see, write notes on it and pass it on. The machine always plays the copy that would leave.
import {
  castId, castOf, clipLink, cut, details, lengthOf, limits, linkKey, makeCartridge, parseCartridge, playable, readClip,
} from './cartridge.js';
import { button, clock, createPlayer, h } from './cartridge-player.js';
import { cartridgeSize, drawCartridge } from './cartridge-art.js';
import { lesson, shelf } from './cartridge-lessons.js';
import { standalone } from './cartridge-page.js';
import { oracleShelf } from './arcade-library.js';
import { showcase } from '../demo.js';
import { makeRecap } from '../panels/recap.js';

const largest = 12_000_000; // Bytes of an imported page, most of which is the office itself
const kept = 8;
const modeNames = { public: 'Public', educational: 'Educational', private: 'Private' };
const modeNotes = {
  public: 'Activity only. Workers and projects get numbers, times count from the start, and the words in your notes stay here.',
  educational: 'As anonymous as a public one, with your title, summary, tags and notes.',
  private: 'With your notes and the details you tick below. For people you would show your screen to.',
};

// What was recorded stays in this page until it is closed. The demo has a deck of its own.
const decks = { live: { tapes: [], tape: undefined }, demo: { tapes: [], tape: undefined } };
let serial = 0;

// `master` is the whole recording with every detail. Only `export` copies are played or saved.
function newTape(master, origin, extra) {
  const { title, summary = '', tags = [], mode, notes } = master;
  return {
    key: ++serial, master, origin, title, summary, tags, mode, notes: notes.map((note) => ({ ...note })),
    keep: mode === 'private' ? Object.fromEntries(holds(master).map((key) => [key, true])) : {},
    from: 0, to: lengthOf(master), at: 0, ...extra,
  };
}
// Which of the private details a recording has at all.
function holds({ frames, startedAt }) {
  const found = new Set(startedAt ? ['clock'] : []);
  for (const { workers } of frames)
    for (const w of workers) {
      if (!/^(?:Lead|Agent|Scout|Reviewer|Coder) \d+$/.test(w.name)) found.add('names');
      if (!/^Crew \d+$/.test(w.project)) found.add('projects');
      if (w.intent || w.events.some((e) => e.intent)) found.add('summaries');
      if (w.edits?.some((e) => e.name)) found.add('files');
      if (w.model) found.add('models');
      if (w.usage) found.add('usage');
    }
  return Object.keys(details).filter((key) => found.has(key));
}
function copy(tape, change) {
  const { master, title, summary, tags, mode, keep, notes, from, to } = tape;
  return makeCartridge(cut(master.frames, from, to), {
    title, summary, tags, mode, keep, epoch: master.startedAt ?? 0, scripted: master.scripted,
    notes: notes.filter((note) => note.at >= from && note.at <= to), ...change,
  });
}
const everything = Object.fromEntries(Object.keys(details).map((key) => [key, true]));
const record = (frames) => makeCartridge(frames, { mode: 'private', keep: everything });
function demoShift(now) {
  return Array.from({ length: 160 }, (_, s) => ({ at: now + s * 1000, workers: showcase(s, now + s * 1000).workers }));
}

const slug = (title) => title.toLowerCase().replace(/[^a-z\d]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'recording';
function download(text, name, type) {
  const link = h('a');
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
const load = async (name) => {
  const response = await fetch(new URL(`../${name}`, import.meta.url));
  if (!response.ok) throw new Error('A part of the player could not be read from the office.');
  return response.text();
};

export function mount(root, api) {
  let view = api.getView(),
    deck = decks[view.demo ? 'demo' : 'live'],
    paused,
    closed = false;
  const sheets = ['cartridge.css', 'arcade.css'].map((file) => {
    const sheet = h('link');
    sheet.rel = 'stylesheet';
    sheet.href = new URL(`../styles/${file}`, import.meta.url);
    return sheet;
  });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)'),
    office = document.getElementById('office');
  const still = () => (office ? office.hasAttribute('data-still') : reduced.matches);

  const status = h('p', 'arcade-status');
  status.setAttribute('role', 'status');
  const say = (text, wrong = false) => {
    status.textContent = text;
    status.toggleAttribute('data-wrong', wrong);
  };
  // Runs what a key does. A failure is told in the room and changes nothing.
  const run = (task) => async (event) => {
    const key = event?.currentTarget;
    if (key?.getAttribute?.('aria-busy') === 'true') return;
    key?.setAttribute?.('aria-busy', 'true');
    try {
      await task(event);
    } catch (error) {
      if (!closed) say(error.message, true);
    } finally {
      key?.removeAttribute?.('aria-busy');
    }
  };

  // ---- The shelf
  const rack = h('div', 'arcade-rack'),
    recordKey = button('', 'record', run(() => {
      const frames = source();
      const tape = newTape(record(frames), view.demo ? 'demo' : 'live');
      tape.mode = 'public';
      tape.keep = {};
      keep(tape);
      say(`Recorded ${tape.master.frames.length} snapshots over ${clock(lengthOf(tape.master))}. The machine plays the public copy.`);
    })),
    recapKey = button('Make a 15-second recap', 'recap', run(() => {
      const found = makeRecap(source());
      if (!found) throw new Error('Nothing was finished, passed or handed over yet, so there is nothing to recap.');
      const master = makeCartridge(found.frames, {
        mode: 'private', keep: everything, title: 'End of shift', tags: ['recap'], notes: found.notes,
        summary: view.demo && !view.replay ? 'The best moments of the scripted demo shift.' : 'The best moments this page saw. The time between them is left out.',
      });
      const tape = newTape(master, view.demo ? 'demo' : 'live');
      tape.mode = 'educational';
      tape.keep = {};
      keep(tape);
      if (!still()) player.toggle();
      const n = found.notes.length;
      say(`${n} ${n === 1 ? 'moment' : 'moments'} in 15 seconds, without names. Save it below or play it in the office.`);
    })),
    file = h('input'),
    count = h('small');
  recordKey.type = 'submit';
  Object.assign(file, { type: 'file', name: 'cartridge', accept: '.json,.html,application/json,text/html' });
  file.onchange = run(async () => {
    const [given] = file.files;
    if (given) await take(given);
    file.value = '';
  });
  async function take(given) {
    if (given.size > largest) throw new Error('This file is too large for a cartridge.');
    keep(newTape(parseCartridge(await given.text()), 'file'));
    say('The file was checked and only its data was read. Nothing in it can run.');
  }
  const intake = h('div', 'arcade-intake', recordKey, recapKey, h('label', 'arcade-file', 'Open a cartridge file', file), count);

  function source() {
    if (view.demo && !view.replay) return demoShift(Date.now());
    return api.frames();
  }
  function keep(tape) {
    deck.tapes = [tape, ...deck.tapes].slice(0, kept);
    insert(tape);
  }
  function insert(tape) {
    if (deck.tape) deck.tape.at = position();
    deck.tape = tape;
    fill();
    replay(tape.at);
  }
  function entry(title, mode, hint, chosen, go) {
    const art = h('canvas'),
      key = button('', '', go);
    [art.width, art.height] = cartridgeSize;
    drawCartridge(art, { title, mode });
    key.append(art, h('span', '', title), h('small', '', hint));
    key.setAttribute('aria-pressed', chosen);
    return key;
  }
  const origins = { live: 'Recorded here', demo: 'From the demo', file: 'Opened from a file', link: 'From a link', library: 'From Oracle' };
  function stock() {
    const { tape } = deck;
    const rows = deck.tapes.map((one) =>
      entry(one.title, one.mode, `${origins[one.origin]} · ${modeNames[one.mode]}`, one === tape, () => insert(one)));
    const lessons = shelf.map(({ id, title }) => {
      const key = entry(title, 'educational', 'Oracle lesson', tape?.lesson === id, () => insert(newTape(lesson(id), 'lesson', { lesson: id })));
      key.dataset.lesson = id;
      return key;
    });
    // Rebuilding the row must not take the focus from somebody walking along it.
    const at = [...rack.children].indexOf(document.activeElement);
    rack.replaceChildren(...rows, ...lessons);
    if (at >= 0) rack.children[Math.min(at, rack.children.length - 1)].focus({ preventScroll: true });
  }

  // ---- The machine
  const floor = h('div', 'arcade-floor'),
    rail = h('ol', 'arcade-rail'),
    steps = h('section', 'arcade-steps', h('h3', '', 'Checkpoints'), rail),
    officeKey = button('Play in the office', 'office', run(() => {
      player.pause();
      api.play(playable(copy(deck.tape)));
      api.close();
    }));
  let player, exported;
  const position = () => (player ? player.at + deck.tape.from : 0);
  function replay(at = position()) {
    const { tape } = deck;
    exported = copy(tape);
    player.load(exported, { at: Math.max(0, at - tape.from) });
    checkpoints();
    mark();
  }
  // Which person of the recording the viewer has chosen in the machine.
  function chosen() {
    const { master, from, to } = deck.tape,
      cast = castOf(cut(master.frames, from, to));
    return cast.ids().find((id) => castId(cast.of(id)) === player.selected);
  }
  function checkpoints() {
    const { steps: found, from, to } = deck.tape;
    steps.hidden = !found?.length;
    const order = new Map(found?.map(({ id }, i) => [id, i]));
    rail.replaceChildren(...(found ?? []).map((step, i) => {
      const go = button('', 'checkpoint', () => {
        player.pause();
        player.seek(Math.max(0, step.at - from));
      });
      const parent = order.get(step.parent);
      go.disabled = step.at < from || step.at > to;
      go.append(h('b', '', String(i + 1)), h('span', '', step.label),
        h('small', '', [clock(step.at), parent !== undefined && parent !== i - 1 && `continues from ${parent + 1}`,
          step.next?.length && `next: ${step.next.join(', ')}`].filter(Boolean).join(' · ')));
      return h('li', '', go);
    }));
  }

  // ---- Notes
  const words = h('textarea'),
    here = h('p', 'arcade-here'),
    notes = h('ul', 'arcade-notes');
  Object.assign(words, { name: 'note', rows: 2, maxLength: 400, placeholder: 'What should others notice here?' });
  words.setAttribute('aria-label', 'Note');
  function add(kind, text) {
    const { tape } = deck,
      worker = chosen(),
      at = position();
    if (tape.notes.length >= limits.notes) throw new Error(`A cartridge holds up to ${limits.notes} notes.`);
    tape.notes = [...tape.notes, { at, kind, text, ...(worker && { worker }) }].sort((a, b) => a.at - b.at);
    words.value = '';
    write();
    replay(at);
    say(tape.mode === 'public' ? 'Added. A public cartridge shows where the note is, not its words.' : `Added at ${clock(at)}.`);
  }
  const noteKey = button('Add note', 'note', run(() => {
      if (!words.value.trim()) {
        words.focus();
        throw new Error('Write the note first.');
      }
      add('note', words.value.trim());
    })),
    incidentKey = button('Mark incident', 'bookmark', run(() => add('incident', words.value.trim() || 'Marked for a closer look')));
  function write() {
    const { tape } = deck;
    notes.replaceChildren(...tape.notes.map((note) => {
      const go = button('', '', () => {
          player.pause();
          player.seek(Math.max(0, Math.min(note.at, tape.to) - tape.from));
        }),
        drop = button('Remove', '', () => {
          tape.notes = tape.notes.filter((one) => one !== note);
          write();
          replay();
          words.focus();
        });
      go.append(h('time', '', clock(note.at)), h('span', '', note.text || 'Marked moment'));
      go.dataset.kind = note.kind;
      drop.setAttribute('aria-label', `Remove the note at ${clock(note.at)}`);
      return h('li', '', go, drop);
    }));
    notes.hidden = !tape.notes.length;
  }

  // ---- The label and what it leaves out
  const field = (label, name, props) => {
    const input = Object.assign(h(props.rows ? 'textarea' : 'input'), { name, ...props });
    return { input, row: h('label', 'arcade-field', h('span', '', label), input) };
  };
  const title = field('Title', 'title', { maxLength: 80 }),
    summary = field('Summary', 'summary', { maxLength: 400, rows: 2 }),
    tags = field('Tags', 'tags', { maxLength: 200, placeholder: 'Separated by commas' }),
    mode = h('select'),
    about = h('p', 'arcade-about'),
    choices = h('fieldset', 'arcade-details'),
    part = h('p', 'arcade-part'),
    link = h('input', 'arcade-link');
  mode.name = 'mode';
  mode.append(...Object.entries(modeNames).map(([value, text]) => new Option(text, value)));
  link.readOnly = true;
  link.name = 'link';
  link.hidden = true;
  link.setAttribute('aria-label', 'Link to this moment');
  link.onfocus = () => link.select();
  // Typing is previewed once the field is left, so the picture doesn't jump at every key.
  const relabel = () => {
    const { tape } = deck;
    tape.title = title.input.value.trim() || 'Office recording';
    tape.summary = summary.input.value.trim();
    tape.tags = tags.input.value.split(',').map((tag) => tag.trim()).filter(Boolean).slice(0, 8);
    replay();
    stock();
  };
  for (const { input } of [title, summary, tags]) input.onchange = run(relabel);
  mode.onchange = run(() => {
    deck.tape.mode = mode.value;
    fill();
    replay();
  });
  function fill() {
    const { tape } = deck,
      own = tape.mode === 'private' ? holds(tape.master) : [];
    title.input.value = tape.title;
    summary.input.value = tape.summary;
    tags.input.value = tape.tags.join(', ');
    summary.row.hidden = tags.row.hidden = tape.mode === 'public';
    mode.value = tape.mode;
    about.textContent = modeNotes[tape.mode];
    link.hidden = true;
    choices.hidden = tape.mode !== 'private';
    choices.replaceChildren(h('legend', '', own.length ? 'Include' : 'This recording has no further details to include.'),
      ...own.map((key) => {
        const box = h('input');
        Object.assign(box, { type: 'checkbox', name: 'detail', value: key, checked: !!tape.keep[key] });
        box.onchange = run(() => {
          tape.keep = { ...tape.keep, [key]: box.checked };
          replay();
        });
        return h('label', '', box, details[key]);
      }));
    trim();
    write();
    stock();
  }
  function trim() {
    const { from, to, master } = deck.tape,
      whole = from === 0 && to === lengthOf(master);
    part.textContent = whole ? `The whole recording, ${clock(to)}` : `From ${clock(from)} to ${clock(to)}`;
    allKey.disabled = whole;
  }
  function slice(from, to) {
    const { tape } = deck,
      at = position();
    if (to - from < 1000) throw new Error('A part has to last at least a second. Move to another moment first.');
    Object.assign(tape, { from, to });
    trim();
    replay(Math.max(from, Math.min(at, to)));
  }
  const allKey = button('Use all of it', 'whole', run(() => slice(0, lengthOf(deck.tape.master))));
  const cuts = h('div', 'arcade-keys', button('Start here', 'cut-start', run(() => slice(position(), deck.tape.to))),
    button('End here', 'cut-end', run(() => slice(deck.tape.from, position()))), allKey);

  function text() {
    const json = JSON.stringify(exported);
    if (json.length > limits.bytes) throw new Error('This cartridge is too large. Choose a shorter part.');
    return json;
  }
  const exportKey = button('Save cartridge file', 'export', run(() => {
      download(text(), `${slug(exported.title)}.cartridge.json`, 'application/json');
      say(`Saved a ${exported.mode} cartridge. Any After Hours office can open it.`);
    })),
    pageKey = button('Save as a web page', 'standalone', run(async () => {
      text();
      const cartridge = exported;
      say('Packing the office into one file…');
      download(await standalone(cartridge, load), `${slug(cartridge.title)}.html`, 'text/html');
      if (!closed) say(`Saved a ${cartridge.mode} page. It opens in a browser without After Hours and without a connection.`);
    })),
    linkKeyButton = button('Copy link to this moment', 'link', run(async () => {
      const { tape } = deck;
      // A private title may name what the clip itself leaves out.
      const clip = await clipLink(cut(tape.master.frames, tape.from, tape.to), {
        at: position(), title: tape.mode === 'private' ? 'Office moment' : tape.title,
      });
      // Never the address of a shared viewer: that would hand out its access key.
      const local = ['127.0.0.1', 'localhost'].includes(location.hostname);
      link.value = (local ? location.origin : 'http://127.0.0.1:4317') + '/' + clip.link;
      link.hidden = false;
      const what = `an anonymous clip of ${clip.frames} ${clip.frames === 1 ? 'snapshot' : 'snapshots'}. It opens in an After Hours office on the reader’s own computer.`;
      try {
        await navigator.clipboard.writeText(link.value);
        say(`Copied ${what}`);
      } catch {
        link.focus();
        say(`Copy the link below for ${what}`);
      }
    }));

  const library = oracleShelf({
    getView: () => view,
    say: (message, wrong) => closed || say(message, wrong),
    current: () => {
      text();
      return exported;
    },
    insert(cartridge, extra) {
      if (!closed) keep(newTape(cartridge, 'library', extra));
    },
    lesson: () => deck.tape?.lesson,
  });

  const desk = h('div', 'arcade-desk',
    h('section', '', h('h3', '', 'Write on it'), here, words, h('div', 'arcade-keys', noteKey, incidentKey), notes,
      h('h4', '', 'Use a part'), part, cuts),
    h('section', '', h('h3', '', 'Pass it on'), title.row, h('label', 'arcade-field', h('span', '', 'Who it is for'), mode), about, choices,
      summary.row, tags.row, h('p', 'arcade-about', 'The machine above plays exactly what will be saved.'),
      h('div', 'arcade-keys', exportKey, pageKey, linkKeyButton), link));
  root.append(...sheets, intake, h('div', 'arcade-hall', rack, h('div', '', floor, h('div', 'arcade-keys arcade-out', officeKey), steps)), desk, library.root, status);
  player = createPlayer(floor, { still, onChange: mark });

  function mark() {
    if (!player || !deck.tape) return;
    const at = clock(position()),
      worker = player.selected ? ' about the selected worker' : '',
      message = `Your note goes at ${at}${worker}`;
    if (here.textContent !== message) here.textContent = message;
  }
  root.ondragover = (e) => {
    if ([...e.dataTransfer.items].some(({ kind }) => kind === 'file')) e.preventDefault();
  };
  root.ondrop = run(async (e) => {
    e.preventDefault();
    const [given] = e.dataTransfer.files;
    if (given) await take(given);
  });

  // A link's clip is in the fragment. It leaves the address bar once it was read.
  const opened = run(async () => {
    const { hash } = location;
    if (!hash.startsWith(linkKey)) return;
    history.replaceState(history.state, '', location.pathname + location.search);
    const clip = await readClip(hash);
    if (closed) return;
    keep(newTape(clip, 'link'));
    say('Opened an anonymous clip from the link.');
  });
  addEventListener('hashchange', opened);

  function offer() {
    const frames = view.demo && !view.replay ? undefined : api.frames(),
      n = frames?.length ?? 160;
    recordKey.disabled = recapKey.disabled = n < 2;
    const what = view.replay ? 'Record this replay' : view.demo ? 'Record the demo shift' : 'Record this visit';
    if (recordKey.textContent !== what) recordKey.textContent = what;
    const hint = frames ? `${n} ${n === 1 ? 'snapshot' : 'snapshots'} so far` : 'A scripted shift, not real work';
    if (count.textContent !== hint) count.textContent = hint;
  }
  function settle() {
    if (deck.tape) {
      fill();
      return replay(deck.tape.at);
    }
    // Someone who opens the arcade during a replay came to make a cartridge of it.
    if (view.replay && api.frames().length > 1) return recordKey.click();
    insert(newTape(lesson(shelf[0].id), 'lesson', { lesson: shelf[0].id }));
  }
  paused = still();
  offer();
  settle();
  opened();
  if (api.wantsRecap) {
    api.wantsRecap = false;
    if (recapKey.disabled) say('This page has not seen enough for a recap yet.', true);
    else recapKey.click();
  }

  return {
    update(next) {
      const was = view;
      view = next;
      offer();
      if (still() !== paused) {
        paused = still();
        player.refresh();
      }
      library.update();
      if (was.demo === view.demo) return;
      deck.tape.at = position();
      player.pause();
      deck = decks[view.demo ? 'demo' : 'live'];
      settle();
    },
    destroy() {
      closed = true;
      if (deck.tape) deck.tape.at = position();
      removeEventListener('hashchange', opened);
      library.destroy();
      player.destroy();
    },
  };
}
