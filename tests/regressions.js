'use strict';
const assert = require('node:assert/strict');
const L = require('../src/engine');
const S = require('../src/support');
const audit = require('./audit');
const { nearestCell, supportHeight, guideEnds } = require('../src/geometry.js');
const { constrainedTask, F } = require('../src/planning.js');
const atlasAudit = require('./family-audit');
const close = (a, b) => assert(Math.abs(a - b) < 1e-9);
const wall = Array(49).fill(0);
wall[3 + 7 * 3] = 1;
assert(L.lineOfSight(1, 3, 3, 3, 7, wall));
assert(!L.lineOfSight(1, 3, 5, 3, 7, wall));
assert(!L.lineOfSight(5, 5, 1, 1, 7, wall));
assert(L.lineOfSight(2, 3, 3, 4, 7, wall));
const contact = S.balance([
  [0, 0, 0],
  [1, 0, 0],
  [2, 0, 0],
]);
assert.deepEqual(contact.center, [1, 0, 0.5]);
close(S.balance([[0, 0, 0]], [], 0).margin, 0);
close(
  S.balance(
    [
      [0, 0, 0],
      [2, 0, 0],
    ],
    [],
    0,
  ).margin,
  0,
);
assert(
  S.balance(
    [
      [0, 0, 0],
      [2, 0, 0],
    ],
    [1],
    0,
  ).margin < 0,
);
assert.equal(S.balance([[0, 0, 1]]).margin, -Infinity);
assert.throws(() => S.balance([]));
assert.deepEqual(guideEnds([0, 0, 0], [1, 2, 1]), [
  [0, 0.5, 0],
  [1, 1.5, 2],
]);
assert.equal(supportHeight([2, 0, 1], [], [0, 0, 1], 3, null), 1);
assert.equal(supportHeight([2, 0, 1], [{ at: [2, 0, 0] }], null, 3, null), 1);
for (let i = -25; i <= 25; i++)
  for (let j = -25; j <= 25; j++) {
    const x = i / 17,
      y = j / 17,
      [u, v] = nearestCell(x, y, true);
    const dist = (a, b) => (x - a + (y - b) / 2) ** 2 + 0.75 * (y - b) ** 2;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) assert(dist(u, v) <= dist(a, b) + 1e-12);
  }
for (const kind of Object.keys(L.cases))
  for (const seed of [0, 1, 4, 7, 81]) {
    const map = L.scenario(kind, seed, 16, 'line');
    assert(map.start % map.W <= map.W - 16 && !map.walls.slice(map.start, map.start + 16).some(Boolean));
  }
const maze = L.scenario('maze', 0, 16);
const large = L.simulate(maze, { n: 16, initial: 'line', policy: 'coupled' });
audit(maze, large);
assert.throws(() => L.simulate({ ...maze, custom: true }, { n: 16, initial: 'line' }), /overlap/);
const blank = L.scenario('blank');
const stuck = L.simulate({ ...blank, goal: blank.start }, { initial: 'line', physics: { grip: 0 } });
assert.match(stuck.reason, /traction/);
assert.throws(() => L.simulate({ ...blank, seed: -1 }));
assert.throws(() => L.simulate(blank, []));
const cruise = { n: 4, physics: {}, cruise: true };
const continuous = L.simulate(blank, cruise);
audit(blank, continuous);
const loaded = L.simulate(blank, { ...cruise, physics: { grade: 6, inertia: 0.25 } });
audit(blank, loaded);
assert(loaded.ok && loaded.metrics.E > continuous.metrics.E && loaded.metrics.T > continuous.metrics.T);
const stopped = L.simulate(blank, { ...cruise, cruise: false });
assert(continuous.ok && continuous.frames.length === 2);
assert.equal(continuous.metrics.D, 39);
for (const key of ['E', 'T']) assert(continuous.metrics[key] < stopped.metrics[key]);
assert(L.simulate(blank, { ...cruise, battery: continuous.metrics.E / 100 }).ok);
assert(!L.simulate(blank, { ...cruise, battery: (continuous.metrics.E - 1) / 100 }).ok);
for (const n of [4, 5, 6]) {
  const library = L.catalog(n, 'poly');
  assert.equal(library.shapes.length, [19, 63, 216][n - 4]);
  for (const shape of library.shapes) {
    assert(L.connected(shape.cells) && shape.cells.includes(0));
    for (const edge of shape.edges) {
      const core = shape.cells.filter((p) => p !== edge.fromCell);
      assert(L.connected(core));
      const target = library.shapes[edge.to];
      assert(core.every((p) => target.cells.includes(p)) && target.cells.includes(edge.toCell));
    }
  }
}
assert.equal(L.catalog(7,'poly').shapes.length,760);
assert.equal(L.catalog(8,'poly').shapes.length,2725);
assert.throws(() => L.catalog(9, 'poly'));
let pairs = 0;
for (let seed = 0; seed < 8; seed++) {
  const W = 11,
    H = 7,
    rand = L.rng(seed);
  const map = {
    W,
    H,
    start: W,
    goal: W + 8,
    walls: Array.from({ length: W * H }, (_, p) => +(p % W > 2 && p % W < 8 && rand() < 0.2)),
  };
  for (const config of [
    cruise,
    { n: 4, library: 'poly' },
    { ...cruise, library: 'poly', battery: 10 },
  ]) {
    const solution = L.simulate(map, { ...config, policy: 'coupled' });
    const uniform = L.simulate(map, { ...config, policy: 'zero' });
    audit(map, solution);
    audit(map, uniform);
    assert.equal(solution.ok, uniform.ok);
    if (solution.ok) assert.equal(solution.metrics.J, uniform.metrics.J);
    pairs++;
  }
}
for (const vision of [1, 3, 5]) {
  const map = L.scenario('hidden', 0, 4);
  audit(map, L.simulate(map, { ...cruise, vision }));
}
for (const key of Object.keys(F.spines))
  for (const jam of [false, true]) {
    const task = constrainedTask(F.world(key, 'slot', 0), {
      jam,
      stable: true,
      pad: 0.35,
      massRatio: 2,
      pricey: true,
    });
    const plan = F.solve(task, 40);
    assert.equal(plan.ok ? plan.J : Infinity, atlasAudit.oracle(task, 40)[40]);
    atlasAudit.checkBounds(task);
  }
console.log(
  'Geometry, support, sensing, line starts, constrained bounds and ' +
    pairs +
    ' new uniform-cost pairs passed.',
);

const { resultants } = require('../src/loads.mjs');
const spine = F.model('saddle').modes[0].body;
const stress = { dynamic: true, pad: 0.35, massRatio: 1, acceleration: 0.3, grip: 0.2, rating: 'heavy' };
const pressure = resultants(
  spine,
  [],
  spine.map(() => [0, 0.3, 0]),
  stress,
);
close(pressure.margin, 0.35 - 0.3 * 0.9);
close(pressure.grip, 0.3);
const open = F.world('saddle', 'open', 0);
assert(!F.solve(constrainedTask(open, stress), 40).ok);
assert(F.solve(constrainedTask(open, { ...stress, grip: 0.5 }), 40).ok);
const overload = { ...stress, grip: 0.5, massRatio: 2, rating: 'light' };
assert(F.solve(constrainedTask(open, overload), 40).ok);
for (const key of Object.keys(F.spines)) {
  const task = constrainedTask(F.world(key, 'fork', 0), { ...stress, grip: 0.5 });
  const result = F.solve(task, 40);
  assert.equal(result.ok ? result.J : Infinity, atlasAudit.oracle(task, 40)[40]);
  atlasAudit.checkBounds(task);
}
