/* Synchronized crossings of 3D obstacles by many identical modules.
 *
 * The swarm is a window that slides along a strand of cells. The last module
 * lets go, rolls over the others and locks on in front. Many do so at once,
 * all on one shared beat. Schedules are safe but not claimed to be optimal. */
'use strict';
const K = require('./lattice');
const { rise } = require('./siphon');
const { sub, dot, norm } = K.vector;
// Cells per axis, the ends of the floor and its half width.
const SIZE = 8192,
  HALF = SIZE / 2,
  FAR = 4000,
  WIDE = 60,
  DEEP = -50,
  // Distinct cells that a route key can hold.
  CELLS = 4194304,
  // Last sideways steps that a strand key can tell apart.
  SIDES = 129,
  // A beat that never comes.
  FOREVER = 2 ** 31 - 1;
const slab = (x0, x1, y0, y1, z0, z1, tag) => ({ ...K.box([x0, y0, z0], [x1, y1, z1]), tag });
const courses = {
  open: 'Open floor',
  wall: 'Over a wall',
  around: 'Around a wall',
  window: 'Through a window',
  under: 'Under a bar',
  gap: 'Across a gap',
  ledge: 'Up a ledge',
  drop: 'Down a ledge',
  stairs: 'Up a staircase',
};
const defaults = {
  height: 4,
  thickness: 1,
  width: 8,
  opening: 3,
  sill: 1.5,
  gap: 4,
  landing: 0,
  /** Steps of a staircase. Zero stands for one step per unit of height. */
  steps: 0,
};
/**
 * Solid boxes for one obstacle. The near face is always at x = 0, the start
 * floor is z = 0 and the same physical course is used for every shape. A far floor
 * can lie above the top of a wall. Then nothing of the wall is left to see.
 * @param {string} kind
 * @param {Partial<typeof defaults>} [options]
 */
function course(kind, options = {}) {
  if (!Object.hasOwn(courses, kind)) throw Error('Unknown course');
  const o = { ...defaults, ...options };
  for (const [key, value] of Object.entries(o))
    if (!Number.isFinite(value) || (key !== 'landing' && value < 0) || Math.abs(value) > 40)
      throw Error('Invalid ' + key);
  const { height: h, thickness: t, width: w, opening: a, sill, gap: g, landing } = o;
  const floor = (x0, x1, z) => slab(x0, x1, -WIDE, WIDE, DEEP, z, 'floor');
  let boxes,
    exit = t,
    end = landing;
  if (kind === 'gap') {
    boxes = [floor(-FAR, 0, 0), floor(g, FAR, landing)];
    exit = g;
  } else if (kind === 'ledge' || kind === 'drop') {
    end = kind === 'ledge' ? h : -h;
    boxes = [floor(-FAR, 0, 0), floor(0, FAR, end)];
    exit = 0;
  } else if (kind === 'stairs') {
    const steps = Math.round(o.steps) || Math.max(1, Math.round(h));
    boxes = [floor(-FAR, 0, 0)];
    for (let i = 0; i < steps; i++)
      boxes.push(floor(i * 2, i === steps - 1 ? FAR : i * 2 + 2, (h * (i + 1)) / steps));
    exit = 2 * (steps - 1);
    end = h;
  } else {
    boxes = [floor(-FAR, 0, 0), floor(0, FAR, landing)];
    /** The part of a wall that rises above the far floor. */
    const wall = (y0, y1, low, high) => {
      if (high > Math.max(low, landing) && y1 > y0)
        boxes.push(slab(0, t, y0, y1, Math.max(low, landing), high, 'wall'));
    };
    if (kind === 'wall') wall(-WIDE, WIDE, landing, h);
    if (kind === 'around') wall(-w / 2, w / 2, landing, h);
    if (kind === 'under') wall(-WIDE, WIDE, a, a + h);
    if (kind === 'window') {
      wall(-WIDE, -a / 2, landing, sill + a + h);
      wall(a / 2, WIDE, landing, sill + a + h);
      wall(-a / 2, a / 2, sill + a, sill + a + h);
      wall(-a / 2, a / 2, landing, sill);
    }
    if (kind === 'open') exit = 0;
  }
  return { kind, name: courses[kind], options: o, boxes, exit, end };
}
/**
 * The same course with heights rounded to whole layers of one stance. A strand
 * then rests on top of a wall or a ledge instead of hovering just above it.
 *
 * Every step of a staircase has to be a whole number of layers too. The staircase gets
 * number of steps, up to one more or less, that brings its height closest to the wish.
 */
function fitted(base, stance, kind, options = {}) {
  const step = K.layer(K.shape(base, stance)),
    o = { ...defaults, ...options };
  const snap = (z, least) =>
    Math.sign(z || 1) * Math.max(least, Math.round(Math.abs(z) / step)) * step;
  if (kind === 'stairs') {
    const wish = Math.round(o.steps) || Math.max(1, Math.round(o.height));
    let best = { off: Infinity, steps: wish, height: o.height };
    for (let steps = Math.max(1, wish - 1); steps <= wish + 1; steps++) {
      const height = snap(o.height / steps, 1) * steps,
        off = Math.abs(height - o.height) + 1e-6 * Math.abs(steps - wish);
      if (off < best.off) best = { off, steps, height };
    }
    return course(kind, { ...o, steps: best.steps, height: best.height });
  }
  return course(kind, {
    ...o,
    height: kind === 'under' ? o.height : snap(o.height, 1),
    sill: snap(o.sill, 0),
    landing: snap(o.landing, 0),
  });
}
const FREE = 1,
  ROCK = 2,
  OUTSIDE = 3;
