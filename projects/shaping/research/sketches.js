/* Wobbly drawings of the shapes, to measure how well the robots recognize what people draw.
 *
 * A sketch starts from the outline of a finished shape and gets worse the way drawings by hand do:
 * turned a little, stretched, wavy, with an uneven pen and a few specks. The same seed always gives
 * the same sketch. */
'use strict';
const { makeShape, presets } = require('../src/shapes');
const { distances } = require('../src/pictures');
const { abs, min, max, floor, sin, cos, hypot, PI } = Math;
const SIZE = 128;

/** Repeatable random numbers from 0 to 1 (mulberry32). */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Most things are drawn from the front. These show more from above. */
const VIEWS = { torus: 'top', plane: 'top', snake: 'top' };
/** Outlines that nobody can tell apart: the plain one is the right answer. */
const SAME = { 'hollow-cube': 'cube', 'hollow-sphere': 'sphere' };

/** The outline of some cells, seen from the front or from above, as a picture of small pixels. */
function outline(cells, view = 'front', pixels = 96) {
  const flat = cells.map(([x, y, z]) => (view === 'top' ? [x, -y] : [x, -z])),
    x0 = min(...flat.map((c) => c[0])),
    y0 = min(...flat.map((c) => c[1])),
    w = max(...flat.map((c) => c[0])) - x0 + 1,
    h = max(...flat.map((c) => c[1])) - y0 + 1,
    f = max(1, floor(pixels / max(w, h))),
    mask = { width: w * f, height: h * f, data: new Uint8Array(w * f * h * f) };
  for (const [x, y] of flat)
    for (let v = 0; v < f; v++)
      for (let u = 0; u < f; u++) mask.data[(x - x0) * f + u + mask.width * ((y - y0) * f + v)] = 1;
  return mask;
}
/** Waves of random length and direction, about -1 to 1. */
function waves(rnd, shortest, longest) {
  const list = Array.from({ length: 5 }, () => {
    const a = rnd() * 2 * PI,
      l = shortest + rnd() * (longest - shortest);
    return [(cos(a) * 2 * PI) / l, (sin(a) * 2 * PI) / l, rnd() * 2 * PI];
  });
  return (x, y) => list.reduce((s, [a, b, c]) => s + sin(a * x + b * y + c), 0) / 2.5;
}
/** Redraw a picture by hand. strength 1 is a quick sketch, 0 a perfect copy. */
function distort(mask, rnd, { strength = 1, pen = false } = {}) {
  const { width: w, height: h } = mask,
    // Room around the picture, so that the distance to its edge is known outside too.
    pad = 40,
    size = [w + 2 * pad, 1, h + 2 * pad],
    block = new Uint8Array(size[0] * size[2]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) block[x + pad + size[0] * (y + pad)] = mask.data[x + w * y];
  const deep = distances(block, size, 0),
    out = distances(block, size, 1),
    spread = (v) => (2 * rnd() - 1) * v * strength,
    turn = spread(0.2),
    slant = spread(0.12),
    wide = Math.exp(spread(0.18)),
    // As large as the paper allows, or down to half of that, somewhere on the paper.
    room = [w * wide + abs(slant) * h, h].map(
      (v, k, [a, b]) => cos(turn) * v + abs(sin(turn)) * (k ? a : b),
    ),
    big = 0.45 + 0.4 * rnd(),
    scale = (big * SIZE) / max(...room),
    [cx, cy] = room.map((v) => SIZE / 2 + spread(0.5) * (0.92 * SIZE - scale * v)),
    wobble = [waves(rnd, 25, 80), waves(rnd, 25, 80)],
    uneven = waves(rnd, 12, 40),
    thick = spread(0.012) * max(w, h),
    line = (0.035 + 0.03 * rnd()) * max(w, h),
    data = new Uint8Array(SIZE * SIZE),
    c = cos(turn),
    s = sin(turn);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const p = (x + 0.5 - cx + wobble[0](x, y) * 2.2 * strength) / scale,
        q = (y + 0.5 - cy + wobble[1](x, y) * 2.2 * strength) / scale,
        u = (c * p + s * q + slant * q) / wide + w / 2,
        v = -s * p + c * q + h / 2,
        i = floor(u) + pad,
        j = floor(v) + pad;
      if (i < 0 || j < 0 || i >= size[0] || j >= size[2]) continue;
      const k = i + size[0] * j,
        edge =
          (block[k] ? deep[k] - 0.5 : 0.5 - out[k]) +
          thick +
          uneven(x, y) * 0.01 * strength * max(w, h);
      if (pen ? abs(edge) < line / 2 : edge > 0) data[x + SIZE * y] = 1;
    }
  for (let i = floor(rnd() * 4 * strength); i > 0; i--)
    dot(data, rnd() * SIZE, rnd() * SIZE, 0.7 + rnd() * 1.2, rnd() < 0.7 ? 1 : 0);
  return { width: SIZE, height: SIZE, data };
}
function dot(data, cx, cy, r, value) {
  for (let y = max(0, floor(cy - r)); y <= min(SIZE - 1, cy + r); y++)
    for (let x = max(0, floor(cx - r)); x <= min(SIZE - 1, cx + r); x++)
      if (hypot(x - cx, y - cy) <= r) data[x + SIZE * y] = value;
}
/** One sketch of a preset. The shape that it shows has a random number of modules. */
function sketch(id, seed, options = {}) {
  const rnd = random(seed * 7919 + [...id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7)),
    n = 64 + floor(rnd() * 449),
    { cells } = makeShape({ type: 'preset', id }, n);
  return distort(outline(cells, VIEWS[id]), rnd, options);
}
/** Something that is none of the shapes: lumps, a scribble or a jagged patch. */
function unknown(seed) {
  const rnd = random(seed * 104729 + 13),
    data = new Uint8Array(SIZE * SIZE),
    kind = floor(rnd() * 3);
  if (kind === 0)
    for (let i = 4 + floor(rnd() * 5); i > 0; i--)
      dot(
        data,
        SIZE * (0.2 + 0.6 * rnd()),
        SIZE * (0.2 + 0.6 * rnd()),
        SIZE * (0.05 + 0.12 * rnd()),
        1,
      );
  else if (kind === 1) {
    let x = SIZE * (0.3 + 0.4 * rnd()),
      y = SIZE * (0.3 + 0.4 * rnd()),
      a = rnd() * 2 * PI;
    const r = 2 + 3 * rnd();
    for (let i = 0; i < 260; i++) {
      dot(data, x, y, r, 1);
      a += (rnd() - 0.5) * 0.9;
      if (x < 15 || y < 15 || x > SIZE - 15 || y > SIZE - 15) a += 0.8;
      x += 2 * cos(a);
      y += 2 * sin(a);
    }
  } else {
    const spikes = Array.from({ length: 7 + floor(rnd() * 6) }, () => 0.12 + 0.34 * rnd());
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const u = x - SIZE / 2,
          v = y - SIZE / 2,
          t = ((Math.atan2(v, u) / (2 * PI) + 1) % 1) * spikes.length,
          i = floor(t),
          r = spikes[i] * (1 - t + i) + spikes[(i + 1) % spikes.length] * (t - i);
        if (hypot(u, v) < r * SIZE) data[x + SIZE * y] = 1;
      }
  }
  return { width: SIZE, height: SIZE, data };
}
/** Presets that a sketch can show, without those that nobody can tell from another one. */
const subjects = presets.map((p) => p.id).filter((id) => !SAME[id] && id !== 'letters');

