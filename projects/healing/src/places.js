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
  SPAN = 16384,
  HALF = SPAN / 2,
  /** Fewer modules are too few for a shape, and more are too many for the program that draws it. */
  LEAST = 16,
  MOST = 2048;
/** A cell as one number. Works for coordinates between -8192 and 8191. */
const pack = (x, y, z) => x + HALF + (y + HALF) * SPAN + (z + HALF) * SPAN * SPAN,
  STEP = DIR.map(([x, y, z]) => x + y * SPAN + z * SPAN * SPAN);

/** @type {Map<string, Drawing>} */
const drawings = new Map();

/** The cells of a shape around the point [0, 0, 0], which is the middle of its lowest layer. */
class Drawing {
  /**
   * @param {number[][]} cells
   * @param {number[][] | null} [dead] cells with dead modules. Then the shape is in its place already, and it is
   *   not shifted
   */
  constructor(cells, dead = null) {
    this.plain = false;
    const n = cells.length,
      middle = dead
        ? [0, 0]
        : [0, 1].map((k) => Math.round(cells.reduce((sum, cell) => sum + cell[k], 0) / n)),
      low = dead ? 0 : Math.min(...cells.map((cell) => cell[2]));
    this.n = n;
    this.dead = dead ?? [];
    /** Can the living build it? This is worked out only if somebody dead is around. @type {boolean | undefined} */
    this.possible = undefined;
    /** Places that nobody can enter once the others are filled, see `shut`. @type {Set<number> | undefined} */
    this.shut = undefined;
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
  /** All places in the lowest layer, the ones closest to the middle first. */
  feet() {
    return this.cells
      .map((cell, i) => ({ cell, off: this.off[i] }))
      .filter(({ cell }) => !cell[2])
      .sort((a, b) => a.off - b.off)
      .map(({ cell }) => cell);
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
      index = this.index,
      // Dense 0..n-1 adjacency and 3x3x3 neighborhood offsets for fast exact removal testing.
      adj = Array.from({ length: n }, () => /** @type {number[]} */ ([])),
      far = new Int32Array(n).fill(-1);
    for (let u = 0; u < n; u++)
      for (const step of STEP) {
        const v = index.get(keys[u] + step);
        if (v !== undefined) adj[u].push(v);
      }
    const queue = new Int32Array(n);
    let qh = 0,
      qt = 0;
    far[head] = 0;
    queue[qt++] = head;
    while (qh < qt) {
      const u = queue[qh++],
        d = far[u] + 1;
      for (const v of adj[u])
        if (far[v] < 0) {
          far[v] = d;
          queue[qt++] = v;
        }
    }
    // Dense bounding grid (with 1-cell air rim on x, y, +z, and floor at min z) for O(1) air & local tests.
    const [low, high] = box(cells, this.dead),
      gw = high[0] - low[0] + 1,
      gd = high[1] - low[1] + 1,
      gh = high[2] - low[2] + 1,
      glayer = gw * gd,
      gsteps = [1, -1, gw, -gw, glayer, -glayer],
      // 0 = empty, 1 = occupied, 2 = outside air, 3 = a dead module, which is always in the way
      grid = new Uint8Array(gw * gd * gh),
      at = new Int32Array(n);
    for (const cell of this.dead)
      if (within(cell, low, high))
        grid[cell[0] - low[0] + gw * (cell[1] - low[1] + gd * (cell[2] - low[2]))] = 3;
    for (let u = 0; u < n; u++) {
      const [x, y, z] = cells[u],
        g = x - low[0] + gw * (y - low[1] + gd * (z - low[2]));
      at[u] = g;
      grid[g] = 1;
    }
    const aqueue = new Int32Array(grid.length),
      flow = (start) => {
        let ah = 0,
          at_ = 0;
        grid[start] = 2;
        aqueue[at_++] = start;
        while (ah < at_) {
          const p = aqueue[ah++],
            x = p % gw,
            y = Math.floor(p / gw) % gd,
            z = Math.floor(p / glayer);
          if (x > 0 && !grid[p - 1]) ((grid[p - 1] = 2), (aqueue[at_++] = p - 1));
          if (x + 1 < gw && !grid[p + 1]) ((grid[p + 1] = 2), (aqueue[at_++] = p + 1));
          if (y > 0 && !grid[p - gw]) ((grid[p - gw] = 2), (aqueue[at_++] = p - gw));
          if (y + 1 < gd && !grid[p + gw]) ((grid[p + gw] = 2), (aqueue[at_++] = p + gw));
          if (z > 0 && !grid[p - glayer]) ((grid[p - glayer] = 2), (aqueue[at_++] = p - glayer));
          if (z + 1 < gh && !grid[p + glayer])
            ((grid[p + glayer] = 2), (aqueue[at_++] = p + glayer));
        }
      };
    // Nobody is in the topmost layer of the box, so this cell is outside for sure.
    flow(glayer * (gh - 1));
    // Candidates sorted in exact preference order: furthest from head, then largest packed key.
    const cand = Array.from({ length: n }, (_, u) => u)
      .filter((u) => u !== head)
      .sort((a, b) => far[b] - far[a] || keys[b] - keys[a]);
    const alive = new Uint8Array(n).fill(1),
      seen = new Int32Array(n),
      targets = new Int32Array(n),
      bfs = new Int32Array(n),
      rank = new Map();
    let stamp = 0,
      free = true;
    /** Exact non-articulation test: local 3x3x3 simple-point fast path, then local-reconnection BFS. */
    const removable = (u) => {
      const g = at[u],
        z0 = Math.floor(g / glayer);
      let nearCount = 0,
        firstNb = -1;
      const nbs = adj[u];
      for (let i = 0; i < nbs.length; i++) {
        const v = nbs[i];
        if (alive[v]) {
          nearCount++;
          firstNb = v;
        }
      }
      if (nearCount <= 1) return true;
      // Local 3x3x3 cube check: if all 6-neighbors are mutually 6-connected inside the cube, u cannot cut.
      let mask = 0,
        nearMask = 0,
        seed = -1;
      for (let dz = -1, bit = 0; dz <= 1; dz++) {
        const nz = z0 + dz;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++, bit++)
            if (bit !== 13 && nz >= 0 && nz < gh && grid[g + dx + gw * dy + glayer * dz] === 1)
              mask |= 1 << bit;
      }
      const fbits = [14, 12, 16, 10, 22, 4];
      for (let i = 0; i < 6; i++) {
        if (i === 5 && z0 === 0) continue;
        if (grid[g + gsteps[i]] === 1) {
          nearMask |= 1 << fbits[i];
          seed = fbits[i];
        }
      }
      let reach = 1 << seed;
      for (;;) {
        const next =
          reach |
          (((reach & 0o333333333) << 1) & mask) |
          (((reach & 0o666666666) >> 1) & mask) |
          (((reach & 0o077077077) << 3) & mask) |
          (((reach & 0o770770770) >> 3) & mask) |
          ((reach << 9) & mask) |
          ((reach >>> 9) & mask);
        if ((next & nearMask) === nearMask) return true;
        if (next === reach) break;
        reach = next;
      }
      // Exact fallback: BFS in alive \ {u} from firstNb until all alive neighbors of u are reached.
      const tag = ++stamp;
      for (let i = 0; i < nbs.length; i++) if (alive[nbs[i]]) targets[nbs[i]] = tag;
      let bh = 0,
        bt = 0,
        found = 1;
      seen[firstNb] = tag;
      bfs[bt++] = firstNb;
      while (bh < bt) {
        const p = bfs[bh++],
          list = adj[p];
        for (let i = 0; i < list.length; i++) {
          const q = list[i];
          if (q === u || !alive[q] || seen[q] === tag) continue;
          seen[q] = tag;
          if (targets[q] === tag && ++found === nearCount) return true;
          bfs[bt++] = q;
        }
      }
      return false;
    };
    const isAir = (u) => {
      const g = at[u],
        z0 = Math.floor(g / glayer);
      return (
        grid[g + 1] === 2 ||
        grid[g - 1] === 2 ||
        grid[g + gw] === 2 ||
        grid[g - gw] === 2 ||
        grid[g + glayer] === 2 ||
        (z0 > 0 && grid[g - glayer] === 2)
      );
    };
    /** Among the dead: is there a slide or a wrap that leads out of this place, past living modules only? */
    const exit = (u) => {
      const g = at[u],
        floor = g < glayer ? 5 : 6;
      for (let a = 0; a < floor; a++) {
        if (grid[g + gsteps[a]] !== 2) continue;
        for (let b = 0; b < floor; b++)
          if (a >> 1 !== b >> 1 && grid[g + gsteps[b]] === 1) {
            const far = grid[g + gsteps[a] + gsteps[b]];
            if (far === 1 || far === 2) return true;
          }
      }
      return false;
    };
    const first = (test) => cand.find((u) => alive[u] && test(u) && removable(u)) ?? -1,
      among = this.dead.length > 0;
    for (let k = n; k > 1; k--) {
      let best = first(among ? (u) => isAir(u) && exit(u) : isAir);
      free &&= best >= 0;
      if (best < 0 && among) best = first(isAir);
      const open = best >= 0;
      if (!open) best = first(() => true);
      alive[best] = 0;
      grid[at[best]] = 0;
      rank.set(keys[best], k);
      if (open) flow(at[best]);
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

/**
 * A box around a shape with a rim of one empty cell at the sides and on top. Dead modules close to the shape are
 * inside it, too, for they can wall something in. @param {number[][]} cells @param {number[][]} dead
 */
function box(cells, dead) {
  const low = [0, 1, 2].map((k) => Math.min(...cells.map((cell) => cell[k]))),
    high = [0, 1, 2].map((k) => Math.max(...cells.map((cell) => cell[k]))),
    close = dead.filter((cell) => cell.every((v, k) => v >= low[k] - NEAR && v <= high[k] + NEAR));
  return [
    low.map((v, k) => (k < 2 ? Math.min(v, ...close.map((cell) => cell[k])) - 1 : v)),
    high.map((v, k) => Math.max(v, ...close.map((cell) => cell[k])) + 1),
  ];
}
const NEAR = 8,
  /** Is this cell in the box, but not in its rim? */
  within = (cell, low, high) =>
    cell.every((v, k) => (k < 2 ? v > low[k] : v >= low[k]) && v < high[k]);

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
const CARPETS = ['carpet along x', 'carpet along y'],
  /** The last resort between dead modules: everybody as close as possible to one cell on the floor. */
  HEAP = 'heap',
  /** Carpets and heaps have no fixed places. They flow around the dead like water, and always have room for all. */
  poured = (shape) => shape === HEAP || CARPETS.includes(shape);
/** A carpet is one module thick. No other form gets on so fast. */
function carpet(n, way) {
  const wide = Math.round(Math.sqrt(n)),
    long = Math.ceil(n / wide);
  return Array.from({ length: n }, (_, i) => {
    const place = [i % long, Math.floor(i / long)];
    return [place[way], place[1 - way], 0];
  });
}

/**
 * A robot that has lost or found a few modules keeps its old drawing for `base` modules. Only the places that are
 * missed least are dropped or added. So nearly everybody can stay where it is.
 */
const PATCH = 16,
  patches = (n, base) =>
    n >= LEAST && base >= LEAST && base <= MOST && PATCH * Math.abs(n - base) <= base;

/**
 * The drawing of a shape for n modules. If the shape maker refuses it, it is a plain block.
 * @param {any} shape @param {number} n @param {number} [base] see `patches`
 * @param {number[][]} [dead] cells with dead modules, as seen from the drawing. Those inside the shape count as
 *   filled, so the drawing has fewer places for the living. A carpet flows around them and always has n
 */
function drawing(shape, n, base = n, dead = NOBODY) {
  if (base !== n && !patches(n, base)) base = n;
  const key =
    JSON.stringify(shape) + ' ' + n + ' ' + base + (dead.length ? ' ' + dead.join(';') : '');
  let draw = drawings.get(key);
  if (draw) {
    // The one that nobody has asked for lately has to go first.
    drawings.delete(key);
    drawings.set(key, draw);
    return draw;
  }
  if (dead.length) draw = around(shape, n, base, dead);
  else {
    let cells = CARPETS.includes(shape) ? carpet(n, CARPETS.indexOf(shape)) : null;
    if (shape && !cells && n >= LEAST && n <= MOST)
      try {
        ({ cells } = makeShape(shape, n, {
          ground: true,
          hollow: Boolean(shape.hollow),
          metrics: false,
          base,
        }));
      } catch {}
    draw = new Drawing(cells ?? block(n));
    draw.plain = !cells;
  }
  if (drawings.size > 400) drawings.delete(drawings.keys().next().value);
  drawings.set(key, draw);
  return draw;
}
/** @type {number[][]} */
const NOBODY = [];

/** The places that are left to the living. */
function around(shape, n, base, dead) {
  const taken = new Set(dead.map(([x, y, z]) => pack(x, y, z)));
  if (shape === HEAP) return new Drawing(pile(n, taken), dead);
  const { cells, plain } = drawing(shape, n, base),
    left = CARPETS.includes(shape)
      ? flood(cells, taken)
      : cells.filter(([x, y, z]) => !taken.has(pack(x, y, z))),
    draw = new Drawing(left, dead);
  draw.plain = plain;
  return draw;
}
/** The n cells around the middle that one can get to without passing somebody dead, the closest ones first. */
function pile(n, taken) {
  const list = [],
    seen = new Set([...taken, pack(0, 0, 0)]),
    /** The cells that wait, sorted by the square of their distance. @type {number[][][]} */
    edge = [[[0, 0, 0]]];
  for (;;) {
    const cell = edge.find((row) => row?.length)?.shift();
    if (!cell || list.push(cell) === n) return list;
    for (const step of DIR) {
      const next = cell.map((v, k) => v + step[k]),
        key = pack(next[0], next[1], next[2]);
      if (next[2] < 0 || seen.has(key)) continue;
      seen.add(key);
      (edge[next.reduce((sum, v) => sum + v * v, 0)] ??= []).push(next);
    }
  }
}
/**
 * Pour a carpet out like water. It begins in the middle and always takes the cell that belongs to it most: first
 * the cells of the carpet, then those beside it, the nearest ones first. So it flows around whatever is in the way.
 * If the dead enclose the place where it begins, and there is no room for it, it begins at the next one.
 */
function flood(cells, taken) {
  const [low, high] = [Math.min, Math.max].map((most) =>
      [0, 1].map((k) => most(...cells.map((cell) => cell[k]))),
    ),
    out = ([x, y]) => Math.max(low[0] - x, x - high[0], 0) + Math.max(low[1] - y, y - high[1], 0),
    seen = new Set(taken),
    /** Pour it out from one cell. If there is not enough room for all, the answer is null. */
    pour = (first) => {
      /** The cells that wait, sorted by how far they are outside. @type {number[][][]} */
      const edge = [],
        list = [],
        reach = (cell) => {
          const key = pack(cell[0], cell[1], 0);
          if (seen.has(key)) return;
          seen.add(key);
          (edge[out(cell)] ??= []).push(cell);
        };
      reach(first);
      while (list.length < cells.length) {
        const cell = edge.find((row) => row?.length)?.shift();
        if (!cell) return null;
        list.push(cell);
        for (const [x, y] of DIR.slice(0, 4)) reach([cell[0] + x, cell[1] + y, 0]);
      }
      return list;
    };
  for (const cell of cells.toSorted((a, b) => Math.hypot(...a) - Math.hypot(...b))) {
    const list = pour(cell);
    if (list) return list;
  }
  // Everything is taken or too narrow. Then the robot begins beside it, and at some point nobody is in the way.
  for (let x = high[0] + 1; ; x++) {
    const list = pour([x, 0, 0]);
    if (list) return list;
  }
}
/**
 * The drawing with exactly n places for the living at this place, or null if there is none that they can build: they
 * have to hang together without the dead, and one of them has to stand on the floor. `shut` tells which of the places
 * nobody can enter any more.
 */
function fit(shape, n, base, dead) {
  if (!dead.length) return { draw: drawing(shape, n, base), size: n, base };
  // At first all of the dead count as filled places. If they died at home, this is the old drawing. Without an
  // answer from there the search begins once more with none of them.
  for (const first of poured(shape) ? [n] : [n + dead.length, n])
    for (let size = first, tries = 0; tries < 8; tries++) {
      const old = patches(size, base) ? base : size,
        full = drawing(shape, size, old),
        inside = poured(shape) ? 0 : dead.filter(([x, y, z]) => full.has(x, y, z)).length;
      if (size - inside === n) {
        const draw = drawing(shape, size, old, dead);
        draw.possible ??= possible(draw);
        draw.shut ??= shut(draw);
        // A heap in a pit between the dead can have no room for all.
        if (draw.possible && draw.cells.length === n)
          return { draw, size, base: old, shut: draw.shut };
        break;
      }
      size = n + inside;
    }
  return null;
}
function possible({ cells, index }) {
  if (!cells.some((cell) => !cell[2])) return false;
  const seen = new Set([index.keys().next().value]);
  for (const c of seen) for (const step of STEP) if (index.has(c + step)) seen.add(c + step);
  return seen.size === cells.length;
}

/**
 * The places that nobody can ever enter, whatever the order in which the others are filled: the dead carry nobody,
 * and they wall in the way there. They are fine for those who stand in them already.
 */
function shut({ cells, index, dead }) {
  const [low, high] = box(cells, dead),
    wide = high.map((v, k) => v - low[k] + 1),
    column = ([x, y]) => x - low[0] + wide[0] * (y - low[1]),
    number = (cell) => column(cell) + wide[0] * wide[1] * (cell[2] - low[2]),
    inside = (cell) => cell.every((v, k) => v >= low[k] && v <= high[k]),
    blocked = new Uint8Array(wide[0] * wide[1] * wide[2]),
    /** The highest dead module in every column. Above it there is nothing but sky. */
    top = new Int16Array(wide[0] * wide[1]).fill(-1),
    plus = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  for (const cell of dead)
    if (within(cell, low, high)) {
      blocked[number(cell)] = 1;
      top[column(cell)] = Math.max(top[column(cell)], cell[2]);
    }
  const free = (cell) => cell[2] >= low[2] && !(inside(cell) && blocked[number(cell)]),
    above = (cell, other) =>
      cell[0] === other[0] && cell[1] === other[1] && cell[2] < other[2] ? 1 : 0;
  /** Does a way lead from here to the outside if these two cells are filled? */
  const leads = (from, c, wall) => {
    const list = [from],
      seen = new Set([number(c), number(wall), number(from)]);
    for (const cell of list) {
      if (cell[2] > top[column(cell)] && !above(cell, c) && !above(cell, wall)) return true;
      for (const step of DIR) {
        const next = plus(cell, step);
        if (!free(next)) continue;
        if (!inside(next)) return true;
        if (seen.has(number(next))) continue;
        seen.add(number(next));
        list.push(next);
      }
    }
    return false;
  };
  /** Come from the side `a` along a wall at the side `b`, or around the edge of the module there. */
  const way = (c, a, b) => {
    const beside = plus(c, a),
      wall = plus(c, b);
    return (
      free(beside) &&
      index.has(pack(wall[0], wall[1], wall[2])) &&
      free(plus(beside, b)) &&
      leads(beside, c, wall)
    );
  };
  return new Set(
    cells
      .filter((c) => !DIR.some((a, i) => DIR.some((b, k) => i >> 1 !== k >> 1 && way(c, a, b))))
      .map(([x, y, z]) => pack(x, y, z)),
  );
}

/**
 * A robot that stands only on dead modules lets itself down as a rope. It hangs on the module that holds on to the
 * dead one, goes one step to the side if there is no room below, and then straight down.
 * @param {number} n @param {number} side a horizontal direction, or -1 if it can go straight down
 */
function rope(n, side) {
  const key = 'rope ' + n + ' ' + side,
    known = drawings.get(key);
  if (known) return known;
  const draw = new Drawing(
    Array.from({ length: n }, (_, i) =>
      side < 0
        ? [0, 0, n - 1 - i]
        : [i ? DIR[side][0] : 0, i ? DIR[side][1] : 0, n - 1 - Math.max(0, i - 1)],
    ),
    NOBODY,
  );
  drawings.set(key, draw);
  return draw;
}

module.exports = {
  DIR,
  STEP,
  SPAN,
  HALF,
  LEAST,
  MOST,
  CARPETS,
  HEAP,
  poured,
  drawing,
  fit,
  rope,
  patches,
  Drawing,
  holders,
  pack,
};
