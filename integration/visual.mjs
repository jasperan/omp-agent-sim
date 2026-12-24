// Browser gate: npm run test:visual [-- --accept].
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { openOffice, pause } from './browser.mjs';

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
if (output) mkdirSync(output, { recursive: true });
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
const office = await openOffice();
try {
  await office.size(1440, 900);
  for (const [name, params] of Object.entries(scenes)) {
    const query = new URLSearchParams({ motion: 'off', at: 0, season: 'autumn', weather: 'clear', ...Object.fromEntries(new URLSearchParams(params)) });
    await office.visit(query);
    let actual;
    for (let n = 0; n < 60 && !actual && !office.errors.length; n++) {
      await pause(100);
      actual = await office.evaluate(`(${sample})()`);
    }
    if (name === 'portrait') {
      await office.press('ArrowRight', '+', '+');
      await pause(300);
      actual = await office.evaluate(`(${sample})()`);
    }
    assert.deepEqual(office.errors, []);
    assert.ok(actual && Math.max(...actual) - Math.min(...actual) > 80, `${name}: missing or blank office`);
    if (output) {
      const shot = await office.call('Page.captureScreenshot');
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
  await office.close();
}
