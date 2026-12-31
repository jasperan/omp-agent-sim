// Session usage in the laboratory: what Oh My Pi used, from the journal's record of each
// reply. Other runtimes are never added in, and gaps in the record are named.
import { percent, spend, tokens, usd } from './economy.js';
import { away, basis, choice, figures, make, nameOf, options, periods, refill, roster, table, when } from './ledger-dom.js';
import { allPriced, ceiling, changeOf, report } from './omp-totals.js';

const spans = [['hour', 'Last hour'], ...periods];
const measures = [['input', 'Input'], ['output', 'Output'], ['cost', 'Cost']];
const titles = { input: 'Input tokens', output: 'Output tokens', cost: 'Reported cost' };
const groups = [['model', 'Model'], ['project', 'Project'], ['role', 'Role'], ['worker', 'Agent']];
const versus = { hour: 'vs the hour before', day: 'vs yesterday by now', week: 'vs a week earlier' };
const past = { hour: 'The hour before', day: 'Yesterday', week: 'A week earlier' };
const runtimes = { pi: 'Pi', capy: 'Capy', claude: 'Claude Code', codex: 'Codex' };
const parts = [['cached', 'Read from cache'], ['written', 'Written to cache'], ['fresh', 'New input']];
const page = 10;

const some = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const amount = (measure, n) => (measure === 'cost' ? usd(n) : tokens(n));
const priceOf = (sum) => (sum.priced ? spend(sum) : 'cost not reported');
function signed(n, unit = '%') {
  const size = Math.abs(n), text = size < 9.95 ? String(Number(size.toFixed(1))) : Math.round(size).toLocaleString('en-US');
  return text === '0' ? 'No change' : `${n > 0 ? '+' : '−'}${text}${unit}`;
}
const clock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }),
  calendar = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }),
  weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const swatch = (kind) => make('i', { className: 'usage-ink', data: { ink: kind }, aria: { hidden: true } });

