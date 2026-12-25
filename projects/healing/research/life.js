/* Lives of robots for the tests and the study: build them, hurt them, wait for them, and check everything. */
'use strict';
const { makeShape } = require('../../shaping/src/shapes'),
  { World } = require('../src/world'),
  { audit } = require('../tests/audit');

/** The shapes of the shaping study, from easy to nasty. */
const easy = ['cube', 'sphere', 'slab', 'cylinder'],
  everyday = ['arch', 'bridge', 'chair', 'mug', 'heart', 'hand', 'staircase', 'dome'],
  nasty = ['torus', 'hollow-cube', 'hollow-sphere', 'helix', 'hourglass', 'combs', 'thin-bridge'],
  shapes = [...easy, ...everyday, ...nasty];

const preset = (id) => ({ type: 'preset', id });
/** The cells of a shape, or null if the shape maker refuses this number of modules. */
function shapeOf(shape, n) {
  try {
    return makeShape(shape, n, { ground: true }).cells;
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

const whole = (world) => world.parts().every((part) => world.done(part));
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
 * Put a program under stress and say what goes wrong, or null. Every fourth robot lives in a storm: hardly
 * any reading arrives and there is hardly any time to talk. It need not get finished, but it must not break.
 * @param {any} mind
 * @param {number} seed
 */
function trouble(mind, seed) {
  const storm = seed % 4 === 3,
    [from, to] = [seed * 5, seed * 7 + 3].map((k) => shapes[k % shapes.length]),
    talk = storm ? 2 : 24,
    loss = storm ? 0.8 : (seed % 4) * 0.2;
  try {
    const world = build(from, to, 40 + (seed % 3) * 12, { seed, loss, talk, mind });
    for (const blow of ['layer', 'split', 'scattered', 'hole']) {
      wait(world, storm ? 80 : 14);
      if (blow === 'layer' && world.count.alarms) return 'false alarm';
      if (!world.units.length) break;
      const ready = world.units.every((u) => u.path || u.m.go),
        before = world.count.alarms,
        lost = blow === 'split' ? split(world) : hurt(world, blow, 0.12);
      if (!world.units.length) break;
      wait(world, 3);
      if (ready && !storm && lost.length && world.count.alarms === before) return 'unnoticed';
    }
    // A robot that believes in a wrong number of modules needs the doubt of its head to get finished.
    if (storm) wait(world, 100);
    else until(world, whole, 7 * 64);
    check(world);
    return null;
  } catch (error) {
    if (error.code) return error.code;
    if (/carr|block|same cell|Two modules/.test(error.message)) return 'crash';
    if (/Not finished/.test(error.message)) return 'unfinished';
    throw error;
  }
}

/** Let the auditor replay everything. Pieces that are done have to be the shape. */
function check(world) {
  const claims = world.claim();
  return { ...audit({ log: world.log, ticks: world.time }, shapeOf), claims };
}
const median = (list) => list.toSorted((a, b) => a - b)[list.length >> 1];

module.exports = {
  easy,
  everyday,
  nasty,
  shapes,
  preset,
  shapeOf,
  build,
  whole,
  until,
  wait,
  pick,
  blows,
  hurt,
  split,
  check,
  trouble,
  median,
};
