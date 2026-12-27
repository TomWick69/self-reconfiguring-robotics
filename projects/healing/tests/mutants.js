'use strict';
/* Is every safety rule needed, and do the checks notice if one is missing? Robots with a program in which
 * one rule is switched off live under hard conditions until something goes wrong. A piece that breaks
 * right after a blow has broken its tree does not count: the program promises nothing about it.
 * `node tests/mutants.js [part/parts]` */
const assert = require('node:assert/strict'),
  { safety, helpful, strict, load } = require('../research/variants'),
  { trouble } = require('../research/life');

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
// The other rules only have to load. The study measures what they are good for.
for (const { change } of Object.values(helpful)) load(change);
