/* Eleven kinds of damage. When is it noticed, and when is everything whole again? A planner that sees everything
 * gets the same pieces for comparison. */
'use strict';
const { build, whole, until, hurt, check, finish, brain, shapes } = require('../life');

const blows = [
  ['hole', 0.1],
  ['hole', 0.3],
  ['hole', 0.5],
  ['scattered', 0.1],
  ['scattered', 0.3],
  ['scattered', 0.5],
  ['slice', 0],
  ['layer', 0],
  ['head', 0],
  ['one', 0],
  ['five', 0],
];
module.exports = {
  jobs: () => [
    ...[64, 128].flatMap((n) =>
      shapes.flatMap((id) =>
        blows.flatMap(([blow, share]) =>
          [1, 2, 3].map((seed) => ({ id, n, blow, share, seed, cost: n * n })),
        ),
      ),
    ),
    // How does it grow with the number of modules?
    ...[32, 256, 512].flatMap((n) =>
      shapes.map((id) => ({ id, n, blow: 'hole', share: 0.3, seed: 1, cost: n * n })),
    ),
  ],
  work({ id, n, blow, share, seed }) {
    const world = build(id, id, n, { seed: seed * 100 + shapes.indexOf(id) });
    until(world, whole);
    const lost = hurt(world, blow, share).length;
    if (!lost || !world.units.length) return [];
    const { alarms, steps } = world.count,
      pieces = world.parts().length,
      left = world.units.length,
      begin = world.time,
      other = brain(world);
    let noticed = 0;
    while (world.count.alarms === alarms) {
      world.tick();
      if (++noticed > 9) throw Error('Nobody has noticed the damage.');
    }
    const { solved, counted, shaken } = finish(world, 40 * n);
    check(world);
    return [
      {
        shape: id,
        n,
        blow,
        share,
        seed,
        lost,
        left,
        pieces,
        noticed,
        counted: counted === null ? null : counted + noticed,
        solved,
        ticks: world.time - begin,
        steps: world.count.steps - steps,
        shaken,
        plannerTicks: other.ticks,
        plannerSteps: other.steps,
      },
    ];
  },
};
