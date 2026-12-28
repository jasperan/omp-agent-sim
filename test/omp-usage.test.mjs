process.env.TZ = 'America/New_York';
import test from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page to read what the view says.
class Node {
  children = [];
  dataset = {};
  attributes = {};
  style = { setProperty() {} };
  hidden = false;
  #text = '';
  #value;
  constructor(tag) { this.tag = tag; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  addEventListener() {}
  append(...nodes) { for (const node of nodes) this.children.push(node instanceof Node ? node : Object.assign(new Node('#text'), { textContent: String(node) })); }
  replaceChildren(...nodes) {
    this.#text = '';
    this.children = [];
    this.append(...nodes);
  }
  contains(other) { return this === other || this.children.some((child) => child.contains(other)); }
  get lastChild() { return this.children.at(-1); }
  get selectedIndex() { return this.children.findIndex((option) => option.value === this.#value); }
  set selectedIndex(i) { this.#value = this.children[i]?.value; }
  get value() { return this.#value; }
  set value(value) { this.#value = value; }
  set textContent(text) {
    this.children = [];
    this.#text = String(text);
  }
  get textContent() { return this.hidden ? '' : this.#text + this.children.map((child) => child.textContent).join(' '); }
  all(want) { return this.hidden ? [] : [...(want(this) ? [this] : []), ...this.children.flatMap((child) => child.all(want))]; }
  querySelectorAll(selector) {
    if (selector === '[data-key]') return this.all((node) => 'key' in node.dataset);
    assert.equal(selector, 'tbody tr');
    return this.all((node) => node.tag === 'tbody').flatMap((body) => body.children);
  }
}
globalThis.document = { createElement: (tag) => new Node(tag), activeElement: undefined };

const { ceiling, changeOf, edges, report, stepFor } = await import('../web/building/omp-totals.js');
const { usageView } = await import('../web/building/omp-usage.js');

const hour = 3_600_000, day = 24 * hour;
const now = new Date(2026, 11, 24, 15).getTime();
const usage = (at, more) => ({ v: 1, id: `${at}`, kind: 'usage', at, worker: 'a', project: 'grove', role: 'lead', model: 'opus', runtime: 'omp', input: 100, cache: 60, cacheWrite: 10, output: 5, cost: 1, ...more });
const opening = (at) => ({ v: 1, id: 'opening', kind: 'start', at, worker: 'a', project: 'grove' });

test('only usage tagged as OMP is added up, and the rest is counted apart', () => {
  const r = report([
    usage(now - 5), usage(now - 4, { runtime: 'pi', input: 5000 }), usage(now - 3, { runtime: 'codex' }), usage(now - 2, { runtime: undefined, input: 7000 }),
    usage(now - 1, { cacheWrite: undefined, cost: undefined, cache: 900 }), { ...opening(now), runtime: 'omp', input: 9 },
  ], { period: 'day', now });
  assert.deepEqual(r.sum, { replies: 2, priced: 1, cost: 1, input: 200, cached: 160, written: 10, fresh: 30, output: 10, split: 1 });
  assert.deepEqual([r.untagged, r.others, r.recorded], [1, [['pi', 1], ['codex', 1]], 2]);
  assert.deepEqual([...r.choices.model.keys()], ['opus']);
});

test('a period is compared with the same stretch of the one before, only when both are fully known', () => {
  const events = [opening(now - 3 * day), usage(now - day - hour), usage(now - day + 1), usage(now - hour, { input: 150 })];
  const r = report(events, { period: 'day', now });
  assert.deepEqual([r.compare, r.sum.input, r.before.input, r.rows[0].before.input], ['ok', 150, 100, 100]);
  assert.equal(changeOf('input', r.sum, r.before), 50);
  assert.equal(changeOf('cost', { ...r.sum, priced: 0 }, r.before), undefined);
  assert.equal(r.buckets[0].from, new Date(2026, 11, 24).getTime());

  const short = report(events.slice(1), { period: 'day', now });
  assert.deepEqual([short.compare, short.before], ['short', undefined]);
  assert.equal(report([...events, usage(now - day, { runtime: undefined })], { period: 'day', now }).compare, 'untagged');
  assert.equal(report(events, { period: 'all', now }).compare, undefined);
});

test('filters and a picked bar narrow the figures, while a value that is gone is let go', () => {
  const events = [usage(now - 3 * hour, { model: undefined }), usage(now - hour, { project: 'orchard' }), usage(now - 1)];
  assert.equal(report(events, { period: 'day', now, filters: { model: '' } }).sum.replies, 1);
  assert.equal(report(events, { period: 'day', now, filters: { model: 'opus', project: 'orchard' } }).sum.replies, 1);
  const stale = report(events, { period: 'day', now, filters: { project: 'gone' } });
  assert.deepEqual([stale.sum.replies, stale.filters], [3, {}]);

  const { buckets } = stale, last = buckets.findLast((b) => b.sum.replies), one = report(events, { period: 'day', now, by: 'project', slot: last.key });
  assert.deepEqual([one.sum.replies, one.rows.map((row) => row.key), one.slot], [1, ['grove'], last.key]);
  assert.equal(one.buckets.reduce((n, b) => n + b.sum.replies, 0), 3);
  assert.equal(report(events, { period: 'day', now, slot: buckets.find((b) => !b.sum.replies).key }).slot, undefined);
});

test('bars cover the whole period once, also when the clocks change', () => {
  const change = new Date(2026, 10, 1, 12).getTime(); // Clocks went back that night.
  for (const length of [hour, 5 * hour, 12 * hour, 30 * hour, 3 * day, 7 * day, 29 * day]) {
    const marks = edges(change - length, change, stepFor(length));
    assert.ok(marks.every((at, i) => !i || at > marks[i - 1]));
    assert.ok(marks[0] <= change - length && marks.at(-1) > change && marks.at(-2) <= change);
    assert.ok(marks.length > 10 && marks.length < 45, `${marks.length} bars`);
  }
  const events = Array.from({ length: 200 }, (_, i) => usage(change - i * 53 * 60_000));
  const r = report(events, { period: 'all', now: change });
  assert.equal(r.buckets.reduce((n, b) => n + b.sum.replies, 0), 200);
  assert.deepEqual([0, 7, 130, 0.0042, 9.5].map(ceiling), [0, 8, 200, 0.005, 10]);
});

function shown(more) {
  const root = new Node('div'), view = usageView(root);
  view.update({ local: true, demo: false, replay: false, partial: false, now, workers: [{ id: 'a', name: 'Kira' }], events: [], journal: { since: 1 }, ...more });
  return { root, view, text: root.textContent };
}

test('the view says why there are no figures', () => {
  const shared = shown({ local: false, events: [usage(now - 1)] });
  assert.match(shared.text, /stay on the computer that runs After Hours/);
  assert.doesNotMatch(shared.text, /Input tokens|No OMP usage/);
  assert.match(shown({ journal: {} }).text, /Waiting for the journal/);
  assert.match(shown().text, /No OMP usage recorded/);
  assert.match(shown({ events: [usage(now - 1, { runtime: 'pi' })] }).text, /No OMP usage recorded.*Left out: 1 reply from Pi/s);
  assert.match(shown({ events: [usage(now - 1, { runtime: undefined })] }).text, /1 usage record that doesn’t name a runtime/);
  assert.match(shown({ events: [usage(now - 20 * day)] }).text, /No OMP usage in this period.*Show everything kept/s);
});

test('a partly priced sum is a lower bound, and a recording claims no replies', () => {
  const live = shown({ events: [usage(now - 2, { cost: undefined }), usage(now - 1, { cost: 2 })] }).text;
  assert.match(live, /≥ \$2\.00/);
  assert.match(live, /1 of 2 replies without a price/);
  assert.match(shown({ events: [usage(now - 1, { cost: undefined })] }).text, /Not reported/);
  const replay = shown({ local: false, replay: true, partial: true, events: [usage(now - 9 * day, { cost: undefined })] }).text;
  assert.match(replay, /one running total per agent/);
  assert.doesNotMatch(replay, /per reply|over time\s+Input/);
});

test('a hidden view waits, then draws what is current', () => {
  const root = new Node('div'), view = usageView(root), state = { local: true, now, workers: [], journal: { since: 1 }, events: [usage(now - 1)] };
  root.hidden = true;
  view.update(state);
  root.hidden = false;
  assert.doesNotMatch(root.textContent, /opus/);
  view.update(state);
  assert.match(root.textContent, /opus/);
});