/* For the study: how often is the first guess right, how often is the right shape among the first
 * three, and how often do the robots say that they do not know. */
const KINDS = {
  filled: { strength: 1 },
  outline: { strength: 1, pen: true },
  rough: { strength: 1.8 },
};
const jobs = (seeds = 10) => [
  ...subjects.map((id) => ({ id, seeds, cost: seeds })),
  // Drawings that show none of the shapes. The right answer is no answer.
  ...Array.from({ length: 10 }, (_, k) => ({ id: null, seeds, from: k * seeds, cost: seeds / 3 })),
];
function work({ id, seeds, from = 0 }) {
  const { identifyMask, identifyCells } = require('../src/identify');
  const count = (kind, tries, look) => {
    const row = {
      shape: id ?? 'nothing',
      kind,
      sketches: 0,
      first: 0,
      among3: 0,
      sure: 0,
      sureAndRight: 0,
    };
    for (const mask of tries) {
      const { matches, best } = look(mask),
        right = (m) => m?.id === id;
      row.sketches++;
      row.first += right(matches[0]) ? 1 : 0;
      row.among3 += matches.slice(0, 3).some(right) ? 1 : 0;
      row.sure += best ? 1 : 0;
      row.sureAndRight += best && right(best) ? 1 : 0;
    }
    return row;
  };
  const numbers = Array.from({ length: seeds }, (_, k) => from + k + 1);
  if (!id) return [count('nothing', numbers.map(unknown), identifyMask)];
  const turned = ([x, y, z], k) =>
      [
        [x, y, z],
        [-y, x, z],
        [-x, -y, z],
        [y, -x, z],
      ][k % 4],
    /** On its back, on its face and on both sides */
    lying = ([x, y, z], k) =>
      [
        [x, z, -y],
        [x, -z, y],
        [z, y, -x],
        [-z, y, x],
      ][k % 4],
    // The model stands turned by quarters, as a file from somewhere else may do.
    models = numbers.map((k) =>
      makeShape({ type: 'preset', id }, 64 + ((k * 97) % 449)).cells.map((c) => turned(c, k)),
    );
  return [
    ...Object.entries(KINDS).map(([kind, options]) =>
      count(
        kind,
        numbers.map((k) => sketch(id, k, options)),
        identifyMask,
      ),
    ),
    count('model', models, identifyCells),
    // The same models have fallen over.
    count(
      'lying',
      models.map((cells, i) => cells.map((c) => lying(c, i + (i >> 2)))),
      identifyCells,
    ),
  ];
}

module.exports = { random, outline, distort, sketch, unknown, subjects, SAME, jobs, work };