/** Cells of one lattice inside one course. Everything is computed on first use. */
class World {
  constructor(
    shape,
    boxes,
    { shift = [0, 0, 0], ceiling = 24, side = 14, range = [-60, 60] } = {},
  ) {
    this.shape = shape;
    this.boxes = boxes;
    this.shift = [shift[0], shift[1], shift[2] + shape.floor];
    this.ceiling = ceiling;
    this.side = side;
    this.range = range;
    this.ids = new Map();
    this.cells = [];
    this.centers = [];
    this.state = [];
    this.near = [];
    this.legal = [];
    this.feet = [];
    this.all = [];
  }
  id(u, v, w, t) {
    const key = ((u + HALF) * SIZE + v + HALF) * SIZE * 2 + (w + HALF) * 2 + t;
    let id = this.ids.get(key);
    if (id === undefined) {
      id = this.cells.length;
      if (id >= CELLS) throw Error('The course is too large');
      this.ids.set(key, id);
      const c = this.shape.at([u, v, w, t]);
      this.cells.push([u, v, w, t]);
      this.centers.push([c[0] + this.shift[0], c[1] + this.shift[1], c[2] + this.shift[2]]);
      this.state.push(0);
      this.near.push(undefined);
      this.legal.push(undefined);
      this.all.push(undefined);
    }
    return id;
  }
  offset(id, [u, v, w, t]) {
    const c = this.cells[id];
    return this.id(c[0] + u, c[1] + v, c[2] + w, t);
  }
  /** Rock is terrain inside the cell. Outside is the edge of the region we search. */
  kind(id) {
    if (this.state[id]) return this.state[id];
    const c = this.centers[id];
    let value = FREE;
    if (
      c[2] > this.ceiling ||
      Math.abs(c[1]) > this.side ||
      c[0] < this.range[0] ||
      c[0] > this.range[1]
    )
      value = OUTSIDE;
    else {
      const outline = this.shape.outlines[this.cells[id][3]];
      if (this.boxes.some((b) => K.enters(outline, c, b, 1e-6))) value = ROCK;
    }
    return (this.state[id] = value);
  }
  blocked(id) {
    return this.kind(id) !== FREE;
  }
  neighbors(id) {
    return (this.near[id] ??= this.shape.near[this.cells[id][3]].map((n) => ({
      id: this.offset(id, n.cell),
      face: n.contact === 'face',
      axial: n.axial,
    })));
  }
  /** Does the cell lie against the floor, a wall or an edge of the terrain? */
  hugs(id) {
    return this.neighbors(id).some((n) => this.kind(n.id) === ROCK);
  }
  /** Does a module in this cell rest on top of something: the floor, a ledge or a wall? */
  stands(id) {
    if (this.feet[id] !== undefined) return this.feet[id];
    const c = this.centers[id],
      { low, foot, sides } = sole(this.shape, this.cells[id][3]),
      tops = this.boxes.filter((b) => Math.abs(b.high[2] - low - c[2]) < 1e-3),
      on = ([x, y]) =>
        tops.some(
          (b) =>
            x > b.low[0] - 1e-9 &&
            x < b.high[0] + 1e-9 &&
            y > b.low[1] - 1e-9 &&
            y < b.high[1] + 1e-9,
        );
    return (this.feet[id] = tops.some((b) => {
      if (foot.length > 2)
        // The foot and the top of the box overlap unless some direction keeps them apart.
        return sides.every(([x, y]) => {
          const at = x * c[0] + y * c[1],
            reach = foot.map((p) => p[0] * x + p[1] * y + at),
            top = [b.low, b.high].flatMap((p) => [b.low, b.high].map((q) => p[0] * x + q[1] * y));
          return (
            Math.max(...reach) > Math.min(...top) + 1e-6 &&
            Math.min(...reach) < Math.max(...top) - 1e-6
          );
        });
      // An edge or a corner has no area. It needs ground on all sides of one of its points,
      // and that can belong to two boxes that meet there.
      const [p, q] = [foot[0], foot[foot.length - 1]].map((a) => [a[0] + c[0], a[1] + c[1]]);
      let from = 0,
        to = 1;
      for (const i of [0, 1]) {
        const long = q[i] - p[i];
        if (Math.abs(long) < 1e-9) {
          if (p[i] < b.low[i] - 1e-9 || p[i] > b.high[i] + 1e-9) return false;
          continue;
        }
        const ends = [b.low[i], b.high[i]].map((limit) => (limit - p[i]) / long);
        from = Math.max(from, Math.min(...ends));
        to = Math.min(to, Math.max(...ends));
      }
      if (from > to) return false;
      const part = (from + to) / 2,
        [x, y] = [0, 1].map((i) => p[i] + part * (q[i] - p[i]));
      return [-1e-6, 0, 1e-6].every((i) => [-1e-6, 0, 1e-6].every((j) => on([x + i, y + j])));
    }));
  }
  /** One pivot out of a cell, or null if the terrain is in the way. */
  pivot(id, index) {
    const list = (this.legal[id] ??= []);
    if (list[index] !== undefined) return list[index];
    const m = this.shape.moves[this.cells[id][3]][index],
      to = this.offset(id, m.to),
      support = this.offset(id, m.support),
      stop = this.offset(id, m.stop);
    if (this.blocked(to) || this.blocked(support) || this.blocked(stop))
      return (list[index] = null);
    const clear = m.clear.map((cell) => this.offset(id, cell));
    // A pivot can only meet terrain inside a cell that it sweeps. Cells outside the
    // region were never compared with the terrain, so they may hold some as well.
    if (clear.some((cell) => this.blocked(cell))) {
      const c = this.centers[id],
        r = 4 * this.shape.bodies[0].outer,
        here = this.boxes.filter((b) => c.every((x, i) => x + r > b.low[i] && x - r < b.high[i]));
      if (here.some((b) => !this.shape.passes(this.cells[id][3], index, c, b)))
        return (list[index] = null);
    }
    return (list[index] = { to, support, stop, clear, index, m });
  }
  /** Every pivot out of a cell that the terrain allows. Modules are checked later. */
  pivots(id) {
    return (this.all[id] ??= this.shape.moves[this.cells[id][3]]
      .map((_, index) => this.pivot(id, index))
      .filter(Boolean));
  }
  /** Can a module get into (or out of) a cell while holding on to only these two? */
  hinged(id, near, far) {
    const { shape } = this,
      type = this.cells[id][3],
      key =
        (type * 4096 + this.relative(id, near)) * 4096 + (far < 0 ? 4095 : this.relative(id, far));
    shape.grips ??= new Map();
    let list = shape.grips.get(key);
    if (!list) {
      const code = (cell) => pack(cell),
        a = this.relative(id, near),
        b = far < 0 ? -1 : this.relative(id, far);
      const held = (cell) => code(cell) === a || code(cell) === b;
      list = shape.moves[type].flatMap((m, index) =>
        held(m.support) && held(m.stop) && !m.clear.some(held) ? [index] : [],
      );
      shape.grips.set(key, list);
    }
    return list.some((index) => this.pivot(id, index));
  }
  relative(id, other) {
    const a = this.cells[id],
      b = this.cells[other];
    return pack([b[0] - a[0], b[1] - a[1], b[2] - a[2], b[3]]);
  }
}
const pack = ([u, v, w, t]) => (((u + 6) * 12 + v + 6) * 12 + w + 6) * 2 + t;
/**
 * What a module stands on: its lowest corners and the directions across which they can lie
 * beside a rectangle. A foot can be a face, an edge or a single corner.
 */
