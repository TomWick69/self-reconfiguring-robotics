/* The safety rules switched off, one by one. What goes wrong, and how often? And with all rules: how often does
 * a piece break in a storm that has just been cut off from its head, before the alarm has reached all of it? */
'use strict';
const own = require('../../src/module'),
  { safety, load } = require('../variants'),
  { trouble } = require('../life');

module.exports = {
  jobs: () =>
    [
      ...['none', ...Object.keys(safety)].flatMap((name) =>
        Array.from({ length: 60 }, (_, i) => ({ name, seed: i + 1 })),
      ),
      // Every fourth life is a storm.
      ...Array.from({ length: 1000 }, (_, i) => ({ name: 'storm', seed: 4 * i + 3 })),
    ],
  work({ name, seed }) {
    const mind = safety[name] ? load(safety[name].change) : own;
    return [
      {
        off: name,
        rule: safety[name]?.rule ?? (name === 'storm' ? 'All rules, only storms' : 'All rules'),
        seed,
        trouble: trouble(mind, seed) ?? '',
      },
    ];
  },
};
