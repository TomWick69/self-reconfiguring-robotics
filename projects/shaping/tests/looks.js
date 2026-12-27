/* Tests of what the pages show beside the moves: the load on every module, natural colors, plans that match
 * colors, saved files and videos. Slow and simple programs written here compare with the fast ones.
 *
 * node tests/looks.js            everything
 * node tests/looks.js colors     one group */
'use strict';
const assert = require('node:assert/strict'),
  { loads, PULL, SHIFT, BEND, TWIST, FLOOR, EDGE } = require('../src/loads'),
  { dye, paintPicture, paintMesh, rules } = require('../src/hues'),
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
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
/**
 * The same model, written down as springs between points of rigid cubes and solved with a full matrix. The
 * floor corners that press are found by trying: whoever pulls lets go, whoever sinks in presses again.
 */
function dense(cells) {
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
                  w: [slide(i, [x, y, -0.5], unit[2])],
                })),
              ),
              grip: [
                { k: 2 * SHIFT, w: [slide(i, [0, 0, -0.5], unit[0])] },
                { k: 2 * SHIFT, w: [slide(i, [0, 0, -0.5], unit[1])] },
                { k: 2 * TWIST, w: [spin(i, unit[2])] },
              ],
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
        ...feet.flatMap((f) => [
          ...f.corners.filter((c) => c.on),
          ...(f.corners.some((c) => c.on) ? f.grip : []),
        ]),
      ];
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
        turn = [0, 1, 2].reduce((s, k) => s + (k === axis ? 0 : abs(value[2 * k + 1])), 0),
        across = hypot(...[0, 1, 2].map((k) => (k === axis ? 0 : value[2 * k])));
      at.set(i + ' ' + j, { force, turn, across });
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
    return { at, stress };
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
    joints = 0;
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
    for (const { i, j, force, across, turn } of robot.joints) {
      const [a, b] = [robot.ids[i], robot.ids[j]],
        other = slow.at.get(a + ' ' + b) ?? slow.at.get(b + ' ' + a);
      close(force, other.force, 'force', 1e-5);
      close(across, other.across, 'shear', 1e-5);
      close(turn, other.turn, 'bending', 1e-5);
      joints++;
    }
    fast.stress.forEach((s, i) => close(s, slow.stress[i], 'stress', 1e-5));
    compared++;
  }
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
  // Without the library there are no colors, and the shape is the same.
  const bare = parseMesh('a.obj', encode(text));
  assert(!bare.colors || !paintMesh(bare.triangles, bare.colors));
  assert.deepEqual(bare.triangles, mesh.triangles);
  // Colors at the corners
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
      assert.deepEqual(plan({ start, target, paint }, () => {}, { halves }).moves, plans[1].moves);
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
  return 'colors survive saving, and damaged ones are refused';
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
