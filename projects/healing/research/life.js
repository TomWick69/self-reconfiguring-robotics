/* Lives of robots for the tests and the study: build them, hurt them, wait for them, and check everything. */
'use strict';
const { makeShape } = require('../../shaping/src/shapes'),
  planner = require('../../shaping/src/planner'),
  { drawing, STEP } = require('../src/places'),
  { HEAD } = require('../src/module'),
  { World } = require('../src/world'),
  { audit } = require('../tests/audit');

/** The shapes and the pairs are the same as in the study of the shaping project. */
const classes = {
    easy: ['cube', 'sphere', 'slab', 'cylinder'],
    everyday: ['arch', 'bridge', 'chair', 'mug', 'heart', 'hand', 'staircase', 'dome', 'torus'],
    adversarial: ['hollow-cube', 'hollow-sphere', 'helix', 'hourglass', 'combs', 'thin-bridge'],
  },
  shapes = Object.values(classes).flat(),
  others = shapes.slice(1),
  /** From the cube to every shape, back again, and from every shape to the next one. */
  pairs = [
    ...others.map((id) => ['cube', id]),
    ...others.map((id) => [id, 'cube']),
    ...others.map((id, i) => [id, others[(i + 1) % others.length]]),
  ];
/** A pair is as hard as the harder one of its two shapes. */
const level = (...ids) =>
  Object.keys(classes)
    .toReversed()
    .find((name) => ids.some((id) => classes[name].includes(id)));

const preset = (id) => ({ type: 'preset', id });
/** The cells of a shape, or null if the shape maker refuses this number of modules. */
function shapeOf(shape, n, base = n) {
  try {
    const hollow = Boolean(shape.hollow);
    return makeShape(shape, n, { ground: true, hollow, metrics: false, base }).cells;
  } catch {
    return null;
  }
}
/** A world with one robot that stands in one shape and wants to have another one. */
function build(from, to, n, options = {}) {
  const world = new World({ record: true, ...options });
  world.add(/** @type {number[][]} */ (Array.isArray(from) ? from : shapeOf(preset(from), n)));
  if (to) world.wish(typeof to === 'string' ? preset(to) : to);
  return world;
}

/** Has everybody found a place? A piece that hangs on somebody dead and does not reach the floor can do no more. */
const whole = (world) => world.parts().every((part) => world.done(part) || world.stranded(part));
/** How many modules are left hanging? */
const stranded = (world) =>
  world
    .parts()
    .filter((part) => world.stranded(part))
    .reduce((sum, part) => sum + part.length, 0);
/** Let time pass until something is true. Returns the number of ticks. */
function until(world, test, limit = 4000) {
  const begin = world.time;
  while (!test(world)) {
    if (world.time - begin >= limit) {
      const parts = world
        .parts()
        .map((part) => part.length + (world.done(part) ? '' : ' unfinished'));
      throw Error(`Not finished after ${limit} ticks. Pieces: ${parts.join(', ')}`);
    }
    world.tick();
  }
  return world.time - begin;
}
const wait = (world, ticks) => {
  while (ticks-- > 0) world.tick();
};
/** One entry of a list, by the die of the world. */
const pick = (world, list) => list[Math.floor(world.random() * list.length)];
const range = (list) => [Math.min(...list), Math.max(...list)];

