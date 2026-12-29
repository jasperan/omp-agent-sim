import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { createJournal } from './journal.mjs';
import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve, extname } from 'node:path';
import { gzipSync } from 'node:zlib';
import { idFor, watchOffice } from './watcher.mjs';
import { actionTag, createReports } from './activity-reports.mjs';
import { runtimeSources } from './runtimes.mjs';
import { createMemory } from './memory.mjs';
import { createSavings } from './savings.mjs';
import { createRelay } from './relay.mjs';
import { localPage, sharedTotals, sharedWorker } from './visibility.mjs';
import { usageReader } from './omp-usage.mjs';
import { recordings, replay } from './replay.mjs';
import { createControls } from './controls.mjs';
import { createCounter } from './result-tokens.mjs';
import { createTraffic } from './traffic.mjs';

const port = Number(process.env.OMP_AGENT_SIM_PORT || process.env.PORT || 4317);
const managed = process.argv.includes('--managed');
let lastContact = Date.now();
const root = resolve(process.env.OMP_SESSIONS_DIR || `${homedir()}/.omp/agent/sessions`);
const rootId = idFor(root);
const savings = createSavings(root);
const journal = createJournal(root, { durable: process.env.AFTER_HOURS_JOURNAL === '1' });
const traffic = createTraffic();
const usage = usageReader();
const logs = { sources: runtimeSources(), presence: new Map(), tally: savings, journal, traffic: traffic.record };
const writes = new Map();
const reports = process.env.AFTER_HOURS_REPORTS === '1' ? createReports(process.env.AFTER_HOURS_REPORT_STORE, stored, traffic.record) : null;
if (reports) logs.savings = reports.savings;
if (reports && process.env.AFTER_HOURS_REPORT_PROJECT !== undefined) {
  const path = process.env.AFTER_HOURS_REPORT_PROJECT;
  if (!path.startsWith('/')) throw new Error('AFTER_HOURS_REPORT_PROJECT must be an absolute directory');
  logs.scope = { path: realpathSync(path), ids: new Set() };
}
// What kind of work was shortened stays on this computer.
logs.shortened = (id, { ticket, saved, delivered, category }) => {
  const message = (more) => `event: shortened\ndata: ${JSON.stringify({ id, ticket, saved, delivered, ...more })}\n\n`;
  const local = message({ category }), shared = message();
  for (const client of clients) if (!client.writableNeedDrain) client.write(client.local ? local : shared);
};
const eligible = id => !logs.scope || logs.scope.ids.has(id);
const maxText = 4000,
  maxBody = 32_768,
  maxVaultBody = 4 << 20,
  maxVaultCalls = 4;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
