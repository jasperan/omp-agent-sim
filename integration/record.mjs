// Records the README's pictures and films from the demo: npm run record [-- name …].
// Stills and the GIF go to assets/. Films go to media/, which is not committed; publish
// them with: gh release upload media media/*.mp4 --clobber
// The page's clock is stepped one frame at a time, so a slow computer films smoothly.
import { mkdirSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { openOffice, pause } from './browser.mjs';

const click = id => `document.getElementById('${id}').click()`;
const film = { width: 1280, height: 720, fps: 20 };
const oracle = { scale: 2, clip: { x: 540, y: 90, width: 640, height: 360 } };
const takes = {
  'office.mp4': { ...film, query: 'at=40&light=night&weather=clear&season=winter', seconds: 26 },
  'desk.mp4': { ...film, query: 'at=20&light=dusk&weather=clear&season=autumn', keys: ['ArrowRight', '+', '+'], seconds: 14 },
  'shift.mp4': { ...film, query: 'at=0&light=dusk&weather=clear&season=autumn', seconds: 64, speed: 2.5 },
  'board.mp4': { ...film, query: 'at=20&light=dusk&weather=clear&season=autumn', run: click('board'), seconds: 12 },
  'oracle.mp4': { ...film, ...oracle, query: 'at=0&scene=server&light=night&weather=clear&season=winter', seconds: 14 },
  'after-hours.gif': { width: 1036, height: 583, fps: 10, query: 'at=44&light=dusk&weather=clear&season=autumn', seconds: 8 },
  'evening.png': { width: 1280, height: 720, query: 'at=52&light=night&weather=clear&season=winter' },
  'rooftop.png': { width: 1440, height: 900, query: 'at=20&light=dusk&weather=clear&season=autumn' },
  'board.png': { width: 1280, height: 720, query: 'at=20&light=dusk&weather=clear&season=autumn', run: click('board') },
  'team.png': { width: 1706, height: 960, query: 'at=60&light=dusk&weather=clear&season=autumn', run: click('team') },
  'oracle.png': { width: 1280, height: 720, ...oracle, query: 'at=0&scene=server&light=night&weather=clear&season=winter', wait: 3.8 },
};
const wanted = process.argv.slice(2);
for (const name of wanted) assert.ok(takes[name], `Unknown recording ${name}. Choose from ${Object.keys(takes).join(', ')}`);

// Installed before the page's own scripts: frames, timers and clocks wait for step().
function clapper() {
  // Nothing carries over from the take before, and it is always the same evening.
  if (location.host) localStorage.clear();
  let now = 0, id = 0, frames = [];
  const timers = new Map(), start = Date.UTC(2026, 8, 24, 19), RealDate = Date;
  performance.now = () => now;
  window.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [start + now])); }
    static now() { return start + now; }
  };
  window.requestAnimationFrame = fn => { frames.push([++id, fn]); return id; };
  window.cancelAnimationFrame = old => { frames = frames.filter(([n]) => n !== old); };
  const timer = repeat => (fn, ms = 0, ...args) => { timers.set(++id, { at: now + ms, every: repeat ? Math.max(1, ms) : 0, fn, args }); return id; };
  window.setTimeout = timer(false);
  window.setInterval = timer(true);
  window.clearTimeout = window.clearInterval = old => timers.delete(old);
  window.step = ms => {
    now += ms;
    for (const [key, t] of [...timers]) if (t.at <= now) {
      if (t.every) t.at += t.every;
      else timers.delete(key);
      t.fn(...t.args);
    }
    const due = frames;
    frames = [];
    for (const [, fn] of due) fn(now);
    for (const a of document.getAnimations()) { a.pause(); a.currentTime = (a.currentTime ?? 0) + ms; }
  };
}

mkdirSync('media', { recursive: true });
const office = await openOffice({ limit: 30 * 60_000 });
try {
  await office.call('Page.addScriptToEvaluateOnNewDocument', { source: `(${clapper})()` });
  await office.call('Emulation.setTimezoneOverride', { timezoneId: 'UTC' });
  for (const [name, { width, height, fps = 20, seconds = 0, speed = 1, scale = 1, clip, query, run, keys, wait = run || keys ? 1.5 : 0.5 }] of Object.entries(takes)) {
    if (wanted.length && !wanted.includes(name)) continue;
    await office.size(width, height, scale);
    await office.visit(query);
    for (let n = 0; n < 100 && !(await office.evaluate(`!!window.step && document.readyState === 'complete' && !document.getElementById('startup')`)); n++) await pause(50);
    await office.evaluate('document.fonts.ready.then(() => {})');
    const step = 1000 / fps, advance = () => office.evaluate(`step(${step})`);
    if (run) await office.evaluate(run);
    if (keys) await office.press(...keys);
    // Let the camera and any panel arrive before the first frame.
    for (let i = 0; i < wait * fps; i++) await advance();
    const shoot = async format => Buffer.from((await office.call('Page.captureScreenshot',
      { format, ...(format === 'jpeg' && { quality: 96 }), ...(clip && { clip: { ...clip, scale: 1 } }) })).data, 'base64');
    if (name.endsWith('.png')) writeFileSync(`assets/${name}`, await shoot('png'));
    else {
      const gif = name.endsWith('.gif');
      const encode = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', fps, '-i', '-',
        ...(gif ? ['-vf', 'split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=none', 'assets/' + name]
          : ['-c:v', 'libx264', '-crf', '20', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', 'media/' + name])].map(String),
      { stdio: ['pipe', 'inherit', 'inherit'] });
      const done = once(encode, 'exit');
      for (let i = 0; i < seconds * fps; i++) {
        for (let n = 0, whole = Math.floor((i + 1) * speed) - Math.floor(i * speed); n < whole; n++) await advance();
        if (!encode.stdin.write(await shoot('jpeg'))) await once(encode.stdin, 'drain');
      }
      encode.stdin.end();
      assert.equal((await done)[0], 0, `${name}: ffmpeg failed`);
    }
    assert.deepEqual(office.errors, []);
    console.log(name);
  }
} finally {
  await office.close();
}
