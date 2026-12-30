/* A wall like a U lies between the robot and its goal, open toward the robot. Nobody knows of it before somebody touches
 * it. The straight way ends in the pocket, so the robot has to go back first. The same walk without a wall tells what
 * this costs. */
'use strict';
const { build, whole, until, check, finish, shapes, middle, preset } = require('../life');
/** So deep is the pocket, and so far is it from the robot to the wall and from the wall to the goal. */
const DEEP = 6,
  FAR = 3,
  BEYOND = 10;

module.exports = {
  jobs: () =>
    [32, 64, 128].flatMap((n) =>
      shapes.flatMap((id) =>
        // The wall is 7, 13 or 19 cells wide. 0 means that there is none.
        [0, 3, 6, 9].map((half) => ({ id, n, half, cost: n * n * (1 + half) })),
      ),
    ),
  work({ id, n, half }) {
    const world = build(id, id, n, { seed: 10 * shapes.indexOf(id) + half });
    until(world, whole);
    const [x, y] = middle(world.units),
      mouth = Math.max(...world.units.map((u) => u.cell[0])) + FAR,
      goal = [mouth + DEEP + BEYOND, y],
      wall = [];
    if (half) {
      for (let k = -half; k <= half; k++) wall.push([mouth + DEEP, y + k, 0]);
      for (let k = 0; k < DEEP; k++) wall.push([mouth + k, y - half, 0], [mouth + k, y + half, 0]);
      world.kill(world.add(wall));
    }
    world.wish(preset(id), world.units[0].id, goal);
    const begin = world.time,
      { steps } = world.count,
      { solved } = finish(world, 100 * n);
    check(world);
    const [a, b] = middle(world.units);
    return [
      {
        shape: id,
        n,
        wide: half && 2 * half + 1,
        cells: goal[0] - x,
        /** The shortest way for a single cell around the wall */
        around: goal[0] - x + (half && 2 * (half + 1)),
        solved,
        ticks: world.time - begin,
        steps: world.count.steps - steps,
        off: Math.max(Math.abs(a - goal[0]), Math.abs(b - goal[1])),
      },
    ];
  },
};
