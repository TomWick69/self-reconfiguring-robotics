/* From shape to shape: the same 54 pairs as in the study of the shaping project, so both can be compared. */
'use strict';
const { pairs, level, run } = require('../life');

const times = (seeds, pair, n) =>
  Array.from({ length: seeds }, (_, i) => ({ pair, n, seed: i + 1, cost: n * n }));
module.exports = {
  jobs: () => [
    ...[32, 64, 128].flatMap((n) => pairs.flatMap((pair) => times(3, pair, n))),
    ...pairs.slice(0, 18).flatMap((pair) => times(2, pair, 256)),
    ...['sphere', 'heart', 'chair', 'hollow-sphere'].flatMap((id) => times(3, ['cube', id], 512)),
  ],
  work: ({ pair: [start, target], n, seed }) => [
    { start, target, class: level(start, target), n, seed, ...run(start, target, n, { seed }) },
  ],
};