function sole(shape, type) {
  shape.soles ??= [];
  return (shape.soles[type] ??= (() => {
    const { points } = shape.bodies[type],
      low = Math.min(...points.map((p) => p[2])),
      foot = points.filter((p) => p[2] < low + 1e-6),
      middle = [0, 1].map((i) => foot.reduce((sum, p) => sum + p[i], 0) / foot.length),
      turn = (p) => Math.atan2(p[1] - middle[1], p[0] - middle[0]),
      around = [...foot].sort((p, q) => turn(p) - turn(q)),
      across = around.map((p, i) => {
        const q = around[(i + 1) % around.length],
          length = Math.hypot(q[0] - p[0], q[1] - p[1]);
        return [(q[1] - p[1]) / length, (p[0] - q[0]) / length];
      });
    return { low, foot, sides: [[1, 0], [0, 1], ...(foot.length > 1 ? across : [])] };
  })());
}
/** Binary heap of [priority, ...payload] rows. */
class Heap {
  constructor() {
    this.a = [];
  }
  get size() {
    return this.a.length;
  }
  push(row) {
    const { a } = this;
    let i = a.push(row) - 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (a[up][0] <= row[0]) break;
      a[i] = a[up];
      i = up;
    }
    a[i] = row;
  }
  pop() {
    const { a } = this,
      top = a[0],
      row = a.pop();
    if (a.length) {
      let i = 0;
      for (;;) {
        let j = 2 * i + 1;
        if (j >= a.length) break;
        if (j + 1 < a.length && a[j + 1][0] < a[j][0]) j++;
        if (a[j][0] >= row[0]) break;
        a[i] = a[j];
        i = j;
      }
      a[i] = row;
    }
    return top;
  }
}
/** The same heap for numbered states, without a row of its own for every entry. */
class Queue {
  constructor() {
    this.size = 0;
    this.rank = new Float64Array(1024);
    this.item = new Int32Array(1024);
  }
  push(rank, item) {
    if (this.size === this.item.length) {
      this.rank = enlarge(this.rank);
      this.item = enlarge(this.item);
    }
    const { rank: r, item: a } = this;
    let i = this.size++;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (r[up] <= rank) break;
      r[i] = r[up];
      a[i] = a[up];
      i = up;
    }
    r[i] = rank;
    a[i] = item;
  }
  pop() {
    const { rank: r, item: a } = this,
      top = a[0],
      n = --this.size,
      rank = r[n],
      item = a[n];
    let i = 0;
    for (;;) {
      let j = 2 * i + 1;
      if (j >= n) break;
      if (j + 1 < n && r[j + 1] < r[j]) j++;
      if (r[j] >= rank) break;
      r[i] = r[j];
      a[i] = a[j];
      i = j;
    }
    r[i] = rank;
    a[i] = item;
    return top;
  }
}
/** A copy of a typed array with room for twice as much, or for at least `size` entries. */
function enlarge(list, size = 0) {
  let length = 2 * list.length;
  while (length < size) length *= 2;
  const larger = new list.constructor(length);
  larger.set(list);
  return larger;
}
/** The states of one search: a cell at a tick, the least price so far and the way there. */
class States {
  constructor() {
    this.size = 0;
    this.table = new Int32Array(4096);
    this.cell = new Int32Array(2048);
    this.tick = new Int32Array(2048);
    this.price = new Float64Array(2048);
    this.prev = new Int32Array(2048);
    this.done = new Uint8Array(2048);
    this.way = [];
  }
  clear() {
    this.size = 0;
    this.table.fill(0);
    this.way.length = 0;
  }
  slot(cell, tick) {
    const last = this.table.length - 1,
      mixed = Math.imul(cell ^ Math.imul(tick, 0x9e3779b1), 0x85ebca6b);
    let i = (mixed ^ (mixed >>> 15)) & last;
    for (;;) {
      const s = this.table[i] - 1;
      if (s < 0 || (this.cell[s] === cell && this.tick[s] === tick)) return i;
      i = (i + 1) & last;
    }
  }
  /** The number of a state. A new one has no price yet. */
  at(cell, tick) {
    let i = this.slot(cell, tick);
    if (this.table[i]) return this.table[i] - 1;
    if (this.size === this.cell.length) {
      for (const key of ['cell', 'tick', 'price', 'prev', 'done']) this[key] = enlarge(this[key]);
      this.table = new Int32Array(2 * this.table.length);
      for (let s = 0; s < this.size; s++) this.table[this.slot(this.cell[s], this.tick[s])] = s + 1;
      i = this.slot(cell, tick);
    }
    const s = this.size++;
    this.table[i] = s + 1;
    this.cell[s] = cell;
    this.tick[s] = tick;
    this.price[s] = Infinity;
    this.prev[s] = -1;
    this.done[s] = 0;
    return s;
  }
}
/**
 * Cheapest strand of face-connected free cells between two points.
 *
 * Three rules make a strand usable. The front module must be able to land with
 * only the strand behind it to hold. The last module must be able to leave with
 * only the strand ahead of it to hold. And because a prism cannot roll along its
 * own axis, a strand may take single steps along that axis but never two in a
 * row, nor double back between them. What is left is a staircase.
 *
 * @param {World} world
 * @param {number} from
 * @param {number} to
 * @param {{climb?: number, loose?: number, plane?: number, row?: number, bends?: number[], drift?: number, avoid?: Map<number, number>, used?: Set<number>, limit?: number, beside?: {y: number, from: number}}} [options]
 */
