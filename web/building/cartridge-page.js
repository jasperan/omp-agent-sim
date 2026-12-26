// Packs a cartridge and the machine that plays it into one HTML file. The file works from a
// folder or an attachment: the office's own modules travel in it, and its policy forbids it
// to contact anything, this office included.
import { pageData, readCartridge } from './cartridge.js';

// Files are named by their path from the page, as in 'scene/camera.js'.
const entry = 'building/cartridge-player.js',
  scope = 'office/';
const imports = /((?:^|\n)\s*(?:import|export)\b[^;'"]*?\bfrom\s*|(?:^|\n)\s*import\s*)(['"])(\.\.?\/[\w./-]+\.js)\2/g;

// Follows the imports from `name`. `fetchText` returns the source of one of the office's files.
export async function gather(fetchText, name = entry) {
  const sources = new Map(),
    pending = [name, 'building/cartridge.js', 'panels/typeface.js'];
  while (pending.length) {
    const wave = [...new Set(pending.splice(0))].filter((file) => !sources.has(file));
    const texts = await Promise.all(wave.map(fetchText));
    texts.forEach((text, i) => {
      sources.set(wave[i], text.replace(imports, (_, lead, quote, path) => {
        const file = new URL(path, `file:///${wave[i]}`).pathname.slice(1);
        pending.push(file);
        return `${lead}${quote}${scope}${file}${quote}`;
      }));
    });
  }
  return sources;
}

const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escape = (text) => text.replace(/[&<>"]/g, (c) => escapes[c]);
// Inside a script element nothing in the data may look like markup.
const inert = (value) => JSON.stringify(value).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
function base64(text) {
  const bytes = new TextEncoder().encode(text),
    parts = [];
  for (let i = 0; i < bytes.length; i += 0x8000) parts.push(String.fromCharCode(...bytes.subarray(i, i + 0x8000)));
  return btoa(parts.join(''));
}

const boot = `
import { createPlayer } from '${scope}building/cartridge-player.js';
import { readCartridge } from '${scope}building/cartridge.js';
import { typeface } from '${scope}panels/typeface.js';
const face = new FontFace('After Hours', typeface(), { weight: '100 900' });
document.fonts.add(face);
await face.load();
const quiet = matchMedia('(prefers-reduced-motion: reduce)');
const player = createPlayer(document.querySelector('main'), { still: () => quiet.matches, wheel: true });
quiet.onchange = player.refresh;
player.load(readCartridge(JSON.parse(document.getElementById('cartridge').textContent)));
document.getElementById('wait').remove();
`;
const style = `
:root {
  color-scheme: dark; accent-color: #ffc071; background: #201c37; color: #f8deb4;
  --mono: ui-monospace, 'Cascadia Mono', 'SF Mono', Menlo, Consolas, 'DejaVu Sans Mono', monospace;
  --display: 'After Hours', var(--mono); font: 15px var(--mono);
  --ink: #201c37; --well: #15112a; --raised: #2f2a4a; --hover: #48416d; --edge: #514a78; --muted: #b6b0c9;
  --cream: #ffe0a6; --paper: #f6e3bb; --gold: #ffc071; --oak: #a8663f; --oak-light: #d08a55; --oak-dark: #4a2c33;
  --jade: #8cdcb8; --mint: #a6ffdc; --coral: #ff8f7c; --metal: #9cc0e0;
}
* { box-sizing: border-box; }
[hidden] { display: none !important; }
body { margin: 0; }
canvas { image-rendering: pixelated; display: block; }
button, select { color: inherit; background: none; border: 0; border-radius: 2px; font: inherit; cursor: pointer; min-height: 36px; }
button:disabled { opacity: .33; cursor: default; }
option { background: #2f2a4a; color: #f8deb4; }
:focus-visible { outline: 2px solid var(--gold); outline-offset: 2px; }
.unseen { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
main { width: min(100%, 1240px); margin: auto; padding: 20px; }
main > header { margin-bottom: 16px; }
h1 { margin: 0; font: 30px/1.2 var(--display); color: var(--cream); overflow-wrap: anywhere; }
main > header p { margin: 8px 0 0; max-width: 76ch; line-height: 1.5; color: var(--muted); }
`;
const about = {
  public: 'An anonymous recording. Worker, project and file names were left out before it was saved, and times count from its start.',
  educational: 'Anonymous activity with notes by its author. Times count from its start.',
  private: 'A private recording with details its author chose to include. Share it with care.',
};

// `load(name)` returns a file of the office as text. `nonce` only has to be new each time.
export async function standalone(cartridge, load, nonce = crypto.randomUUID().replaceAll('-', '')) {
  const data = readCartridge(cartridge),
    [sources, css] = await Promise.all([gather(load), load('styles/cartridge.css')]);
  const map = { imports: Object.fromEntries([...sources].map(([file, text]) => [scope + file, `data:text/javascript;base64,${base64(text)}`])) };
  const policy = `default-src 'none'; script-src 'nonce-${nonce}' data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'`;
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${escape(data.title)} · After Hours</title>
<style>${style}${css}</style>
<main>
<header><h1>${escape(data.title)}</h1><p>${escape(data.scripted ? 'A written lesson, not a recording.' : about[data.mode])}${data.summary ? ` ${escape(data.summary)}` : ''}</p>
<p id="wait">Opening the office. If nothing appears, allow JavaScript for this file.</p></header>
</main>
${pageData.open}${inert(data)}${pageData.close}
<script type="importmap" nonce="${nonce}">${JSON.stringify(map)}</script>
<script type="module" nonce="${nonce}">${boot}</script>
</html>
`;
}
