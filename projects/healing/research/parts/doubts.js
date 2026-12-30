/* When does a robot among the dead believe that nobody gets to a place? One dead module lies beside it, and most
 * readings fail. The program gives a place up only while somebody cries for a way. An earlier version did not ask for
 * that. For every place that is given up we look at the whole world: could one of those who are not at home walk there
 * if all others rested? */
'use strict';
const { doubts, load } = require('../variants'),
  own = require('../../src/module'),
  { DIR, pack } = require('../../src/places'),
  { build, whole, wait, check, pairs } = require('../life');
const plus = (a, b) => a.map((v, k) => v + b[k]);
/** Can somebody who is not at home get to this cell while all others rest? */
function reached(world, cell) {
  const goal = pack(...cell),
    all = new Set(world.units.map((u) => u.key));
  for (const u of world.units) {
    if (u.m.set && !u.m.leave) continue;
    const rest = new Set(all).difference(new Set([u.key])),
      free = (c) => c[2] >= 0 && !rest.has(pack(...c)) && !world.dead.has(pack(...c)),
      seen = new Set([u.key]),
      list = [u.cell];
    for (const at of list) {
      if (pack(...at) === goal) return true;
      for (const d of DIR) {
        if (!rest.has(pack(...plus(at, d)))) continue;
        for (const e of DIR) {
          if (e.some((v, k) => v && d[k])) continue;
          const side = plus(at, e),
            corner = plus(side, d),
            next = rest.has(pack(...corner)) ? side : corner;
          if (!free(side) || !free(next) || seen.has(pack(...next))) continue;
          seen.add(pack(...next));
          list.push(next);
        }
      }
    }
  }
  return false;
}

module.exports = {
  jobs: () =>
    [0.5, 0.8].flatMap((loss) =>
      pairs.flatMap(([from, to], i) =>
        [true, false].map((cry) => ({ from, to, i, loss, cry, cost: loss })),
      ),
    ),
  work({ from, to, i, loss, cry }) {
    const n = 24,
      world = build(from, to, n, {
        seed: i + 1,
        loss,
        mind: cry ? own : load(doubts.cry.change),
      }),
      feet = world.units.filter((u) => !u.cell[2]),
      beside = feet
        .flatMap(({ cell }) => DIR.slice(0, 4).map((step) => plus(cell, step)))
        .filter((cell) => !world.there(pack(...cell)));
    world.kill(world.add([beside[i % beside.length]]));
    const begin = world.time;
    let given = 0,
      wrong = 0;
    wait(world, 2);
    while (!whole(world) && world.time - begin < 40 * n) {
      world.tick();
      const places = new Map();
      for (const { m, cell } of world.units)
        for (const c of m.dead)
          if (c.bad && c.t === world.time - 1) {
            const at = [cell[0] + c.x - m.x, cell[1] + c.y - m.y, cell[2] + c.z - m.z];
            places.set(pack(...at), at);
          }
      given += places.size;
      for (const at of places.values()) wrong += Number(reached(world, at));
    }
    check(world);
    return [
      {
        start: from,
        target: to,
        n,
        loss,
        cry,
        given,
        wrong,
        solved: whole(world),
        ticks: world.time - begin,
      },
    ];
  },
};
