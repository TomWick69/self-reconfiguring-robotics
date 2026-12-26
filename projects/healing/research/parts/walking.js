/* How fast do robots walk? Normally they choose between their own shape and a flat carpet. Here they are also
 * told what to do: `never` a carpet if the shape can walk at all, or `always` one. */
'use strict';
const { build, whole, until, check, middle, preset, shapes } = require('../life'),
  { habits } = require('../../src/module'),
  { CARPETS } = require('../../src/places');

const rules = { free: habits.march, never: Infinity, always: 0 },
  walkers = ['cube', 'sphere', 'slab', 'dome', 'hollow-cube', 'staircase'];
module.exports = {
  jobs: () => [
    ...[27, 64, 125, 250].flatMap((n) =>
      shapes.map((id) => ({ id, n, cells: 30, rule: 'free', cost: n * n * 30 })),
    ),
    ...[27, 64, 125].flatMap((n) =>
      walkers.flatMap((id) =>
        [6, 9, 12, 16, 24, 48].flatMap((cells) =>
          ['never', 'always'].map((rule) => ({ id, n, cells, rule, cost: n * n * cells })),
        ),
      ),
    ),
  ],
  work({ id, n, cells, rule }) {
    const usual = habits.march;
    habits.march = rules[rule];
    try {
      const world = build(id, id, n, { seed: 5 });
      until(world, whole);
      const [x, y] = middle(world.units),
        goal = [x + cells, y],
        { steps } = world.count,
        begin = world.time;
      world.wish(preset(id), 0, goal);
      let carpet = false;
      const there = () => {
        carpet ||= world.units.some((u) => CARPETS.includes(u.m.plan?.shape));
        return whole(world) && world.units.every((u) => u.m.plan.version === 2);
      };
      until(world, there, 100 * n + 100 * cells);
      check(world);
      if (String(middle(world.units)) !== String(goal)) throw Error(id + ' missed its goal');
      const ticks = world.time - begin;
      return [
        {
          shape: id,
          n,
          cells,
          rule,
          carpet,
          ticks,
          steps: world.count.steps - steps,
          perCell: ticks / cells,
        },
      ];
    } finally {
      habits.march = usual;
    }
  },
};
