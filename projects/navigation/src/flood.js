/* Search through place, shape and time at once.
 *
 * A board has one bit for every place of the grid, so one instruction handles 32
 * places. For every shape and every tick, one board tells where the robot can be.
 * The search is a flood: whatever is wet at tick k can be reached by then. */
'use strict';
const X = require('./worlds');
const { W, H, FREE, STOP, RIDE, COME, ways } = X;
/** How many ticks a search looks ahead at most. */
const AHEAD = 420,
  TICKS = AHEAD + 1;
/** Ways with up to this many changes of shape are compared with each other. */
const MOST = 14;

/** Bit i of the target is bit i + d of the source. */
function shift(to, t, from, f, d, size) {
  const far = Math.abs(d),
    q = far >> 5,
    r = far & 31,
    l = 32 - r;
  if (d >= 0) {
    const end = size - q;
    if (r) {
      for (let i = 0; i < end - 1; i++)
        to[t + i] = (from[f + i + q] >>> r) | (from[f + i + q + 1] << l);
      if (end > 0) to[t + end - 1] = from[f + size - 1] >>> r;
    } else for (let i = 0; i < end; i++) to[t + i] = from[f + i + q];
    for (let i = Math.max(0, end); i < size; i++) to[t + i] = 0;
  } else {
    for (let i = 0; i < Math.min(q, size); i++) to[t + i] = 0;
    if (r) {
      if (q < size) to[t + q] = from[f] << r;
      for (let i = q + 1; i < size; i++)
        to[t + i] = (from[f + i - q] << r) | (from[f + i - q - 1] >>> l);
    } else for (let i = q; i < size; i++) to[t + i] = from[f + i - q];
  }
}
const has = (board, from, i) => i >= 0 && ((board[from + (i >> 5)] >>> (i & 31)) & 1) === 1;

/** The grid as bits. A margin on the right keeps the rows apart. */
class Board {
  /** @param {{ n: number, list: { cells: number[][], edges: any[] }[] }} lib */
  constructor(lib) {
    this.lib = lib;
    this.shapes = lib.list.length;
    this.wide = W + lib.n + 3;
    this.size = Math.ceil((this.wide * H) / 32) + 1;
    const ids = new Map();
    /** Distances in bits between the first module and every other cell in use. */
    this.offsets = [];
    const id = ([x, y]) => {
      const d = x + this.wide * y;
      if (!ids.has(d)) {
        ids.set(d, this.offsets.length);
        this.offsets.push(d);
      }
      return ids.get(d);
    };
    this.bodies = lib.list.map((s) => s.cells.map(id));
    // All changes of shape in one list. Those that leave shape s start at begin[s].
    this.edges = [];
    this.begin = [];
    this.into = lib.list.map(() => []);
    for (const [s, { edges }] of lib.list.entries()) {
      this.begin.push(this.edges.length);
      for (const [edge, e] of edges.entries()) {
        this.into[e.to].push(this.edges.length);
        this.edges.push({ s, edge, to: e.to, ticks: e.ticks, sweep: e.sweep.map(id) });
      }
    }
    this.begin.push(this.edges.length);
    this.steps = ways.map(([x, y]) => x + this.wide * y);
    this.longest = Math.max(1, ...this.edges.map((e) => e.ticks));
  }
  make(value = 0) {
    return new Uint32Array(this.size).fill(value);
  }
  index(c) {
    return (c % W) + this.wide * Math.floor(c / W);
  }
  cell(i) {
    return (i % this.wide) + W * Math.floor(i / this.wide);
  }
  set(board, c, from = 0) {
    const i = this.index(c);
    board[from + (i >> 5)] |= 1 << (i & 31);
  }
}

/** Boards for every shape and tick. Each one is empty when it is opened first. */
class Sheet {
  constructor({ shapes, size }) {
    this.size = size;
    this.rows = new Array(shapes).fill(null);
    this.on = new Uint8Array(shapes * TICKS);
  }
  clear() {
    this.on.fill(0);
  }
  has(s, k) {
    return this.on[s * TICKS + k] === 1;
  }
  /** Where the board of shape s at tick k starts within rows[s]. */
  open(s, k) {
    const row = (this.rows[s] ??= new Uint32Array(TICKS * this.size)),
      at = k * this.size;
    if (!this.on[s * TICKS + k]) {
      this.on[s * TICKS + k] = 1;
      row.fill(0, at, at + this.size);
    }
    return at;
  }
}

