import { make } from './ledger-dom.js';

const display = { anthropic: 'Anthropic', openai: 'OpenAI', 'openai-codex': 'OpenAI Codex', 'github-copilot': 'GitHub Copilot',
  'google-gemini-cli': 'Gemini CLI', 'google-antigravity': 'Antigravity', openrouter: 'OpenRouter', xai: 'xAI', zai: 'Z.ai' };
const title = text => text[0].toUpperCase() + text.slice(1);
const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const fmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const pct = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 });
const hour = 3600_000;

function windowName({ period, durationMs: ms, tier, unit }) {
  const name = period ? title(period) : !ms ? unit === 'credits' ? 'Credits' : 'Limit'
    : ms % (24 * hour) === 0 ? `${ms / (24 * hour)} days` : ms % hour === 0 ? `${ms / hour} hours` : `${Math.round(ms / 60_000)} min`;
  return tier ? `${name} · ${title(tier)}` : name;
}
function windowMeter(l, now) {
  const { fraction, resetsAt, unit, used, remaining, limit } = l;
  const text = fraction != null ? `${pct.format(fraction)} used` : `${fmt.format(remaining ?? used)} ${unit ?? ''} ${remaining != null ? 'left' : 'used'}`;
  const fill = make('i');
  if (fraction != null) fill.style.width = `${Math.min(100, Math.max(0, fraction * 100))}%`;
  const reset = resetsAt && (resetsAt <= now ? 'Reset due' : `Resets ${date.format(resetsAt)} · ${time.format(resetsAt)}`);
  const amount = unit && unit !== 'percent' && remaining != null && fraction != null
    ? `${fmt.format(remaining)}${limit ? ' of ' + fmt.format(limit) : ''} ${unit} left` : undefined;
  return make('div', { className: 'quota-window', data: { level: fraction >= 0.95 ? 'high' : fraction >= 0.75 ? 'watch' : 'ok' } },
    make('div', {}, make('span', {}, windowName(l)), make('b', {}, text)),
    fraction != null ? make('div', { className: 'quota-track' }, fill) : undefined,
    make('small', { title: resetsAt ? new Date(resetsAt).toLocaleString() : '' },
      [amount, reset || 'No reset time reported', l.shared && 'Shared'].filter(Boolean).join(' · ')));
}
function sample(now) {
  const window = (hours, used, delay) => ({ durationMs: hours * hour, fraction: used, resetsAt: now + delay * hour });
  return { at: now, accounts: [
    { provider: 'anthropic', number: 1, limits: [window(5, 0.82, 0.6), window(168, 0.376, 53)] },
    { provider: 'openai-codex', number: 1, limits: [window(5, 0.23, 3.2), window(168, 0.614, 98)] },
  ] };
}

// One read on entry and explicit refreshes only. Never fetch the operator's
// account information from a demo, shared visit or recording.
export function providerLimits(root) {
  const status = make('small', { role: 'status' }), rows = make('div', { className: 'quota-rows' });
  const refresh = make('button', { type: 'button', onclick: load }, 'Refresh limits');
  root.append(make('header', {}, make('h3', {}, 'Provider limits'), status, refresh), rows);
  let mode, request, readyAt;
  function show({ at, accounts }, now) {
    status.textContent = mode === 'demo' ? 'Illustrative limits' : !accounts.length ? 'OMP reported no usage limits.'
      : `omp usage${at ? ` · ${time.format(at)}` : ''} · Accounts anonymized`;
    const list = accounts.map(({ provider, number, limits, at }) => make('div', { className: 'quota-account' },
      make('div', { className: 'quota-provider' }, make('strong', {}, display[provider] ?? title(provider)),
        make('small', { title: at ? new Date(at).toLocaleString() : '' }, `Account ${number}${at ? ` · ${time.format(at)}` : ''}`)),
      make('div', { className: 'quota-windows' }, ...limits.map(l => windowMeter(l, now)))));
    rows.replaceChildren(...list.slice(0, 3));
    if (list.length > 3) rows.append(make('details', {}, make('summary', {}, `Show all ${list.length} accounts`), ...list.slice(3)));
  }
  async function load() {
    const current = request = new AbortController();
    refresh.disabled = true;
    status.textContent = 'Checking OMP limits…';
    try {
      const page = await fetch('./omp-usage', { headers: { 'X-After-Hours': 'limits' }, cache: 'no-store', signal: current.signal });
      if (!page.ok) throw new Error('unavailable');
      const data = await page.json();
      if (request !== current) return;
      if (data.error) throw new Error(data.error);
      show(data, Date.now());
      readyAt = setTimeout(() => { refresh.disabled = false; }, 60_000);
    } catch (e) {
      if (request !== current) return;
      status.textContent = e.message === 'missing' ? 'OMP is not installed on the office server.' : 'Could not read limits. Check omp usage on the office server.';
      refresh.disabled = false;
    }
  }
  function stop() {
    clearTimeout(readyAt);
    request?.abort();
    request = mode = undefined;
    rows.replaceChildren();
  }
  return {
    update(view) {
      const next = view.replay ? 'off' : view.demo ? 'demo' : view.local ? 'live' : 'off';
      if (mode === next) return;
      stop();
      mode = next;
      root.hidden = mode === 'off';
      refresh.hidden = mode !== 'live';
      if (mode === 'live') load();
      if (mode === 'demo') show(sample(view.now), view.now);
    }, stop,
  };
}
