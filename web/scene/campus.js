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
// Desks built for a larger crew stand in rows of three, like the second regular row.
export const rowDepth = 104;
const across = 3,
  firstRow = 286;
const places = desks.slice();
// Desks there is always floor for. More of them push it forward.
export const capacity = desks.length + across;
export function chair(i) {
  return (places[i] ??= [140 + 104 * (i % across), firstRow + rowDepth * Math.floor((i - desks.length) / across)]);
}
// How far the floor reaches beyond its regular depth for `count` desks, and for whoever
// is on foot `furthest` forward. It grows by whole rows, so walkers do not move its edge.
export function extension(count, furthest = 0) {
  // The tatami room and the first extra row share the frontmost strip.
  const strip = 60,
    desksNeed = Math.ceil((count - capacity) / across),
    walkersNeed = Math.ceil((furthest + 16 - floorDepth - strip) / rowDepth);
  return strip + Math.max(0, desksNeed, walkersNeed) * rowDepth;
}
