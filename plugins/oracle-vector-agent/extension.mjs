import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { lstatSync, realpathSync } from 'node:fs';
import { environment, python } from './runtime.mjs';

// One connection per enabled session. Only the worker sees Oracle credentials;
// only its metadata frames go in the session journal, never its response frames.
function openWorker(session, record, disconnected) {
  const child = spawn(python, ['-I', join(import.meta.dirname, 'worker.py'), 'worker', '--session', session], {
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  const pending = new Map();
  let next = 0, closed = false;
  function close() {
    if (closed) return;
    closed = true;
    child.stdin.end();
    if (child.exitCode === null) setTimeout(() => child.kill(), 1500).unref();
    for (const resolve of pending.values()) resolve();
    pending.clear();
  }
  function lost() {
    if (closed) return;
    close();
    disconnected();
  }
  child.once('error', lost);
  child.once('close', lost);
  child.stdin.on('error', lost);
  createInterface({ input: child.stdout }).on('line', line => {
    if (closed) return;
    let frame;
    try {
      frame = JSON.parse(line);
    } catch {
      return lost();
    }
    if (frame.event === 'driver') {
      const { id, action, phase } = frame;
      record({ id, action, phase });
    } else if (frame.event === 'error') lost();
    else pending.get(frame.id)?.(frame.ok ? frame.result : undefined);
  });
  return {
    session, close,
    request(op, body) {
      if (closed) return;
      const id = ++next;
      return new Promise(resolve => {
        const timer = setTimeout(lost, 20_000);
        pending.set(id, result => {
          clearTimeout(timer);
          pending.delete(id);
          resolve(result);
        });
        child.stdin.write(JSON.stringify({ id, op, ...body, deadline: Date.now() / 1000 + 20 }) + '\n');
      });
    },
  };
}

const tools = new Set(['bash', 'read', 'grep', 'find', 'glob', 'ls']);
export default function vectorAgent(pi) {
  const project = join(environment, '..', 'project');
  const scoped = !!lstatSync(project, { throwIfNoEntry: false });
  function allowed(ctx) {
    if (!scoped) return true;
    if (!ctx.cwd) return false;
    try {
      return realpathSync(ctx.cwd) === realpathSync(project);
    } catch {
      return false;
    }
  }
  const auto = scoped || process.env.AFTER_HOURS_VECTOR === '1';
  let enabled = auto, worker, retryAt = 0;
  function reset() {
    worker?.close();
    worker = undefined;
    enabled = auto;
    retryAt = 0;
  }
  for (const name of ['session_shutdown', 'session_switch', 'session_branch']) pi.on(name, reset);
  function current(ctx) {
    const session = ctx.sessionManager.getSessionId();
    if (worker && worker.session !== session) reset();
    if (!enabled || !session || Date.now() < retryAt) return;
    return worker ??= openWorker(session, data => {
      if (ctx.sessionManager.getSessionId() === session) pi.appendEntry('after-hours:oracledb', data);
    }, () => {
      worker = undefined;
      retryAt = Date.now() + 30_000;
      pi.logger.warn('Oracle Vector Agent disconnected. Keeping original tool results.');
    });
  }
  async function sessionStats(active, ctx, callId, outcome) {
    if (!active) return;
    const stats = await active.request('stats');
    if (worker !== active || ctx.sessionManager.getSessionId() !== active.session) return;
    const input = stats?.in_tokens, saved = stats?.saved_tokens;
    const reduction = Number.isSafeInteger(input) && Number.isSafeInteger(saved) &&
      saved > 0 && saved <= input && stats.out_tokens === input - saved
      ? 100 * saved / input : null;
    const entry = { session: active.session, reduction, saved: reduction ? saved : 0 };
    // Match the original size to the actual OMP receipt (its footer differs from Oracle's).
    if (callId && outcome) {
      entry.callId = callId;
      if (outcome.artifact_ref) {
        entry.originalChars = outcome.stats.chars_in;
        entry.originalTokens = outcome.in_tokens;
        entry.savedTokens = outcome.in_tokens - outcome.out_tokens;
      }
    }
    pi.appendEntry('after-hours:vector-reduction', entry);
    return stats;
  }
  pi.registerCommand('oracle-vector-agent', {
    description: 'on: rank and store long tool results in Oracle; off: disconnect; no argument: status',
    async handler(args, ctx) {
      if (args.trim() === 'off') {
        reset();
        enabled = false;
      } else if (args.trim() === 'on') {
        enabled = true;
        retryAt = 0;
      }
      if (!allowed(ctx)) return ctx.ui.notify('Oracle Vector Agent off outside the configured project.', 'info');
      if (!enabled) return ctx.ui.notify('Oracle Vector Agent off. Use /oracle-vector-agent on to enable this session.', 'info');
      const stats = await sessionStats(current(ctx), ctx);
      if (!stats) return ctx.ui.notify('Oracle Vector Agent unavailable. Run npm run oracle:doctor in After Hours.', 'warning');
      ctx.ui.notify(`Oracle Vector Agent on · ${stats.events} results · ${stats.saved_tokens} tokens saved`, 'info');
    },
  });
  pi.on('tool_result', async (event, ctx) => {
    if (!enabled || !tools.has(event.toolName) || event.parentToolCallId || event.details?.async?.state === 'running') return;
    const { path, command, i } = event.input;
    // OMP already pages internal resources. Never reshape a request to recover omitted lines.
    if (event.toolName === 'read' && (/^[\w-]+:\/\//.test(path) || /:\d/.test(path))) return;
    const parts = event.content.filter(part => part.type === 'text');
    const text = parts.map(part => part.text).join('\n');
    if (text.length < 800 || (text.length < 4000 && text.split('\n', 20).length < 20)) return;
    if (!allowed(ctx)) return;
    const active = current(ctx);
    if (!active) return;
    const outcome = await active.request('shape', {
      input: { tool: event.toolName, text, command, path, tool_call_id: event.toolCallId }, intent: i,
      model: ctx.model?.id, // Decides how many characters count as a token
    });
    if (worker !== active) return;
    await sessionStats(active, ctx, event.toolCallId, outcome);
    if (worker !== active || !outcome?.artifact_ref) return;
    // local:// is owned by OMP, not Oracle. A database row number is never a
    // session spill ID. Save the original first, and rewrite only the footer.
    const footer = outcome.text.lastIndexOf(`\nFull output: ${outcome.artifact_ref}`);
    if (footer === -1) return;
    let id;
    try {
      id = await ctx.sessionManager.saveArtifact(text);
    } catch {
      pi.logger.warn('Could not save an OMP artifact. Keeping original tool result.');
      return;
    }
    if (!id || worker !== active) return;
    const summary = `${outcome.text.slice(0, footer)}\nFull output: local://${id}.log`;
    return { content: [{ type: 'text', text: summary }, ...event.content.filter(part => part.type !== 'text')] };
  });
}
