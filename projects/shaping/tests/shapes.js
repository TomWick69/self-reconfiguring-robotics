/* Tests of the shapes: exactly n modules, one piece, honest numbers, and files, drawings and words
 * that come out as what they mean. Slow and simple checks written here compare with the fast code.
 *
 * node tests/shapes.js           everything
 * node tests/shapes.js meshes    one group
 * node tests/shapes.js --write   make the files in tests/fixtures again */
'use strict';
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  { presets, library, makeShape, measure, connected, cutCells, voids } = require('../src/shapes'),
  { parseMesh, maskFromImage } = require('../src/shapes'),
  { fromMesh } = require('../src/meshes'),
  { Volume, fineness } = require('../src/pictures'),
  { identifyText, identifyMask, identifyCells, signs } = require('../src/identify'),
  { sketch, outline, subjects, unknown, SAME } = require('../research/sketches'),
  { dice, kinds, egg } = require('../research/bodies'),
  { bodies } = require('../src/bodies');

const { PI, sin, cos, abs, max, min, hypot, round } = Math,
  folder = path.join(__dirname, 'fixtures');
const near = ([x, y, z]) => [
  [x + 1, y, z],
  [x - 1, y, z],
  [x, y + 1, z],
  [x, y - 1, z],
  [x, y, z + 1],
  [x, y, z - 1],
];

/* Slow and simple */
/** Pieces of a set of cells, by painting one after the other. */
function pieces(cells) {
  const rest = new Map(cells.map((c) => [String(c), c])),
    out = [];
  while (rest.size) {
    const [[name, first]] = rest,
      piece = [first];
    rest.delete(name);
    for (const c of piece) for (const d of near(c)) if (rest.delete(String(d))) piece.push(d);
    out.push(piece);
  }
  return out;
}
/** Free cells in a box around the shape that the corner of the box cannot reach. */
function closedOff(cells) {
  const has = new Set(cells.map(String)),
    low = [0, 1, 2].map((k) => min(...cells.map((c) => c[k])) - 1),
    high = [0, 1, 2].map((k) => max(...cells.map((c) => c[k])) + 1),
    free = [];
  for (let x = low[0]; x <= high[0]; x++)
    for (let y = low[1]; y <= high[1]; y++)
      for (let z = low[2]; z <= high[2]; z++) if (!has.has(String([x, y, z]))) free.push([x, y, z]);
  return pieces(free).filter((piece) => !piece.some((c) => c.join() === low.join()));
}
const names = (cells) => cells.map(String).sort();

function grids() {
  const random = dice(5);
  let count = 0;
  for (const kind of Object.keys(kinds))
    for (let k = 0; k < 25; k++) {
      const n = 2 + Math.floor(random() * 60),
        cells = kinds[kind](random, n),
        rooms = closedOff(cells);
      assert(connected(cells));
      assert.deepEqual(
        names(cutCells(cells)),
        names(cells.filter((c) => pieces(cells.filter((d) => d !== c)).length > 1)),
      );
      assert.deepEqual(voids(cells).map(names).sort(), rooms.map(names).sort());
      const some = cells.filter(() => random() < 0.8);
      if (some.length) assert.equal(connected(some), pieces(some).length === 1);
      count++;
    }
  assert.equal(connected([]), false);
  return `${count} random bodies: pieces, cut modules and closed rooms as counted by hand`;
}

