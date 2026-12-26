// Links to a scene of the demo. They carry a look and a place in the scripted story, picked
// from fixed lists, so nothing from a live session can end up in one.
const looks = {
  scene: ['crowd', 'sleep', 'changeover', 'incident', 'server'],
  light: ['dawn', 'day', 'dusk', 'night'],
  weather: ['clear', 'rain', 'storm', 'snow', 'fog', 'wind', 'heat'],
  season: ['spring', 'summer', 'autumn', 'winter'],
  screen: ['cinema', 'aquarium'],
};
const local = new Set(['localhost', '127.0.0.1']);
const usual = 'http://127.0.0.1:4317/';
// The demo on the public site, see site/build.mjs.
export const site = 'https://jasperan.github.io/omp-agent-sim/demo/';
// There the demo is all there is, as no watcher stands behind the page.
export const hosted = !!globalThis.document?.documentElement?.hasAttribute?.('data-hosted');

// A shared office is reached by a path that holds its access key. Anything but the plain
// local address is therefore replaced by the usual one, which opens the reader's own office.
const base = ({ hostname, pathname, origin }) =>
  origin + pathname === site ? site : local.has(hostname) && /^\/(index\.html)?$/.test(pathname) ? `${origin}/` : usual;

export function sceneLink(look, place = location) {
  const query = [];
  if (look.demo) query.push(`at=${Math.floor(look.at) % 160}`);
  for (const [key, known] of Object.entries(looks))
    if (known.includes(look[key]) && (key !== 'scene' || look.demo)) query.push(`${key}=${look[key]}`);
  if (look.still) query.push('motion=off');
  if (look.demo && look.cam) query.push(`cam=${['x', 'y', 'w'].map((key) => Math.round(look.cam[key])).join('_')}`);
  if (look.demo && look.project) query.push(`project=${encodeURIComponent(look.project)}`);
  return `${base(place)}?${['demo', ...query].join('&')}`;
}

// The parts of such a link that office.js does not read itself.
export function readScene(search) {
  const query = new URLSearchParams(search),
    found = { ambient: query.has('ambient') };
  if (!query.has('demo')) return found;
  const cam = /^(-?\d{1,5})_(-?\d{1,5})_(\d{1,5})$/.exec(query.get('cam') ?? '');
  if (cam) found.cam = { x: Number(cam[1]), y: Number(cam[2]), w: Number(cam[3]) };
  if (query.get('project')) found.project = query.get('project');
  return found;
}
