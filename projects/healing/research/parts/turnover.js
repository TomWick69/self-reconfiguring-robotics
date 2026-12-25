/* A robot that never gets any peace: every so many ticks it loses a module, and a new one comes. */
'use strict';
const { build, whole, until, hurt, pick, check, shapes } = require('../life');

const sides = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
  ],
  length = 600;
module.exports = {
  jobs: () =>
    [2, 4, 6, 8, 12, 16, 24, 32, 48, 64].flatMap((every) =>
      shapes.map((id, i) => ({ id, every, seed: i + 1 })),
    ),
  work({ id, every, seed }) {
    const n = 64,
      world = build(id, id, n, { seed });
    until(world, whole);
    let home = 0,
      complete = 0,
      blows = 0;
    for (let t = 1; t <= length; t++) {
      if (t % every === 0) {
        blows++;
        hurt(world, 'hole', 1 / world.units.length);
        for (let tries = 0; world.units.length < n && tries < 500; tries++) {
          const u = pick(
              world,
              world.units.filter((u) => !u.path),
            ),
            side = pick(world, sides);
          try {
            world.add([u.cell.map((x, k) => x + side[k])]);
          } catch {}
        }
      }
      world.tick();
      // The share of all modules that are at home in the largest piece
      const [part] = world.parts().sort((a, b) => b.length - a.length);
      home += part.filter((u) => u.m.set).length / n;
      complete += Number(whole(world));
    }
    check(world);
    return [{ shape: id, n, every, seed, blows, home: home / length, complete: complete / length }];
  },
};