function strand(
  world,
  from,
  to,
  {
    climb = 0,
    loose = 0.7,
    plane,
    row = 0,
    // Sideways steps belong between these two points. The swarm lines up outside them.
    bends = [-Infinity, Infinity],
    drift = 0.02,
    avoid,
    used,
    beside,
    limit = 250000,
  } = {},
) {
  const goal = world.centers[to],
    { shape } = world,
    axial = shape.near[0].some((n) => n.axial),
    heap = new Heap(),
    best = new Map(),
    back = new Map(),
    done = new Set();
  // A side names one of up to 64 neighbors of one of two cell types, or none.
  const state = (id, before, side) =>
    (id * 64 + (before < 0 ? 0 : 1 + world.neighbors(id).findIndex((n) => n.id === before))) *
      SIDES +
    side;
  const start = state(from, -1, 0);
  best.set(start, 0);
  heap.push([norm(sub(goal, world.centers[from])), start, from, -1, 0, false]);
  while (heap.size && done.size < limit) {
    const [, key, id, before, side, wasAxial] = heap.pop();
    if (done.has(key)) continue;
    done.add(key);
    if (id === to) {
      const path = [];
      for (let k = key; k !== undefined; k = back.get(k)) path.push(Math.floor(k / (64 * SIDES)));
      return path.reverse();
    }
    const c = world.centers[id],
      cost = best.get(key);
    for (const [i, n] of world.neighbors(id).entries()) {
      if (!n.face || n.id === before || used?.has(n.id) || world.blocked(n.id)) continue;
      const q = world.centers[n.id];
      if (plane !== undefined && Math.abs(q[1] - plane) > 1e-6) continue;
      if ((q[0] < bends[0] || q[0] > bends[1]) && Math.abs(q[1] - row) > 0.95) continue;
      const v = sub(q, c);
      let next = 0;
      if (axial) {
        if (n.axial) {
          if (wasAxial) continue;
          next = side;
        } else {
          const old = side && shape.near[(side - 1) >> 6][(side - 1) & 63].center;
          if (wasAxial && old && dot(old, v) < -1e-6) continue;
          next = 1 + i + 64 * world.cells[id][3];
        }
      }
      const length = norm(v),
        total =
          cost +
          length *
            ((beside && q[0] > beside.from ? world.stands(n.id) : world.hugs(n.id))
              ? 1
              : 1 + loose) +
          climb * Math.max(0, v[2]) +
          drift *
            length *
            Math.abs(q[1] - (plane ?? (beside && q[0] > beside.from ? beside.y : row))) +
          (avoid?.get(n.id) ?? 0),
        k = state(n.id, id, next);
      if (total > (best.get(k) ?? Infinity) - 1e-9) continue;
      if (!world.hinged(n.id, id, before) || (before >= 0 && !world.hinged(before, id, n.id)))
        continue;
      best.set(k, total);
      back.set(k, key);
      heap.push([total + norm(sub(goal, q)), k, n.id, id, next, n.axial]);
    }
  }
  return null;
}
/** The free cell closest to a point in which a module stands on the ground. */
function perch(world, [x, y, z], plane) {
  let best = -1,
    gap = Infinity;
  const { shape, shift } = world,
    [A, B, C] = shape.basis;
  // Solve for the nearest translation, then look around it.
  const det = dot(A, K.vector.cross(B, C)),
    p = sub([x, y, z], shift),
    base = [
      Math.round(dot(p, K.vector.cross(B, C)) / det),
      Math.round(dot(p, K.vector.cross(C, A)) / det),
      Math.round(dot(p, K.vector.cross(A, B)) / det),
    ];
  for (let u = -3; u <= 3; u++)
    for (let v = -3; v <= 3; v++)
      for (let w = -3; w <= 3; w++)
        for (let t = 0; t < shape.bodies.length; t++) {
          const id = world.id(base[0] + u, base[1] + v, base[2] + w, t),
            c = world.centers[id];
          if (plane !== undefined && Math.abs(c[1] - plane) > 1e-6) continue;
          const d = norm(sub(c, [x, y, z]));
          if (d < gap && !world.blocked(id) && world.stands(id)) {
            gap = d;
            best = id;
          }
        }
  return best;
}
/**
 * Give every job a synchronized, collision-free route, one after the other.
 *
 * A module keeps every cell that it sweeps for as long as its pivot lasts, so
 * two movers never share a cell in the same beat whatever their exact timing.
 * With several phases per beat a pivot may also start part of the way through
 * one. With thrift a module prefers to climb while another one is falling.
 */
