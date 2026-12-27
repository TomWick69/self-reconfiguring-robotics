/* Tests of the whole project without a browser: the auditor, the shapes, the lattice and the planners.
 * No plan is trusted here. Each one is replayed by the independent auditor. */
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const cubes = require('../src/cubes'),
  { Timetable } = require('../src/timetable'),
  planner = require('../src/planner'),
  { makeShape, connected } = require('../src/shapes'),
  bodies = require('../research/bodies'),
  { audit } = require('./audit');

const say = (text) => console.log('planner · ' + text),
  text = (c) => c.join(','),
  plus = (a, b) => a.map((x, k) => x + b[k]),
  adversarial = [
    'hollow-cube',
    'hollow-sphere',
    'torus',
    'helix',
    'hourglass',
    'combs',
    'thin-bridge',
  ],
  everyday = [
    'arch',
    'bridge',
    'chair',
    'mug',
    'heart',
    'hand',
    'staircase',
    'dome',
    'sphere',
    'slab',
    'cylinder',
  ],
  preset = (id, n) => makeShape({ type: 'preset', id }, n, { hollow: false, ground: true }).cells;

/** Random numbers that are the same in every run. */
function dice(seed) {
  return () => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
}
/** A random body. Thin ones have few contacts, so most of their modules hold others. */
function blob(random, n, { floor = false, thin = 0 } = {}) {
  const cells = [[0, 0, 0]],
    has = new Set(['0,0,0']);
  for (let tries = 0; cells.length < n; tries++) {
    const c = cells[Math.floor(random() * cells.length)],
      v = plus(c, cubes.directions[Math.floor(random() * 6)]),
      contacts = cubes.directions.filter((d) => has.has(text(plus(v, d)))).length;
    if (has.has(text(v)) || (floor && v[2] < 0)) continue;
    if (contacts > 1 && random() < thin && tries < 4000) continue;
    has.add(text(v));
    cells.push(v);
  }
  return cells;
}

/** Plan, replay, and compare. Returns the plan. */
function solve(start, target, options, { mayFail = false } = {}) {
  const plan = planner.plan({ start, target, options }),
    // The auditor sees only what would be in a file.
    report = audit(JSON.parse(JSON.stringify(plan)), { partial: !plan.ok });
  if (!plan.ok) {
    assert.ok(mayFail, options.mode + ' failed: ' + plan.reason);
    assert.match(plan.reason, /\w.*\.$/, 'a plan that failed has to say why');
  }
  for (const key of ['moduleSteps', 'ticks', 'peakMoving', 'overlapKept', 'lift', 'latches'])
    assert.equal(plan.metrics[key], report[key], key + ' differs from the replay');
  assert.ok(plan.moves.every((m) => Number.isInteger(m.t) && Number.isInteger(m.id)));
  return plan;
}

/** The lattice: numbers of cells, links between modules, and the walking theorem. */
function lattice() {
  const random = dice(5);
  let bodies = 0,
    spots = 0;
  for (let run = 0; run < 400; run++) {
    const floor = run % 2 === 0,
      cells = blob(random, 2 + Math.floor(random() * 50), { floor, thin: run % 3 ? 0.9 : 0 }),
      space = new cubes.Space(cells, { floor }),
      map = space.blank();
    for (const cell of cells) {
      map[space.at(cell)] = cubes.MODULE;
      assert.deepEqual(space.cell(space.at(cell)), cell);
    }
    // What hangs on a module, compared with simply leaving it out.
    const links = new cubes.Links(space),
      root = space.at(cells[0]);
    assert.equal(links.trace(map, root), cells.length);
    for (const cell of cells.slice(1)) {
      const rest = cells.filter((c) => c !== cell);
      assert.equal(links.loose(space.at(cell)), rest.length > 0 && connected(rest));
    }
    // One module gets to every cell of its region that touches the body.
    const { label, count } = cubes.regions(space, map),
      walker = new cubes.Walker(space);
    for (let region = 1; region <= count; region++) {
      const surface = [];
      for (let c = 0; c < space.volume; c++)
        if (label[c] === region && space.steps.some((s) => map[c + s] === cubes.MODULE))
          surface.push(c);
      walker.search(map, surface[0]);
      assert.ok(surface.every((c) => walker.reached(c)));
      spots += surface.length;
    }
    bodies++;
  }
  say(`${bodies} random bodies: links are right, and ${spots} surface cells were all reached`);
}

