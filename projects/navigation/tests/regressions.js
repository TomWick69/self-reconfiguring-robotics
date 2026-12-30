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

// ---- Loads: stepped strides, turns, guides and missing settings ---------------------------------
const loads = require('../src/loads.mjs');
{
  // A cube robot that starts to sink presses with 1 - a of its weight, so it needs a / (1 - a).
  const task = F.compile(F.world('cube', 'step', 0)),
    rest = S.balance(task.m.modes[0].body, [], 0.35);
  assert(!loads.strideHolds(rest, [1, 0], true, 1, 0.55, 0.6));
  assert(loads.strideHolds(rest, [1, 0], false, 1, 0.55, 0.6));
  assert(!loads.strideHolds(rest, [0, 1], true, 1, 0.3, 0.5) && loads.strideHolds(rest, [0, 1], false, 1, 0.3, 0.5));
  let kept = 0;
  for (const acceleration of [0.1, 0.2, 0.3])
    for (const grip of [0.2, 0.3, 0.5]) {
      const safe = loads.filterSkids(task, { acceleration, grip });
      for (const row of safe.arcs)
        for (const { act } of row)
          if (act.dz) {
            const a = act.speed === 'sprint' ? 2 * acceleration : acceleration;
            assert(a / (1 - a) <= grip + 1e-9, 'A stepped stride slips');
            kept++;
          }
    }
  assert(kept > 500);
  // Settings that are left out take the values of the page. Before, they removed every arc.
  const count = (t) => t.arcs.reduce((n, row) => n + row.length, 0);
  assert.equal(
    count(loads.filterSkids(task, {})),
    count(loads.filterSkids(task, { acceleration: 0.1, grip: 0.5, pad: 0.35 })),
  );
  assert(count(loads.filterSkids(task, {})) > 10000);
  assert.throws(() => loads.filterSkids(task, { grip: NaN }), /grip/);
  assert.throws(() => loads.filterSkids(task, { acceleration: -1 }), /acceleration/);
  // A push that needs exactly the given grip is allowed.
  const edge = { acceleration: 0.1, sprintAcceleration: 0.1, grip: 0.1 };
  assert(count(loads.filterSkids(task, edge)) > 5000);
}
{
  // The bar turns about its middle. Its pads share the weight evenly, and by symmetry the floor
  // holds best against a slip about the middle: grip = twist / sum(load * distance).
  const bar = F.model('bar', { yaw: true }),
    turn = bar.modes[0].actions[0],
    ice = { acceleration: 0.3, grip: 1e-4, rating: 'heavy' };
  const distances = [0, 1, 1, 2, 2].flatMap((x) => [
    Math.hypot(x + 0.35, 0.35),
    Math.hypot(x + 0.35, 0.35),
    Math.hypot(x - 0.35, 0.35),
    Math.hypot(x - 0.35, 0.35),
  ]);
  const twist = 0.3 * (0 + 1 + 1 + 4 + 4 + 5 / 6);
  const found = loadsOf(bar, 0, turn, ice);
  assert(Math.abs(found.grip - twist / distances.reduce((n, d) => n + d / 4, 0)) < 1e-4);
  for (const key of [...Object.keys(F.spines), 'bar']) {
    const m = F.model(key, { yaw: true });
    m.modes.forEach((mode, i) => {
      for (const a of mode.actions)
        if (a.kind === 'turn') assert(!loadsOf(m, i, a, ice).ok, 'A turn on ice');
    });
  }
}
function loadsOf(model, mode, action, settings) {
  return loads.loadEnvelope(model, mode, action, null, settings);
}
{
  // The needed grip is exact. The forces of the corners prove that it is enough. That less is not
  // enough shows a point about which the robot would start to turn.
  const random = L.rng(5);
  for (let k = 0; k < 300; k++) {
    const pads = Array.from({ length: 1 + Math.floor(5 * random()) }, () => [
      Math.floor(5 * random()) - 2,
      Math.floor(3 * random()) - 1,
    ]);
    const corners = pads.flatMap(([x, y]) =>
      [-0.35, 0.35].flatMap((i) => [-0.35, 0.35].map((j) => [x + i, y + j])),
    );
    const w = corners.map(() => 0.05 + random()),
      total = w.reduce((a, b) => a + b),
      center = [0, 1].map((i) => corners.reduce((n, c, j) => n + (w[j] / total) * c[i], 0));
    const force = [random() - 0.5, random() - 0.5],
      moment = random() - 0.5,
      floor = loads.friction(corners, center, 3, force, moment);
    const sum = (f) => corners.reduce((n, c, j) => n + f(c, j), 0),
      near = (a, b) => assert(Math.abs(a - b) < 1e-6);
    near(sum((c, j) => floor.loads[j]), 3);
    near(sum((c, j) => floor.loads[j] * c[0]) / 3, center[0]);
    near(sum((c, j) => floor.loads[j] * c[1]) / 3, center[1]);
    near(sum((c, j) => floor.push[j][0]), force[0]);
    near(sum((c, j) => floor.push[j][1]), force[1]);
    near(
      sum((c, j) => (c[0] - center[0]) * floor.push[j][1] - (c[1] - center[1]) * floor.push[j][0]),
      moment,
    );
    corners.forEach((c, j) =>
      assert(Math.hypot(...floor.push[j]) <= floor.grip * floor.loads[j] + 1e-9),
    );
    // Moments about q: what the push needs against what the floor can give.
    const need = (q) =>
      Math.abs(moment - (q[0] - center[0]) * force[1] + (q[1] - center[1]) * force[0]) /
      sum((c, j) => floor.loads[j] * Math.hypot(c[0] - q[0], c[1] - q[1]));
    let best = Math.hypot(...force) / 3,
      at = center,
      size = 4;
    for (let round = 0; round < 40; round++, size *= 0.75)
      for (let i = -4; i <= 4; i++)
        for (let j = -4; j <= 4; j++) {
          const q = [at[0] + (i * size) / 4, at[1] + (j * size) / 4],
            value = need(q);
          assert(value <= floor.grip * (1 + 1e-4) + 1e-9, 'The floor cannot hold the robot');
          if (value > best) [best, at] = [value, q];
        }
    assert(best > 0.97 * floor.grip, 'Less grip would do');
  }
}
{
  // Light arms carry a pod as heavy as a core module out over the rail tip, but not one of two.
  for (const key of Object.keys(F.spines))
    for (const massRatio of [1, 2]) {
      const m = F.model(key);
      m.modes.forEach((mode, i) => {
        for (const a of mode.actions) {
          const { ok, moment, force } = loadsOf(m, i, a, { acceleration: 0, pad: 0.45, massRatio });
          assert.equal(ok, massRatio === 1);
          assert(moment <= Math.SQRT2 * massRatio + 1e-9 && force === massRatio);
        }
      });
    }
}

