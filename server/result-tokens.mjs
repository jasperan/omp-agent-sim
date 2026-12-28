import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

// o200k_base, ordinary text (including literal special-token spellings).
// https://github.com/openai/tiktoken/blob/main/tiktoken_ext/openai_public.py
// The bundled ranks and pattern are covered by encoding/LICENSE. Latin-1 keys
// preserve byte boundaries even when a merge splits a UTF-8 code point.
const suffix = "(?:'[sStTmMdD]|'[rR][eE]|'[vV][eE]|'[lL][lL])?";
const pieces = new RegExp([
  String.raw`[^\r\n\p{L}\p{N}]?[\p{Lu}\p{Lt}\p{Lm}\p{Lo}\p{M}]*[\p{Ll}\p{Lm}\p{Lo}\p{M}]+` + suffix,
  String.raw`[^\r\n\p{L}\p{N}]?[\p{Lu}\p{Lt}\p{Lm}\p{Lo}\p{M}]+[\p{Ll}\p{Lm}\p{Lo}\p{M}]*` + suffix,
  String.raw`\p{N}{1,3}| ?[^\s\p{L}\p{N}]+[\r\n/]*|\s*[\r\n]+|\s+(?!\S)|\s+`,
].join('|'), 'gu');
let ranks;
function vocabulary() {
  const data = gunzipSync(readFileSync(new URL('./encoding/o200k_base.tiktoken.gz', import.meta.url)));
  const table = new Map();
  for (let i = 0; i < data.length;) {
    const space = data.indexOf(32, i), end = data.indexOf(10, space);
    const key = Buffer.from(data.toString('ascii', i, space), 'base64').toString('latin1');
    table.set(key, Number(data.toString('ascii', space + 1, end)));
    i = end + 1;
  }
  return table;
}

// Count merges without constructing a token vector. Keep neighboring byte
// spans linked so long runs of punctuation don't need quadratic rescanning.
function countPiece(bytes) {
  const n = bytes.length;
  if (n === 1 || ranks.has(bytes)) return 1;
  const right = new Uint32Array(n + 1), left = new Int32Array(n + 1), heap = [];
  function offer(i) {
    if (i < 0 || right[i] >= n) return;
    const rank = ranks.get(bytes.slice(i, right[right[i]]));
    if (rank === undefined) return;
    // Sort equal ranks by their leftmost occurrence.
    const key = rank * n + i;
    let j = heap.length;
    while (j && heap[(j - 1) >> 1] > key) {
      heap[j] = heap[(j - 1) >> 1];
      j = (j - 1) >> 1;
    }
    heap[j] = key;
  }
  for (let i = n - 1; i >= 0; i--) {
    right[i] = i + 1;
    left[i] = i - 1;
    offer(i);
  }
  let count = n;
  while (heap.length) {
    const key = heap[0], last = heap.pop();
    if (heap.length) {
      let j = 0;
      while (2 * j + 1 < heap.length) {
        let child = 2 * j + 1;
        if (heap[child + 1] < heap[child]) child++;
        if (heap[child] >= last) break;
        heap[j] = heap[child];
        j = child;
      }
      heap[j] = last;
    }
    const i = key % n, other = right[i];
    if (other >= n || ranks.get(bytes.slice(i, right[other])) !== Math.floor(key / n)) continue;
    right[i] = right[other];
    left[right[i]] = i;
    right[other] = n;
    count--;
    offer(left[i]);
    offer(i);
  }
  return count;
}

export function countText(text) {
  ranks ??= vocabulary();
  let count = 0;
  for (const [part] of text.matchAll(pieces)) count += countPiece(Buffer.from(part).toString('latin1'));
  return count;
}

const reported = (...counts) => counts.find(n => Number.isSafeInteger(n) && n >= 0);

// Only a count attached to this result is authoritative. Tool details may
// describe another agent's whole turn, not the output being returned here.
export function resultPayload(result) {
  const count = reported(result.outputTokens, result.output_tokens, result.usage?.output_tokens, result.usage?.outputTokens, result.usage?.output);
  if (count !== undefined) return { count };
  const { content } = result;
  if (typeof content === 'string') return { texts: [content] };
  const texts = [];
  if (Array.isArray(content)) for (const block of content) {
    if (typeof block === 'string') texts.push(block);
    else if (typeof block?.text === 'string') texts.push(block.text);
  }
  return { texts };
}
// Otherwise the input is the call's own arguments. Usage lists cached input
// apart from the rest, although it was processed as well.
function inputPayload({ inputTokens, input_tokens, usage }, args) {
  let count = reported(inputTokens, input_tokens);
  if (count === undefined) {
    count = reported(usage?.input_tokens, usage?.inputTokens, usage?.input);
    if (count !== undefined)
      count += (reported(usage.cache_read_input_tokens, usage.cacheRead) ?? 0) + (reported(usage.cache_creation_input_tokens, usage.cacheWrite) ?? 0);
  }
  if (count !== undefined) return { count };
  return args === undefined ? undefined : { texts: [args] };
}