/** Times are whole ticks everywhere, and tables refuse anything else. */
function ticks() {
  for (const wrong of [0.5, -1, NaN, Infinity, '1', undefined])
    assert.throws(() => cubes.tick(/** @type {any} */ (wrong)), /whole tick/);
  const cells = [
      [0, 0, 0],
      [1, 0, 0],
      [2, 0, 0],
      [0, 0, 1],
    ],
    space = new cubes.Space(cells, { floor: true }),
    map = space.blank();
  for (const cell of cells) map[space.at(cell)] = cubes.MODULE;
  const table = new Timetable(space, map),
    from = space.at([0, 0, 1]),
    to = space.at([2, 0, 1]),
    far = Float32Array.from({ length: space.volume }, (_, c) => space.apart(from, c));
  assert.throws(() => table.find(from, to, far, { after: 0.25 }), /whole tick/);
  assert.throws(() => table.slot(1.5), /whole tick/);
  const trip = table.find(from, to, far);
  assert.deepEqual([trip.start, trip.end, trip.legs.length], [0, 2, 2]);
  assert.throws(() => table.book({ ...trip, start: 0.5 }), /whole tick/);
  say('tables of times refuse fractions, negative numbers and text');
}

/** All shapes, all modes, there and back. Only the baseline may give up, and then it says why. */
function shapes() {
  const lost = [];
  let count = 0;
  for (const n of [32, 64])
    for (const id of [...everyday, ...adversarial]) {
      const cube = preset('cube', n),
        other = planner.align(cube, preset(id, n));
      for (const [start, target] of [
        [cube, other],
        [other, cube],
      ])
        for (const mode of Object.keys(planner.modes)) {
          const plan = solve(start, target, { mode }, { mayFail: mode === 'greedy' });
          if (!plan.ok) lost.push(id);
          count++;
          assert.equal(plan.info.fallback, false, id + ' should not need the detour over a line');
        }
    }
  assert.ok(lost.length, 'the baseline is expected to get stuck sometimes');
  say(`${count} plans between a cube and ${everyday.length + adversarial.length} shapes`);
  say(`only the baseline gave up: ${lost.length} times, always with a reason`);
}

/** Adversarial shapes among themselves, without a floor too. */
function hard() {
  let count = 0;
  for (const [k, id] of adversarial.entries()) {
    const n = 48,
      start = preset(id, n),
      next = preset(adversarial[(k + 1) % adversarial.length], n);
    for (const floor of [true, false])
      for (const mode of ['canonical', 'overlap', 'parallel']) {
        solve(start, planner.align(start, next, { floor }), { mode, floor });
        count++;
      }
  }
  say(`${count} plans from one adversarial shape to the next, with and without a floor`);
}

/** Bodies in which every module on the outside holds others. Peeling alone cannot take them apart. */
function lockedBodies() {
  const bodies = require('./fixtures/locked.json');
  for (const [name, { cells }] of Object.entries(bodies)) {
    const floor = name === 'floor',
      n = cells.length,
      space = new cubes.Space(cells, { floor }),
      map = space.blank();
    for (const cell of cells) map[space.at(cell)] = cubes.MODULE;
    const { label } = cubes.regions(space, map),
      outer = cells.filter((c) => space.steps.some((s) => label[space.at(c) + s] === 1)),
      loose = outer.filter((c) => connected(cells.filter((d) => d !== c)));
    assert.equal(loose.length, 0, name + ' is not locked');
    const target = Array.from({ length: n }, (_, k) => [
      k % 4,
      Math.floor(k / 4) % 4,
      Math.floor(k / 16),
    ]);
    for (const mode of ['canonical', 'overlap', 'parallel']) {
      const plan = solve(cells, planner.align(cells, target, { floor }), { mode, floor });
      if (mode === 'canonical') assert.ok(plan.info.releases > 0, 'a module had to be freed first');
      solve(target, planner.align(target, cells, { floor }), { mode, floor });
    }
    const stuck = solve(
      cells,
      planner.align(cells, target, { floor }),
      { mode: 'greedy', floor },
      { mayFail: true },
    );
    assert.equal(stuck.ok, false);
    say(`locked body of ${n} modules (${name}): no outer module is loose, still all plans work`);
  }
}

/** Random pairs, some of them far apart. */
function pairs() {
  const random = dice(77),
    sum = { greedy: 0, overlap: 0, parallel: 0, canonical: 0 };
  let count = 0;
  for (let run = 0; run < 260; run++) {
    const floor = run % 4 !== 3,
      n = 1 + Math.floor(random() * (run % 5 ? 24 : 60)),
      any = () => blob(random, n, { floor, thin: random() < 0.5 ? 0.95 : 0 }),
      start = any(),
      shape = any(),
      target = run % 3 ? planner.align(start, shape, { floor }) : shape;
    for (const mode of Object.keys(planner.modes)) {
      const plan = solve(start, target, { mode, floor }, { mayFail: mode === 'greedy' || n === 1 });
      sum[mode] += plan.ok ? 1 : 0;
    }
    count++;
  }
  for (const mode of ['overlap', 'parallel', 'canonical']) assert.equal(sum[mode], sum.canonical);
  say(`${count} random pairs: ${JSON.stringify(sum)} solved`);
}

