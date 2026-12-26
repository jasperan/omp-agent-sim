import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { conditions, signal } from '../web/panels/chrome.js';
import { art } from '../web/panels/icons.js';
import { typeface } from '../web/panels/typeface.js';

test('the pixel face is a well-formed font whose figures share one width', () => {
  const font = new DataView(typeface()), tables = {};
  for (let i = 0; i < font.getUint16(4); i++) {
    const at = 12 + i * 16;
    const tag = String.fromCharCode(...[0, 1, 2, 3].map((n) => font.getUint8(at + n)));
    tables[tag] = { at: font.getUint32(at + 8), length: font.getUint32(at + 12) };
    assert.equal(tables[tag].at % 4, 0, tag);
    assert.ok(tables[tag].at + tables[tag].length <= font.byteLength, tag);
  }
  // Browsers refuse the whole font over a table of the wrong size.
  for (const [tag, length] of [['head', 54], ['hhea', 36], ['maxp', 32], ['post', 32], ['OS/2', 96]])
    assert.equal(tables[tag].length, length, tag);
  const count = font.getUint16(tables.maxp.at + 4);
  assert.equal(font.getUint16(tables.hhea.at + 34), count);
  assert.equal(tables.hmtx.length, count * 4);
  assert.equal(tables.loca.length, (count + 1) * 4);
  assert.equal(font.getUint32(tables.loca.at + count * 4), tables.glyf.length);

  const map = tables.cmap.at + 12, segments = font.getUint16(map + 6) / 2;
  const glyph = (ch) => {
    const code = ch.charCodeAt(0);
    for (let i = 0; i < segments; i++) {
      if (font.getUint16(map + 14 + i * 2) < code) continue;
      const start = font.getUint16(map + 16 + (segments + i) * 2);
      return start > code ? 0 : (code + font.getUint16(map + 16 + (segments * 2 + i) * 2)) & 0xffff;
    }
  };
  const width = (ch) => font.getUint16(tables.hmtx.at + glyph(ch) * 4);
  assert.equal(new Set([...'0123456789'].map(width)).size, 1);
  assert.ok(width('i') < width('m'));
  for (const ch of '~·é…›→×%') assert.notEqual(glyph(ch), 0, ch);
  assert.equal(glyph('漢'), 0);
});

test('the weather window follows the painted sky and the hour', () => {
  for (const kind of ['rain', 'storm', 'snow', 'fog', 'wind', 'heat']) assert.equal(conditions(0, kind, 1), kind);
  assert.equal(conditions(0, 'clear', 1), 'moon');
  assert.equal(conditions(0, 'clear', 0), 'sun');
});

test('a replay or demo never reads as a live signal', () => {
  assert.equal(signal({ online: true, demo: false, replay: true }), 'replay');
  assert.equal(signal({ online: true, demo: true, replay: false }), 'demo');
  assert.equal(signal({ online: false, demo: false, replay: false }), 'offline');
});

test('every key on the page has art and a shortcut of its own', () => {
  const page = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  const all = (name) => [...page.matchAll(new RegExp(`\\s${name}="([^"]+)"`, 'g'))].map((m) => m[1]);
  for (const icon of all('data-icon')) assert.ok(art[icon], icon);
  for (const list of [all('id'), [...all('data-key'), ...all('data-hint')]]) assert.equal(new Set(list).size, list.length);
  for (const [name, rows] of Object.entries(art)) assert.equal(new Set(rows.map((row) => row.length)).size, 1, name);
});
