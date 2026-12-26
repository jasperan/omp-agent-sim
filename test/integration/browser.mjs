// A private Chrome profile, an empty log directory and disabled control, so that
// neither the visual gate nor a recording ever touches real work.
import { mkdtempSync, mkdirSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';

export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function openOffice({ limit = 60_000, settings } = {}) {
  const temp = mkdtempSync(join(tmpdir(), 'after-hours-scenes-'));
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  const env = { ...process.env, OMP_AGENT_SIM_PORT: port, OMP_SESSIONS_DIR: join(temp, 'empty'),
    AFTER_HOURS_CONTROL: '0', AFTER_HOURS_REPORTS: '0', AFTER_HOURS_RUNTIMES: '', AFTER_HOURS_DATA: join(temp, 'data'), ...settings };
  mkdirSync(env.OMP_SESSIONS_DIR, { recursive: true });
  const app = spawn(process.execPath, [new URL('../../server.mjs', import.meta.url).pathname], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  const chrome = spawn(process.env.CHROME || 'google-chrome', ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', `--user-data-dir=${temp}/chrome`, '--remote-debugging-pipe', 'about:blank'],
    { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const jobs = new Map(), errors = [];
  let data = '', seq = 0, sessionId, stopped;
  function stop(error) {
    stopped = error;
    for (const job of jobs.values()) job.reject(error);
    jobs.clear();
  }
  chrome.once('error', stop);
  chrome.once('exit', (code, signal) => stop(new Error(`Chrome exited: ${signal ?? code}`)));
  chrome.stdio[3].on('error', stop);
  function call(method, params = {}) {
    if (stopped) return Promise.reject(stopped);
    return new Promise((resolve, reject) => {
      jobs.set(++seq, { resolve, reject });
      chrome.stdio[3].write(JSON.stringify({ method, params, sessionId, id: seq }) + '\0');
    });
  }
  chrome.stdio[4].setEncoding('utf8').on('data', chunk => {
    const messages = (data + chunk).split('\0');
    data = messages.pop();
    for (const msg of messages) {
      const { id, error, result, method, params } = JSON.parse(msg);
      if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description);
      if (!jobs.has(id)) continue;
      if (error) jobs.get(id).reject(new Error(error.message));
      else jobs.get(id).resolve(result);
      jobs.delete(id);
    }
  });
  async function evaluate(expression) {
    const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description);
    return result.value;
  }
  const deadline = setTimeout(() => { chrome.kill(); app.kill(); }, limit);
  async function close() {
    clearTimeout(deadline);
    app.kill();
    if (!stopped && chrome.pid) {
      const exited = once(chrome, 'exit');
      sessionId = undefined;
      chrome.stdio[3].end(JSON.stringify({ method: 'Browser.close', id: ++seq }) + '\0');
      const kill = setTimeout(() => chrome.kill(), 2000);
      await exited;
      clearTimeout(kill);
    }
    await rm(temp, { recursive: true, force: true, maxRetries: 5 });
  }
  try {
    await Promise.race([once(app.stdout, 'data'), once(app, 'exit').then(() => { throw new Error('Server failed'); })]);
    const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
    ({ sessionId } = await call('Target.attachToTarget', { targetId, flatten: true }));
    await call('Runtime.enable');
    await call('Page.enable');
  } catch (error) {
    await close();
    throw error;
  }
  return {
    call, evaluate, errors, close,
    server: app.pid,
    origin: `http://127.0.0.1:${port}/`,
    size: (width, height, deviceScaleFactor = 1) =>
      call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false }),
    visit: query => call('Page.navigate', { url: `http://127.0.0.1:${port}/?demo&${query}` }),
    async press(...keys) {
      const { root } = await call('DOM.getDocument');
      const { nodeId } = await call('DOM.querySelector', { nodeId: root.nodeId, selector: '#room' });
      await call('DOM.focus', { nodeId });
      for (const key of keys) for (const type of ['keyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key });
    },
  };
}