/**
 * What the robot may use, tick by tick, counted from now. Some cells open once and
 * stay open. Others follow a timetable. Every board is worked out on first use.
 */
class Outlook {
  constructor(board, solid = null, stand = null) {
    const { size, offsets, shapes, longest } = board;
    this.board = board;
    /** Cells without a hole, and for each shape the places where it does not tip over. */
    this.solid = solid;
    this.stand = stand;
    this.free = new Uint32Array(TICKS * size);
    this.still = new Uint32Array(TICKS * size);
    this.shifts = new Uint32Array(TICKS * offsets.length * size);
    this.shifted = new Uint8Array(TICKS * offsets.length);
    this.fit = new Array(shapes).fill(null);
    this.fitted = new Uint8Array(TICKS * shapes);
    this.rest = new Array(shapes).fill(null);
    this.rested = new Uint8Array(TICKS * shapes);
    /** For every number of ticks, the cells that stay free for so long, from each tick on. */
    this.long = new Array(longest + 1).fill(null);
    this.lasted = new Uint8Array(TICKS * (longest + 1));
    this.spare = new Uint32Array(size);
    this.list = new Int32Array(size);
    this.clear();
  }
  clear() {
    this.opening = new Map();
    this.timed = [];
    this.ready = 0;
    this.shifted.fill(0);
    this.fitted.fill(0);
    this.rested.fill(0);
    this.lasted.fill(0);
    /** For every tick, the cells that move each way and those that a raft comes over. */
    this.rides = [];
    this.ridden = new Map();
    this.solids = null;
  }
  /** More is known about the ticks from k on. Boards that were made too early are made again. */
  renew(k) {
    const { ready, shifted, fitted, rested, lasted } = this,
      { offsets, shapes, longest } = this.board;
    if (ready <= k) return;
    for (let ticks = 1; ticks <= longest; ticks++)
      lasted.fill(0, ticks * TICKS + Math.max(0, k - ticks + 1), ticks * TICKS + ready);
    shifted.fill(0, k * offsets.length, ready * offsets.length);
    for (let s = 0; s < shapes; s++) {
      fitted.fill(0, s * TICKS + k, s * TICKS + ready);
      rested.fill(0, s * TICKS + k, s * TICKS + ready);
    }
    for (const key of this.ridden.keys()) if ((key >> 2) % TICKS >= k) this.ridden.delete(key);
    this.rides.length = this.ready = k;
  }
  /** Cell c is free from tick k on. */
  open(c, k) {
    if (k >= TICKS) return;
    if (!this.opening.has(k)) this.opening.set(k, []);
    this.opening.get(k).push(c);
  }
  /** Mark the cells that are usable at tick k. */
  prepare(k) {
    const { board, free, still } = this,
      { size } = board;
    for (; this.ready <= k; this.ready++) {
      const now = this.ready,
        at = now * size;
      if (now) still.copyWithin(at, at - size, at);
      else still.fill(0, 0, size);
      for (const c of this.opening.get(now) ?? []) board.set(still, c, at);
      for (let i = 0; i < size; i++) free[at + i] = still[at + i];
      const moving = new Array(8).fill(null);
      for (const { c, tell } of this.timed) {
        const q = tell(now);
        if (q === FREE) board.set(free, c, at);
        else if (q !== STOP) board.set((moving[q - RIDE] ??= board.make()), c);
      }
      this.rides.push(moving);
    }
  }
  /** Start of the board of free cells at tick k, moved by one module. */
  moved(k, id) {
    const slot = k * this.board.offsets.length + id,
      { size } = this.board,
      at = slot * size;
    if (!this.shifted[slot]) {
      this.prepare(k);
      shift(this.shifts, at, this.free, k * size, this.board.offsets[id], size);
      this.shifted[slot] = 1;
    }
    return at;
  }
  /** Start of the board of places where shape s can wait or drive during tick k. */
  fits(s, k) {
    const slot = s * TICKS + k,
      { size, bodies } = this.board,
      at = k * size;
    if (this.fitted[slot]) return at;
    this.fitted[slot] = 1;
    const ids = bodies[s],
      fit = (this.fit[s] ??= new Uint32Array(TICKS * size)),
      { shifts } = this;
    let from = this.moved(k, ids[0]);
    for (let i = 0; i < size; i++) fit[at + i] = shifts[from + i];
    for (let j = 1; j < ids.length; j++) {
      from = this.moved(k, ids[j]);
      for (let i = 0; i < size; i++) fit[at + i] &= shifts[from + i];
    }
    const stand = this.stand?.[s];
    if (stand) for (let i = 0; i < size; i++) fit[at + i] &= stand[i];
    return at;
  }
  /**
   * Start of the board of cells that stay free for some ticks from tick k on. The first
   * board is not in use, so that a shift may read past the start of the next one.
   */
  lasting(ticks, k) {
    const slot = ticks * TICKS + k,
      { size } = this.board,
      at = (k + 1) * size;
    if (this.lasted[slot]) return at;
    this.lasted[slot] = 1;
    const last = k + ticks - 1;
    this.prepare(last);
    const { free } = this,
      out = (this.long[ticks] ??= new Uint32Array((TICKS + 2) * size)),
      now = last * size;
    if (ticks === 1) for (let i = 0; i < size; i++) out[at + i] = free[now + i];
    else {
      this.lasting(ticks - 1, k);
      const less = /** @type {Uint32Array} */ (this.long[ticks - 1]);
      for (let i = 0; i < size; i++) out[at + i] = less[at + i] & free[now + i];
    }
    return at;
  }
  /** Start of the board of places where shape s can stay for good from tick k on. */
  stays(s, k) {
    const slot = s * TICKS + k,
      { size, bodies, offsets } = this.board,
      at = k * size;
    if (this.rested[slot]) return at;
    this.rested[slot] = 1;
    this.prepare(k);
    const { spare, still } = this,
      rest = (this.rest[s] ??= new Uint32Array(TICKS * size));
    rest.fill(0xffffffff, at, at + size);
    for (const id of bodies[s]) {
      shift(spare, 0, still, at, offsets[id], size);
      for (let i = 0; i < size; i++) rest[at + i] &= spare[i];
    }
    const stand = this.stand?.[s];
    if (stand) for (let i = 0; i < size; i++) rest[at + i] &= stand[i];
    return at;
  }
  /**
   * Places where the ground carries the whole body one cell during tick k, or null. The cells
   * that it is carried onto have to be free or move along, or the raft comes over them.
   */
  carries(s, k, way) {
    this.prepare(k);
    const ride = this.rides[k][way];
    if (!ride) return null;
    const key = (s * TICKS + k) * 4 + way;
    let out = this.ridden.get(key);
    if (out !== undefined) return out;
    const { board, spare, free } = this,
      { size, bodies, offsets, steps } = board,
      ids = bodies[s];
    out = board.make(0xffffffff);
    for (const id of ids) {
      shift(spare, 0, ride, 0, offsets[id], size);
      let any = 0;
      for (let i = 0; i < size; i++) any |= out[i] &= spare[i];
      if (any) continue;
      // Most shapes are larger than the raft.
      this.ridden.set(key, null);
      return null;
    }
    const come = this.rides[k][COME - RIDE + way],
      ahead = board.make(),
      at = k * size;
    for (let i = 0; i < size; i++) ahead[i] = free[at + i] | ride[i] | (come ? come[i] : 0);
    for (const id of ids) {
      shift(spare, 0, ahead, 0, offsets[id] + steps[way], size);
      for (let i = 0; i < size; i++) out[i] &= spare[i];
    }
    const stand = this.stand?.[s];
    if (stand) {
      shift(spare, 0, stand, 0, steps[way], size);
      for (let i = 0; i < size; i++) out[i] &= stand[i] & spare[i];
    }
    this.ridden.set(key, out);
    return out;
  }
  /** Keep only places from which a change of shape can start at tick k. */
  window(edge, k, places) {
    const { board, list } = this,
      { size, offsets, bodies } = board,
      { s, sweep, ticks } = edge;
    // Most boards are nearly empty here, so work on their filled words only.
    let left = 0;
    for (let i = 0; i < size; i++) if (places[i]) list[left++] = i;
    if (this.solid) {
      this.solids ??= offsets.map(() => null);
      for (const ids of [sweep, bodies[s]])
        for (const id of ids) {
          if (!this.solids[id]) {
            this.solids[id] = board.make();
            shift(this.solids[id], 0, this.solid, 0, offsets[id], size);
          }
          left = keep(places, list, left, this.solids[id], 0);
          if (!left) return false;
        }
    }
    // All cells around the body that a module passes have to stay free for the whole change.
    const from = this.lasting(ticks, k),
      free = this.long[ticks];
    for (let j = 0; j < sweep.length && left; j++)
      left = keepShifted(places, list, left, free, from, offsets[sweep[j]]);
    for (let u = 0; u < ticks && left; u++) {
      const from = this.fits(s, k + u);
      left = keep(places, list, left, this.fit[s], from);
    }
    return left > 0;
  }
}
/** Mask some words of a board and forget those that become empty. */
function keep(places, list, left, mask, from) {
  let n = 0;
  for (let j = 0; j < left; j++) {
    const i = list[j];
    if ((places[i] &= mask[from + i])) list[n++] = i;
  }
  return n;
}

