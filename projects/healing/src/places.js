/* The drawing that every module carries: which cells belong to the shape, and in which order they are filled.
 *
 * A drawing depends only on the wish and on the number of modules, so every module can work it out alone,
 * and all of them get the same one. For 512 modules it takes about two and a half kilobytes. */
'use strict';
const { makeShape } = require('../../shaping/src/shapes');

const DIR = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ],
  SPAN = 1024,
  HALF = SPAN / 2,
  /** Fewer modules are too few for a shape, and more are too many for the program that draws it. */
  LEAST = 16,
  MOST = 512;
/** A cell as one number. Works for coordinates between -512 and 511. */
const pack = (x, y, z) => x + HALF + (y + HALF) * SPAN + (z + HALF) * SPAN * SPAN,
  STEP = DIR.map(([x, y, z]) => x + y * SPAN + z * SPAN * SPAN);

/** @type {Map<string, Drawing>} */
const drawings = new Map();

/** The cells of a shape around the point [0, 0, 0], which is the middle of its lowest layer. */
class Drawing {
  /** @param {number[][]} cells */
  constructor(cells) {
    this.plain = false;
    const n = cells.length,
      middle = [0, 1].map((k) => Math.round(cells.reduce((sum, cell) => sum + cell[k], 0) / n)),
      low = Math.min(...cells.map((cell) => cell[2]));
    this.n = n;
    this.cells = cells.map(([x, y, z]) => [x - middle[0], y - middle[1], z - low]);
    this.index = new Map(this.cells.map(([x, y, z], i) => [pack(x, y, z), i]));
    this.orders = new Map();
    const center = [0, 1, 2].map((k) => this.cells.reduce((sum, cell) => sum + cell[k], 0) / n);
    /** How far every place is from the middle of the shape. */
    this.off = this.cells.map((cell) => Math.hypot(...cell.map((x, k) => x - center[k])));
    /**
     * Can the robot walk well in this shape? That is so if at least a third of the modules, one of them on
     * the floor, can stay where they are when it moves on by up to a third of the side of the plain block.
     * If this holds for one direction, then also for the opposite one.
     */
    this.walks = [STEP[0], STEP[2]].every((step) =>
      Array.from({ length: Math.ceil(side(n) / 3) }, (_, k) => (k + 1) * step).every((far) => {
        const stay = this.cells.filter((cell) =>
          this.index.has(pack(cell[0], cell[1], cell[2]) + far),
        );
        return 3 * stay.length >= n && stay.some((cell) => !cell[2]);
      }),
    );
  }
  has(x, y, z) {
    return this.index.has(pack(x, y, z));
  }
  /** The place in the lowest layer that is closest to the middle. */
  foot() {
    let best = -1;
    this.cells.forEach((cell, i) => {
      if (!cell[2] && (best < 0 || this.off[i] < this.off[best])) best = i;
    });
    return this.cells[best];
  }
  /**
   * In which order to fill the shape if the head sits in the cell with this number. Every place touches
   * an earlier one, and it can be reached from outside when all earlier ones are filled and nothing else is.
   * The order comes from taking the shape apart: always remove the place that is furthest from the head
   * among those that can be seen from outside and hold no others.
   * @returns {{ rank: Map<number, number>, free: boolean }} the ranks from 1 to n, and whether that worked
   */
  order(head) {
    const known = this.orders.get(head);
    if (known) return known;
    const { cells, n } = this,
      keys = cells.map(([x, y, z]) => pack(x, y, z)),
      rest = new Set(keys),
      far = new Map([[keys[head], 0]]);
    for (const c of far.keys())
      for (const step of STEP)
        if (rest.has(c + step) && !far.has(c + step)) far.set(c + step, far.get(c) + 1);
    const air = this.air(rest),
      rank = new Map();
    let free = true;
    for (let k = n; k > 1; k--) {
      const hold = holders(rest, keys[head]);
      let best = -1,
        seen = false;
      for (const c of rest) {
        if (c === keys[head] || hold.has(c)) continue;
        const open = STEP.some((step) => air.has(c + step));
        if (
          best >= 0 &&
          (seen === open ? far.get(best) - far.get(c) || best - c : seen ? 1 : -1) > 0
        )
          continue;
        best = c;
        seen = open;
      }
      free &&= seen;
      rest.delete(best);
      rank.set(best, k);
      if (seen) air.flow(best);
    }
    rank.set(keys[head], 1);
    const result = { rank, free };
    this.orders.set(head, result);
    return result;
  }
  /** Everything outside that is connected with the far away, in a box around the shape and above the floor. */
  air(rest) {
    const { cells } = this,
      low = [1, 1, 0].map((gap, k) => Math.min(...cells.map((cell) => cell[k])) - gap),
      high = [0, 1, 2].map((k) => Math.max(...cells.map((cell) => cell[k])) + 1),
      inside = (c) => {
        const x = (c % SPAN) - HALF,
          y = (Math.floor(c / SPAN) % SPAN) - HALF,
          z = Math.floor(c / SPAN / SPAN) - HALF;
        return (
          x >= low[0] && x <= high[0] && y >= low[1] && y <= high[1] && z >= low[2] && z <= high[2]
        );
      };
    const air = new (class extends Set {
      flow(start) {
        const list = [start];
        this.add(start);
        for (const c of list)
          for (const step of STEP)
            if (!this.has(c + step) && !rest.has(c + step) && inside(c + step)) {
              this.add(c + step);
              list.push(c + step);
            }
      }
    })();
    air.flow(pack(low[0], low[1], low[2]));
    return air;
  }
}

