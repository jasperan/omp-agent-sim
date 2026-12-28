// Everything lettered over the office: nameplates, speech bubbles, arrows to people outside
// the picture, captions and paw prints. Set in canvas pixels, so it stays sharp at any
// distance; the shapes keep to whole pixels like the office below.
import { providerIcon } from '../crew/badges.js';
import { jobOf } from './infrastructure.js';
import { projectTape } from '../panels/bulletins.js';
import { displayFont } from '../panels/typeface.js';

const ink = '#201c37',
  paper = '#fff3cd',
  gold = '#ffc170',
  mint = '#62d9a8',
  coral = '#ff8271',
  steel = '#8edffa',
  dusk = '#8d86a3';

// Seven pixels square, one bit per pixel.
const glyphs = {
  approval: [124, 126, 124, 64, 64, 64, 96],
  question: [60, 102, 6, 12, 24, 0, 24],
  error: [24, 24, 24, 24, 0, 24, 24],
  waiting: [126, 36, 60, 24, 36, 60, 126],
  working: [8, 28, 62, 127, 62, 28, 8],
  thinking: [0, 0, 73, 73, 0, 0, 0],
  done: [0, 1, 3, 70, 108, 56, 16],
  resting: [0, 60, 8, 16, 60, 0, 0],
  offline: [0, 34, 20, 8, 20, 34, 0],
  crown: [0, 73, 107, 127, 127, 0, 0],
  person: [28, 28, 28, 0, 62, 127, 127],
  // Work by its kind: a pencil, a book, a magnifier, a prompt, a flask, a list and a team.
  editing: [6, 15, 30, 60, 120, 112, 96],
  reading: [0, 119, 73, 73, 73, 127, 8],
  searching: [56, 68, 68, 68, 60, 6, 3],
  running: [96, 48, 24, 48, 96, 0, 15],
  checking: [62, 20, 20, 34, 127, 127, 62],
  planning: [95, 0, 95, 0, 95, 0, 92],
  delegating: [28, 28, 8, 62, 34, 119, 119],
};
const trades = new Set(['editing', 'reading', 'searching', 'running', 'checking', 'planning', 'delegating']);
const arrow = [16, 24, 28, 30, 28, 24, 16];
const tints = {
  approval: gold,
  question: steel,
  error: coral,
  waiting: '#7fb8ff',
  working: mint,
  thinking: '#a9d8c6',
  done: '#97ffcf',
  resting: dusk,
  offline: dusk,
};
const urgent = new Set(['approval', 'question', 'error']);
const verbs = {
  editing: 'Editing',
  reading: 'Reading',
  searching: 'Searching',
  running: 'Running a command',
  checking: 'Checking the code',
  planning: 'Planning',
  delegating: 'Handing out work',
  waiting: 'Waiting',
  finished: 'Finished',
  stopped: 'Stopped',
  offline: 'Offline',
};
const requests = { approval: 'Needs permission', question: 'Has a question', error: 'Tool error' };