/** The same with a mask that is shifted by d bits first. Only the filled words are worked out. */
function keepShifted(places, list, left, mask, from, d) {
  const q = from + (d >> 5),
    r = d & 31,
    l = 32 - r;
  let n = 0;
  if (r)
    for (let j = 0; j < left; j++) {
      const i = list[j];
      if ((places[i] &= (mask[q + i] >>> r) | (mask[q + i + 1] << l))) list[n++] = i;
    }
  else
    for (let j = 0; j < left; j++) {
      const i = list[j];
      if ((places[i] &= mask[q + i])) list[n++] = i;
    }
  return n;
}

/** The boards of one flood, and room to work. */
class Water extends Sheet {
  constructor(board) {
    super(board);
    const { size, shapes, longest } = board;
    this.kept = new Uint32Array(shapes * (longest + 1) * size);
    this.keptAt = new Int32Array(shapes);
    this.keptTo = new Int32Array(shapes);
    this.stay = new Uint32Array(size);
    this.start = new Uint32Array(size);
    this.layers = [];
    this.board = board;
    /** Where the flood started. */
    this.from = { s: 0, i: 0 };
  }
  layer(c) {
    const sheet = (this.layers[c] ??= new Sheet(this.board));
    sheet.clear();
    return sheet;
  }
}