/** A chain of shapes. Each plan starts exactly where the last one ended, module by module. */
function chain() {
  const n = 64,
    names = ['cube', 'chair', 'heart', 'hollow-sphere', 'thin-bridge', 'cube'];
  let cells = preset(names[0], n);
  for (const id of names.slice(1)) {
    const target = planner.align(cells, preset(id, n)),
      plan = solve(cells, target, { mode: 'parallel' }),
      end = planner.settle(plan);
    assert.deepEqual(end.map(text).sort(), target.map(text).sort());
    cells = end;
  }
  say('chain ' + names.join(' → ') + ' without a jump');
}

/** Balance: shapes that cannot stand are refused, and nothing tips over on the way. */
function balance() {
  const n = 48,
    cube = preset('cube', n),
    options = { mode: 'parallel', support: true },
    // A mast with a long arm on one side, and a block that hovers.
    crane = Array.from({ length: n }, (_, k) => (k < 12 ? [0, 0, k] : [k - 11, 0, 11])),
    hovering = cube.map((c) => plus(c, [0, 0, 2]));
  for (const wrong of [crane, hovering]) {
    const refused = solve(cube, wrong, options, { mayFail: true });
    assert.equal(refused.ok, false);
    assert.equal(refused.moves.length, 0);
    assert.match(refused.reason, /target would fall over/);
    // The auditor agrees that this start falls over before anything moves.
    const fallen = planner.plan({ start: wrong, target: cube, options });
    assert.match(fallen.reason, /start would fall over/);
    assert.throws(() => audit(fallen, { partial: true }), { code: 'balance' });
  }
  let least = Infinity,
    careless = 0;
  for (const id of ['arch', 'chair', 'mug', 'heart', 'hand', 'torus', 'hourglass', 'thin-bridge']) {
    const target = planner.align(cube, preset(id, n));
    for (const mode of ['overlap', 'parallel']) {
      const plan = solve(cube, target, { mode, support: true });
      least = Math.min(least, audit(plan).margin);
    }
    // Without the rule some plans do tip over. The auditor has to see that.
    const plan = solve(cube, target, { mode: 'overlap' });
    try {
      audit({ ...plan, options: { floor: true, support: true } });
    } catch (error) {
      assert.equal(error.code, 'balance');
      careless++;
    }
  }
  assert.ok(least > 1e-9 && careless > 0);
  say(`balance: smallest margin ${least.toFixed(3)}, ${careless} of 8 careless plans tip over`);
}

/** To be fast, the planner remembers departures, arrivals and ways around a module. A planner that forgets
 * everything at once and asks again each time has to find the same plans, move by move. */
function memory() {
  const { departure, arrival } = Timetable.prototype,
    { linked } = cubes.Scout.prototype,
    forgetful = (work) => {
      Timetable.prototype.departure = function (from) {
        this.leaves.fill(-2);
        return departure.call(this, from);
      };
      Timetable.prototype.arrival = function (to, from) {
        this.lands.fill(-2);
        return arrival.call(this, to, from);
      };
      cubes.Scout.prototype.linked = function (c, pass) {
        return this.around(c, pass) !== null;
      };
      try {
        return work();
      } finally {
        Object.assign(Timetable.prototype, { departure, arrival });
        cubes.Scout.prototype.linked = linked;
      }
    };
  // Bodies that change cell by cell. A new cell may hang on a single other one.
  const random = dice(8),
    space = new cubes.Space([
      [0, 0, 0],
      [4, 4, 2],
    ]),
    filled = new Uint8Array(space.volume),
    inside = [];
  for (let c = 0; c < space.volume; c++)
    if (space.cell(c).every((x, k) => x >= 0 && x <= [4, 4, 2][k])) inside.push(c);
  const scout = new cubes.Scout(space),
    fresh = new cubes.Scout(space),
    pass = (c) => filled[c] === 1;
  let looks = 0;
  for (let k = 0; k < 20000; k++) {
    filled[inside[Math.floor(random() * inside.length)]] ^= 1;
    for (let j = 0; j < 5; j++) {
      const c = inside[Math.floor(random() * inside.length)];
      assert.equal(
        scout.linked(c, pass),
        fresh.around(c, pass) !== null,
        `cell ${c} after ${k} changes`,
      );
      looks++;
    }
  }
  say(`${looks} remembered answers about a changing body are right`);
  let count = 0;
  for (const kind of Object.keys(bodies.kinds))
    for (const floor of [true, false]) {
      const random = bodies.dice(kind.length + (floor ? 50 : 60));
      for (let k = 0; k < 24; k++) {
        const { start, target } = bodies.pair(random, kind, 30, 90, floor);
        for (const mode of ['overlap', 'parallel']) {
          const job = () => planner.plan({ start, target, options: { mode, floor } }),
            plan = job();
          assert.ok(plan.ok);
          audit(plan);
          assert.deepEqual(plan.moves, forgetful(job).moves, `${kind} ${k} ${mode}`);
          count++;
        }
      }
    }
  say(`${count} plans are the same if the planner remembers nothing`);
}

