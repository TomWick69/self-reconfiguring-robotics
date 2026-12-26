/* Cubes on a lattice: where they are, how one of them can move, and what holds the rest together.
 * RULES.md defines every term. All positions are whole numbers, all times are whole ticks. */
'use strict';

/** The six directions. Opposite ones are neighbors in this list, so i ^ 1 turns around. */
const directions = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ],
  /** For every direction the four that are square to it. */
  square = directions.map((_, i) => [0, 1, 2, 3, 4, 5].filter((j) => j >> 1 !== i >> 1));

const FREE = 0,
  MODULE = 1,
  WALL = 2;
const text = (cell) => cell[0] + ',' + cell[1] + ',' + cell[2];

/** Smallest box around some cells. */
function bounds(cells) {
  const low = [Infinity, Infinity, Infinity],
    high = [-Infinity, -Infinity, -Infinity];
  for (const cell of cells)
    for (let k = 0; k < 3; k++) {
      low[k] = Math.min(low[k], cell[k]);
      high[k] = Math.max(high[k], cell[k]);
    }
  return { low, high };
}

/**
 * A box of cells that are numbered from 0. Its outermost layer is a wall, and so is everything
 * below the floor, so a search never has to ask whether it leaves the box. A free layer
 * remains around all given cells. Along that layer the outside stays in one piece.
 */
class Space {
  /**
   * @param {number[][]} cells everything that must fit
   * @param {{ floor?: boolean }} [options]
   */
  constructor(cells, { floor = false } = {}) {
    const { low, high } = bounds(cells);
    if (floor && low[2] < 0) throw Error('A cell lies below the floor.');
    this.floor = floor;
    this.low = low.map((x) => x - 2);
    if (floor) this.low[2] = Math.max(this.low[2], -1);
    this.size = high.map((x, k) => x + 3 - this.low[k]);
    const [w, d, h] = this.size;
    this.volume = w * d * h;
    this.steps = directions.map(([x, y, z]) => x + w * (y + d * z));
    /** For every direction the four steps square to it. */
    this.sides = square.map((list) => list.map((j) => this.steps[j]));
  }
  /** @param {number[]} cell */
  at([x, y, z]) {
    const [a, b, c] = this.low,
      [w, d] = this.size;
    return x - a + w * (y - b + d * (z - c));
  }
  cell(i) {
    const [a, b, c] = this.low,
      [w, d] = this.size,
      x = i % w,
      y = ((i - x) / w) % d;
    return [x + a, y + b, (i - x - w * y) / (w * d) + c];
  }
  /** Whether a cell lies in the box and not in its wall. */
  holds(cell) {
    return cell.every((x, k) => x > this.low[k] && x < this.low[k] + this.size[k] - 1);
  }
  /** An empty map of the box with its walls. */
  blank() {
    const [w, d, h] = this.size,
      map = new Uint8Array(this.volume);
    let i = 0;
    for (let z = 0; z < h; z++)
      for (let y = 0; y < d; y++)
        for (let x = 0; x < w; x++, i++)
          if (!x || !y || !z || x === w - 1 || y === d - 1 || z === h - 1) map[i] = WALL;
    return map;
  }
  /** Steps between two cells if nothing is in the way. No walk is shorter. */
  apart(i, j) {
    const [w, d] = this.size,
      x = i % w,
      y = ((i - x) / w) % d,
      u = j % w,
      v = ((j - u) / w) % d;
    return (
      Math.abs(x - u) +
      Math.abs(y - v) +
      Math.abs((i - x - w * y) / (w * d) - (j - u - w * v) / (w * d))
    );
  }
}

/**
 * All moves of one module. Slides keep a full face on two resting modules side by side. A wrap
 * turns around one resting module and needs its corner cell and its new cell free.
 * @param {Space} space
 * @param {Uint8Array} map
 * @param {number} c cell of the module. The map must not show the module itself
 * @param {(to: number, corner: number, hold: number, other: number) => void} visit gets the new
 *   cell, the corner cell or -1 for a slide, and the one or two modules that carry the move
 */
function moves({ steps, sides }, map, c, visit) {
  for (let i = 0; i < 6; i++) {
    const next = c + steps[i];
    if (map[next] === FREE) {
      for (const b of sides[i])
        if (map[c + b] === MODULE && map[next + b] === MODULE) {
          visit(next, -1, c + b, next + b);
          break;
        }
    } else if (map[next] === MODULE)
      for (const b of sides[i])
        if (map[c + b] === FREE && map[next + b] === FREE) visit(next + b, c + b, next, -1);
  }
}

/**
 * Shortest walks of one module over a body that rests, counted in cells: a slide costs 1, a wrap 2.
 * This is A* with one bucket per cost, since all costs are small whole numbers.
 */
