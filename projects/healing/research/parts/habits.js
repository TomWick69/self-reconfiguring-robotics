/* Every waiting time halved and doubled. The two habits that belong to walking are part of another table, and the one
 * that only matters among the dead has nothing to do here. */
'use strict';
const { pairs, run } = require('../life'),
  { habits } = require('../../src/module');

const names = Object.keys(habits).filter((name) => !['stride', 'march', 'bare'].includes(name));
module.exports = {
  jobs: () =>
    ['none', ...names].flatMap((name) =>
      (name === 'none' ? [1] : [0.5, 2]).flatMap((factor) =>
        pairs.map((pair, i) => ({ name, factor, pair, seed: i + 1 })),
      ),
    ),
  work({ name, factor, pair: [start, target], seed }) {
    const usual = { ...habits };
    if (name !== 'none') habits[name] *= factor;
    try {
      return [
        { habit: name, factor, start, target, n: 64, seed, ...run(start, target, 64, { seed }) },
      ];
    } finally {
      Object.assign(habits, usual);
    }
  },
};
