// What a linked session does for the office on this computer: show its own
// terminal, and hand over the file changes OMP recorded. Requests carry no
// path, pane or command, and nothing here enters the shared feed.
import { basename, isAbsolute, relative, resolve, sep } from 'node:path';
import { executable, run } from './launch.mjs';
import { confirmsEdit } from './postmarks.mjs';

const keep = 50, // Newest changes in one answer
  maxText = 24_000, // Characters of one change
  maxTotal = 400_000; // Characters of all changes together

const quote = (text) => (/^[\w/.-]+$/.test(text) ? text : `'${text.replaceAll("'", "'\\''")}'`);

// Points a tmux client at the pane this process runs in. Success means tmux
// lists the client on that pane afterwards.
export async function showTerminal() {
  const refuse = (error) => ({ ok: false, error });
  const { TMUX, TMUX_PANE: pane } = process.env;
  if (!TMUX || !/^%\d+$/.test(pane)) return refuse('This session is not running in tmux.');
  const tmux = executable('tmux'),
    ps = executable('ps');
  if (!tmux || !ps) return refuse('The tmux or ps command was not found. Nothing was opened.');

  // Every tmux call uses the server named by this process's own TMUX variable.
  const [own, place, list] = await Promise.all([
    run(ps, ['-o', 'tty=', '-p', String(process.pid)]),
    run(tmux, ['display-message', '-p', '-t', pane, '#{pane_id} #{pane_dead} #{session_id} #{pane_tty}']),
    run(tmux, [
      'list-clients',
      '-F',
      '#{client_control_mode} #{client_readonly} #{client_activity} #{session_id} #{client_name}',
    ]),
  ]);
  if (own.error || place.error || list.error) return refuse('tmux did not answer. Nothing was opened.');
  // The variables are inherited, so a detached process can carry another pane's
  // number. Only a shared terminal device proves that the pane is this one's.
  const [id, dead, session, tty] = place.stdout.split(' ');
  if (id !== pane || dead !== '0' || tty !== `/dev/${own.stdout}`)
    return refuse('This session is no longer in its tmux pane. Nothing was opened.');

  // Read-only clients belong to viewers, and control clients to other programs.
  const [client] = list.stdout
    .split('\n')
    .map((line) => {
      const [control, readonly, activity, at, ...name] = line.split(' ');
      return { usable: control !== '1' && readonly !== '1', activity, here: at === session, name: name.join(' ') };
    })
    .filter(({ usable, name }) => usable && name)
    .sort((a, b) => b.here - a.here || b.activity - a.activity);
  if (!client) {
    const socket = TMUX.replace(/,\d+,\d+$/, '');
    const server = socket === `/tmp/tmux-${process.getuid()}/default` ? '' : `-S ${quote(socket)} `;
    return { ok: true, focused: false, attach: `tmux ${server}attach -t ${pane}` };
  }

  const moved = await run(tmux, [
    ...['switch-client', '-c', client.name, '-t', pane, ';'],
    ...['list-clients', '-F', '#{pane_id} #{client_name}'],
  ]);
  if (moved.error?.killed) return refuse('tmux did not answer. The terminal may or may not have switched.');
  if (moved.error || !moved.stdout.split('\n').includes(`${pane} ${client.name}`))
    return refuse('tmux could not switch to this session.');
  return { ok: true, focused: true };
}

const list = (value) => (Array.isArray(value) ? value.filter((v) => v && typeof v === 'object') : []);

// The file changes OMP confirmed in this session, newest first, with the diffs
// it recorded. Files are never read, so later changes to them do not show.
export function recordedChanges(entries, cwd) {
  const found = [],
    writes = new Map(); // Outstanding write calls -> their arguments
  let at;

  function written(details, args) {
    if (confirmsEdit('write', details, args?.path))
      found.push({ at, kind: 'written', file: details.resolvedPath, text: args.content });
  }
  function edited(details) {
    for (const file of list(details?.perFileResults ?? [details])) {
      const { path, op, diff, sourcePath, rejected, isError } = file;
      if (op === 'delete') {
        if (!rejected && !isError && confirmsEdit('write', { resolvedPath: path }, path))
          found.push({ at, kind: 'deleted', file: path });
      } else if (confirmsEdit('edit', file)) found.push({ at, kind: 'edited', file: path, text: diff, from: sourcePath });
    }
  }
  // Tools run from a shell command report their own outcomes.
  function commands(details) {
    if (!details || details.async?.state === 'running') return;
    for (const { tool, mode, exitCode, args, inner } of list(details.changes)) {
      if (mode !== 'execute' || exitCode !== 0) continue;
      if (tool === 'write') written(inner, args);
      else edited(inner);
    }
  }

  for (const { type, timestamp, message, customType, data } of entries) {
    at = Date.parse(timestamp);
    if (!Number.isFinite(at)) continue;
    if (type === 'custom' && customType === 'job_result') commands(data?.result?.details);
    if (type !== 'message') continue;
    if (message?.role === 'assistant') {
      writes.clear();
      for (const call of list(message.content))
        if (call.type === 'toolCall' && call.name === 'write') writes.set(call.id, call.arguments);
    } else if (message?.role === 'toolResult') {
      const { toolName, toolCallId, isError, details } = message;
      if (toolName === 'write' && isError === false) written(details, writes.get(toolCallId));
      // A rejected hunk fails the call, yet the other files were changed.
      else if (toolName === 'edit' && (isError === false || details?.rejected)) edited(details);
      else if (toolName === 'bash') commands(details);
    }
  }

  // Where a file is outside the session's folder stays out of the answer.
  function place(file) {
    const path = relative(cwd, resolve(cwd, file));
    const outside = !path || path === '..' || path.startsWith('..' + sep) || isAbsolute(path);
    return outside ? { path: basename(file), outside } : { path };
  }
  let room = maxTotal;
  const recorded = found
    .slice(-keep)
    .reverse()
    .map(({ at, kind, file, text, from }) => {
      const change = { at, kind, ...place(file) };
      if (from) change.from = place(from).path;
      if (typeof text !== 'string' || (!text && kind === 'edited')) return change;
      if (kind === 'edited') {
        change.added = text.match(/^\+/gm)?.length ?? 0;
        change.removed = text.match(/^-/gm)?.length ?? 0;
      }
      const limit = Math.min(maxText, room);
      if (text.length > limit) {
        change.cut = true;
        text = text.slice(0, Math.max(0, text.lastIndexOf('\n', limit)));
        if (!text) return change;
      }
      room -= text.length;
      change.text = text;
      return change;
    });
  return { recorded, total: found.length };
}

// Office side. Handlers for the server's guarded command route; only the
// fields the page needs are passed on.
export function createControls(relay) {
  return {
    async terminal({ id }, reply) {
      const { status, error, reply: { focused, attach, shared } = {} } = await relay.terminal(id);
      reply(status, error, { focused, attach, shared });
    },
    async changes({ id }, reply) {
      const { status, error, reply: { recorded, total } = {} } = await relay.changes(id);
      reply(status, error, { changes: recorded, total });
    },
  };
}
