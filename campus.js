// Floor coordinates: u runs down-right, v down-left. Distances are in wood plank pixels.
export const floorWidth = 432,
  floorDepth = 292;
export const originX = 334,
  originY = 74;
export const door = [6, 100];
export const desks = [
  [140, 78],
  [244, 78],
  [348, 78],
  [140, 182],
  [244, 182],
  [348, 182],
];
export const breaks = [
  { kind: 'arcade', at: [42, 48], dir: -1, stay: 23 },
  { kind: 'nap', at: [42, 248], dir: 1, stay: 31 },
  { kind: 'coffee', at: [44, 166], dir: -1, stay: 14 },
  { kind: 'water', at: [382, 30], dir: 1, stay: 9 },
  { kind: 'train', at: [200, 12], dir: 1, stay: 10 },
];
export function project([u, v]) {
  return [originX + u - v, originY + (u + v) / 2];
}
const row = (v) => Array.from({ length: 7 }, (_, i) => [100 + 48 * i, v]);
const places = [...desks, ...row(262), [408, 102], [408, 172]];
const capacity = places.length;
export function chair(i) {
  while (places.length <= i) places.push(...row(322 + ((places.length - capacity) / 7) * 60));
  return places[i];
}
export function extension(count) {
  return Math.max(0, Math.ceil((count - capacity) / 7)) * 60;
}