// Matches results to the calls that asked for them, by tool call ID. An action
// that moves to the background ends once, when its job does.
export class Actions {
  #open = new Map(); // toolCallId -> { args, started, begun, settled }

  // Returns { input, output, elapsedMs } if this record ends an action. What
  // the log doesn't tell is undefined. It holds raw text, for createCounter only.
  push(record) {
    const { type, message, customType, data } = record ?? {};
    if (type === 'message') {
      if (message?.role === 'assistant') this.#request(message.content);
      else if (message?.role === 'toolResult') return this.#result(record);
    } else if (type !== 'custom') return;
    else if (customType === 'tool_execution_start' && !record.derived) this.#start(data, record.timestamp);
    else if (customType === 'tool_approval_resolved') this.#resolve(data, record.timestamp);
    else if (customType === 'job_result') return this.#job(record);
    else if (customType === 'session_exit') this.#open.clear();
  }

  // A reply follows the results of the one before it, except for background
  // work. Another runtime may log a reply in parts, which repeat its open calls.
  #request(content) {
    const open = this.#open;
    this.#open = new Map();
    for (const [id, action] of open) if (action.begun) this.#open.set(id, action);
    if (Array.isArray(content)) for (const block of content)
      if (block?.type === 'toolCall' && block.id)
        // Another runtime's `arguments` are abridged, and its `input` is whole.
        this.#open.set(block.id, open.get(block.id) ?? { args: 'input' in block ? block.input : block.arguments });
  }
  #start(data, timestamp) {
    const id = data?.toolCallId;
    if (id) this.#open.set(id, { ...this.#open.get(id), started: Date.parse(data.startedAt ?? timestamp) });
  }
  // A permitted call runs only from now on; a refused one never does.
  #resolve(data, timestamp) {
    const action = this.#open.get(data?.toolCallId);
    if (action) action.started = data.approved === true ? Date.parse(timestamp) : undefined;
  }
  #result(record) {
    const { message } = record, id = message.toolCallId, action = this.#open.get(id) ?? {};
    if (message.details?.async?.state === 'running') {
      action.begun = resultPayload(message);
      if (message.elapsedMs >= 0) action.started = Date.parse(record.timestamp) - message.elapsedMs;
      this.#open.set(id, action);
      return action.settled && this.#job(action.settled);
    }
    this.#open.delete(id);
    // Work that a runtime recorded by itself was never handed to the agent.
    if (!record.derived) return measure(action, message, record.timestamp, resultPayload(message));
  }
  #job(record) {
    const { toolCallId: id, result } = record.data ?? {}, action = this.#open.get(id);
    // A job may end before its call has reported the move.
    if (action && !action.begun) return void (action.settled = record);
    this.#open.delete(id);
    if (!result || (record.derived && !action)) return;
    const begun = action?.begun, last = resultPayload(result);
    const output = record.derived ? begun : begun?.texts && last.texts ? { texts: [...begun.texts, ...last.texts] } : last;
    return measure(action ?? {}, result, record.timestamp, output);
  }
}
// Results that ran in parallel may be logged together, so a result's own time
// comes before that of its record.
function measure({ args, started }, result, timestamp, output) {
  const wall = result.elapsedMs ?? result.details?.wallTimeMs;
  const elapsedMs = wall >= 0 ? wall : Math.max(0, (result.timestamp ?? Date.parse(timestamp)) - started);
  return { input: inputPayload(result, args), output, elapsedMs: Number.isFinite(elapsedMs) ? elapsedMs : undefined };
}

// Keep preprocessing and large texts off the HTTP / watcher event loop.
// This is an ephemeral channel; neither results nor counts enter the roster.
export function createCounter(send) {
  let worker;
  return (id, { timestamp, action }) => {
    if (!worker) {
      worker = new Worker(new URL(import.meta.url));
      worker.on('message', send);
      worker.unref();
    }
    worker.postMessage({ id, at: Date.parse(timestamp), ...action });
  };
}
const total = ({ count, texts }) =>
  count ?? texts.reduce((n, text) => n + countText(typeof text === 'string' ? text : JSON.stringify(text)), 0);
const sourceOf = ({ count }) => (count === undefined ? 'o200k_base' : 'reported');
if (!isMainThread) parentPort.on('message', ({ id, at, input, output, elapsedMs, ticket }) => {
  const receipt = { id, at, output: total(output), outputSource: sourceOf(output) };
  if (ticket !== undefined) receipt.ticket = ticket;
  if (input) Object.assign(receipt, { input: total(input), inputSource: sourceOf(input) });
  if (elapsedMs !== undefined) receipt.elapsedMs = elapsedMs;
  parentPort.postMessage(receipt);
});