// A pending permission can coexist with a running tool, so it comes before any state.
export function status({ approval, state }) {
  if (approval) return 'approval';
  if (state === 'blocked') return 'question';
  if (state === 'error' || state === 'waiting' || state === 'offline') return state;
  if (state === 'finished') return 'done';
  return state === 'quiet' || state === 'stopped' ? 'resting' : 'working';
}
export const isUrgent = (a) => urgent.has(status(a));
// What a mark over someone's head says. It tells work under way from the pause between two
// recorded events, which the words for both do not.
export function signal(a) {
  const kind = status(a);
  return kind === 'working' && a.state === 'thinking' ? 'thinking' : kind;
}
// The picture for it: work shows which kind it is.
const picture = (a) => {
  const kind = signal(a);
  return kind === 'working' && trades.has(a.state) ? a.state : kind;
};
const tint = (kind) => tints[kind] ?? mint;
const idle = new Set(['done', 'resting', 'offline']);
const givesUp = 10 * 60_000; // By then the agent has likely turned to something else.
// What else a head can carry: how often in a row the same command failed, how many wait
// behind someone, and how far their checklist is. A lead who waits for one teammate is
// everyday life, so a single one counts only behind somebody who can't go on alone.
export function extras(a, now) {
  const kind = signal(a);
  if (idle.has(kind)) return {};
  const { retries, holds = 0, checklist } = a;
  return {
    again: retries?.count > 1 && now - retries.at < givesUp ? retries.count : 0,
    held: kind !== 'waiting' && holds >= (urgent.has(kind) ? 1 : 2) ? holds : 0,
    steps: checklist?.total > checklist?.done ? checklist : undefined,
  };
}
export const signalNames = {
  approval: 'Needs permission', question: 'Has a question', error: 'Tool error', waiting: 'Waiting', working: 'Working',
  thinking: 'Between events', done: 'Finished', resting: 'On a break', offline: 'Offline',
};
// The light on the floor beside someone. Whoever needs you shares one color, whatever the reason.
export const signalLight = (a) => {
  const kind = signal(a);
  return kind === 'resting' || kind === 'offline' ? '' : kind === 'question' ? gold : tints[kind];
};
// The same mark for a page, in an ink dark enough for paper.
const inks = {
  approval: '#8a4a10', question: '#1f5f93', error: '#a3293c', waiting: '#2b5fa8', working: '#1d6b57', thinking: '#4b6f66',
  done: '#1d6b57', resting: '#75687c', offline: '#75687c',
};
export function paintSignal(canvas, kind) {
  if (canvas.dataset.kind === kind) return;
  canvas.dataset.kind = kind;
  canvas.width = canvas.height = 7;
  const g = canvas.getContext('2d');
  g.fillStyle = inks[kind];
  glyphs[kind].forEach((row, y) => {
    for (let x = 0; x < 7; x++) if (row & (64 >> x)) g.fillRect(x, y, 1, 1);
  });
}

// An intent is a short note by the agent. Addresses, paths and anything that looks like a
// key are left out: this text is large, and often on a screen that others can see.
export function plain(text = '') {
  return text
    .slice(0, 200)
    .replace(/[\p{C}\s]+/gu, ' ')
    .replace(/\b[a-z][\w+.-]*:\/\/\S+/gi, '…')
    .replace(/\S+@\S+/g, '…')
    .replace(/\S*[\\/]\S*/g, '…')
    .replace(/\b(?=\w*\d)[\w-]{16,}|[\w-]{28,}/g, '…')
    .replace(/…(?:\s*…)+/g, '…')
    .trim();
}
export function speech(a) {
  const kind = status(a);
  if (kind === 'approval') return requests.approval;
  const note = plain(a.intent);
  if (/\p{L}{2}/u.test(note) && ['question', 'error', 'waiting', 'working'].includes(kind)) return note;
  const label = requests[kind] ?? verbs[a.state];
  if (label) return label;
  if (kind === 'resting') return 'On a break';
  // Thinking clears the current intent. Only reuse the latest tool's public
  // summary, never its arguments, output or an older action.
  const last = plain(a.events?.findLast(e => e.tool)?.intent);
  return /\p{L}{2}/u.test(last) ? last : 'Working hard';
}
// When what someone's mark stands for began: a request, the call on show, a wait or the
// latest pause between two events. Undefined where nothing goes on or no record tells.
export function begun(a) {
  if (a.approval) return a.approvalAt;
  const calls = a.openTools ?? [];
  if (a.state === 'blocked') return calls.find((call) => call.tool === 'ask')?.at ?? a.at;
  const kind = signal(a);
  if (kind === 'thinking') return a.at;
  if (kind !== 'working' && kind !== 'waiting') return;
  // The watcher shows the call begun last, and so does the clock.
  const latest = (background) =>
    calls.reduce((at, call) => (!!call.background === background && call.at > (at ?? 0) ? call.at : at), undefined);
  return latest(false) ?? (kind === 'waiting' ? latest(true) ?? a.waitingAt : a.at);
}
// Quick calls and the usual pause between two events come and go without a clock.
const settles = 2000, pauses = 10_000;
export function timer(a, now) {
  const ms = now - begun(a);
  return ms >= (signal(a) === 'thinking' ? pauses : settles) ? clockFace(ms) : '';
}
export function clockFace(ms) {
  const seconds = Math.floor(ms / 1000), minutes = Math.floor(seconds / 60), hours = Math.floor(minutes / 60);
  const two = (n) => String(n).padStart(2, '0');
  if (hours >= 24) return `${Math.floor(hours / 24)}d${two(hours % 24)}h`;
  return hours ? `${hours}h${two(minutes % 60)}m` : `${minutes}:${two(seconds % 60)}`;
}

