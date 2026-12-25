// Which files a worker changed and who wrote to whom, taken only from outcomes
// OMP recorded. Message text, diffs and directories are never retained.
import { createHash } from 'node:crypto';
import { basename, isAbsolute, resolve } from 'node:path';
import { cleanIntent } from './signals.mjs';

const keepEdits = 40,
  keepMail = 16;
// Both ends of a message log it, usually milliseconds apart. A busy recipient
// logs it later, so the same text is recognized after any delay.
const sameMessage = 500;
const address = /^[a-z][\w+.-]*:\/\//i;
// local:// files live in the session's own artifact directory, not in a project.
const artifact = /[\\/]\d{4}-\d\d-\d\dT[\d-]+Z_[\w-]+[\\/]/;
const delivered = new Set(['injected', 'woken', 'revived']);

const list = (value) => (Array.isArray(value) ? value.filter((v) => v && typeof v === 'object') : []);
// Pairs the two logs of one message. It never leaves attachPostmarks.
const digest = (text) =>
  typeof text === 'string' && text.trim() ? createHash('sha256').update(text.trim()).digest('base64') : undefined;
const ran = ({ mode, exitCode }) => mode === 'execute' && exitCode === 0;
const keyOf = (file) => createHash('sha256').update(file).digest('hex').slice(0, 16);
const isFile = (path) => typeof path === 'string' && path !== '' && !address.test(path);

// Paths an edit result shows as changed, leaving out rejected and deleted files.
function changedPaths(details) {
  const paths = new Set();
  for (const file of list(details?.perFileResults ?? [details])) {
    if (file.rejected || file.isError || file.op === 'delete') continue;
    if (file.diff || file.diffOmitted || file.sourcePath) paths.add(file.path);
  }
  return paths;
}
// Whether a successful result proves that a project file changed. `target` is
// the path given to a write call.
export function confirmsEdit(tool, details, target) {
  const inProject = (path) => isFile(path) && !artifact.test(path);
  const changed = (result) => [...changedPaths(result)].some(inProject);
  if (tool === 'write') return isFile(target) && !details?.touchesNoFiles && inProject(details?.resolvedPath);
  if (tool === 'edit') return changed(details);
  return tool === 'bash' && list(details?.changes).some((change) => ran(change) && changed(change.inner));
}
// OMP calls every main session Main, whatever project it belongs to.
const callsign = ({ parent, name }) => (parent ? name : 'Main');
// A bare number, or one before a slash, is another OMP process. Session logs
// do not say which session that is.
const isPeer = (name) => typeof name === 'string' && /^[\w.-]{1,64}$/.test(name) && !/^\d+$/.test(name);

export class Postmarks {
  // Keys of the files that the last record confirms were changed, or read if it
  // is the result of a read. Only the server's journal uses them.
  touched = [];
  edits = [];
  mail = []; // Agent names, until attachPostmarks resolves them.
  #self;
  #cwd;
  #writes = new Set(); // Outstanding write calls that name a file, not an address
  #bodies = new Map(); // Outstanding write calls -> digest of what they write
  #reads = new Map(); // Outstanding reads whose results name no file -> what they asked for
  #asked = 0; // When the outstanding calls were made

  constructor(who) {
    this.#self = callsign(who);
  }

  push(record) {
    if (this.touched.length) this.touched = [];
    if (!record || typeof record !== 'object') return;
    if (record.type === 'session') {
      if (typeof record.cwd === 'string' && isAbsolute(record.cwd)) this.#cwd = record.cwd;
      return;
    }
    const at = Date.parse(record.timestamp);
    if (!Number.isFinite(at)) return;
    const { message, data } = record;
    if (record.type === 'message' && message?.role === 'assistant') {
      this.#writes.clear();
      this.#bodies.clear();
      this.#reads.clear();
      this.#asked = at;
      for (const c of list(message.content)) {
        if (c.type !== 'toolCall') continue;
        if (c.name === 'write') this.#expect(c.id, c.arguments);
        // Another runtime gives the plain path. OMP's own may end in a line range.
        else if (c.name === 'read' && 'input' in c) this.#reads.set(c.id, c.arguments?.path);
      }
    } else if (record.type === 'message' && message?.role === 'toolResult') this.#result(message, at);
    else if (record.type === 'message' && message?.role === 'user' && message.parentIrc) {
      // OMP steers a busy agent with its parent's message. This only confirms a send.
      const { from, body } = message.parentIrc;
      this.#post(at, from, this.#self, { body: digest(body), confirms: true });
    } else if (record.type === 'custom_message' && record.customType === 'irc:incoming') {
      const { from, message: body, wakeRelay } = record.details ?? {};
      // OMP relays some replies itself, so no send was logged for them.
      this.#post(at, from, this.#self, wakeRelay === true ? { relay: true } : { body: digest(body) });
    } else if (record.type === 'custom' && record.customType === 'job_result')
      this.#commands(data?.result?.details, at);
  }

