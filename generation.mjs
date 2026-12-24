import { sessionId } from './relay.mjs';

// A pulse means output just arrived, not that the model is merely in a turn.
// Never forward the delta, count characters, or reuse a previous message's rate.
const kinds = new Set(['text_delta', 'thinking_delta', 'toolcall_delta']);
const positive = (n) => Number.isFinite(n) && n > 0;
export function registerGeneration(pi, send) {
  let id,
    baseline,
    last = -Infinity,
    sequence = 0;
  function emit(at, active, tps) {
    last = at;
    send({ id, at, seq: ++sequence, active, tps });
  }
  function end() {
    if (id) emit(Date.now(), false);
    id = baseline = undefined;
    last = -Infinity;
  }
  pi.on('message_update', ({ message, assistantMessageEvent: event }, ctx) => {
    if (message.role !== 'assistant' || !kinds.has(event?.type) || !event.delta) return;
    const at = Date.now();
    if (at - last < 80) return;
    if (!id) {
      const file = ctx.sessionManager.getSessionFile();
      if (!file) return;
      id = sessionId(file);
    }
    const usage = event.partial?.usage ?? message.usage;
    const measured = [event.tokensPerSecond, message.tokensPerSecond, usage?.tokensPerSecond].find(positive);
    const count = usage?.output;
    let tps = measured;
    if (!tps && positive(count)) {
      if (baseline && count > baseline.count && at > baseline.at)
        tps = ((count - baseline.count) * 1000) / (at - baseline.at);
      if (count !== baseline?.count) baseline = { count, at };
    }
    emit(at, true, tps);
  });
  pi.on('message_end', ({ message }) => {
    if (message.role === 'assistant') end();
  });
  for (const name of ['agent_end', 'session_switch', 'session_branch', 'session_shutdown']) pi.on(name, end);
}
