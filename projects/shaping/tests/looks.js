/* Tests of what the pages show beside the moves: the load on every module, natural colors, plans that match
 * colors, saved files and videos. Slow and simple programs written here compare with the fast ones.
 *
 * node tests/looks.js            everything
 * node tests/looks.js colors     one group */
'use strict';
const assert = require('node:assert/strict'),
  { loads, carry, PULL, SHIFT, BEND, TWIST, FLOOR, SIDE, EDGE } = require('../src/loads'),
  { dye, paintPicture, paintMesh, rules, NAMES } = require('../src/hues'),
  { presets, library, makeShape, maskFromImage, parseMesh } = require('../src/shapes'),
  { plan, half, settle, align } = require('../src/planner'),
  { audit } = require('./audit'),
  { dice } = require('../research/bodies');

const { abs, max, min, hypot, round } = Math,
  /** @param {number} a @param {number} b */
  close = (a, b, what, most = 1e-6) =>
    assert(abs(a - b) <= most * max(1, abs(b)), `${what}: ${a} instead of ${b}`),
  column = (n) => Array.from({ length: n }, (_, z) => [0, 0, z]);

/* The load */
/** Solves a system of linear equations with pivots. */
function gauss(a, b) {
  const n = b.length;
  for (let k = 0; k < n; k++) {
    let best = k;
    for (let i = k + 1; i < n; i++) if (abs(a[i][k]) > abs(a[best][k])) best = i;
    [a[k], a[best]] = [a[best], a[k]];
    [b[k], b[best]] = [b[best], b[k]];
    for (let i = k + 1; i < n; i++) {
      const f = a[i][k] / a[k][k];
      if (!f) continue;
      for (let j = k; j < n; j++) a[i][j] -= f * a[k][j];
      b[i] -= f * b[k];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let j = i + 1; j < n; j++) b[i] -= a[i][j] * b[j];
    b[i] /= a[i][i];
  }
  return b;
}
const minusOf = (a, b) => a.map((v, k) => v - b[k]);
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
/**
 * How strongly the magnet in the middle of a face has to pull, found by trying. The faces press on each other
 * somewhere in the square, and never pull. Four corners are enough for that: any pressure on a square is a mixture
 * of theirs. Corner (p, q) gets (1 + 2 p a / c) (1 + 2 q b / c) quarters of the whole pressure c.
 */
function hold(force, [a, b]) {
  const fits = (magnet) => {
    const c = magnet - force;
    if (c < 0) return false;
    if (!c) return a < 1e-12 && b < 1e-12;
    return [-1, 1].every(
      (p) =>
        [-1, 1].every((q) => (1 + (2 * p * a) / c) * (1 + (2 * q * b) / c) >= 0) &&
        1 + (2 * p * a) / c >= 0 &&
        1 + (2 * p * b) / c >= 0,
    );
  };
  let [low, high] = [0, abs(force) + 2 * (a + b) + 1];
  if (fits(low)) return 0;
  for (let k = 0; k < 60; k++) {
    const middle = (low + high) / 2;
    if (fits(middle)) high = middle;
    else low = middle;
  }
  return high;
}
/**
 * Friction that is enough for a foot whose corners get these forces. The pressure is spread evenly over a rectangle
 * around the point on which it acts. A part of the friction holds the push, and the rest the turn around that point.
 */
function rub(corners) {
  const sum = (f) => corners.reduce((s, c) => s + f(c), 0),
    press = sum((c) => c.up);
  if (!(press > 0)) return 0;
  const [x, y] = [0, 1].map((k) => sum((c) => c.up * c.at[k]) / press),
    turn = abs(sum((c) => (c.at[0] - x) * c.side[1] - (c.at[1] - y) * c.side[0])),
    [a, b] = [x, y].map((v) => 0.5 - abs(v));
  let mean = 0;
  // The middle of every tile of a fine grid
  for (let i = 0; i < 200; i++)
    for (let j = 0; j < 200; j++)
      mean += hypot((a * (i + 0.5)) / 100 - a, (b * (j + 0.5)) / 100 - b) / 40000;
  return (
    (hypot(...[0, 1].map((k) => sum((c) => c.side[k]))) + (turn > 1e-9 ? turn / mean : 0)) / press
  );
}
/**
 * The same model, written down as springs between points of rigid cubes and solved with a full matrix. The
 * floor corners that press are found by trying: whoever pulls lets go, whoever sinks in presses again.
 * @param {number[][]} cells
 * @param {{ i: number, at: number[], weight: number }[]} [extra] weights at other cells that rigid arms of modules carry
 * @param {boolean} [ice] nothing holds the feet to the side
 */
