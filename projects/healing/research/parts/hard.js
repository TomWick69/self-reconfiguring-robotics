/* Random bodies, and locked ones in which every module that one can see holds others. */
'use strict';
const { dice, kinds } = require('../../../shaping/research/bodies'),
  locked = require('../../../shaping/tests/fixtures/locked.json'),
  { shapes, run, ground } = require('../life');

const names = Object.keys(kinds);
module.exports = {
  jobs: () => [
    ...names.flatMap((kind) =>
      Array.from({ length: 60 }, (_, i) => ({ kind, seed: i + 1, cost: 1 })),
    ),
    ...Object.keys(locked).flatMap((kind) =>
      shapes.flatMap((id) => [1, 2, 3].map((seed) => ({ kind, id, seed, cost: 9 }))),
    ),
  ],
  work({ kind, id, seed }) {
    const random = dice(seed * 7919 + names.indexOf(kind)),
      cells = locked[kind]?.cells ?? kinds[kind](random, 24 + Math.floor(random() * 73)),
      target = id ?? shapes[Math.floor(random() * shapes.length)],
      n = cells.length,
      name = locked[kind] ? 'locked ' + kind : kind;
    return [{ kind: name, target, n, seed, ...run(ground(cells), target, n, { seed }) }];
  },
};