function schedule(
  world,
  initial,
  jobs,
  { beat, limit = 4e6, phases = 1, thrift = 0, progress = (_done, _all) => {} },
) {
  // A cell is locked in place from one beat until another. Cells nobody ever rests in have
  // zeros here, and cells made later lie past the end. Neither counts as locked.
  const held = [],
    events = [];
  let from = new Int32Array(4096),
    until = new Int32Array(4096),
    use = new Int32Array(4096),
    // No module starts before this beat any more.
    release = 0;
  const room = (id) => {
    if (id < from.length) return;
    from = enlarge(from, id + 1);
    until = enlarge(until, id + 1);
    use = enlarge(use, id + 1);
  };
  for (const id of initial) {
    room(id);
    until[id] = FOREVER;
  }
  const length = (m) => phases * Math.ceil(m.angle / beat - 1e-6),
    fixed = (id, a, b) => from[id] <= a && until[id] >= b,
    present = (id, a, b) => from[id] < b && until[id] > a,
    taken = (id, a, b) => {
      const list = held[id];
      if (!list) return false;
      for (let i = list.length - 2; i >= 0; i -= 2) {
        if (list[i] < b && list[i + 1] > a) return true;
        // What ends before the release can never matter again.
        if (list[i + 1] <= release) {
          const end = list.pop(),
            start = list.pop();
          if (i < list.length) {
            list[i] = start;
            list[i + 1] = end;
          }
        }
      }
      return false;
    },
    // Does nobody else rest in these cells or sweep them from one beat until another?
    empty = (cells, home, a, b) => {
      for (const id of cells)
        if ((id !== home && present(id, a, b)) || taken(id, a, b)) return false;
      return true;
    },
    hold = (id, a, b) => {
      const list = (held[id] ??= []);
      // Whoever waits holds one cell for many beats in a row.
      if (list[list.length - 1] === a) list[list.length - 1] = b;
      else list.push(a, b);
    };
  // Beats still needed from every cell once the earlier movers have landed. Cells in which
  // one of them will land count as solid from the start. A way through such a cell before
  // that moment is left out, so a schedule can be longer than it had to be.
  const outside = (id, plane) =>
    plane !== undefined && Math.abs(world.centers[id][1] - plane) > 1e-6;
  const field = (home, target, plane) => {
    const dist = new Map([[target, 0]]),
      heap = new Heap(),
      still = (id) => until[id] === FOREVER && id !== home;
    heap.push([0, target]);
    while (heap.size) {
      const [d, id] = heap.pop();
      if (d > dist.get(id)) continue;
      if (id === home) break;
      // Every pivot is reversible, so the field grows outward from the target.
      for (const move of world.pivots(id)) {
        if (!still(move.support) || !still(move.stop) || move.clear.some(still)) continue;
        if (outside(move.to, plane)) continue;
        const next = d + length(move.m);
        if (next < (dist.get(move.to) ?? Infinity)) {
          dist.set(move.to, next);
          heap.push([next, move.to]);
        }
      }
    }
    return dist;
  };
  // Lifting power of everyone planned so far, in short slices.
  let power = new Float64Array(4096);
  const fine = Math.max(4, 12 / phases),
    shapes = new Map();
  const effort = (m, d) => {
    let list = shapes.get(m);
    if (!list) {
      list = Float64Array.from(
        { length: d * fine },
        (_, i) => rise(m, (i + 1) / (d * fine)) - rise(m, i / (d * fine)),
      );
      shapes.set(m, list);
    }
    return list;
  };
  // Climbing that nobody pays for, plus falling that nobody can use.
  const lonely = (m, t, d) => {
    const list = effort(m, d),
      start = t * fine;
    let waste = 0;
    for (let i = 0; i < list.length; i++) {
      const x = list[i],
        y = start + i < power.length ? power[start + i] : 0;
      waste += x * y < 0 ? Math.max(0, Math.abs(x) - Math.abs(y)) : Math.abs(x);
    }
    return waste;
  };
  let live = new Set(initial);
  const connected = (t, gone) => {
    const rest = new Set();
    for (const id of live) if (id !== gone && from[id] <= t && until[id] > t) rest.add(id);
    const [first] = rest;
    if (first === undefined) return false;
    const queue = [first];
    rest.delete(first);
    while (queue.length)
      for (const n of world.neighbors(queue.pop()))
        if (n.face && rest.delete(n.id)) queue.push(n.id);
    return !rest.size;
  };
  const stop = (reason, stuck) => ({ ok: false, reason, stuck, events, finish });
  const states = new States(),
    heap = new Queue();
  let finish = 0,
    expanded = 0;
  for (const [k, { home, target, plane }] of jobs.entries()) {
    if (k % 8 === 0) progress(k, jobs.length);
    const dist = field(home, target, plane);
    if (!dist.has(home)) return stop('A module cannot reach the front', k);
    room(Math.max(home, target));
    let begin = Math.max(release, use[home]);
    while (!connected(begin, home))
      if (++begin > finish + 2) return stop('The strand would split', k);
    states.clear();
    heap.size = 0;
    const push = (id, t, h, c, prev, move) => {
      const s = states.at(id, t);
      if (c > states.price[s] - 1e-12) return;
      states.price[s] = c;
      states.prev[s] = prev;
      states.way[s] = move;
      heap.push(t + h + c, s);
    };
    // The pivots out of a cell that can still happen, with their length and what is left after.
    const ways = new Map();
    const ahead = (id) => {
      let list = ways.get(id);
      if (list) return list;
      list = [];
      for (const move of world.pivots(id)) {
        const h = dist.get(move.to);
        if (h === undefined || move.support === home || move.stop === home) continue;
        if (until[move.support] <= begin || until[move.stop] <= begin) continue;
        if (move.clear.some((c) => c !== home && until[c] === FOREVER && from[c] <= begin))
          continue;
        list.push({ move, h, d: length(move.m) });
      }
      ways.set(id, list);
      return list;
    };
    push(home, begin, dist.get(home), 0, -1, null);
    let final = -1;
    while (heap.size) {
      const s = heap.pop();
      if (states.done[s]) continue;
      states.done[s] = 1;
      const id = states.cell[s],
        t = states.tick[s],
        c = states.price[s];
      if (++expanded > limit) return stop('Search limit reached', k);
      if (id === target) {
        // Nobody planned earlier may still need this cell to be empty.
        if (!taken(id, t, Infinity)) {
          final = s;
          break;
        }
        continue;
      }
      const waiting = id === home && states.way[s] === null;
      if (waiting) {
        if (t <= finish + 1) push(id, t + 1, dist.get(id), c, s, null);
        if (t > begin && !connected(t, home)) continue;
      } else {
        if (present(id, t, t + 1)) continue;
        if (!taken(id, t, t + 1)) {
          const rest = world.neighbors(id).find((n) => n.face && fixed(n.id, t, t + 1));
          if (rest) push(id, t + 1, dist.get(id), c + 2e-5, s, { wait: true, support: rest.id });
        }
      }
      for (const { move, h, d } of ahead(id)) {
        const end = t + d;
        if (!fixed(move.support, t, end) || !fixed(move.stop, t, end) || taken(id, t, end))
          continue;
        if (!empty(move.clear, home, t, end)) continue;
        const price = thrift ? thrift * lonely(move.m, t, end - t) : 1e-3 * move.m.up;
        push(move.to, end, h, c + 1e-5 * (end - t) + price, s, move);
      }
    }
    if (final < 0) return stop('No free beat for a module', k);
    const route = [];
    for (let s = final; s >= 0; s = states.prev[s]) route.push(s);
    route.reverse();
    let left = -1;
    for (let i = 1; i < route.length; i++) {
      const move = states.way[route[i]];
      if (!move) continue;
      const t = states.tick[route[i - 1]],
        end = states.tick[route[i]],
        id = states.cell[route[i - 1]];
      if (left < 0) {
        left = t;
        until[home] = t;
      }
      hold(id, t, end);
      use[move.support] = Math.max(use[move.support], end);
      if (move.wait) continue;
      use[move.stop] = Math.max(use[move.stop], end);
      for (const cell of move.clear) if (cell !== id) hold(cell, t, end);
      events.push({ job: k, t, d: end - t, from: id, to: move.to, move });
      if (!thrift) continue;
      const list = effort(move.m, end - t);
      if (end * fine > power.length) power = enlarge(power, end * fine);
      for (let i = 0; i < list.length; i++) power[t * fine + i] += list[i];
    }
    const land = states.tick[final];
    from[target] = land;
    until[target] = FOREVER;
    live.add(target);
    live = new Set([...live].filter((id) => until[id] > left));
    release = left;
    finish = Math.max(finish, land);
  }
  return { ok: true, reason: '', events, finish, expanded };
}
/**
 * Plan one crossing and return plain data that a page, a test or a study can replay.
 *
 * `siphon` lets pivots start half a beat apart and pairs climbing modules with
 * falling ones. It costs a few percent more time. `keep` holds every module in
 * its own lane. `progress` hears how many of the moves are planned.
 * @param {{shape?: string, stance?: string, course?: any, modules?: number, lanes?: number, shift?: number[], climb?: number, loose?: number, tries?: number, siphon?: boolean, phases?: number, thrift?: number, keep?: boolean, progress?: (done: number, all: number) => void}} options
 */
