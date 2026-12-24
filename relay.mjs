import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, lstatSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

// Every steerable session listens on its own socket in a folder only this user
// can enter. HOME locates it because XDG paths can differ between terminals.
const folder = join(homedir(), '.cache', 'after-hours');
const socketName = /^([0-9a-f]{16})\.(\d+)\.[0-9a-f]{8}\.sock$/;
const maxLine = 65_536,
  maxReply = 4 << 20; // Recorded diffs are far longer than any message.
const validFor = 5000;
const unknown = 'The session did not confirm. The message may or may not have arrived.';
const unconfirmed = 'The session did not confirm. A new session may or may not have started.';
const unswitched = 'The session did not confirm. The terminal may or may not have switched.';
const unread = 'The session did not answer.';

// Must match the worker IDs in watcher.mjs.
export const sessionId = (file) => createHash('sha256').update(resolve(file)).digest('hex').slice(0, 16);

function privateFolder() {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const stat = lstatSync(folder);
  if (!stat.isDirectory() || stat.uid !== process.getuid()) throw new Error(`${folder} must be a folder you own`);
  if (stat.mode & 0o077) chmodSync(folder, 0o700);
}
function readLine(socket, handle, limit = maxLine) {
  let text = '',
    done = false;
  socket.setEncoding('utf8');
  socket.on('data', (chunk) => {
    if (done) return;
    const seen = text.length;
    text += chunk;
    const end = text.indexOf('\n', seen);
    if (end >= 0) {
      done = true;
      handle(text.slice(0, end));
    } else if (text.length > limit) socket.destroy();
  });
}
function running(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code !== 'ESRCH';
  }
}

// Session side. Runs inside OMP, where an unhandled socket error ends the session.
export function listenAs(id, deliver, onError) {
  privateFolder();
  const path = join(folder, `${id}.${process.pid}.${randomBytes(4).toString('hex')}.sock`);
  const sockets = new Set();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.unref();
    socket.on('error', () => {});
    socket.on('close', () => sockets.delete(socket));
    readLine(socket, async (line) => {
      let reply;
      try {
        reply = await deliver(JSON.parse(line));
      } catch {
        reply = { ok: false, error: 'The session could not read the message.' };
      }
      if (!socket.destroyed) socket.end(JSON.stringify(reply) + '\n');
    });
  });
  server.on('error', onError);
  server.listen(path);
  server.unref();
  return {
    close() {
      server.close();
      for (const socket of sockets) socket.destroy();
      rmSync(path, { force: true });
    },
  };
}

// Office side. An idle link to each session shows when it leaves; every message
// uses its own connection, so a reply always belongs to that message.
export function createRelay(onChange) {
  privateFolder();
  const doors = new Map();
  function scan() {
    let names;
    try {
      names = readdirSync(folder);
    } catch {
      return;
    }
    for (const name of names) {
      const match = socketName.exec(name);
      if (!match || doors.has(name)) continue;
      const path = join(folder, name),
        door = { id: match[1], open: false },
        link = createConnection(path);
      doors.set(name, door);
      link.on('connect', () => {
        door.open = true;
        onChange();
      });
      link.on('error', (error) => {
        if (error.code === 'ECONNREFUSED' && !running(Number(match[2]))) rmSync(path, { force: true });
      });
      link.on('close', () => {
        doors.delete(name);
        if (door.open) onChange();
      });
      link.resume();
    }
  }
  scan();
  setInterval(scan, 1000).unref();
  // Resolves to { status, reply } or { status, error }.
  function ask(id, message, unknown, nothing) {
    const names = [...doors].filter(([, door]) => door.open && door.id === id).map(([name]) => name);
    if (!names.length) return Promise.resolve({ status: 404, error: 'This session is not connected.' });
    if (names.length > 1)
      return Promise.resolve({
        status: 409,
        error: `This session is open in more than one OMP process. ${nothing}`,
      });
    return new Promise((done) => {
      const link = createConnection(join(folder, names[0]));
      let sent = false;
      const finish = (answer) => {
        done(answer);
        link.destroy();
      };
      const lost = { status: 504, error: unknown };
      // Outlasts validFor: a session that wakes up later discards the message.
      link.setTimeout(validFor + 1000, () => finish(lost));
      link.on('connect', () => {
        sent = true;
        link.write(JSON.stringify({ ...message, until: Date.now() + validFor }) + '\n');
      });
      readLine(
        link,
        (line) => {
          try {
            const reply = JSON.parse(line);
            finish({ status: reply.ok === true ? 200 : 502, error: reply.error, reply });
          } catch {
            finish(lost);
          }
        },
        maxReply,
      );
      link.on('error', () => {});
      link.on('close', () => finish(sent ? lost : { status: 404, error: `This session just left. ${nothing}` }));
    });
  }
  // Without an id field, a session with an older extension refuses this
  // instead of taking it for a message. Its answer lacks the action's marker.
  async function act(name, id, unknown, nothing) {
    const answer = await ask(id, { [name]: id }, unknown, nothing);
    if (answer.reply && answer.reply[name] !== true)
      return {
        status: 502,
        error: `This session runs an older After Hours extension. Restart it first. ${nothing}`,
      };
    return answer;
  }
  return {
    ids: () => [...new Set([...doors.values()].filter((door) => door.open).map((door) => door.id))].sort(),
    async send({ id, text, mode }) {
      const { status, error, reply } = await ask(id, { id, text, mode }, unknown, 'Nothing was sent.');
      return { status, error, pending: reply?.pending === true };
    },
    async launch(id) {
      const { status, error, reply } = await act('launch', id, unconfirmed, 'Nothing was started.');
      return { status, error, session: reply?.session };
    },
    terminal: (id) => act('terminal', id, unswitched, 'Nothing was opened.'),
    changes: (id) => act('changes', id, unread, 'Nothing was read.'),
  };
}