/** The cells that hold others: without one of them the set falls apart. Found by one search in depth. */
function holders(set, start) {
  const when = new Map([[start, 0]]),
    low = new Map([[start, 0]]),
    result = new Set(),
    path = [[start, start, 0]];
  let children = 0;
  while (path.length) {
    const top = path[path.length - 1],
      [c, from] = top;
    if (top[2] < 6) {
      const next = c + STEP[top[2]++];
      if (!set.has(next) || next === from) continue;
      if (when.has(next)) low.set(c, Math.min(low.get(c), when.get(next)));
      else {
        when.set(next, when.size);
        low.set(next, when.size - 1);
        path.push([next, c, 0]);
        if (c === start) children++;
      }
    } else {
      path.pop();
      if (c === start) break;
      low.set(from, Math.min(low.get(from), low.get(c)));
      if (from !== start && low.get(c) >= when.get(from)) result.add(from);
    }
  }
  if (children > 1) result.add(start);
  return result;
}

/** The side of a cube that has room for n modules. */
const side = (n) => Math.ceil(Math.cbrt(n) - 1e-9);
/** A plain block. */
function block(n) {
  const s = side(n);
  return Array.from({ length: n }, (_, i) => [i % s, Math.floor(i / s) % s, Math.floor(i / s / s)]);
}
/** The names of the two carpets: with rows along x and along y. */
const CARPETS = ['carpet along x', 'carpet along y'];
/** A carpet is one module thick. No other form gets on so fast. */
function carpet(n, way) {
  const wide = Math.round(Math.sqrt(n)),
    long = Math.ceil(n / wide);
  return Array.from({ length: n }, (_, i) => {
    const place = [i % long, Math.floor(i / long)];
    return [place[way], place[1 - way], 0];
  });
}

/** The drawing of a shape for n modules. If the shape maker refuses it, it is a plain block. */
function drawing(shape, n) {
  const key = JSON.stringify(shape) + ' ' + n;
  let draw = drawings.get(key);
  if (draw) return draw;
  let cells = CARPETS.includes(shape) ? carpet(n, CARPETS.indexOf(shape)) : null;
  if (shape && !cells && n >= LEAST && n <= MOST)
    try {
      cells = makeShape(shape, n, { ground: true }).cells;
    } catch {}
  draw = new Drawing(cells ?? block(n));
  draw.plain = !cells;
  if (drawings.size > 400) drawings.clear();
  drawings.set(key, draw);
  return draw;
}

module.exports = { DIR, STEP, LEAST, MOST, CARPETS, drawing, Drawing, holders, pack };
