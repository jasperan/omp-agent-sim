// Plans walks across the campus floor and the chill annex, and lets walkers pass each
// other. Every planned step follows u or v.
import { desks, door, floorWidth, floorDepth } from '../scene/campus.js';
import { chillBounds, chillDoor, chillEntry, chillSpot } from '../scene/chill.js';

// Aisles run along u: behind, between and in front of the two desk rows. Columns
// run along v beside the desks, and front columns between the people seated below.
const aisles = [24, 118, 234],
  [, middleAisle, frontAisle] = aisles,
  columns = [82, 192, 296, 390],
  frontColumns = [124, 172, 220, 268, 316, 364, 412];
// More aisles follow as rows of people push the floor forward.
const rowStep = 60;
const doorway = 16;

// Closed rectangles nobody walks through. Desks, the sofa and the futons have one
// open side; `exit` is the first clear point beyond it.
const step = 10;
const block = (u0, u1, v0, v1, exit) => ({ u0, u1, v0, v1, exit });
const east = (u0, u1, v0, v1) => block(u0, u1, v0, v1, ([, v]) => [u1 + step, v]);
const front = (u0, u1, v0, v1) => block(u0, u1, v0, v1, ([u]) => [u, v1 + step]);
const blocks = [
  ...desks.map(([u, v], i) => (i < 3 ? front(u - 34, u + 34, v - 35, v + 10) : east(u - 35, u + 10, v - 34, v + 34))),
  east(16, 65, 215, 276),
  east(34, 68, 293, 319),
  east(34, 68, 323, 349),
  // Glass between the office and the recreation room, with an opening for each aisle.
  block(90, 94, 0, 10),
  block(90, 94, 36, 80),
  block(90, 94, 148, 220),
  block(90, 94, 256, 280),
  // The wall of the sleeping room, with a door by the column.
  block(0, 65, 278, 282),
  block(344, 363, 2, 15), // filing cabinet beside the library
  block(0, 34, 0, door[1] - doorway),
  block(0, 34, door[1] + doorway, Infinity),
];

// In the annex every row of four is a block of furniture that opens to the aisle in
// front of it. A strip along the west wall is the only way from one row to another.
const across = 4,
  toAisle = 18,
  strip = chillEntry[0] + 10;
const annexEnd = chillEntry[0] + chillBounds(0).width,
  halfBridge = 18;
// The gaps on both sides of the bridge, up to the wall with the door in it.
const annex = [
  block(floorWidth, chillEntry[0] + 1, -Infinity, chillDoor[1] - halfBridge),
  block(floorWidth, chillEntry[0] + 1, chillDoor[1] + halfBridge, Infinity),
];
const annexAisles = [];
// Knows every row up to the one behind `v`. The annex has no last one.
function furnish(v) {
  while (!(annexAisles.at(-1) > v)) {
    const [, row] = chillSpot(annexAisles.length * across).at;
    annexAisles.push(row + toAisle);
    annex.push(block(strip + 10, annexEnd, row - 21, row + 12, ([u], lane) => [u, row + toAisle + lane / 2]));
  }
}
export const inAnnex = ([u]) => u > floorWidth;
function blockAt(spot) {
  const [u, v] = spot;
  if (inAnnex(spot)) furnish(v);
  return (inAnnex(spot) ? annex : blocks).find((b) => u >= b.u0 && u <= b.u1 && v >= b.v0 && v <= b.v1);
}

// Whether someone can stand here. How far the floor reaches forward depends on
// how many people are in, so the caller limits v.
export const openFloor = (spot) =>
  spot[0] > 4 &&
  (spot[0] < floorWidth - 4 || Math.abs(spot[1] - chillDoor[1]) < halfBridge || inAnnex(spot)) &&
  spot[0] < annexEnd - 4 &&
  spot[1] > 4 &&
  !blockAt(spot);
// The office side of the glass, clear of it.
export const inOffice = ([u]) => u > 96;

// Costs in floor units. Leaving the lanes is dear, so walkers join one early.
const offLane = 4,
  corner = 10,
  bump = 200,
  clearance = 10;