function dense(cells, extra = [], ice = false) {
  const n = cells.length,
    unit = [0, 1, 2].map((k) => [0, 1, 2].map((i) => +(i === k))),
    /** How far a point of cube i goes along d, for each of its six unknowns. */
    slide = (i, arm, d) => [i, [...d, ...cross(arm, d)]],
    spin = (i, d) => [i, [0, 0, 0, ...d]],
    minus = ([i, w]) => [i, w.map((x) => -x)],
    springs = [],
    joints = [],
    ground = min(...cells.map((c) => c[2]));
  cells.forEach((c, i) =>
    cells.forEach((d, j) => {
      const a = [0, 1, 2].find(
        (k) => d[k] - c[k] === 1 && [0, 1, 2].every((m) => m === k || c[m] === d[m]),
      );
      if (a === undefined) return;
      const half = unit[a].map((x) => x / 2),
        back = half.map((x) => -x),
        own = [];
      for (let k = 0; k < 3; k++) {
        own.push({
          k: k === a ? PULL : SHIFT,
          w: [slide(j, back, unit[k]), minus(slide(i, half, unit[k]))],
        });
        own.push({ k: k === a ? TWIST : BEND, w: [spin(j, unit[k]), minus(spin(i, unit[k]))] });
      }
      joints.push({ i, j, a, own });
      springs.push(...own);
    }),
  );
  const feet = cells.flatMap((c, i) =>
      c[2] > ground
        ? []
        : [
            {
              i,
              corners: [-0.5, 0.5].flatMap((x) =>
                [-0.5, 0.5].map((y) => ({
                  k: FLOOR / 4,
                  on: true,
                  at: [x, y],
                  w: [slide(i, [x, y, -0.5], unit[2])],
                  sides: [0, 1].map((d) => ({ k: SIDE, w: [slide(i, [x, y, -0.5], unit[d])] })),
                })),
              ),
            },
          ],
    ),
    stretch = ({ w }, x) =>
      w.reduce((s, [i, row]) => s + row.reduce((t, v, k) => t + v * x[6 * i + k], 0), 0);
  for (let round = 0; round < 40; round++) {
    const a = Array.from({ length: 6 * n }, () => new Float64Array(6 * n)),
      b = Array.from({ length: 6 * n }, (_, k) => (k % 6 === 2 ? -1 : 0)),
      all = [
        ...springs,
        ...feet.flatMap((f) =>
          f.corners.flatMap((c) => (c.on ? [c, ...(ice ? [] : c.sides)] : [])),
        ),
        // On ice the robot could glide and turn as a whole. A hand at the first cube stops that, and feels nothing.
        ...(ice
          ? [slide(0, [0, 0, 0], unit[0]), slide(0, [0, 0, 0], unit[1]), spin(0, unit[2])]
          : []
        ).map((w) => ({ k: 1, w: [w] })),
      ];
    // Every weight that hangs on a module pulls at its own place.
    for (const { i, at, weight } of extra) {
      const [, row] = slide(i, minusOf(at, cells[i]), unit[2]);
      row.forEach((v, k) => (b[6 * i + k] -= weight * v));
    }
    for (const { k, w } of all)
      for (const [i, u] of w)
        for (const [j, v] of w)
          for (let p = 0; p < 6; p++)
            for (let q = 0; q < 6; q++) a[6 * i + p][6 * j + q] += k * u[p] * v[q];
    const x = gauss(a, b);
    let same = true;
    for (const { corners } of feet)
      for (const c of corners) {
        const on = stretch(c, x) < (c.on ? 1e-9 : -1e-9);
        if (on !== c.on) [c.on, same] = [on, false];
      }
    if (!same) continue;
    const at = new Map(),
      stress = new Float64Array(n);
    for (const { i, j, a: axis, own } of joints) {
      const value = own.map((s) => s.k * stretch(s, x)),
        force = value[2 * axis],
        bends = [0, 1, 2].filter((k) => k !== axis).map((k) => abs(value[2 * k + 1])),
        turn = bends[0] + bends[1],
        need = hold(force, bends),
        across = hypot(...[0, 1, 2].map((k) => (k === axis ? 0 : value[2 * k])));
      at.set(i + ' ' + j, { force, turn, across, need });
      for (const m of [i, j]) stress[m] = max(stress[m], abs(force) + EDGE * turn);
    }
    for (const { i, corners } of feet) {
      const up = corners.map((c) => (c.on ? -c.k * stretch(c, x) : 0)),
        force = up.reduce((s, v) => s + v, 0),
        // The corners are listed as (-, -), (-, +), (+, -), (+, +).
        mx = abs(up[1] + up[3] - up[0] - up[2]) / 2,
        my = abs(up[2] + up[3] - up[0] - up[1]) / 2;
      stress[i] = max(stress[i], force + EDGE * (mx + my));
    }
    const grip = max(
      ...feet.map(({ corners }) =>
        ice
          ? 0
          : rub(
              corners.map((c) => ({
                at: c.at,
                up: c.on ? -c.k * stretch(c, x) : 0,
                side: c.sides.map((s) => (c.on ? s.k * stretch(s, x) : 0)),
              })),
            ),
      ),
    );
    return { at, stress, grip };
  }
  return null;
}
function load() {
  // A column: every coupling carries all that is above it, and nothing bends.
  const tower = loads(column(10)),
    [mast] = tower.robots;
  for (const { i, j, force, turn, across } of mast.joints) {
    close(force, -(9 - min(i, j)), 'a coupling of the column');
    close(turn + across, 0, 'bending of the column');
  }
  close(mast.floor, 10, 'the floor under the column');
  close(tower.most, 10, 'the stress of the column');
  assert(tower.pull < 1e-6);
  // A beam that sticks out of a heavy block: shear and bending as in every textbook.
  const block = [];
  for (let x = -6; x < 0; x++)
    for (let y = -2; y <= 2; y++) for (let z = 0; z < 5; z++) block.push([x, y, z]);
  const beam = Array.from({ length: 6 }, (_, x) => [x, 0, 4]),
    { robots } = loads([...block, ...beam]);
  let seen = 0;
  for (const { i, j, across, turn, force } of robots[0].joints) {
    const x = max(robots[0].ids[i], robots[0].ids[j]) - block.length;
    if (x < 0) continue;
    // Couplings between x - 1 and x carry the 6 - x modules behind them.
    const behind = 6 - x;
    close(across, behind, 'shear of the beam', 1e-5);
    close(turn, behind ** 2 / 2, 'bending of the beam', 1e-5);
    close(force, 0, 'pull of the beam', 1e-4);
    seen++;
  }
  assert.equal(seen, 6);
  // Random bodies against a full matrix that is built in another way
  let compared = 0,
    joints = 0,
    rubbed = 0,
    slid = 0,
    carried = 0;
  for (let seed = 1; compared < 40; seed++) {
    const random = dice(seed),
      cells = [[0, 0, 0]],
      has = new Set(['0,0,0']);
    while (cells.length < 4 + (seed % 21)) {
      const [x, y, z] = cells[Math.floor(random() * cells.length)],
        k = Math.floor(random() * 6),
        next = [x, y, z];
      next[k >> 1] += k & 1 ? 1 : -1;
      if (next[2] < 0 || has.has(next.join())) continue;
      has.add(next.join());
      cells.push(next);
    }
    const fast = loads(cells),
      [robot] = fast.robots;
    assert.equal(fast.robots.length, 1);
    close(robot.floor, cells.length, 'the floor carries everything');
    if (robot.glued) {
      assert(robot.margin < 1e-6);
      continue;
    }
    const slow = dense(cells);
    assert(slow, 'the slow program found no answer');
    for (const { i, j, force, across, turn, need } of robot.joints) {
      const [a, b] = [robot.ids[i], robot.ids[j]],
        other = slow.at.get(a + ' ' + b) ?? slow.at.get(b + ' ' + a);
      close(force, other.force, 'force', 1e-5);
      close(across, other.across, 'shear', 1e-5);
      close(turn, other.turn, 'bending', 1e-5);
      close(need, other.need, 'the magnet that is needed', 1e-4);
      joints++;
    }
    fast.stress.forEach((s, i) => close(s, slow.stress[i], 'stress', 1e-5));
    close(robot.grip, slow.grip, 'the friction that is needed', 1e-3);
    if (robot.grip > 0.01) rubbed++;
    // The same on ice
    const smooth = loads(cells, null, null, { ice: true }),
      other = dense(cells, [], true);
    assert(other, 'the slow program found no answer on ice');
    smooth.stress.forEach((s, i) => close(s, other.stress[i], 'stress on ice', 1e-5));
    close(smooth.robots[0].grip, 0, 'friction on ice', 1e-5);
    if (abs(smooth.most - fast.most) > 0.01) slid++;
    // Somebody who moves hangs at the side of a module or stands on it. The weight acts where that one is.
    const hung = cells[Math.floor(random() * cells.length)].slice();
    hung[Math.floor(random() * 3)] += random() < 0.5 ? 1 : -1;
    if (hung[2] >= 0 && !has.has(hung.join())) {
      const { weights, arms } = carry(cells, [{ at: hung, to: hung }]),
        more = loads(cells, weights, arms),
        holders = cells.flatMap((c, i) => (hypot(...minusOf(c, hung)) === 1 ? [i] : []));
      if (!more.robots[0].glued) {
        const other = dense(
          cells,
          holders.map((i) => ({ i, at: hung, weight: 1 / holders.length })),
        );
        assert(other, 'the slow program found no answer');
        more.stress.forEach((s, i) => close(s, other.stress[i], 'stress with a mover', 1e-5));
        close(more.robots[0].grip, other.grip, 'friction with a mover', 1e-3);
        carried++;
      }
    }
    compared++;
  }
  assert(
    rubbed > 15 && carried > 15 && slid > 9,
    `${rubbed} with friction, ${carried} with a mover, ${slid} with other loads on ice`,
  );
  // Shapes in which it is hard to say which corners of the feet press on the floor. The floor has to carry
  // everything, and no foot pulls.
  for (const [id, n, hollow] of [
    ['mug', 256, false],
    ['helix', 256, false],
    ['lamp', 1024, true],
    ['chair', 64, false],
  ]) {
    const { cells } = makeShape({ type: 'preset', id }, n, { ground: true, hollow }),
      [robot] = loads(cells).robots;
    close(robot.floor, n, 'the floor under the ' + id, 1e-4);
    assert(robot.rest < 1e-8 && robot.rounds < 60, id + ' does not come to rest');
  }
  // Who hangs over too far would tip, and two robots do not know of each other.
  const crane = [...column(4), ...[1, 2, 3].map((x) => [x, 0, 3])];
  assert(loads(crane).robots[0].glued);
  assert(
    !loads([...crane, [-1, 0, 0], [-2, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0]]).robots[0].glued,
  );
  const pair = loads([...column(3), ...column(5).map(([x, y, z]) => [x + 4, y, z])]);
  assert.equal(pair.robots.length, 2);
  close(pair.most, 5, 'the higher one');
  close(pair.stress[0], 3, 'the lower one');
  // Weights: a module that carries a moving neighbor
  close(loads(column(3), [1, 1, 2]).most, 4, 'more weight on top');
  assert.deepEqual([loads(column(2), [0, 0]).most, loads(column(2), [0, 0]).pull], [0, 0]);
  for (const wrong of [[1, NaN], [1, -1], [1], [1, Infinity]])
    assert.throws(() => loads(column(2), wrong), /weight/);
  // A module at the side of a column bends it and pulls it to its side: the center of all three lies at x = 1/3.
  const hanging = carry(column(2), [{ at: [1, 0, 1], to: [1, 0, 0] }]),
    [bent] = loads(column(2), hanging.weights, hanging.arms).robots;
  close(bent.margin, 1 / 2 - 1 / 3, 'balance with a module at the side');
  close(bent.joints[0].turn, 1, 'bending by a module at the side');
  close(bent.joints[0].force, -2, 'weight of a module at the side');
  assert.equal(hanging.pull, 1);
  assert.equal(carry(column(2), [{ at: [0, 0, 2], to: [1, 0, 2] }]).pull, 0);
  // Two modules that move far out pull this one over, and so they do if they rest there.
  const hook = [...column(5), [1, 0, 4], [1, 0, 3]],
    far = [
      [2, 0, 4],
      [2, 0, 3],
    ],
    pulled = carry(
      hook,
      far.map((at) => ({ at, to: at })),
    );
  close(
    loads(hook, pulled.weights, pulled.arms).robots[0].margin,
    loads([...hook, ...far]).robots[0].margin,
    'balance of a hook',
  );
  // A mast with two arms that stand square to each other, three modules long: 9 weights press on the coupling below
  // the third module, and each arm bends it with 1 + 2 + 3. So a magnet of 2 * 6 - 9 is enough.
  const mast2 = [
      ...column(8),
      ...[1, 2, 3].flatMap((k) => [
        [k, 0, 7],
        [0, k, 7],
      ]),
    ],
    held = loads(mast2).robots[0].joints;
  for (const { i, j, need } of held)
    if (max(i, j) < 8) close(need, max(0, 12 - (14 - max(i, j))), 'the mast with two arms', 1e-5);
  // The same robot far away, and one that is as long as a robot can be
  const away = (d) => loads(mast2.map(([x, y, z]) => [x + d, y - d, z])).most;
  for (const d of [-8000, -2048, 2047, 4000, 8000])
    close(away(d), away(0), 'a robot at ' + d, 1e-5);
  const began = performance.now();
  close(
    loads(Array.from({ length: 2048 }, (_, x) => [x, 0, 0])).most,
    1,
    'a line on the floor',
    1e-5,
  );
  assert(performance.now() - began < 20000, 'a long line takes too long');
  // While modules move, those that rest carry them. No weight may get lost, also not in the middle of a turn.
  const start = makeShape({ type: 'preset', id: 'cube' }, 64).cells,
    way = plan({
      start,
      target: align(start, makeShape({ type: 'preset', id: 'chair' }, 64).cells),
    }),
    now = start.slice();
  let turns = 0;
  for (let t = 0; t < way.ticks; t++) {
    const moving = way.moves.flatMap(({ id, t: from, from: a, via, to }) => {
      if (from === t) return [{ id, at: a, to: via ?? to }];
      return via && from === t - 1 ? [{ id, at: via, to }] : [];
    });
    turns += moving.filter(({ id }) =>
      way.moves.some((m) => m.id === id && m.t === t - 1 && m.via),
    ).length;
    const busy = new Set(moving.map(({ id }) => id)),
      rest = now.filter((_, id) => !busy.has(id)),
      { weights, arms } = carry(rest, moving);
    close(
      weights.reduce((a, b) => a + b, 0),
      64,
      'the weight of all modules in tick ' + t,
    );
    // And it acts where the modules are.
    for (const k of [0, 1])
      close(
        rest.reduce((s, c, i) => s + weights[i] * (c[k] + arms[2 * i + k]), 0),
        [...rest, ...moving.map(({ at }) => at)].reduce((s, c) => s + c[k], 0),
        'the center of mass in tick ' + t,
      );
    // Whoever holds more than itself touches one of the moving ones, at least with an edge.
    weights.forEach((w, i) =>
      assert(w === 1 || moving.some(({ at }) => hypot(...at.map((v, k) => v - rest[i][k])) < 1.5)),
    );
    for (const { id, to, via, t: from } of way.moves) if (from + (via ? 1 : 0) === t) now[id] = to;
  }
  assert(turns > 20);
  return `40 random bodies with ${joints} couplings agree with a full matrix, a column and a beam with the textbook`;
}

