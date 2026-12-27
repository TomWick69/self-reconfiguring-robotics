'use strict';
/* Modules that die and stay in the way. The others have to notice it, plan around them and get finished. The
 * auditor replays every life, and some modules live again in a box, with nothing but what they have felt.
 * `node tests/dead.js group [part/parts]` */
const assert = require('node:assert/strict'),
  life = require('../research/life'),
  { inspect, bare } = require('./box'),
  { CARPETS, drawing, fit, holders, pack, rope } = require('../src/places');
const { build, whole, until, wait, pick, check, median, preset, shapes, shapeOf, middle } = life;

const [group = '', share = '0/1'] = process.argv.slice(2),
  [part, parts] = share.split('/').map(Number),
  say = (text) => console.log('  ' + text);
const mine = (list) => list.filter((_, i) => i % parts === part);

/** Everybody is done, or has at least nothing better to do. */
function ends(world, n) {
  const ticks = until(world, whole, 80 * n);
  check(world);
  return ticks;
}
/** The same life once more, module by module in a box. */
const mind = bare(require.resolve('../src/module')),
  boxed = ({ log, tape, time, talk, seed }) =>
    inspect({ log, tape: /** @type {any[]} */ (tape), ticks: time, talk, seed }, shapeOf, mind);

const groups = {
  /** One module dies in a finished robot. If the others still hang together, nobody has to move. */
  one() {
    const ticks = [];
    let still = 0;
    for (const [i, id] of mine([...shapes.entries()]))
      for (let seed = 1; seed <= 3; seed++) {
        const world = build(id, id, 64, { seed: 10 * seed + i, loss: seed === 3 ? 0.3 : 0 });
        until(world, whole);
        const steps = world.count.steps,
          [lost] = [world.kill([pick(world, world.units).id])],
          together = world.parts().length === 1 && !lost.length;
        assert.equal(world.dead.size, 1);
        wait(world, 2);
        assert(world.count.alarms > 0, 'nobody has noticed the death');
        ticks.push(2 + ends(world, 64));
        if (together) assert.equal(world.count.steps, steps, id + ' moves without need');
        if (!lost.length && world.count.steps === steps) still++;
      }
    say(
      `${ticks.length} robots with a dead module are whole again: median ${median(ticks)} ticks, longest ${Math.max(...ticks)}. In ${still} of them nobody had to move`,
    );
  },
  /** Six die at once, in robots of different sizes. */
  many() {
    for (const n of [24, 48, 96]) {
      const ticks = [];
      for (const [i, id] of mine([...shapes.entries()])) {
        const world = build(id, id, n, { seed: 40 + i, loss: i % 3 ? 0 : 0.2 });
        until(world, whole);
        world.kill(Array.from({ length: 6 }, () => pick(world, world.units).id));
        wait(world, 3);
        ticks.push(3 + ends(world, n));
      }
      say(
        `${ticks.length} robots of ${n}, up to six dead: median ${median(ticks)} ticks, longest ${Math.max(...ticks)}`,
      );
    }
  },
  /** A cell with the dead around it that nobody can enter: it has to be taken already, or the shape goes elsewhere. */
  shut() {
    const dead = [
        [1, 2, 0],
        [-1, 0, 0],
        [1, 1, 1],
        [0, 1, 1],
        [1, 0, 0],
      ],
      made = fit(preset('hollow-sphere'), 43, 47, dead);
    assert.deepEqual([...(made?.shut ?? [])], [pack(0, 1, 0)]);
    // The robot of this cell once tried for ever to fill it.
    const i = shapes.indexOf('hollow-sphere'),
      world = build(shapes[(5 * i + 3) % shapes.length], 'hollow-sphere', 48, { seed: 3000 + i });
    for (let k = 0; k < 5; k++) {
      wait(world, 5);
      world.kill([pick(world, world.units).id]);
    }
    wait(world, 2);
    const ticks = until(world, whole, 480);
    check(world);
    say(`a hollow sphere with a cell that nobody can enter is whole after ${ticks} ticks`);
  },
  /** Again and again somebody dies in the middle of the work, also while it moves. */
  work() {
    const ticks = [];
    let moving = 0;
    for (const [i, id] of mine([...shapes.entries()])) {
      const other = shapes[(5 * i + 3) % shapes.length],
        world = build(id, other, 48, { seed: i + 1, loss: i % 2 ? 0.2 : 0 });
      for (let k = 0; k < 4; k++) {
        wait(world, 7);
        const movers = world.units.filter((u) => u.path),
          u = pick(world, movers.length && k % 2 ? movers : world.units);
        if (u.path) moving++;
        world.kill([u.id]);
        check(world);
      }
      ticks.push(28 + ends(world, 48));
    }
    say(
      `${ticks.length} robots lose four each while they work, ${moving} of these on the move: median ${median(ticks)} ticks`,
    );
  },
  /** Somebody dies at the thinnest place, so that a part stands on the dead one alone. */
  thin() {
    let cut = 0,
      down = 0;
    for (const [i, id] of mine([...shapes.entries()]))
      for (const n of [40, 72]) {
        const world = build(id, id, n, { seed: 70 + i });
        until(world, whole);
        const keys = new Set(world.units.map((u) => u.key)),
          head = world.units.find((u) => u.m.rank === 1),
          thin = holders(keys, head.key),
          list = world.units.filter((u) => thin.has(u.key) && u.cell[2]);
        if (!list.length) continue;
        world.kill([pick(world, list).id]);
        const high = world.parts().some((list) => list.every((u) => u.cell[2]));
        ends(world, n);
        cut++;
        if (high) {
          down++;
          const stuck = world.parts().filter((list) => list.every((u) => u.cell[2]));
          assert(
            stuck.every((list) => list.length < 4),
            id + ' does not get down',
          );
        }
      }
    say(`${cut} robots break at their thinnest place, ${down} times a part has to climb down`);
  },
  /** Robots walk away from their dead, and around those that lie on the way. */
  walk() {
    const ticks = [];
    for (const [i, id] of mine([...shapes.entries()])) {
      const world = build(id, id, 48, { seed: 90 + i });
      until(world, whole);
      const at = middle(world.units),
        goal = [at[0] + 14, at[1] + (i % 5) - 2],
        wall = Array.from({ length: 5 }, (_, k) => [at[0] + 8, at[1] - 2 + k, 0]).filter(
          ([x, y, z]) => !world.there(pack(x, y, z)),
        );
      // A low wall that never belonged to the robot
      world.kill(world.add(wall));
      world.wish(preset(id), world.units[0].id, goal);
      wait(world, 10);
      world.kill([pick(world, world.units).id]);
      ticks.push(10 + ends(world, 48));
      const far = middle(world.units).map((v, k) => Math.abs(v - goal[k]));
      assert(Math.max(...far) < 7, `${id} stops ${far} cells before the goal`);
    }
    say(`${ticks.length} robots walk over a wall of dead modules: median ${median(ticks)} ticks`);
  },
  /** Do the modules know of the dead only what they feel and what the others tell them? */
  box() {
    let boards = 0;
    for (const i of mine([0, 1, 2, 3, 4, 5, 6, 7])) {
      const world = build(shapes[2 * i], shapes[2 * i + 1], 30, {
        seed: i + 1,
        loss: i % 2 ? 0.2 : 0,
        tape: true,
      });
      for (let k = 0; k < 3; k++) {
        wait(world, 9);
        world.kill([pick(world, world.units).id]);
      }
      wait(world, 30);
      check(world);
      boards += boxed(world).boards;
    }
    say(`${boards} boards of modules in a box are the same`);
  },
  /** The drawings around dead modules. */
  drawings() {
    let count = 0,
      none = 0;
    for (const id of shapes)
      for (const n of [16, 50, 130]) {
        const whole_ = drawing(preset(id), n + 1),
          { cells } = whole_;
        for (let i = 0; i < cells.length; i += 7) {
          const made = fit(preset(id), n, n, [cells[i]]);
          if (!made) {
            none++;
            continue;
          }
          const { draw, size } = made;
          assert.equal(draw.cells.length, n);
          assert(!draw.has(cells[i][0], cells[i][1], cells[i][2]), 'a place for two');
          assert(size === n || size === n + 1);
          const { rank } = draw.order(0);
          assert.equal(rank.size, n);
          count++;
        }
      }
    // A carpet flows around a wall, stays in one piece and loses nobody.
    for (const name of CARPETS)
      for (const n of [9, 40, 100]) {
        const wall = Array.from({ length: 30 }, (_, k) => [2, k - 20, 0]),
          { draw } = fit(name, n, n, wall);
        assert.equal(draw.cells.length, n);
        assert(draw.possible && !wall.some(([x, y, z]) => draw.has(x, y, z)));
      }
    for (const side of [-1, 0, 3]) {
      const { cells } = rope(6, side);
      assert.equal(new Set(cells.map(String)).size, 6);
      assert.deepEqual(cells[0], [0, 0, 5]);
    }
    say(`${count} drawings leave a place to a dead module, ${none} times it has to stay outside`);
  },
};
assert(groups[group], 'Choose one of: ' + Object.keys(groups).join(', '));
groups[group]();
