'use strict';
const assert = require('node:assert/strict');
const L = require('../src/engine');
const S = require('../src/support');
const { F, constrainedTask, compute } = require('../src/planning');
const { loadEnvelope, resultants } = require('../src/loads.mjs');
const audit = require('./audit');
const { oracle } = require('./family-audit');
const { schedule, vectorSolve, retries, railExample } = require('../research/concurrency');
const { explore } = require('../research/exploration');
const { instance, run } = require('../research/scaling');
const blank = L.scenario('blank');
const continuous = { physics: {}, cruise: true };
function simulate(map, o) {
  const r = L.simulate(map, o);
  audit(map, r);
  return r;
}
const corner = new Uint8Array(9);
corner[1] = 1;
assert(L.lineOfSight(0, 0, 2, 2, 3, corner));
corner[3] = 1;
assert(!L.lineOfSight(0, 0, 2, 2, 3, corner));
assert(!L.lineOfSight(2, 2, 0, 0, 3, corner));
assert(L.lineOfSight(0, 0, 1, 0, 3, corner));
const cruise = simulate(blank, { ...continuous, vision: 5 });
assert(cruise.ok);
assert.deepEqual(
  cruise.frames.slice(1).map((f) => f.act.D),
  [5, 5, 5, 5, 5, 5, 5, 4],
);
assert.equal(cruise.metrics.E, 1868);
assert(!simulate(blank, { ...continuous, vision: 5, battery: 14.71 }).ok);
const fault = simulate(blank, { ...continuous, clock: 'distance', failure: 4 });
assert(fault.frames[1].lock !== null && fault.frames[1].D === 4);
const timed = simulate(blank, { ...continuous, clock: 'seconds', failure: 2 });
assert(timed.frames[1].lock !== null && timed.frames[1].T >= 200 && timed.frames[1].D < 39);
const door = { ...blank, door: [blank.start + 20] };
const gated = simulate(door, { ...continuous, clock: 'distance', shutter: 7 });
assert(gated.ok && gated.frames[1].gate && gated.frames[1].D === 7);
const recovery = simulate(L.scenario('tunnel'), { failure: 25 });
assert(recovery.ok && recovery.frames.some((f) => f.act?.shift));
assert(!simulate(L.scenario('tunnel'), { failure: 25, anchors: 'fixed' }).ok);
const incline = L.dynamics.stroke(L.dynamics.parameters('rover', { grade: 19 }), 1, 1);
assert(incline.brake < incline.ramp && incline.braking > incline.acceleration);
assert(
  Math.abs(incline.peak * (incline.cruise + (incline.ramp + incline.brake) / 2) - incline.pitch) < 1e-9,
);
const latched = simulate(L.scenario('tunnel'), { physics: { latchSeconds: 0.5 } });
assert(latched.metrics.T > simulate(L.scenario('tunnel'), { physics: { latchSeconds: 0 } }).metrics.T);
assert.equal(L.dynamics.parameters('cargo').latchSeconds, 0.2);
const lib = L.catalog(4),
  p = blank.start,
  wall = new Uint8Array(blank.walls);
wall[p + 2 + blank.W] = 1;
const paths = lib.shapes[1].edges.filter((a) => a.to === lib.home);
assert(paths.some((a) => a.alternate && L.clearSweep(a, p, blank.W, blank.H, wall)));
assert(!paths.some((a) => !a.alternate && L.clearSweep(a, p, blank.W, blank.H, wall)));
for (const policy of ['coupled', 'joint']) {
  const options = { ...L.defaults, n: 4, policy },
    fields = new Map(),
    prices = L.prepare(lib, options, null);
  const walls = new Uint8Array(blank.walls),
    random = L.rng(55);
  for (let j = 0; j < 16; j++) {
    for (let k = 0; k < 10; k++) walls[Math.floor(random() * walls.length)] = 1;
    const warm = L.relaxation(blank, walls, prices, lib, options, fields),
      cold = L.relaxation(blank, walls, prices, lib, options);
    assert.deepEqual(warm.point, cold.point);
    for (let p = 0; p < walls.length; p += 17)
      for (const s of lib.shapes) assert.equal(warm.bound(p, s.id, 'J'), cold.bound(p, s.id, 'J'));
  }
}
const settings = {
  stable: true,
  dynamic: true,
  rating: 'light',
  massRatio: 2,
  acceleration: 0.1,
  pad: 0.35,
  grip: 0.15,
};
const map = F.world('saddle', 'open', 0),
  task = constrainedTask(map, settings);
