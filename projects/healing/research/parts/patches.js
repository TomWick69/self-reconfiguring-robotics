/* What does it bring to keep the old drawing after a small loss? The same small wounds as in the test of healing, but
 * the robot makes a new drawing every time. */
'use strict';
const { wounds, load } = require('../variants'),
  own = require('../../src/module'),
  { build, whole, until, hurt, check, finish, shapes } = require('../life');

module.exports = {
  jobs: () =>
    [64, 128].flatMap((n) =>
      shapes.flatMap((id) =>
        ['one', 'head', 'five'].flatMap((blow) =>
          [1, 2, 3].flatMap((seed) =>
            [true, false].map((patch) => ({ id, n, blow, seed, patch, cost: n * n })),
          ),
        ),
      ),
    ),
  work({ id, n, blow, seed, patch }) {
    const mind = patch ? own : load(wounds.patch.change),
      world = build(id, id, n, { seed: seed * 100 + shapes.indexOf(id), mind });
    until(world, whole);
    const lost = hurt(world, blow).length,
      begin = world.time,
      { steps } = world.count,
      { solved } = finish(world, 40 * n);
    check(world);
    return [
      {
        shape: id,
        n,
        blow,
        seed,
        patch,
        lost,
        solved,
        ticks: world.time - begin,
        steps: world.count.steps - steps,
      },
    ];
  },
};
