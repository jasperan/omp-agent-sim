import test from 'node:test';
import assert from 'node:assert/strict';
import { capacity, chair, desks, door, lobby, extension, floorWidth, floorDepth } from '../web/scene/campus.js';
import { route, openFloor, sidestep } from '../web/crew/navigation.js';
import { chillBounds, chillDoor, chillEntry, chillSpot } from '../web/scene/chill.js';

const lanes = [-4, -2, 0, 2, 4, 6];
const row = (v) => [140, 244, 348].map((u) => [u, v]);
const firstRow = row(286),
  overflow = [...row(390), ...row(494), ...row(598), ...row(702)],
  extra = [...firstRow, ...overflow];
const depthFor = (count) => floorDepth + extension(count);
const slots = [0, 3, 5, 6, 10, 15, 17, 63],
  stations = slots.map((slot) => chillSpot(slot).at);
const same = (a, b) => a[0] === b[0] && a[1] === b[1];

// u0, u1, v0, v1, and the axis and side the block opens to.
const obstacles = [
  ...desks.map(([u, v], i) => (i < 3 ? [u - 34, u + 34, v - 35, v + 10, 'v'] : [u - 35, u + 10, v - 34, v + 34, 'u'])),
  ...extra.map(([u, v]) => [u - 35, u + 10, v - 34, v + 34, 'u']),
  [16, 65, 215, 276, 'u'],
  [34, 68, 293, 319, 'u'],
  [34, 68, 323, 349, 'u'],
  [90, 94, 0, 10],
  [90, 94, 36, 80],
  [90, 94, 148, 220],
  [90, 94, 256, 280],
  [0, 65, 278, 282],
  [344, 363, 2, 15],
  [0, 34, 0, 80],
  [0, 34, 120, Infinity],
  // Rows of furniture in the annex, and the drop on both sides of the bridge.
  ...Array.from({ length: 16 }, (_, i) => chillSpot(i * 4).at[1]).map((v) => [484, 692, v - 18, v + 10, 'v']),
  [433, 463, -Infinity, chillDoor[1] - 19],
  [433, 463, chillDoor[1] + 19, Infinity],
];
const within = ([u, v], [u0, u1, v0, v1]) => u >= u0 && u <= u1 && v >= v0 && v <= v1;

function check(path, a, b, depth = depthFor(0)) {
  const text = JSON.stringify(path);
  assert.ok(path.length >= 2, text);
  assert.deepEqual(path[0], a);
  assert.deepEqual(path.at(-1), b);
  const annex = chillBounds(64);
  for (const [u, v] of path)
    assert.ok(
      u > floorWidth ? u < annex.u + annex.width && v > annex.v && v < annex.v + annex.depth : u >= 0 && v >= 0 && v <= depth,
      `off the floor: ${text}`,
    );
  for (let i = 1; i < path.length; i++) {
    const p = path[i - 1],
      q = path[i];
    assert.ok(p[0] === q[0] || p[1] === q[1], `diagonal: ${text}`);
    for (const o of obstacles) {
      const [u0, u1, v0, v1, opening] = o;
      const crosses =
        Math.max(p[0], q[0]) >= u0 &&
        Math.min(p[0], q[0]) <= u1 &&
        Math.max(p[1], q[1]) >= v0 &&
        Math.min(p[1], q[1]) <= v1;
      if (!crosses) continue;
      // Only the first or last step may cross, through the open side.
      const inner = i === 1 && within(a, o) ? [a, q] : i === path.length - 1 && within(b, o) ? [b, p] : null;
      assert.ok(inner && opening, `through furniture ${o}: ${text}`);
      const [inside, outside] = inner;
      const [along, across] = opening === 'u' ? [0, 1] : [1, 0];
      assert.equal(inside[across], outside[across], `through a side of ${o}: ${text}`);
      assert.ok(within(outside, o) || outside[along] > inside[along], `through the back of ${o}: ${text}`);
    }
  }
}
const length = (path) =>
  path.reduce((n, q, i) => (i ? n + Math.abs(q[0] - path[i - 1][0]) + Math.abs(q[1] - path[i - 1][1]) : 0), 0);

test('extra desks come in rows of three, and the floor grows a row at a time', () => {
  assert.deepEqual(Array.from({ length: 21 }, (_, i) => chair(i)), [...desks, ...extra]);
  assert.equal(capacity, 9);
  for (const [count, depth] of [[0, 352], [6, 352], [9, 352], [10, 456], [12, 456], [13, 560], [21, 768]])
    assert.equal(depthFor(count), depth, `${count} desks`);
  // Somebody still on the way from a desk further back keeps the rows under them.
  for (const [count, furthest, depth] of [[6, 336, 352], [6, 337, 456], [6, 440, 456], [6, 441, 560], [13, 100, 560]])
    assert.equal(floorDepth + extension(count, furthest), depth, `${count} desks, somebody at ${furthest}`);
});

test('every place on the regular floor is reachable from every other', () => {
  const places = [door, ...desks, ...firstRow, ...stations, lobby.lead, ...lobby.hires];
  for (const lane of lanes) for (const a of places) for (const b of places) check(route(a, b, lane), a, b);
});

