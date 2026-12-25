/* Fewer or more rounds of messages in every tick. */
'use strict';
const { pairs, run } = require('../life'),
  { SHAKE } = require('../../src/module');

module.exports = {
  jobs: () =>
    [2, 4, 8, 12, 16, 24, 32, 48, 64, 96].flatMap((talk) =>
      pairs.map((pair, i) => ({ pair, talk, seed: i + 1, cost: 50 / talk + talk / 24 })),
    ),
  work: ({ pair: [start, target], talk, seed }) => [
    {
      start,
      target,
      n: 64,
      talk,
      rounds: talk + SHAKE,
      seed,
      ...run(start, target, 64, { seed, talk }),
    },
  ],
};
