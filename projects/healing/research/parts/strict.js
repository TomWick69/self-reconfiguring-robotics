/* The price of the strict rule, by which nobody goes without a heartbeat of the same tick. It works as long as the
 * beat gets through the whole robot within one tick. So this depends on the size and on the rounds of talk. */
'use strict';
const own = require('../../src/module'),
  { strict, load } = require('../variants'),
  { pairs, run } = require('../life');

module.exports = {
  jobs: () =>
    ['usual', 'strict'].flatMap((rule) =>
      [
        { n: 32, talk: 24, loss: 0 },
        { n: 64, talk: 24, loss: 0 },
        { n: 128, talk: 24, loss: 0 },
        { n: 64, talk: 24, loss: 0.3 },
        { n: 64, talk: 24, loss: 0.6 },
        { n: 64, talk: 96, loss: 0 },
        { n: 128, talk: 96, loss: 0 },
      ].flatMap((task) =>
        pairs.map((pair, i) => ({
          ...task,
          rule,
          pair,
          seed: i + 1,
          cost: task.n ** 2 * (rule === 'strict' ? 9 : 1),
        })),
      ),
    ),
  work({ rule, pair: [start, target], n, talk, loss, seed }) {
    const mind = rule === 'strict' ? load(strict.lease.change) : own;
    // After 8n ticks the head begins to doubt. Whoever is not finished soon after that needs luck.
    return [
      {
        rule,
        start,
        target,
        n,
        talk,
        loss,
        seed,
        ...run(start, target, n, { seed, mind, talk, loss }, 12 * n),
      },
    ];
  },
};
