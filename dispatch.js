// Messages from the office to real sessions. The log lives only in this page.
const maxText = 4000,
  maxLog = 100;
// Outlasts the server's own wait for the session, so its answer normally wins.
const patience = 15_000;
const unknown = 'No confirmation from the server. The message may or may not have arrived.';
// A brief starts an idle agent at once and otherwise waits for the current turn,
// which is how sessions already treat a follow-up.
const deliveries = new Map([
  ['assign', 'followUp'],
  ['steer', 'steer'],
  ['followUp', 'followUp'],
]);
const finished = new Set(['finished', 'stopped']);
// The server answers steering on these names only; a shared office is for viewing.
const local = new Set(['localhost', '127.0.0.1']);

async function deliver(request, body) {
  let status = 0,
    reply;
  try {
    const response = await request('./steer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-After-Hours': '1' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(patience),
    });
    status = response.status;
    reply = await response.json();
  } catch {
    // A refused request can lack a readable body; anything else may have arrived.
    if (status >= 400 && status < 500) return { status: 'failed', error: 'The office refused the message.' };
    return { status: 'unconfirmed', error: unknown };
  }
  if (reply?.ok === true) return { status: reply.pending === true ? 'unconfirmed' : 'sent' };
  if (reply?.ok !== false) return { status: 'unconfirmed', error: unknown };
  // 504 is the relay's answer for a message it wrote but never heard back about.
  return {
    status: status === 504 ? 'unconfirmed' : 'failed',
    error: reply.error || 'The message was not accepted.',
  };
}

export function createDispatch(
  onChange,
  { request = (...args) => fetch(...args), host = globalThis.location?.hostname } = {},
) {
  let view = { workers: [], connectedIds: [], online: false, demo: false };
  const log = [], // Newest first, across all workers.
    sending = new Set();

  function refusal(id) {
    if (view.demo) return 'Demo agents cannot receive messages.';
    if (!local.has(host)) return 'This office is read-only.';
    if (!view.online) return 'The watcher is offline. Messages cannot be sent.';
    const worker = view.workers.find((w) => w.id === id);
    if (!worker) return 'This agent is no longer in the office.';
    // A main session that ended its turn is idle at its prompt while it stays linked.
    if (worker.parent && finished.has(worker.state)) return 'This agent has finished. Nothing was sent.';
    if (!view.connectedIds.includes(id)) return 'Read-only. This session is not connected for steering.';
  }

  return {
    sync({ workers, connectedIds, online, demo }) {
      view = { workers, connectedIds, online, demo };
    },
    canSend: (id) => !refusal(id),
    pending: (id) => sending.has(id),
    history: (id) => (view.demo ? [] : log.filter((item) => item.id === id).map(({ id: _, ...item }) => item)),
    async send(id, draft, mode) {
      const text = draft.trim();
      const error =
        refusal(id) ??
        (sending.has(id)
          ? 'A message to this agent is still being sent.'
          : !deliveries.has(mode)
            ? 'Unknown delivery mode.'
            : !text
              ? 'Write a message first.'
              : text.length > maxText
                ? `Keep messages under ${maxText} characters.`
                : undefined);
      if (error) return { ok: false, error };

      const item = { id, text, mode, at: Date.now(), status: 'sending' };
      sending.add(id);
      log.unshift(item);
      log.length = Math.min(log.length, maxLog);
      onChange(id);
      const result = await deliver(request, { id, text, mode: deliveries.get(mode) });
      Object.assign(item, result);
      sending.delete(id);
      onChange(id);
      if (result.error) return { ok: false, error: result.error };
      return result.status === 'sent' ? { ok: true } : { ok: true, pending: true };
    },
  };
}
