/* Tick by tick through four lives, for the pictures. */
'use strict';
const { build, whole, hurt, split, check, middle, preset } = require('../life');

module.exports = {
  jobs: () => [
    { id: 'chair', n: 128, blow: 'hole' },
    { id: 'heart', n: 128, blow: 'slice' },
    { id: 'hand', n: 256, blow: 'scattered' },
    { id: 'bridge', n: 256, blow: 'split' },
  ],
  work({ id, n, blow }) {
    const world = build('cube', id, n, { seed: 3 }),
      rows = [],
      look = () => {
        const { units } = world,
          count = (test) => units.filter(test).length;
        rows.push({
          shape: id,
          blow,
          tick: world.time,
          modules: units.length,
          pieces: world.parts().length,
          home: count((u) => u.m.go && u.m.set),
          counting: count((u) => !u.path && !u.m.go),
          moving: count((u) => u.path !== null),
          steps: world.count.steps,
        });
      },
      on = () => {
        look();
        while (!whole(world)) {
          world.tick();
          look();
        }
        for (let k = 0; k < 6; k++) {
          world.tick();
          look();
        }
      };
    on();
    if (blow === 'split') split(world, 20);
    else hurt(world, blow, 0.35);
    on();
    if (world.parts().length > 1) {
      const goal = middle(world.units);
      for (const [first] of world.parts()) world.wish(preset(id), first.id, goal);
      world.tick();
      on();
    }
    check(world);
    return rows;
  },
};
