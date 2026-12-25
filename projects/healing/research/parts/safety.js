/* The safety rules switched off, one by one. What goes wrong, and how often? */
'use strict';
const own = require('../../src/module'),
  { safety, load } = require('../variants'),
  { trouble } = require('../life');

module.exports = {
  jobs: () =>
    ['none', ...Object.keys(safety)].flatMap((name) =>
      Array.from({ length: 60 }, (_, i) => ({ name, seed: i + 1 })),
    ),
  work({ name, seed }) {
    const mind = name === 'none' ? own : load(safety[name].change);
    return [
      {
        off: name,
        rule: safety[name]?.rule ?? 'All rules',
        seed,
        trouble: trouble(mind, seed) ?? '',
      },
    ];
  },
};