/** Ways to hurt a robot. Each one names the modules that are lost. */
const blows = {
  /** A hole: everything around one module. */
  hole(world, share) {
    const { cell } = pick(world, world.units),
      far = (u) => Math.hypot(...u.cell.map((x, k) => x - cell[k]));
    return world.units
      .toSorted((a, b) => far(a) - far(b))
      .slice(0, Math.round(share * world.units.length));
  },
  /** Single modules here and there. */
  scattered: (world, share) => world.units.filter(() => world.random() < share),
  /** One layer across the middle. */
  slice(world) {
    const [low, high] = range(world.units.map((u) => u.cell[0])),
      middle = Math.round((low + high) / 2);
    return world.units.filter((u) => u.cell[0] === middle);
  },
  /** One floor of the building. What is above it falls down. */
  layer(world) {
    const [low, high] = range(world.units.map((u) => u.cell[2])),
      middle = Math.round((low + high) / 2);
    return world.units.filter((u) => u.cell[2] === middle);
  },
  /** A single module, but not the head. */
  one: (world) => [
    pick(
      world,
      world.units.filter((u) => u.m.rank !== 1),
    ),
  ],
  /** Five single modules at once. */
  five(world) {
    const rest = world.units.slice();
    return Array.from({ length: 5 }, () => rest.splice(rest.indexOf(pick(world, rest)), 1)[0]);
  },
  /** Only the head. */
  head: (world) => world.units.filter((u) => u.m.go && u.m.plan && u.m.rank === 1),
};
function hurt(world, kind, share = 0) {
  const lost = blows[kind](world, share).map((u) => u.id);
  return world.remove(lost);
}
/** Cut a robot in two without losing anybody, and pull the halves apart. */
function split(world, by = 2) {
  const [low, high] = range(world.units.map((u) => u.cell[0])),
    middle = Math.ceil((low + high) / 2);
  return world.push(
    world.units.filter((u) => u.cell[0] >= middle).map((u) => u.id),
    [by, 0, 0],
  );
}

/**
 * Pieces in which a blow has broken the tree of holders. Some of their modules go on with the old plan until
 * the alarm reaches them, so for a short time nobody guarantees that such a piece hangs together and stands
 * on the floor.
 * @returns {number[][]} their modules, piece by piece
 */
function torn(world) {
  const broken = (u) => {
    if (u.path) return false;
    const seen = new Set();
    for (let at = u; at.m.up !== HEAD; ) {
      seen.add(at);
      const next = world.cells.get(at.key + STEP[at.m.up]);
      // The holder is gone, or it is a stranger and the way leads back to where it began.
      if (!next || next.path || seen.has(next)) return true;
      // The alarm has got this far, but not yet to those who still work on the old plan.
      if (u.m.go && next.m.name !== u.m.name) return true;
      at = next;
    }
    return false;
  };
  return world
    .parts()
    .filter((part) => part.some(broken))
    .map((part) => part.map((u) => u.id));
}

/**
 * Put a program under stress and say what goes wrong, or null. Every fourth robot lives in a storm: hardly
 * any reading arrives and there is hardly any time to talk. It need not get finished, but it must not break.
 * If a blow has broken the tree of a piece, and the piece breaks before the alarm has reached all of it, the
 * answer is "cut". The program accepts this. Only the strict rule in variants.js excludes it, and it costs a lot.
 * @param {any} mind
 * @param {number} seed
 */
function trouble(mind, seed) {
  const storm = seed % 4 === 3,
    [from, to] = [seed * 5, seed * 7 + 3].map((k) => shapes[k % shapes.length]),
    talk = storm ? 2 : 24,
    loss = storm ? 0.8 : (seed % 4) * 0.2,
    /** Who was in a piece with a broken tree in which tick, since the last blow. @type {Map<number, Set<number>>} */
    cut = new Map();
  /** @type {any} */
  let world = null;
  const pass = (ticks) => {
    while (ticks-- > 0) {
      const before = cut.get(world.time - 1);
      if (before) {
        const still = torn(world).filter((ids) => ids.some((id) => before.has(id)));
        if (still.length) cut.set(world.time, new Set(still.flat()));
      }
      world.tick();
    }
  };
  try {
    world = build(from, to, 40 + (seed % 3) * 12, { seed, loss, talk, mind });
    for (const blow of ['layer', 'split', 'scattered', 'hole', 'dead']) {
      pass(storm ? 80 : 14);
      if (blow === 'layer' && world.count.alarms) return 'false alarm';
      if (!world.units.length) break;
      const ready = world.units.every((u) => u.path || u.m.go),
        before = world.count.alarms,
        beside = new Map(
          world.units.map(({ id, key }) => [
            id,
            STEP.flatMap((step) => world.cells.get(key + step) ?? []).filter((u) => !u.path),
          ]),
        );
      let lost;
      if (blow === 'dead') {
        const { id } = pick(world, world.units);
        lost = [id, ...world.kill([id])];
      } else lost = blow === 'split' ? split(world) : hurt(world, blow, 0.12);
      // If a whole piece is gone, there is nobody left to notice it.
      const felt =
        blow === 'split'
          ? lost.length
          : world.units.some(
              (u) => !u.path && beside.get(u.id).some(({ id }) => lost.includes(id)),
            );
      if (!world.units.length) break;
      cut.set(world.time - 1, new Set(torn(world).flat()));
      pass(3);
      if (ready && !storm && felt && world.count.alarms === before) return 'unnoticed';
    }
    // A robot that believes in a wrong number of modules needs the doubt of its head to get finished.
    if (storm) pass(100);
    else
      for (let left = 7 * 64; !whole(world); left--) {
        if (!left) return 'unfinished';
        pass(1);
      }
    check(world);
    return null;
  } catch (error) {
    if (['apart', 'floor'].includes(error.code) && cut.get(error.moment)?.has(error.id))
      return 'cut';
    if (error.code) return error.code;
    // An impossible move, or a changed program that no longer knows what to do
    if (error instanceof TypeError || /carr|block|same cell|Two modules/.test(error.message))
      return 'crash';
    throw error;
  }
}

