'use strict';
/* The drawing that every module carries, and the order in which its places are filled. */
const assert = require('node:assert/strict'),
  { DIR, STEP, drawing, Drawing, holders, pack } = require('../src/places'),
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
      const cell = [c % 1024, Math.floor(c / 1024) % 1024, Math.floor(c / 1048576)].map(
        (x) => x - 512,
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
  [preset('chair'), 513],
  [null, 100],
  [preset('nothing'), 30],
]) {
  const draw = drawing(shape, n);
  assert(draw.plain && draw.cells.length === n);
  const s = Math.ceil(Math.cbrt(n) - 1e-9);
  assert(draw.cells.every((cell) => cell[2] < s) && draw.has(0, 0, 0));
}
assert.equal(drawing(preset('chair'), 30).plain, false);

// Can the shape walk as it is? A wall can walk along itself, but not across.
const wall = new Drawing(Array.from({ length: 24 }, (_, i) => [i % 6, 0, Math.floor(i / 6)]));
assert.deepEqual(
  [
    [9, 0],
    [-9, 0],
    [0, 9],
    [5, 5],
  ].map((goal) => wall.walks(goal)),
  [true, true, false, false],
);
const top = new Drawing([
  [0, 0, 0],
  [0, 0, 1],
  [1, 0, 1],
  [0, 1, 1],
  [-1, 0, 1],
  [0, -1, 1],
]);
assert.equal(top.walks([4, 0]), false);
assert.equal(DIR.length, STEP.length);

console.log(
  `  ${orders} orders of ${shapes.length} shapes and 60 random bodies are right, ${open} of the bodies can be filled from outside`,
);
console.log(`  ${cuts} modules that hold others are found by both searches`);