function cross({
  shape: base = 'hexagon',
  stance = 'flat',
  course: site = course('wall'),
  modules = 24,
  lanes = 1,
  shift = [0, 0, 0],
  climb = 0,
  loose = 0.7,
  tries = 6,
  siphon = false,
  phases = siphon ? 2 : 1,
  thrift = siphon ? 0.3 : 0,
  keep = false,
  progress,
} = {}) {
  const shape = K.shape(base, stance),
    { beat } = shape;
  const fail = (reason, more = {}) => ({
    ok: false,
    reason,
    shape: base,
    stance,
    course: site,
    events: [],
    modules: [],
    beats: 0,
    ...more,
  });
  if (!Number.isInteger(modules) || modules < 4 || modules > 2048)
    throw Error('Expected 4 to 2048 modules');
  if (!Number.isInteger(lanes) || lanes < 1 || lanes > 12) throw Error('Expected 1 to 12 lanes');
  const row = Math.floor(modules / lanes);
  if (row < 3) throw Error('Each lane needs at least three modules');
  if (!shape.moves[0].length) return fail('This shape cannot pivot and stay on its lattice');
  const o = site.options,
    lateral = ['around', 'window', 'under'].includes(site.kind),
    top = Math.max(
      0,
      site.end,
      ...site.boxes.filter((b) => b.tag === 'floor' || site.kind === 'wall').map((b) => b.high[2]),
    );
  // Lanes sit on neighboring rows of the lattice across the direction of travel.
  const pitch = Math.min(
      ...shape.near
        .flat()
        .map((n) => Math.abs(n.center[1]))
        .filter((y) => y > 1e-6),
    ),
    planes = Array.from(
      { length: lanes },
      (_, i) => shift[1] + (i - Math.floor((lanes - 1) / 2)) * pitch,
    );
  // Lying prisms sidestep in a long staircase, so a wide wall needs more room to bend.
  const bend = 8 + (site.kind === 'around' ? 1.2 * o.width : 0),
    reach = row * 1.35 + 1 + bend;
  const world = new World(shape, site.boxes, {
    shift,
    ceiling: site.kind === 'window' ? o.sill + o.opening + 4 : top + (lateral ? 4 : 6),
    side: Math.max(
      site.kind === 'around' ? o.width / 2 + 9 : 5,
      ...planes.map((y) => Math.abs(y) + 1),
    ),
    range: [-reach - 3, site.exit + reach + 3],
  });
  const avoid = new Map();
  /** The part of a strand that the swarm uses. It starts and ends as a straight row on the floor. */
  const straight = (path, plane) => {
    const lowest = (ids) => Math.min(...ids.map((id) => world.centers[id][2])),
      level = (id, z) =>
        world.centers[id][2] < z + 0.75 && Math.abs(world.centers[id][1] - plane) < 0.95,
      near = lowest(path.slice(0, 4)),
      far = lowest(path.slice(-4));
    let enter = 0,
      leave = path.length - 1;
    while (
      enter + 1 < path.length &&
      level(path[enter + 1], near) &&
      world.centers[path[enter + 1]][0] < -1
    )
      enter++;
    while (
      leave > 0 &&
      level(path[leave - 1], far) &&
      world.centers[path[leave - 1]][0] > site.exit + 1
    )
      leave--;
    return enter < row - 1 || path.length - leave < row
      ? null
      : path.slice(enter - row + 1, leave + row);
  };
  // Stay in one vertical plane when the course and the stance allow it, and bend only
  // near the obstacle. If that leads nowhere, drop first one rule and then the other.
  const inside = [-bend, site.exit + bend],
    /** @type {[boolean, number[]?][]} */
    rules = lateral ? [[false, inside], [false]] : [[true], [false, inside], [false]];
  let last;
  for (let attempt = 0; attempt < tries; attempt++) {
    const paths = [],
      used = new Set();
    for (const plane of planes) {
      const a = perch(world, [-reach, plane, 0.5], plane);
      /** @type {[number, number, number]} */
      const far = [site.exit + reach, plane, site.end + 0.5];
      // Some lattices shift sideways from layer to layer. Then nothing in the plane of the
      // lane stands on a higher floor, and the row lands beside it.
      let b = perch(world, far, plane);
      let beside;
      if (b < 0 && (b = perch(world, far)) >= 0)
        beside = { y: world.centers[b][1], from: site.exit + bend };
      let path = null,
        found = false;
      for (const [flat, bends] of a >= 0 && b >= 0 ? rules : []) {
        if (flat && beside) continue;
        const whole = strand(world, a, b, {
          climb,
          loose,
          plane: flat ? plane : undefined,
          row: plane,
          bends,
          avoid,
          used,
          beside,
          drift: lanes > 1 ? 0.3 : 0.02,
        });
        found ||= Boolean(whole);
        path = whole && straight(whole, plane);
        if (path) {
          for (const id of whole) used.add(id);
          break;
        }
      }
      if (!path)
        return (
          last ?? fail(found ? 'No room for a straight row' : 'No strand can both land and leave')
        );
      paths.push(path);
    }
    const initial = [],
      jobs = [];
    for (let i = 0; i < Math.max(...paths.map((p) => p.length)); i++)
      for (const [lane, path] of paths.entries()) {
        if (i < row && i < path.length) initial.push(path[i]);
        if (i + row < path.length)
          jobs.push({
            home: path[i],
            target: path[i + row],
            lane,
            plane: keep ? planes[lane] : undefined,
          });
      }
    const plan = schedule(world, initial, jobs, { beat, phases, thrift, progress });
    const run = report(world, plan, { initial, jobs, paths, site, lanes, row, phases });
    if (!plan.ok) {
      last = run;
    } else if (grounded(world, plan, initial, jobs)) return run;
    // Another strand would hang over the same gap, so there is no point in trying again.
    else
      return { ...run, ok: false, reason: 'The swarm is too short to keep a foot on the ground' };
    // Bend the strand away from the place where a module got stuck and try again.
    const { home, target } = jobs[plan.stuck];
    for (const id of [home, target])
      for (const cell of [id, ...world.neighbors(id).flatMap((n) => (n.face ? [n.id] : []))])
        avoid.set(cell, (avoid.get(cell) ?? 0) + (cell === id ? 1.5 : 0.5));
  }
  return last;
}
/** Does some resting module stand on the ground in every beat? Else the swarm would drop. */
function grounded(world, plan, initial, jobs) {
  // In the beats of a pivot its module holds nothing up. It rests from the end of one to
  // the start of the next.
  const feet = new Int32Array(plan.finish + 2),
    count = (id, from, to) => {
      if (from < to && world.stands(id)) {
        feet[from]++;
        feet[to]--;
      }
    },
    place = new Map(initial.map((id) => [id, { id, since: 0 }])),
    turns = jobs.map(() => []);
  for (const e of plan.events) turns[e.job].push(e);
  for (const [i, { home, target }] of jobs.entries()) {
    const at = place.get(home);
    place.delete(home);
    for (const e of turns[i].sort((a, b) => a.t - b.t)) {
      count(at.id, at.since, e.t);
      at.id = e.to;
      at.since = e.t + e.d;
    }
    place.set(target, at);
  }
  for (const { id, since } of place.values()) count(id, since, plan.finish);
  for (let t = 0, now = 0; t < plan.finish; t++) if ((now += feet[t]) < 1) return false;
  return true;
}
/** Turn cells and jobs into poses in space that need no lattice to replay. */
function report(world, plan, { initial, jobs, paths, site, lanes, row, phases }) {
  const { shape } = world;
  const owner = new Map(initial.map((id, i) => [id, i])),
    who = [];
  for (const { home, target } of jobs) {
    const id = owner.get(home);
    who.push(id);
    owner.delete(home);
    owner.set(target, id);
  }
  const events = plan.events.map(({ job, t, d, from, to, move }) => {
    const c = world.centers[from],
      { m } = move;
    return {
      id: who[job],
      lane: jobs[job].lane,
      t,
      d,
      from: c,
      to: world.centers[to],
      type: world.cells[from][3],
      kind: world.cells[to][3],
      p: [c[0] + m.p[0], c[1] + m.p[1], c[2] + m.p[2]],
      axis: m.d,
      angle: m.angle,
      a: m.a,
      b: m.b,
      up: m.up,
      down: m.down,
      net: m.net,
      lever: m.lever,
    };
  });
  events.sort((a, b) => a.t - b.t || a.id - b.id);
  return {
    ok: plan.ok,
    reason: plan.reason,
    shape: shape.base,
    stance: shape.stance,
    course: site,
    lanes,
    row,
    phases,
    // One tick of the shared clock and the angle that fits in it.
    beat: shape.beat / phases,
    beats: plan.finish,
    modules: initial.map((id) => ({ at: world.centers[id], type: world.cells[id][3] })),
    strands: paths.map((path) => path.map((id) => world.centers[id])),
    events,
    metrics: measure(events, plan.finish, shape.beat / phases, initial.length),
  };
}
/** Totals that need no more than the event list. Energy is in module weights times cube edges. */
function measure(events, finish, beat, count) {
  let up = 0,
    down = 0,
    lever = 0,
    turned = 0,
    busy = 0;
  const active = new Uint16Array(finish + 1);
  for (const e of events) {
    up += e.up;
    down += e.down;
    lever = Math.max(lever, e.lever);
    turned += e.angle;
    busy += e.d;
    for (let t = e.t; t < e.t + e.d; t++) active[t]++;
  }
  return {
    count,
    moves: events.length,
    beats: finish,
    time: (finish * beat) / (Math.PI / 2),
    up,
    down,
    lift: up / count,
    lever,
    turned,
    peak: Math.max(0, ...active),
    mean: finish ? busy / finish : 0,
  };
}
module.exports = {
  cross,
  course,
  courses,
  defaults,
  fitted,
  World,
  strand,
  perch,
  schedule,
  measure,
  Heap,
};
