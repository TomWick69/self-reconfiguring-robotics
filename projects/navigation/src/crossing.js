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
  CELLS = 4194304;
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
 * floor is z = 0 and the same physical course is used for every shape.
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
    if (kind === 'wall') boxes.push(slab(0, t, -WIDE, WIDE, landing, h, 'wall'));
    if (kind === 'around') boxes.push(slab(0, t, -w / 2, w / 2, landing, h, 'wall'));
    if (kind === 'under') boxes.push(slab(0, t, -WIDE, WIDE, a, a + h, 'wall'));
    if (kind === 'window')
      boxes.push(
        slab(0, t, -WIDE, -a / 2, landing, sill + a + h, 'wall'),
        slab(0, t, a / 2, WIDE, landing, sill + a + h, 'wall'),
        slab(0, t, -a / 2, a / 2, sill + a, sill + a + h, 'wall'),
      );
    if (kind === 'window' && sill > landing)
      boxes.push(slab(0, t, -a / 2, a / 2, landing, sill, 'wall'));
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
      points = this.shape.bodies[this.cells[id][3]].points,
      low = Math.min(...points.map((p) => p[2])),
      foot = points.filter((p) => p[2] < low + 1e-6),
      reach = (i) => foot.map((p) => p[i] + c[i]);
    return (this.feet[id] = this.boxes.some(
      (b) =>
        Math.abs(b.high[2] - low - c[2]) < 1e-3 &&
        [0, 1].every(
          (i) =>
            Math.max(...reach(i)) > b.low[i] + 1e-6 && Math.min(...reach(i)) < b.high[i] - 1e-6,
        ),
    ));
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
  const state = (id, before, side) =>
    (id * 64 + (before < 0 ? 0 : 1 + world.neighbors(id).findIndex((n) => n.id === before))) * 64 +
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
      for (let k = key; k !== undefined; k = back.get(k)) path.push(Math.floor(k / 4096));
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
          const old = side && shape.near[(side - 1) >> 5][(side - 1) & 31].center;
          if (wasAxial && old && dot(old, v) < -1e-6) continue;
          next = 1 + i + 32 * world.cells[id][3];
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
  // A cell is locked in place from one beat until another.
  const from = [],
    until = [],
    use = [],
    held = [],
    events = [];
  for (const id of initial) {
    from[id] = 0;
    until[id] = Infinity;
  }
  const length = (m) => phases * Math.ceil(m.angle / beat - 1e-6),
    fixed = (id, a, b) => from[id] <= a && until[id] >= b,
    present = (id, a, b) => from[id] < b && until[id] > a,
    taken = (id, a, b) => {
      const list = held[id];
      if (list)
        for (let i = list.length - 2; i >= 0; i -= 2)
          if (list[i] < b && list[i + 1] > a) return true;
      return false;
    },
    hold = (id, a, b) => (held[id] ??= []).push(a, b);
  // Beats still needed from every cell once the earlier movers have landed.
  const outside = (id, plane) =>
    plane !== undefined && Math.abs(world.centers[id][1] - plane) > 1e-6;
  const field = (home, target, plane) => {
    const dist = new Map([[target, 0]]),
      heap = new Heap(),
      still = (id) => until[id] === Infinity && id !== home;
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
  const power = [],
    fine = Math.max(4, 12 / phases),
    shapes = new Map();
  const effort = (m, d) => {
    let list = shapes.get(m);
    if (!list) {
      list = Array.from(
        { length: d * fine },
        (_, i) => rise(m, (i + 1) / (d * fine)) - rise(m, i / (d * fine)),
      );
      shapes.set(m, list);
    }
    return list;
  };
  // Climbing that nobody pays for, plus falling that nobody can use.
  const lonely = (m, t, d) => {
    let waste = 0;
    for (const [i, x] of effort(m, d).entries()) {
      const y = power[t * fine + i] ?? 0;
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
  let release = 0,
    finish = 0,
    expanded = 0;
  for (const [k, { home, target, plane }] of jobs.entries()) {
    if (k % 8 === 0) progress(k, jobs.length);
    const dist = field(home, target, plane);
    if (!dist.has(home)) return stop('A module cannot reach the front', k);
    let begin = Math.max(release, use[home] ?? 0);
    while (!connected(begin, home))
      if (++begin > finish + 2) return stop('The strand would split', k);
    const heap = new Heap(),
      cost = new Map(),
      back = new Map(),
      done = new Set();
    const push = (id, t, c, prev, move) => {
      const h = dist.get(id);
      if (h === undefined) return;
      const key = t * CELLS + id;
      if (c > (cost.get(key) ?? Infinity) - 1e-12) return;
      cost.set(key, c);
      back.set(key, [prev, move]);
      heap.push([t + h + c, key, id, t, c]);
    };
    push(home, begin, 0, -1, null);
    let final = -1;
    while (heap.size) {
      const [, key, id, t, c] = heap.pop();
      if (done.has(key)) continue;
      done.add(key);
      if (++expanded > limit) return stop('Search limit reached', k);
      if (id === target) {
        // Nobody planned earlier may still need this cell to be empty.
        if (!taken(id, t, Infinity)) {
          final = key;
          break;
        }
        continue;
      }
      const waiting = id === home && back.get(key)[1] === null;
      if (waiting) {
        if (t <= finish + 1) push(id, t + 1, c, key, null);
        if (t > begin && !connected(t, home)) continue;
      } else {
        if (present(id, t, t + 1)) continue;
        if (!taken(id, t, t + 1)) {
          const rest = world.neighbors(id).find((n) => n.face && fixed(n.id, t, t + 1));
          if (rest) push(id, t + 1, c + 2e-5, key, { wait: true, support: rest.id });
        }
      }
      for (const move of world.pivots(id)) {
        const end = t + length(move.m);
        if (move.support === home || move.stop === home) continue;
        if (!fixed(move.support, t, end) || !fixed(move.stop, t, end) || taken(id, t, end))
          continue;
        if (
          move.clear.some((cell) => (cell !== home && present(cell, t, end)) || taken(cell, t, end))
        )
          continue;
        const price = thrift ? thrift * lonely(move.m, t, end - t) : 1e-3 * move.m.up;
        push(move.to, end, c + 1e-5 * (end - t) + price, key, move);
      }
    }
    if (final < 0) return stop('No free beat for a module', k);
    const route = [];
    for (let key = final; key >= 0; key = back.get(key)[0]) route.push(key);
    route.reverse();
    let left = -1;
    for (let i = 1; i < route.length; i++) {
      const move = back.get(route[i])[1];
      if (!move) continue;
      const t = Math.floor(route[i - 1] / CELLS),
        end = Math.floor(route[i] / CELLS),
        id = route[i - 1] % CELLS;
      if (left < 0) {
        left = t;
        until[home] = t;
      }
      hold(id, t, end);
      use[move.support] = Math.max(use[move.support] ?? 0, end);
      if (move.wait) continue;
      use[move.stop] = Math.max(use[move.stop] ?? 0, end);
      for (const cell of move.clear) if (cell !== id) hold(cell, t, end);
      events.push({ job: k, t, d: end - t, from: id, to: move.to, move });
      if (thrift)
        for (const [i, x] of effort(move.m, end - t).entries())
          power[t * fine + i] = (power[t * fine + i] ?? 0) + x;
    }
    const land = Math.floor(final / CELLS);
    from[target] = land;
    until[target] = Infinity;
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
