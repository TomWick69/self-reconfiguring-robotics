/* Modules die and stay in the way, in a finished robot or in the middle of the work. The others have to notice it
 * and build around them. A robot whose drawing still fits need not move at all. */
'use strict';
const { build, whole, until, wait, pick, check, finish, shapes } = require('../life');

module.exports = {
  jobs: () =>
    [
      ...[24, 48, 96, 192].flatMap((n) => [
        { n, dead: 1, when: 'whole' },
        { n, dead: Math.round(n / 10), when: 'whole' },
      ]),
      { n: 48, dead: 5, when: 'working' },
      { n: 96, dead: 10, when: 'working' },
    ].flatMap((task) =>
      shapes.flatMap((id) =>
        [1, 2, 3].map((seed) => ({ ...task, id, seed, cost: task.n ** 2 * task.dead })),
      ),
    ),
  work({ id, n, dead, when, seed }) {
    const i = shapes.indexOf(id),
      from = when === 'whole' ? id : shapes[(5 * i + 3) % shapes.length],
      world = build(from, id, n, { seed: 1000 * seed + i });
    if (when === 'whole') until(world, whole);
    const { steps, alarms } = world.count;
    if (when === 'whole') {
      const all = world.units.slice(),
        list = new Set();
      while (list.size < dead) list.add(pick(world, all).id);
      world.kill([...list]);
    } else
      for (let k = 0; k < dead; k++) {
        wait(world, 5);
        world.kill([pick(world, world.units).id]);
      }
    wait(world, 2);
    const last = world.time - 2,
      { solved, shaken } = finish(world, 80 * n);
    check(world);
    return [
      {
        shape: id,
        n,
        dead: world.dead.size,
        when,
        seed,
        noticed: world.count.alarms > alarms,
        solved,
        /** After the last death */
        ticks: world.time - last,
        steps: world.count.steps - steps,
        moved: world.count.steps > steps,
        pieces: world.parts().length,
        shaken,
      },
    ];
  },
};