/** Everything that has to hold for any shape. */
function sound(shape, n, what) {
  const { cells, raw, repairs, metrics, notes } = shape,
    own = new Set(cells.map(String)),
    ideal = new Set(raw.map(String));
  assert.equal(cells.length, n, what);
  assert.equal(own.size, n, what + ': one cell twice');
  assert(cells.flat().every(Number.isInteger), what);
  assert.equal(pieces(cells).length, 1, what + ': in pieces');
  assert.equal(min(...cells.map((c) => c[2])), 0, what + ': not on the floor');
  // Nothing happens in silence: the list of repairs explains every single difference.
  const told = new Set(ideal);
  for (const c of repairs.pruned) assert(told.delete(String(c)), what + ': pruned nothing');
  for (const c of repairs.bridged) assert(!told.has(String(c)) && told.add(String(c)), what);
  for (const c of repairs.removed) assert(told.delete(String(c)), what + ': removed nothing');
  for (const c of repairs.added) assert(!told.has(String(c)) && told.add(String(c)), what);
  assert.deepEqual([...told].sort(), [...own].sort(), what + ': a silent change');
  if (own.size !== ideal.size || [...own].some((c) => !ideal.has(c)))
    assert(notes.length || what.includes('picture'), what + ': repaired without a word');
  const both = [...own].filter((c) => ideal.has(c)).length,
    rooms = closedOff(cells);
  assert.equal(metrics.n, n);
  assert(abs(metrics.iou - both / (n + ideal.size - both)) < 1e-12, what);
  assert(abs(metrics.dice - (2 * both) / (n + ideal.size)) < 1e-12, what);
  assert.equal(metrics.repairedVoxels, n + ideal.size - 2 * both, what);
  assert.equal(metrics.voidCount, rooms.length, what);
  assert.equal(metrics.voidCells, rooms.flat().length, what);
  assert.equal(metrics.hasInternalVoids, rooms.length > 0, what);
  assert.equal(metrics.isHollow, rooms.length > 0, what);
  assert(metrics.likeness > 0 && metrics.likeness <= 1 + 1e-9, what);
  return shape;
}
function known(part = 0, of = 1) {
  const sizes = [16, 17, 32, 48, 64, 100, 128, 200, 256, 400, 512],
    classic = ['simple', 'everyday', 'adversarial'];
  let count = 0,
    least = 1;
  presets.forEach(({ id, group, hollow }, i) => {
    if (i % of !== part) return;
    // The shapes of the study in many sizes, the others in two of them.
    const some = classic.includes(group) ? sizes : [sizes[i % 11], sizes[(3 * i + 5) % 11]];
    for (const n of new Set(some)) {
      const shape = sound(
        makeShape({ type: 'preset', id }, n),
        n,
        id + ' ' + n + (group === 'pictures' ? ' picture' : ''),
      );
      if (hollow && n >= 32) assert(shape.metrics.isHollow, id + ' ' + n + ' is not hollow');
      if (n >= 64) least = min(least, shape.metrics.iou);
      const { cutVertexCount } = shape.metrics;
      if (n <= 128)
        assert.equal(
          cutVertexCount,
          shape.cells.filter((c) => pieces(shape.cells.filter((d) => d !== c)).length > 1).length,
        );
      count++;
    }
  });
  return `${count} known shapes from 16 to 512 modules, IoU at least ${least.toFixed(2)} from 64 modules on`;
}
/** The shapes that come from the picture library and the figures. Each one in two sizes, and some in all. */
function further(part = 0, of = 1) {
  const sizes = [16, 24, 32, 48, 64, 96, 128, 200, 256, 400, 512];
  let count = 0;
  const like = [];
  library.forEach(({ id }, i) => {
    if (i % of !== part) return;
    const some = i % 30 < 1 ? sizes : [sizes[i % 11], sizes[(5 * i + 3) % 11]];
    for (const n of new Set(some)) {
      const { metrics } = sound(makeShape({ type: 'preset', id }, n), n, id + ' ' + n + ' picture');
      if (n >= 64) like.push(metrics.likeness);
      count++;
    }
  });
  like.sort((a, b) => a - b);
  assert(like[like.length >> 1] > 0.85, 'the median likeness is ' + like[like.length >> 1]);
  return `${count} bodies of further shapes from 16 to 512 modules, median likeness ${like[like.length >> 1].toFixed(2)} from 64 modules on`;
}
/** The round bodies take over at some number of modules. They are sound in every size, also when hollow. */
function rounded() {
  const all = Object.entries(bodies);
  let least = 1;
  all.forEach(([id, { from }], i) => {
    for (const n of [from, from + 1, [777, 1024, 1500, 2048][i % 4]])
      least = min(least, sound(makeShape({ type: 'preset', id }, n), n, id + ' ' + n).metrics.iou);
    if (i % 3) return;
    const empty = sound(
      makeShape({ type: 'preset', id }, 1000, { hollow: true }),
      1000,
      'hollow ' + id,
    );
    assert(empty.metrics.isHollow, id + ' has no room inside');
  });
  // One module less, and it is the plain recipe or the picture again.
  const size = (n) => makeShape({ type: 'preset', id: 'dog' }, n).metrics.size.join();
  assert.notEqual(size(bodies.dog.from - 1), size(bodies.dog.from));
  return `${all.length} round bodies in three sizes each, IoU at least ${least.toFixed(2)}`;
}
/** A model keeps its proportions, however many modules there are. Measured by how far its cells spread. */
function proportions() {
  const spread = (cells, k) => {
    const middle = cells.reduce((sum, c) => sum + c[k], 0) / cells.length;
    return Math.sqrt(
      cells.reduce((sum, c) => sum + (c[k] - middle) ** 2, 0) / cells.length + 1 / 12,
    );
  };
  let worst = 0,
    sum = 0,
    count = 0;
  for (const half of [
    [1, 1, 1],
    [1, 1, 1.37],
    [1.73, 1.13, 0.91],
    [2.6, 1, 1],
  ])
    for (const n of [256, 512, 1024, 2048]) {
      const { cells } = makeShape({ type: 'mesh', triangles: egg(half) }, n),
        logs = half.map((v, k) => Math.log(spread(cells, k) / v)),
        mean = (logs[0] + logs[1] + logs[2]) / 3,
        off = max(...logs.map((v) => abs(v - mean)));
      worst = max(worst, off);
      sum += off;
      count++;
    }
  assert(worst < 0.07 && sum / count < 0.03, `${worst} ${sum / count}`);
  return `${count} eggs from 256 to 2048 modules, off by ${((100 * sum) / count).toFixed(1)} % on average and ${(100 * worst).toFixed(1)} % at most`;
}
/** A few modules more or less, and nearly all cells stay the same. */
function patched() {
  let count = 0,
    most = 0,
    drift = 0;
  for (const id of ['chair', 'heart', 'dog', 'torus', 'helix', 'hollow-sphere', 'car', 'tree'])
    for (const base of [32, 64, 160, 400])
      for (const n of [base - 1, base + 1, base - (base >> 4), base + (base >> 4)]) {
        const spec = { type: 'preset', id },
          own = new Set(makeShape(spec, base).cells.map(([x, y, z]) => [x, y, z].join())),
          { cells } = makeShape(spec, n, { base });
        assert.equal(new Set(cells.map(String)).size, n, `${id} for ${base} with ${n}`);
        assert.equal(pieces(cells).length, 1);
        assert(Math.min(...cells.map((c) => c[2])) === 0);
        // Both stand in the middle of their own box, so the smaller one may be shifted by some cells.
        const same = Math.max(
            ...Array.from({ length: 125 }, (_, i) => {
              const by = [(i % 5) - 2, (Math.floor(i / 5) % 5) - 2, Math.floor(i / 25) - 2];
              return cells.filter((c) => own.has(c.map((x, k) => x + by[k]).join())).length;
            }),
          ),
          extra = Math.min(n, base) - same;
        most = Math.max(most, extra);
        drift += extra;
        count++;
      }
  assert(drift / count < 1, 'on average ' + drift / count + ' cells move');
  // The shape for another number of modules may have no room for so many, or nothing left to take away.
  for (const [id, n, base] of [
    ['cube', 200, 16],
    ['cube', 2048, 16],
    ['torus', 900, 40],
    ['chair', 16, 2048],
  ]) {
    const { cells } = makeShape({ type: 'preset', id }, n, { base });
    assert.equal(new Set(cells.map(String)).size, n, `${id} for ${base} with ${n}`);
    assert.equal(pieces(cells).length, 1);
  }
  assert.throws(() => makeShape({ type: 'preset', id: 'cube' }, 64, { base: 9 }), /modules/);
  return `${count} shapes with a few modules more or less: on average ${round(drift / count)} other cells change, at most ${most}`;
}
function hollow() {
  const lines = [];
  for (const id of ['cube', 'sphere', 'cylinder', 'heart', 'torus', 'thin-bridge']) {
    const full = makeShape({ type: 'preset', id }, 256),
      shell = sound(makeShape({ type: 'preset', id }, 256, { hollow: true }), 256, id + ' hollow');
    // With the same number of modules an empty body encloses more volume (and usually a larger box).
    const box = (s) => s.metrics.size.reduce((a, b) => a * b);
    if (shell.metrics.isHollow) {
      assert(box(shell) >= box(full), id);
      assert(box(shell) > box(full) || shell.metrics.voidCells >= 16, id);
      lines.push(id);
    } else
      assert(
        shell.notes.some((t) => t.includes('too thin')),
        id,
      );
  }
  assert(lines.length > 3);
  // A plate is a shell of its whole front, its whole back and a rim in between. With exactly as many modules as
  // this shell needs, nothing is wrong with it.
  for (const [w, h, d] of [
    [8, 8, 3],
    [10, 6, 3],
    [9, 9, 4],
    [12, 7, 5],
  ]) {
    const mask = blank(10 * w, 10 * h, () => true),
      n = w * h * d - (w - 2) * (h - 2) * (d - 2),
      { metrics } = makeShape({ type: 'mask', mask, depth: d }, n, { hollow: true });
    assert.deepEqual([metrics.size, metrics.isHollow, metrics.iou], [[w, d, h], true, 1]);
    assert(abs(metrics.likeness - 1) < 1e-9, `likeness of a perfect plate: ${metrics.likeness}`);
  }
  // A drawing that hangs upside down or is seen from behind is as easy to build as before.
  const wedge = blank(
      120,
      90,
      (x, y) => y > 75 - 0.6 * x && !(x > 80 && x < 95 && y > 40 && y < 60),
    ),
    turned = (from) => blank(120, 90, (x, y) => wedge.data[from(x, y)]),
    ways = [wedge, turned((x, y) => x + 120 * (89 - y)), turned((x, y) => 119 - x + 120 * y)];
  for (const n of [300, 600]) {
    const all = ways.map((mask) =>
        makeShape({ type: 'mask', mask, depth: 3 }, n, { hollow: true }),
      ),
      [first, ...others] = all.map(({ metrics }) => metrics);
    assert(first.isHollow && first.likeness > 0.85, `${n}: ${first.likeness}`);
    // Its place on the grid may be another one, because it stands on the floor in each case.
    for (const { likeness } of others)
      assert(abs(likeness - first.likeness) < 0.02, `${n}: ${first.likeness}, turned ${likeness}`);
  }
  return 'solid or hollow on demand: ' + lines.join(', ') + ', and plates that are perfect shells';
}

