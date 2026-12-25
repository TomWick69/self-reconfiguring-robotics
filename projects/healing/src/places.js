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
    const low = [1, 1, 0].map((gap, k) => Math.min(...cells.map((c) => c[k])) - gap),
      high = [0, 1, 2].map((k) => Math.max(...cells.map((c) => c[k])) + 1),
      gw = high[0] - low[0] + 1,
      gd = high[1] - low[1] + 1,
      gh = high[2] - low[2] + 1,
      glayer = gw * gd,
      gsteps = [1, -1, gw, -gw, glayer, -glayer],
      // 0 = empty, 1 = occupied, 2 = outside air
      grid = new Uint8Array(gw * gd * gh),
      at = new Int32Array(n);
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
          if (z + 1 < gh && !grid[p + glayer]) ((grid[p + glayer] = 2), (aqueue[at_++] = p + glayer));
        }
      };
    flow(0);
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
    for (let k = n; k > 1; k--) {
      let best = -1,
        open = false;
      for (let i = 0; i < cand.length; i++) {
        const u = cand[i];
        if (!alive[u] || !isAir(u)) continue;
        if (removable(u)) {
          best = u;
          open = true;
          break;
        }
      }
      if (best < 0)
        for (let i = 0; i < cand.length; i++) {
          const u = cand[i];
          if (!alive[u]) continue;
          if (removable(u)) {
            best = u;
            break;
          }
        }
      free &&= open;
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
      cells = makeShape(shape, n, { ground: true, hollow: Boolean(shape.hollow), metrics: false })
        .cells;
    } catch {}
  draw = new Drawing(cells ?? block(n));
  draw.plain = !cells;
  if (drawings.size > 400) drawings.delete(drawings.keys().next().value);
  drawings.set(key, draw);
  return draw;
}

module.exports = { DIR, STEP, SPAN, HALF, LEAST, MOST, CARPETS, drawing, Drawing, holders, pack };
