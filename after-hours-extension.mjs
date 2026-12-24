import { spawn } from 'node:child_process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listenAs, sessionId } from './relay.mjs';
import { launchSession } from './launch.mjs';
import { recordedChanges, showTerminal } from './controls.mjs';
import { registerGeneration } from './generation.mjs';

// Main sessions share one listener. The OS arbitrates simultaneous launches;
// the winner stays alive while any main session or browser is still present.
async function ensureOffice(presence) {
  const port = Number(process.env.OMP_AGENT_SIM_PORT || 4317);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid OMP_AGENT_SIM_PORT');
  const url = `http://127.0.0.1:${port}/`;
  const probe = async () => {
    const response = await fetch(url + 'health', {
      headers: presence ? { 'x-omp-session': presence } : undefined,
      redirect: 'manual', signal: AbortSignal.timeout(1500),
    });
    await response.body?.cancel();
    if (response.headers.get('x-omp-agent-sim') !== '1') throw new Error(`Port ${port} is already in use`);
  };
  try {
    await probe();
  } catch (error) {
    if ((error.cause?.code ?? error.code) !== 'ECONNREFUSED') throw error;
    const script = fileURLToPath(new URL('./server.mjs', import.meta.url));
    await new Promise((resolve, reject) => {
      const child = spawn('node', [script, '--managed'], {
        detached: true,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
        env: { ...process.env, PORT: String(port) },
      });
      child.once('error', reject);
      child.stdout.once('data', resolve);
      child.stdout.once('end', resolve);
      child.stdout.once('error', reject);
      child.unref();
    });
    await probe();
  }
  return url;
}

export default function afterHours(pi) {
  let pending, presence, timer;
  const port = Number(process.env.OMP_AGENT_SIM_PORT || 4317);
  function leave() {
    if (!presence) return;
    void fetch(`http://127.0.0.1:${port}/health`, {
      headers: { 'x-omp-leave': presence }, redirect: 'error', signal: AbortSignal.timeout(350),
    }).catch(() => {});
    presence = undefined;
  }
  function start(ctx) {
    // The session log may be lazy until the first turn. Announce only digests,
    // never a path, and never open a control channel for read-only sessions.
    if (ctx.agent.kind === 'main') {
      const file = ctx.sessionManager.getSessionFile();
      const next = file && `${sessionId(dirname(dirname(file)))}:${sessionId(file)}`;
      if (next !== presence) {
        leave();
        presence = next;
        pending = undefined;
      }
    }
    return pending ??= ensureOffice(presence).finally(() => { pending = undefined; });
  }
  pi.registerCommand('office', {
    description: 'Start After Hours and show the local office URL',
    async handler(_args, ctx) {
      try {
        ctx.ui.notify(`After Hours · ${await start(ctx)}`, 'info');
      } catch (error) {
        ctx.ui.notify(`After Hours: ${error.message}`, 'error');
      }
    },
  });
  function enter(_event, ctx) {
    if (ctx.agent.kind !== 'main' || process.env.OMP_AGENT_SIM_AUTOSTART === '0') return;
    if (timer) ctx.clearTimer(timer);
    const refresh = () => start(ctx).catch((error) => pi.logger.warn(`After Hours: ${error.message}`));
    timer = ctx.setInterval(refresh, 30000);
    return refresh();
  }
  for (const event of ['session_start', 'session_switch', 'session_branch']) pi.on(event, enter);
  pi.on('session_shutdown', (_event, ctx) => {
    if (timer) ctx.clearTimer(timer);
    timer = undefined;
    leave();
  });
  registerGeneration(pi, (pulse) => {
    // Best effort, never block generation or replay buffered activity after a disconnect.
    void fetch(`http://127.0.0.1:${port}/generation`, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(350),
      headers: { 'x-omp-generation': JSON.stringify(pulse) },
    }).catch(() => {});
  });
  if (process.env.AFTER_HOURS_CONTROL !== '1' || process.platform === 'win32') return;
  registerRelay(pi);
}

// Each opted-in agent has its own delivery socket.
function registerRelay(pi) {
  let context, file, door, timer, launching;
  const sessionFile = () => context.sessionManager.getSessionFile();

  const refuse = (error) => ({ ok: false, error });
  async function launch() {
    if (context.agent.kind !== 'main') return refuse('Only a main session can open another one.');
    if (launching) return refuse('A new session is already starting.');
    launching = true;
    try {
      return await launchSession(context.cwd);
    } finally {
      launching = false;
    }
  }
  // A subagent runs inside its lead's process, and so in its lead's terminal.
  const terminal = async () => ({ ...(await showTerminal()), shared: context.agent.kind !== 'main' });
  const changes = () => ({ ok: true, ...recordedChanges(context.sessionManager.getEntries(), context.cwd) });

  // The office only names a session. Folders, files, panes and commands are
  // decided here, by the session itself.
  const actions = {
    launch: { run: launch, nothing: 'Nothing was started.', failed: 'The new session could not be started.' },
    terminal: { run: terminal, nothing: 'Nothing was opened.', failed: 'The terminal could not be opened.' },
    changes: { run: changes, nothing: 'Nothing was read.', failed: 'The recorded changes could not be read.' },
  };
  async function act({ run, nothing, failed }, id, until) {
    const now = sessionFile();
    if (!now || sessionId(now) !== id) return refuse(`That session is no longer open here. ${nothing}`);
    if (!(Date.now() <= until)) return refuse(`The request expired. ${nothing}`);
    try {
      return await run();
    } catch (error) {
      pi.logger.warn(`After Hours: ${error.message}`);
      return refuse(failed);
    }
  }
  async function deliver(message) {
    const { id, text, mode, until } = message;
    for (const name in actions)
      if (message[name] !== undefined)
        return { ...(await act(actions[name], message[name], until)), [name]: true };
    const now = sessionFile();
    if (!now || sessionId(now) !== id)
      return { ok: false, error: 'That session is no longer open here. Nothing was sent.' };
    if (Date.now() > until) return { ok: false, error: 'The message expired before the session could take it.' };
    const refused = { ok: false, error: 'The session refused the message.' };
    try {
      const handed = pi.sendUserMessage(text, context.isIdle() ? undefined : { deliverAs: mode });
      if (typeof handed?.then !== 'function') return { ok: true };
      // The promise may last the agent's whole turn. Until it settles, the
      // message is submitted but not confirmed.
      return await Promise.race([
        handed.then(
          () => ({ ok: true }),
          (error) => {
            pi.logger.warn(`After Hours: ${error?.message}`);
            return refused;
          },
        ),
        new Promise((done) => setTimeout(done, 250, { ok: true, pending: true })),
      ]);
    } catch {
      return refused;
    }
  }
  function follow() {
    const next = sessionFile();
    if (next === file) return;
    door?.close();
    door = undefined;
    file = next;
    if (file) door = listenAs(sessionId(file), deliver, (error) => pi.logger.warn(`After Hours: ${error.message}`));
  }
  function enter(_event, ctx) {
    context = ctx;
    follow();
  }

  pi.on('session_start', (event, ctx) => {
    if (timer) ctx.clearTimer(timer);
    // Moving a session changes its file without a switch event.
    timer = ctx.setInterval(follow, 2000);
    enter(event, ctx);
  });
  pi.on('session_switch', enter);
  pi.on('session_branch', enter);
  pi.on('session_shutdown', (_event, ctx) => {
    ctx.clearTimer(timer);
    door?.close();
    door = undefined;
    file = undefined;
  });
}
