'use strict';
/* The drawing that every module carries, and the order in which its places are filled. */
const assert = require('node:assert/strict'),
  { DIR, STEP, SPAN, HALF, CARPETS, drawing, Drawing, holders, pack } = require('../src/places'),
  { shapes, preset } = require('../research/life'),
  { dice, kinds } = require('../../shaping/research/bodies'),
  locked = require('../../shaping/tests/fixtures/locked.json');

/** How many pieces are left without some cells? Counted by plain search. */
function pieces(cells, without = null) {
  const rest = new Set(cells);
  rest.delete(without);
  let count = 0;
  for (const first of rest) {
    count++;
    const part = new Set([first]);
    for (const c of part) for (const step of STEP) if (rest.has(c + step)) part.add(c + step);
    for (const c of part) if (c !== first) rest.delete(c);
  }
  return count;
}
/** Check the order for one head: earlier places are connected, and each one can be reached from outside. */
function checkOrder(draw, head) {
  const { rank, free } = draw.order(head),
    keys = draw.cells.map(([x, y, z]) => pack(x, y, z)),
    line = keys.toSorted((a, b) => rank.get(a) - rank.get(b));
  assert.equal(line[0], keys[head]);
  assert.deepEqual(
    keys.map((key) => rank.get(key)).sort((a, b) => a - b),
    keys.map((_, i) => i + 1),
  );
  const [low, high] = [Math.min, Math.max].map((most) =>
      [0, 1, 2].map((k) => most(...draw.cells.map((cell) => cell[k]))),
    ),
    inside = (c) => {
      const cell = [c % SPAN, Math.floor(c / SPAN) % SPAN, Math.floor(c / (SPAN * SPAN))].map(
        (x) => x - HALF,
      );
      return cell.every((x, k) => x >= low[k] - (k < 2 ? 1 : 0) && x <= high[k] + 1);
    },
    built = new Set(line.slice(0, 1));
  let reached = true;
  line.slice(1).forEach((c) => {
    assert(
      STEP.some((step) => built.has(c + step)),
      'a place without an earlier neighbor',
    );
    if (reached) {
      const far = new Set([c]);
      for (const d of far)
        for (const step of STEP) if (!built.has(d + step) && inside(d + step)) far.add(d + step);
      reached = far.has(pack(low[0] - 1, low[1] - 1, low[2]));
    }
    built.add(c);
  });
  assert.equal(reached, free);
  return free;
}

let orders = 0,
  open = 0;
for (const id of shapes)
  for (const n of [16, 40]) {
    const draw = drawing(preset(id), n);
    assert.equal(draw.n, n);
    assert.equal(pieces(draw.cells.map(([x, y, z]) => pack(x, y, z))), 1);
    assert.equal(draw.foot()[2], 0);
    // The point [0, 0, 0] is the middle of the lowest layer.
    for (const k of [0, 1])
      assert(Math.abs(draw.cells.reduce((sum, cell) => sum + cell[k], 0)) <= n / 2);
    assert.equal(Math.min(...draw.cells.map((cell) => cell[2])), 0);
    for (let head = 0; head < n; head += 3) {
      assert(checkOrder(draw, head), `${id} of ${n} modules cannot be filled from outside`);
      orders++;
    }
  }
// Any body at all, also locked ones: they have no order that works from outside all the time.
const random = dice(5);
for (let i = 0; i < 60; i++) {
  const cells = Object.values(kinds)[i % 6](random, 5 + (i % 30));
  if (checkOrder(new Drawing(cells), i % cells.length)) open++;
}
for (const { cells } of Object.values(locked))
  assert.equal(checkOrder(new Drawing(cells), 10), false);

// Which cells hold others? The quick search has to agree with the plain one.
let cuts = 0;
for (let i = 0; i < 300; i++) {
  const cells = Object.values(kinds)
      [i % 5](random, 2 + (i % 25))
      .map(([x, y, z]) => pack(x, y, z)),
    set = new Set(cells),
    quick = holders(set, cells[i % cells.length]);
  for (const c of cells) {
    assert.equal(quick.has(c), pieces(set, c) > 1);
    cuts += Number(quick.has(c));
  }
}

// Plain blocks for few modules, too many modules, and shapes that nobody knows
for (const [shape, n] of [
  [preset('chair'), 15],
  [preset('chair'), 2049],
  [null, 100],
  [preset('nothing'), 30],
]) {
  const draw = drawing(shape, n);
  assert(draw.plain && draw.cells.length === n);
  const s = Math.ceil(Math.cbrt(n) - 1e-9);
  assert(draw.cells.every((cell) => cell[2] < s) && draw.has(0, 0, 0));
}
assert.equal(drawing(preset('chair'), 30).plain, false);

// Can the shape walk as it is? A wall cannot walk across itself, and somebody has to stay on the floor.
const walks = (cells) => new Drawing(cells).walks,
  box = (x, y, z) =>
    Array.from({ length: x * y * z }, (_, i) => [
      i % x,
      Math.floor(i / x) % y,
      Math.floor(i / x / y),
    ]);
assert(walks(box(6, 3, 3)) && walks(box(2, 2, 2)));
assert(!walks(box(6, 2, 4)), 'too thin for steps of two cells');
assert(!walks(box(6, 1, 4)) && !walks(box(1, 6, 4)) && !walks(box(2, 1, 1)));
assert(!walks([[0, 0, 0], ...box(5, 5, 1).map(([x, y]) => [x - 2, y - 2, 1])]));
// The two carpets are the same with x and y the other way round, and lie flat on the floor.
for (const n of [1, 2, 3, 5, 48, 512]) {
  const [first, second] = CARPETS.map((name) => drawing(name, n));
  assert.deepEqual(
    second.cells.map(([x, y, z]) => [y, x, z]),
    first.cells,
  );
  assert(first.cells.every((cell) => cell[2] === 0) && first.has(0, 0, 0));
  // Whoever walks along the rows can always leave somebody where they are.
  assert(n === 1 || first.cells.some(([x, y]) => first.has(x + 1, y, 0)));
}
assert.equal(DIR.length, STEP.length);

console.log(
  `  ${orders} orders of ${shapes.length} shapes and 60 random bodies are right, ${open} of the bodies can be filled from outside`,
);
console.log(`  ${cuts} modules that hold others are found by both searches`);
