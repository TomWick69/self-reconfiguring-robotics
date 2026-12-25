'use strict';
/* Is every safety rule needed, and do the checks notice if one is missing? Robots with a program in which
 * one rule is switched off live under hard conditions until something goes wrong.
 * `node tests/mutants.js [part/parts]` */
const assert = require('node:assert/strict'),
  { safety, helpful, load } = require('../research/variants'),
  { trouble } = require('../research/life');

const [part, parts] = (process.argv[2] ?? '0/1').split('/').map(Number),
  seeds = Array.from({ length: 60 }, (_, i) => i + 1),
  own = require('../src/module');
for (const seed of seeds.filter((seed) => seed % parts === part))
  assert.equal(trouble(own, seed), null, 'the real program fails with seed ' + seed);
Object.entries(safety).forEach(([name, { rule, change }], i) => {
  if (i % parts !== part) return;
  const mind = load(change),
    seed = seeds.find((seed) => trouble(mind, seed));
  assert(seed, `Nobody notices that the rule "${name}" is missing.`);
  console.log(`  without "${rule}": ${trouble(mind, seed)}, robot ${seed}`);
});
// The other rules only have to load. The study measures what they are good for.
for (const { change } of Object.values(helpful)) load(change);
