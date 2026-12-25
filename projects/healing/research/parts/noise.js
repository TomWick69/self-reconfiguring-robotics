/* Up to nine of ten readings fail. */
'use strict';
const { pairs, run } = require('../life');

const shares = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
module.exports = {
  jobs: () =>
    shares.flatMap((loss) =>
      pairs.map((pair, i) => ({ pair, loss, seed: i + 1, cost: 1 / (1.05 - loss) })),
    ),
  work: ({ pair: [start, target], loss, seed }) => [
    { start, target, n: 64, loss, seed, ...run(start, target, 64, { seed, loss }) },
  ],
};