/**
 * Flood place, shape and time, one tick after the other. Waiting is a move like any
 * other, so the first tick at which the target gets wet is the earliest arrival.
 * @param {Water} water
 * @param {Outlook} outlook
 * @param {{
 *   from: { p: number, s: number },
 *   limit: number,
 *   also?: Uint32Array[] | null,
 *   target?: (s: number, k: number, wet: Uint32Array, here: number) => number,
 *   visit?: (k: number) => { k: number, s: number, i: number } | null,
 *   within?: Sheet | null,
 *   rigid?: boolean,
 * }} options also holds more places to start from, one board per shape. target names a bit
 *   that ends the search, visit sees every tick, and within holds the states that are allowed.
 */
function flood(water, outlook, { from, also, limit, target, visit, within, rigid = false }) {
  const { board } = outlook,
    { size, steps, edges, begin, shapes, longest } = board,
    { on, kept, keptAt, keptTo, stay, start } = water;
  water.clear();
  water.from = { s: from.s, i: board.index(from.p) };
  keptAt.fill(-1);
  const first = water.open(from.s, 0);
  board.set(water.rows[from.s], from.p, first);
  if (also)
    for (let s = 0; s < shapes; s++) {
      if (!also[s].some(Boolean)) continue;
      const here = water.open(s, 0);
      for (let i = 0; i < size; i++) water.rows[s][here + i] |= also[s][i];
    }
  /** States that are reached by tick k + d if everything that is wet just waits. */
  function waiting(s, k, d) {
    const base = s * (longest + 1) * size;
    if (keptAt[s] !== k) {
      keptAt[s] = k;
      keptTo[s] = 0;
      if (on[s * TICKS + k]) {
        const wet = water.rows[s],
          here = k * size;
        for (let i = 0; i < size; i++) kept[base + i] = wet[here + i];
      } else kept.fill(0, base, base + size);
    }
    while (keptTo[s] < d) {
      const j = ++keptTo[s],
        old = base + (j - 1) * size,
        now = old + size,
        ok = outlook.fits(s, k + j - 1),
        fit = outlook.fit[s];
      const then = (k + j) * size;
      if (on[s * TICKS + k + j]) {
        const wet = water.rows[s];
        for (let i = 0; i < size; i++)
          kept[now + i] = (kept[old + i] & fit[ok + i]) | wet[then + i];
      } else for (let i = 0; i < size; i++) kept[now + i] = kept[old + i] & fit[ok + i];
      // Whoever has to leave in between is not there any more in the end.
      if (within?.has(s, k + j)) {
        const fine = within.rows[s];
        for (let i = 0; i < size; i++) kept[now + i] &= fine[then + i];
      } else if (within) kept.fill(0, now, now + size);
    }
    return base + d * size;
  }
  for (let k = 0; k <= limit; k++) {
    let alive = false;
    for (let j = -1; j < shapes; j++) {
      // The present shape comes first, so it wins a tie.
      const s = j < 0 ? from.s : j;
      if ((j >= 0 && s === from.s) || !on[s * TICKS + k]) continue;
      const wet = water.rows[s],
        here = k * size;
      let any = 0;
      if (within) {
        if (within.has(s, k)) {
          const fine = within.rows[s];
          for (let i = 0; i < size; i++) any |= wet[here + i] &= fine[here + i];
        }
      } else for (let i = 0; i < size; i++) any |= wet[here + i];
      if (!any) {
        on[s * TICKS + k] = 0;
        continue;
      }
      const hit = target ? target(s, k, wet, here) : -1;
      if (hit >= 0) return { k, s, i: hit };
      alive = true;
    }
    if (!alive) return null;
    const end = visit?.(k);
    if (end) return end;
    if (k === limit) return null;
    for (let s = 0; s < shapes; s++) {
      if (!on[s * TICKS + k]) continue;
      const wet = water.rows[s],
        here = k * size;
      for (let way = 0; way < 4; way++) {
        const ride = outlook.carries(s, k, way);
        if (!ride) continue;
        let any = 0;
        for (let i = 0; i < size; i++) any |= start[i] = wet[here + i] & ride[i];
        if (!any) continue;
        const next = water.open(s, k + 1);
        shift(stay, 0, start, 0, -steps[way], size);
        for (let i = 0; i < size; i++) wet[next + i] |= stay[i];
      }
      const ok = outlook.fits(s, k),
        fit = outlook.fit[s];
      let any = 0;
      for (let i = 0; i < size; i++) any |= stay[i] = wet[here + i] & fit[ok + i];
      if (!any) continue;
      const next = water.open(s, k + 1);
      for (let i = 0; i < size; i++) wet[next + i] |= stay[i];
      for (let j = 0; j < 4; j++) {
        shift(start, 0, stay, 0, -steps[j], size);
        for (let i = 0; i < size; i++) wet[next + i] |= start[i] & fit[ok + i];
      }
      if (rigid) continue;
      for (let e = begin[s]; e < begin[s + 1]; e++) {
        const edge = edges[e],
          { to, ticks } = edge;
        if (k + ticks > limit) continue;
        // A change is of no use where the new shape is there by then anyway.
        const old = waiting(to, k, ticks);
        any = 0;
        for (let i = 0; i < size; i++) any |= start[i] = stay[i] & ~kept[old + i];
        if (!any || !outlook.window(edge, k, start)) continue;
        const goal = water.open(to, k + ticks),
          there = water.rows[to];
        for (let i = 0; i < size; i++) {
          there[goal + i] |= start[i];
          kept[old + i] |= start[i];
        }
      }
    }
  }
  return null;
}

