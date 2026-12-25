// The Oracle side of the arcade: cartridges kept in the Library, runs of real LangGraph
// workflows and the checkpoints they left. It stays quiet until somebody opens it, and
// every request follows a key that was pressed.
import { button, h } from './cartridge-player.js';
import { readCartridge } from './cartridge.js';
import { shelf } from './cartridge-lessons.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export function oracleShelf({ getView, say, current, insert, lesson }) {
  const found = h('ul', 'arcade-found'),
    query = h('input'),
    note = h('p', 'arcade-about'),
    open = button('Open the library', 'library', () => connect()),
    inside = h('div', 'arcade-inside'),
    bench = h('section', 'arcade-bench'),
    root = h('section', 'arcade-library', h('h3', '', 'Oracle library'), note, open, inside);
  Object.assign(query, { type: 'search', name: 'query', maxLength: 200, placeholder: 'A release that failed and recovered' });
  query.setAttribute('aria-label', 'Search cartridges by meaning');
  inside.hidden = bench.hidden = true;
  let send, shown = 'cartridges', ready = false, closed = false, turn = 0, sure;

  // Keys wait for the answer. An answer that comes after the room closed is dropped.
  async function ask(action, payload) {
    root.setAttribute('aria-busy', 'true');
    try {
      return await send(action, payload);
    } finally {
      root.removeAttribute('aria-busy');
    }
  }
  const run = (task) => async (event) => {
    event?.preventDefault?.();
    if (root.getAttribute('aria-busy') === 'true') return;
    try {
      await task();
    } catch (error) {
      if (!closed) say(error.message, true);
    }
  };
  const connect = run(async () => {
    send ??= (await import('./vault.js')).requestVault;
    const { enabled, ready: on, reason } = await ask('status', {});
    if (closed) return;
    ready = on === true;
    if (!ready) {
      note.textContent = enabled
        ? `The library isn’t ready. ${reason ?? 'Check the setup in the README, then try again.'}`
        : 'The library is off. Start the server with AFTER_HOURS_VAULT=1 to keep cartridges in your own Oracle AI Database.';
      return;
    }
    inside.hidden = false;
    update();
    await list();
  });

  const tabs = h('div', 'arcade-keys', ...[['cartridges', 'Cartridges'], ['checkpoints', 'Checkpoints']].map(([key, label]) => {
    const tab = button(label, key, run(() => {
      shown = key;
      return list();
    }));
    return tab;
  }));
  const search = h('form', 'arcade-search', query, Object.assign(h('button', '', 'Search'), { type: 'submit' }));
  search.onsubmit = run(() => list());

  async function list() {
    const mine = ++turn,
      kind = shown;
    for (const tab of tabs.children) tab.setAttribute('aria-pressed', tab.dataset.action === kind);
    const { items } = await ask(kind === 'cartridges' ? 'listCartridges' : 'listCheckpoints', { query: query.value.trim() });
    if (closed || mine !== turn) return;
    found.replaceChildren(...items.map(kind === 'cartridges' ? cartridgeRow : checkpointRow));
    if (!items.length)
      found.append(h('li', 'arcade-about', query.value.trim() ? 'Nothing matches.' : kind === 'cartridges'
        ? 'No cartridges yet. Save the one in the machine to begin.' : 'No checkpoints yet. Run a lesson on Oracle to make some.'));
  }
  function row(title, hint, ...keys) {
    return h('li', '', h('div', '', h('strong', '', title), h('small', '', hint)), h('div', 'arcade-keys', ...keys));
  }
  function cartridgeRow({ id, title, mode, savedAt, score, summary }) {
    let armed = false;
    const remove = button('Remove', 'remove', run(async () => {
      if (!armed) {
        armed = true;
        remove.textContent = 'Remove for good';
        return;
      }
      await ask('removeCartridge', { id });
      say('Removed from the library.');
      await list();
    }));
    const hint = [mode, Number.isFinite(savedAt) && day.format(savedAt), Number.isFinite(score) && `${Math.round(score * 100)}% similar`, summary];
    return row(title, hint.filter(Boolean).join(' · '), button('Load', 'load', run(async () => {
      const { cartridge } = await ask('loadCartridge', { id });
      insert(readCartridge(cartridge));
      say('Loaded from Oracle.');
    })), remove);
  }
  const checkpointRow = ({ id, title, steps, at }) =>
    row(title, [Number.isFinite(steps) && plural(steps, 'checkpoint'), Number.isFinite(at) && day.format(at)].filter(Boolean).join(' · '),
      button('View', 'load', run(() => checkpoint(id))));
  async function checkpoint(id) {
    const { cartridge, steps } = await ask('loadCheckpoint', { id });
    insert(readCartridge(cartridge), { steps: steps.map(({ id, at, label, next, parent }) => ({ id, at, label, next, parent })) });
    say('Each step below the machine is a checkpoint that OracleSaver wrote.');
  }

  const save = button('Save the cartridge in the machine', 'save', run(async () => {
    const cartridge = current();
    // A private cartridge takes a second press, for the same content.
    const key = JSON.stringify(cartridge);
    if (cartridge.mode === 'private' && sure !== key) {
      sure = key;
      save.textContent = 'Save with private details';
      return say('This one holds the private details you ticked. Press again to store them in Oracle.');
    }
    const { masked } = await ask('saveCartridge', { cartridge });
    calm();
    say(masked ? `Saved to Oracle. ${plural(masked, 'passage')} that looked like a secret ${masked === 1 ? 'was' : 'were'} masked.` : 'Saved to Oracle.');
    shown = 'cartridges';
    await list();
  }));
  function calm() {
    sure = undefined;
    save.textContent = 'Save the cartridge in the machine';
  }

  // ---- A lesson as a real workflow
  const real = button('Run this lesson on Oracle', 'run', run(async () => {
    const id = lesson();
    work(await ask('startShowcase', { showcase: id }));
  }));
  const statusNames = { waiting: 'Waiting for you', broken: 'Stopped', done: 'Finished' };
  function work(state) {
    if (closed) return;
    const { title, status, ask: question, result, steps } = state;
    const go = (input) => run(async () => work(await ask('continueShowcase', { run: state.run, ...(input !== undefined && { input }) })))();
    const answer = [];
    if (status !== 'done') {
      if (question?.choices?.length) answer.push(h('div', 'arcade-keys', ...question.choices.map((choice) => button(choice, 'answer', () => go(choice)))));
      // Some questions take words of one's own, beside the choices or instead of them.
      if (question && (question.input || !question.choices?.length)) {
        const input = h('input');
        Object.assign(input, { name: 'answer', maxLength: 200, placeholder: typeof question.input === 'string' ? question.input : '' });
        input.setAttribute('aria-label', question.text);
        const form = h('form', 'arcade-search', input, Object.assign(h('button', '', 'Send'), { type: 'submit' }));
        form.onsubmit = (e) => {
          e.preventDefault();
          if (input.value.trim()) go(input.value.trim());
        };
        answer.push(form);
      }
      if (!question) answer.push(h('div', 'arcade-keys', button('Continue', 'answer', () => go())));
    }
    const facts = h('dl', '', ...(result?.facts ?? []).map(({ label, value }) => h('div', '', h('dt', '', label), h('dd', '', String(value)))));
    bench.replaceChildren(h('h4', '', `${title} · ${statusNames[status] ?? status}`),
      h('p', 'arcade-about', `${plural(steps.length, 'checkpoint')} in Oracle`),
      ...(question && status !== 'done' ? [h('p', '', question.text)] : []), ...(result?.lines ?? []).map((line) => h('p', '', line)), facts, ...answer,
      h('div', 'arcade-keys', button('Put this run in the machine', 'load', run(() => checkpoint(state.run)))));
    bench.hidden = false;
  }

  inside.append(h('div', 'arcade-keys', save, real), bench, tabs, search, found);
  function update() {
    const { local } = getView();
    root.hidden = !local;
    open.hidden = ready;
    if (ready) note.textContent = 'Kept in your own Oracle AI Database. Titles, summaries, tags and notes can be searched by meaning.';
    const id = lesson(),
      name = shelf.find((one) => one.id === id)?.title;
    real.disabled = !name;
    real.title = name ? `Runs “${name}” as a LangGraph workflow` : 'Put one of the Oracle lessons in the machine first';
  }
  note.textContent = 'Optional. Keep cartridges in your own Oracle AI Database, search them by meaning, and look inside the checkpoints of real workflows.';
  update();
  return {
    root,
    update,
    destroy() { closed = true; },
  };
}