/**
 * The search for a trip leaves out what is too far away. So the numbers of steps that it gets must never be larger
 * than what is possible. Work them out again: only a cell that is filled at every moment is a wall.
 */
function distances() {
  const { find } = Timetable.prototype;
  let searches = 0,
    seen = 0;
  Timetable.prototype.find = function (from, to, far, options) {
    if (searches++ % 7 === 0) {
      const { space, cells, room, end } = this,
        solid = (c) => {
          for (let t = 0; t <= end; t++) if (cells[c * room + t] !== cubes.MODULE) return false;
          return true;
        },
        steps = new Map([[from, 0]]);
      for (const [c, k] of steps)
        for (const s of space.steps)
          if (!steps.has(c + s) && cells[(c + s) * room] !== cubes.WALL && !solid(c + s))
            steps.set(c + s, k + 1);
      for (const [c, k] of steps) {
        assert.ok(far[c] <= k, `${far[c]} steps are promised, but ${k} are enough`);
        seen++;
      }
    }
    return find.call(this, from, to, far, options);
  };
  try {
    for (const [a, b, n] of [
      ['cube', 'hollow-sphere', 256],
      ['heart', 'cube', 128],
      ['torus', 'helix', 96],
      ['cube', 'chair', 64],
    ]) {
      const start = preset(a, n);
      solve(start, planner.align(start, preset(b, n)), { mode: 'parallel' });
    }
  } finally {
    Timetable.prototype.find = find;
  }
  say(`${seen} distances in ${searches} searches promise no more steps than there are`);
}

/** The study plans a pair and its way back only once, because for the three planners that keep a table
 * the way back is the same plan backwards: as many ticks and as many steps. Greedy is different. */
function mirrored() {
  let seen = 0;
  for (const [a, b] of [
    ['cube', 'chair'],
    ['heart', 'cube'],
    ['mug', 'hand'],
    ['thin-bridge', 'dome'],
    ['combs', 'cube'],
  ]) {
    const start = preset(a, 48),
      target = planner.align(start, preset(b, 48));
    for (const mode of ['overlap', 'parallel', 'canonical']) {
      const there = solve(start, target, { mode }),
        back = solve(target, start, { mode });
      assert.deepEqual(
        [back.metrics.ticks, back.metrics.moduleSteps],
        [there.metrics.ticks, there.metrics.moduleSteps],
        `${a}, ${b}, ${mode}`,
      );
      seen++;
    }
  }
  say(`${seen} ways back are as long as the way there`);
}

/** Input that makes no sense stops at once, and equal input gives an equal plan. */
function input() {
  const row = [
      [0, 0, 0],
      [1, 0, 0],
      [2, 0, 0],
    ],
    job = (start, target, options = {}) => planner.plan({ start, target, options });
  assert.throws(() => job(row, row.slice(1)), /3 modules/);
  assert.throws(() => job(row, [...row.slice(1), [9, 0, 0]]), /one piece/);
  assert.throws(() => job(row, [...row.slice(1), [1, 0, 0]]), /twice/);
  assert.throws(() => job(row, [...row.slice(1), [2, 0.5, 0]]), /whole numbers/);
  assert.throws(() => job(row, [...row.slice(1), [2, 0, -1]]), /below the floor/);
  assert.throws(() => job(row, row, { mode: 'magic' }), /no planner/);
  const same = solve(row, row.toReversed(), { mode: 'parallel' });
  assert.deepEqual([same.ok, same.ticks, same.metrics.overlapKept], [true, 0, 3]);
  const first = preset('cube', 40),
    last = planner.align(first, preset('mug', 40)),
    strip = ({ moves, metrics }) => JSON.stringify({ moves, metrics });
  for (const mode of Object.keys(planner.modes))
    assert.equal(strip(job(first, last, { mode })), strip(job(first, last, { mode })));
  say('wrong input is refused, and plans can be repeated exactly');
}

if (require.main === module) {
  const only = process.argv[2],
    groups = {
      lattice,
      ticks,
      input,
      shapes,
      hard,
      lockedBodies,
      pairs,
      memory,
      distances,
      mirrored,
      chain,
      balance,
    };
  if (!only) {
    require('./audit-cases').run();
    require(path.join(__dirname, 'shapes.js')).run();
  }
  for (const [name, group] of Object.entries(groups)) if (!only || only === name) group();
}
module.exports = {
  lattice,
  ticks,
  input,
  shapes,
  hard,
  lockedBodies,
  pairs,
  memory,
  distances,
  mirrored,
  chain,
  balance,
};
