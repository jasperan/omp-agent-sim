// The server's door to the optional Library in Oracle. Off unless AFTER_HOURS_VAULT=1; until
// then nothing here starts Python or opens a connection. The SQL, the graphs and the
// connection live in plugins/vault, in a process of their own.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { readCartridge } from '../web/building/cartridge.js';
import { passes } from '../web/building/proof.js';
import { python, script } from '../plugins/vault/runtime.mjs';

const patience = 90_000, // The first request also loads the libraries and the embedding model.
  idle = 300_000,
  waiting = 16;

const refuse = (status, message) => Object.assign(new Error(message), { status });
const enabled = () => process.env.AFTER_HOURS_VAULT === '1';

let child, flight, resting, sequence = 0;
const queue = [];

function start() {
  const worker = spawn(python, ['-I', '-u', script], { stdio: ['pipe', 'pipe', 'ignore'] });
  child = worker;
  const lost = () => {
    if (child === worker) stop();
  };
  worker.on('error', lost);
  worker.on('close', lost);
  worker.stdin.on('error', lost);
  createInterface({ input: worker.stdout }).on('line', (line) => {
    if (worker !== child) return;
    let reply;
    try {
      reply = JSON.parse(line);
    } catch {
      return stop();
    }
    if (!flight || reply?.seq !== flight.seq) return stop();
    settle(reply);
  });
}
// Also ends the Python process, which closes its connection. The next request starts another.
export function stop() {
  clearTimeout(resting);
  const worker = child;
  child = undefined;
  worker?.kill();
  if (flight) settle({ ok: false });
}
function settle(reply) {
  const { resolve, reject, timer } = flight;
  clearTimeout(timer);
  flight = undefined;
  if (reply.ok === true) resolve(reply.result);
  else if (typeof reply.error === 'string') reject(refuse(reply.status, reply.error));
  else reject(refuse(503, 'The Library did not answer. Run npm run vault:doctor to see why.'));
  pump();
}
function pump() {
  if (flight) return;
  clearTimeout(resting);
  if (!queue.length) {
    resting = setTimeout(stop, idle);
    resting.unref();
    return;
  }
  if (!child) start();
  flight = { ...queue.shift(), seq: ++sequence, timer: setTimeout(stop, patience) };
  child.stdin.write(JSON.stringify({ ...flight.request, seq: flight.seq }) + '\n');
}
function ask(request) {
  if (queue.length >= waiting) throw refuse(429, 'The Library is busy. Try again in a moment.');
  return new Promise((resolve, reject) => {
    queue.push({ request, resolve, reject });
    pump();
  });
}

function checked(cartridge) {
  try {
    return readCartridge(cartridge);
  } catch (error) {
    throw refuse(400, error.message);
  }
}

// The page only names the test runs it attaches. What they were, when they began and which
// files stood behind them comes from the server's own journal.
function proven({ evidence, files, ...body }, journal) {
  if (!Array.isArray(evidence) || !evidence.length) return body;
  const { events } = JSON.parse(journal?.read() ?? '{"events":[]}');
  const runs = passes(events, body.scope, Infinity).filter(({ event }) => evidence.includes(event));
  if (runs.length !== new Set(evidence).size)
    throw refuse(409, 'The journal no longer holds that test run for this checkout. Choose another, or save without one.');
  return {
    ...body,
    evidence: runs.reverse().map(({ event, tool, at, began }) => ({ event, tool, at, began })),
    files: [...new Set(runs.flatMap((run) => run.files))].slice(-100),
  };
}

// Answers one request of the page, or throws an error with a status and a message to show.
// `journal` is the server's own, for requests that attach a test run.
export async function vault(body, journal) {
  if (body?.action === 'status') {
    if (!enabled()) return { enabled: false, ready: false };
    try {
      return { enabled: true, ...(await ask({ action: 'status' })) };
    } catch (error) {
      return { enabled: true, ready: false, reason: error.message };
    }
  }
  if (!enabled()) throw refuse(403, 'The Library is closed. Start After Hours with AFTER_HOURS_VAULT=1 to open it.');
  // Both ways: only what the cartridge format names gets into Oracle, or out of it.
  const request = body?.action === 'saveCartridge' ? { action: body.action, cartridge: checked(body.cartridge) }
    : ['preparePackage', 'markPackage'].includes(body?.action) ? proven(body, journal) : body;
  const result = await ask(request);
  return result.cartridge ? { ...result, cartridge: checked(result.cartridge) } : result;
}