/* Colors */
const image = (width, height, paint) => {
  const data = new Uint8ClampedArray(4 * width * height);
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, i += 4) data.set(paint(x, y) ?? [255, 255, 255, 0], i);
  return { width, height, data };
};
const nearly = (rgb, i, want, most = 24) =>
  assert(
    want.every((v, k) => abs(rgb[3 * i + k] - v) <= most),
    `${Array.from(rgb.subarray(3 * i, 3 * i + 3))} is not ${want}`,
  );
function colors() {
  let bright = 0;
  const gray = ['cube', 'slab', 'sphere', 'cylinder', 'hollow-cube', 'hollow-sphere'];
  for (const { id } of [...presets, ...library]) {
    const { cells } = makeShape({ type: 'preset', id }, 128, { metrics: false }),
      hues = dye({ type: 'preset', id }, cells);
    if (gray.includes(id)) {
      assert.equal(hues, null, id);
      continue;
    }
    assert(hues && hues.length === 3 * cells.length, id + ' has no colors');
    // The colors belong to places in the shape, wherever it stands.
    const moved = dye(
      { type: 'preset', id },
      cells.map(([x, y, z]) => [x + 7, y - 5, z]),
    );
    assert.deepEqual(moved, hues, id);
    bright++;
  }
  for (const { id } of presets) assert(rules[id] || gray.includes(id), id + ' has no rule');
  assert(Object.keys(rules).every((id) => presets.some((p) => p.id === id)));
  /** How many modules of a shape have a color, and where they are from left to right and from the floor to the top. */
  const share = (id, name, n) => {
    const { cells } = makeShape({ type: 'preset', id }, n, { metrics: false }),
      list = dye({ type: 'preset', id }, cells),
      [r, g, b] = [16, 8, 0].map((k) => (parseInt(NAMES[name], 16) >> k) & 255),
      found = cells.filter(
        (_, i) => list[3 * i] === r && list[3 * i + 1] === g && list[3 * i + 2] === b,
      ),
      place = (k) => {
        const all = cells.map((c) => c[k]),
          [low, high] = [min(...all), max(...all) + 1];
        return found.map((c) => (c[k] + 0.5 - low) / (high - low));
      };
    return { count: found.length, x: place(0), z: place(2) };
  };
  for (const n of [32, 64, 128, 256, 512, 1024]) {
    assert(share('penguin', 'white', n).count > 0.05 * n, 'a black penguin with ' + n);
    assert(share('laptop', 'dark', n).count > 0.1 * n, 'a laptop without a screen with ' + n);
    // The whale swims to the right. Below its head it is bright.
    const { x } = share('whale', 'ice', n);
    assert(x.reduce((a, b) => a + b, 0) / x.length > 0.5, 'a whale turned around with ' + n);
    assert(
      share('boat', 'brick', n).z.every((z) => z < 0.4),
      'a boat with a red sail with ' + n,
    );
    assert.equal(share('sandwich', 'tan', n).count, n);
  }
  // A heart is red, and a tree is green above its trunk.
  const heart = makeShape({ type: 'preset', id: 'heart' }, 128).cells,
    red = dye({ type: 'preset', id: 'heart' }, heart);
  heart.forEach((_, i) => assert(red[3 * i] > 2 * red[3 * i + 1]));
  // A flag in three colors stays one, at any size
  const flag = image(
      90,
      60,
      (x, y) =>
        [
          [200, 30, 40, 255],
          [240, 240, 240, 255],
          [30, 60, 170, 255],
        ][Math.floor(y / 20)],
    ),
    mask = { width: 90, height: 60, data: new Uint8Array(5400).fill(1) },
    paint = paintPicture(flag, mask);
  assert(paint && paint.size[1] === 1);
  for (const n of [54, 216, 600]) {
    const spec = { type: 'mask', mask, how: 'extrude', paint },
      { cells } = makeShape(spec, n),
      hues = dye(spec, cells),
      high = max(...cells.map((c) => c[2])) + 1;
    cells.forEach(([, , z], i) => {
      const at = (z + 0.5) / high;
      // Close to a border both colors are fine.
      if (abs(at * 3 - round(at * 3)) * high < 3) return;
      nearly(hues, i, at < 1 / 3 ? [30, 60, 170] : at < 2 / 3 ? [240, 240, 240] : [200, 30, 40]);
    });
  }
  // Ink on paper has no colors worth keeping.
  const ink = image(40, 40, () => [20, 20, 20, 255]);
  assert.equal(
    paintPicture(ink, { width: 40, height: 40, data: new Uint8Array(1600).fill(1) }),
    null,
  );
  assert.equal(paintPicture(ink, { width: 40, height: 40, data: new Uint8Array(1600) }), null);
  assert(maskFromImage(flag));
  // Swapped, a picture shows everything else. That works for icons on a clear ground too.
  const sum = (m) => m.data.reduce((a, b) => a + b, 0);
  for (const [what, picture] of Object.entries({
    icon: image(30, 30, (x, y) => (hypot(x - 15, y - 15) < 9 ? [10, 90, 200, 255] : null)),
    shades: image(30, 30, (x, y) => (hypot(x - 15, y - 15) < 9 ? [x * 8, 90, 200, 255] : null)),
    paper: image(30, 30, (x, y) =>
      hypot(x - 15, y - 15) < 9 ? [10, 10, 10, 255] : [250, 250, 250, 255],
    ),
  }))
    for (const threshold of [null, 100]) {
      const one = maskFromImage(picture, { threshold }),
        other = maskFromImage(picture, { threshold, swap: true });
      assert(sum(one) && sum(other), what + ' is gone');
      assert(
        one.data.every((v, i) => !(v && other.data[i])),
        what + ' is on both sides',
      );
      if (!threshold) assert.equal(sum(one) + sum(other), 900, what);
    }
  return `${bright} shapes have natural colors, and pictures keep theirs`;
}