/* Drawings */
const blank = (width, height, inside) => ({
  width,
  height,
  data: Uint8Array.from({ length: width * height }, (_, i) =>
    inside(i % width, Math.floor(i / width)) ? 1 : 0,
  ),
});
function drawings() {
  // A picture becomes a body only if there are enough modules for it. With fewer it stays flat.
  const depthOf = (id, n) => makeShape({ type: 'preset', id }, n).metrics.size[1];
  for (const id of ['elephant', 'rabbit', 'dragon', 'cow'])
    assert(depthOf(id, 256) <= 2 && depthOf(id, 384) >= 3, id);
  for (const id of ['lamp', 'candle', 'pumpkin', 'christmas-tree'])
    assert(depthOf(id, 128) <= 2 && depthOf(id, 256) >= 5, id);
  assert(depthOf('egg', 64) > 2 && depthOf('dinosaur', 128) <= 2 && depthOf('dinosaur', 256) >= 5);
  const random = dice(11);
  // A filled rectangle of 3 by 2 becomes a plate of that proportion.
  const plate = makeShape({ type: 'mask', mask: blank(90, 60, () => true), depth: 2 }, 192);
  assert.deepEqual(plate.metrics.size, [12, 2, 8]);
  assert.equal(plate.metrics.iou, 1);
  // A full square turned around its middle is a cylinder.
  const can = makeShape({ type: 'mask', mask: blank(60, 60, () => true), how: 'revolve' }, 200),
    [w, d, h] = can.metrics.size;
  assert(w === d && abs(w - h) < 2 && can.metrics.likeness > 0.85);
  // It is round: hardly any layer has a module in its corner.
  const corner = can.cells.filter(
    (c) => c[0] === -Math.floor(w / 2) && c[1] === -Math.floor(d / 2),
  );
  assert(corner.length < 0.4 * h);
  // Front and side outline. Seen from there, the block looks like them.
  const disk = blank(64, 64, (x, y) => hypot(x - 31.5, y - 31.5) < 32),
    box = blank(64, 64, () => true),
    hull = sound(makeShape({ type: 'hull', front: disk, side: box }, 256), 256, 'hull');
  const front = new Set(hull.cells.map((c) => c[0] + ' ' + c[2])),
    side = new Set(hull.cells.map((c) => c[1] + ' ' + c[2]));
  assert(front.size < 0.9 * side.size);
  // Two separate spots need a bridge, and a speck is left out.
  const spots = blank(100, 40, (x, y) => hypot(x - 20, y - 20) < 18 || hypot(x - 80, y - 20) < 18),
    joined = sound(makeShape({ type: 'mask', mask: spots }, 128), 128, 'spots');
  assert(joined.repairs.islands === 1 && joined.repairs.bridged.length > 0);
  assert(joined.notes.some((t) => t.includes('separate piece')));
  // Scribbles of all kinds.
  let count = 0;
  for (let k = 0; k < 40; k++) {
    const n = 16 + Math.floor(random() * 240),
      spec = [
        { type: 'mask', mask: unknown(k), how: 'extrude' },
        { type: 'mask', mask: unknown(k), how: 'extrude', depth: 1 + (k % 4) },
        { type: 'mask', mask: unknown(k), how: 'revolve' },
        { type: 'mask', mask: unknown(k), how: 'sculpt' },
        { type: 'hull', front: unknown(k), side: unknown(k + 50) },
        { type: 'text', text: ['R', 'A7', 'HI!', 'ROBOT', '#3'][k % 5] },
      ][k % 6];
    sound(makeShape(spec, n, { hollow: k % 7 === 0 }), n, JSON.stringify(spec).slice(0, 60) + n);
    count++;
  }
  // A sculpted disc is round from all sides, and its two halves are the same.
  const wobbly = blank(700, 700, (x, y) => hypot(x - 350, y - 350) < 330 + 3 * sin(x / 9)),
    ball = sound(
      makeShape({ type: 'mask', mask: wobbly, how: 'sculpt' }, 512),
      512,
      'sculpted disc',
    ),
    rows = new Map();
  assert(ball.metrics.size[1] >= 5);
  for (const [x, y, z] of ball.raw) {
    const key = y + ' ' + z;
    rows.set(key, [...(rows.get(key) ?? []), x]);
  }
  const turns = new Set([...rows.values()].map((row) => min(...row) + max(...row)));
  assert.equal(turns.size, 1, 'the sculpted disc leans to one side');
  // But a stem that leans to one side is no mistake. It does not become two.
  const pear = blank(
      200,
      200,
      (x, y) => hypot(x - 100, y - 130) < 62 || (y < 90 && abs(x - 100 - (90 - y) * 0.6) < 7),
    ),
    fruit = makeShape({ type: 'mask', mask: pear, how: 'sculpt' }, 600),
    tip = fruit.cells.filter((c) => c[2] === fruit.metrics.size[2] - 1).map((c) => c[0]);
  assert(max(...tip) - min(...tip) <= 3, 'the stem has two ends');
  return `plates, turned bodies and two views, and ${count} scribbles and texts`;
}
/** Pixels as a browser gives them. */
function pictures() {
  const paint = (inside, ink, paper) => {
    const width = 40,
      height = 30,
      data = new Uint8ClampedArray(4 * width * height);
    for (let i = 0; i < width * height; i++)
      data.set(inside(i % width, Math.floor(i / width)) ? ink : paper, 4 * i);
    return { width, height, data };
  };
  const disk = (x, y) => hypot(x - 20, y - 15) < 10,
    want = blank(40, 30, disk).data;
  for (const [ink, paper] of [
    [
      [0, 0, 0, 255],
      [255, 255, 255, 255],
    ],
    [
      [250, 240, 200, 255],
      [20, 30, 60, 255],
    ],
    [
      [90, 90, 200, 255],
      [0, 0, 0, 0],
    ],
    [
      [255, 255, 255, 255],
      [0, 0, 0, 0],
    ],
    [
      [120, 60, 60, 255],
      [170, 180, 160, 255],
    ],
  ])
    assert.deepEqual(maskFromImage(paint(disk, ink, paper)).data, want, String([ink, paper]));
  const gray = paint(disk, [100, 100, 100, 255], [200, 200, 200, 255]);
  assert(!maskFromImage(gray, { threshold: 50, invert: false }).data.includes(1));
  assert(!maskFromImage(gray, { threshold: 150, invert: true }).data[20 + 40 * 15]);
  assert.throws(() => maskFromImage({ width: 3, height: 3, data: [] }), /damaged/);
  return 'pictures with dark, bright, colored and clear backgrounds';
}

