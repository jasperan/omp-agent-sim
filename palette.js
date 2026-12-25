// One box to find any person, room or control by typing. Commands are
// { title, hint, group, words, deep, keep, run }: `deep` ones wait for a search, and all but
// `keep` ones close whatever dialog is open first, so that their result can be seen.
import { h } from './attention.js';

const most = 40;

// Every word typed has to occur. Names that begin with it come first.
export function search(commands, query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return commands.filter((c) => !c.deep).slice(0, most);
  const found = [];
  for (const command of commands) {
    const title = command.title.toLowerCase(),
      rest = `${command.group} ${command.hint ?? ''} ${command.words ?? ''}`.toLowerCase();
    let score = command.deep ? 0 : 0.5;
    for (const word of words) {
      const at = title.indexOf(word);
      const points = at === 0 ? 4 : at > 0 && /[^\p{L}\p{N}]/u.test(title[at - 1]) ? 3 : at > 0 ? 2 : rest.includes(word) ? 1 : 0;
      if (!points) {
        score = 0;
        break;
      }
      score += points;
    }
    if (score) found.push({ command, score });
  }
  return found.sort((a, b) => b.score - a.score).slice(0, most).map(({ command }) => command);
}

export function createPalette(commands, done) {
  const input = h('input'),
    list = h('div', 'find-list'),
    none = h('p', 'find-none', 'Nothing by that name.');
  const label = h('label', 'unseen', 'Find a person, a room or a control');
  input.id = 'find-input';
  label.htmlFor = input.id;
  input.type = 'text';
  input.placeholder = 'Find a person, a room or a control';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-expanded', 'true');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', 'find-list');
  list.id = 'find-list';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Matches');
  none.setAttribute('role', 'status');
  const dialog = h('dialog', 'find', label, input, list, none);
  dialog.setAttribute('aria-label', 'Find anything');
  dialog.setAttribute('closedby', 'any');
  document.body.append(dialog);

  let all = [],
    shown = [],
    at = 0;
  function mark(next) {
    list.children[at]?.setAttribute('aria-selected', 'false');
    at = next;
    const row = list.children[at];
    if (!row) return input.removeAttribute('aria-activedescendant');
    row.setAttribute('aria-selected', 'true');
    row.scrollIntoView({ block: 'nearest' });
    input.setAttribute('aria-activedescendant', row.id);
  }
  function draw() {
    shown = search(all, input.value);
    list.replaceChildren(
      ...shown.map((command, i) => {
        const row = h('div', 'find-row', h('small', '', command.group), h('span', '', command.title), h('kbd', '', command.hint ?? ''));
        row.id = `find-${i}`;
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', 'false');
        row.onclick = () => run(command);
        return row;
      }),
    );
    none.hidden = shown.length > 0;
    list.hidden = !shown.length;
    mark(0);
  }
  // Runs at once, because full screen and the small window need the key press itself.
  function run(command) {
    dialog.close();
    if (!command.keep) for (const other of document.querySelectorAll('dialog[open]')) other.close();
    done(command.run());
  }
  input.oninput = draw;
  dialog.onkeydown = (e) => {
    // The office has shortcuts of its own.
    e.stopPropagation();
    if (e.isComposing) return;
    if (opens(e)) dialog.close();
    else if (e.key === 'Enter') shown[at] && run(shown[at]);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp')
      shown.length && mark((at + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length);
    else return;
    e.preventDefault();
  };
  const opens = (e) => (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k';
  function open() {
    if (dialog.open) return;
    all = commands();
    input.value = '';
    dialog.showModal();
    draw();
    input.focus();
  }
  // Heard before a panel or a form can keep the key to itself.
  function key(e) {
    if (!opens(e) || e.repeat || dialog.open) return;
    e.preventDefault();
    e.stopPropagation();
    open();
  }
  addEventListener('keydown', key, true);
  return {
    open,
    destroy() {
      removeEventListener('keydown', key, true);
      dialog.remove();
    },
  };
}
