// The lounge projects from the east aisle, across a glass footbridge. It grows
// away from the back wall in groups of four without moving existing visitors.
export const chillDoor = [432, 228];
export const chillEntry = [464, 228];
export function chillBounds(count) {
  return { u: 464, v: 140, width: 228, depth: 200 + Math.max(0, Math.ceil((count - 16) / 4)) * 54 };
}
const kinds = ['coffee', 'arcade', 'book', 'train', 'sofa', 'sofa', 'nap', 'nap'];
const spots = [];
export function chillSpot(slot) {
  return spots[slot] ??= {
    at: [500 + (slot % 4) * 51, slot < 16 ? 170 + Math.floor(slot / 4) * 46 : 362 + Math.floor((slot - 16) / 4) * 54],
    dir: slot % 2 || kinds[slot % kinds.length] === 'coffee' ? -1 : 1,
    kind: kinds[slot % kinds.length],
  };
}