const drives = task.arcs[map.start].filter((x) => x.act.D);
assert(drives.length && drives.every((x) => x.act.name === 'cruise'));
assert(F.solve(task, 40).ok);
const body = task.m.modes[0].body;
const rest = resultants(
  body,
  [],
  body.map(() => [0, 0, 0]),
  settings,
);
assert.equal(rest.moment, 0);
assert.equal(
  resultants(
    body,
    [],
    body.map(() => [0, 0, -1]),
    settings,
  ).margin,
  -Infinity,
);
const folded = { ...map, goal: map.start };
assert(!F.solve(constrainedTask(folded, { ...settings, pad: 0 }), 40).ok);
assert(!F.solve(S.screen(F.compile(folded), 0), 40).ok);
const cradle = F.model('cradle');
const coupled = loadEnvelope(cradle, 0, cradle.modes[0].actions[0], null, {
  ...settings,
  massRatio: 1,
  grip: 0.5,
  rating: 'heavy',
});
assert(coupled.hub > 0);
assert(
  !loadEnvelope(cradle, 0, cradle.modes[0].actions[0], null, {
    ...settings,
    massRatio: 1,
    grip: 0.5,
    rating: 'heavy',
    hubMoment: 0,
  }).ok,
);
for (const [key, kind, opts] of [
  ['track', 'fork', {}],
  ['switchback', 'clutter', { yaw: true }],
  ['saddle', 'open', settings],
  ['compass', 'slot', { jam: true }],
  ['cube', 'step', { ...settings, skidLoads: true }],
]) {
  const map = F.world(key, kind, 0),
    task = constrainedTask(map, opts);
  for (const fixed of [true, false]) {
    const graph = fixed
      ? { ...task, arcs: task.arcs.map((row) => row.filter((x) => x.act.D || x.act.kind === 'turn')) }
      : task;
    const expected = oracle(graph, 40);
    const job = { map, settings: opts, fixed, budget: 0 };
    const curve = compute({ ...job, type: 'curve' }, () => {});
    assert.deepEqual(
      curve.map((r) => (r.ok ? r.J : Infinity)),
      expected,
    );
    const minimum = expected.findIndex(Number.isFinite);
    assert.equal(compute({ ...job, type: 'solve' }, () => {}).minimum, minimum < 0 ? 41 : minimum);
    for (const b of [0, 12, 27, 40]) {
      const result = F.solve(task, b, { fixed });
      assert.equal(result.ok ? result.J : Infinity, expected[b]);
    }
  }
  assert.notEqual(task.fixedTables, task.tables);
}
assert.deepEqual(
  [1, 2, 4].map((p) => railExample(p).time),
  [8, 4, 2],
);
const concurrent = schedule(F.world('compass', 'slot', 0), { peak: 4 });
const fast = vectorSolve(concurrent, { cell: 20 });
assert(fast.ok && fast.plan.some((e) => e.act.D && e.act.moves.length));
assert(fast.plan.every((e) => e.act.peak <= 4 && e.act.margin > 0));
assert(!vectorSolve(concurrent, { cell: 2 }).ok);
assert.equal(retries(1, 0.2, 0.95), 1);
const online = explore(require('../examples/clutter-106.json'), 'peek');
assert(online.peeks > 0 && online.energy <= 200 && online.frames.at(-1).p === blank.start);
assert.equal(require('../research/incremental').demo().length, 6);
const graph = instance(6, 'full');
const scores = ['labelSearch', 'boa', 'pulse', 'bidirectional'].map((method) => run(graph, method).J);
assert(Number.isFinite(scores[0]) && scores.every((v) => v === scores[0]));
console.log(
  'Cruise, faults, re-anchoring, support, incremental bounds, 410 curve points and experimental adapters passed.',
);
