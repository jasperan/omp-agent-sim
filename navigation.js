// Plans walks across the campus floor. Every step follows u or v.
import { desks, door, floorWidth, floorDepth } from './campus.js';

// Aisles run along u: behind, between and in front of the two desk rows. Columns
// run along v beside the desks, and front columns between the people seated below.
const aisles = [24, 118, 234],
  [, middleAisle, frontAisle] = aisles,
  columns = [82, 192, 296, 390],
  frontColumns = [124, 172, 220, 268, 316, 364, 412];
// More aisles follow as rows of people push the floor forward.
const rowStep = 60;
const doorway = 16;

// Closed rectangles nobody walks through. Desks and the nap corner have one open
// side; `exit` is the first clear point beyond it.
const step = 10;
const block = (u0, u1, v0, v1, exit) => ({ u0, u1, v0, v1, exit });
const east = (u0, u1, v0, v1) => block(u0, u1, v0, v1, ([, v]) => [u1 + step, v]);
const front = (u0, u1, v0, v1) => block(u0, u1, v0, v1, ([u]) => [u, v1 + step]);
const blocks = [
  ...desks.map(([u, v], i) => (i < 3 ? front(u - 34, u + 34, v - 35, v + 10) : east(u - 35, u + 10, v - 34, v + 34))),
  east(16, 65, 215, 276),
  block(395, floorWidth, 0, 60),
  block(0, 34, 0, door[1] - doorway),
  block(0, 34, door[1] + doorway, Infinity),
];
const blockAt = ([u, v]) => blocks.find((b) => u >= b.u0 && u <= b.u1 && v >= b.v0 && v <= b.v1);

// Whether someone can stand here. How far the floor reaches forward depends on
// how many people are in, so the caller limits v.
export const openFloor = (spot) => spot[0] > 4 && spot[0] < floorWidth - 4 && spot[1] > 4 && !blockAt(spot);

// Costs in floor units. Leaving the lanes is dear, so walkers join one early.
const offLane = 4,
  corner = 10,
  bump = 200,
  clearance = 10;

// Waypoints from a to b. Both are on open floor, at a desk or in the nap corner.
// Lanes from -8 to 8 stay clear of the furniture. Crowd holds the spots to avoid.
export function route(a, b, lane, crowd) {
  const inA = blockAt(a),
    inB = blockAt(b);
  if (inA && inA === inB) return tidy([a, [b[0], a[1]], b]);
  return tidy([a, ...search(inA?.exit?.(a) ?? a, inB?.exit?.(b) ?? b, lane, crowd), b]);
}

// The cheapest way along the lanes and the lines through both ends.
function search(from, to, lane, crowd) {
  const laneU = new Set(columns.map((u) => u + lane / 2)),
    frontU = new Set(frontColumns.map((u) => u + lane / 2)),
    laneV = new Set(aisles.map((v) => v + (v === middleAisle ? lane : lane / 2))),
    frontV = frontAisle + lane / 2;
  const furthest = Math.max(from[1], to[1]);
  for (let v = floorDepth; v < furthest; v += rowStep) laneV.add(v + lane / 2);
  const us = new Set([...laneU, ...frontU, from[0], to[0]]),
    vs = new Set([...laneV, from[1], to[1]]);
  const open = new Set();
  let goal;
  for (const u of us)
    for (const v of vs) {
      const node = { u, v, cost: u === from[0] && v === from[1] ? 0 : Infinity, before: null };
      if (u === to[0] && v === to[1]) goal = node;
      open.add(node);
    }
  while (open.has(goal)) {
    let here = goal;
    for (const node of open) if (node.cost < here.cost) here = node;
    open.delete(here);
    for (const node of open) {
      const alongU = node.v === here.v;
      if (!alongU && node.u !== here.u) continue;
      const length = Math.abs(node.u - here.u) + Math.abs(node.v - here.v),
        onLane = alongU
          ? laneV.has(node.v)
          : laneU.has(node.u) || (frontU.has(node.u) && Math.min(node.v, here.v) >= frontV);
      let cost = here.cost + corner + length * (onLane ? 1 : offLane);
      if (cost >= node.cost) continue;
      const u0 = Math.min(node.u, here.u),
        u1 = Math.max(node.u, here.u),
        v0 = Math.min(node.v, here.v),
        v1 = Math.max(node.v, here.v);
      if (blocks.some((b) => u1 >= b.u0 && u0 <= b.u1 && v1 >= b.v0 && v0 <= b.v1)) continue;
      for (const [u, v] of crowd)
        if (u > u0 - clearance && u < u1 + clearance && v > v0 - clearance && v < v1 + clearance) cost += bump;
      if (cost < node.cost) {
        node.cost = cost;
        node.before = here;
      }
    }
  }
  const path = [];
  for (let node = goal; node; node = node.before) path.push([node.u, node.v]);
  return path.reverse();
}

// Keeps both ends and the corners between them.
function tidy(path) {
  const kept = [path[0]];
  for (let i = 1; i < path.length - 1; i++) {
    const last = kept[kept.length - 1],
      [u, v] = path[i],
      next = path[i + 1];
    if ((last[0] === u && u === next[0]) || (last[1] === v && v === next[1])) continue;
    kept.push(path[i]);
  }
  kept.push(path[path.length - 1]);
  return kept;
}
