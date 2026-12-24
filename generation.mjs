import { Worker } from 'node:worker_threads';
import { sessionId } from './relay.mjs';

// A pulse means output just arrived, not that the model is merely in a turn.
// It carries an id, times and a rate. The streamed text never leaves this process.
const kinds = new Set(['text_delta', 'thinking_delta', 'toolcall_delta']);
const positive = (n) => Number.isFinite(n) && n > 0;
const stroke = 80; // Milliseconds between pulses
const batch = 250; // Milliseconds of streamed text tokenized at once
const span = 2000; // How far back a rate looks
const shortest = 200; // Less time than this between samples is noise

// A recent rate from running token totals. The first sample only marks where
// counting starts, because nobody saw how long the tokens before it took.
class Rolling {
  samples = [];
  get total() {
    return this.samples.at(-1)?.total;
  }
  add(at, total) {
    const { samples } = this;
    const last = samples.at(-1);
    // After a silence, or when a provider restarts its count, measure afresh.
    if (last && (at - last.at >= span || total < last.total)) samples.length = 0;
    samples.push({ at, total });
    while (samples[1]?.at <= at - span) samples.shift();
  }
  rate(now) {
    const first = this.samples[0],
      last = this.samples.at(-1);
    if (!last || now - last.at >= span || last.at - first.at < shortest) return;
    return ((last.total - first.total) * 1000) / (last.at - first.at);
  }
}

// Loading the vocabulary would stall OMP, so one thread counts for every agent
// in this process. It starts with the first stream that reports no counts.
let tokenizer;
const waiting = [];
export function countStreamed(text, done) {
  if (tokenizer === null) return;
  if (!tokenizer) {
    tokenizer = new Worker(new URL('./result-tokens.mjs', import.meta.url));
    // Replies come back in the order they were asked for.
    tokenizer.on('message', ({ output }) => waiting.shift()(output));
    // Without a tokenizer there is no estimate, but typing still shows.
    tokenizer.on('error', () => {
      tokenizer = null;
      waiting.length = 0;
    });
    tokenizer.unref();
  }
  waiting.push(done);
  tokenizer.postMessage({ id: 0, at: 0, output: { texts: [text] } });
}

export function registerGeneration(pi, send, count = countStreamed) {
  let turn, // The message being streamed
    ended, // Timestamp of the last finished message
    sequence = 0;
  function emit(at, tps, estimated) {
    turn.at = at;
    send({ id: turn.id, at, seq: ++sequence, active: true, tps, estimated: tps && estimated });
  }
  function end() {
    if (turn) send({ id: turn.id, at: Date.now(), seq: ++sequence, active: false });
    turn = undefined;
  }
  // Restarts the estimate from here, leaving out anything not yet counted.
  function restart(at) {
    turn.text = '';
    turn.batchAt = at;
    turn.streamed = new Rolling();
    turn.streamed.add(at, 0);
  }
  function estimate(at) {
    const current = turn,
      { text, streamed } = turn;
    turn.text = '';
    turn.batchAt = at;
    count(text, (tokens) => {
      streamed.add(at, streamed.total + tokens);
      const tps = streamed.rate(Date.now());
      // Reusing the last pulse's time updates its rate without another keystroke.
      if (tps && turn === current && turn.streamed === streamed) emit(turn.at, tps, true);
    });
  }
  pi.on('message_update', ({ message, assistantMessageEvent: event }, ctx) => {
    if (message.role !== 'assistant' || !kinds.has(event?.type) || !event.delta) return;
    // OMP queues updates, so the end of a message can overtake its last deltas.
    if (message.timestamp === ended) return;
    const at = Date.now();
    if (turn) turn.text += event.delta;
    else {
      const file = ctx.sessionManager.getSessionFile();
      if (!file) return;
      turn = { id: sessionId(file), at: -Infinity, reported: new Rolling() };
      restart(at);
    }
    if (at - turn.at < stroke) return;
    const usage = event.partial?.usage ?? message.usage;
    const { reported } = turn;
    // Many providers send one small count up front and the real one at the end,
    // so a count is only a measurement while it keeps moving.
    if (positive(usage?.output) && usage.output !== reported.total) reported.add(at, usage.output);
    const measured =
      [event.tokensPerSecond, message.tokensPerSecond, usage?.tokensPerSecond].find(positive) ?? reported.rate(at);
    if (measured) {
      restart(at);
      emit(at, measured);
      return;
    }
    emit(at, turn.streamed.rate(at), true);
    if (at - turn.batchAt >= batch) estimate(at);
  });
  pi.on('message_end', ({ message }) => {
    if (message.role !== 'assistant') return;
    ended = message.timestamp;
    end();
  });
  for (const name of ['agent_end', 'session_switch', 'session_branch', 'session_shutdown']) pi.on(name, end);
}