class Walker {
  /** @param {Space} space */
  constructor(space) {
    this.space = space;
    this.cost = new Int32Array(space.volume);
    this.back = new Int32Array(space.volume);
    this.corner = new Int32Array(space.volume);
    this.mark = new Int32Array(space.volume);
    this.round = 0;
  }
  /**
   * Walk from a cell until done(cell, cost) is true. Returns the last cell, or -1.
   * @param {Uint8Array} map
   * @param {number} from
   * @param {(cell: number, cost: number) => boolean} [done]
   * @param {{ allowed?: (cell: number) => boolean, far?: ArrayLike<number>, limit?: number }} [options]
   *   allowed: cells in which the module may stand, far: steps from every cell to the target that no way
   *   can beat, limit: only walks that cost less count
   */
  search(map, from, done = () => false, { allowed, far, limit = Infinity } = {}) {
    const { cost, back, corner, mark, space } = this,
      round = ++this.round,
      buckets = [],
      add = (c, d, before, via) => {
        const total = far ? d + far[c] : d;
        if (!(total < limit) || (mark[c] === round && cost[c] <= d)) return;
        if (allowed && d && !(allowed(c) && (via < 0 || allowed(via)))) return;
        mark[c] = round;
        cost[c] = d;
        back[c] = before;
        corner[c] = via;
        (buckets[total] ??= []).push(c);
      };
    add(from, 0, -1, -1);
    for (let total = 0; total < buckets.length; total++) {
      const bucket = buckets[total];
      while (bucket?.length) {
        const c = bucket.pop(),
          d = cost[c];
        // A better way to this cell was found in the meantime.
        if (total !== (far ? d + far[c] : d)) continue;
        if (done(c, d)) return c;
        moves(space, map, c, (to, via) => add(to, d + (via < 0 ? 1 : 2), c, via));
      }
    }
    return -1;
  }
  reached(c) {
    return this.mark[c] === this.round;
  }
  /** The moves that lead to a cell of the last search, as [cell, corner or -1] in order. */
  path(to) {
    const list = [];
    for (let c = to; this.back[c] >= 0; c = this.back[c]) list.push([c, this.corner[c]]);
    return list.reverse();
  }
}

/** Tells whether all neighbors of a cell are linked without the cell itself, and remembers the ways. */
class Scout {
  /** @param {Space} space */
  constructor({ volume, steps }) {
    this.steps = steps;
    this.mark = new Int32Array(volume);
    this.back = new Int32Array(volume);
    this.queue = new Int32Array(volume);
    this.round = 0;
    /** The cells of the last ways that were found around a cell. */
    this.known = new Map();
  }
  /**
   * As long as one can pass all cells of the known ways, and they reach every neighbor that there is now,
   * nobody has to look again. A neighbor that came later may hang on this cell alone.
   * @param {number} c
   * @param {(cell: number) => boolean} pass
   */
  linked(c, pass) {
    const known = this.known.get(c);
    if (known?.every(pass) && this.steps.every((s) => known.includes(c + s) || !pass(c + s)))
      return true;
    const ways = this.around(c, pass);
    if (ways) this.known.set(c, ways);
    return ways !== null;
  }
  /**
   * The cells of such ways, or null if the neighbors fall apart without this cell.
   * @param {number} c
   * @param {(cell: number) => boolean} pass
   * @returns {number[] | null}
   */
  around(c, pass) {
    const { steps, mark, back, queue } = this,
      round = ++this.round,
      goals = steps.map((s) => c + s).filter(pass);
    if (goals.length < 2) return [];
    let left = goals.length - 1,
      tail = 1;
    mark[c] = mark[goals[0]] = round;
    back[goals[0]] = -1;
    queue[0] = goals[0];
    for (let head = 0; head < tail && left; head++) {
      const at = queue[head];
      for (let i = 0; i < 6; i++) {
        const next = at + steps[i];
        if (mark[next] === round || !pass(next)) continue;
        mark[next] = round;
        back[next] = at;
        queue[tail++] = next;
        if (goals.includes(next)) left--;
      }
    }
    if (left) return null;
    const list = new Set();
    for (const goal of goals)
      for (let at = goal; at >= 0 && !list.has(at); at = back[at]) list.add(at);
    return [...list];
  }
}

/**
 * Split the free cells into regions that a module cannot leave. Region 1 is the outside, every
 * other one is a cavity. Modules and walls get 0.
 * @param {Space} space
 * @param {Uint8Array} map
 */
function regions(space, map) {
  const label = new Int32Array(space.volume),
    stack = new Int32Array(space.volume),
    { steps } = space,
    [w, d] = space.size,
    // The free layer along the wall belongs to the outside.
    first = 1 + w * (1 + d);
  let count = 0;
  const flood = (seed) => {
    let size = 1;
    stack[0] = seed;
    label[seed] = ++count;
    while (size) {
      const c = stack[--size];
      for (let i = 0; i < 6; i++) {
        const next = c + steps[i];
        if (map[next] === FREE && !label[next]) {
          label[next] = count;
          stack[size++] = next;
        }
      }
    }
  };
  flood(first);
  for (let c = 0; c < space.volume; c++) if (map[c] === FREE && !label[c]) flood(c);
  return { label, count };
}