const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createSignage(ctx) {
  const widths = new Map();
  let font = '';
  // What can be clicked, as { x, y, w, h, id } in canvas pixels. The last is on top.
  let targets = [];

  function setFont(size) {
    const next = displayFont(size);
    if (next !== font) widths.clear();
    ctx.font = font = next;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
  }
  function measure(text) {
    let w = widths.get(text);
    if (w === undefined) {
      if (widths.size > 400) widths.clear();
      widths.set(text, (w = ctx.measureText(text).width));
    }
    return w;
  }
  function shorten(text, space) {
    if (measure(text) <= space) return text;
    const letters = Array.from(text);
    let lo = 0, hi = letters.length;
    while (lo + 1 < hi) {
      const n = (lo + hi) >> 1;
      if (measure(letters.slice(0, n).join('') + '…') <= space) lo = n;
      else hi = n;
    }
    return lo ? letters.slice(0, lo).join('').trimEnd() + '…' : '';
  }
  function fill(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  function bits(rows, x, y, u, color, flip = false, turn = false) {
    ctx.fillStyle = color;
    for (let j = 0; j < 7; j++)
      for (let i = 0; i < 7; i++) {
        if (!(rows[j] & (64 >> i))) continue;
        const a = flip ? 6 - i : i;
        ctx.fillRect(x + (turn ? j : a) * u, y + (turn ? a : j) * u, u, u);
      }
  }
  // A card with its corners cut off by one pixel.
  function card(x, y, w, h, u, color) {
    fill(x + u, y, w - 2 * u, h, color);
    fill(x, y + u, w, h - 2 * u, color);
  }

  // The state tiles, painted once per kind and size. Waits and trouble are large and lit. Whoever
  // simply gets on with it, or rests, has a small dark one, so that the others stand out.
  const loud = (kind) => kind === 'waiting' || urgent.has(kind);
  const tiles = new Map();
  function tile(kind, u) {
    const key = `${kind} ${u}`;
    let c = tiles.get(key);
    if (c) return c;
    if (tiles.size > 60) tiles.clear();
    c = document.createElement('canvas');
    const g = c.getContext('2d'),
      lit = loud(kind),
      rim = lit ? 3 : 2,
      n = 7 + 2 * rim;
    c.width = c.height = n * u;
    g.fillStyle = ink;
    g.fillRect(u, 0, (n - 2) * u, n * u);
    g.fillRect(0, u, n * u, (n - 2) * u);
    if (lit) {
      g.fillStyle = tints[kind];
      g.fillRect(u, u, (n - 2) * u, (n - 2) * u);
    }
    g.fillStyle = lit ? ink : tint(kind);
    glyphs[kind].forEach((row, y) => {
      for (let x = 0; x < 7; x++) if (row & (64 >> x)) g.fillRect((x + rim) * u, (y + rim) * u, u, u);
    });
    tiles.set(key, c);
    return c;
  }

  // `env`: W, H, s, px, X, Y, body and options from the camera; `focus` is a set of the
  // people the camera is on, `hover` the one pointed at, `reserved` a caption's place.
  // Returns the places taken, as { x, y, w, h } in canvas pixels.
  function draw(actors, env) {
    const { W, H, s, px, X, Y, body, options, hover, focus, reserved } = env;
    const { selected } = options;
    const scale = s / px,
      size = (scale >= 2.4 ? 20 : 15) * px,
      unit = Math.max(1, Math.round((scale >= 2.4 ? 1.5 : 1) * px)),
      big = Math.max(2, Math.round(1.7 * px)),
      gap = Math.round(4 * px);
    setFont(size);
    targets = [];
    const placed = reserved ? [reserved] : [],
      faces = [],
      seen = [],
      missing = [];
    const rank = (a) => a.id === selected ? 0 : a.id === hover ? 1 : isUrgent(a) ? 2 : 3;
    for (const a of actors) {
      const box = body(a),
        p = { a, rank: rank(a), kind: status(a), x0: X(box.x0), x1: X(box.x1), y0: Y(box.y0), y1: Y(box.y1), plate: Y(box.plate) };
      const x = (p.x0 + p.x1) / 2,
        y = (p.y0 + p.y1) / 2;
      const gone = x < 0 || x > W || y < 0 || y > H;
      if (gone && (p.rank === 0 || p.rank === 2)) missing.push(p);
      // Names stay with their owners instead of gathering at the edge of the picture.
      if (gone || p.x1 <= 0 || p.x0 >= W || p.y1 <= 0 || p.y0 >= H) continue;
      p.face = { x: p.x0, y: p.y0, w: p.x1 - p.x0, h: Y(box.y0 + 26) - p.y0 };
      seen.push(p);
      faces.push(p.face);
    }
    const order = (p, q) => p.rank - q.rank || p.a.seat - q.a.seat;
    seen.sort(order);
    missing.sort(order);
    const fits = (box) => box.x >= 0 && box.y >= 0 && box.x + box.w <= W && box.y + box.h <= H;
    const free = (box, own) =>
      fits(box) && !placed.some((q) => overlaps(box, q)) && !faces.some((q) => q !== own && overlaps(box, q));
    const paints = [],
      spoken = new Set();
    const claim = (box, id, paint) => {
      placed.push(box);
      targets.push({ ...box, id });
      paints.push(() => paint(box));
    };

    // Speech: whoever needs an answer, and whoever is being looked at. The rest keep quiet.
    const bubbleH = Math.max(7 * big + 6 * px, Math.ceil(size + 9 * px)),
      stem = 3 * big;
    for (const p of seen) {
      const { a, kind } = p,
        urges = urgent.has(kind),
        close = p.rank < 2 || (focus.has(a.id) && scale >= 1.6);
      if (!urges && !close) continue;
      const since = timer(a, options.now),
        { again, held, steps } = extras(a, options.now);
      const words = close ? speech(a) : scale >= 1.8 ? requests[kind] : '';
      const notes = [since, again && `×${again}`, held && `${held} waiting`, close && steps && `${steps.done}/${steps.total}`];
      const middle = Math.round((p.x0 + p.x1) / 2),
        inset = Math.round(5 * px),
        glyphW = 7 * big;
      const shape = (words, notes) => {
        const text = [words && shorten(words, 230 * px), ...notes].filter(Boolean).join(' · ');
        return { text, w: Math.ceil(2 * inset + glyphW + (text ? inset + measure(text) : 0)) };
      };
      const seat = ({ text, w }, lift, slide) => ({
        text,
        w,
        h: Math.round(bubbleH),
        x: Math.round(clamp(middle - w / 2 + (slide * w) / 3, 0, Math.max(0, W - w))),
        y: Math.round(p.y0 - gap - stem - bubbleH - lift * (bubbleH + gap)),
      });
      const full = shape(words, notes),
        small = shape('', [since]);
      let box;
      for (const form of [full, small])
        for (const [lift, slide] of [[0, 0], [0, 1], [0, -1], [1, 0], [2, 0], [3, 0]]) {
          if (box) break;
          const next = seat(form, lift, slide);
          if (free(next, p.face)) box = next;
        }
      if (!box) {
        // An unanswered request is never dropped, even in a crowd or at the top edge.
        if (!urges && p.rank > 0) continue;
        box = seat(small, 0, 0);
        box.y = clamp(box.y, 0, Math.max(0, H - box.h));
      }
      const { text } = box;
      spoken.add(a.id);
      claim(box, a.id, ({ x, y, w, h }) => {
        const tip = clamp(middle, x + 3 * big, x + w - 3 * big),
          edge = urges ? tints[kind] : ink;
        card(x - unit, y - unit, w + 2 * unit, h + 2 * unit, unit, edge);
        for (let i = 0; i < 3; i++) fill(tip - (3 - i) * big + unit, y + h + i * big, 2 * (3 - i) * big - unit, big, edge);
        card(x, y, w, h, unit, urges ? ink : paper);
        for (let i = 0; i < 2; i++)
          fill(tip - (2 - i) * big + unit, y + h - unit + i * big, 2 * (2 - i) * big - unit, big, urges ? ink : paper);
        bits(glyphs[picture(a)], x + inset, y + Math.round((h - glyphW) / 2), big, urges ? tints[kind] : ink);
        if (!text) return;
        ctx.fillStyle = urges ? paper : ink;
        ctx.fillText(text, x + 2 * inset + glyphW, y + h / 2);
      });
    }

    // Arrows at the edge of the picture lead to whoever is outside it.
    const h = Math.ceil(size + 9 * px),
      pad = Math.round(5 * px),
      mark = 7 * unit;
    for (const p of missing.slice(0, 6)) {
      const { a, kind } = p,
        cx = (p.x0 + p.x1) / 2,
        cy = (p.y0 + p.y1) / 2;
      // The side it leaves by, along the line from the middle of the picture.
      const across = (cx - W / 2) / W,
        down = (cy - H / 2) / H,
        sideways = Math.abs(across) >= Math.abs(down);
      const text = urgent.has(kind) ? requests[kind] : 'Selected';
      const w = Math.ceil(4 * pad + 2 * mark + measure(text));
      const reach = 0.5 / Math.max(Math.abs(across), Math.abs(down)),
        x = Math.round(clamp(W / 2 + across * W * reach - w / 2, pad, Math.max(pad, W - w - pad))),
        y = Math.round(clamp(H / 2 + down * H * reach - h / 2, pad, Math.max(pad, H - h - pad)));
      let box;
      // Along the edge, whichever way there is room.
      for (let i = 0; i < 14 && !box; i++) {
        const step = Math.ceil(i / 2) * (i % 2 ? 1 : -1);
        const next = sideways
          ? { x, y: y + step * (h + gap), w, h }
          : { x: x + step * (w + gap), y, w, h };
        if (fits(next) && !placed.some((q) => overlaps(next, q))) box = next;
      }
      if (!box) continue;
      const back = sideways ? across < 0 : down < 0;
      claim(box, a.id, ({ x, y, w, h }) => {
        const tint = urgent.has(kind) ? tints[kind] : gold,
          top = y + Math.round((h - mark) / 2);
        card(x - unit, y - unit, w + 2 * unit, h + 2 * unit, unit, tint);
        card(x, y, w, h, unit, ink);
        const first = x + pad,
          last = x + w - pad - mark;
        // The arrow sits on the side it points to.
        const lead = sideways && !back;
        bits(arrow, lead ? last : first, top, unit, tint, back, !sideways);
        bits(glyphs[kind], lead ? first : first + mark + pad, top, unit, tints[kind]);
        ctx.fillStyle = paper;
        ctx.fillText(text, lead ? first + mark + pad : first + 2 * (mark + pad), y + h / 2);
      });
    }

    // Selection, tracking and speech are not hover. Only a pointer on the
    // character can reveal its name, even if a different sign is clickable.
    const pointed = hover && seen.find(p => p.a.id === hover);
    if (pointed) {
      const { a } = pointed,
        middle = Math.round((pointed.x0 + pointed.x1) / 2),
        iconSize = Math.round(size + 2 * px),
        line = Math.max(1, Math.round(1.5 * px)),
        icon = providerIcon(a.provider),
        crown = a.role === 'lead' ? mark + unit * 2 : 0,
        indent = pad + crown + mark + pad + (icon ? iconSize + pad : 0),
        text = shorten(a.nickname, Math.min(W, Math.max(94 * s, 144 * px)) - indent - pad),
        w = Math.ceil(indent + measure(text) + pad),
        x = clamp(middle - (w >> 1), 0, Math.max(0, W - w)),
        top = clamp(pointed.plate, 0, H - h);
      const spots = [top, top + h + 2, pointed.y0 - 2 * h - stem - gap * 2].map(y => ({ x, y, w, h }));
      claim(spots.find(spot => free(spot)) ?? spots[0], a.id, ({ y }) => {
        if (y === pointed.plate) fill(clamp(middle - unit, x + unit, x + w - 3 * unit), y - 2 * unit, 2 * unit, 2 * unit, paper);
        card(x, y, w, h, unit, paper);
        fill(x + 2 * unit, y + h - line, w - 4 * unit, line, a.project ? projectTape(a.project) : dusk);
        const mid = y + Math.round((h - mark) / 2);
        if (crown) bits(glyphs.crown, x + pad, mid, unit, '#b4672f');
        fill(x + pad + crown - unit, mid - unit, mark + 2 * unit, mark + 2 * unit, ink);
        bits(glyphs[picture(a)], x + pad + crown, mid, unit, tint(picture(a)));
        if (icon) {
          ctx.imageSmoothingEnabled = true;
          ctx.drawImage(icon.canvas, Math.round(x + indent - pad - iconSize), Math.round(y + (h - iconSize) / 2), iconSize, iconSize);
          ctx.imageSmoothingEnabled = false;
        }
        ctx.fillStyle = ink;
        ctx.fillText(text, x + indent, y + h / 2);
      });
    }
    // Everyone else carries a small mark, told apart by shape as well as color. It takes no
    // place of its own, so whatever is lettered or pops up goes over it.
    if (options.screen !== 'cinema') {
      // They keep the size of the room's own pixels, so they never outgrow a head.
      const quiet = Math.max(1, Math.round(0.75 * s)),
        strong = Math.max(quiet, Math.min(big, Math.round(s)));
      ctx.textBaseline = 'alphabetic';
      const letter = (text, x, y, u, color) => {
        ctx.font = displayFont(10 * u);
        ctx.fillStyle = color;
        ctx.fillText(text, x, y);
      };
      // Figures and letters are six pixels wide with their gap, a colon three.
      const span = (text) => 6 * text.length - (text.includes(':') ? 3 : 0);
      // A job in the background keeps its own time, on the machine that stands for it.
      for (const a of actors) {
        const job = jobOf(a);
        if (!job?.at || (signal(a) === 'waiting' && begun(a) === job.at) || !(options.now - job.at >= settles)) continue;
        const text = clockFace(options.now - job.at) + (job.count > 1 ? `×${job.count}` : ''),
          w = (span(text) + 3) * strong,
          x = Math.round(X(job.x) - w / 2),
          y = Math.round(Y(job.top)) - 11 * strong;
        card(x, y, w, 11 * strong, strong, ink);
        letter(text, x + 2 * strong, y + 9 * strong, strong, tints.waiting);
      }
      for (const { a, x0, x1, y0 } of seen) {
        const kind = signal(a);
        // A sleeper has a z of their own.
        if (spoken.has(a.id) || (a.action === 'nap' && !loud(kind))) continue;
        const lift = Math.round((a.walk ? 3 : 8) * s) + (a.role === 'lead' ? Math.round(9 * s) : 0),
          clock = timer(a, options.now),
          { again, held, steps } = extras(a, options.now),
          // A clock has to be readable from across the room.
          u = clock || steps || loud(kind) ? strong : quiet,
          mark = tile(picture(a), u),
          row = mark.width + (clock ? (span(clock) + 1) * u : 0),
          // One pip for each step, or a bar where they would outgrow the head.
          pips = steps?.total <= 10 ? steps.total : 0,
          w = Math.max(row, steps ? (pips ? 3 * pips + 3 : 21) * u : 0),
          h = mark.height + (steps ? 2 * u : 0),
          x = Math.round((x0 + x1 - w) / 2),
          y = Math.round(y0 - lift - h),
          left = x + Math.round((w - row) / 2);
        if (clock || steps) card(x, y, w, h, u, ink);
        ctx.drawImage(mark, left, y);
        if (clock) letter(clock, left + mark.width + u * (loud(kind) ? 1 : 0), y + (mark.height + 7 * u) / 2, u, kind === 'thinking' ? tints.thinking : paper);
        if (pips) {
          // They share the width of the tile.
          const pip = Math.floor((w / u - 3) / pips),
            from = x + Math.round((w - (pip * pips - 1) * u) / 2);
          for (let i = 0; i < pips; i++)
            fill(from + pip * i * u, y + h - 3 * u, (pip - 1) * u, 2 * u, i < steps.done ? mint : i === steps.done ? gold : '#5b5378');
        } else if (steps) {
          const room = w - 4 * u;
          fill(x + 2 * u, y + h - 3 * u, room, 2 * u, '#5b5378');
          fill(x + 2 * u, y + h - 3 * u, Math.round((room * steps.done) / steps.total), 2 * u, mint);
        }
        // Trouble sits on top: failures in a row, and how many wait behind this one.
        const chips = [again && [`×${again}`, coral], held && [`${held}`, gold, glyphs.person]].filter(Boolean),
          widths = chips.map(([text, , icon]) => (span(text) + 3 + (icon ? 9 : 0)) * strong);
        let at = Math.round((x0 + x1 - widths.reduce((sum, w) => sum + w + strong, -strong)) / 2);
        chips.forEach(([text, color, icon], i) => {
          const top = y - 12 * strong;
          card(at, top, widths[i], 11 * strong, strong, ink);
          if (icon) bits(icon, at + 2 * strong, top + 2 * strong, strong, color);
          letter(text, at + (icon ? 11 : 2) * strong, top + 9 * strong, strong, color);
          at += widths[i] + strong;
        });
      }
      ctx.font = font;
      ctx.textBaseline = 'middle';
    }
    // The first in order lies on top where any still touch.
    for (let i = paints.length - 1; i >= 0; i--) paints[i]();
    targets.reverse();
    return placed;
  }

  // The caption of a cinema shot: where it goes, and how to paint it over everything else.
  function caption({ title, text, project }, alpha, { W, H, px }) {
    const size = 15 * px,
      pad = Math.round(12 * px),
      bar = Math.max(2, Math.round(3 * px)),
      row = Math.round(20 * px),
      h = Math.round(pad * 1.4) + row * (title ? 2 : 1);
    setFont(size);
    const heading = title && shorten(project ? `${title} · ${plain(project)}` : title, W * 0.6),
      body = shorten(text, W * 0.6),
      w = Math.ceil(Math.max(heading ? measure(heading) : 0, measure(body)) + 2 * pad + bar),
      box = { x: Math.round(22 * px), y: Math.round(H - h - 22 * px), w, h };
    return {
      box,
      paint() {
        const unit = Math.max(1, Math.round(px)),
          { x, y } = box;
        ctx.save();
        ctx.globalAlpha = alpha;
        setFont(size);
        card(x, y, w, h, 2 * unit, ink);
        fill(x + 2 * unit, y + 4 * unit, bar, h - 8 * unit, project ? projectTape(project) : gold);
        let line = y + pad * 0.7 + row / 2;
        if (heading) {
          ctx.fillStyle = gold;
          ctx.fillText(heading, x + pad + bar, line);
          line += row;
        }
        ctx.fillStyle = paper;
        ctx.fillText(body, x + pad + bar, line);
        ctx.restore();
      },
    };
  }

  function hit(x, y) {
    return targets.findLast((t) => x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h)?.id;
  }
  return { draw, caption, hit };
}

// Where people have walked lately, for whoever is being inspected.
export function createTrails() {
  const step = 9,
    keep = 56,
    lasts = 45;
  const trails = new Map();
  return {
    note(actors, time) {
      for (const a of actors) {
        const { walk } = a;
        let trail = trails.get(a.id);
        while (trail?.length && time - trail[0].at > lasts) trail.shift();
        if (!walk?.moving) continue;
        if (!trail) trails.set(a.id, (trail = []));
        const last = trail.at(-1);
        if (last && Math.hypot(walk.x - last.x, walk.y - last.y) < step) continue;
        trail.push({ x: walk.x, y: walk.y, at: time, carrying: a.action === 'folder', parent: a.parent });
        if (trail.length > keep) trail.shift();
      }
      if (trails.size <= actors.length) return;
      for (const id of trails.keys()) if (!actors.some((a) => a.id === id)) trails.delete(id);
    },
    // Paw prints of `id`, and in gold the way a folder took, also when it was brought to them.
    // `hidden` tells what stands in front, `block` paints in room pixels.
    draw(id, time, hidden, block) {
      for (const [owner, trail] of trails)
        trail.forEach((print, i) => {
          if (owner !== id && !(print.carrying && print.parent === id)) return;
          if (hidden(print.x, print.y)) return;
          const fade = Math.round(clamp(1 - (time - print.at) / lasts, 0, 1) * 170 + 40)
            .toString(16)
            .padStart(2, '0');
          const color = (print.carrying ? gold : ink) + fade,
            x = Math.round(print.x) + (i % 2 ? 2 : -3),
            y = Math.round(print.y) + (i % 2 ? 1 : -1);
          block(x, y, 3, 2, color);
          block(x - 1, y - 2, 1, 1, color);
          block(x + 1, y - 3, 1, 1, color);
          block(x + 3, y - 2, 1, 1, color);
        });
    },
  };
}
