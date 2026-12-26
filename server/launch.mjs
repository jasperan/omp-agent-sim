import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { accessSync, constants, statSync } from 'node:fs';
import { delimiter, isAbsolute, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

// Together these stay below the relay's wait for an answer.
const patience = 2000,
  settle = 1000;

// Relative PATH entries would resolve inside the project being opened.
export function executable(name) {
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    if (!isAbsolute(dir)) continue;
    const path = join(dir, name);
    try {
      accessSync(path, constants.X_OK);
      if (statSync(path).isFile()) return path;
    } catch {
      /* not in this folder */
    }
  }
}
export const run = (file, args, cwd) =>
  new Promise((done) =>
    execFile(file, args, { cwd, timeout: patience }, (error, stdout) => done({ error, stdout: stdout?.trim() })),
  );

// Opens a new OMP session in its own detached tmux terminal. Success means the
// terminal is still running after a moment, not that OMP has finished loading.
export async function launchSession(cwd) {
  const refuse = (error) => ({ ok: false, error });
  const tmux = executable('tmux'),
    omp = executable('omp');
  if (!tmux) return refuse('tmux is not installed. Nothing was started.');
  if (!omp) return refuse('The omp command was not found. Nothing was started.');
  if (!statSync(cwd, { throwIfNoEntry: false })?.isDirectory())
    return refuse('The session folder is gone. Nothing was started.');

  const id = randomUUID(),
    session = `office-${id.slice(0, 8)}`,
    port = process.env.OMP_AGENT_SIM_PORT;
  // tmux runs separate arguments without a shell. It would expand #(...) in a
  // -c folder, so the folder is passed as the working directory instead.
  // The explicit ID keeps autoResume from reopening an existing session.
  const opened = await run(
    tmux,
    [
      ...['new-session', '-d', '-s', session, '-e', 'AFTER_HOURS_CONTROL=1'],
      ...(port ? ['-e', `OMP_AGENT_SIM_PORT=${port}`] : []),
      ...[omp, '--session-id', id],
    ],
    cwd,
  );
  if (opened.error?.killed)
    return refuse(`tmux did not answer. Session ${session} may or may not have started.`);
  if (opened.error) return refuse('tmux could not open a terminal. Nothing was started.');

  await sleep(settle);
  const panes = await run(tmux, ['list-panes', '-s', '-t', `=${session}`, '-F', '#{pane_dead}'], cwd);
  if (panes.error?.killed) return refuse(`tmux did not answer. Session ${session} may or may not be running.`);
  if (panes.error || panes.stdout !== '0') return refuse('OMP closed right after it started.');
  return { ok: true, session };
}