// ---- The checker of the Atlas: turns, prices, jams and loads ------------------------------------
{
  let plans = 0,
    turns = 0;
  for (const key of Object.keys(F.spines))
    for (const [kind, seed] of [
      ['open', 0],
      ['slot', 0],
      ['fork', 3],
      ['pockets', 1],
      ['warehouse', 4],
      ['canopy', 2],
    ])
      for (const rules of [
        { yaw: true },
        { yaw: true, pricey: true },
        { yaw: true, jam: true },
        { yaw: true, stable: true, pad: 0.45, massRatio: 2 },
        { yaw: true, dynamic: true, acceleration: 0.3, grip: 0.5, rating: 'light', pad: 0.45 },
        { dynamic: true, acceleration: 0.1, grip: 0.2, rating: 'heavy', pad: 0.45, massRatio: 2 },
      ]) {
        const task = constrainedTask(F.world(key, kind, seed), rules),
          plan = F.solve(task, 40);
        if (!plan.ok) continue;
        atlasAudit.replay(task, plan, 40, rules);
        plans++;
        turns += plan.plan.filter((a) => a.act.kind === 'turn').length;
      }
  assert(plans > 80 && turns > 60, plans + ' plans, ' + turns + ' turns');
  // The same checker refuses what must not pass.
  const map = F.world('switchback', 'slot', 1),
    rules = { yaw: true, dynamic: true, acceleration: 0.3, grip: 0.5, rating: 'heavy', pad: 0.45 },
    task = constrainedTask(map, rules),
    good = F.solve(task, 40),
    refuse = (change, reason, r = rules, t = task) =>
      assert.throws(() => atlasAudit.replay(t, change(structuredClone(good)), 40, r), reason);
  atlasAudit.replay(task, good, 40, rules);
  const first = good.plan.findIndex((a) => a.act.kind === 'turn');
  assert(first >= 0);
  refuse((p) => p, /slips/, { ...rules, grip: 0.2 });
  refuse((p) => p, /guide/, { ...rules, rating: 'light', massRatio: 2 });
  refuse((p) => p, assert.AssertionError, { ...rules, pricey: true });
  refuse((p) => ((p.plan[first].act.E = 1), p), assert.AssertionError);
  refuse((p) => (p.plan.splice(first, 1), p), assert.AssertionError);
  // A wall in the way of the turning rail, but beside both of its resting places.
  const at = first ? good.plan[first - 1] : { p: map.start, s: 0 },
    sense = good.plan[first].act.name.includes('-') ? -1 : 1,
    ends = [at.s, good.plan[first].s].flatMap((s) => task.m.modes[s].body.map(String)),
    way = atlasAudit.swept(task.m.modes[at.s].body, sense),
    corner = way.find((c) => !ends.includes(String(c)));
  assert(corner && way.length > 5);
  const blocked = { ...map, walls: map.walls.slice() };
  blocked.walls[at.p + corner[0] + map.W * (corner[1] + map.H * corner[2])] = 1;
  refuse((p) => p, assert.AssertionError, rules, { ...task, map: blocked });
  // Sideways without a turn: the plan of a robot that may drive in all directions.
  const free = F.solve(F.compile(F.world('cradle', 'fork', 3)), 40),
    narrow = F.compile(F.world('cradle', 'fork', 3), { yaw: true });
  assert.throws(() => atlasAudit.replay(narrow, free, 40, { yaw: true }), assert.AssertionError);
  // The old rule for stepped strides would have let this one through.
  const step = F.compile(F.world('cube', 'step', 0)),
    climb = F.solve(step, 40);
  atlasAudit.replay(step, climb, 40, { skidLoads: true, acceleration: 0.1, grip: 0.5 });
  assert.throws(
    () => atlasAudit.replay(step, climb, 40, { skidLoads: true, acceleration: 0.15, grip: 0.3 }),
    /skid slips|tips over/,
  );
}