test('overflow rows are reachable around all other desks, without leaving the floor behind them', () => {
  for (const lane of lanes)
    for (const seat of overflow)
      for (const other of [door, ...desks, ...extra, ...stations]) {
        const depth = other[0] > floorWidth ? seat[1] : Math.max(seat[1], other[1]);
        check(route(other, seat, lane), other, seat, depth);
        check(route(seat, other, lane), seat, other, depth);
      }
});

test('a walk of any crew size has a few straight stretches and takes no detour', () => {
  for (const seat of [8, 63, 400]) {
    const path = route(door, chair(seat), 2);
    assert.ok(path.length <= 7, JSON.stringify(path));
    // Straight there, but for passing the end of the desk to reach the open side.
    const straight = length([door, chair(seat)]);
    assert.ok(length(path) <= straight + 100, `${length(path)} instead of ${straight}`);
  }
});

test('a walk interrupted anywhere can turn back or carry on', () => {
  for (const home of [desks[0], desks[4], desks[5], firstRow[2], overflow[1], overflow[8]])
    for (const target of [door, ...stations, overflow[3]]) {
      const path = route(home, target, 2),
        depth = Math.max(home[1], 390 + 104);
      for (let i = 1; i < path.length; i++)
        for (const part of [0.05, 0.37, 0.5, 0.81, 0.97]) {
          const here = path[i].map((x, k) => path[i - 1][k] + (x - path[i - 1][k]) * part);
          const back = route(here, home, 2);
          check(back, here, home, depth);
          check(route(here, target, 2), here, target, depth);
          // On the way out of the chair there is nothing to walk around.
          if (i === 1) assert.ok(length(back) <= length([home, here]) + 1e-9, JSON.stringify(back));
        }
    }
});

test('lanes keep walkers apart in the middle aisle', () => {
  const used = lanes.map((lane) => {
    const path = route(door, desks[2], lane);
    let longest = [0, 0];
    for (let i = 1; i < path.length; i++) {
      const across = Math.abs(path[i][0] - path[i - 1][0]);
      if (across > longest[0]) longest = [across, path[i][1]];
    }
    return longest[1];
  });
  assert.equal(new Set(used).size, lanes.length, String(used));
});

test('walkers who meet step aside in opposite directions; others keep to their path', () => {
  const walk = (u, v, hu, hv) => ({ u, v, hu, hv, moving: true });
  const step = (a, b) => {
    const out = { u: 0, v: 0 };
    sidestep(out, a, [a, b]);
    return out;
  };
  for (const shift of [-3, 0, 3]) {
    const a = walk(200, 118, 1, 0),
      b = walk(220, 118 + shift, -1, 0),
      gap = b.v + step(b, a).v - (a.v + step(a, b).v);
    assert.ok(Math.abs(gap) >= 10, `only ${gap} apart`);
    assert.equal(step(a, b).u, 0);
  }
  const a = walk(200, 118, 1, 0);
  for (const b of [walk(220, 118, 1, 0), walk(280, 118, -1, 0), { ...walk(220, 118, -1, 0), moving: false }])
    assert.equal(Math.abs(step(a, b).v), 0);
});

test('staying put is a walk of no length', () => {
  for (const spot of [door, desks[1], desks[4], stations[0], firstRow[2], overflow[2]]) {
    const path = route(spot, spot, 0);
    check(path, spot, spot, spot[0] > floorWidth ? undefined : Math.max(352, spot[1]));
    assert.equal(length(path), 0);
  }
});

test('visitors stand on clear floor and can walk there and out', () => {
  assert.equal(openFloor([410, 40]), true); // clear approach to the server room
  const blocked = [...desks, ...extra, stations[0], [440, 200], [440, 260], [350, 10], [20, 60], [20, 200], [2, 100], [431, 120], [200, 2]];
  for (const spot of blocked) assert.equal(openFloor(spot), false, String(spot));
  for (const [i, seat] of [...desks, ...extra].entries()) {
    const depth = depthFor(i + 1);
    const spots = [];
    for (const du of [-42, -24, 0, 24, 42])
      for (const dv of [-42, -24, 0, 24]) {
        const spot = [seat[0] + du, seat[1] + dv];
        if (!same(spot, seat) && openFloor(spot)) spots.push(spot);
      }
    assert.ok(spots.length, `nobody can visit ${seat}`);
    for (const spot of spots) {
      check(route(desks[0], spot, 4), desks[0], spot, depth);
      check(route(spot, door, 4), spot, door, depth);
    }
  }
});

test('everybody crosses the bridge without a corner on it', () => {
  for (const lane of lanes)
    for (const seat of [desks[0], desks[5], firstRow[2], overflow[0]])
      for (const spot of stations)
        for (const path of [route(seat, spot, lane), route(spot, seat, lane)])
          assert.ok(!path.some(([u]) => u >= floorWidth && u <= chillEntry[0]), JSON.stringify(path));
});