/**
 * Read a way out of a flood. Among all ways that arrive this early it is one with
 * the fewest changes of shape. On ground that stays free it moves on as soon as that
 * brings it nearer. It leaves such ground only when the time for a crossing has come.
 * @param {Water} water
 * @param {Outlook} outlook
 * @param {{ k: number, s: number, i: number }} end
 * @param {number} t tick at which the way starts
 * @param {(cell: number) => number} [far] cells that are left from a place
 */
function route(water, outlook, end, t, far) {
  const { board } = outlook,
    { size, steps, edges, begin, into, shapes } = board,
    { from, stay, start } = water,
    [ex, ey] = [end.i % board.wide, Math.floor(end.i / board.wide)],
    left = (i) =>
      far
        ? far(board.cell(i))
        : Math.abs((i % board.wide) - ex) + Math.abs(Math.floor(i / board.wide) - ey);
  const layers = [water.layer(0)];
  const at = layers[0].open(end.s, end.k);
  layers[0].rows[end.s][at + (end.i >> 5)] |= 1 << (end.i & 31);
  // Layer c holds the states from which c changes of shape lead to the end in time.
  let c = 0;
  for (; ; c++) {
    const good = layers[c];
    for (let s = 0; s < shapes; s++)
      for (let k = end.k; k > 0; k--) {
        if (!good.has(s, k) || !water.has(s, k - 1)) continue;
        const row = good.rows[s],
          wet = water.rows[s],
          then = k * size,
          here = then - size,
          ok = outlook.fits(s, k - 1),
          fit = outlook.fit[s];
        let any = 0;
        for (let i = 0; i < size; i++) any |= stay[i] = row[then + i] & fit[ok + i];
        if (any) {
          const now = good.open(s, k - 1);
          for (let i = 0; i < size; i++) row[now + i] |= stay[i] & wet[here + i];
          for (let j = 0; j < 4; j++) {
            shift(start, 0, stay, 0, steps[j], size);
            for (let i = 0; i < size; i++) row[now + i] |= start[i] & fit[ok + i] & wet[here + i];
          }
        }
        for (let way = 0; way < 4; way++) {
          const ride = outlook.carries(s, k - 1, way);
          if (!ride) continue;
          const now = good.open(s, k - 1);
          shift(start, 0, row, then, steps[way], size);
          for (let i = 0; i < size; i++) row[now + i] |= start[i] & ride[i] & wet[here + i];
        }
      }
    if (good.has(from.s, 0) && has(good.rows[from.s], 0, from.i)) break;
    if (c === MOST) return trace(water, outlook, end, t);
    const next = (layers[c + 1] = water.layer(c + 1));
    for (let s = 0; s < shapes; s++)
      for (const e of into[s]) {
        const edge = edges[e],
          { s: a, ticks } = edge;
        for (let k = ticks; k <= end.k; k++) {
          if (!good.has(s, k) || !water.has(a, k - ticks)) continue;
          const row = good.rows[s],
            wet = water.rows[a],
            then = k * size,
            here = then - ticks * size,
            known = good.has(a, k - ticks) ? good.rows[a] : null;
          let any = 0;
          if (known)
            for (let i = 0; i < size; i++)
              any |= start[i] = row[then + i] & wet[here + i] & ~known[here + i];
          else for (let i = 0; i < size; i++) any |= start[i] = row[then + i] & wet[here + i];
          if (!any || !outlook.window(edge, k - ticks, start)) continue;
          const now = next.open(a, k - ticks);
          for (let i = 0; i < size; i++) next.rows[a][now + i] |= start[i];
        }
      }
  }
  const path = [];
  let { s, i } = from;
  /** Whether a state can last for good from tick k on. */
  const rests = (s, k, i) => {
    const at = outlook.stays(s, k);
    return has(outlook.rest[s], at, i);
  };
  for (let k = 0; k < end.k; ) {
    const layer = layers[c],
      ok = outlook.fits(s, k),
      fit = outlook.fit[s],
      free = has(fit, ok, i),
      then = layer.has(s, k + 1),
      good = (j) => then && has(layer.rows[s], (k + 1) * size, j),
      calm = free && good(i) && rests(s, k, i);
    let step = null,
      near = left(i);
    if (free)
      for (const d of steps)
        if (has(fit, ok, i + d) && good(i + d) && left(i + d) < near)
          if (!calm || rests(s, k + 1, i + d)) {
            near = left(i + d);
            step = { d: 1, kind: 'drive', s, i: i + d };
          }
    for (let e = begin[s]; c && !step && e < begin[s + 1]; e++) {
      const edge = edges[e],
        { to, ticks } = edge,
        fewer = layers[c - 1];
      if (k + ticks > end.k || !fewer.has(to, k + ticks)) continue;
      if (!has(fewer.rows[to], (k + ticks) * size, i)) continue;
      if (calm && !rests(to, k + ticks, i)) continue;
      const one = board.make();
      one[i >> 5] = 1 << (i & 31);
      if (outlook.window(edge, k, one))
        step = { d: ticks, kind: 'change', edge: edge.edge, s: to, i };
    }
    if (!step && calm) step = { d: 1, kind: 'wait', s, i };
    for (let way = 0; way < 4 && !step; way++) {
      const ride = outlook.carries(s, k, way);
      if (ride && has(ride, 0, i) && good(i + steps[way]))
        step = { d: 1, kind: 'ride', way, s, i: i + steps[way] };
    }
    if (!step && free && good(i)) step = { d: 1, kind: 'wait', s, i };
    if (!step && free)
      for (const d of steps)
        if (!step && has(fit, ok, i + d) && good(i + d))
          step = { d: 1, kind: 'drive', s, i: i + d };
    if (!step) throw Error('The way is lost.');
    path.push({ ...step, t: k, from: { s, i }, to: { s: step.s, i: step.i } });
    if (step.kind === 'change') c--;
    k += step.d;
    s = step.s;
    i = step.i;
  }
  hasten(outlook, path);
  return path.map(({ s: _s, i: _i, from, to, ...step }) => ({
    ...step,
    t: t + step.t,
    from: { p: board.cell(from.i), s: from.s },
    to: { p: board.cell(to.i), s: to.s },
  }));
}
/**
 * Start every crossing between two places that stay free as early as the world
 * allows, and wait on the far side instead. That leaves time if something goes wrong.
 */