// Everything in web/ belongs to the page, each file at its path from there.
const web = new URL('../web/', import.meta.url);
const files = readdirSync(web, { recursive: true }).map((file) => file.replaceAll('\\', '/')).filter((file) => /\.(js|css|svg)$/.test(file)).sort();
const assets = new Map(
  files.map((file) => ['/' + file, { type: types[extname(file)], data: readFileSync(new URL(file, web)) }]),
);
// The page names one release of its files, so a browser can keep them until they change.
const print = createHash('sha256');
for (const [path, { data }] of assets) print.update(path).update(data);
const release = `v/${print.digest('hex').slice(0, 16)}/`;
const html = readFileSync(new URL('index.html', web), 'utf8');
// Every module the page needs to open. Those it imports on demand load only then.
const modules = new Set(Array.from(html.matchAll(/<script [^>]*src="([\w/-]+\.js)"/g), ([, file]) => file));
for (const file of modules)
  for (const [, next] of String(assets.get('/' + file)?.data).matchAll(/^\s*(?:import|export)\b(?:[^'"();]*?\bfrom)?\s*['"](\.\.?\/[\w./-]+\.js)['"]/gm))
    modules.add(new URL(next, `file:///${file}`).pathname.slice(1));
const page = html
  .replace(/(href|src)="([\w/-]+\.(?:js|css|svg))"/g, `$1="${release}$2"`)
  .replace('</title>', `</title>${Array.from(modules, (file) => `<link rel="modulepreload" href="${release}${file}">`).join('')}`);
const index = { type: types['.html'], data: Buffer.from(page) };
assets.set('/', index).set('/index.html', index);

const clients = new Set();
let office = { available: false, workers: [] },
  memory = {},
  snapshot,
  shared;
// Steering is off unless asked for; without it no session is ever contacted.
let watcher;
const relay =
  process.env.AFTER_HOURS_CONTROL === '1' && process.platform !== 'win32'
    ? createRelay(() => {
        watcher?.refresh();
        publish();
      })
    : undefined;

const controls = createControls(relay);
// One tokenizer thread returns receipts in request order. Tags never reach SSE.
const tags = [];
const countResult = createCounter(receipt => {
  const tag = reports && tags.shift();
  if (tag) {
    const { ticket, ...counts } = receipt;
    reports.append(tag, counts);
  }
  const event = `event: tool-tokens\ndata: ${JSON.stringify(receipt)}\n\n`;
  for (const client of clients) if (!client.writableNeedDrain) client.write(event);
});

// When Oracle last confirmed a save of each worker's activity. A page sends a light for
// every later time it sees, and none for the one it opened with.
function stored(ids) {
  const at = Date.now();
  for (const id of ids) writes.set(id, at);
  publish();
}
function publish() {
  const { available } = office, totals = office.totals && { ...office.totals, daily: savings.days };
  const workers = writes.size ? office.workers.map(w => writes.has(w.id)
    ? { ...w, savedAt: writes.get(w.id) } : w) : office.workers;
  const access = reports ? (logs.scope ? workers.map(w => w.id).filter(eligible) : true) : undefined;
  const next = `data: ${JSON.stringify({ available, totals, workers, memory, connectedIds: relay?.ids() ?? [], reports: access })}\n\n`;
  if (next === snapshot) return;
  snapshot = next;
  shared = `data: ${JSON.stringify({ available, totals: sharedTotals(totals), workers: workers.map(sharedWorker), memory, connectedIds: [] })}\n\n`;
  for (const client of clients) update(client);
}
// A slow client skips to the newest snapshot once it has caught up.
function update(client) {
  client.behind = client.writableNeedDrain;
  if (!client.behind) client.write(client.local ? snapshot : shared);
}
function startWatcher() {
  const remember = createMemory(root, (next) => {
    memory = next;
    publish();
  });
  watcher = watchOffice(
    root,
    (json) => {
      office = JSON.parse(json);
      if (writes.size) {
        const present = new Set(office.workers.map(w => w.id));
        for (const id of writes.keys()) if (!present.has(id)) writes.delete(id);
      }
      memory = remember(office.workers);
      publish();
    },
    () => relay?.ids() ?? [],
    (id, record, who) => {
      const log = reports && who && eligible(id);
      if (!clients.size && !log) return;
      if (reports) tags.push(log ? actionTag(who, record) : undefined);
      countResult(id, record);
    },
    logs,
  );
}
// A named event, so the page can tell a quiet office from a dead connection.
// It carries this machine's clock because the browser may run on another one.
const tick = () => `event: tick\ndata: ${Date.now()}\n\n`;
setInterval(() => {
  for (const client of clients) if (!client.writableNeedDrain) client.write(tick());
  if (managed && clients.size === 0 && Date.now() - lastContact > 90000) process.exit(0);
}, 15000);

// Everything that can reach a session or the vault comes through here.
async function command(req, res, run, limit = maxBody) {
  const reply = (status, error, result) =>
    res
      .writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      .end(JSON.stringify(status === 200 ? { ok: true, ...result } : { ok: false, error }));
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return reply(405, 'Use POST.');
  }
  // Browsers always name the origin of a POST, so a missing one is refused too.
  if (!localPage(req) || !req.headers.origin || req.headers['x-after-hours'] !== '1')
    return reply(403, 'This is only available from the office page on this computer.');
  if (run !== store && !relay) return reply(403, 'This office is read-only. Restart it with AFTER_HOURS_CONTROL=1 to reach sessions.');
  if (!/^application\/json\s*(;|$)/i.test(req.headers['content-type'])) return reply(415, 'Send JSON.');
  if (!(Number(req.headers['content-length']) <= limit)) return reply(413, 'The message is too long.');
  let body;
  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    body = { ...JSON.parse(Buffer.concat(chunks).toString()) };
  } catch {
    return reply(400, 'The request could not be read.');
  }
  if (run !== store && (typeof body.id !== 'string' || !/^[0-9a-f]{16}$/.test(body.id))) return reply(400, 'Unknown session.');
  return run(body, reply);
}
// Books, cartridges and the like in Oracle. The office runs without it, so nothing of
// it loads before it is asked for. An error with a status is meant for the page.
let storing = 0;
async function store(body, reply) {
  if (storing >= maxVaultCalls) return reply(429, 'The vault is busy. Try again in a moment.');
  storing++;
  try {
    const { vault } = await import('./vault.mjs');
    reply(200, undefined, await vault(body, journal, traffic.record));
  } catch (e) {
    const known = Number.isInteger(e?.status) && e.status >= 400 && e.status < 600;
    if (!known) console.warn('Vault:', e?.code ?? e?.name);
    reply(known ? e.status : 502, known ? e.message : 'The vault is unavailable.');
  } finally {
    storing--;
  }
}
async function steer({ id, text, mode }, reply) {
  if (mode !== 'steer' && mode !== 'followUp') return reply(400, 'Unknown delivery mode.');
  if (typeof text !== 'string' || !text.trim()) return reply(400, 'Write a message first.');
  if (text.length > maxText) return reply(413, `Keep messages under ${maxText} characters.`);
  const { status, error, pending } = await relay.send({ id, text, mode });
  reply(status, error, pending ? { pending } : undefined);
}
// Only the ID is used. The session itself knows its folder and what to run.
async function launch({ id }, reply) {
  const { status, error, session } = await relay.launch(id);
  reply(status, error, { session });
}