/** A box as an .obj text with quads. Its corners begin at number `first`, and the side `open` is missing. */
function obj([x, y, z], [w, d, h], first, open, extra = () => '') {
  const corner = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [
      x + (k & 1) * w,
      y + ((k >> 1) & 1) * d,
      z + (k >> 2) * h,
    ]),
    sides = [
      [0, 2, 3, 1],
      [4, 5, 7, 6],
      [0, 1, 5, 4],
      [2, 6, 7, 3],
      [0, 4, 6, 2],
      [1, 3, 7, 5],
    ];
  return [
    ...corner.map((c) => `v ${c.join(' ')}${extra(c)}`),
    ...sides.filter((_, k) => k !== open).map((s) => 'f ' + s.map((k) => k + first).join(' ')),
  ].join('\n');
}
const encode = (text) => new TextEncoder().encode(text).buffer;
function models() {
  const mtl = 'newmtl Red\nKd 0.8 0.1 0.1\nnewmtl Blue Sky\nKd 0.1 0.2 0.9\nmap_Kd none.png\n',
    text = `mtllib a.mtl\nusemtl Red\n${obj([0, 0, 0], [4, 4, 2], 1, 1)}\nusemtl Blue Sky\n${obj([0, 0, 2], [4, 4, 2], 9, 0)}\n`,
    build = (spec, n = 64) => {
      const { cells } = makeShape(spec, n);
      return { cells, hues: dye(spec, cells) };
    },
    /** The lower half is red, the upper one blue. */
    check = ({ cells, hues }, up = 2) => {
      const [low, high] = [min, max].map((f) => f(...cells.map((c) => c[up])));
      cells.forEach((c, i) =>
        nearly(hues, i, c[up] < (low + high) / 2 ? [204, 26, 26] : [26, 51, 230], 60),
      );
    };
  const mesh = parseMesh('a.obj', encode(text), { materials: [mtl] }),
    paint = paintMesh(mesh.triangles, mesh.colors, 'z');
  check(build({ type: 'mesh', triangles: mesh.triangles, up: 'z', paint }));
  // In every field, the color with the most surface wins, however many triangles it is made of. This drawing of a
  // red and a blue corner in the same field has a green line below, so that a field is one wide.
  const corner = (at, long) => [at, [at[0] + long, 0, at[2]], [at[0], 0, at[2] + long]].flat(),
    ground = [0, 0, 0, 28, 0, 0, 0, 0, 0.01],
    winner = (red, blue, parts) => {
      const lots = Array.from({ length: parts }, (_, i) =>
          corner([10.02 + 0.05 * i, 0, 10.02], Math.sqrt((2 * blue) / parts)),
        ),
        { size, data } = paintMesh(
          [ground, corner([10, 0, 10], Math.sqrt(2 * red)), ...lots].flat(),
          (t) => [0x00ff00, 0xff0000][t] ?? 0x0000ff,
        );
      assert.equal(size[0], 28);
      return data[10 + size[0] * size[1] * 10];
    };
  for (const parts of [1, 2, 5, 9])
    for (const [red, blue] of [
      [0.4, 0.3],
      [0.3, 0.4],
    ])
      assert.equal(winner(red, blue, parts), red > blue ? 0xff0000 : 0x0000ff, `${parts} parts`);
  // Without the library there are no colors, and the shape is the same.
  const bare = parseMesh('a.obj', encode(text));
  assert(!bare.colors || !paintMesh(bare.triangles, bare.colors));
  assert.deepEqual(bare.triangles, mesh.triangles);
  // Pictures whose names have spaces, behind options, and remarks at the end of a line
  const options = ['', '-s 1 1 1 ', '-o 0.5 -clamp on ', '-blendu off -mm 0 1 -t 0 0 '];
  for (const option of options) {
    const look = { width: 1, height: 1, data: Uint8ClampedArray.from([26, 51, 230, 255]) },
      { colors: at } = parseMesh(
        's.obj',
        encode(
          'usemtl a\nv 0 0 0 # one\nv 1 0 0\nv 0 1 0 #two\nv 0 0 1\nvt 0 0\nf 1/1 3/1 2/1 # front\nf 1/1 2/1 4/1\nf 2/1 3/1 4/1\nf 1/1 4/1 3/1',
        ),
        {
          materials: ['newmtl a\nmap_Kd ' + option + 'my blue wall.png'],
          textures: { 'my blue wall.png': look },
        },
      );
    assert(at?.(0, 0.3, 0.3) === 0x1a33e6, 'the picture is missing with ' + option);
  }
  // Colors at the corners, with and without a fourth number for how solid they are
  const solid = parseMesh(
    't.obj',
    encode(obj([0, 0, 0], [1, 1, 1], 1, -1, () => ' 0.8 0.1 0.1 1.0')),
  );
  assert(solid.colors?.(0, 0.3, 0.3) === 0xcc1a1a, 'corners with four numbers have no color');
  const tinted = (rgb) => () => ' ' + rgb.join(' '),
    dots = `${obj([0, 0, 0], [4, 4, 2], 1, 1, tinted([0.8, 0.1, 0.1]))}\n${obj([0, 0, 2], [4, 4, 2], 9, 0, tinted([0.1, 0.2, 0.9]))}\n`,
    spotted = parseMesh('b.obj', encode(dots));
  check(
    build({
      type: 'mesh',
      triangles: spotted.triangles,
      up: 'z',
      paint: paintMesh(spotted.triangles, spotted.colors, 'z'),
    }),
  );
  // The model lies on its side, as in many programs: y is up.
  const flat = `usemtl Red\n${obj([0, 0, 0], [4, 2, 4], 1, 3)}\nusemtl Blue Sky\n${obj([0, 2, 0], [4, 2, 4], 9, 2)}\n`,
    lying = parseMesh('c.obj', encode(flat), { materials: [mtl] });
  check(
    build({
      type: 'mesh',
      triangles: lying.triangles,
      up: 'y',
      paint: paintMesh(lying.triangles, lying.colors, 'y'),
    }),
  );
  // A picture on a wall: its left half is red, its right half is blue.
  const wall =
      'mtllib w.mtl\nusemtl Wall\nv 0 0 0\nv 8 0 0\nv 8 0 4\nv 0 0 4\nv 0 1 0\nv 8 1 0\nv 8 1 4\nv 0 1 4\n' +
      'vt 0 0\nvt 1 0\nvt 1 1\nvt 0 1\n' +
      'f 1/1 2/2 3/3 4/4\nf 5/1 6/2 7/3 8/4\nf 1/1 2/2 6/2 5/1\nf 4/4 3/3 7/3 8/4\nf 1/1 4/4 8/4 5/1\nf 2/2 3/3 7/3 6/2\n',
    texture = image(64, 32, (x) => (x < 32 ? [204, 26, 26, 255] : [26, 51, 230, 255])),
    papered = parseMesh('w.obj', encode(wall), {
      materials: ['newmtl Wall\nKd 1 1 1\nmap_Kd textures\\wall.png\n'],
      textures: { 'wall.png': texture },
    });
  check(
    build(
      {
        type: 'mesh',
        triangles: papered.triangles,
        up: 'z',
        paint: paintMesh(papered.triangles, papered.colors, 'z'),
      },
      32,
    ),
    0,
  );
  return 'materials, corner colors and pictures on 3D models arrive on the right modules';
}

