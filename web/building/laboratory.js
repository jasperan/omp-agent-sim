// The Oracle laboratory: how often shortened results had to be opened again, what that
// took back, and what else the journal says about the turns they were in.
import { percent, span, tokens, usd } from './economy.js';
import { candidates, interval, maxPairs, measure, measures, mismatch, outcomes, readPairs, recovery, repeats, summarize, usesShortening, writePairs } from './recovery.js';
import { away, basis, choice, field, figures, make, nameOf, options, periods, periodStart, refill, roster, stylesheet, table, when } from './ledger-dom.js';
import { demoEvents } from './economy-demo.js';
import { monitor } from './traffic-monitor.js';
import { benchmark, clear } from './benchmark.js';
import { rankedCategories } from '../categories.js';
import { usageView } from './omp-usage.js';
import { providerLimits } from './limits.js';
import { box, disc } from '../scene/workbench.js';
import { palette } from '../scene/infrastructure.js';

const { ink, paper, honey, mint, coral, steel, metal, glass } = palette;
const some = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const signed = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}`;
const few = 5; // Below this a rate is left out: one case more would turn it around.
const rate = (k, n) => {
  if (!n) return '—';
  if (n < few) return `${k} of ${n}`;
  const [low, high] = interval(k, n);
  return make('span', {}, percent(k, n), make('small', {}, `${k} of ${n} · 95% ${Math.round(low * 100)}–${Math.round(high * 100)}%`));
};

const width = 384, height = 84;
// Three vessels on one scale: what was removed, what came back, and what is left.
function drawBench(g, { gross, returned }) {
  const most = Math.max(gross, returned, 1), net = gross - returned;
  box(g, 0, 0, width, height, '#1b1838');
  for (let y = 6; y < 62; y += 8) for (let x = (y / 2) % 16; x < width; x += 16) box(g, x, y, 15, 7, '#221e44');
  box(g, 0, 68, width, 3, honey);
  box(g, 0, 71, width, 13, '#a8663f');
  for (let x = 10; x < width; x += 58) box(g, x, 75, 40, 1, '#4a2c33');
  const vessel = (x, amount, color) => {
    const fill = Math.round((40 * Math.max(0, amount)) / most);
    box(g, x - 23, 16, 47, 52, ink);
    box(g, x - 22, 17, 45, 50, '#2c2a55');
    box(g, x - 26, 14, 53, 3, glass);
    if (amount > 0) {
      box(g, x - 20, 66 - Math.max(1, fill), 41, Math.max(1, fill), color);
      box(g, x - 20, 66 - Math.max(1, fill), 41, 1, paper);
    }
    for (let i = 1; i < 5; i++) box(g, x + 14, 66 - i * 10, 7, 1, glass);
    box(g, x - 18, 21, 2, 38, '#5d5f96');
  };
  vessel(78, gross, mint);
  vessel(192, returned, coral);
  vessel(306, net, net < 0 ? coral : '#ffe27a');
  for (const [x, plus] of [[135, false], [249, true]]) {
    box(g, x - 6, 40, 13, 2, paper);
    if (plus) box(g, x - 6, 45, 13, 2, paper);
  }
  for (const x of [22, 362]) {
    box(g, x - 1, 26, 3, 42, steel);
    disc(g, x, 24, 6, 5, metal);
    disc(g, x, 24, 4, 3, gross ? honey : steel);
  }
}

export function mount(root, api, tab = 'monitor') {
  let group = 'categories';
  let view, events = [], drawn, period = 'week', runs = [], listed;
  const notice = make('p', { className: 'eco-basis' }), canvas = make('canvas', { width, height }), g = canvas.getContext('2d'),
    vessels = make('figcaption'), counter = make('div'), breakdown = make('div', { className: 'eco-scroll' }),
    measured = make('div'), again = make('div'), ended = make('div'), pairs = make('div');
  canvas.setAttribute('role', 'img');

  const first = make('select'), second = make('select'), same = make('input', { type: 'checkbox', required: true }),
    add = make('button', { type: 'submit' }, 'Compare'), hint = make('p', { className: 'eco-quiet', role: 'status' });
  const form = make('form', { onsubmit(e) {
    e.preventDefault();
    const a = runs.find((t) => t.id === first.value), b = runs.find((t) => t.id === second.value);
    if (!a || !b || mismatch(a, b).length) return;
    const list = readPairs(api.storage);
    if (list.some((p) => p.a.id === a.id && p.b.id === b.id)) return void (hint.textContent = 'You already compared these two.');
    if (list.length >= maxPairs) return void (hint.textContent = `Remove a pair first. There is room for ${maxPairs}.`);
    if (!save([...list, { a: measure(a), b: measure(b) }])) return;
    same.checked = false;
    api.announce('Pair added');
  } }, field('Without shortening', first), field('With shortening', second),
    make('label', { className: 'eco-check' }, same, make('span', {}, 'Both were given the same task, from the same starting point')), add, hint);
  first.onchange = () => partners();
  function save(list) {
    try {
      writePairs(api.storage, list);
    } catch {
      hint.textContent = 'This browser didn’t save the pair. Check that site storage is allowed.';
      return false;
    }
    compared();
    return true;
  }

  const officeCounts = make('div'), sharedInputs = make('section', {},
    make('h3', {}, 'Tokens saved by input'), officeCounts);
  const publishedResults = make('section', {}, make('h3', {}, 'Measured on a public benchmark'), measured);
  const eco = make('div', { className: 'eco' },
    notice, sharedInputs,
    make('section', {}, make('div', { className: 'eco-bar' }, make('h3', {}, 'Where tokens were saved'),
      choice('Period', periods, period, (id) => {
        period = id;
        render();
      }),
      choice('Group savings', [['categories', 'By input'], ['tools', 'By tool']], group, id => {
        group = id;
        render();
      })), breakdown),
    make('section', {}, make('h3', {}, 'Were the originals needed?'), make('figure', {}, canvas, vessels)),
    make('section', {}, counter),
    publishedResults,
    make('section', {}, make('h3', {}, 'Repeated actions'), again),
    make('section', {}, make('h3', {}, 'How the turns ended'), ended),
    make('section', {}, make('h3', {}, 'Paired runs'),
      make('p', {}, 'Run the same task twice, once with Oracle Vector Agent off and once on, then pair the two turns here. Only finished turns from the same checkout, with the same role and models, can be paired.'),
      form, pairs));
  const screen = make('div', { className: 'trace' }), traffic = monitor(screen);
  const quota = make('section', { className: 'quota' }), history = make('div'), usage = make('div', {}, quota, history);
  const limits = providerLimits(quota), sessions = usageView(history);
  function select(id) {
    if (view) root.parentElement.scrollTop = 0;
    tab = id;
    eco.hidden = tab !== 'savings';
    traffic.bar.hidden = screen.hidden = tab !== 'monitor';
    usage.hidden = tab !== 'usage';
    if (screen.hidden) traffic.stop();
    if (usage.hidden) limits.stop();
    if (view) update(view);
  }
  const tabs = choice('Laboratory view', [['monitor', 'Request monitor'], ['savings', 'Savings lab'], ['usage', 'OMP usage']], tab, select);
  published();
  root.append(stylesheet(), make('link', { rel: 'stylesheet', href: new URL('../styles/traffic.css', import.meta.url).href }),
    make('div', { className: 'trace-switch' }, tabs, traffic.bar), screen, eco, usage);
  select(tab);

  function counts({ all, unmatched, failed, delay }) {
    const net = all.gross - all.returned;
    drawBench(g, all);
    canvas.setAttribute('aria-label', all.shortened ? `${tokens(all.gross)} tokens removed, ${tokens(all.returned)} read back, ${tokens(net)} net` : 'Three empty vessels');
    const key = (color, name, note) => {
      const mark = make('i');
      mark.style.background = color;
      return make('span', {}, mark, make('b', {}, name), make('small', {}, note));
    };
    if (!all.shortened) {
      refill(vessels, make('p', {}, 'The vessels are empty: no shortened result was recorded in this period.'));
      return refill(counter, make('p', { className: 'eco-quiet' }, unmatched
        ? `${some(unmatched, 'original')} read back, but the shortening is not in the journal, so no rate can be given.`
        : 'Install the Oracle Vector Agent plugin with npm run oracle:install. Results it shortens, and originals that are opened again, are counted from then on.'));
    }
    refill(vessels, key(mint, 'Removed', `${tokens(all.gross)} tokens`), key(coral, 'Read back', `${tokens(all.returned)} tokens`),
      key(net < 0 ? coral : '#ffe27a', 'Net', `${tokens(net)} tokens`));
    const notes = [
      all.matchable < all.shortened && `${some(all.shortened - all.matchable, 'shortened result')} without a receipt number left out of the rate.`,
      all.unsized && `${some(all.unsized, 'shortened result')} did not record how much was removed.`,
      all.unmeasured && `${some(all.unmeasured, 'read-back')} had no token count, so the net is an upper bound.`,
      unmatched && `${some(unmatched, 'read-back')} could not be matched to a shortened result.`,
      failed && `${some(failed, 'attempt')} to open an original failed.`,
      view.partial && 'The journal has gaps. Originals opened during them are missing here.',
    ].filter(Boolean);
    refill(counter, figures([
      ['Originals opened again', rate(all.opened, all.matchable), all.opened ? `${some(all.readBacks, 'read')} in all` : 'None so far'],
      ['Reduction', all.sized ? percent(all.sizedSaved, all.original) : 'Not recorded', all.sized < all.shortened ? `Original size known for ${all.sized} of ${all.shortened}` : 'Of the original tool tokens, before read-backs'],
      ['Overhead', all.gross ? percent(all.returned, all.gross) : '—', `Of what was removed came back${all.elapsedMs ? `, in ${span(all.elapsedMs)} of reading` : ''}`],
      ['Cost more than it removed', some(all.costly, 'result'), 'Read back in more tokens than were saved'],
      delay !== undefined && ['Until first opened', span(delay), 'Median'],
    ]), ...notes.map((note) => make('p', { className: 'eco-quiet' }, note)));
  }
  const nothing = (text) => make('p', { className: 'eco-quiet' }, text);
  function byInput(rows) {
    if (!rows.length) return refill(breakdown, nothing('No tool has had a result shortened in this period.'));
    const title = group === 'tools' ? 'Tool' : 'Input category';
    const high = rows[0].gross;
    const columns = [[title], ['Results', true], ['Original', true], ['Delivered', true], ['Removed', true], ['Read back', true], ['Net', true], ['Reopened', true], ['Reduction', true]];
    const output = table(`Tokens by ${title.toLowerCase()} · original and delivered counts require recorded sizes`, columns,
      rows.map(r => {
        const bar = make('i');
        bar.style.width = `${high ? 100 * r.gross / high : 0}%`;
        const name = make('div', { className: 'saved-rank' }, r.tool || 'Not recorded', bar);
        const sized = r.sized === r.shortened;
        const amount = (n, prefix = '') => make('span', { title: n.toLocaleString('en-US') + ' tokens' }, prefix + tokens(n));
        const net = r.gross - r.returned;
        return [name, tokens(r.shortened), sized ? amount(r.original) : '—', sized ? amount(r.original - r.sizedSaved) : '—',
          r.unsized === r.shortened ? '—' : amount(r.gross, r.unsized ? '≥' : ''), amount(r.returned, r.unmeasured ? '≥' : ''),
          r.unsized || r.unmeasured ? '—' : make('b', { data: { tone: net < 0 ? 'bad' : 'good' } }, amount(net)),
          rate(r.opened, r.matchable), sized ? percent(r.sizedSaved, r.original) : '—'];
      }));
    output.className = 'saved-table';
    for (const row of output.tBodies[0].rows) {
      for (const cell of row.cells) cell.dataset.label = columns[cell.cellIndex][0];
    }
    refill(breakdown, output);
  }
  function published() {
    const { version, date, agent, model, tasks, runs, source, solved, rows } = benchmark;
    const columns = [['Used by all runs'], ['Without', true], ['With', true], ['Saved', true], ['Change', true]];
    const output = table(`Totals of ${runs} runs without and ${runs} with Oracle Vector Agent`, columns, rows.map((r) => {
      const amount = (n) => (r.money ? usd(n) : make('span', { title: `${n.toLocaleString('en-US')} tokens` }, tokens(n)));
      const sure = clear(r);
      return [make('span', {}, r.label, r.note && make('small', {}, r.note)), amount(r.without), amount(r.with), amount(r.without - r.with),
        make('span', {}, make('b', sure ? { data: { tone: r.change < 0 ? 'good' : 'bad' } } : {}, `${signed(r.change)}%`),
          make('small', {}, `${signed(r.interval[0])} to ${signed(r.interval[1])}%${sure ? '' : ' · unclear'}`))];
    }));
    output.className = 'saved-table bench-table';
    for (const row of output.tBodies[0].rows) for (const cell of row.cells) cell.dataset.label = columns[cell.cellIndex][0];
    refill(measured,
      make('p', {}, `Terminal-Bench 2.0, ${tasks} tasks, three times with the plugin and three times without. Version ${version} with ${agent} and ${model}, ${date}. These figures are the same in every office, the demo too.`),
      make('div', { className: 'eco-scroll' }, output),
      make('p', { className: 'eco-quiet' }, `Unclear: the 95% range includes zero, so chance may explain it. ${solved.without} of ${runs} runs were solved without the plugin and ${solved.with} with it${clear(solved) ? '' : ', also unclear'}. Most of these tasks print little; your own savings are above. `,
        make('a', { href: source, target: '_blank', rel: 'noopener' }, 'How it was measured')));
  }
  function repeated(rows) {
    refill(again, ...(rows.length ? [
      make('div', { className: 'eco-scroll' }, table('Actions that came up again later in the same turn',
        [['Tool'], ['After a shortened result', true], ['After a whole result', true]],
        rows.map((r) => [r.tool || 'Not recorded', rate(r.shortened.k, r.shortened.n), rate(r.whole.k, r.whole.n)]))),
      make('p', { className: 'eco-quiet' }, 'The same action by the same worker, later in the turn. Repeating a test after an edit counts too, and long results are the ones that get shortened, so a difference here is not proof of a cause.'),
    ] : [nothing('No repeatable action with a shortened result was recorded in this period.')]));
  }
  function completion(groups) {
    const rows = [['Nothing shortened', groups.whole], ['Shortened, never opened again', groups.untouched], ['Shortened, some opened again', groups.opened]].filter(([, r]) => r.n);
    refill(ended, ...(rows.length ? [
      make('div', { className: 'eco-scroll' }, table('Ended turns by what happened to their tool results',
        [['Turns with'], ['Turns', true], ['Finished', true], ['Ended with passing tests', true]],
        rows.map(([label, r]) => [label, tokens(r.n), rate(r.finished, r.n), r.tested ? rate(r.passed, r.tested) : 'No tests']))),
      make('p', { className: 'eco-quiet' }, 'Longer and harder turns also have more to shorten. These rows describe different work, not the effect of shortening.'),
    ] : [nothing('No turn with a recorded end in this period.')]));
  }

  // ——— Pairs ———
  const label = (turn) => [...new Set([nameOf(view, turn.worker) ?? 'Earlier worker', turn.project, when(turn.from, view.now)])].join(' · ');
  function partners() {
    const a = runs.find((t) => t.id === first.value), fits = a ? runs.filter((b) => !mismatch(a, b).length) : [];
    options(second, fits.map((t) => [t.id, label(t)]));
    second.disabled = same.disabled = add.disabled = !fits.length;
    hint.textContent = !a ? 'No finished turn with reported usage and nothing shortened yet.'
      : fits.length ? '' : 'No finished turn with shortened results matches this one in checkout, role and models.';
  }
  function pairing() {
    runs = candidates(events).toSorted((a, b) => b.to - a.to);
    const plain = runs.filter((t) => !usesShortening(t)), mark = runs.map((t) => `${t.id} ${t.sum.shortened} ${label(t)}`).join('\n');
    if (mark === listed) return;
    listed = mark;
    options(first, plain.map((t) => [t.id, label(t)]));
    first.disabled = !plain.length;
    const chosen = second.value;
    partners();
    if ([...second.options].some((o) => o.value === chosen)) second.value = chosen;
  }
  const show = (key, n) => (n === null ? 'Not reported' : key === 'cost' ? usd(n) : key === 'elapsedMs' ? span(n) : tokens(n));
  const change = (n) => (n === undefined ? '—' : `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n) < 10 ? Math.abs(n).toFixed(1) : Math.round(Math.abs(n))}%`);
  const tested = { passed: 'tests pass', changed: 'edited since tests passed', failed: 'tests fail', none: 'no test' };
  function compared() {
    const list = readPairs(api.storage);
    if (!list.length) return refill(pairs, nothing('No pairs yet.'));
    const summary = list.length > 1 && make('div', { className: 'eco-scroll' }, table(`Change with shortening across ${list.length} pairs`,
      [['Across pairs'], ['Median change', true], ['Lower with shortening', true], ['Higher', true]],
      summarize(list).map((s) => [s.label, change(s.change), s.n ? `${s.lower} of ${s.n}` : '—', s.n ? `${s.higher} of ${s.n}` : '—'])));
    refill(pairs,
      make('div', { className: 'eco-scroll' }, table('Your pairs, each as without → with shortening',
        [['Pair'], ...measures.map(([, name]) => [name, true]), ['Tests, without → with'], ['']],
        list.map(({ a, b }) => [make('span', {}, a.project, make('small', {}, `${a.models} · ${when(a.at, view.now)} and ${when(b.at, view.now)}`)),
          ...measures.map(([key]) => make('span', {}, `${show(key, a[key])} → ${show(key, b[key])}`,
            make('small', {}, a[key] > 0 && b[key] !== null ? change((100 * (b[key] - a[key])) / a[key]) : ''))),
          `${tested[a.verified] ?? 'unknown'} → ${tested[b.verified] ?? 'unknown'}`,
          make('button', { type: 'button', data: { key: `remove ${a.id} ${b.id}` }, aria: { label: `Remove pair in ${a.project}` },
            onclick: () => save(readPairs(api.storage).filter((p) => p.a.id !== a.id || p.b.id !== b.id)) && first.focus() }, 'Remove')]))),
      summary || undefined,
      make('p', { className: 'eco-quiet' }, `${list.length < few ? 'With so few pairs, ordinary variation between runs can explain any difference. ' : ''}Two runs of one task differ even with nothing changed. Alternate which goes first, and add pairs before drawing a conclusion.`));
  }

  function render() {
    const shared = away(view);
    notice.textContent = shared
      ? 'Share of matched tokens removed across the office, before read-backs. Open the local page for individual results and net savings.'
      : basis(view);
    notice.hidden = !notice.textContent;
    for (const part of eco.children) {
      if (part !== notice && part !== publishedResults) part.hidden = part === sharedInputs ? !shared : shared;
    }
    if (shared) {
      const rows = rankedCategories(view.totals?.counter.byCategory);
      if (!rows.length) return refill(officeCounts, nothing('No savings matched to an input yet.'));
      const total = rows.reduce((sum, [, n]) => sum + n, 0);
      return refill(officeCounts, ...rows.map(([name, n]) => {
        const bar = make('i');
        bar.style.width = `${100 * n / rows[0][1]}%`;
        return make('div', { className: 'saved-office-row' }, make('span', {}, name), bar,
          make('b', {}, n.toLocaleString('en-US')), make('span', {}, percent(n, total)));
      }));
    }
    const since = periodStart(period, view.now), found = recovery(events, since);
    counts(found);
    byInput(found[group]);
    repeated(repeats(events, since));
    completion(outcomes(events, since));
    pairing();
    compared();
  }
  function updateLab() {
    events = view.demo ? demoEvents(view.workers, view.now) : view.events;
    const shared = away(view);
    const mark = shared ? JSON.stringify(view.totals?.counter.byCategory) :
      [view.demo, view.replay, view.local, view.partial, new Date(view.now).toDateString(), roster(view)].join('\0');
    if (drawn && drawn.mark === mark && (shared || drawn.events === events)) return;
    drawn = { events, mark };
    render();
  }
  function update(next) {
    view = next;
    if (!screen.hidden) traffic.update(view);
    else if (!eco.hidden) updateLab();
    else {
      limits.update(view);
      sessions.update(view.demo ? { ...view, events: demoEvents(view.workers, view.now) } : view);
    }
  }
  return {
    update,
    destroy() {
      limits.stop();
      sessions.destroy?.();
      traffic.stop();
      root.replaceChildren();
    },
  };
}
