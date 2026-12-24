import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { listenAs, sessionId } from './relay.mjs';
import { launchSession } from './launch.mjs';
import { registerGeneration } from './generation.mjs';

// Main sessions share one listener. The OS arbitrates simultaneous launches;
// the winner stays alive while any main session or browser is still present.
async function ensureOffice() {
  const port = Number(process.env.OMP_AGENT_SIM_PORT || 4317);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid OMP_AGENT_SIM_PORT');
  const url = `http://127.0.0.1:${port}/`;
  const probe = async () => {
    const response = await fetch(url + 'health', { redirect: 'manual', signal: AbortSignal.timeout(1500) });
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
  let pending;
  const start = () =>
    (pending ??= ensureOffice().finally(() => {
      pending = undefined;
    }));
  pi.registerCommand('office', {
    description: 'Start After Hours and show the local office URL',
    async handler(_args, ctx) {
      try {
        ctx.ui.notify(`After Hours · ${await start()}`, 'info');
      } catch (error) {
        ctx.ui.notify(`After Hours: ${error.message}`, 'error');
      }
    },
  });
  pi.on('session_start', (_event, ctx) => {
    if (ctx.agent.kind !== 'main' || process.env.OMP_AGENT_SIM_AUTOSTART === '0') return;
    const refresh = () => start().catch((error) => pi.logger.warn(`After Hours: ${error.message}`));
    ctx.setInterval(refresh, 30000);
    return refresh();
  });
  const port = Number(process.env.OMP_AGENT_SIM_PORT || 4317);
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

  // The office names a session; the folder and the command are decided here.
  async function launch(id, until) {
    const refuse = (error) => ({ ok: false, error });
    const now = sessionFile();
    if (!now || sessionId(now) !== id) return refuse('That session is no longer open here. Nothing was started.');
    if (context.agent.kind !== 'main') return refuse('Only a main session can open another one.');
    if (!(Date.now() <= until)) return refuse('The request expired. Nothing was started.');
    if (launching) return refuse('A new session is already starting.');
    launching = true;
    try {
      return await launchSession(context.cwd);
    } catch (error) {
      pi.logger.warn(`After Hours: ${error.message}`);
      return refuse('The new session could not be started.');
    } finally {
      launching = false;
    }
  }
  async function deliver({ id, text, mode, until, launch: from }) {
    if (from !== undefined) return { ...(await launch(from, until)), launch: true };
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