// ---- Bounds, rounding, reasons and the catalog --------------------------------------------------
for (const key of ['compass', 'switchback'])
  for (const kind of ['pockets', 'elbow', 'slot']) {
    // 36 modes need two words. The archived bound used to forget the second one.
    const task = { ...F.compile(F.world(key, kind, 0), { yaw: true }), archive: true };
    F.solve(task, 40);
    atlasAudit.checkBounds(task);
  }
{
  const motor = { blocked: false, duration: 0, batteryWork: 0 },
    model = { p: { latchSeconds: 0.07, attachJ: 0, detachJ: 0 }, idle: 0, drive: motor, single: motor };
  assert.equal(L.dynamics.action(model, null, { steps: 1, attach: 1, detach: 1 }).T, 14);
  for (let k = 1; k < 5000; k++) {
    const { T } = L.dynamics.action({ ...model, single: { ...motor, duration: k / 100 } }, null, {
      steps: 1,
      attach: 0,
      detach: 0,
    });
    assert.equal(T, k);
  }
}
{
  // This maze has no way through for 16 modules, whatever the battery holds.
  const impossible = L.scenario('maze', 0, 16);
  for (const policy of ['joint', 'coupled'])
    assert.equal(
      L.simulate(impossible, { n: 16, library: 'horizontal', policy, battery: 10000 }).reason,
      'no feasible route',
    );
}
for (const [n, library, shifting] of [
  [6, 'poly', true],
  [7, 'poly', true],
  [10, 'full', true],
  [12, 'full', false],
]) {
  const lib = L.catalog(n, library, shifting);
  const way = (e, shift = 0) =>
    e.trace.map((t) => [t.from - shift, t.via === null ? '' : t.via - shift, t.to - shift].join()).join(' ');
  for (const shape of lib.shapes) {
    const known = new Set();
    for (const e of shape.edges) {
      const name = e.to + '/' + e.shift + '/' + way(e);
      assert(!known.has(name), 'The same way twice');
      known.add(name);
      const stops = [e.fromCell, ...e.trace.map((t) => t.to)];
      assert.equal(new Set(stops).size, stops.length, 'A way stops twice in one cell');
      if (e.alternate || n > 6) continue;
      const back = lib.shapes[e.to].edges.find(
        (b) => !b.alternate && b.to === shape.id && b.shift === -e.shift && b.fromCell === e.toCell - e.shift,
      );
      const reverse = e.trace
        .map((t) => ({ from: t.to, via: t.via, to: t.from }))
        .reverse();
      assert.equal(way(back), way({ trace: reverse }, e.shift), 'The way back is another one');
    }
  }
}
{
  // A search may close a state for good only if its bound falls by no more than the price of an
  // action. Check this along every action of whole maps, for every kind of catalog and bound.
  let arrows = 0;
  for (const [kind, n, extra] of [
    ['fork', 6, { policy: 'joint' }],
    ['maze', 8, { policy: 'coupled' }],
    ['elbow', 8, { policy: 'coupled', physics: {}, cruise: true }],
    ['tunnel', 6, { policy: 'joint', anchors: 'shift' }],
    ['yard', 5, { policy: 'joint', library: 'poly', anchors: 'shift' }],
    ['fork', 7, { policy: 'point', library: 'poly', anchors: 'shift', profile: 'latch' }],
  ]) {
    const map = L.scenario(kind, 1, n),
      { W, H } = map,
      o = { ...L.defaults, ...extra, n },
      lib = L.catalog(n, o.library, o.anchors === 'shift'),
      pre = L.prepare(lib, o, null),
      { bound, c } = L.relaxation(map, map.walls, pre, lib, o);
    const fits = (s, p) => L.fitsShape(lib.shapes[s], p, W, H, c),
      shapes = lib.shapes.length > 300 ? lib.shapes.filter((s) => s.id % 23 === 0) : lib.shapes;
    for (const { id: s } of shapes)
      for (let p = 0; p < W * H; p += lib.shapes.length > 60 ? 5 : 1) {
        if (!fits(s, p)) continue;
        const here = { J: bound(p, s, 'J'), E: bound(p, s, 'E') };
        const step = (q, to, act) => {
          for (const m of ['J', 'E']) assert(here[m] <= act[m] + bound(q, to, m), 'The bound drops too fast');
          arrows++;
        };
        for (const d of [1, -1, W, -W]) {
          let q = p;
          for (let cells = 1; cells < 60; cells++) {
            if ((d === 1 && q % W === W - 1) || (d === -1 && q % W === 0) || !fits(s, q + d)) break;
            q += d;
            step(q, s, cells === 1 ? pre.cost.drives[s] : pre.cost.strokes[lib.shapes[s].fragile][cells]);
            if (!pre.cost.strokes) break;
          }
        }
        for (const e of pre.cost.edges[s])
          if (L.clearSweep(e, p, W, H, map.walls)) step(L.at(p, e.shift, W), e.to, e);
      }
  }
  assert(arrows > 300000, String(arrows));
}
console.log('Loads, turns, checker, catalog, reasons and consistent bounds passed.');
