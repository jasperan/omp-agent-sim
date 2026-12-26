// Follows Pi's own session logs (~/.pi/agent/sessions). OMP grew out of Pi, so
// the records are much alike. What differs is restated here: Pi's results don't
// name the file they changed, and an exit code is only told in the text.
import { homedir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { idFor, projectOf, readHead } from './watcher.mjs';

const tools = new Map([['ls', 'glob']]);
const list = (content) => (Array.isArray(content) ? content.filter((c) => c && typeof c === 'object') : []);
const nameOf = (name) => tools.get(name) ?? name;
// Pi accepts paths as a person would type them.
const pathOf = (path) => (typeof path === 'string' ? path.replace(/^@/, '').replace(/^~(?=\/|$)/, homedir()) : undefined);

// Pi ends the text of a failed call with how it failed.
const exited = /(?:^|\n)Command exited with code (\d+)\s*$/;
const timedOut = /(?:^|\n)Command timed out after [^\n]*$/;
const aborted = /(?:^|\n)(?:Command|Operation) aborted\s*$/;

function detailsOf({ toolName, isError, details, content }, path) {
  const known = details && typeof details === 'object' ? { ...details } : {};
  if (isError) {
    const text = list(content).findLast((c) => typeof c.text === 'string')?.text ?? '';
    if (aborted.test(text)) known.status = 'cancelled';
    else if (toolName === 'bash') {
      const code = exited.exec(text)?.[1];
      if (code) known.exitCode = Number(code);
      else if (timedOut.test(text)) known.timedOut = true;
    }
    return known;
  }
  if (toolName === 'bash') known.exitCode = 0;
  // Whether a write made a new file isn't logged.
  else if (toolName === 'write') known.resolvedPath = path;
  else if (toolName === 'edit') known.path = path;
  if (toolName === 'read' || known.truncation)
    known.meta = { source: toolName === 'read' ? { type: 'path', value: path } : undefined, truncation: known.truncation };
  return known;
}

function translator({ id, timestamp, cwd }) {
  const paths = new Map(); // Outstanding calls -> the file they name
  let begun = false;

  const spent = (timestamp, usage) => ({ type: 'usage', timestamp, usage });

  function* translate(row) {
    // A log read from the middle lacks its header.
    if (!begun) {
      begun = true;
      yield { type: 'session', id, timestamp, cwd };
    }
    const { type, timestamp: at, message } = row ?? {};
    if (typeof at !== 'string') return;
    if (type === 'model_change') yield { type, timestamp: at, model: `${row.provider}/${row.modelId}` };
    else if (type === 'usage') yield spent(at, row.usage);
    else if (type === 'compaction' || type === 'branch_summary') {
      if (type === 'compaction') yield { type, timestamp: at };
      if (row.usage) yield spent(at, row.usage);
    } else if (type !== 'message' || !message) return;
    else if (message.role === 'user') yield { type, timestamp: at, message: { role: 'user' } };
    else if (message.role === 'assistant') {
      paths.clear();
      const content = list(message.content).map((c) => {
        if (c.type !== 'toolCall') return c;
        paths.set(c.id, pathOf(c.arguments?.path));
        return { ...c, name: nameOf(c.name) };
      });
      yield { type, timestamp: at, message: { ...message, content, upstreamModel: message.responseModel } };
    } else if (message.role === 'toolResult') {
      // `usage` is that of models the tool itself asked, not the size of its result.
      const { usage, toolCallId, durationMs, ...result } = message;
      const details = detailsOf(message, paths.get(toolCallId));
      paths.delete(toolCallId);
      yield {
        type,
        timestamp: at,
        message: { ...result, toolCallId, toolName: nameOf(message.toolName), elapsedMs: durationMs, details },
      };
      if (usage) yield spent(at, usage);
    }
  }
  return (row) => [...translate(row)];
}

export function piLogs(root) {
  return {
    runtime: 'pi',
    root,
    ignores: new Set(),
    // Pi has a folder for each project, except in a session directory of one's own.
    holds: (file) => file.endsWith('.jsonl') && relative(root, file).split(sep).length <= 2,
    id: idFor,
    open(file) {
      let header;
      readHead(file, (row) => (header = row));
      if (header?.type !== 'session' || typeof header.cwd !== 'string') return;
      const project = projectOf(header.cwd);
      return {
        who: { id: idFor(file), project, name: project, parent: null, runtime: 'pi' },
        translator: () => translator(header),
      };
    },
    // Pi names the session that another was forked from, but neither works for the other.
    leads: (files) => files,
    team: () => [],
  };
}