/* 3D files */
/** A grid of corners that closes in both directions. */
function wrapped(m, n, point) {
  const points = [],
    faces = [];
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) points.push(point(i / m, j / n));
  const at = (i, j) => (i % m) * n + (j % n);
  for (let i = 0; i < m; i++)
    for (let j = 0; j < n; j++)
      faces.push([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]);
  return { points, faces };
}
const ringMesh = (R, r) =>
  wrapped(32, 16, (u, v) => [
    (R + r * cos(2 * PI * v)) * cos(2 * PI * u),
    (R + r * cos(2 * PI * v)) * sin(2 * PI * u),
    r * sin(2 * PI * v),
  ]);
/** An upright body on an outline, with polygons as lid and bottom. */
function column(corners, height) {
  const n = corners.length,
    points = [0, height].flatMap((z) => corners.map(([x, y]) => [x, y, z])),
    faces = [corners.map((_, i) => n - 1 - i), corners.map((_, i) => n + i)];
  for (let i = 0; i < n; i++) faces.push([i, (i + 1) % n, n + ((i + 1) % n), n + i]);
  return { points, faces };
}
const starMesh = () =>
  column(
    Array.from({ length: 10 }, (_, i) => {
      const r = i % 2 ? 4 : 10;
      return [r * sin((PI * i) / 5), -r * cos((PI * i) / 5)];
    }),
    3,
  );
/** A body that is turned around the upright axis, closed with a tip at both ends. */
function turnedMesh(radii, step = 1, m = 24) {
  const points = [[0, 0, 0]],
    faces = [];
  radii.forEach((r, k) => {
    for (let i = 0; i < m; i++)
      points.push([r * cos((2 * PI * i) / m), r * sin((2 * PI * i) / m), k * step]);
  });
  points.push([0, 0, (radii.length - 1) * step]);
  const at = (k, i) => 1 + k * m + (i % m);
  for (let i = 0; i < m; i++) {
    faces.push([0, at(0, i + 1), at(0, i)]);
    for (let k = 0; k + 1 < radii.length; k++)
      faces.push([at(k, i), at(k, i + 1), at(k + 1, i + 1), at(k + 1, i)]);
    faces.push([points.length - 1, at(radii.length - 1, i), at(radii.length - 1, i + 1)]);
  }
  return { points, faces };
}
const triangles = ({ points, faces }) =>
  faces.flatMap((f) =>
    f.slice(2).map((_, i) => [points[f[0]], points[f[i + 1]], points[f[i + 2]]]),
  );
const objOf = ({ points, faces }, name) =>
  [
    '# ' + name,
    ...points.map((p) => 'v ' + p.map((x) => String(round(x * 1e4) / 1e4)).join(' ')),
    ...faces.map((f) => 'f ' + f.map((i) => i + 1).join(' ')),
    '',
  ].join('\n');
const stlOf = (mesh, name) =>
  [
    'solid ' + name,
    ...triangles(mesh).map(
      (t) =>
        ' facet normal 0 0 0\n  outer loop\n' +
        t
          .map((p) => '   vertex ' + p.map((x) => String(round(x * 1e4) / 1e4)).join(' '))
          .join('\n') +
        '\n  endloop\n endfacet',
    ),
    'endsolid ' + name,
    '',
  ].join('\n');
