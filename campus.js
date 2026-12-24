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
// Seats that are always there. More of them push the floor forward.
export const capacity = places.length;
export function chair(i) {
  while (places.length <= i) places.push(...row(322 + ((places.length - capacity) / 7) * 60));
  return places[i];
}
export function extension(count) {
  // The tatami room and first overflow row share the frontmost strip.
  return Math.max(1, Math.ceil((count - capacity) / 7)) * 60;
}
