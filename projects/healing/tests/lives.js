'use strict';
/* The swarm at work. Every group lets many robots live, and the auditor replays each life from its diary.
 * `node tests/lives.js group [part/parts]` */
const assert = require('node:assert/strict'),
  { presets, library } = require('../../shaping/src/shapes'),
  { dice, kinds } = require('../../shaping/research/bodies'),
  locked = require('../../shaping/tests/fixtures/locked.json'),
  life = require('../research/life'),
  { home, HEAD } = require('../src/module'),
  { LIMIT } = require('../src/world'),
  { drawing, pack } = require('../src/places');
const { build, whole, until, wait, pick, hurt, split, check, median, preset, shapes, pairs } = life,
  { middle, ground } = life;

const [group = '', share = '0/1'] = process.argv.slice(2),
  [part, parts] = share.split('/').map(Number),
  say = (text) => console.log('  ' + text);
/** Only every so many-th entry belongs to this part. */
const mine = (list) => list.filter((_, i) => i % parts === part);
/** Nobody raises an alarm if nothing has happened. */
const calm = (world) => assert.equal(world.count.alarms, 0, 'false alarm');
/** Where is the goal, seen from outside? Everybody under the same name has to agree on that. */
const agreed = (world) => {
  const goals = new Map();
  for (const { m, cell, path } of world.units) {
    if (path || !m.go || !m.wish) continue;
    const goal = String(m.wish.goal?.map((v, k) => v + cell[k] - (k ? m.y : m.x)) ?? 'none'),
      key = m.name + ' ' + m.wish.version;
    assert.equal(goals.get(key) ?? goal, goal, 'two ideas of where the goal is');
    goals.set(key, goal);
  }
  return true;
};