function binaryOf(mesh) {
  const list = triangles(mesh),
    out = new DataView(new ArrayBuffer(84 + 50 * list.length));
  // Some programs write files that begin like a text.
  [...'solid made for a test'].forEach((c, i) => out.setUint8(i, c.charCodeAt(0)));
  out.setUint32(80, list.length, true);
  list.forEach((t, i) =>
    t.flat().forEach((x, k) => out.setFloat32(84 + 50 * i + 12 + 4 * k, x, true)),
  );
  return new Uint8Array(out.buffer);
}
/** What the files in tests/fixtures hold. The star is an outline with hollows, so its lid is no simple fan. */
const fixtures = () => ({
  'ring.obj': objOf(ringMesh(8, 3), 'A ring lying on the floor, made of quads'),
  'vase.stl': binaryOf(turnedMesh([4, 6, 7.5, 8, 7.5, 6, 4, 3, 3, 4, 5], 2)),
  'gem.stl': stlOf(turnedMesh([0.01, 6, 9, 7], 3, 8), 'gem'),
  'star.obj': objOf(
    starMesh(),
    'A star lying on the floor. Its lid is one polygon with ten corners',
  ),
});
function meshes() {
  const read = (name) => {
    const file = path.join(folder, name),
      bytes = new Uint8Array(fs.readFileSync(file)),
      wanted = fixtures()[name];
    assert.deepEqual(bytes, typeof wanted === 'string' ? new TextEncoder().encode(wanted) : wanted);
    return parseMesh(name, bytes);
  };
  const solid = (name, mesh, n, up = 'z') =>
    sound(makeShape({ type: 'mesh', triangles: mesh.triangles, up }, n), n, name);
  const ring = solid('ring.obj', read('ring.obj'), 160);
  assert(!ring.cells.some(([x, y]) => x === 0 && y === 0), 'the ring has lost its hole');
  assert(ring.metrics.likeness > 0.7 && ring.metrics.size[0] === ring.metrics.size[1]);
  const vase = solid('vase.stl', read('vase.stl'), 256);
  assert(vase.metrics.size[2] > vase.metrics.size[0]);
  solid('gem.stl', read('gem.stl'), 128);
  const star = solid('star.obj', read('star.obj'), 200);
  assert(star.metrics.likeness > 0.6);
  // Files say y up or z up.
  const { points, faces } = ringMesh(8, 3),
    y = parseMesh('a.obj', objOf({ points: points.map(([a, b, c]) => [a, c, -b]), faces }, 'y up'));
  assert.deepEqual(names(solid('y up', y, 160, 'y').cells), names(ring.cells));
  // The same body as text, as bytes, with inverted faces, with doubled corners and as numbers from the end.
  const body = turnedMesh([4, 6, 7.5, 8, 7.5, 6, 4], 2),
    same = (name, data) => {
      const mesh = parseMesh(name, data);
      assert.deepEqual(
        names(makeShape({ type: 'mesh', triangles: mesh.triangles, up: 'z' }, 200).cells),
        names(
          makeShape(
            { type: 'mesh', triangles: parseMesh('b.stl', binaryOf(body)).triangles, up: 'z' },
            200,
          ).cells,
        ),
        name,
      );
    };
  same('text.stl', stlOf(body, 'body'));
  same('inverted.stl', binaryOf({ ...body, faces: body.faces.map((f) => [...f].reverse()) }));
  same(
    'mixed.stl',
    binaryOf({ ...body, faces: body.faces.map((f, i) => (i % 3 ? f : [...f].reverse())) }),
  );
  const last = body.points.length + 1;
  same(
    'negative.obj',
    objOf(body, '').replace(
      /^f .*/gm,
      (f) =>
        'f ' +
        f
          .slice(2)
          .split(' ')
          .map((i) => i - last + '/1/2')
          .join(' '),
    ),
  );
  // A few missing triangles do not matter.
  const holes = parseMesh('holes.stl', binaryOf({ ...body, faces: body.faces.slice(3) })),
    patched = makeShape({ type: 'mesh', triangles: holes.triangles, up: 'z' }, 200);
  assert(patched.metrics.likeness > 0.7 && patched.notes.some((t) => t.includes('holes')));
  assert.equal(voids(patched.cells).length, 0, 'the body is hollow');
  // A box in a box is empty inside.
  const square = (r, z, h) => {
    const box = column(
      [
        [-r, -r],
        [r, -r],
        [r, r],
        [-r, r],
      ],
      h,
    );
    return { ...box, points: box.points.map((p) => [p[0], p[1], p[2] + z]) };
  };
  const outer = square(5, 0, 10),
    inner = square(3, 2, 6),
    both = {
      points: [...outer.points, ...inner.points],
      faces: [...outer.faces, ...inner.faces.map((f) => f.map((i) => i + 8).reverse())],
    },
    box = solid('box', parseMesh('box.obj', objOf(both, 'box')), 392);
  assert(box.metrics.isHollow && box.metrics.voidCells > 50);
  // A single sheet has no inside. It becomes a skin.
  const sheet = parseMesh('sheet.obj', 'v 0 0 0\nv 9 0 0\nv 9 9 0\nv 0 9 3\nf 1 2 3 4\n'),
    skin = makeShape({ type: 'mesh', triangles: sheet.triangles, up: 'z' }, 64);
  sound(skin, 64, 'sheet');
  assert(skin.notes.some((t) => t.includes('open surface')));
  for (const [name, data, message] of [
    ['a.obj', '', /empty/],
    ['a.obj', 'hello', /no triangles/],
    ['a.stl', 'solid a\nendsolid a', /no triangles/],
    ['a.stl', new Uint8Array(90), /no triangles/],
    ['a.obj', 'v 0 0 0\nv 1 0 0\nv 1 1 0\nf 7 8 9', /no triangles/],
    ['a.obj', 'v x y z\nv 1 0 0\nv 1 1 0\nf 1 2 3', /no triangles/],
    ['a.obj', null, /could not be read/],
  ])
    assert.throws(() => parseMesh(name, /** @type {any} */ (data)), message);
  return 'files with quads, polygons, text, bytes, holes, inverted faces and rooms inside';
}

