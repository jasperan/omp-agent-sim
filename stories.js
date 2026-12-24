// Rare, decorative scenes. They follow office time and the calendar, never the
// agents, so the windows and the rooftop always tell the same story.
const scenes = {
  // name: [seconds between visits, first visit, length]
  satellite: [1700, 260, 44],
  flock: [2300, 380, 58],
  balloon: [2900, 140, 190],
  gardener: [3700, 520, 170],
  meteors: [4700, 900, 70],
  party: [5400, 700, 260],
  repair: [6100, 1500, 190],
  box: [7100, 2300, 260],
};
const outdoors = {
  satellite: ({ light, foul }) => light.night > 0.6 && foul < 0.3,
  meteors: ({ light, foul }) => light.night > 0.6 && foul < 0.3,
  flock: ({ light, foul }) => !light.east && light.day < 1 && light.night < 0.9 && foul < 0.5,
  balloon: ({ light, foul }) => light.east && light.day < 1 && light.night < 0.6 && foul < 0.3,
  party: ({ light }) => light.night > 0.4,
  gardener: ({ light, foul }) => light.night < 0.6 && foul < 0.3,
  repair: ({ light, foul }) => light.night < 0.6 && foul < 0.3,
};

// How far along a scene is, from 0 to 1, or null while there is nothing to see.
export function story(name, t, sky) {
  if (sky && outdoors[name] && !outdoors[name](sky)) return null;
  const [every, first, length] = scenes[name];
  const p = (((t - first) % every) + every) % every;
  return p < length ? p / length : null;
}

// The office cat's cardboard box: where it stands, in room pixels.
const box = { x: 534, y: 389 };
export const catBox = (t) => (story('box', t) === null ? null : box);

// Half an hour in which the office across the street goes home, then a dark half hour.
export const workingLate = (t) => Math.max(0.05, 0.9 * (1 - (((t % 3600) + 3600) % 3600) / 1800));

// Six weeks of construction and two weeks with the finished tower, by the calendar.
export const construction = (now) => Math.min(1, (((now / 86400000) % 56) + 0.5) / 42);

// 0 is a new moon and 0.5 a full one.
export function moonPhase(now) {
  const k = ((now - Date.UTC(2000, 0, 6, 18, 14)) / 86400000 / 29.530588853) % 1;
  return k < 0 ? k + 1 : k;
}