let projecting = false;
async function archive(req, res) {
  if (!localPage(req) || req.headers['x-after-hours'] !== '1') return res.writeHead(403).end();
  const id = new URLSearchParams(req.url.split('?')[1]).get('id');
  if (id !== null && !/^[0-9a-f]{16}$/.test(id)) return res.writeHead(400).end();
  if (projecting) return res.writeHead(429).end();
  projecting = true;
  try {
    const data = id ? await replay(root, id, logs) : await recordings(root, logs);
    if (!data) return res.writeHead(404).end();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(data));
  } catch {
    res.writeHead(500).end();
  } finally {
    projecting = false;
  }
}

createServer((req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'",
  );
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host)) return res.writeHead(403).end();
  const path = req.url.split('?')[0];
  if (path === '/generation') {
    // Local extension only. These transient strokes must never enter snapshot history.
    if (req.method !== 'POST' || req.headers.origin || !req.headers['x-omp-generation'])
      return res.writeHead(403).end();
    let pulse;
    try {
      pulse = JSON.parse(req.headers['x-omp-generation']);
    } catch {
      return res.writeHead(400).end();
    }
    const { id, at, seq, active, tps, estimated } = pulse ?? {};
    if (
      typeof id !== 'string' ||
      !/^[0-9a-f]{16}$/.test(id) ||
      !Number.isSafeInteger(at) ||
      !Number.isSafeInteger(seq) ||
      typeof active !== 'boolean' ||
      (tps !== undefined && !(Number.isFinite(tps) && tps > 0)) ||
      (estimated !== undefined && estimated !== true)
    )
      return res.writeHead(400).end();
    if (clients.size && Math.abs(Date.now() - at) < 350 && office.workers.some((w) => w.id === id)) {
      const event = `event: generation\ndata: ${JSON.stringify({ id, at, seq, active, tps, estimated })}\n\n`;
      for (const client of clients) if (!client.writableNeedDrain) client.write(event);
    }
    return res.writeHead(204).end();
  }
  if (path === '/steer') return command(req, res, steer);
  if (path === '/launch') return command(req, res, launch);
  if (path === '/terminal') return command(req, res, controls.terminal);
  if (path === '/changes') return command(req, res, controls.changes);
  if (path === '/vault') return command(req, res, store, maxVaultBody);
  if (req.method !== 'GET') return res.writeHead(403).end();
  if (path === '/omp-usage') {
    if (!localPage(req) || req.headers['x-after-hours'] !== 'limits') return res.writeHead(403).end();
    usage().then(data => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(data)));
    return;
  }
  if (path === '/oracle-traffic') {
    if (!localPage(req)) return res.writeHead(403).end();
    const page = traffic.read(new URLSearchParams(req.url.slice(path.length + 1)).get('since'));
    if (!page) return res.writeHead(204).end();
    return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(page));
  }
  if (path === '/health') {
    lastContact = Date.now();
    const lease = req.headers['x-omp-session'] ?? req.headers['x-omp-leave'];
    if (lease && !req.headers.origin && !req.headers['sec-fetch-site'] &&
        !Object.keys(req.headers).some(key => key === 'forwarded' || key.startsWith('x-forwarded-')) &&
        lease.startsWith(rootId + ':') && /^[0-9a-f]{16}$/.test(lease.slice(17))) {
      const id = lease.slice(17);
      if (req.headers['x-omp-session']) {
        const at = logs.presence.get(id)?.at ?? lastContact;
        logs.presence.set(id, { at, until: lastContact + 75_000 });
      } else logs.presence.delete(id);
      watcher?.refresh();
    }
    return res.writeHead(204, { 'X-OMP-Agent-Sim': '1' }).end();
  }
  if (path === '/activity-report') {
    res.setHeader('Cache-Control', 'no-store');
    const reply = (status, data) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
    if (!localPage(req)) return reply(403, { error: 'Reports are local only.' });
    if (!reports) return reply(404, { error: 'Reports are disabled.' });
    const params = new URLSearchParams(req.url.slice(path.length + 1));
    const id = params.get('id'), offset = params.get('offset') ?? '0';
    if (!/^[0-9a-f]{16}$/.test(id) || !/^\d{1,9}$/.test(offset)) return reply(400, { error: 'Invalid report request.' });
    if (!eligible(id)) return reply(404, { error: 'Reports are disabled for this agent.' });
    return Promise.resolve(reports.report(id, Number(offset))).then(report =>
      report ? reply(200, report) : reply(503, { error: 'Oracle activity history is unavailable.' }));
  }
  if (path === '/recordings') return archive(req, res);
  if (path === '/journal') {
    // What the crew did is for this computer only. It never enters the shared feed.
    if (!localPage(req)) return res.writeHead(403).end();
    const tag = `"${journal.cursor}"`;
    res.setHeader('ETag', tag);
    if (req.headers['if-none-match'] === tag) return res.writeHead(304).end();
    const from = new URLSearchParams(req.url.slice(path.length + 1)).get('since');
    return res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }).end(journal.read(from));
  }
  if (path === '/events') {
    res.local = localPage(req);
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' });
    res.on('drain', () => {
      if (res.behind) update(res);
    });
    res.on('close', () => {
      clients.delete(res);
      lastContact = Date.now();
    });
    res.write(tick());
    clients.add(res);
    update(res);
    return;
  }
  const versioned = path.startsWith('/' + release),
    asset = assets.get(versioned ? path.slice(release.length) : path);
  if (!asset || (versioned && asset === index)) return res.writeHead(404).end();
  if (versioned) res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
  res.setHeader('Vary', 'Accept-Encoding');
  let { data } = asset;
  if (/\bgzip\b/.test(req.headers['accept-encoding'])) {
    res.setHeader('Content-Encoding', 'gzip');
    data = asset.zipped ??= gzipSync(data);
  }
  res.writeHead(200, { 'Content-Type': asset.type + '; charset=utf-8' }).end(data);
}).on('error', (error) => {
  if (error.code !== 'EADDRINUSE') throw error;
  console.error(`Port ${port} is in use. If that is an office you already have, open http://127.0.0.1:${port}/.\nTo start a second one, choose another port: OMP_AGENT_SIM_PORT=${port + 3} npm start`);
  process.exit(1);
}).listen(port, '127.0.0.1', () => {
  if (managed) process.stdout.end('ready');
  else {
    console.log(`After Hours · http://127.0.0.1:${port}`);
    if (relay) console.log('Steering enabled for opted-in sessions');
  }
  startWatcher();
});