/** A box between two corners as twelve triangles that face outward. */
function boxMesh([a, b, c], [d, e, f]) {
  const p = [a, d].flatMap((x) => [b, e].flatMap((y) => [c, f].map((z) => [x, y, z])));
  return [
    [0, 2, 6, 4],
    [1, 5, 7, 3],
    [0, 4, 5, 1],
    [2, 3, 7, 6],
    [0, 1, 3, 2],
    [4, 6, 7, 5],
  ].flatMap(([i, j, k, l]) => [
    [p[i], p[j], p[k]],
    [p[i], p[k], p[l]],
  ]);
}
const inverse = ([a, b, c]) => [a, c, b],
  /** The filled voxels of a model, and the notes. */
  filled = (list) => {
    const { volume, notes } = fromMesh(list.flat(2));
    return { data: Buffer.from(volume.data).toString('latin1'), size: volume.size, notes, volume };
  };
/** Files with faces that face the wrong way, in every way that has a clear answer. */
function broken() {
  const same = (list, good, what) => {
      const a = filled(list);
      assert.deepEqual([a.size, a.data === good.data], [good.size, true], what);
      return a;
    },
    first = boxMesh([0, 0, 0], [2, 2, 2]);
  // Two boxes that overlap at a corner. Whichever is inside out, and whichever triangle is turned: no cell is lost.
  for (const other of [boxMesh([1, 1, 1], [3, 3, 3]), boxMesh([-1, -1, 1], [1, 1, 3])]) {
    const all = [...first, ...other],
      good = filled(all);
    assert.deepEqual(good.notes, []);
    for (const wrong of [
      [...first, ...other.map(inverse)],
      [...first.map(inverse), ...other],
      all.map(inverse),
      ...all.map((_, k) => all.map((t, i) => (i === k ? inverse(t) : t))),
    ])
      assert.match(same(wrong, good, 'two boxes').notes.join(), /wrong way/);
    // The same file with all sides twice, and with a line that has no surface
    same([...all, ...all.map(inverse)], good, 'every side twice');
    same(
      [
        ...all,
        [
          [0, 0, 0],
          [9, 9, 9],
          [20, 20, 20],
        ],
      ],
      good,
      'a line',
    );
  }
  // Three hundred parts on a plate
  const many = Array.from({ length: 301 }, (_, i) => {
      const [x, y] = [1.5 * (i % 20), 1.5 * Math.floor(i / 20)];
      return boxMesh([x, y, 0], [x + 1, y + 1, 1]);
    }),
    plate = boxMesh([-1, -1, 0.5], [31, 24, 1.5]);
  same(
    [...many.flat().map(inverse), ...plate],
    filled([...many.flat(), ...plate]),
    'a plate with 301 parts',
  );
  // The six sides of a box, each a little off, so that no edge fits
  const apart = boxMesh([0, 0, 0], [8, 6, 5]).map((t, i) =>
      t.map((c) => c.map((x, k) => x + 1e-3 * ((i >> 1) + k))),
    ),
    { volume } = fromMesh(apart.flat(2));
  assert(
    volume.data.reduce((a, b) => a + b, 0) > 0.97 * volume.data.length,
    'a box out of six loose sides is not filled',
  );
  // Triangles without a surface are no model.
  const line = [
    [
      [0, 0, 0],
      [1, 1, 1],
      [2, 2, 2],
    ],
  ];
  assert.throws(() => filled(line), /no surface/);
  assert.throws(
    () => parseMesh('a.obj', 'v 0 0 0\nv 0.1 0.2 0.3\nv 0.3 0.6 0.9\nf 1 2 3'),
    /no surface/,
  );
  // Random boxes, turned in space, with empty rooms in them and boxes in these rooms. A formula knows the answer.
  const random = dice(12);
  let rooms = 0,
    turned = 0,
    count = 0;
  for (; count < 24; count++) {
    /** @type {{ from: number[], to: number[], sign: number, back: boolean }[]} */
    const scene = [],
      add = (from, to, sign, back) => scene.push({ from, to, sign, back }),
      into = ({ from, to }, p) => p.every((x, k) => x > from[k] && x < to[k]),
      inside = (p, own) =>
        scene.reduce((sum, b) => sum + (b !== own && into(b, p) ? b.sign : 0), 0) > 0,
      /** A box in a box, with a wall whose thickness depends on share. */
      within = ({ from, to }, share) => [
        from.map((x, k) => x + (to[k] - x) * share),
        to.map((x, k) => x - (x - from[k]) * share),
      ];
    for (let k = 1 + Math.floor(random() * 4); k > 0; k--) {
      const from = [0, 0, 0].map(() => 8 * random()),
        back = random() < 0.4;
      add(
        from,
        from.map((x) => x + 2 + 4 * random()),
        1,
        back,
      );
      const [host] = scene.slice(-1);
      if (random() < 0.5) continue;
      add(...within(host, 0.15 + 0.1 * random()), -1, back);
      rooms++;
      if (random() < 0.5) add(...within(scene.at(-1), 0.3), 1, back);
    }
    // Whoever lies in others completely and faces the other way is a room. So a solid that is inside out sticks out.
    if (
      scene.some(
        (b) =>
          b.back && b.sign > 0 && boxMesh(b.from, b.to).every((t) => t.every((c) => inside(c, b))),
      )
    )
      continue;
    const [p, q, r] = [6 * random(), 6 * random(), 6 * random()],
      spin = (c, i, j, angle) => {
        const out = c.slice();
        out[i] = c[i] * cos(angle) - c[j] * sin(angle);
        out[j] = c[i] * sin(angle) + c[j] * cos(angle);
        return out;
      },
      away = (c) => spin(spin(spin(c, 0, 1, p), 1, 2, q), 0, 2, r),
      home = (c) => spin(spin(spin(c, 0, 2, -r), 1, 2, -q), 0, 1, -p),
      list = scene.flatMap(({ from, to, sign, back }) => {
        const mesh = boxMesh(from, to).map((t) => t.map(away)),
          wrong = Math.floor(12 * random());
        // Up to one more triangle of each box faces the wrong way.
        return mesh.map((t, i) => ((sign < 0 !== back) !== (i === wrong) ? inverse(t) : t));
      });
    turned += scene.filter(({ back }) => back).length;
    const flat = list.flat(2),
      reach = [0, 1, 2].map((k) => flat.filter((_, i) => i % 3 === k)),
      low = reach.map((v) => min(...v)),
      span = reach.map((v, k) => max(...v) - low[k]),
      fine = fineness(...span),
      size = span.map((v) => Math.ceil(v * fine - 1e-6)),
      wanted = new Uint8Array(size[0] * size[1] * size[2]).map((_, i) => {
        const at = [
          i % size[0],
          Math.floor(i / size[0]) % size[1],
          Math.floor(i / size[0] / size[1]),
        ];
        return +inside(
          home(at.map((v, k) => (v + 0.5 - (size[k] - span[k] * fine) / 2) / fine + low[k])),
          null,
        );
      }),
      // Empty layers at the border are cut off.
      good = new Volume(size, wanted).cropped(),
      { volume } = fromMesh(flat);
    assert.deepEqual(volume.size, good.size);
    const wrong = volume.data.reduce((sum, x, i) => sum + (x !== good.data[i] ? 1 : 0), 0);
    assert(wrong < 0.002 * volume.data.length, `${wrong} voxels of scene ${count} are wrong`);
  }
  assert(rooms > 15 && turned > 15);
  return `${count} scenes of boxes with ${rooms} rooms and ${turned} parts inside out are filled as a formula says`;
}

