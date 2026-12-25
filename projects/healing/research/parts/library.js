/* Every shape that the shape maker knows, each one made from another one. */
'use strict';
const { presets, library } = require('../../../shaping/src/shapes'),
  { run } = require('../life');

module.exports = {
  jobs() {
    const ids = [...presets, ...library].map(({ id }) => id);
    return [64, 128].flatMap((n) =>
      ids.map((id, i) => ({
        from: ids[(i * 311 + 77) % ids.length],
        id,
        n,
        seed: i + 1,
        cost: n * n,
      })),
    );
  },
  work: ({ from, id, n, seed }) => [
    { start: from, target: id, n, seed, ...run(from, id, n, { seed }) },
  ],
};