/* Plans that match colors */
function match() {
  const pairs = [
    ['rocket', 'mushroom'],
    ['cat', 'fish'],
    ['house', 'car'],
    ['tree', 'cactus'],
    ['tree', 'flower'],
  ];
  let better = 0,
    all = [0, 0];
  for (const n of [64, 200])
    for (const [a, b] of pairs) {
      const [from, to] = [a, b].map((id) => ({ type: 'preset', id })),
        start = makeShape(from, n).cells,
        target = align(start, makeShape(to, n).cells),
        paint = { own: dye(from, start), want: dye(to, target) },
        at = new Map(target.map((c, i) => [c.join(), i])),
        count = (p) =>
          settle(p).reduce((sum, c, i) => {
            const j = at.get(c.join());
            return (
              sum +
              (hypot(...[0, 1, 2].map((k) => paint.own[3 * i + k] - paint.want[3 * j + k])) < 60)
            );
          }, 0),
        plans = [null, paint].map((x) => plan({ start, target, paint: x }));
      for (const p of plans) assert(p.ok && audit(p));
      const [before, after] = plans.map(count);
      all = [all[0] + before / n, all[1] + after / n];
      better += after > before;
      assert(after >= before - 0.05 * n, `${a} to ${b} lost colors`);
      // Two workers that share the work find the same plan.
      const halves = [false, true].map((back) => half({ start, target, paint }, back));
      const shared = plan({ start, target, paint }, () => {}, { halves });
      assert.deepEqual(shared.moves, plans[1].moves);
      // The time tells how long both of them took.
      assert(
        shared.info.planMs >= max(...halves.map((x) => x.ms)),
        'the time of the workers is missing',
      );
    }
  assert(better >= 4 && all[1] > all[0], `only ${better} plans got better`);
  return `more modules keep their color in ${better} of 10 plans, ${round(10 * all[0])}% before and ${round(10 * all[1])}% after`;
}

