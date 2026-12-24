// Optional browser gate: node integration/visual.mjs [--accept]. A private
// Chrome profile, empty log directory and disabled control keep it off real work.
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import assert from 'node:assert/strict';

const baseline = new URL('./visual.json', import.meta.url);
const accept = process.argv.includes('--accept');
const expected = accept ? {} : JSON.parse(readFileSync(baseline, 'utf8'));
const output = process.env.SHOTS;
const scenes = {
  dawn: 'light=dawn&season=spring&weather=fog',
  day: 'light=day&season=summer&weather=clear',
  dusk: 'light=dusk&season=autumn&weather=wind',
  night: 'light=night&season=winter&weather=rain',
  crowd: 'light=day&scene=crowd',
  sleep: 'light=night&scene=sleep',
  annex: 'light=dusk&scene=changeover&at=45',
  server: 'light=dusk&scene=server',
  incident: 'light=day&scene=incident',
  portrait: 'light=dusk&season=spring',
};
const temp = mkdtempSync(join(tmpdir(), 'after-hours-scenes-'));
if (output) mkdirSync(output, { recursive: true });
const probe = createServer().listen(0, '127.0.0.1');
await once(probe, 'listening');
const { port } = probe.address();
probe.close();
const env = { ...process.env, OMP_AGENT_SIM_PORT: port, OMP_SESSIONS_DIR: join(temp, 'empty'),
  AFTER_HOURS_CONTROL: '0', AFTER_HOURS_RUNTIMES: '', AFTER_HOURS_DATA: join(temp, 'data') };
mkdirSync(env.OMP_SESSIONS_DIR);
const app = spawn(process.execPath, [new URL('../server.mjs', import.meta.url).pathname], { env, stdio: ['ignore', 'pipe', 'inherit'] });
const chrome = spawn(process.env.CHROME || 'google-chrome', ['--headless=new', '--disable-gpu', '--no-first-run',
  '--no-default-browser-check', `--user-data-dir=${temp}/chrome`, '--remote-debugging-pipe', 'about:blank'],
  { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
const jobs = new Map(), errors = [];
let data = '', seq = 0, sessionId;
let stopped;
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
  const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description);
  return result.value;
}
// Block means are insensitive to font antialiasing but detect missing sprites,
// an opaque skyline, a lost lighting pass or a shifted camera.
function sample() {
  const c = document.getElementById('room');
  if (!c || document.getElementById('startup')) return;
  const { width: w, height: h } = c;
  const rgba = c.getContext('2d').getImageData(0, 0, w, h).data;
  const values = [];
  for (let y = 0; y < 18; y++) for (let x = 0; x < 32; x++) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let j = Math.floor(y * h / 18); j < (y + 1) * h / 18; j += 2)
      for (let i = Math.floor(x * w / 32); i < (x + 1) * w / 32; i += 2) {
        const k = 4 * (j * w + i);
        r += rgba[k]; g += rgba[k + 1]; b += rgba[k + 2]; n++;
      }
    values.push(Math.round(r / n), Math.round(g / n), Math.round(b / n));
  }
  return values;
}
const deadline = setTimeout(() => { chrome.kill(); app.kill(); }, 20000);
try {
  await Promise.race([once(app.stdout, 'data'), once(app, 'exit').then(() => { throw new Error('Server failed'); })]);
  const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
  ({ sessionId } = await call('Target.attachToTarget', { targetId, flatten: true }));
  await call('Runtime.enable');
  await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  for (const [name, params] of Object.entries(scenes)) {
    const url = new URL(`http://127.0.0.1:${port}/?demo&motion=off&${params}`);
    if (!url.searchParams.has('at')) url.searchParams.set('at', '0');
    if (!url.searchParams.has('season')) url.searchParams.set('season', 'autumn');
    if (!url.searchParams.has('weather')) url.searchParams.set('weather', 'clear');
    await call('Page.navigate', { url: url.href });
    let actual;
    for (let n = 0; n < 30 && !actual && !errors.length; n++) {
      await new Promise(resolve => setTimeout(resolve, 100));
      actual = await evaluate(`(${sample})()`);
    }
    if (name === 'portrait') {
      const { root } = await call('DOM.getDocument');
      const { nodeId } = await call('DOM.querySelector', { nodeId: root.nodeId, selector: '#room' });
      await call('DOM.focus', { nodeId });
      for (const key of ['ArrowRight', '+', '+']) {
        for (const type of ['keyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key });
      }
      await new Promise(resolve => setTimeout(resolve, 300));
      actual = await evaluate(`(${sample})()`);
    }
    assert.deepEqual(errors, []);
    assert.ok(actual && Math.max(...actual) - Math.min(...actual) > 80, `${name}: missing or blank office`);
    if (output) {
      const shot = await call('Page.captureScreenshot');
      writeFileSync(join(output, name + '.png'), Buffer.from(shot.data, 'base64'));
    }
    if (accept) expected[name] = Buffer.from(actual).toString('base64');
    const before = Buffer.from(expected[name], 'base64');
    const delta = actual.map((v, i) => Math.abs(v - before[i]));
    const mean = delta.reduce((n, d) => n + d, 0) / delta.length;
    console.log(`${name}: mean channel difference ${mean.toFixed(2)}`);
    assert.ok(mean < 3 && delta.filter(x => x > 30).length < 15, `${name}: inspect render before accepting changes`);
  }
  if (accept) writeFileSync(baseline, JSON.stringify(expected, null, 2) + '\n');
} finally {
  clearTimeout(deadline);
  app.kill();
  if (!stopped && chrome.pid) {
    const exited = once(chrome, 'exit');
    chrome.stdio[3].end(JSON.stringify({ method: 'Browser.close', id: ++seq }) + '\0');
    const kill = setTimeout(() => chrome.kill(), 2000);
    await exited;
    clearTimeout(kill);
  }
  await rm(temp, { recursive: true, force: true, maxRetries: 5 });
}
