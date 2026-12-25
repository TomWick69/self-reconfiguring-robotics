/* Robots are cut in two. Both halves become whole, meet again, and are one. */
'use strict';
const { build, whole, until, split, check, middle, preset, shapes } = require('../life');

module.exports = {
  jobs: () => shapes.flatMap((id) => [1, 2, 3].map((seed) => ({ id, seed }))),
  work({ id, seed }) {
    const n = 96,
      world = build(id, id, n, { seed });
    until(world, whole);
    const lost = split(world, 16).length,
      pieces = world.parts().length,
      cut = world.time;
    until(world, whole);
    const alone = world.time - cut,
      goal = middle(world.units),
      begin = world.time;
    for (const [first] of world.parts()) world.wish(preset(id), first.id, goal);
    until(world, () => world.parts().length === 1);
    const touched = world.time - begin;
    until(world, whole);
    const { modules } = check(world);
    return [
      {
        shape: id,
        n,
        seed,
        lost,
        pieces,
        alone,
        touched,
        together: world.time - begin,
        left: modules,
      },
    ];
  },
};
