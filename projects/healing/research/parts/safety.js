/* The safety rules switched off, one by one. What goes wrong, and how often? And with all rules: how often does
 * a piece break in a storm after a blow has broken its tree, before the alarm has reached all of it? The same
 * storms once more with the strict rule, which excludes this. */
'use strict';
const own = require('../../src/module'),
  { safety, strict, load } = require('../variants'),
  { trouble } = require('../life');

module.exports = {
  jobs: () => [
    ...['none', ...Object.keys(safety)].flatMap((name) =>
      Array.from({ length: 60 }, (_, i) => ({ name, seed: i + 1 })),
    ),
    // Every fourth life is a storm.
    ...['storm', 'strict'].flatMap((name) =>
      Array.from({ length: 2000 }, (_, i) => ({ name, seed: 4 * i + 3 })),
    ),
  ],
  work({ name, seed }) {
    const changed = name === 'strict' ? strict.lease : safety[name],
      mind = changed ? load(changed.change) : own;
    return [
      {
        off: name,
        rule: changed?.rule ?? (name === 'storm' ? 'All rules, only storms' : 'All rules'),
        seed,
        trouble: trouble(mind, seed) ?? '',
      },
    ];
  },
};
