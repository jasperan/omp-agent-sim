// Follows what the hooks in plugins/capy note about Capy threads and subagents
// on this computer. Capy itself keeps its transcripts on its servers.
import { homedir } from 'node:os';
import { basename, join, relative, sep } from 'node:path';
import { idFor, projectOf, readHead } from './watcher.mjs';

const tools = new Map([['apply_patch', 'edit'], ['pr.create', 'pr'], ['pr.edit', 'pr']]);
const nameOf = (name) => tools.get(name) ?? name;

// Oracle Vector Agent's hook runs a command through a wrapper. This is the command itself.
const wrapped = /^ova_pwd=\$\(mktemp\); .*? -- '([\s\S]*?)(?:'; ova_code=\$\?;[\s\S]*)?$/;
function commandOf(command) {
  const inner = wrapped.exec(command ?? '')?.[1];
  return inner === undefined ? command : inner.replaceAll(`'\\''`, `'`);
}

// Capy checks out a repository for a thread in ~/.capy/worktrees/<thread>/<repository>.
const worktree = /[\\/]\.capy[\\/]worktrees[\\/][^\\/]+[\\/]([^\\/]+)/;
function projectAt(cwd) {
  const repository = worktree.exec(cwd)?.[1];
  return projectOf(repository ? join(homedir(), repository) : cwd);
}

function detailsOf({ tool, isError, exitCode }, { path, paths }) {
  if (tool === 'bash') return { exitCode };
  if (isError) return {};
  if (tool === 'write') return { resolvedPath: path };
  if (tool === 'edit') return { path, diffOmitted: true };
  if (tool === 'apply_patch') return { perFileResults: (paths ?? []).map((path) => ({ path, diffOmitted: true })) };
  if (tool === 'pr.create') return { gitOperation: { pr: { action: 'created' } } };
  return {};
}

function translator({ thread, timestamp, cwd }) {
  const calls = new Map(); // Call ID -> { tool, key, block } awaiting its result
  let begun = false,
    serial = 0;
  const message = (timestamp, message) => ({ type: 'message', timestamp, message });
  const argumentsOf = ({ command, filePath, filePaths } = {}) => ({ command: commandOf(command), path: filePath, paths: filePaths });

  // A hook isn't told the ID of its call, and other plugins may change the input in between.
  function take(tool, key) {
    let found;
    for (const [id, call] of calls) {
      if (call.tool !== tool) continue;
      if (call.key === key) {
        found = id;
        break;
      }
      found ??= id;
    }
    calls.delete(found);
    return found ?? `call-${++serial}`;
  }

  function* translate(row) {
    if (!begun) {
      begun = true;
      yield { type: 'session', id: thread, timestamp, cwd };
    }
    const { type, timestamp: at, tool } = row ?? {};
    if (typeof at !== 'string') return;
    if (type === 'compact') yield { type: 'compaction', timestamp: at };
    else if (type === 'start' || type === 'prompt') {
      // A message can also arrive while a tool runs, which then goes on.
      if (type === 'start') calls.clear();
      if (!calls.size) yield message(at, { role: 'user' });
    } else if (type === 'stop') {
      calls.clear();
      yield message(at, { role: 'assistant', content: [], stopReason: 'stop' });
    } else if (typeof tool !== 'string') return;
    else if (type === 'call') {
      const id = `call-${++serial}`,
        name = nameOf(tool),
        args = argumentsOf(row.input);
      // `input` marks arguments that aren't whole.
      const block = { type: 'toolCall', id, name, arguments: args, input: undefined };
      calls.set(id, { tool, key: JSON.stringify(args), block });
      yield message(at, { role: 'assistant', content: Array.from(calls.values(), ({ block }) => block), stopReason: 'toolUse' });
      yield { type: 'custom', customType: 'tool_execution_start', timestamp: at, data: { toolCallId: id, toolName: name, args } };
    } else if (type === 'result') {
      const args = argumentsOf(row.input);
      // A command without an exit code may still be running in the background.
      const isError = row.isError ? true : tool === 'bash' && !Number.isInteger(row.exitCode) ? undefined : false;
      const result = { role: 'toolResult', toolCallId: take(tool, JSON.stringify(args)), toolName: nameOf(tool), content: [], isError, details: detailsOf(row, args) };
      // The output isn't known, so it must not count as empty.
      yield { ...message(at, result), derived: true };
    }
  }
  return (row) => [...translate(row)];
}

export function capyLogs(root) {
  const parts = (file) => relative(root, file).split(sep);
  const isLead = (file) => parts(file).length === 1;
  const leadOf = (file) => join(root, parts(file)[0] + '.jsonl');
  return {
    runtime: 'capy',
    root,
    ignores: new Set(),
    holds: (file) => file.endsWith('.jsonl') && parts(file).length <= 2,
    id: idFor,
    open(file) {
      let first;
      readHead(file, (row) => (first = row));
      if (typeof first?.cwd !== 'string') return;
      const project = projectAt(first.cwd),
        who = { id: idFor(file), project, name: project, parent: null, runtime: 'capy' };
      if (!isLead(file)) {
        const thread = basename(file, '.jsonl'),
          lead = leadOf(file),
          { parent, path } = first;
        who.name = `subagent-${/^[\d.]{1,20}$/.test(path) ? path : thread.slice(-4)}`;
        who.parent = idFor(typeof parent !== 'string' || parent === parts(file)[0] ? lead : join(root, parts(file)[0], `${parent}.jsonl`));
        who.aliases = [thread];
      }
      return { who, translator: () => translator(first) };
    },
    leads: (files) => files.filter(isLead),
    team: (lead, files) => files.filter((file) => !isLead(file) && leadOf(file) === lead),
  };
}
