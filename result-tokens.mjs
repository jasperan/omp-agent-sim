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

// Only a count attached to this result is authoritative. Tool details may
// describe another agent's whole turn, not the output being returned here.
export function resultPayload(result) {
  const count = [result.outputTokens, result.output_tokens, result.usage?.output_tokens, result.usage?.outputTokens, result.usage?.output]
    .find(n => Number.isSafeInteger(n) && n >= 0);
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

// Keep preprocessing and large outputs off the HTTP / watcher event loop.
// This is an ephemeral channel; neither results nor counts enter the roster.
export function createCounter(send) {
  let worker;
  return (id, record) => {
    const result = record.type === 'message' ? record.message : record.data?.result;
    const at = Date.parse(record.timestamp);
    if (!result || !Number.isFinite(at)) return;
    if (!worker) {
      worker = new Worker(new URL(import.meta.url));
      worker.on('message', send);
      worker.unref();
    }
    worker.postMessage({ id, at, ...resultPayload(result) });
  };
}
if (!isMainThread) parentPort.on('message', ({ id, at, count, texts }) => {
  const tokens = count ?? texts.reduce((n, text) => n + countText(text), 0);
  parentPort.postMessage({ id, at, tokens, source: count === undefined ? 'o200k_base' : 'reported' });
});