/** Let a robot get finished and write down how it went. If it takes too long, it did not work. */
function finish(world, limit) {
  let counted = null,
    shaken = false,
    solved = true;
  const begin = world.time;
  try {
    until(
      world,
      () => {
        if (counted === null && world.units.every((u) => u.path || u.m.go))
          counted = world.time - begin;
        shaken ||= world.units.some((u) => u.m.go && u.m.plan.wild);
        return whole(world);
      },
      limit,
    );
  } catch (error) {
    if (!/Not finished/.test(error.message)) throw error;
    solved = false;
  }
  return { solved, counted, ticks: world.time - begin, shaken };
}
/**
 * One robot from shape to shape, with all numbers: ticks until everybody was counted and until the end, moves,
 * how many moved at once at most, alarms, and how many boards a module reads in one tick.
 */
function run(from, to, n, options, limit = 40 * n) {
  const world = build(from, to, n, options),
    result = finish(world, limit),
    { slides, wraps, steps, most } = check(world);
  return {
    ...result,
    steps,
    slides,
    wraps,
    most,
    alarms: world.count.alarms,
    reads: world.count.reads / n / world.time,
  };
}
/** What would a planner that sees everything do for the same pieces? All of them work at the same time. */
function brain(world) {
  let ticks = 0,
    steps = 0;
  for (const part of world.parts()) {
    const start = part.map((u) => u.cell),
      cells = shapeOf(part[0].m.wish.shape, part.length) ?? drawing(null, part.length).cells;
    if (part.length < 2) continue;
    const { ok, metrics } = planner.plan({
      start,
      target: planner.align(start, cells),
      options: { mode: 'parallel' },
    });
    if (!ok) throw Error('The planner has no plan.');
    ticks = Math.max(ticks, metrics.ticks);
    steps += metrics.moduleSteps;
  }
  return { ticks, steps };
}
/** The middle of some modules, rounded to a cell. */
const middle = (units) =>
  [0, 1].map((k) => Math.round(units.reduce((sum, u) => sum + u.cell[k], 0) / units.length) + 0);
/** Put a body on the floor. */
const ground = (cells) => {
  const low = Math.min(...cells.map((cell) => cell[2]));
  return cells.map(([x, y, z]) => [x, y, z - low]);
};

/** Let the auditor replay everything. Pieces that are done have to be the shape. */
function check(world) {
  const claims = world.claim();
  return { ...audit({ log: world.log, ticks: world.time }, shapeOf), claims };
}
const median = (list) => list.toSorted((a, b) => a - b)[list.length >> 1];

module.exports = {
  classes,
  shapes,
  pairs,
  level,
  preset,
  shapeOf,
  build,
  whole,
  stranded,
  until,
  wait,
  pick,
  blows,
  hurt,
  split,
  check,
  trouble,
  finish,
  run,
  brain,
  middle,
  ground,
  median,
};