function hasten(outlook, path) {
  const { board } = outlook,
    { edges, begin } = board,
    rests = ({ s, i }, k) => {
      const at = outlook.stays(s, k);
      return has(outlook.rest[s], at, i);
    },
    /** Whether a step works at another tick as well. */
    works = (step, k) => {
      const { from, to } = step;
      if (step.kind === 'ride') {
        const ride = outlook.carries(from.s, k, step.way);
        return !!ride && has(ride, 0, from.i);
      }
      const ok = outlook.fits(from.s, k);
      if (!has(outlook.fit[from.s], ok, from.i)) return false;
      if (step.kind !== 'change') return has(outlook.fit[from.s], ok, to.i);
      const one = board.make();
      one[from.i >> 5] = 1 << (from.i & 31);
      return outlook.window(edges[begin[from.s] + step.edge], k, one);
    };
  for (let a = 0; a < path.length; a++) {
    // A crossing: from the last calm place before step a to the next one after step b.
    if (path[a].kind === 'wait' || !rests(path[a].from, path[a].t)) continue;
    let b = a;
    while (b < path.length && !rests(path[b].to, path[b].t + path[b].d)) b++;
    if (b === a || b >= path.length) continue;
    let waits = 0;
    while (
      a - waits > 0 &&
      path[a - waits - 1].kind === 'wait' &&
      rests(path[a].from, path[a - waits - 1].t)
    )
      waits++;
    const crossing = path.slice(a, b + 1);
    for (let gain = waits; gain; gain--) {
      if (!rests(crossing[crossing.length - 1].to, path[b].t + path[b].d - gain)) continue;
      if (!crossing.every((step) => works(step, step.t - gain))) continue;
      const { to, t, d } = path[b],
        moved = crossing.map((step) => ({ ...step, t: step.t - gain }));
      for (let j = gain; j; j--)
        moved.push({ d: 1, kind: 'wait', s: to.s, i: to.i, t: t + d - j, from: to, to });
      path.splice(a - gain, crossing.length + gain, ...moved);
      break;
    }
    a = b;
  }
}
/** Any way out of a flood, read from the end. */
function trace(water, outlook, end, t) {
  const { board } = outlook,
    { steps, edges, size } = board,
    path = [],
    was = (s, k, i) => k >= 0 && water.has(s, k) && has(water.rows[s], k * size, i);
  let { k, s, i } = end;
  while (k > 0) {
    const ok = outlook.fits(s, k - 1),
      fit = outlook.fit[s];
    let step = null;
    if (was(s, k - 1, i) && has(fit, ok, i)) step = { s, i, d: 1, kind: 'wait' };
    for (let way = 0; way < 4 && !step; way++) {
      const from = i - steps[way];
      if (!was(s, k - 1, from)) continue;
      if (has(fit, ok, from) && has(fit, ok, i)) step = { s, i: from, d: 1, kind: 'drive' };
      else {
        const ride = outlook.carries(s, k - 1, way);
        if (ride && has(ride, 0, from)) step = { s, i: from, d: 1, kind: 'ride', way };
      }
    }
    for (let e = 0; e < edges.length && !step; e++) {
      const edge = edges[e];
      if (edge.to !== s || !was(edge.s, k - edge.ticks, i)) continue;
      const one = board.make();
      one[i >> 5] = 1 << (i & 31);
      if (outlook.window(edge, k - edge.ticks, one))
        step = { s: edge.s, i, d: edge.ticks, kind: 'change', edge: edge.edge };
    }
    if (!step) throw Error('The way back is lost.');
    const { s: a, i: from, ...rest } = step;
    path.push({
      ...rest,
      t: t + k - step.d,
      from: { p: board.cell(from), s: a },
      to: { p: board.cell(i), s },
    });
    k -= step.d;
    s = a;
    i = from;
  }
  return path.reverse();
}