/* Sculptures */
function sculptures() {
  const random = dice(3);
  let count = 0;
  for (const kind of ['loose', 'thin', 'closed'])
    for (let k = 0; k < 8; k++) {
      const n = 20 + Math.floor(random() * 60),
        cells = kinds[kind](random, n).map(([x, y, z]) => [x + 40, y - 7, z + 3]),
        exact = sound(makeShape({ type: 'voxels', cells }, n), n, 'sculpture');
      assert.equal(exact.metrics.iou, 1);
      assert.equal(exact.metrics.likeness, 1);
      assert.equal(exact.notes.length, 0);
      const other = 16 + Math.floor(random() * 180);
      sound(makeShape({ type: 'voxels', cells }, other), other, 'sculpture in another size');
      count += 2;
    }
  // Two times as large in every direction means eight times the modules.
  const step = [
      [0, 0, 0],
      [1, 0, 0],
      [2, 0, 0],
      [0, 0, 1],
      [1, 0, 1],
      [0, 0, 2],
      [0, 1, 0],
      [1, 1, 0],
      [2, 1, 0],
      [0, 1, 1],
      [1, 1, 1],
      [0, 1, 2],
    ],
    twice = makeShape({ type: 'voxels', cells: step }, 96);
  assert.deepEqual(twice.metrics.size, [6, 4, 6]);
  assert.equal(twice.metrics.iou, 1);
  // An L made of two cells that touch only at an edge gets a bridge.
  const gap = makeShape(
    {
      type: 'voxels',
      cells: [
        [0, 0, 0],
        [1, 0, 1],
        [2, 0, 1],
        ...Array.from({ length: 14 }, (_, i) => [3 + i, 0, 1]),
      ],
    },
    17,
  );
  assert(gap.repairs.bridged.length > 0);
  for (const cells of [[], null, [[0, 0]], [[0, 0, 0.5]], ['a'], [[0, 0, 1e9]]])
    assert.throws(() => makeShape({ type: 'voxels', cells }, 20), /sculpture/i);
  return `${count} sculptures in their own and in other sizes`;
}