/* Files */
async function files() {
  const { pack, unpack } = await import('../src/saved.js'),
    paint = { size: [2, 1, 2], data: Int32Array.from([0xff0000, -1, 0x00ff00, 0x0000ff]) },
    spec = {
      type: 'mask',
      mask: { width: 2, height: 2, data: new Uint8Array([1, 1, 1, 1]) },
      how: 'extrude',
      name: 'x',
      paint,
    },
    shape = makeShape(spec, 16),
    wish = { key: 'own 1', name: 'Mine', spec },
    cube = { key: 'cube', name: 'Cube', spec: { type: 'preset', id: 'cube' } },
    start = makeShape(cube.spec, 16).cells,
    made = plan({ start, target: align(start, shape.cells) }),
    session = pack({
      options: { n: 16, mode: 'parallel', hollow: false, support: false, match: true },
      stages: [{ from: cube, to: wish, shape, identity: null, plan: made }],
    }),
    known = { modes: { parallel: '' }, presets: ['cube'], least: 16, most: 2048 },
    again = unpack(JSON.stringify(session), known);
  assert.equal(again.options.match, true);
  assert.deepEqual(again.stages[0].to.spec.paint, paint);
  for (const spoil of [
    (p) => p.data.pop(),
    (p) => (p.size = [2, 2]),
    (p) => (p.data[0] = 2 ** 24),
    (p) => (p.data[0] = 'red'),
    (p) => (p.size = [2000, 1, 2]),
  ]) {
    const copy = JSON.parse(JSON.stringify(session));
    spoil(copy.shapes.find((s) => s.spec.paint).spec.paint);
    assert.throws(() => unpack(JSON.stringify(copy), known), /colors of a shape/);
  }
  // The numbers of a plan are shown, so all of them have to be there.
  for (const spoil of [
    (p) => (p.metrics = {}),
    (p) => (p.metrics = null),
    (p) => delete p.metrics.peakMoving,
    (p) => (p.metrics.lift = '3'),
  ]) {
    const copy = JSON.parse(JSON.stringify(session));
    spoil(copy.changes[0].plan);
    assert.throws(() => unpack(JSON.stringify(copy), known), /A plan in it is damaged/);
  }
  return 'colors survive saving, and damaged files are refused';
}

