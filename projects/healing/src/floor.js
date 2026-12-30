/* The floor as the dead have left it. Whoever lies there is a wall, and so are the places to which nobody gets. Outside
 * of the box around all walls everything is free. All cells here are pairs of x and y. */
'use strict';
const { DIR, pack } = require('./places');

/** Nobody looks at more cells than this when searching for a way. */
const PATIENCE = 1e6,
  SIDES = DIR.slice(0, 4),
  /** One number for every cell of the floor. */
  key = (/** @type {number[]} */ cell) => pack(cell[0], cell[1], 0);

class Floor {
  /** @param {number[][]} list cells in space. Only those on the floor are walls */
  constructor(list) {
    const flat = list.filter((cell) => !cell[2]),
      corner = (most, start) =>
        [0, 1].map((k) => flat.reduce((v, cell) => most(v, cell[k]), start));
    this.walls = new Set(flat.map(key));
    // The corners of the box around all walls
    this.low = corner(Math.min, Infinity);
    this.high = corner(Math.max, -Infinity);
    /** The regions that have been looked at: all of a closed one, and of the open one only a part.
     * @type {{ cells: Map<number, number[]>, closed: boolean }[]} */
    this.regions = [];
  }
  /** @param {number[]} cell */
  free(cell) {
    return !this.walls.has(key(cell));
  }
  /** How many steps is it straight to the outside of the box? @param {number[]} cell */
  depth([x, y]) {
    const { low, high } = this;
    return Math.max(0, 1 + Math.min(x - low[0], high[0] - x, y - low[1], high[1] - y));
  }
  /**
   * All cells of the yard around this cell, if walls enclose it. Null if one gets out of there.
   * @param {number[]} cell @returns {Map<number, number[]> | null}
   */
  yard(cell) {
    const start = key(cell);
    let region = this.regions.find(({ cells }) => cells.has(start));
    if (!region) {
      const cells = new Map([[start, cell]]),
        /** The cells that wait, sorted by how far it is to the outside. The closest one goes on. */
        edge = /** @type {number[][][]} */ ([]);
      let out = !this.depth(cell),
        at = /** @type {number[] | undefined} */ (cell);
      while (!out && at && cells.size < PATIENCE) {
        for (const [dx, dy] of SIDES) {
          const next = [at[0] + dx, at[1] + dy],
            depth = this.depth(next);
          if (cells.has(key(next)) || !this.free(next)) continue;
          cells.set(key(next), next);
          (edge[depth] ??= []).push(next);
          out ||= !depth;
        }
        at = edge.find((list) => list?.length)?.pop();
      }
      region = { cells, closed: !out && !at };
      this.regions.push(region);
    }
    return region.closed ? region.cells : null;
  }
  /** Does a way over the floor lead from here to there? @param {number[]} a @param {number[]} b */
  joined(a, b) {
    const yard = this.yard(a);
    return yard ? yard.has(key(b)) : this.free(b) && !this.yard(b);
  }
  /** The closest cell to this one from which one gets there. @param {number[]} cell @param {number[]} there */
  entrance(cell, there) {
    const most = Math.max(...cell.map((v, k) => Math.abs(v - there[k])));
    for (let far = 0; far < most; far++) {
      const list = ring(cell, far).filter((c) => this.free(c) && this.joined(c, there));
      if (list.length) return closest(list, cell);
    }
    return there;
  }
  /**
   * The way from (0, 0) to a cell, step by step. It is a straight one if there is no wall on it, and otherwise a
   * shortest one around the walls. If there is none, it ends in the cell closest to the goal that one gets to.
   *
   * Every step costs one, and from every cell it takes at least as many steps as the goal is away. So whoever always
   * goes on from the cell with the smallest sum of the two finds a shortest way. Of equal ones the straighter one is
   * looked at first.
   * @param {number[]} goal @returns {number[][]}
   */
  trail([gx, gy]) {
    const far = Math.abs(gx) + Math.abs(gy),
      /** So many of the first `i` steps go along x. */
      along = (i) => Math.round((Math.abs(gx) * i) / (far || 1)),
      straight = Array.from({ length: far + 1 }, (_, i) => [
        // No -0
        Math.sign(gx) * along(i) + 0,
        Math.sign(gy) * (i - along(i)) + 0,
      ]);
    if (straight.every((cell, i) => !i || this.free(cell))) return straight;
    // Beyond the box around all walls, the start and the goal there is nothing to be gained.
    const low = this.low.map((v, k) => Math.min(v - 1, 0, [gx, gy][k])),
      high = this.high.map((v, k) => Math.max(v + 1, 0, [gx, gy][k])),
      first = { at: [0, 0], steps: 0, left: far, from: null },
      /** The cells that wait, sorted by how much longer than the straight way the way through them is at least. */
      edge = [[first]],
      steps = new Map([[key([0, 0]), 0]]),
      done = new Set();
    let best = first;
    while (best.left && done.size < PATIENCE) {
      const cell = /** @type {any} */ (edge.find((list) => list?.length)?.pop());
      if (!cell) break;
      const [x, y] = cell.at;
      if (done.has(key(cell.at))) continue;
      done.add(key(cell.at));
      if (cell.left < best.left) best = cell;
      const next = SIDES.map(([dx, dy]) => [x + dx, y + dy]).filter(
        (c) =>
          c.every((v, k) => v >= low[k] && v <= high[k]) &&
          this.free(c) &&
          !((steps.get(key(c)) ?? Infinity) <= cell.steps + 1),
      );
      // The last one is looked at first.
      next.sort((a, b) => Math.abs(b[0] * gy - b[1] * gx) - Math.abs(a[0] * gy - a[1] * gx));
      for (const at of next) {
        const left = Math.abs(gx - at[0]) + Math.abs(gy - at[1]);
        steps.set(key(at), cell.steps + 1);
        (edge[cell.steps + 1 + left - far] ??= []).push({
          at,
          steps: cell.steps + 1,
          left,
          from: cell,
        });
      }
    }
    const way = [];
    for (let c = best; c; c = /** @type {any} */ (c.from)) way.unshift(c.at);
    return way;
  }
}
/**
 * All cells that are so far away, counted like the steps of a king in chess.
 * @param {number[]} cell @param {number} far @returns {number[][]}
 */
function ring([x, y], far) {
  if (!far) return [[x, y]];
  const list = [];
  for (let k = -far; k < far; k++)
    list.push([x + k, y - far], [x + far, y + k], [x - k, y + far], [x - far, y - k]);
  return list;
}
const off = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]),
  /** The one of a list that is closest to a cell. Of equal ones the first. */
  closest = (list, cell) => list.reduce((a, b) => (off(b, cell) < off(a, cell) ? b : a));

module.exports = { Floor, ring, closest };
