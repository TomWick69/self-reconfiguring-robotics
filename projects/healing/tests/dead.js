'use strict';
/* Modules that die and stay in the way. The others have to notice it, plan around them and get finished. The
 * auditor replays every life, and some modules live again in a box, with nothing but what they have felt.
 * `node tests/dead.js group [part/parts]` */
const assert = require('node:assert/strict'),
  life = require('../research/life'),
  { inspect, bare } = require('./box'),
  { DIR, CARPETS, HEAP, Drawing, drawing, fit, holders, pack, rope } = require('../src/places'),
  { Floor } = require('../src/floor'),
  { World } = require('../src/world'),
  { choice } = require('../src/module');
const { build, whole, until, wait, pick, hurt, check, median, preset, shapes, shapeOf, middle } =
  life;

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
  /** Small worlds in which the dead are in the way, built by hand. Each one was once too much for the robot. */
  traps() {
    // The dead enclose a hole in the middle of a flat robot, so there is no room for a carpet that begins there.
    const square = Array.from({ length: 25 }, (_, i) => [(i % 5) - 2, Math.floor(i / 5) - 2, 0]),
      ring = square.filter(([x, y]) => x || y),
      world = build(ring, null, 0, { seed: 5 });
    world.kill(
      world.units.filter(({ cell: [x, y] }) => Math.abs(x) + Math.abs(y) === 1).map((u) => u.id),
    );
    world.wish(preset('cube'), world.units[0].id, [20, 2]);
    ends(world, 24);
    const far = middle(world.units).map((v, k) => Math.abs(v - [20, 2][k]));
    assert(Math.max(...far) < 5, `it stops ${far} cells before the goal`);

    // A dead module that just hangs on the robot holds nobody. The robot must not let go of the dead column.
    const pillar = [0, 1, 2, 3].map((z) => [0, 0, z]),
      body = [
        [0, 0, 4],
        [1, 0, 4],
        [1, 0, 3],
        [2, 0, 3],
        [3, 0, 3],
      ];
    let down = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const hanging = build([...pillar, ...body], null, 0, { seed });
      hanging.kill([0, 1, 2, 3, 8]);
      hanging.wish(preset('cube'));
      wait(hanging, 200);
      check(hanging);
      if (hanging.units.some((u) => !u.cell[2])) down++;
    }
    assert.equal(down, 12, 'the robot does not get down');

    // Three dead modules around a corner of the box: the outside is still outside.
    const cube = Array.from({ length: 8 }, (_, i) => [i & 1, (i >> 1) & 1, i >> 2]),
      corner = [
        [0, -1, 0],
        [-1, 0, 0],
        [-1, -1, 1],
      ];
    assert(new Drawing(cube, corner).order(0).free, 'an open cube cannot be filled');

    // An air pocket beside a leg, closed by the dead: nobody can get into the leg, so the chair stands elsewhere.
    const pocket = [
        [-3, -3, 0],
        [-2, -2, 0],
        [-2, -4, 0],
        [0, -3, 0],
        [-1, -2, 0],
        [-1, -4, 0],
        [0, -3, 1],
        [-1, -2, 1],
        [-1, -4, 1],
        [-1, -3, 2],
      ],
      chair = preset('chair');
    assert.deepEqual([...(fit(chair, 64, 64, pocket)?.shut ?? [])], [pack(-2, -3, 0)]);
    const taken = new Set([...pocket, [-2, -3, 0]].map(String)),
      others = drawing(chair, 64).cells.filter((cell) => !taken.has(String(cell))),
      sitting = build([...pocket, ...others, [6, 0, 0], [5, 0, 0], [4, 0, 0], [3, 0, 0]], null, 0, {
        seed: 2,
      });
    sitting.kill(pocket.map((_, i) => i));
    sitting.wish(chair);
    const ticks = until(sitting, whole, 8 * 64);
    check(sitting);

    // Whoever cannot get away decides, so the place has to be one of those for which the trapped have voted.
    const foot = 2 ** 20,
      list = (/** @type {number[]} */ ...values) => [
        ...values,
        ...new Array(25 - values.length).fill(0),
      ],
      plan = choice(
        {
          version: 1,
          shape: chair,
          n: 24,
          base: 24,
          dead: [],
          bad: [],
          x: 0,
          y: 0,
          z: 0,
          goal: null,
        },
        {
          votes: list(foot + 10, foot + 10, foot + 8),
          pleas: list(0, foot + 1, foot + 1),
          low: [0, 0, 0],
          dead: [],
          scar: -1,
        },
      );
    assert.equal(Math.hypot(plan.x, plan.y), 1, 'the trapped are not heard');

    // A dead module hovers above somebody on the move, falls on it, and the crushed one stays gone.
    const crash = new World({ record: true });
    crash.add([0, 1, 2, 5, 6, 9].map((x) => [x, 0, 0]));
    crash.add([
      [0, 0, 1],
      [5, 0, 1],
    ]);
    const unit = (id) => /** @type {any} */ (crash.units.find((u) => u.id === id)),
      go = (id, to, hold) => Object.assign(unit(id), { path: [to], hold });
    go(6, [1, 0, 1], [1, 0]);
    go(7, [6, 0, 1], [4, 3]);
    const rock = unit(5);
    crash.kill([5]);
    crash.shift([rock], [-9, 0, 3], 'push');
    crash.kill([6, 4]);
    assert(![...crash.units, ...crash.dead.values()].some((u) => u.id === 6), 'it lives again');
    assert.equal(crash.dead.size, 2);

    // Whoever is carried away from the dead does not take them along in its mind.
    const moved = build('cube', 'cube', 27, { seed: 3 });
    until(moved, whole);
    moved.kill([4]);
    wait(moved, 5);
    moved.push(
      moved.units.map((u) => u.id),
      [40, 0, 0],
    );
    ends(moved, 27);
    assert(
      moved.units.every((u) => !u.m.dead.length),
      'it still believes in the dead',
    );

    // One smashed and four dead at home: the old drawing is still good, so only a few have to move.
    const seat = build('chair', 'chair', 64, { seed: 8 });
    until(seat, whole);
    const keys = new Set(seat.units.map((u) => u.key)),
      loose = seat.units
        .filter((u) => u.m.rank > 1 && !holders(keys, seat.units[0].key).has(u.key))
        .sort((a, b) => b.m.rank - a.m.rank),
      { steps } = seat.count;
    seat.remove([loose[0].id]);
    wait(seat, 20);
    for (let k = 0; k < 4; k++) {
      const rest = new Set(seat.units.map((u) => u.key)),
        first = seat.units.find((u) => u.m.rank === 1),
        free = seat.units.filter((u) => u !== first && !holders(rest, first.key).has(u.key));
      seat.kill([free[k * 7].id]);
      wait(seat, 12);
    }
    ends(seat, 64);
    assert(seat.count.steps - steps < 60, 'too much work for a small wound');
    say(
      `a ring, a pillar, a corner and a closed pocket of dead modules stop nobody: the chair stands after ${ticks} ticks. With one smashed and four dead it takes ${seat.count.steps - steps} steps`,
    );
  },
  /** The last one of a long line is caught between three dead ones. It cannot come to the shape, so the shape comes. */
  caught() {
    const ticks = [];
    for (const [shape, n, seed] of mine([
      ['cube', 24, 1],
      ['cube', 24, 2],
      ['slab', 24, 1],
      ['sphere', 48, 1],
      ['cube', 64, 2],
    ])) {
      const around = [
          [0, 1, 0],
          [0, -1, 0],
          [0, 0, 1],
        ],
        line = Array.from({ length: n }, (_, i) => [i, 0, 0]),
        world = build([...around, ...line], null, 0, { seed });
      wait(world, 3);
      world.kill([0, 1, 2]);
      world.wish(preset(shape));
      ticks.push(until(world, whole, 20 * n));
      check(world);
      const [first] = world.units;
      assert.deepEqual([first.id, ...first.cell], [3, 0, 0, 0], 'it got away');
      assert(first.m.rank > 0, 'it is not a part of the shape');
    }
    say(`${ticks.length} shapes come to a module that is caught, after ${ticks.join(', ')} ticks`);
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
  /** Walls of dead modules around the way, around the goal, and around the robot */
  walls() {
    // Every way over the floor is as short as one that a plain search finds, and every yard is found.
    let ways = 0,
      yards = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const { random } = new World({ seed }),
        die = random.bind(new World({ seed })),
        size = 5 + Math.floor(die() * 9),
        free = (x, y) => x * x + y * y > 0 && die() < 0.35,
        cells = Array.from({ length: size * size }, (_, i) => [
          (i % size) - (size >> 1),
          Math.floor(i / size) - (size >> 1),
          0,
        ]).filter(([x, y]) => free(x, y)),
        wall = new Set(cells.map(([x, y]) => x + ' ' + y)),
        floor = new Floor([...cells, [1, 0, 3]]),
        /** How far is it to every cell close by? */
        far = new Map([['0 0', 0]]),
        list = [[0, 0]];
      for (const [x, y] of list)
        for (const [dx, dy] of DIR.slice(0, 4)) {
          const key = x + dx + ' ' + (y + dy);
          if (Math.max(Math.abs(x + dx), Math.abs(y + dy)) > size || wall.has(key) || far.has(key))
            continue;
          far.set(key, /** @type {number} */ (far.get(x + ' ' + y)) + 1);
          list.push([x + dx, y + dy]);
        }
      const open = far.has(size + ' ' + size);
      assert.equal(floor.yard([0, 0])?.size, open ? undefined : far.size);
      yards += Number(!open);
      for (let k = 0; k < 12; k++) {
        const goal = [0, 1].map(() => Math.floor(die() * (2 * size + 1)) - size),
          way = floor.trail(goal),
          steps = far.get(goal.join(' ')),
          end = way.at(-1) ?? [];
        assert.deepEqual(way[0], [0, 0]);
        way.slice(1).forEach(([x, y], i) => {
          assert.equal(Math.abs(x - way[i][0]) + Math.abs(y - way[i][1]), 1);
          assert(
            !wall.has(x + ' ' + y) || goal.join(' ') === '0 0',
            'the way leads through a wall',
          );
        });
        assert.equal(floor.joined([0, 0], goal), steps !== undefined);
        if (steps !== undefined) assert.equal(way.length - 1, steps);
        else {
          // There is none. Then it ends as close to the goal as one gets.
          const least = Math.min(
            ...list.map(([x, y]) => Math.abs(x - goal[0]) + Math.abs(y - goal[1])),
          );
          assert.equal(Math.abs(end[0] - goal[0]) + Math.abs(end[1] - goal[1]), least);
        }
        ways++;
      }
    }
    // A wall like a U is open toward the robot. It has to go back first to get around it.
    const ticks = [];
    for (const arm of mine([3, 6, 9])) {
      const world = build('cube', null, 32, { seed: arm }),
        wall = [];
      for (let y = -arm; y <= arm; y++) wall.push([11, y, 0]);
      for (let x = 5; x < 11; x++) wall.push([x, -arm, 0], [x, arm, 0]);
      world.kill(world.add(wall));
      world.wish(preset('cube'), 0, [20, 0]);
      ticks.push(until(world, whole, 1500));
      check(world);
      assert.deepEqual(middle(world.units), [20, 0]);
    }
    /** The border of a square of cells around a middle */
    const fence = (x, y, half) =>
      Array.from({ length: (2 * half + 1) ** 2 }, (_, i) => [
        x - half + (i % (2 * half + 1)),
        y - half + Math.floor(i / (2 * half + 1)),
        0,
      ]).filter((c) => Math.max(Math.abs(c[0] - x), Math.abs(c[1] - y)) === half);
    // A wall all around the goal, and one all around the robot: it gets as close as it can, and rests there.
    for (const inside of [false, true]) {
      const world = build('chair', null, 27, { seed: 4 }),
        [x, y] = inside ? middle(world.units) : [18, 3];
      world.kill(world.add(fence(x, y, 7)));
      world.wish(preset('cube'), 0, inside ? [18, 3] : [x, y]);
      until(world, whole, 1500);
      check(world);
      const at = middle(world.units),
        out = Math.max(Math.abs(at[0] - x), Math.abs(at[1] - y));
      assert(inside ? out <= 5 : out >= 9 && out <= 12, `it stands ${out} cells from the middle`);
      const { steps } = world.count;
      wait(world, 100);
      assert.equal(world.count.steps, steps, 'it finds no rest');
    }
    say(
      `${ways} ways around walls are as short as possible, ${yards} yards are closed. The robot gets around three large walls in ${ticks.join(', ')} ticks`,
    );
  },
  /** Slow is not the same as impossible: hardly any reading arrives, and somebody dead lies beside the robot. */
  doubt() {
    const ticks = [];
    let marks = 0;
    for (const seed of mine(Array.from({ length: 12 }, (_, i) => i + 1))) {
      const world = build('helix', 'chair', 24, { seed, loss: 0.8 }),
        { cell } = /** @type {any} */ (world.units.find((u) => !u.cell[2])),
        side = DIR.slice(0, 4)
          .map(([x, y]) => [cell[0] + x, cell[1] + y, 0])
          .filter(([x, y, z]) => !world.there(pack(x, y, z)));
      world.kill(world.add(side.slice(0, 1)));
      ticks.push(
        until(
          world,
          () => {
            marks += Number(world.units.some((u) => u.m.dead.some((c) => c.bad)));
            return whole(world);
          },
          4000,
        ),
      );
      check(world);
    }
    assert.equal(marks, 0, 'a place that one can reach is given up');
    // The heap of last resort has a place for everybody, however many dead are around.
    for (let n = 1; n <= 40; n++)
      for (let k = 1; k < 5; k++) {
        const dead = DIR.slice(0, 5)
            .slice(0, k)
            .map((step) => step.map((v) => v * (1 + (n % 2)))),
          { draw } = fit(HEAP, n, n, dead);
        assert.equal(draw.cells.length, n);
        assert(draw.possible && !dead.some(([x, y, z]) => draw.has(x, y, z)));
      }
    const pit = DIR.slice(0, 5).map((step) => [...step]);
    assert.equal(fit(HEAP, 1, 1, pit)?.draw.cells.length, 1);
    assert.equal(fit(HEAP, 2, 2, pit), null);
    // Whoever has walked away and stands somewhere else for a long time forgets the dead far behind.
    const world = build('cube', 'cube', 27, { seed: 6 });
    until(world, whole);
    world.kill([
      pick(
        world,
        world.units.filter((u) => u.m.rank > 1),
      ).id,
    ]);
    world.wish(preset('cube'), world.units[0].id, [40, 0]);
    wait(world, 40);
    assert(world.units.every(({ m }) => (m.plan ?? m).dead.length === 1));
    until(world, whole);
    wait(world, 8 * 27);
    hurt(world, 'one');
    wait(world, 1);
    until(world, whole);
    assert(world.units.every((u) => !u.m.plan.dead.length));
    // It counts from where it is, not from where it was built.
    assert(world.units.every((u) => Math.abs(u.m.x) < 27));
    say(
      `${ticks.length} robots that miss 80 % of all readings give up no place: median ${median(ticks)} ticks. A heap has room for everybody, and what is far away is forgotten`,
    );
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
