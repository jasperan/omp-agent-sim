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
// `beside` is the place for a second person.
export const breaks = [
  { kind: 'arcade', at: [42, 48], dir: -1, beside: { at: [42, 74], dir: -1 }, stay: 23 },
  { kind: 'nap', at: [52, 306], dir: 1, beside: { at: [52, 336], dir: 1 }, stay: 31 },
  { kind: 'coffee', at: [44, 166], dir: -1, beside: { at: [44, 192], dir: -1 }, stay: 14 },
  { kind: 'book', at: [270, 24], dir: -1, stay: 15 },
  { kind: 'train', at: [200, 12], dir: 1, stay: 10 },
];
// Nobody's favorite, so it is not among the breaks: people come here for company.
export const sofa = { kind: 'sofa', at: [38, 256], dir: 1, beside: { at: [50, 240], dir: -1 }, stay: 20 };
// Where a lead meets new subagents, just inside from the elevator.
export const lobby = {
  lead: [94, 112],
  hires: [
    [68, 112],
    [68, 92],
    [68, 132],
    [48, 112],
    [48, 92],
    [48, 132],
  ],
};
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
  // The tatami room and first overflow row share the frontmost strip.
  return Math.max(1, Math.ceil((count - capacity) / 7)) * 60;
}