export function usageView(root) {
  let view, drawn, r, period = 'week', chosen = 'input', measure = chosen, by = 'model', filters = {}, slot, rove, shown = page;

  const notice = make('p', { className: 'eco-basis' }), said = make('p', { className: 'unseen', role: 'status' });
  const spanChoice = choice('Period', spans, period, (id) => {
    period = id;
    slot = undefined;
    change();
  });
  const pickers = groups.map(([dim, name]) => {
    const node = make('select', { aria: { label: name }, onchange: () => narrow(dim, node.value ? node.value.slice(1) : undefined) });
    return { dim, all: `All ${name.toLowerCase()}s`, node };
  });
  const clear = make('button', { type: 'button', onclick() {
    reset();
    pickers[0].node.focus();
  } }, 'Clear filters');
  const tools = make('div', { className: 'usage-tools', role: 'group', aria: { label: 'Filters' } }, ...pickers.map((p) => p.node), clear);

  const strip = make('section', { className: 'usage-strip', aria: { label: 'Totals' } });
  const heading = make('h3'), scale = make('div', { className: 'usage-scale', aria: { hidden: true } }),
    bars = make('div', { className: 'usage-bars', role: 'group', onkeydown: walk, onclick: pick }),
    axis = make('div', { className: 'usage-axis', aria: { hidden: true } }), legend = make('div', { className: 'usage-legend' }),
    plot = make('div', { className: 'usage-plot' }, scale, bars, axis), flat = make('p', { className: 'usage-none' });
  const readout = make('p', { className: 'usage-read' }),
    before = make('button', { type: 'button', aria: { label: 'Earlier bar' }, onclick: () => step(-1) }, '←'),
    after = make('button', { type: 'button', aria: { label: 'Later bar' }, onclick: () => step(1) }, '→'),
    whole = make('button', { type: 'button', onclick() {
      const key = slot;
      slot = undefined;
      change();
      barOf(key)?.focus();
    } }, 'Whole period'),
    stepper = make('div', { className: 'usage-steps' }, before, after, whole);
  bars.onpointerover = (e) => read(e.target.closest('button')?.dataset.key);
  bars.onpointerleave = () => read();
  bars.addEventListener('focusin', (e) => {
    rove = Number(e.target.dataset.key);
    for (const bar of bars.children) bar.tabIndex = bar === e.target ? 0 : -1;
    read(e.target.dataset.key);
  });
  bars.addEventListener('focusout', () => read());
  const trend = make('section', { className: 'usage-trend' },
    make('div', { className: 'eco-bar' }, heading, choice('Measure', measures, chosen, (id) => {
      chosen = id;
      change();
    })), plot, flat, legend, make('div', { className: 'usage-foot' }, readout, stepper));
  const makeup = make('section', { className: 'usage-makeup' });
  const split = make('div', { className: 'usage-split' }, trend, makeup);

  const ledger = make('div', { className: 'eco-scroll usage-ledger' }), more = make('button', { type: 'button', className: 'usage-more', onclick() {
    const next = r.rows[shown].key;
    shown = Infinity;
    render();
    [...ledger.querySelectorAll('[data-key]')].find((node) => node.dataset.key === `row ${next}`)?.focus();
  } });
  const breakdown = make('section', {}, make('div', { className: 'eco-bar' }, make('h3', {}, 'Where it went'), choice('Group by', groups, by, (id) => {
    by = id;
    shown = page;
    render();
  })), ledger, more);
  const blank = make('section', { className: 'usage-blank' }), notes = make('section', { className: 'usage-notes' });
  const inner = make('div', { className: 'eco usage', hidden: true },
    make('div', { className: 'eco-bar' }, make('h3', {}, 'Session usage'), spanChoice), notice, tools, strip, split, breakdown, blank, notes);
  root.append(make('link', { rel: 'stylesheet', href: new URL('../styles/omp-usage.css', import.meta.url).href }), said, inner);

  // ——— What is asked for ———
  function change() {
    shown = page;
    render();
    said.textContent = r.sum.replies ? `${count(r.sum.replies)}, ${tokens(r.sum.input)} input tokens` : 'No usage';
  }
  function narrow(dim, key) {
    filters = { ...filters, [dim]: key };
    change();
  }
  function reset() {
    filters = {};
    slot = undefined;
    change();
  }
  // In a recording each record is an agent's running total, not a reply.
  const count = (n) => (view.replay ? some(n, 'agent') : some(n, 'reply', 'replies'));
  function label(dim, key) {
    if (dim === 'worker') return nameOf(view, key) ?? 'Earlier agent';
    if (dim === 'role' && key) return key[0].toUpperCase() + key.slice(1);
    return key || (dim === 'model' && view.replay ? 'Several or not reported' : `${groups.find(([id]) => id === dim)[1]} not reported`);
  }
  function choices() {
    for (const picker of pickers) {
      const { dim, all, node } = picker, list = [...r.choices[dim].values()];
      const name = ({ key, at, project }) => (dim !== 'worker' ? label(dim, key) : [label(dim, key), project, !nameOf(view, key) && when(at, view.now)].filter(Boolean).join(' · '));
      if (dim === 'worker') list.sort((a, b) => b.at - a.at);
      else list.sort((a, b) => (a.key < b.key ? -1 : 1));
      const entries = [['', all], ...list.map((item) => [`=${item.key}`, name(item)])], mark = JSON.stringify(entries);
      const value = r.filters[dim] === undefined ? '' : `=${r.filters[dim]}`;
      // Filling an open list again would close it.
      if (picker.mark !== mark) options(node, entries, value);
      else if (node.value !== value) node.value = value;
      picker.mark = mark;
      node.dataset.on = value !== '';
    }
    clear.hidden = !Object.keys(r.filters).length;
  }

  // ——— Totals ———
  function totals() {
    const { sum, before } = r, n = sum.replies, missing = n - sum.priced;
    const against = (key, fallback) => {
      const change = changeOf(key, sum, before);
      return change === undefined ? fallback : `${signed(change)} ${versus[period]}`;
    };
    const each = (value) => (view.replay ? undefined : `${value} per reply`);
    const points = before?.input && sum.input ? (100 * sum.cached) / sum.input - (100 * before.cached) / before.input : undefined;
    refill(strip, figures([
      ['Input tokens', tokens(sum.input), against('input', each(tokens(Math.round(sum.input / n))))],
      ['Output tokens', tokens(sum.output), against('output', each(tokens(Math.round(sum.output / n))))],
      ['Read from cache', percent(sum.cached, sum.input), points === undefined ? `${tokens(sum.cached)} tokens` : `${signed(points, ' pts')} ${versus[period]}`],
      ['Reported cost', spend(sum), !sum.priced ? 'OMP gave no price' : missing ? `${missing.toLocaleString('en-US')} of ${count(n)} without a price` : against('cost', each(usd(sum.cost / n)))],
      [view.replay ? 'Agents' : 'Replies', n.toLocaleString('en-US'), against('replies', `From ${some(r.rows.length, groups.find(([id]) => id === by)[1].toLowerCase())}`)],
    ]));
  }

  // ——— Use over time ———
  const barOf = (key) => [...bars.children].find((bar) => bar.dataset.key === String(key));
  function slotName({ from, to }) {
    if (r.step >= 1440) return weekday.format(from);
    const today = new Date(from).toDateString() === new Date(view.now).toDateString();
    return `${today ? '' : `${weekday.format(from)}, `}${clock.format(from)}–${clock.format(to)}`;
  }
  const describe = ({ sum }) => (sum.replies
    ? `${tokens(sum.input)} input, ${percent(sum.cached, sum.input)} from cache, ${tokens(sum.output)} output, ${priceOf(sum)}, ${count(sum.replies)}` : 'nothing used');
  // The bar under the pointer or the keyboard, or else the one that is picked.
  function read(key) {
    const bucket = r?.buckets.find((b) => String(b.key) === (key ?? String(slot)));
    readout.replaceChildren(...(bucket ? [make('b', {}, slotName(bucket) + (bucket.to > view.now ? ' so far' : '')), ` ${describe(bucket)}`] : ['Select a bar to see that time on its own.']));
  }
  function pick(e) {
    const key = Number(e.target.closest('button')?.dataset.key), bucket = r.buckets.find((b) => b.key === key);
    if (!bucket?.sum.replies) return;
    slot = slot === key ? undefined : key;
    change();
  }
  function walk(e) {
    const last = r.buckets.length - 1, i = r.buckets.findIndex((b) => String(b.key) === e.target.dataset.key);
    const to = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: last }[e.key];
    if (to === undefined || i < 0) return;
    e.preventDefault();
    bars.children[Math.max(0, Math.min(last, to))].focus();
  }
  // From the picked bar to the next one with something in it.
  function neighbor(way) {
    for (let i = r.buckets.findIndex((b) => b.key === slot) + way; r.buckets[i]; i += way) if (r.buckets[i].sum.replies) return r.buckets[i];
  }
  function step(way) {
    slot = neighbor(way).key;
    change();
    const button = way < 0 ? before : after;
    if (button.disabled) (way < 0 ? after : before).focus();
  }
  function draw() {
    const { buckets } = r;
    // An earlier cost that is only a lower bound would make a false mark.
    const ghost = ({ before }) => (before && (measure !== 'cost' || allPriced(before)) ? before[measure] : 0);
    const top = ceiling(Math.max(0, ...buckets.map((b) => Math.max(b.sum[measure], ghost(b)))));
    heading.textContent = `${titles[measure]} over time`;
    plot.hidden = legend.hidden = !top;
    flat.hidden = !!top;
    flat.textContent = measure === 'cost' ? 'OMP recorded no cost for these replies.' : `These replies recorded no ${measure} tokens.`;
    const inks = measure === 'input' ? parts.map(([kind]) => kind).reverse() : [measure];
    const tabbed = [slot, rove].find((key) => buckets.some((b) => b.key === key)) ?? buckets.findLast((b) => b.sum.replies)?.key;
    bars.setAttribute('aria-label', `${titles[measure]} over time. Arrow keys move between bars.`);
    refill(bars, ...buckets.map((b) => {
      const bar = make('button', { type: 'button', tabIndex: b.key === tabbed ? 0 : -1, data: { key: b.key },
        aria: { label: `${slotName(b)}${b.to > view.now ? ' so far' : ''}: ${describe(b)}`, pressed: b.key === slot, ...(!b.sum.replies && { disabled: true }) } });
      for (const kind of inks) {
        const value = b.sum[kind];
        if (!value) continue;
        const piece = swatch(kind);
        piece.style.height = `${(100 * value) / top}%`;
        bar.append(piece);
      }
      if (ghost(b)) {
        const mark = make('i', { className: 'usage-past' });
        mark.style.bottom = `${(100 * ghost(b)) / top}%`;
        bar.append(mark);
      }
      if (measure === 'cost' && b.sum.priced < b.sum.replies) bar.append(make('i', { className: 'usage-gap' }));
      return bar;
    }));
    scale.replaceChildren(...[top, top / 2, 0].map((n) => make('span', {}, n ? amount(measure, n) : '0')));

    const days = r.step >= 180, at = buckets.map((b, i) => i).filter((i) => !days || new Date(buckets[i].key).getHours() === 0);
    const every = Math.ceil(at.length / 4);
    axis.replaceChildren(...at.filter((i, n) => n % every === 0 && (buckets.length - i) / buckets.length > 0.18).map((i) => {
      const tick = make('span', {}, (days ? calendar : clock).format(buckets[i].key));
      tick.style.left = `${(100 * i) / buckets.length}%`;
      return tick;
    }));
    const key = (mark, name) => make('span', {}, mark, name);
    legend.replaceChildren(...(measure === 'input' ? parts : [[measure, titles[measure]]]).map(([kind, name]) => key(swatch(kind), name)),
      ...(buckets.some(ghost) ? [key(make('i', { className: 'usage-past' }), past[period])] : []),
      ...(measure === 'cost' && buckets.some((b) => b.sum.priced < b.sum.replies) ? [key(make('i', { className: 'usage-gap' }), 'Some replies without a price')] : []));

    stepper.hidden = slot === undefined;
    if (!stepper.hidden) {
      before.disabled = !neighbor(-1);
      after.disabled = !neighbor(1);
    }
    const focused = bars.contains(document.activeElement) ? document.activeElement.dataset.key : undefined;
    read(focused);
  }

  // ——— What the input was made of, and how much of the cost is known ———
  function composition() {
    const { sum } = r, n = sum.replies;
    const line = (name, value, share, kind) => make('div', {}, make('dt', {}, kind ? swatch(kind) : '', name), make('dd', {}, value, share ? make('small', {}, share) : ''));
    const gauge = (...pieces) => {
      const bar = make('div', { className: 'usage-gauge', aria: { hidden: true } });
      for (const [kind, value] of pieces) {
        if (!value) continue;
        const piece = swatch(kind);
        piece.style.flexGrow = value;
        bar.append(piece);
      }
      return bar;
    };
    refill(makeup,
      make('h3', {}, 'What was sent'),
      sum.input ? gauge(...parts.map(([kind]) => [kind, sum[kind]])) : '',
      make('dl', {}, ...parts.filter(([kind]) => kind !== 'written' || sum.split).map(([kind, name]) => line(name, tokens(sum[kind]), percent(sum[kind], sum.input), kind))),
      make('h3', {}, 'Cost on record'),
      gauge(['cost', sum.priced / n], ['none', 1 - sum.priced / n]),
      make('dl', {},
        line(view.replay ? 'Agents with a cost' : 'Replies with a cost', `${sum.priced.toLocaleString('en-US')} of ${n.toLocaleString('en-US')}`),
        sum.priced && !view.replay ? line('Average of those', usd(sum.cost / sum.priced)) : ''),
      make('p', { className: 'eco-quiet' }, 'The amount OMP recorded with each reply. It is not a bill, and a plan may charge you differently.'));
  }

  // ——— Breakdown ———
  function accounts() {
    const rows = r.rows.slice(0, shown), all = r.sum[measure], name = groups.find(([id]) => id === by)[1], compared = r.compare === 'ok';
    const counted = !(view.replay && by === 'worker');
    const columns = [[name], [`Share of ${measure}`, true], ['Input', true], ['From cache', true], ['Output', true], counted && [view.replay ? 'Agents' : 'Replies', true],
      ['Reported cost', true], compared && [`${titles[measure].split(' ')[0]} ${versus[period]}`, true]].filter(Boolean);
    const node = table(`OMP usage by ${name.toLowerCase()}, highest ${titles[measure].toLowerCase()} first`, columns, rows.map((row) => {
      const { key, sum } = row, on = r.filters[by] === key, title = label(by, key), change = changeOf(measure, sum, row.before);
      const share = make('span', { className: 'usage-share' }, percent(sum[measure], all), make('span', { aria: { hidden: true } }));
      share.lastChild.style.setProperty('--share', all ? sum[measure] / all : 0);
      const link = make('button', { type: 'button', data: { key: `row ${key}` }, aria: { pressed: on }, title: on ? 'Show all again' : `Show only ${title}`,
        onclick: () => narrow(by, on ? undefined : key) }, title);
      return [by === 'worker' ? make('span', {}, link, make('small', {}, [row.project, !nameOf(view, key) && when(row.at, view.now)].filter(Boolean).join(' · '))) : link,
        share, tokens(sum.input), percent(sum.cached, sum.input), tokens(sum.output), counted && sum.replies.toLocaleString('en-US'), spend(sum),
        compared && (change !== undefined ? signed(change) : row.before.replies ? '—' : 'New')].filter((cell) => cell !== false);
    }));
    for (const row of node.querySelectorAll('tbody tr')) [...row.children].forEach((cell, i) => (cell.dataset.label = columns[i][0]));
    refill(ledger, node);
    more.hidden = r.rows.length <= shown;
    more.textContent = `Show all ${r.rows.length}`;
  }

  // ——— Nothing to show, and what the figures leave out ———
  const others = () => r.others.map(([id, n], i) => `${i ? n.toLocaleString('en-US') : count(n)} from ${runtimes[id] ?? 'another runtime'}`).join(', ');
  function nothing() {
    const button = (text, onclick) => make('button', { type: 'button', onclick }, text);
    if (view.journal && view.journal.since === undefined && !view.events.length && !view.demo && !view.replay)
      return ['Waiting for the journal', 'Usage appears once the office on this computer answers.'];
    if (!r.any) return ['No OMP usage recorded',
      r.untagged ? `The ${view.replay ? 'recording' : 'journal'} holds ${some(r.untagged, 'usage record')} that ${r.untagged === 1 ? 'doesn’t' : 'don’t'} name a runtime, so none can be put down to OMP.`
        : view.replay ? 'Up to this moment, the recording holds no usage from an OMP agent.' : 'Figures appear here after the first reply in an Oh My Pi session.'];
    if (!r.recorded) return ['No OMP usage in this period', 'Earlier replies are still in the journal.', button('Show everything kept', () => {
      spanChoice.children[spans.length - 1].click();
      spanChoice.children[spans.length - 1].focus();
    })];
    if (!r.sum.replies) return ['No usage matches these filters', 'OMP was used in this period, but not in this combination.', button('Clear filters', () => {
      reset();
      pickers[0].node.focus();
    })];
  }
  function remarks() {
    const { sum, untagged, recorded, compare } = r, named = recorded + r.others.reduce((all, [, n]) => all + n, 0);
    const list = [
      view.replay && 'A recording keeps one running total per agent, so it can’t show use over time.',
      r.others.length && `Only Oh My Pi is counted here. Left out: ${others()}.`,
      untagged && r.any && `${named.toLocaleString('en-US')} of ${some(named + untagged, 'usage record')} in this period ${named === 1 ? 'names its' : 'name their'} runtime. The rest may be OMP’s too, so these totals can be low.`,
      sum.split < sum.replies && 'Where a record doesn’t say what was written to the cache, those tokens are part of new input.',
      sum.replies && compare === 'short' && 'No comparison: the journal doesn’t reach back through the period before.',
      sum.replies && compare === 'untagged' && 'No comparison: some usage in these two periods doesn’t name its runtime.',
      sum.replies && compare === 'ok' && view.partial && 'The journal has gaps, which can distort the comparison.',
    ].filter(Boolean);
    refill(notes, ...list.map((text) => make('p', { className: 'eco-quiet' }, text)));
    notes.hidden = !list.length;
  }

  function render() {
    inner.hidden = false;
    notice.textContent = basis(view);
    notice.hidden = !notice.textContent;
    if (away(view)) {
      for (const part of [spanChoice, tools, strip, split, breakdown, blank, notes]) part.hidden = true;
      return;
    }
    measure = view.replay ? 'input' : chosen;
    r = report(view.events, { period: view.replay ? 'all' : period, now: view.now, by, measure, filters, slot });
    ({ filters, slot } = r);
    const empty = nothing();
    tools.hidden = !r.any;
    spanChoice.hidden = !!view.replay || !r.any;
    trend.hidden = !!view.replay;
    split.dataset.single = !!view.replay;
    strip.hidden = split.hidden = breakdown.hidden = !!empty;
    blank.hidden = !empty;
    choices();
    remarks();
    if (empty) return refill(blank, make('h3', {}, empty[0]), make('p', {}, empty[1]), empty[2]);
    totals();
    if (!view.replay) draw();
    composition();
    accounts();
  }

  return {
    update(next) {
      view = next;
      if (root.hidden) return;
      const mark = [view.demo, view.replay, view.local, view.partial, view.journal?.since === undefined, Math.floor(view.now / 60_000), roster(view)].join('\0');
      if (drawn?.events === view.events && drawn.mark === mark) return;
      drawn = { events: view.events, mark };
      render();
    },
    destroy() {
      root.replaceChildren();
    },
  };
}