/* Videos */
async function clips() {
  const { webm, sizeOf, RATE } = await import('../src/video.js'),
    frames = Array.from({ length: 400 }, (_, i) => ({
      time: (1000 * i) / RATE,
      key: i % 75 === 0,
      data: Uint8Array.from({ length: 20 + (i % 7) }, (_, k) => (i + k) & 255),
    })),
    file = new Uint8Array(
      await webm({
        width: 640,
        height: 360,
        codec: 'V_VP9',
        seconds: 400 / RATE,
        frames,
      }).arrayBuffer(),
    ),
    /** Elements between two places: number, where the content begins and where it ends. */
    parse = (from, to) => {
      const list = [];
      for (let at = from; at < to; ) {
        const start = at,
          wide = Math.clz32(file[at]) - 23,
          id = file.subarray(at, at + wide).reduce((x, b) => 256 * x + b, 0);
        at += wide;
        const more = Math.clz32(file[at]) - 23,
          size = file
            .subarray(at + 1, at + more)
            .reduce((x, b) => 256 * x + b, file[at] & (255 >> more));
        at += more;
        list.push({ id, start, from: at, to: at + size });
        at += size;
      }
      assert.equal(list.at(-1).to, to, 'an element ends too late');
      return list;
    },
    number = ({ from, to }) => file.subarray(from, to).reduce((x, b) => 256 * x + b, 0),
    inside = (e) => parse(e.from, e.to),
    pick = (list, id) => list.filter((e) => e.id === id);
  const [head, body, ...rest] = parse(0, file.length);
  assert(head.id === 0x1a45dfa3 && body.id === 0x18538067 && !rest.length);
  const parts = inside(body),
    [info] = pick(parts, 0x1549a966),
    [length] = pick(inside(info), 0x4489);
  close(new DataView(file.buffer).getFloat64(length.from), (1000 * 400) / RATE, 'length');
  const [track] = inside(pick(parts, 0x1654ae6b)[0]),
    [size] = pick(inside(track), 0xe0);
  assert.deepEqual(inside(size).map(number), [640, 360]);
  const clusters = pick(parts, 0x1f43b675),
    times = clusters.map((c) => number(pick(inside(c), 0xe7)[0]));
  // The index points to the clusters.
  const cues = inside(pick(parts, 0x1c53bb6b)[0]).map((c) => {
    const [time, where] = inside(c);
    return [number(time), number(pick(inside(where), 0xf1)[0])];
  });
  assert.deepEqual(
    cues,
    clusters.map((c, i) => [times[i], c.start - body.from]),
  );
  let k = 0;
  clusters.forEach((c, i) => {
    pick(inside(c), 0xa3).forEach((b, first) => {
      const late = new DataView(file.buffer).getInt16(b.from + 1),
        key = file[b.from + 3] === 0x80;
      assert(first || key, 'a cluster begins with a picture that needs another one');
      assert(abs(times[i] + late - frames[k].time) <= 1);
      assert.equal(key, frames[k].key);
      assert.deepEqual(file.slice(b.from + 4, b.to), frames[k++].data);
    });
  });
  assert.equal(k, 400);
  for (const [w, h] of [
    [320, 200],
    [1366, 850],
    [3840, 2160],
    [500, 1900],
  ]) {
    const { width, height } = sizeOf(w, h);
    assert(width % 2 === 0 && height % 2 === 0 && max(width, height) <= 1920);
    assert(width * height <= 1920 * 1080 * 1.01 && abs(width / height / (w / h) - 1) < 0.01);
  }
  return `a video of 400 pictures in ${clusters.length} clusters reads back unchanged`;
}

const groups = { load, colors, models, match, files, clips };
async function main(only) {
  for (const [name, test] of Object.entries(groups))
    if (!only || only === name) console.log('looks · ' + (await test()));
}
main(process.argv[2]);