/**
 * All states from which a place that stays free for good can be reached in time.
 * This is the same flood, but from the last tick backwards.
 * @param {Sheet} sheet
 * @param {Outlook} outlook
 */
function returns(sheet, outlook, limit, rigid = false) {
  const { board } = outlook,
    { size, steps, edges, begin, shapes } = board,
    stay = board.make(),
    start = board.make();
  sheet.clear();
  for (let k = limit; k >= 0; k--)
    for (let s = 0; s < shapes; s++) {
      const here = sheet.open(s, k),
        row = sheet.rows[s],
        safe = outlook.stays(s, 0),
        rest = outlook.rest[s];
      for (let i = 0; i < size; i++) row[here + i] = rest[safe + i];
      if (k === limit) continue;
      const ok = outlook.fits(s, k),
        fit = outlook.fit[s],
        then = here + size;
      for (let i = 0; i < size; i++) {
        stay[i] = row[then + i] & fit[ok + i];
        row[here + i] |= stay[i];
      }
      for (let j = 0; j < 4; j++) {
        shift(start, 0, stay, 0, steps[j], size);
        for (let i = 0; i < size; i++) row[here + i] |= start[i] & fit[ok + i];
        const ride = outlook.carries(s, k, j);
        if (!ride) continue;
        shift(start, 0, row, then, steps[j], size);
        for (let i = 0; i < size; i++) row[here + i] |= start[i] & ride[i];
      }
      if (rigid) continue;
      for (let e = begin[s]; e < begin[s + 1]; e++) {
        const edge = edges[e],
          { to, ticks } = edge;
        if (k + ticks > limit) continue;
        const goal = (k + ticks) * size,
          there = sheet.rows[to];
        let any = 0;
        for (let i = 0; i < size; i++)
          any |= start[i] = there[goal + i] & fit[ok + i] & ~row[here + i];
        if (!any || !outlook.window(edge, k, start)) continue;
        for (let i = 0; i < size; i++) row[here + i] |= start[i];
      }
    }
  return sheet;
}

module.exports = {
  AHEAD,
  TICKS,
  Board,
  Sheet,
  Outlook,
  Water,
  flood,
  route,
  trace,
  returns,
  shift,
  has,
};
