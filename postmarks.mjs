// Which files a worker changed and who wrote to whom, taken only from outcomes
// OMP recorded. Message text, diffs and directories are never retained.
import { createHash } from 'node:crypto';
import { basename, isAbsolute, resolve } from 'node:path';
import { cleanIntent } from './signals.mjs';

const keepEdits = 40,
  keepMail = 16;
// Both ends of a message log it, milliseconds apart.
const sameMessage = 500;
const address = /^[a-z][\w+.-]*:\/\//i;
// local:// files live in the session's own artifact directory, not in a project.
const artifact = /[\\/]\d{4}-\d\d-\d\dT[\d-]+Z_[\w-]+[\\/]/;
const delivered = new Set(['injected', 'woken', 'revived']);

const list = (value) => (Array.isArray(value) ? value.filter((v) => v && typeof v === 'object') : []);
// OMP calls every main session Main, whatever project it belongs to.
const callsign = ({ parent, name }) => (parent ? name : 'Main');
// A bare number, or one before a slash, is another OMP process. Session logs
// do not say which session that is.
const isPeer = (name) => typeof name === 'string' && /^[\w.-]{1,64}$/.test(name) && !/^\d+$/.test(name);

export class Postmarks {
  edits = [];
  mail = []; // Agent names, until attachPostmarks resolves them.
  #self;
  #cwd;
  #writes = new Set(); // Outstanding write calls that name a file, not an address

  constructor(who) {
    this.#self = callsign(who);
  }

  push(record) {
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
      for (const c of list(message.content))
        if (c.type === 'toolCall' && c.name === 'write') this.#expect(c.id, c.arguments?.path);
    } else if (record.type === 'message' && message?.role === 'toolResult') this.#result(message, at);
    else if (record.type === 'custom_message' && record.customType === 'irc:incoming')
      this.#post(at, record.details?.from, this.#self);
    else if (record.type === 'custom' && record.customType === 'job_result') this.#commands(data?.result?.details, at);
  }

  #expect(id, path) {
    if (id && typeof path === 'string' && !address.test(path)) this.#writes.add(id);
  }

  #result({ toolName, toolCallId, isError, details }, at) {
    if (!details || typeof details !== 'object') return;
    if (toolName === 'write') {
      const file = this.#writes.delete(toolCallId);
      if (isError !== false) return;
      this.#sent(details.message, at);
      if (file && !details.touchesNoFiles) this.#edit(details.resolvedPath, at);
    } else if (toolName === 'edit') {
      // A rejected hunk fails the call, yet the other files were changed.
      if (isError === false || details.rejected) this.#changed(details, at);
    } else if (toolName === 'bash') this.#commands(details, at);
  }

  // Tools run from a shell command report their own outcomes.
  #commands(details, at) {
    if (!details || details.async?.state === 'running') return;
    const ran = ({ mode, exitCode }) => mode === 'execute' && exitCode === 0;
    for (const change of list(details.changes)) if (ran(change)) this.#changed(change.inner, at);
    for (const command of list(details.toolCommands))
      if (command.tool === 'write' && ran(command)) this.#sent(command.inner?.message, at);
  }

  #changed(details, at) {
    const paths = new Set();
    for (const file of list(details?.perFileResults ?? [details])) {
      if (file.rejected || file.isError || file.op === 'delete') continue;
      if (file.diff || file.diffOmitted || file.sourcePath) paths.add(file.path);
    }
    for (const path of paths) this.#edit(path, at);
  }

  #edit(path, at) {
    if (typeof path !== 'string' || !path || address.test(path)) return;
    if (!isAbsolute(path) && !this.#cwd) return;
    const file = resolve(this.#cwd ?? '/', path);
    if (artifact.test(file)) return;
    const key = createHash('sha256').update(file).digest('hex').slice(0, 16);
    this.edits.push({ at, key, name: cleanIntent(basename(file)) || 'file' });
    if (this.edits.length > keepEdits) this.edits.shift();
  }

  #sent(message, at) {
    if (message?.op !== 'send' || message.from !== this.#self) return;
    for (const { to, outcome } of list(message.receipts)) if (delivered.has(outcome)) this.#post(at, this.#self, to);
  }

  #post(at, from, to) {
    if (!isPeer(from) || !isPeer(to) || from === to) return;
    this.mail.push({ at, from, to });
    if (this.mail.length > keepMail) this.mail.shift();
  }
}

// Replaces agent names with worker IDs. Each message appears once, on its
// sender, even if both ends logged it. A name counts only within its own team,
// so mail to or from anyone absent is dropped.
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
    for (const { at, from, to } of raw ?? []) {
      const sender = roster.get(seat(homes[i], from)),
        recipient = roster.get(seat(homes[i], to));
      if (!sender || !recipient || (worker !== sender && worker !== recipient)) continue;
      const key = seat(sender.id, recipient.id);
      if (!routes.has(key)) routes.set(key, { sender, recipient, sent: [], received: [] });
      routes.get(key)[worker === sender ? 'sent' : 'received'].push(at);
    }
  });
  for (const { sender, recipient, sent, received } of routes.values()) {
    const times = sent.map((at) => {
      let match = -1;
      received.forEach((other, i) => {
        const gap = Math.abs(other - at);
        if (gap <= sameMessage && (match < 0 || gap < Math.abs(received[match] - at))) match = i;
      });
      return match < 0 ? at : Math.min(at, ...received.splice(match, 1));
    });
    sender.mail ??= [];
    for (const at of times.concat(received)) sender.mail.push({ at, from: sender.id, to: recipient.id });
  }
  for (const { mail } of workers) {
    mail?.sort((a, b) => a.at - b.at);
    if (mail?.length > keepMail) mail.splice(0, mail.length - keepMail);
  }
}
