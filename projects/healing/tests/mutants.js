'use strict';
/* Is every safety rule needed, and do the checks notice if one is missing? Robots with a program in which
 * one rule is switched off live under hard conditions until something goes wrong. A piece that breaks
 * right after a blow has broken its tree does not count: the program promises nothing about it.
 * `node tests/mutants.js [part/parts]` */
const assert = require('node:assert/strict'),
  { safety, helpful, strict, load } = require('../research/variants'),
  { trouble, build, wait, check } = require('../research/life');

const [part, parts] = (process.argv[2] ?? '0/1').split('/').map(Number),
  seeds = Array.from({ length: 60 }, (_, i) => i + 1),
  /** Some rules matter only in one of a hundred lives. These are such lives. */
  rare = { missed: [175, 439, 751] },
  /** Storms in which a piece breaks once more right after a blow. */
  broken = [575, 719, 727],
  own = require('../src/module');
for (const seed of [...seeds, ...Object.values(rare).flat()].filter(
  (seed) => seed % parts === part,
))
  assert([null, 'cut'].includes(trouble(own, seed)), 'the real program fails with seed ' + seed);
Object.entries(safety).forEach(([name, { rule, change }], i) => {
  if (i % parts !== part) return;
  const mind = load(change),
    seed = [...(rare[name] ?? []), ...seeds].find(
      (seed) => ![null, 'cut'].includes(trouble(mind, seed)),
    );
  assert(seed, `Nobody notices that the rule "${name}" is missing.`);
  console.log(`  without "${rule}": ${trouble(mind, seed)}, robot ${seed}`);
});
// With the strict rule no piece breaks in these storms.
for (const seed of broken.filter((_, i) => i % parts === part)) {
  assert.equal(trouble(own, seed), 'cut', 'robot ' + seed);
  assert.equal(trouble(load(strict.lease.change), seed), null, 'robot ' + seed);
  console.log(`  with "${strict.lease.rule}": robot ${seed} stays whole`);
}
/**
 * Flat rings that lose one module right before the start signal: width, depth, rounds of talk, lost readings, the
 * moment of the blow, and pairs of a robot and the module that it loses. The ring is still in one piece, but its tree
 * is not. Whoever waits behind the gap for the signal has not heard anything in this tick, and its last beat is a 0,
 * just as the first beat of those who have started. A strict rule that takes the one for the other breaks these rings.
 */
const early = [
    {
      w: 8,
      h: 4,
      talk: 12,
      loss: 0.3,
      at: 5,
      blows: [
        [217, 17],
        [261, 19],
        [303, 3],
      ],
    },
    {
      w: 12,
      h: 4,
      talk: 24,
      loss: 0.5,
      at: 6,
      blows: [
        [195, 5],
        [241, 20],
        [318, 3],
        [750, 9],
        [1368, 2],
        [1536, 5],
        [1582, 20],
        [1582, 26],
        [1680, 27],
        [1700, 26],
        [1855, 10],
        [1929, 3],
        [2302, 6],
        [2490, 26],
        [2666, 27],
        [2779, 6],
        [3153, 7],
        [3204, 5],
        [3477, 5],
        [3477, 1],
        [3477, 4],
        [3614, 26],
        [3722, 26],
        [3917, 24],
        [3949, 1],
      ],
    },
  ],
  /** @type {[string, string][]} */
  careless = strict.lease.change.map(([from, to]) => [from, to.replace('!b.go || ', '')]);
/** Does this ring hold together in the first three ticks after the blow? */
const holds = ({ w, h, talk, loss, at }, [seed, id], mind) => {
  const cells = Array.from({ length: w * h }, (_, i) => [i % w, Math.floor(i / w), 0]).filter(
      ([x, y]) => !x || !y || x === w - 1 || y === h - 1,
    ),
    // The modules get their numbers row by row, first along y.
    world = build(
      cells.sort((a, b) => a[0] - b[0] || a[1] - b[1]),
      ['cube', 'sphere', 'slab'][seed % 3],
      cells.length,
      { seed, talk, loss, mind },
    );
  wait(world, at);
  world.remove([id]);
  try {
    wait(world, 3);
    check(world);
    return true;
  } catch (error) {
    if (error.code !== 'apart') throw error;
    return false;
  }
};
if (!part) {
  let count = 0;
  for (const { blows, ...ring } of early)
    for (const blow of blows) {
      assert(!holds(ring, /** @type {[number, number]} */ (blow), load(careless)), 'ring ' + blow);
      assert(
        holds(ring, /** @type {[number, number]} */ (blow), load(strict.lease.change)),
        'ring ' + blow,
      );
      count++;
    }
  console.log(`  ${count} rings that are hit right before the start signal hold together`);
}
// The other rules only have to load. The study measures what they are good for.
for (const { change } of Object.values(helpful)) load(change);
