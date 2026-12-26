/* Random bodies for the study. The same seed gives the same body on every computer. */
'use strict';
const { directions, connected, text } = require('../src/cubes'),
  { align } = require('../src/planner');

/** Random numbers between 0 and 1. */
function dice(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = Math.imul(state ^ (state >>> 15), state | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
const plus = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** Put a body on the floor. */
const ground = (cells) => {
  const low = Math.min(...cells.map((c) => c[2]));
  return cells.map(([x, y, z]) => [x, y, z - low]);
};

/**
 * Add one cell after another.
 * @param {() => number} random
 * @param {number} n
 * @param {(contacts: number, tries: number) => boolean} suits decides by the number of neighbors
 * @param {number} [recent] grow only from the last few cells
 */
function grow(random, n, suits, recent = Infinity) {
  const cells = [[0, 0, 0]],
    has = new Set(['0,0,0']);
  for (let tries = 0; cells.length < n; tries++) {
    const span = Math.min(recent, cells.length),
      from = cells[cells.length - 1 - Math.floor(random() * span)],
      cell = plus(from, directions[Math.floor(random() * 6)]);
    if (has.has(text(cell))) continue;
    // Nobody waits forever for a cell that suits.
    const contacts = directions.filter((d) => has.has(text(plus(cell, d)))).length;
    if (tries % 200 && !suits(contacts, tries)) continue;
    has.add(text(cell));
    cells.push(cell);
  }
  return cells;
}
/** The skin of a random body: closed, with a cavity of any form. */
function skin(random, n) {
  const core = grow(random, Math.max(1, Math.floor(n * (0.08 + 0.2 * random()))), () => true),
    inside = new Set(core.map(text)),
    cells = new Map();
  for (const [x, y, z] of core)
    for (const a of [-1, 0, 1])
      for (const b of [-1, 0, 1])
        for (const c of [-1, 0, 1]) {
          const cell = [x + a, y + b, z + c];
          if (Math.abs(a) + Math.abs(b) + Math.abs(c) < 3 && !inside.has(text(cell)))
            cells.set(text(cell), cell);
        }
  let list = [...cells.values()];
  while (list.length < n) {
    const cell = plus(
      list[Math.floor(random() * list.length)],
      directions[Math.floor(random() * 6)],
    );
    if (inside.has(text(cell)) || cells.has(text(cell))) continue;
    cells.set(text(cell), cell);
    list.push(cell);
  }
  while (list.length > n) {
    const k = Math.floor(random() * list.length),
      rest = list.filter((_, i) => i !== k);
    if (connected(rest)) list = rest;
  }
  return list;
}

const kinds = {
  /** Any free cell beside the body can be next. */
  loose: (random, n) => grow(random, n, () => true),
  /** Hardly any contacts. Most modules hold others. */
  thin: (random, n) => grow(random, n, (contacts) => contacts < 2),
  /** One long strand. */
  strand: (random, n) => grow(random, n, (contacts) => contacts < 2, 3),
  /** Many contacts and few holes. */
  dense: (random, n) => grow(random, n, (contacts) => contacts > 1),
  /** A closed skin around a cavity. */
  closed: skin,
  /** Like the first kind, but the target is somewhere else and does not touch the start. */
  apart: (random, n) => grow(random, n, () => true),
};
/** Start and target of the same kind with the same number of modules. */
function pair(random, kind, low, high, floor) {
  const n = low + Math.floor(random() * (high - low + 1)),
    [start, shape] = [0, 1].map(() => ground(kinds[kind](random, n)));
  if (kind !== 'apart') return { start, target: align(start, shape, { floor }) };
  const right = Math.max(...start.map((c) => c[0])),
    left = Math.min(...shape.map((c) => c[0])),
    gap = 2 + Math.floor(random() * 4);
  return { start, target: shape.map((c) => plus(c, [right - left + gap, 0, 0])) };
}

/** An egg as triangles, from the lengths of its half axes. */
function egg([rx, ry, rz], m = 24) {
  const { PI, sin, cos } = Math,
    point = (i, j) => {
      const [a, b] = [(PI * i) / m, (PI * j) / m];
      return [rx * sin(a) * cos(b), ry * sin(a) * sin(b), rz * cos(a)];
    },
    list = [];
  for (let i = 0; i < m; i++)
    for (let j = 0; j < 2 * m; j++) {
      const [a, b, c, d] = [point(i, j), point(i + 1, j), point(i + 1, j + 1), point(i, j + 1)];
      list.push(a, b, c, a, c, d);
    }
  return Float64Array.from(list.flat());
}

module.exports = { dice, kinds, pair, egg };
