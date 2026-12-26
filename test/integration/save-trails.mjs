// Opt-in: node --test test/integration/save-trails.mjs. Needs Chrome and the local Oracle
// database. Uses only an isolated test store and a temporary OMP log directory.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { idFor } from '../../server/watcher.mjs';
import { python } from '../../plugins/oracle-vector-agent/runtime.mjs';
import { openOffice, pause } from './browser.mjs';

const store = 'AH_TEST_' + randomBytes(4).toString('hex').toUpperCase();
const worker = new URL('../../plugins/oracle-vector-agent/reports.py', import.meta.url).pathname;
const crew = 4;

// Runs before the page's scripts. Counts the light that is really painted, and reads each
// worker's own trails from the same feed with the page's own rules.
function witness() {
  if (!location.host || location.search) return;
  window.painted = 0;
  window.lights = [];
  window.words = [];
  const write = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (text, ...at) {
    window.words.push(text);
    return write.call(this, text, ...at);
  };
  const close = CanvasRenderingContext2D.prototype.closePath;
  CanvasRenderingContext2D.prototype.closePath = function () {
    if (this.globalCompositeOperation === 'lighter') window.painted++;
    return close.call(this);
  };
  addEventListener('load', async () => {
    const { createTraffic } = await import(document.querySelector('link[href$="/server-room.js"]').href);
    const traffic = createTraffic(), known = new Set();
    let first = true;
    window.feed = new EventSource('./events');
    window.feed.onmessage = ({ data }) => {
      const { flights } = traffic(JSON.parse(data).workers, Date.now(), first);
      first = false;
      for (const f of flights) if (!known.has(f)) {
        known.add(f);
        window.lights.push({ worker: f.worker, returning: f.returning, start: f.start });
      }
    };
  });
}

test('every save that Oracle confirms sends light from its worker and back, and nothing else does', { timeout: 240_000 }, async (t) => {
  const temp = mkdtempSync(join(tmpdir(), 'ah-saves-')), sessions = join(temp, 'sessions'), offices = [];
  mkdirSync(join(sessions, 'grove'), { recursive: true });
  t.after(async () => {
    for (const office of offices) await office.close();
    execFileSync(python, ['-I', worker, '--store', store, '--drop'], { stdio: 'inherit' });
    rmSync(temp, { recursive: true, force: true });
  });
  const file = (n) => join(sessions, 'grove', `w${n}.jsonl`);
  const log = (n, ...rows) => appendFileSync(file(n), rows.map((row) => JSON.stringify({ timestamp: new Date().toISOString(), ...row }) + '\n').join(''));
  // A plain file read: no Oracle call and no shortened output, so any light is a save.
  const act = (n, id) => log(n,
    { type: 'message', message: { role: 'assistant', stopReason: 'toolUse', content: [{ type: 'toolCall', id, name: 'read', arguments: { path: 'a.txt' } }] } },
    { type: 'message', id, message: { role: 'toolResult', toolName: 'read', toolCallId: id, content: [{ type: 'text', text: 'done' }] } });
  for (let n = 0; n < crew; n++) {
    log(n, { type: 'session', id: `w${n}`, cwd: temp });
    act(n, 'history');
  }
  const ids = Array.from({ length: crew }, (_, n) => idFor(file(n)));

  async function open() {
    const office = await openOffice({ limit: 220_000, settings: { OMP_SESSIONS_DIR: sessions, AFTER_HOURS_REPORTS: '1',
      AFTER_HOURS_REPORT_STORE: store, AFTER_HOURS_REPORT_PROJECT: temp } });
    offices.push(office);
    await office.size(1440, 900);
    await office.call('Page.addScriptToEvaluateOnNewDocument', { source: `(${witness})()` });
    await office.call('Page.navigate', { url: office.origin });
    await pause(3000);
    office.lights = () => office.evaluate('window.lights');
    office.painted = () => office.evaluate('window.painted');
    office.settle = async (count, seconds) => {
      for (let i = 0; i < seconds * 10 && (await office.lights()).length < count; i++) await pause(100);
      return office.lights();
    };
    return office;
  }
  const both = (lights) => {
    const seen = {};
    for (const { worker, returning } of lights) (seen[worker] ??= []).push(returning ? 'reply' : 'request');
    return seen;
  };
  const everyone = Object.fromEntries(ids.map((id) => [id, ['request', 'reply']]));

  const office = await open();
  assert.deepEqual([await office.lights(), await office.painted()], [[], 0], 'history');

  await t.test('all of them save while still at their desks', async () => {
    for (let n = 0; n < crew; n++) act(n, 'first');
    const lights = await office.settle(2 * crew, 60);
    assert.deepEqual(both(lights), everyone);
    for (const { worker, returning, start } of lights) if (returning)
      assert.ok(start > lights.find((l) => l.worker === worker && !l.returning).start);
    await pause(700);
    if (process.env.SHOTS) {
      mkdirSync(process.env.SHOTS, { recursive: true });
      for (const n of [1, 2]) {
        writeFileSync(join(process.env.SHOTS, `saves-${n}.png`), Buffer.from((await office.call('Page.captureScreenshot')).data, 'base64'));
        await pause(900);
      }
    }
    assert.ok(await office.painted() > 0);
    assert.doesNotMatch(await office.evaluate(`window.words.join('\\n')`), /oracle|idle|\bcalls?\b|\breads?\b/i, 'only light tells of it');
    for (const id of ids) {
      const { total } = await office.evaluate(`fetch('./activity-report?id=${id}').then((r) => r.json())`);
      assert.equal(total, 1, 'Oracle really holds the row');
    }
  });

  await t.test('reloading replays none of them', async () => {
    await pause(3000);
    await office.call('Page.reload');
    await pause(3500);
    assert.deepEqual([await office.lights(), await office.painted()], [[], 0]);
  });

  await t.test('a second office on the same sessions sees its confirmations too', async () => {
    const second = await open();
    assert.deepEqual(await second.lights(), []);
    for (let n = 0; n < crew; n++) act(n, 'shared');
    const [here, there] = await Promise.all([office.settle(2 * crew, 30), second.settle(2 * crew, 30)]);
    assert.deepEqual([both(here), both(there)], [everyone, everyone]);
    await second.close();
    offices.pop();
  });

  await t.test('while Oracle is out of reach nothing is sent, and the save shows once it is confirmed', async () => {
    await pause(3000);
    const before = (await office.lights()).length, paint = await office.painted();
    // The connection to Oracle lives in a child of the server. Ending the one that waits
    // makes the save start another; ending that one too, before it connects, loses the
    // save on its way. The server tries again after ten seconds.
    const connection = () => {
      try {
        return Number(execFileSync('pgrep', ['-P', String(office.server), '-f', 'reports.py']));
      } catch { /* None at the moment. */ }
    };
    const idle = connection();
    process.kill(idle);
    while (connection()) await pause(20);
    act(0, 'offline');
    let saving;
    while (!(saving = connection())) await pause(20);
    process.kill(saving);
    await pause(6000);
    assert.deepEqual([(await office.lights()).length, await office.painted()], [before, paint]);
    const lights = await office.settle(before + 2, 40);
    assert.deepEqual(both(lights.slice(before)), { [ids[0]]: ['request', 'reply'] });
  });
  assert.deepEqual(office.errors, []);
});
