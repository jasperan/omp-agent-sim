// The treasury: what the crew's work cost, as far as the runtimes reported it, on a
// ledger by project, model and deliverable, with a power station that runs on usage.
import { byModel, byProject, percent, spend, tokens, total, turnsIn, usd } from './economy.js';
import { recovery } from './recovery.js';
import { amountOf, maxLimits, phrase, readBudgets, scopes, standings, titleOf, writeBudgets } from './budgets.js';
import { away, basis, choice, field, figures, make, nameOf, options, periods, periodStart, refill, roster, stylesheet, table, when } from './ledger-dom.js';
import { createStation, plotInks, running, station, turbineInks } from './power-station.js';
import { demoEvents } from './economy-demo.js';

export { checkBudgets, hasBudgets } from './budgets.js';

const page = 40;
const checks = {
  passed: ['Tests pass', 'good'], changed: ['Edited since tests passed', 'warn'], failed: ['Tests fail', 'bad'], none: ['No test recorded'],
};
const results = { finished: 'Finished', stopped: 'Stopped' };
const some = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const tone = ([text, kind]) => (kind ? make('span', { data: { tone: kind } }, text) : text);
const lined = (text, note) => (note ? make('span', {}, text, make('small', {}, note)) : text);

export function mount(root, api) {
  let view, events = [], drawn, period = 'week', grouping = 'project', shown = page, choices;
  const canvas = make('canvas'), legend = make('figcaption'), plant = createStation(canvas);
  canvas.setAttribute('role', 'img');
  const notice = make('p', { className: 'eco-basis' }), sums = make('section'), ledger = make('div', { className: 'eco-scroll' }),
    after = make('p', { className: 'eco-quiet' }), causes = make('section'), savings = make('section'), limits = make('div');

  // ——— The form for a new limit stays in place while the figures change ———
  const scope = make('select'), project = make('select'), unit = make('select'),
    amount = make('input', { type: 'number', min: '0.01', step: 'any', required: true, inputMode: 'decimal' }),
    warn = make('input', { type: 'number', min: '1', max: '100', step: '1', required: true, value: '80' }),
    fault = make('p', { data: { tone: 'bad' }, role: 'alert' });
  options(scope, Object.entries(scopes));
  options(unit, [['usd', 'US dollars'], ['tokens', 'Tokens']]);
  const which = field('Project', project);
  scope.onchange = () => (which.hidden = scope.value !== 'project');
  which.hidden = true;
  const form = make('form', { onsubmit(e) {
    e.preventDefault();
    const list = readBudgets(api.storage);
    if (scope.value === 'project' && !project.value) return void (fault.textContent = 'No project has been recorded yet.');
    if (list.length >= maxLimits) return void (fault.textContent = `Remove a limit first. There is room for ${maxLimits}.`);
    const added = { id: crypto.randomUUID(), scope: scope.value, unit: unit.value, amount: amount.valueAsNumber, warn: warn.valueAsNumber,
      ...(scope.value === 'project' && { project: project.value }) };
    if (!save([...list, added])) return;
    amount.value = '';
    api.announce(`Limit added. ${titleOf(added)}: ${amountOf(added.unit, added.amount)}.`);
  } }, field('Applies to', scope), which, field('Limit', amount), field('Counted in', unit), field('Warn at %', warn),
    make('button', { type: 'submit' }, 'Add limit'), fault);
  function save(list) {
    fault.textContent = '';
    try {
      writeBudgets(api.storage, list);
    } catch {
      fault.textContent = 'This browser didn’t save the limit. Check that site storage is allowed.';
      return false;
    }
    render();
    return true;
  }

  const eco = make('div', { className: 'eco' },
    notice,
    make('figure', {}, canvas, legend),
    make('section', {},
      make('div', { className: 'eco-bar' }, make('h3', {}, 'Ledger'), choice('Period', periods, period, (id) => {
        period = id;
        shown = page;
        render();
      })), sums),
    make('section', {},
      make('div', { className: 'eco-bar' }, make('h3', {}, 'Accounts'), choice('Group the ledger by',
        [['project', 'Project'], ['model', 'Model'], ['turn', 'Deliverable']], grouping, (id) => {
          grouping = id;
          shown = page;
          render();
        })), ledger, after),
    causes, savings,
    make('section', {}, make('h3', {}, 'Budget warnings'), limits, form));
  root.append(stylesheet(), eco);

  // ——— Ledger ———
  function accounts(turns, since) {
    after.textContent = '';
    if (grouping === 'model') {
      const rows = byModel(events, turns, since);
      if (!rows.length) return empty();
      after.textContent = 'Verified counts finished turns that ended with passing tests, and only those where a single model did all the work.';
      return refill(ledger, table('Usage by model', [['Model'], ['Reported cost', true], ['Replies', true], ['Sent', true], ['From cache', true], ['Received', true], ['Verified', true]],
        rows.map(({ name, sum, alone, verified }) => [name || 'Model not reported', spend(sum), tokens(sum.replies), tokens(sum.input), percent(sum.cached, sum.input),
          tokens(sum.output), alone ? `${verified} of ${alone}` : '—'])));
    }
    if (grouping === 'turn') {
      const rows = turns.toSorted((a, b) => b.to - a.to);
      if (!rows.length) return empty();
      const list = rows.slice(0, shown).map((turn) => {
        const { sum } = turn, name = nameOf(view, turn.worker);
        const title = name ? make('button', { type: 'button', data: { key: turn.id }, onclick: () => api.select(turn.worker) }, name) : 'Earlier worker';
        const helpers = new Set([...turn.runs.values()].map((run) => run.worker));
        helpers.delete(turn.worker);
        const note = [turn.loose ? 'Outside any recorded turn' : when(turn.from, view.now), helpers.size && some(helpers.size, 'subagent')].filter(Boolean).join(' · ');
        return [make('span', {}, title, make('small', {}, note)), turn.project,
          turn.loose ? '—' : results[turn.outcome] ?? 'No end recorded', tone(checks[turn.verified]), spend(sum),
          tokens(sum.failures + sum.requestFailures), sum.shipped ? some(sum.shipped, 'commit or release', 'commits or releases') : '—', sum.saved ? tokens(sum.saved) : '—'];
      });
      refill(ledger, table('Turns, newest first', [['Turn'], ['Project'], ['Ended'], ['Verification'], ['Reported cost', true], ['Failures', true], ['Shipped'], ['Tool tokens saved', true]], list));
      after.replaceChildren('A deliverable is one turn of a lead with the turns its subagents began meanwhile. A subagent’s turn that began on its own has a line to itself.');
      if (rows.length > shown) after.append(' ', make('button', { type: 'button', className: 'eco-more', onclick() {
        shown += page;
        render();
      } }, `Show more of ${rows.length}`));
      return;
    }
    const rows = byProject(turns);
    if (!rows.length) return empty();
    after.textContent = 'Cost per verified turn divides everything the project cost by its finished turns that ended with passing tests.';
    refill(ledger, table('Usage by project', [['Project'], ['Reported cost', true], ['Verified', true], ['Cost per verified turn', true], ['Sent', true], ['From cache', true], ['Received', true], ['Tool tokens saved', true]],
      rows.map(({ name, sum, scopes: places, finished, verified }) => [lined(name, places.size > 1 && `${places.size} checkouts`), spend(sum),
        finished ? `${verified} of ${finished}` : '—', verified && sum.priced ? `${sum.priced < sum.replies ? '≥ ' : ''}${usd(sum.cost / verified)}` : '—',
        tokens(sum.input), percent(sum.cached, sum.input), tokens(sum.output), sum.saved ? tokens(sum.saved) : '—'])));
  }
  const empty = () => refill(ledger, make('p', { className: 'eco-quiet' }, 'Nothing was recorded in this period.'));

  function totals(sum, turns) {
    const ended = turns.filter((t) => !t.loose && t.outcome === 'finished'), verified = ended.filter((t) => t.verified === 'passed').length;
    const missing = sum.replies - sum.priced;
    refill(sums, figures([
      ['Reported cost', spend(sum), missing ? `${some(missing, 'reply', 'replies')} came without a price` : sum.replies ? `${some(sum.replies, 'reply', 'replies')}, all priced` : 'No usage was reported'],
      ['Tokens sent', tokens(sum.input), sum.input ? `${percent(sum.cached, sum.input)} read from cache` : undefined],
      ['Tokens received', tokens(sum.output)],
      ['Verified turns', ended.length ? `${verified} of ${ended.length}` : '—', ended.length ? 'Finished, with passing tests last' : 'No turn finished'],
    ]));
  }
  // Only spend that the records tie to a failure is listed as such.
  function failures(sum) {
    const rows = [
      ['Turns that were stopped', sum.stopped, 'Everything those turns had cost by then.'],
      ['From a failed test to its next pass', sum.repair, 'Replies by the same worker in the same turn.'],
      ['After a failed test, no pass recorded', sum.unresolved, 'Until the turn’s last reply.'],
    ].filter(([, cost]) => cost > 0);
    const rest = sum.cost - sum.stopped - sum.repair - sum.unresolved;
    refill(causes, make('h3', {}, 'Spent around failures'),
      rows.length ? make('div', { className: 'eco-scroll' }, table('Reported cost that the journal places in or after a failure', [['When'], ['Reported cost', true], ['Share', true]],
        [...rows.map(([label, cost, note]) => [lined(label, note), usd(cost), percent(cost, sum.cost)]), ['Everything else', usd(Math.max(0, rest)), percent(Math.max(0, rest), sum.cost)]]))
        : make('p', { className: 'eco-quiet' }, sum.priced ? 'No reported cost falls in a stopped turn or after a failed test.' : 'Without reported costs there is nothing to place.'),
      sum.requestFailures ? make('p', {}, `${some(sum.requestFailures, 'model request')} failed. What they cost was not recorded separately.`) : undefined,
      rows.length ? make('p', { className: 'eco-quiet' }, 'This says when money was spent, not that the failure caused it.') : undefined);
  }
  function saved(sum, since) {
    const { all, categories, unmatched } = recovery(events, since), net = all.gross - all.returned, value = sum.avoided - sum.returned;
    refill(savings, make('h3', {}, 'Oracle savings'), all.shortened
      ? figures([
          ['Removed from tool results', `${tokens(all.gross)} tokens`, `Across ${some(all.shortened, 'result')}`],
          ['Read back later', `${tokens(all.returned)} tokens`, all.unmeasured ? `${some(all.unmeasured, 'read')} without a count` : `${some(all.opened, 'original')} opened again`],
          ['Net', `${tokens(net)} tokens`, net < 0 ? 'Reading back cost more than was removed' : undefined],
          ['Estimated value', sum.avoided ? `${sum.unpricedSavings ? '≥ ' : ''}${value < 0 ? '−' : ''}${usd(Math.abs(value))}` : 'No price known', `After ${usd(sum.returned)} of read-backs. Priced as new input once, then as cache reads on later replies`],
        ])
      : make('p', { className: 'eco-quiet' }, unmatched ? 'Originals were read, but what they had saved is older than this period.' : 'Oracle shortened no tool result in this period.'),
    all.gross ? make('p', {}, 'Most removed: ', categories.filter(r => r.gross).slice(0, 3).map(r => `${r.tool} · ${tokens(r.gross)}`).join(' / ')) : undefined,
    all.shortened ? make('p', {}, make('button', { type: 'button', className: 'eco-more', data: { key: 'laboratory' }, onclick: () => api.open('laboratory', 'savings') }, 'Savings by input')) : undefined);
  }

  function budgets(stands) {
    const rows = stands.map((s) => {
      const { limit, used, level, atLeast, turn } = s;
      const gauge = make('meter', { max: limit.amount, high: (limit.amount * limit.warn) / 100, optimum: 0, value: Math.min(used, limit.amount), title: phrase(s) });
      const who = turn && nameOf(view, turn.worker);
      return [lined(titleOf(limit), who && `By ${who}`), make('span', {}, `${atLeast ? '≥ ' : ''}${amountOf(limit.unit, used)}`), amountOf(limit.unit, limit.amount), gauge,
        tone(level === 'over' ? ['Over the limit', 'bad'] : level === 'warn' ? [`Past ${limit.warn}%`, 'warn'] : atLeast ? ['Below, as far as reported', 'warn'] : ['Below', 'good']),
        make('button', { type: 'button', data: { key: `remove ${limit.id}` }, aria: { label: `Remove limit: ${titleOf(limit)}` }, onclick: () => save(readBudgets(api.storage).filter((l) => l.id !== limit.id)) && scope.focus() }, 'Remove')];
    });
    refill(limits, make('p', {}, 'Off until you add a limit. A warning never pauses or stops a session. Limits are kept in this browser.'),
      rows.length ? make('div', { className: 'eco-scroll' }, table('Your limits', [['Limit'], ['Used', true], ['Of', true], ['Level'], ['Status'], ['']], rows)) : undefined);
  }

  // ——— The picture and its legend ———
  function power(stands) {
    const state = station(events, view.now), reached = stands.map((s) => s.level);
    const alarm = !reached.length ? undefined : reached.includes('over') ? 'over' : reached.includes('warn') ? 'warn' : 'ok';
    plant.update(state, alarm, !!view.still);
    const on = running(state), key = (color, name, note) => {
      const mark = make('i');
      mark.style.background = color;
      return make('span', {}, mark, make('b', { title: name }, name), make('small', {}, note));
    };
    const use = (m) => (m.replies ? `${tokens(m.output)} received` : 'idle');
    const summary = on ? 'Turning and lit: replies in the last 10 minutes.' : 'At rest. No reply was recorded in the last 10 minutes.';
    refill(legend, make('p', {}, `${summary} Turbines are models, buildings are projects.${state.more ? ` ${some(state.more, 'more project')} not drawn.` : ''}`),
      ...state.turbines.map((m, i) => key(turbineInks[i], m.name || 'Model not reported', use(m))),
      ...state.lines.map((m, i) => key(plotInks[i], m.name, use(m))),
      state.battery === undefined ? undefined : key('#7ff7c8', 'Battery', `${percent(state.battery, 1)} from cache`),
      state.gross ? key('#ff4b38', 'Oracle substation', `${tokens(state.gross)} tokens removed`) : undefined,
      alarm ? key(alarm === 'over' ? '#ff7466' : alarm === 'warn' ? '#ffc170' : '#7ff7c8', 'Roof beacon', alarm === 'over' ? 'a limit is passed' : alarm === 'warn' ? 'close to a limit' : 'within your limits') : undefined);
    canvas.setAttribute('aria-label', `Power station. ${summary}`);
  }

  function render() {
    const since = periodStart(period, view.now), turns = turnsIn(events, since), sum = total(turns), stands = standings(readBudgets(api.storage), events, view.now);
    notice.textContent = basis(view);
    notice.hidden = !notice.textContent;
    for (const part of eco.children) if (part !== notice) part.hidden = away(view);
    if (away(view)) return;
    totals(sum, turns);
    accounts(turns, since);
    failures(sum);
    saved(sum, since);
    budgets(stands);
    power(stands);
    const names = [...new Set(events.map((e) => e.project))].sort();
    if (names.join('\n') !== choices) {
      choices = names.join('\n');
      options(project, names.map((name) => [name, name]));
    }
  }

  return {
    update(next) {
      view = next;
      events = view.demo ? demoEvents(view.workers, view.now) : view.events;
      const minute = Math.floor(view.now / 30_000);
      const mark = [view.demo, view.replay, view.local, view.partial, !!view.still, minute, roster(view)].join('\0');
      if (drawn?.events === events && drawn.mark === mark) return;
      drawn = { events, mark };
      render();
    },
    destroy() {
      plant.destroy();
      root.replaceChildren();
    },
  };
}