/**
 * What hangs on what. For every module it tells how many others would lose their link to the
 * root if it were gone: 0 for a module that can leave, more for an articulation point.
 */
class Links {
  /** @param {Space} space */
  constructor(space) {
    this.space = space;
    this.order = new Int32Array(space.volume);
    this.lowest = new Int32Array(space.volume);
    this.size = new Int32Array(space.volume);
    this.hangs = new Int32Array(space.volume);
    this.parent = new Int32Array(space.volume);
    this.turn = new Uint8Array(space.volume);
  }
  /**
   * Depth-first search after Hopcroft and Tarjan, without recursion.
   * Returns the number of modules that are linked to the root.
   * @param {Uint8Array} map
   * @param {number} root cell of a module
   * @param {number} [without] a cell to leave out
   */
  trace(map, root, without = -1) {
    const { order, lowest, size, hangs, parent, turn, space } = this,
      { steps } = space;
    order.fill(0);
    let count = 0,
      c = root;
    const enter = (cell, from) => {
      order[cell] = lowest[cell] = ++count;
      size[cell] = 1;
      hangs[cell] = 0;
      turn[cell] = 0;
      parent[cell] = from;
    };
    enter(root, -1);
    while (c >= 0) {
      if (turn[c] < 6) {
        const next = c + steps[turn[c]++];
        if (map[next] !== MODULE || next === without) continue;
        if (!order[next]) {
          enter(next, c);
          c = next;
        } else if (next !== parent[c] && order[next] < lowest[c]) lowest[c] = order[next];
        continue;
      }
      const p = parent[c];
      if (p >= 0) {
        size[p] += size[c];
        if (lowest[c] < lowest[p]) lowest[p] = lowest[c];
        // The root holds everything together only if a second branch starts there.
        if (lowest[c] >= order[p]) hangs[p] += size[c];
      }
      c = p;
    }
    // All branches of the root count as hanging. One of them stays whole without it.
    let branches = 0;
    for (const s of steps) if (map[root + s] === MODULE && parent[root + s] === root) branches++;
    if (branches < 2) hangs[root] = 0;
    return count;
  }
  /** Whether a module was reached and nothing hangs on it. */
  loose(c) {
    return this.order[c] > 0 && !this.hangs[c];
  }
  /** Whether a cell hangs on another one, so that every way to the root leads through that one. */
  below(c, on) {
    while (c >= 0 && c !== on) {
      const p = this.parent[c];
      if (p === on) return this.lowest[c] >= this.order[on];
      c = p;
    }
    return false;
  }
}

/** Whether a set of cells is connected over shared faces. */
function connected(cells) {
  const rest = new Set(cells.map(text)),
    stack = cells.slice(0, 1);
  if (!cells.length) return false;
  rest.delete(text(cells[0]));
  while (stack.length) {
    const [x, y, z] = stack.pop();
    for (const [a, b, c] of directions) {
      const next = [x + a, y + b, z + c];
      if (rest.delete(text(next))) stack.push(next);
    }
  }
  return !rest.size;
}

/* Standing on the floor */

/** Convex hull of the squares under some cells, counterclockwise, in the plane of the floor. */
function footprint(feet) {
  const points = feet
    .flatMap(([x, y]) => [
      [x - 0.5, y - 0.5],
      [x + 0.5, y - 0.5],
      [x + 0.5, y + 0.5],
      [x - 0.5, y + 0.5],
    ])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const chain = [];
    for (const p of list) {
      while (chain.length > 1) {
        const [a, b] = chain.slice(-2);
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        chain.pop();
      }
      chain.push(p);
    }
    chain.pop();
    return chain;
  };
  return feet.length ? [...half(points), ...half([...points].reverse())] : [];
}
/**
 * How far a point lies inside a footprint: negative outside, -Infinity if there are no feet.
 * @param {number[][]} hull
 * @param {number[]} point
 */
function margin(hull, [x, y]) {
  let least = hull.length ? Infinity : -Infinity;
  for (let i = 0; i < hull.length; i++) {
    const [a, b] = hull[i],
      [c, d] = hull[(i + 1) % hull.length],
      length = Math.hypot(c - a, d - b);
    least = Math.min(least, ((c - a) * (y - b) - (d - b) * (x - a)) / length);
  }
  return least;
}

/** Stops at once if a time is not a whole tick. Every table of times goes through this. */
function tick(t) {
  if (!Number.isInteger(t) || t < 0) throw Error('Not a whole tick: ' + t);
  return t;
}

module.exports = {
  FREE,
  MODULE,
  WALL,
  directions,
  square,
  text,
  bounds,
  Space,
  Walker,
  Scout,
  Links,
  moves,
  regions,
  connected,
  footprint,
  margin,
  tick,
};
