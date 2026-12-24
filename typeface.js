// The office's display type: 5×7 pixel letters, assembled into a TrueType font in memory.
// One character per row, base 32, top to bottom. Rows eight and nine hang below the baseline.
// Ten pixels make an em, so sizes that are multiples of 10px stay on the grid.
const glyphs = {
  ' ': '0000000', '!': '4444404', '"': 'aaa0000', '#': 'aavavaa', $: '4fke5u4', '%': 'op248j3', '&': 'cik8lid',
  "'": '4480000', '(': '2488842', ')': '8422248', '*': '04lel40', '+': '044v440', ',': '00000c48', '-': '000e000',
  '.': '00000cc', '/': '01248g0', 0: 'ehjlphe', 1: '4c4444e', 2: 'eh1248v', 3: 'v2421he', 4: '26aiv22',
  5: 'vgu11he', 6: '68guhhe', 7: 'v124888', 8: 'ehhehhe', 9: 'ehhf12c', ':': '0cc0cc0', ';': '0cc0cc48',
  '<': '248g842', '=': '00v0v00', '>': '8421248', '?': 'eh12404', '@': 'eh1dlle',
  A: 'ehhvhhh', B: 'uhhuhhu', C: 'ehggghe', D: 'uhhhhhu', E: 'vgguggv', F: 'vgguggg', G: 'ehgnhhf',
  H: 'hhhvhhh', I: 'e44444e', J: '72222ic', K: 'hikokih', L: 'ggggggv', M: 'hrllhhh', N: 'hhpljhh',
  O: 'ehhhhhe', P: 'uhhuggg', Q: 'ehhhlid', R: 'uhhukih', S: 'fgge11u', T: 'v444444', U: 'hhhhhhe',
  V: 'hhhhha4', W: 'hhhllla', X: 'hha4ahh', Y: 'hhha444', Z: 'v1248gv',
  '[': 'e88888e', '\\': '0g84210', ']': 'e22222e', '^': '4ah0000', _: '000000v', '`': '8420000',
  a: '00e1fhf', b: 'ggmphhu', c: '00egghe', d: '11djhhf', e: '00ehvge', f: '698s888', g: '00fhhhf1e',
  h: 'ggmphhh', i: '40c444e', j: '2062222ic', k: 'ggikoki', l: 'c44444e', m: '00qllhh', n: '00mphhh',
  o: '00ehhhe', p: '00uhhhugg', q: '00fhhhf11', r: '00mpggg', s: '00fge1u', t: '88s8896', u: '00hhhjd',
  v: '00hhha4', w: '00hhlla', x: '00ha4ah', y: '00hhhhf1e', z: '00v248v',
  '{': '2448442', '|': '4444444', '}': '8442448', '~': '008l200',
  '·': '000cc00', '×': '0ha4ah0', é: '24ehvge', '–': '000v000', '—': '000v000', '‘': '8440000', '’': '4480000',
  '“': 'aaa0000', '”': 'aaa0000', '•': '00eee00', '…': '000000l', '‹': '0248420', '›': '0842480',
  '→': '042v240',
};
const pixel = 100, em = 1000, ascent = 800, descent = -200;

export const displayFont = size => `${Math.round(size)}px "After Hours", monospace`;