const groups = {
  /** From one shape to the other, with and without lost messages. */
  pairs() {
    for (const [n, loss, seeds] of [
      [32, 0, 2],
      [64, 0, 1],
      [64, 0.3, 1],
      [48, 0.6, 1],
    ]) {
      const ticks = [];
      for (const [from, to] of mine(pairs))
        for (let seed = 1; seed <= seeds; seed++) {
          const world = build(from, to, n, { seed, loss });
          ticks.push(until(world, whole));
          calm(world);
          const { done, pieces } = check(world);
          assert.deepEqual([done, pieces], [1, 1]);
        }
      say(
        `${ticks.length} robots of ${n} modules, ${loss * 100} % of all readings fail: median ${median(ticks)} ticks, longest ${Math.max(...ticks)}`,
      );
    }
  },
  /** Every size from 1 to 40 modules, from random bodies. */
  small() {
    const names = ['cube', 'chair', 'arch', 'heart', 'sphere'],
      kind = ['loose', 'thin', 'strand', 'dense'];
    let count = 0;
    for (let n = 1; n <= 40; n++)
      for (let seed = 1; seed <= 8; seed++) {
        const body = kinds[kind[seed % 4]](dice(seed * 100 + n), n),
          world = build(ground(body), names[seed % 5], n, { seed, loss: seed % 3 ? 0 : 0.4 });
        until(world, whole);
        calm(world);
        check(world);
        count++;
      }
    say(`${count} random bodies of 1 to 40 modules, all finished`);
  },
  /** The same sizes walk to a random place, and stand there exactly. Only a module alone cannot move. */
  goals() {
    const names = Object.keys(kinds),
      ticks = [];
    for (let n = 1; n <= 40; n++)
      for (let seed = 1; seed <= 3; seed++) {
        const random = dice(seed * 977 + n),
          body = ground(kinds[names[Math.floor(random() * names.length)]](random, n)),
          id = shapes[Math.floor(random() * shapes.length)],
          goal = [0, 1].map(() => Math.floor(random() * 25) - 12),
          world = build(body, null, n, { seed, loss: seed % 3 ? 0 : 0.3 });
        world.wish(preset(id), world.units[Math.floor(random() * n)].id, goal);
        ticks.push(until(world, whole, 400 * n));
        check(world);
        const there = new Set(drawing(preset(id), n).cells.map(([x, y, z]) => pack(x, y, z))),
          stands = world.units.every(({ cell: [x, y, z] }) =>
            there.has(pack(x - goal[0], y - goal[1], z)),
          );
        assert(stands || n === 1, `${n} modules as ${id} are not at ${goal}`);
      }
    // The same if the one who is told is just in the middle of a wrap, between two cells.
    for (let seed = 1; seed <= 6; seed++) {
      const world = build('cube', 'chair', 40, { seed }),
        goal = [seed, -3];
      until(world, () => world.units.some((u) => u.path));
      world.wish(preset('chair'), world.units.find((u) => u.path)?.id, goal);
      ticks.push(until(world, whole));
      check(world);
      assert.deepEqual(middle(world.units), goal);
    }
    say(`${ticks.length} robots of 1 to 40 modules stand exactly at their goal`);
  },
  /** Bodies in which every module that one can see holds others. */
  locked() {
    for (const [name, { cells }] of Object.entries(locked))
      for (const to of ['cube', 'chair', 'heart', 'arch']) {
        const world = build(ground(cells), to, cells.length, { seed: 3 }),
          ticks = until(world, whole);
        calm(world);
        check(world);
        say(`${name}: ${cells.length} modules become "${to}" in ${ticks} ticks`);
      }
  },
  /** All shapes that the shape maker knows. */
  library() {
    const ids = [...presets, ...library].map(({ id }) => id),
      ticks = [];
    for (const [i, id] of mine([...ids.entries()].filter(([i]) => i % 4 === 0))) {
      const world = build(ids[(i * 311 + 77) % ids.length], id, 40 + (i % 41), { seed: i });
      ticks.push(until(world, whole));
      calm(world);
      check(world);
    }
    say(
      `${ticks.length} shapes of the library, each one from another shape: median ${median(ticks)} ticks`,
    );
  },
  /** Robots are hurt when they are finished. All pieces become whole again. */
  healing() {
    for (const [kind, amount] of /** @type {[string, number][]} */ ([
      ['hole', 0.3],
      ['scattered', 0.2],
      ['scattered', 0.5],
      ['slice', 0],
      ['head', 0],
    ])) {
      const ticks = [],
        pieces = [];
      for (const [i, id] of mine([...shapes.entries()])) {
        const world = build(id, id, 64, { seed: 20 + i, loss: i % 2 ? 0.2 : 0 });
        until(world, whole);
        check(world);
        const lost = hurt(world, kind, amount);
        if (!world.units.length) continue;
        if (lost.length) {
          wait(world, 2);
          assert(world.count.alarms > 0, 'nobody has noticed the damage');
        }
        ticks.push(2 + until(world, whole));
        const { claims, pieces: count } = check(world);
        assert.equal(claims, count);
        pieces.push(count);
      }
      say(
        `${kind} ${amount || ''}: whole again after ${median(ticks)} ticks (median), up to ${Math.max(...pieces)} pieces`,
      );
    }
  },
  /** Blow after blow, also while they still work. */
  war() {
    let falls = 0,
      moves = 0,
      count = 0;
    for (const [i, id] of mine(
      [...Array(4)].flatMap((_, k) =>
        shapes.map((name, j) => /** @type {const} */ ([k * 100 + j, name])),
      ),
    )) {
      const world = build(id, pick({ random: dice(i) }, shapes), i % 2 ? 48 : 90, {
        seed: i,
        loss: (i % 4) / 6,
      });
      wait(world, 2);
      for (let k = 0; k < 6 && world.units.length; k++) {
        wait(world, Math.floor(world.random() * 25));
        if (k === 3) split(world);
        else hurt(world, k % 2 ? 'scattered' : 'hole', 0.05 + 0.2 * world.random());
      }
      until(world, whole);
      const report = check(world);
      falls += report.falls;
      moves += report.moves;
      count++;
    }
    say(`${count} robots survive six blows each: ${moves} moves and ${falls} falls audited`);
  },
  /** New modules are put on a robot that is still at work. */
  feeding() {
    const sides = [
      [1, 0, 0],
      [0, 1, 0],
      [-1, 0, 0],
      [0, -1, 0],
      [0, 0, 1],
    ];
    for (const [i, id] of mine([...shapes.entries()])) {
      const world = build(id, id, 60, { seed: i, loss: i % 3 ? 0 : 0.3 });
      wait(world, Math.floor(world.random() * 40));
      for (let k = 0; k < 20; ) {
        const { cell } = pick(
            world,
            world.units.filter((u) => !u.path),
          ),
          by = pick(world, sides),
          next = cell.map((x, j) => x + by[j]);
        try {
          world.add([next]);
          k++;
        } catch {}
        if (world.random() < 0.3) world.tick();
      }
      until(world, whole);
      const { modules, pieces } = check(world);
      assert.deepEqual([modules, pieces], [80, 1]);
    }
    say('robots of 60 modules take in 20 more, one by one, and become larger');
  },
  /** Somebody changes the wish again and again. */
  wishes() {
    for (const [i, id] of mine([...shapes.entries()])) {
      const world = build(id, null, 64, { seed: i, loss: i % 3 ? 0 : 0.3 });
      let last = id;
      for (let k = 0; k < 4; k++) {
        last = pick(world, shapes);
        world.wish(
          preset(last),
          pick(
            world,
            world.units.filter((u) => !u.path),
          ).id,
        );
        wait(world, Math.floor(world.random() * 30));
      }
      until(world, whole);
      assert.equal(world.units[0].m.plan.shape.id, last);
      check(world);
    }
    say('the last wish counts, no matter to whom it was told');
  },
  /** To a goal on the floor. */
  walking() {
    const ticks = [];
    for (const [i, id] of mine([...shapes.entries()])) {
      const world = build(id, id, 48, { seed: i, loss: i % 3 ? 0 : 0.3 });
      until(world, whole);
      const from = middle(world.units),
        goal = [from[0] + 11 - i, from[1] + 9];
      world.wish(preset(id), 5, goal);
      ticks.push(
        until(
          world,
          () =>
            world.time > 5 &&
            world.units.every((u) => u.m.go && u.m.plan.version === 2) &&
            whole(world),
        ),
      );
      assert.deepEqual(middle(world.units), goal);
      check(world);
    }
    say(`all shapes reach their goal exactly, after ${median(ticks)} ticks (median)`);
  },
  /**
   * On a long way they are hit five times. All that is left has to arrive. One of the blows carries a half
   * three cells away. Nobody can feel that, so the idea of the goal in this half moves along.
   */
  march() {
    const ticks = [];
    for (const k of mine([...Array(38).keys()])) {
      const seed = k + 20,
        id = shapes[k % shapes.length],
        world = build(shapes[(k * 7) % shapes.length], id, 56, { seed, loss: k % 3 ? 0 : 0.4 }),
        goal = [30 - k, 25];
      wait(world, 20);
      for (const [first] of world.parts()) world.wish(preset(id), first.id, goal);
      for (const blow of ['hole', 'split', 'scattered', 'slice', 'head']) {
        wait(world, 10 + Math.floor(world.random() * 60));
        if (blow === 'split') split(world, 3);
        else hurt(world, blow, 0.15);
      }
      ticks.push(until(world, () => agreed(world) && whole(world)));
      check(world);
      for (const part of world.parts()) {
        const [x, y] = middle(part);
        assert(part.length === 1 || ([0, 3].includes(x - goal[0]) && y === goal[1]), `robot ${k}`);
      }
    }
    say(
      `${ticks.length} robots arrive after five blows each, ${median(ticks)} ticks after the last one`,
    );
  },
  /** A robot is cut in two. Both halves become whole, meet again and are one. */
  meeting() {
    for (const [i, id] of mine([...shapes.entries()])) {
      const world = build(id, id, 72, { seed: i, loss: i % 3 ? 0 : 0.3 });
      until(world, whole);
      split(world, 14);
      until(world, whole);
      assert(check(world).pieces > 1);
      const goal = middle(world.units);
      for (const [first] of world.parts()) world.wish(preset(id), first.id, goal);
      until(world, () => world.parts().length === 1 && whole(world));
      assert.equal(world.units.length, check(world).modules);
    }
    say('two halves become two robots, meet and become one again');
  },
  /** Large robots. */
  large() {
    for (const [n, from, to] of mine([
      [256, 'cube', 'hand'],
      [512, 'chair', 'dome'],
      [400, 'thin-bridge', 'sphere'],
      [512, 'cube', 'heart'],
    ])) {
      const world = build(String(from), String(to), Number(n)),
        ticks = until(world, whole);
      calm(world);
      const { steps, most } = check(world);
      say(
        `${n} modules, ${from} to ${to}: ${ticks} ticks, ${steps} steps, up to ${most} modules at once`,
      );
    }
  },
  /**
   * If every reading works, the world takes a short cut: it does not ask those who have nothing new to read. Every life
   * is lived twice here, once without the short cut, and nobody may do or think anything else.
   */
  twice() {
    let moves = 0;
    for (const [i, id] of mine([...shapes.entries()])) {
      const live = (short) => {
        const world = build(shapes[(5 * i + 3) % shapes.length], id, [24, 60, 110][i % 3], {
          seed: i + 1,
          talk: [24, 2, 9, 40][i % 4],
        });
        if (!short) world.quickly = (list) => world.carefully(list, null);
        wait(world, 11);
        hurt(world, ['hole', 'slice', 'head', 'five'][i % 4], 0.15);
        wait(world, 14);
        world.kill([pick(world, world.units).id, pick(world, world.units).id]);
        wait(world, 25);
        split(world, 4);
        wait(world, 20);
        world.wish(preset('chair'), world.units[0].id, [i - 9, 14]);
        wait(world, 90);
        const log = world.log.slice();
        moves += short ? check(world).moves : 0;
        return {
          log,
          reads: world.count.reads,
          // The drawings are too large to be compared, and everybody makes them from the plan.
          // Whoever was not asked again has not written the same once more, so its board is older.
          minds: world.units.map(({ m }) => ({ ...m, draw: null, order: null, stamp: 0 })),
        };
      };
      assert.deepEqual(live(true), live(false));
    }
    say(`${moves} moves are the same with and without the short cut of the world`);
  },
  /** With two rounds of talk in every tick it takes long until the head of a long line knows that all are at home. */
  whisper() {
    const n = 1850,
      cells = Array.from({ length: n }, (_, i) => [i, 0, 0]),
      world = build(cells, { type: 'voxels', cells }, n, { talk: 96 });
    until(world, whole);
    const since = world.time,
      head = world.units.find(({ m }) => m.up === HEAD)?.m;
    world.talk = 2;
    let most = 0;
    for (let k = 0; k < 300; k++) {
      world.tick();
      // Only what has been counted since then
      most = Math.max(most, home({ tally: head.tally.filter(({ t }) => t >= since) }));
    }
    assert.equal(most, n, 'the numbers do not get through to the head');
    assert.equal(world.count.steps, 0);
    say(`the head of a line of ${n} modules knows that all are at home, with two rounds of talk`);
  },
  /** Two loose heaps that nobody has told a wish do nothing. The world refuses what is impossible. */
  quiet() {
    const world = build(
      [
        [0, 0, 0],
        [1, 0, 0],
        [4, 0, 0],
      ],
      null,
      3,
    );
    wait(world, 20);
    assert.equal(check(world).moves, 0);
    assert.throws(() => world.add([[0, 0, 0]]), /no room/);
    assert.throws(() => world.add([[9, 0, -1]]), /below the floor/);
    assert.throws(() => world.push([0], [1, 0, 0]), /no room/);
    // The world has an end, so that every cell has a number of its own.
    assert.throws(() => world.add([[LIMIT + 1, 0, 0]]), /world ends/);
    assert.throws(() => world.push([2], [0, -LIMIT - 1, 0]), /world ends/);
    assert.throws(() => world.wish(preset('cube'), 0, [0, LIMIT + 1]), /world ends/);
    // A single module in the air falls down.
    world.add([[8, 8, 5]]);
    assert.deepEqual(world.units.at(-1)?.cell, [8, 8, 0]);
    assert.equal(world.cells.get(pack(8, 8, 0)), world.units.at(-1));
    // If the shape maker refuses a shape, the robot becomes a plain block.
    const odd = build('cube', { type: 'preset', id: 'no such shape' }, 20);
    until(odd, whole);
    assert.equal(check(odd).claims, 1);
    assert.equal(life.shapeOf({ type: 'preset', id: 'no such shape' }, 20), null);
    say('loose modules wait for a wish, falling and refusals are right');
  },
};

if (require.main === module) {
  if (!groups[group]) throw Error('Unknown group. Known: ' + Object.keys(groups).join(' '));
  groups[group]();
}
module.exports = { groups };