/* Meaning */
const MEANINGS = `
heart: Heart | make a big red heart, please: Heart | HEART!: Heart | hart: Heart | donut: Torus | coffee cup: Mug
a hollow sphere: Hollow sphere | stairs: Staircase | Eiffel tower: Tower | elefant: Elephant | girafe: Giraffe
R: Letter R | letter b: Letter B | the number 42: "42" | "heart": "HEART" | question mark: Sign ? | three: Number 3
let's make a dog's bone: Bone | it's a cat's house: House | it’s a cat’s house: House | write 'HI': "HI"
spell 'it's me': "ITS ME" | say “hi”!: "HI" | the dog's bone: Bone | kids' bike: Bicycle
clock: Clock | train: Train | a chair, then a mug: Chair > Mug | cube -> sphere -> R: Cube > Sphere > Letter R
heart, star and moon: Heart > Star > Moon | bow and arrow: Bow and arrow | turn into a snake!: Snake | ❤️: Heart
🏠: House | 🐸: Frog | 🐸🐝🦖: Frog > Bee > Dinosaur | 🧊➡️🦖: Cube > Dinosaur | 👩🏽‍🚀: Astronaut | a frog 🐸: Frog
cube then 🐸: Cube > Frog | 🇮🇳: Flag | 1️⃣: Number 1 | 👍🏿: Thumbs up | 🏃🏽‍♀️: Runner | orange: Orange | a big orange: Orange
an orange fish: Fish | a robot with a hat: Robot | cat in a box: Cat | heart with arrow: Heart with arrow
jelly fish: Jellyfish | sun flower: Sunflower | hocky stick: Hockey stick | kangoroo: Kangaroo | kamera: Camera
sircle: Circle | sissors: Scissors | fist: Fist | book: Book | nose: Nose | bear: Bear | crab: Crab | mouse: Mouse
earth: Sphere | big hero 6: Robot | three cubes: Cube | left: Left arrow | skull and crossbones: Skull and crossbones
a dinosaur eating pizza: Dinosaur | nothing: "NOTHING" | HI: "HI" | hello: "HELLO" | how are you: "HOW ARE YOU" | harry potter: "HARRY POTTER"
xyzzy: "XYZZY" | : null | ,,,: null`;
function words() {
  let count = 0;
  for (const row of MEANINGS.trim().split(/\s*[|\n]\s*/)) {
    const cut = row.lastIndexOf(': '),
      [text, want] = [row.slice(0, cut), row.slice(cut + 2)],
      answer = identifyText(text),
      got = answer.list ? answer.list.map((a) => a.name).join(' > ') : String(answer.name);
    assert.equal(got, want, text);
    count++;
  }
  const all = [...presets, ...library],
    plain = (word) => word.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  assert.equal(new Set(all.map((p) => p.id)).size, all.length);
  assert.equal(new Set(all.map((p) => p.name)).size, all.length);
  for (const p of all) {
    assert.equal(identifyText(p.name).spec.id, p.id, p.name);
    assert.equal(identifyText('make a ' + p.id.replace(/-/g, ' ') + ' please').spec.id, p.id, p.id);
    // Every synonym leads to a shape that has it, and every emoji of the library to its own shape.
    for (const word of [...p.words, ...(p.weak ?? [])]) {
      // The general emoji words also hold numbers and pairs, which mean something else here.
      if (p.weak?.includes(word) && / and |^(four|five)$/.test(word)) continue;
      const answer = identifyText(word),
        owner = all.find((q) => q.id === answer.spec?.id);
      assert(owner && !answer.list, word + ' leads to nothing');
      assert(
        [owner.id, owner.name, ...owner.words, ...(owner.weak ?? [])]
          .map(plain)
          .includes(plain(word)),
        word + ' > ' + owner.id,
      );
      count++;
    }
    for (const sign of p.signs ?? []) {
      assert.equal(identifyText(sign).spec.id, p.id, sign);
      count++;
    }
  }
  // Every other sign leads to some shape as well, alone and next to a word that says the same.
  for (const sign of signs()) {
    const { spec, name } = identifyText(sign);
    assert(
      spec.type === 'preset' && identifyText('a ' + name + ' ' + sign).spec.id === spec.id,
      sign,
    );
    count++;
  }
  assert.equal(identifyText('a hollow heart').hollow, true);
  assert.equal(identifyText('hollow sphere').hollow, false);
  return `${count} words, emoji and sentences for ${all.length} shapes`;
}
function recognition(part = 0, of = 1) {
  let clean = 0,
    wobbly = 0,
    models = 0,
    lying = 0,
    count = 0;
  subjects.forEach((id, i) => {
    if (i % of !== part) return;
    const { cells } = makeShape({ type: 'preset', id }, 200),
      right = ({ matches }) => matches.slice(0, 3).some((m) => m.id === id || m.id === SAME[id]);
    clean += right(
      identifyMask(outline(cells, ['torus', 'plane', 'snake'].includes(id) ? 'top' : 'front')),
    )
      ? 1
      : 0;
    wobbly += right(identifyMask(sketch(id, 77))) ? 1 : 0;
    models += right(identifyCells(cells)) ? 1 : 0;
    // It falls on its back, on its face or on a side, and somebody turns it on the floor.
    const fallen = cells.map(
      ([x, y, z]) =>
        [
          [x, z, -y],
          [z, x, y],
          [y, z, x],
          [-x, -z, -y],
          [z, y, -x],
        ][i % 5],
    );
    lying += right(identifyCells(fallen)) ? 1 : 0;
    count++;
  });
  const share = (x) => round((100 * x) / count);
  assert(clean >= 0.9 * count, 'clean ' + clean + ' of ' + count);
  assert(wobbly >= 0.85 * count, 'wobbly ' + wobbly + ' of ' + count);
  assert(models >= 0.9 * count, 'models ' + models + ' of ' + count);
  assert(lying >= 0.9 * count, 'lying ' + lying + ' of ' + count);
  for (const id of ['hollow-cube', 'hollow-sphere'])
    assert.equal(identifyCells(makeShape({ type: 'preset', id }, 128).cells).matches[0].id, id);
  // Many shapes are drawn from a picture when they are small and from a round body when they are large. The robots
  // have to know both looks. A sketch shows one or the other, because it begins with a random number of modules.
  const round_ = Object.keys(bodies).filter((_, i) => i % of === part),
    found = round_.map(
      (id) =>
        [1, 2, 3, 4, 5, 6].filter(
          (seed) => identifyMask(sketch(id, seed, { pen: true })).matches[0]?.id === id,
        ).length,
    ),
    all = found.reduce((a, b) => a + b, 0);
  assert(
    all >= 0.7 * 6 * round_.length,
    `round bodies: ${round_.map((id, i) => id + ' ' + found[i])}`,
  );
  assert.deepEqual(identifyMask(blank(20, 20, () => false)), { matches: [], best: null });
  return (
    `${count} shapes recognized among the first three guesses: outlines ${share(clean)} %, ` +
    `wobbly sketches ${share(wobbly)} %, models ${share(models)} %`
  );
}
function refusals() {
  for (const n of [15, 2049, 0, -5, 20.5, NaN, '64', undefined])
    assert.throws(
      () => makeShape({ type: 'preset', id: 'cube' }, /** @type {any} */ (n)),
      /modules/,
    );
  for (const spec of [
    null,
    5,
    {},
    { type: 'preset', id: 'nothing' },
    { type: 'magic' },
    { type: 'text', text: '' },
    { type: 'mask', mask: blank(9, 9, () => false) },
    { type: 'mask' },
    { type: 'mesh', triangles: [] },
  ])
    assert.throws(() => makeShape(spec, 64), Error, JSON.stringify(spec));
  const {
    iou,
    dice: same,
    repairedVoxels,
  } = measure(
    [
      [0, 0, 0],
      [1, 0, 0],
    ],
    [
      [1, 0, 0],
      [2, 0, 0],
      [3, 0, 0],
    ],
  );
  assert.deepEqual([iou, same, repairedVoxels], [1 / 4, 2 / 5, 3]);
  return 'wishes that make no sense are refused with a sentence';
}

const groups = {
  grids,
  known,
  further,
  hollow,
  rounded,
  proportions,
  patched,
  drawings,
  pictures,
  meshes,
  broken,
  sculptures,
  words,
  recognition,
  refusals,
};
/** @param {string} [only] a group, or a group and a part of it such as "known 1/3" */
function run(only) {
  for (const [name, test] of Object.entries(groups)) {
    const [wanted, share] = only?.split(' ') ?? [];
    if (wanted && wanted !== name) continue;
    console.log('shapes · ' + test(...(share ? share.split('/').map(Number) : [])));
  }
}
module.exports = { run };
if (require.main === module) {
  if (process.argv[2] === '--write')
    for (const [name, data] of Object.entries(fixtures()))
      fs.writeFileSync(path.join(folder, name), data);
  else run(process.argv.slice(2).join(' '));
}
