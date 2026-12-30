/* Blocks of cells: neighbors, pieces, voids and cut cells.
 *
 * A block is a box of cells with an empty rim around it, so that every cell of a shape has six
 * neighbors in the same array. */
'use strict';

/** Whole boxes are kept in memory. This many cells fit into any computer, and only thin diagonal shapes need more. */
const ROOM = 2 ** 24;
/** The number of cells in a box, if that is not too much. */
function roomy(w, d, h) {
  if (w * d * h > ROOM)
    throw Error(
      'This would need a box of ' + [w, d, h].join(' × ') + ' cells, and that is too much room.',
    );
  return w * d * h;
}

/** A box of cells from lo to lo + size, plus a rim. The first cell of the array is lo - rim. */
class Block {
  constructor(lo, size, rim = 2) {
    this.lo = lo;
    this.size = size;
    this.rim = rim;
    this.w = size[0] + 2 * rim;
    this.d = size[1] + 2 * rim;
    this.h = size[2] + 2 * rim;
    this.length = roomy(this.w, this.d, this.h);
    this.data = new Uint8Array(this.length);
    this.steps = [1, -1, this.w, -this.w, this.w * this.d, -this.w * this.d];
  }
  /** Index of a cell given by its place in the box. */
  at(x, y, z) {
    return x + this.rim + this.w * (y + this.rim + this.d * (z + this.rim));
  }
  cell(i) {
    const { w, d, rim, lo } = this,
      x = i % w,
      y = Math.floor(i / w) % d,
      z = Math.floor(i / (w * d));
    return [x - rim + lo[0], y - rim + lo[1], z - rim + lo[2]];
  }
  /** Not on the outermost layer of the array, so that all six neighbors exist. */
  wide(i) {
    const { w, d, h } = this,
      x = i % w,
      y = Math.floor(i / w) % d,
      z = Math.floor(i / (w * d));
    return x > 0 && x < w - 1 && y > 0 && y < d - 1 && z > 0 && z < h - 1;
  }
  count(data = this.data) {
    let n = 0;
    for (let i = 0; i < data.length; i++) if (data[i]) n++;
    return n;
  }
  /** Cells of the set, sorted by z, then y, then x. */
  cells(data = this.data) {
    const out = [];
    for (let i = 0; i < data.length; i++) if (data[i]) out.push(this.cell(i));
    return out;
  }
  static from(cells, rim = 2) {
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    for (const c of cells)
      for (let k = 0; k < 3; k++) {
        if (c[k] < lo[k]) lo[k] = c[k];
        if (c[k] > hi[k]) hi[k] = c[k];
      }
    const block = new Block(lo, [hi[0] - lo[0] + 1, hi[1] - lo[1] + 1, hi[2] - lo[2] + 1], rim);
    for (const c of cells) block.data[block.at(c[0] - lo[0], c[1] - lo[1], c[2] - lo[2])] = 1;
    return block;
  }
}

/** Number the pieces of a set. Returns a label per cell, 0 for empty cells, and the size of every piece. */
function pieces(block, data = block.data) {
  const label = new Int32Array(block.length),
    sizes = [0],
    stack = [];
  for (let i = 0; i < data.length; i++) {
    if (!data[i] || label[i]) continue;
    const id = sizes.length;
    let size = 0;
    label[i] = id;
    stack.push(i);
    while (stack.length) {
      const p = stack.pop();
      size++;
      for (const s of block.steps)
        if (data[p + s] && !label[p + s]) {
          label[p + s] = id;
          stack.push(p + s);
        }
    }
    sizes.push(size);
  }
  return { label, sizes, count: sizes.length - 1 };
}

/** Empty cells that no path over faces links to the outside. Returns 1 for each of them. */
function enclosed(block, data = block.data) {
  const { w, d, h, steps } = block,
    seen = Uint8Array.from(data, (v) => (v ? 1 : 0)),
    stack = [];
  const open = (i) => {
    if (!seen[i]) {
      seen[i] = 1;
      stack.push(i);
    }
  };
  // Start from all sides of the array. Its sides have fewer neighbors, so they are handled first.
  for (let z = 0; z < h; z++)
    for (let y = 0; y < d; y++)
      for (let x = 0; x < w; x++)
        if (!x || !y || !z || x === w - 1 || y === d - 1 || z === h - 1)
          seen[x + w * (y + d * z)] = 2;
  for (let z = 1; z < h - 1; z++)
    for (let y = 1; y < d - 1; y++)
      for (let x = 1; x < w - 1; x++)
        if (x === 1 || y === 1 || z === 1 || x === w - 2 || y === d - 2 || z === h - 2)
          open(x + w * (y + d * z));
  while (stack.length) {
    const p = stack.pop();
    for (const s of steps) open(p + s);
  }
  for (let i = 0; i < seen.length; i++) seen[i] = seen[i] ? 0 : 1;
  return seen;
}

/** Cells whose removal would split the shape: the articulation points of the face graph. */
function articulation(block, data = block.data) {
  const { steps } = block,
    order = new Int32Array(block.length),
    low = new Int32Array(block.length),
    out = [];
  let clock = 0;
  for (let root = 0; root < data.length; root++) {
    if (!data[root] || order[root]) continue;
    // One frame per cell: the cell, its parent and the next direction to try.
    const cells = [root],
      from = [-1],
      next = [0],
      cut = new Set();
    let children = 0;
    order[root] = low[root] = ++clock;
    while (cells.length) {
      const top = cells.length - 1,
        p = cells[top];
      if (next[top] < 6) {
        const q = p + steps[next[top]++];
        if (!data[q] || q === from[top]) continue;
        if (order[q]) {
          if (order[q] < low[p]) low[p] = order[q];
          continue;
        }
        order[q] = low[q] = ++clock;
        cells.push(q);
        from.push(p);
        next.push(0);
        continue;
      }
      cells.pop();
      next.pop();
      const parent = from.pop();
      if (parent < 0) continue;
      if (low[p] < low[parent]) low[parent] = low[p];
      if (parent === root) children++;
      else if (low[p] >= order[parent]) cut.add(parent);
    }
    if (children > 1) cut.add(root);
    out.push(...cut);
  }
  return out.sort((a, b) => a - b);
}

/** Are all cells joined over faces? An empty set is not. */
function connected(cells) {
  if (!cells.length) return false;
  let span = 0;
  for (let k = 0; k < 3; k++) {
    let low = Infinity,
      high = -Infinity;
    for (const c of cells) {
      if (c[k] < low) low = c[k];
      if (c[k] > high) high = c[k];
    }
    span += high - low;
  }
  // A connected set of n cells never spans more than this. It also keeps the array small.
  return span < cells.length && pieces(Block.from(cells, 1)).count === 1;
}
function cutCells(cells) {
  const block = Block.from(cells, 1);
  return articulation(block).map((i) => block.cell(i));
}
/** Every void as a list of its cells. */
function voids(cells) {
  if (!cells.length) return [];
  const block = Block.from(cells, 2),
    inner = enclosed(block),
    { label, count } = pieces(block, inner),
    out = Array.from({ length: count }, () => []);
  for (let i = 0; i < label.length; i++) if (label[i]) out[label[i] - 1].push(block.cell(i));
  return out;
}

module.exports = { roomy, Block, pieces, enclosed, articulation, connected, cutCells, voids };