  #expect(id, args) {
    const { path, content } = args ?? {};
    if (!id || typeof path !== 'string') return;
    if (isFile(path)) this.#writes.add(id);
    else if (path.startsWith('agent://')) this.#bodies.set(id, digest(content));
  }

  #result({ toolName, toolCallId, isError, details }, at) {
    if (!details || typeof details !== 'object') return;
    if (toolName === 'write') {
      const file = this.#writes.delete(toolCallId);
      if (isError !== false) return;
      this.#sent(details.message, at, { body: this.#bodies.get(toolCallId), since: this.#asked });
      if (file && !details.touchesNoFiles) this.#edit(details.resolvedPath, at);
    } else if (toolName === 'edit') {
      // A rejected hunk fails the call, yet the other files were changed.
      if (isError === false || details.rejected) this.#changed(details, at);
    } else if (toolName === 'bash') this.#commands(details, at);
    else if (toolName === 'read') {
      const asked = this.#reads.get(toolCallId), { type, value } = details.meta?.source ?? {};
      this.#reads.delete(toolCallId);
      if (isError !== false || details.isDirectory) return;
      const file = this.#file(type === 'path' ? value : asked);
      if (file) this.touched.push(keyOf(file));
    }
  }

  // Tools run from a shell command report their own outcomes.
  #commands(details, at) {
    if (!details || details.async?.state === 'running') return;
    for (const change of list(details.changes)) if (ran(change)) this.#changed(change.inner, at);
    for (const command of list(details.toolCommands))
      if (command.tool === 'write' && ran(command))
        this.#sent(command.inner?.message, at, { body: digest(command.args?.content), since: 0 });
  }

  #changed(details, at) {
    for (const path of changedPaths(details)) this.#edit(path, at);
  }

  // Where a project file is, if that is known.
  #file(path) {
    if (!isFile(path) || (!isAbsolute(path) && !this.#cwd)) return;
    const file = resolve(this.#cwd ?? '/', path);
    if (!artifact.test(file)) return file;
  }

  #edit(path, at) {
    const file = this.#file(path);
    if (!file) return;
    const key = keyOf(file);
    this.touched.push(key);
    this.edits.push({ at, key, name: cleanIntent(basename(file)) || 'file' });
    if (this.edits.length > keepEdits) this.edits.shift();
  }

  #sent(message, at, evidence) {
    if (message?.op !== 'send' || message.from !== this.#self) return;
    for (const { to, outcome } of list(message.receipts))
      if (delivered.has(outcome)) this.#post(at, this.#self, to, evidence);
  }

  #post(at, from, to, evidence) {
    if (!isPeer(from) || !isPeer(to) || from === to) return;
    this.mail.push({ at, from, to, ...evidence });
    if (this.mail.length > keepMail) this.mail.shift();
  }
}

// Finds the inbound logs of one route's sends. Returns a row for each message:
// at the sender's time if its log is known, otherwise at the recipient's.
function reconcile(sent, received) {
  const inbound = received.filter((r) => !r.relay),
    rows = sent.map(({ at }) => ({ at }));
  // The same text, logged no earlier than the call that sent it.
  sent.forEach(({ body, since }, i) => {
    const match = body ? inbound.findIndex((r) => r.body === body && r.at >= since - sameMessage) : -1;
    if (match < 0) return;
    inbound.splice(match, 1);
    rows[i].received = true;
  });
  // Otherwise nearness shows one message, but differing texts leave its
  // arrival unproven: OMP may have altered one copy.
  sent.forEach(({ at, body }, i) => {
    if (rows[i].received) return;
    let match = -1;
    inbound.forEach((r, j) => {
      const gap = Math.abs(r.at - at);
      if (gap <= sameMessage && (match < 0 || gap < Math.abs(inbound[match].at - at))) match = j;
    });
    if (match < 0) return;
    const [r] = inbound.splice(match, 1);
    if (!body || !r.body) rows[i].received = true;
  });
  for (const r of received)
    if (r.relay || (!r.confirms && inbound.includes(r))) rows.push({ at: r.at, received: true });
  return rows;
}

// Replaces agent names with worker IDs. Each message appears once, on its
// sender, even if both ends logged it. `received` means that the recipient's
// own log holds the message, not that it was read or answered. A name counts
// only within its own team, so mail to or from anyone absent is dropped.
export function attachPostmarks(workers) {
  const byId = new Map(workers.map((worker) => [worker.id, worker])),
    roster = new Map(),
    routes = new Map();
  const team = (worker) => {
    while (byId.has(worker.parent)) worker = byId.get(worker.parent);
    return worker.parent ?? worker.id;
  };
  const seat = (home, name) => `${home}/${name}`;
  const homes = workers.map(team);
  workers.forEach((worker, i) => {
    const key = seat(homes[i], callsign(worker));
    roster.set(key, roster.has(key) ? null : worker);
  });
  workers.forEach((worker, i) => {
    const raw = worker.mail;
    delete worker.mail;
    for (const entry of raw ?? []) {
      const sender = roster.get(seat(homes[i], entry.from)),
        recipient = roster.get(seat(homes[i], entry.to));
      if (!sender || !recipient || (worker !== sender && worker !== recipient)) continue;
      const key = seat(sender.id, recipient.id);
      if (!routes.has(key)) routes.set(key, { sender, recipient, sent: [], received: [] });
      routes.get(key)[worker === sender ? 'sent' : 'received'].push(entry);
    }
  });
  for (const { sender, recipient, sent, received } of routes.values()) {
    const rows = reconcile(sent, received);
    if (!rows.length) continue;
    sender.mail ??= [];
    for (const { at, ...arrival } of rows) sender.mail.push({ at, from: sender.id, to: recipient.id, ...arrival });
  }
  for (const { mail } of workers) {
    mail?.sort((a, b) => a.at - b.at);
    if (mail?.length > keepMail) mail.splice(0, mail.length - keepMail);
  }
}