const u16 = (...values) => values.flatMap((v) => [(v >> 8) & 255, v & 255]);
const u32 = (...values) => values.flatMap((v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
const ascii = (value) => [...value].map((ch) => ch.charCodeAt(0));
// The binary search hints TrueType keeps beside its sorted lists.
function search(count, size) {
  const power = Math.floor(Math.log2(count));
  return [2 ** power * size, power, (count - 2 ** power) * size];
}

function outline(ch, code) {
  const rows = [...code].map((digit) => parseInt(digit, 32));
  const ink = rows.reduce((all, row) => all | row, 0);
  if (!ink) return { width: 4 * pixel, data: [], points: 0, contours: 0, left: 0, right: 0, top: 0, bottom: 0 };
  // Figures share one width so a clock never shuffles sideways.
  const first = ch >= '0' && ch <= '9' ? 0 : Math.clz32(ink) - 27;
  const last = ch >= '0' && ch <= '9' ? 4 : 4 - (31 - Math.clz32(ink & -ink));
  const runs = [];
  rows.forEach((row, y) => {
    for (let x = first; x <= last; x++) {
      const start = x;
      while (x <= last && row & (16 >> x)) x++;
      if (x > start) runs.push([(start - first) * pixel, (6 - y) * pixel, (x - first) * pixel, (7 - y) * pixel]);
    }
  });
  const box = [0, 1].map((i) => Math.min(...runs.map((run) => run[i]))).concat([2, 3].map((i) => Math.max(...runs.map((run) => run[i]))));
  const dx = [], dy = [];
  let px = 0, py = 0;
  for (const [left, bottom, right, top] of runs)
    for (const [x, y] of [[left, bottom], [left, top], [right, top], [right, bottom]]) {
      dx.push(x - px);
      dy.push(y - py);
      [px, py] = [x, y];
    }
  return {
    width: (last - first + 2) * pixel,
    data: [
      ...u16(runs.length, ...box, ...runs.map((_, i) => i * 4 + 3), 0),
      ...dx.map(() => 1), // Every point is on the outline.
      ...u16(...dx, ...dy),
    ],
    points: dx.length,
    contours: runs.length,
    left: box[0], bottom: box[1], right: box[2], top: box[3],
  };
}

export function typeface(family = 'After Hours') {
  const letters = Object.entries(glyphs).sort(([a], [b]) => a.charCodeAt(0) - b.charCodeAt(0));
  // Glyph zero stands in for anything missing; browsers fall back to the next family instead.
  const shapes = [outline('', 'vhhhhhv'), ...letters.map(([ch, rows]) => outline(ch, rows))];
  const glyf = [], loca = [];
  for (const { data } of shapes) {
    loca.push(glyf.length);
    glyf.push(...data);
    while (glyf.length % 4) glyf.push(0);
  }
  loca.push(glyf.length);

  const spans = [];
  letters.forEach(([ch], i) => {
    const code = ch.charCodeAt(0), span = spans.at(-1);
    if (span && span.end + 1 === code) span.end = code;
    else spans.push({ start: code, end: code, delta: i + 1 - code });
  });
  spans.push({ start: 0xffff, end: 0xffff, delta: 1 });
  const lookup = [
    ...u16(4, 16 + spans.length * 8, 0, spans.length * 2, ...search(spans.length, 2)),
    ...u16(...spans.map((s) => s.end), 0, ...spans.map((s) => s.start), ...spans.map((s) => s.delta), ...spans.map(() => 0)),
  ];

  const most = (key) => Math.max(...shapes.map((s) => s[key]));
  const least = (key) => Math.min(...shapes.map((s) => s[key]));
  const widths = shapes.map((s) => s.width);
  const names = [[1, family], [2, 'Regular'], [4, family], [6, family.replaceAll(' ', '')]];
  let offset = 0;
  const records = names.flatMap(([id, value]) => {
    const record = u16(3, 1, 0x409, id, value.length * 2, offset);
    offset += value.length * 2;
    return record;
  });
  const tables = {
    'OS/2': [
      ...u16(4, Math.round(widths.reduce((a, b) => a + b) / widths.length), 400, 5, 0),
      ...u16(650, 600, 0, 75, 650, 600, 0, 350, pixel, 3 * pixel, 0),
      ...Array(10).fill(0),
      ...u32(3, 0, 0, 0),
      ...ascii('OMP '),
      ...u16(0x40, letters[0][0].charCodeAt(0), letters.at(-1)[0].charCodeAt(0), ascent, descent, 0, ascent, -descent),
      ...u32(1, 0),
      ...u16(5 * pixel, 7 * pixel, 0, 32, 0),
    ],
    cmap: [...u16(0, 1, 3, 1), ...u32(12), ...lookup],
    glyf,
    head: [
      ...u32(0x10000, 0x10000, 0, 0x5f0f3cf5),
      ...u16(3, em),
      ...Array(16).fill(0),
      ...u16(least('left'), least('bottom'), most('right'), most('top'), 0, 10, 2, 1, 0),
    ],
    hhea: [
      ...u32(0x10000),
      ...u16(ascent, descent, 0, most('width'), least('left'), Math.min(...shapes.map((s) => s.width - s.right)), most('right'), 1),
      ...Array(12).fill(0),
      ...u16(0, shapes.length),
    ],
    hmtx: shapes.flatMap((s) => u16(s.width, s.left)),
    loca: u32(...loca),
    maxp: [...u32(0x10000), ...u16(shapes.length, most('points'), most('contours'), 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0)],
    name: [
      ...u16(0, names.length, 6 + records.length),
      ...records,
      ...names.flatMap(([, value]) => u16(...ascii(value))),
    ],
    post: [...u32(0x30000, 0), ...u16(-pixel, pixel), ...u32(0, 0, 0, 0, 0)],
  };

  const entries = Object.entries(tables);
  const directory = [...u32(0x10000), ...u16(entries.length, ...search(entries.length, 16))], body = [];
  const start = 12 + entries.length * 16;
  for (const [tag, data] of entries) {
    const length = data.length;
    while (data.length % 4) data.push(0);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4)
      sum = (sum + ((data[i] << 24) | (data[i + 1] << 16) | (data[i + 2] << 8) | data[i + 3])) >>> 0;
    directory.push(...ascii(tag), ...u32(sum, start + body.length, length));
    for (const byte of data) body.push(byte);
  }
  return new Uint8Array([...directory, ...body]).buffer;
}
