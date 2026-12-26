// Records the README's pictures and films from the demo: npm run record [-- name …].
// Pictures, moving or not, go to assets/. Films go to media/, which is not committed; publish
// them with: gh release upload media media/*.mp4 --clobber
// The page's clock is stepped one frame at a time, so a slow computer films smoothly.
import { mkdirSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { openOffice, pause } from './browser.mjs';

const click = id => `document.getElementById('${id}').click()`;
const press = selector => `document.querySelector('${selector}').click()`;
const film = { width: 1280, height: 720, fps: 20 };
const evening = 'at=60&light=dusk&weather=clear&season=autumn';
const still = room => ({ width: 1280, height: 960, query: `${evening}&room=${room}`, wait: 2.5 });
// The bridge is only drawn, so it is pressed where it hangs in the 640 by 360 picture.
const bridge = `(() => {
  const c = document.querySelector('.tower-canvas'), r = c.getBoundingClientRect();
  c.dispatchEvent(new MouseEvent('click', { clientX: r.left + r.width * 584 / 640, clientY: r.top + r.height * 223 / 360 }));
})()`;
// Over the bridge and into each room in turn: four seconds inside, one on the way.
const tour = ['tower', 'workshop', 'library', 'laboratory', 'academy', 'museum', 'arcade', 'treasury', 'utilities']
  .flatMap((room, i) => [[4 + i * 5, press(`dialog.ah-tower button[data-room="${room}"]`)], [8 + i * 5, press('.wing-back')]]);
const oracle = { scale: 2, clip: { x: 540, y: 90, width: 640, height: 360 } };
// The stage of a wide window without the bars above and below it, at two canvas pixels to the room pixel.
const wide = { width: 1920, height: 1110, clip: { x: 0, y: 54, width: 1920, height: 1000 } };
const takes = {
  'hero.webp': { ...wide, fps: 8, query: 'at=40&light=night&weather=clear&season=winter', seconds: 10 },
  'hero.png': { ...wide, query: 'at=40&light=night&weather=clear&season=winter' },
  'needs-you.png': { ...wide, clip: { x: 130, y: 300, width: 960, height: 480 }, query: 'at=10&light=dusk&weather=clear&season=autumn' },
  'shift.png': { width: 1280, height: 760, scale: 2, clip: { x: 260, y: 0, width: 760, height: 760 }, query: 'at=46&light=dusk&weather=clear&season=autumn', run: click('shift') },
  'office.mp4': { ...film, query: 'at=40&light=night&weather=clear&season=winter', seconds: 26 },
  'desk.mp4': { ...film, query: 'at=20&light=dusk&weather=clear&season=autumn', keys: ['ArrowRight', '+', '+'], seconds: 14 },
  'shift.mp4': { ...film, query: 'at=0&light=dusk&weather=clear&season=autumn', seconds: 64, speed: 2.5 },
  'board.mp4': { ...film, query: 'at=20&light=dusk&weather=clear&season=autumn', run: click('board'), seconds: 12 },
  'oracle.mp4': { ...film, ...oracle, query: 'at=0&scene=server&light=night&weather=clear&season=winter', seconds: 14 },
  'building.mp4': { ...film, query: evening, run: click('building'), acts: [[1.5, bridge], ...tour], seconds: 50 },
  'arcade.mp4': { ...film, query: `${evening}&room=arcade`, wait: 2.5, seconds: 15,
    acts: [[0, `document.querySelector('.machine-screen').scrollIntoView({ block: 'center' })`], [1, press('[data-action="play"]')],
      // The lesson has stopped at its first note, long enough to read it.
      [10, press('[data-action="play"]')]] },
  'evening.png': { width: 1280, height: 720, query: 'at=52&light=night&weather=clear&season=winter', run: click('overview') },
  'board.png': { width: 1280, height: 720, query: 'at=20&light=dusk&weather=clear&season=autumn', run: click('board') },
  'team.png': { width: 1706, height: 960, query: 'at=60&light=dusk&weather=clear&season=autumn', run: click('team') },
  'oracle.png': { width: 1280, height: 720, ...oracle, query: 'at=0&scene=server&light=night&weather=clear&season=winter', wait: 3.8 },
  'tower.png': still('tower'),
  'workshop.png': still('workshop'),
  'library.png': still('library'),
  'laboratory.png': still('laboratory'),
  'academy.png': still('academy'),
  'museum.png': still('museum'),
  'arcade.png': still('arcade'),
  'treasury.png': still('treasury'),
  'utilities.png': still('utilities'),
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
const office = await openOffice({ limit: 30 * 60_000, settings: { AFTER_HOURS_VAULT: '0' } });
try {
  await office.call('Page.addScriptToEvaluateOnNewDocument', { source: `(${clapper})()` });
  await office.call('Emulation.setTimezoneOverride', { timezoneId: 'UTC' });
  for (const [name, { width, height, fps = 20, seconds = 0, speed = 1, scale = 1, clip, query, run, keys, acts = [], wait = run || keys ? 1.5 : 0.5 }] of Object.entries(takes)) {
    if (wanted.length && !wanted.includes(name)) continue;
    await office.size(width, height, scale);
    await office.visit(query);
    // The first page on a busy computer can take a while.
    for (let n = 0; n < 600 && !(await office.evaluate(`!!window.step && document.readyState === 'complete' && !document.getElementById('startup')`)); n++) await pause(50);
    await office.evaluate('document.fonts.ready.then(() => {})');
    const step = 1000 / fps;
    // The page's clock stands still while a room is being fetched.
    const advance = async () => {
      await office.evaluate(`step(${step})`);
      for (let n = 0; ; n++) {
        const state = await office.evaluate(`document.querySelector('.wing')?.dataset.state`);
        assert.ok(state !== 'failed' && n < 200, `${name}: the room did not open`);
        if (state !== 'loading') break;
        await pause(50);
      }
    };
    if (run) await office.evaluate(run);
    if (keys) await office.press(...keys);
    // Let the camera and any panel arrive before the first frame.
    for (let i = 0; i < wait * fps; i++) await advance();
    const shoot = async format => Buffer.from((await office.call('Page.captureScreenshot',
      { format, ...(format === 'jpeg' && { quality: 96 }), ...(clip && { clip: { ...clip, scale: 1 } }) })).data, 'base64');
    if (name.endsWith('.png')) writeFileSync(`assets/${name}`, await shoot('png'));
    else {
      const webp = name.endsWith('.webp');
      const encode = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', fps, '-i', '-',
        ...(webp ? ['-c:v', 'libwebp_anim', '-loop', 0, '-quality', 50, '-compression_level', 6, 'assets/' + name]
          : ['-c:v', 'libx264', '-crf', '20', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', 'media/' + name])].map(String),
      { stdio: ['pipe', 'inherit', 'inherit'] });
      const done = once(encode, 'exit');
      for (let i = 0; i < seconds * fps; i++) {
        for (const [at, act] of acts) if (Math.round(at * fps) === i) await office.evaluate(act);
        for (let n = 0, whole = Math.floor((i + 1) * speed) - Math.floor(i * speed); n < whole; n++) await advance();
        if (!encode.stdin.write(await shoot('jpeg'))) await once(encode.stdin, 'drain');
      }
      encode.stdin.end();
      assert.equal((await done)[0], 0, `${name}: ffmpeg failed`);
    }
    assert.deepEqual(office.errors, []);
    if (/\broom=/.test(query)) assert.ok(await office.evaluate(`document.querySelector('.wing')?.dataset.state === 'ready'`), `${name}: the room is missing`);
    console.log(name);
  }
} finally {
  await office.close();
}