// How far ahead walkers notice each other, how far apart they pass, and how far
// one of them steps aside at most.
const sight = 40,
  passing = 14,
  farthest = 5;
const limit = (n) => Math.max(-farthest, Math.min(farthest, n));

// Sets out.u and out.v to the step aside `walk` should take for the others. A walk
// has a position u, v and a heading hu, hv along one of the axes.
export function sidestep(out, walk, walks) {
  out.u = out.v = 0;
  const { u, v, hu, hv } = walk;
  if (!walk.moving || !openFloor([u, v])) return;
  for (const other of walks) {
    if (other === walk || !other.moving) continue;
    const du = other.u - u,
      dv = other.v - v,
      ahead = du * hu + dv * hv;
    if (ahead < -8 || Math.abs(du) + Math.abs(dv) > sight) continue;
    const facing = hu * other.hu + hv * other.hv;
    if (facing > 0) continue;
    if (!facing) {
      // Someone crosses: let them pass by slipping behind them.
      out.u -= other.hu * farthest;
      out.v -= other.hv * farthest;
      continue;
    }
    // Someone comes the other way. Both see the other on the same side, so both
    // turn away to the opposite one, or to their right when they would collide.
    const side = dv * hu - du * hv,
      away = side > 1 ? -1 : 1,
      far = Math.max(0, passing - Math.abs(side)) / 2;
    out.u -= hv * away * far;
    out.v += hu * away * far;
  }
  out.u = limit(out.u);
  out.v = limit(out.v);
  if (!openFloor([u + out.u, v + out.v])) out.u = out.v = 0;
}

// Waypoints from a to b. Both are on open floor, at a desk or at a place in the annex.
// Lanes from -8 to 8 stay clear of the furniture. Crowd holds the spots to avoid.
export function route(a, b, lane, crowd) {
  const inA = blockAt(a),
    inB = blockAt(b);
  if (inA && inA === inB && (!inAnnex(a) || a[0] === b[0])) return tidy([a, [b[0], a[1]], b]);
  const from = inA?.exit?.(a, lane) ?? a,
    to = inB?.exit?.(b, lane) ?? b;
  if (inAnnex(a) === inAnnex(b)) return tidy([a, ...search(from, to, lane, crowd), b]);
  // The front aisle leads straight over the bridge.
  const v = frontAisle + lane / 2,
    ends = [
      [floorWidth, v],
      [chillEntry[0] + 2, v],
    ];
  const [near, far] = inAnnex(a) ? ends.reverse() : ends;
  return tidy([a, ...search(from, near, lane, crowd), ...search(far, to, lane, crowd), b]);
}

// Lanes where walking is cheap, and what stands in the way, on either side of the bridge.
function lanes(lane, furthest, aside) {
  const front = frontAisle + lane / 2;
  if (aside) {
    furnish(furthest);
    const laneV = annexAisles.filter((v) => v <= furthest + toAisle).map((v) => v + lane / 2);
    return {
      laneU: new Set([strip + lane / 2]),
      frontU: new Set(),
      frontV: front,
      laneV: new Set([front, ...laneV]),
      solid: annex,
    };
  }
  const laneV = new Set(aisles.map((v) => v + (v === middleAisle ? lane : lane / 2)));
  for (let v = floorDepth; v < furthest; v += rowStep) laneV.add(v + lane / 2);
  return {
    laneU: new Set(columns.map((u) => u + lane / 2)),
    frontU: new Set(frontColumns.map((u) => u + lane / 2)),
    frontV: front,
    laneV,
    solid: blocks,
  };
}

// The cheapest way along the lanes and the lines through both ends.
function search(from, to, lane, crowd) {
  const aside = inAnnex(from) || inAnnex(to),
    { laneU, frontU, frontV, laneV, solid } = lanes(lane, Math.max(from[1], to[1]), aside);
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
      if (solid.some((b) => u1 >= b.u0 && u0 <= b.u1 && v1 >= b.v0 && v0 <= b.v1)) continue;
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
