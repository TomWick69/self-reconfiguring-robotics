/* Four ways to turn one shape into another. RULES.md defines the moves and the plan format.
 *
 * greedy     keeps what is in place and sends the nearest loose module to the nearest open cell.
 *            It can get stuck, and then it says so.
 * overlap    also keeps what is in place, but never locks anything away, knows which modules
 *            should better go where, and frees modules that are stuck.
 * parallel   the same decisions, with a timetable in which every trip starts as early as it can.
 * canonical  unrolls the start into a straight line and rolls the line up into the target. This
 *            always works. The other two fall back on it if they ever run out of ideas. */
'use strict';
const {
    FREE,
    MODULE,
    WALL,
    directions,
    Space,
    Walker,
    Scout,
    Links,
    regions,
    connected,
    footprint,
    margin,
    text,
    tick,
  } = require('./cubes'),
  { assign } = require('./pairing'),
  { Timetable, PAUSE } = require('./timetable');

const modes = {
    parallel: 'All at once',
    overlap: 'One by one',
    canonical: 'Over a line',
    greedy: 'Nearest first',
  },
  /** The center of mass has to stay farther inside the support area than this. RULES.md asks for half as much. */
  steady = 2e-9,
  /** Price of a tick and of a step in the timetable. */
  prices = { late: 4, step: 1 },
  /** With colors: so many steps farther at most may a module come from if it brings the right color. */
  detour = 12,
  /** With balance: so many lines are tried before the planner gives up. */
  lines = 24;

/**
 * Three numbers for a color, chosen so that their distance is about as large as people see it (OKLab).
 * @param {ArrayLike<number>} rgb red, green and blue, 0 to 255, one color after the other
 */
function seen(rgb) {
  const lab = new Float32Array(rgb.length);
  for (let i = 0; i < rgb.length; i += 3) {
    const [r, g, b] = [0, 1, 2].map((k) => {
        const x = rgb[i + k] / 255;
        return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      }),
      l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
      m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
      s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    lab[i] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    lab[i + 1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    lab[i + 2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  }
  return lab;
}

/** The answer for a cell that is no door. */
const wide = { side: null, room: 0 };
/** What a planner has decided so far. */
const journal = (clock = 0) => ({
  /** @type {{ id: number, t: number, from: number[], to: number[], via: number[] | null }[]} */
  moves: [],
  /** @type {number[][]} every trip as a pair of cells */
  trips: [],
  clock,
  /** Modules that were moved only to free another one. */
  releases: 0,
});

/* A cell that is about to be filled for good, and the cells around it. Six share a face with it and twelve
 * an edge. If its open sides are linked over the others, filling it cuts nothing off. There are only
 * 2^18 cases, so every one is looked at once. */
const EDGES = [0, 1, 2, 3, 4, 5].flatMap((i) =>
    [0, 1, 2, 3, 4, 5].filter((j) => j >> 1 > i >> 1).map((j) => [i, j]),
  ),
  /** 1 if all open sides are linked close by, 2 if somebody has to look further. 0 is not known yet. */
  linked = new Uint8Array(1 << 18);
function link(mask) {
  const open = [0, 1, 2, 3, 4, 5].filter((i) => mask & (1 << i)),
    near = new Set(open.slice(0, 1));
  for (const i of near)
    EDGES.forEach(([a, b], k) => {
      if (!(mask & (1 << (6 + k))) || (a !== i && b !== i)) return;
      const other = a === i ? b : a;
      if (mask & (1 << other)) near.add(other);
    });
  return (linked[mask] = near.size === open.length ? 1 : 2);
}

/** The body while a plan grows. It knows who is where and writes down every move. */
class Builder {
  /**
   * @param {number[][]} cells where the modules are, in the order of their ids
   * @param {number[][]} goal
   * @param {{ floor?: boolean, support?: boolean, room?: number[][], timed?: boolean, tries?: number,
   *   priced?: boolean, paint?: any }} options room lists more cells that must fit, timed plans with a timetable
   * @param {ReturnType<typeof journal>} log
   */
  constructor(cells, goal, options, log) {
    const { floor = false, support = false, room = [], timed = false } = options,
      { tries = 64, priced = true, paint = null } = options;
    const space = (this.space = new Space([...cells, ...goal, ...room], { floor })),
      { volume } = space;
    this.options = { floor, support, timed, tries, priced };
    this.count = cells.length;
    this.map = space.blank();
    this.who = new Int32Array(volume).fill(-1);
    this.goal = new Uint8Array(volume);
    /** Modules that are in place and stay there. */
    this.kept = new Uint8Array(volume);
    this.links = new Links(space);
    this.walker = new Walker(space);
    this.log = log;
    cells.forEach((cell, id) => {
      const c = space.at(cell);
      this.map[c] = MODULE;
      this.who[c] = id;
    });
    for (const cell of goal) this.goal[space.at(cell)] = 1;
    /** The color of every module and the one that every place wants, or null if colors do not matter. */
    this.tint = null;
    if (paint) {
      const own = seen(paint.own),
        list = seen(paint.want),
        want = new Float32Array(3 * volume);
      goal.forEach((cell, i) => want.set(list.subarray(3 * i, 3 * i + 3), 3 * space.at(cell)));
      this.tint = { own, want };
    }
    this.fields = new Map();
    /** An empty field: -1 where somebody may pass, and Infinity where nobody can. */
    this.empty = new Float32Array(volume);
    /** Cells that somebody has reached since the present timetable began. Before that they were free. */
    this.fresh = new Uint8Array(volume);
    /** Cells of the goal in order. */
    this.places = goal.map((cell) => space.at(cell)).sort((a, b) => a - b);
    /** Steps to the twelve cells that share an edge with a cell. */
    this.edges = EDGES.map(([i, j]) => space.steps[i] + space.steps[j]);
    /** Regions of free cells. They are kept up to date as long as that is easy. */
    this.air = null;
    this.stack = new Int32Array(volume);
    this.scout = new Scout(space);
    this.start();
  }
  /** Begin a timetable. Everything planned so far has ended by then. */
  start() {
    const { timed, support } = this.options;
    this.origin = this.log.clock;
    this.fresh.fill(0);
    this.fields.clear();
    this.blank = false;
    this.table =
      timed &&
      new Timetable(this.space, this.map, { ...prices, balance: support ? steady : undefined });
  }
  /** Cells of all modules in the order of their ids. */
  cells() {
    const list = Array(this.count);
    this.who.forEach((id, c) => {
      if (id >= 0) list[id] = this.space.cell(c);
    });
    return list;
  }
  /** So many steps a wrong color counts, if the module from one cell goes to another. */
  clash(from, to) {
    if (!this.tint) return 0;
    const { own, want } = this.tint,
      a = 3 * this.who[from],
      b = 3 * to,
      far = Math.hypot(own[a] - want[b], own[a + 1] - want[b + 1], own[a + 2] - want[b + 2]);
    return Math.round(detour * Math.min(1, far / 0.3));
  }
  *modules() {
    const { map } = this;
    for (let c = 0; c < map.length; c++) if (map[c] === MODULE) yield c;
  }
  near(c, test) {
    return this.space.steps.some((s) => test(c + s));
  }

  /* Trips */

  /**
   * Where a module may be without tipping the others over, or undefined if balance does not matter.
   * @param {number} from
   */
  footing(from) {
    if (!this.options.support) return undefined;
    const { space, count } = this,
      feet = [],
      sum = [0, 0];
    for (const c of this.modules()) {
      if (c === from) continue;
      const spot = space.spot(c);
      sum[0] += spot[0];
      sum[1] += spot[1];
      // The lowest layer of the box is the wall below the floor.
      if (spot[2] === 1) feet.push(spot);
    }
    const area = footprint(feet);
    return (c) => {
      const [x, y] = space.spot(c);
      return margin(area, count, [sum[0] + x, sum[1] + y]) > steady;
    };
  }
  /** Steps of the shortest walk of a module while all others rest. Infinity if there is none below the limit. */
  walk(from, to, limit = Infinity) {
    const { map, walker } = this,
      allowed = this.footing(from);
    if (allowed && !allowed(from)) return Infinity;
    map[from] = FREE;
    const end = walker.search(map, from, (c) => c === to, { allowed, limit, far: this.field(to) });
    map[from] = MODULE;
    return end < 0 ? Infinity : walker.cost[to];
  }
  /** Turn the walk that was just found into a trip that starts when all others have ended. */
  last(from, to) {
    const { map, space } = this,
      start = this.table.end,
      legs = [];
    let c = from,
      t = start;
    map[from] = FREE;
    for (const [next, corner] of this.walker.path(to)) {
      let hold = c + next - corner,
        other = -1;
      if (corner < 0) {
        const s = space.steps.indexOf(next - c),
          b = space.sides[s].find((x) => map[c + x] === MODULE && map[next + x] === MODULE);
        hold = c + b;
        other = next + b;
      }
      legs.push({ t, from: c, to: next, corner, hold, other });
      c = next;
      t += corner < 0 ? 1 : 2;
    }
    map[from] = MODULE;
    return { from, to, legs, start, end: t, price: prices.late * t + prices.step * (t - start) };
  }
  /** The best trip in the timetable that keeps the structure upright, or null if none costs less than the limit. */
  schedule(from, to, limit = Infinity) {
    const { table } = this,
      far = this.field(from);
    for (let after = 0, tries = 0; tries < 8; tries++) {
      const trip = table.find(from, to, far, { after, limit });
      if (!trip) return null;
      const fall = table.tips(trip);
      if (fall < 0) return trip;
      after = Math.max(trip.start, Math.min(fall, table.end)) + 1;
    }
    return limit < Infinity || this.walk(from, to) === Infinity ? null : this.last(from, to);
  }
  /**
   * Move a module and write it down. Returns false, and changes nothing, if there is no way.
   * @param {number} from
   * @param {number} to
   * @param {any} [trip] from the timetable, if it is known already
   */
  send(from, to, trip) {
    const { space, map, who, log, table, origin } = this,
      id = who[from],
      add = (t, a, b, corner) =>
        log.moves.push({
          id,
          t: tick(t),
          from: space.cell(a),
          to: space.cell(b),
          via: corner < 0 ? null : space.cell(corner),
        });
    if (table) {
      trip ??= this.schedule(from, to);
      if (!trip) return false;
      table.book(trip);
      for (const { t, from: a, to: b, corner } of trip.legs)
        if (corner !== PAUSE) add(origin + t, a, b, corner);
      log.clock = Math.max(log.clock, origin + table.end);
    } else {
      if (this.walk(from, to) === Infinity) return false;
      let c = from;
      for (const [next, corner] of this.walker.path(to)) {
        add(log.clock, c, next, corner);
        log.clock += corner < 0 ? 1 : 2;
        c = next;
      }
    }
    map[from] = FREE;
    map[to] = MODULE;
    if (table) this.fresh[to] = 1;
    this.breathe(from, to);
    who[from] = -1;
    who[to] = id;
    log.trips.push([from, to]);
    // A long table takes much memory. A new one costs only a short wait.
    if (table && table.end * space.volume > 2e7) this.start();
    return true;
  }

  /** A module has gone from one cell to another. Do the free cells still form the same regions? */
  breathe(from, to) {
    const { air, space, map, edges } = this;
    if (!air) return;
    let name = 0,
      mask = 0;
    for (const s of space.steps) {
      if (map[from + s] !== FREE) continue;
      if (name && air[from + s] !== name) return (this.air = null);
      name = air[from + s];
    }
    if (!name) return (this.air = null);
    air[from] = name;
    air[to] = 0;
    for (let i = 0; i < 6; i++) if (map[to + space.steps[i]] === FREE) mask |= 1 << i;
    for (let k = 0; k < 12; k++) if (map[to + edges[k]] === FREE) mask |= 1 << (6 + k);
    if (mask & 63 && (linked[mask] || link(mask)) > 1) this.air = null;
  }

  /* What has to move and what may stay */

  /** Cells of the target that are still open. */
  open() {
    const { goal, map } = this;
    return this.places.filter((c) => goal[c] && map[c] !== MODULE);
  }
  /**
   * The modules that stay are walls for the others. So each room between them needs as many modules as
   * it has open cells, or somebody is locked in or missing at the end. This looks at the rooms next to some
   * cells while one more cell counts as a wall. Returns the number of modules too many per room.
   * @param {Iterable<number>} seeds
   * @param {number} [extra]
   */
  rooms(seeds, extra = -1) {
    const { map, kept, goal, space, stack } = this,
      { steps } = space,
      side = new Int32Array(space.volume),
      excess = [0];
    for (const seed of seeds) {
      if (side[seed] || kept[seed] || seed === extra || map[seed] === WALL) continue;
      const room = excess.length;
      let count = 0,
        size = 1;
      stack[0] = seed;
      side[seed] = room;
      while (size) {
        const c = stack[--size];
        count += (map[c] === MODULE ? 1 : 0) - goal[c];
        for (let i = 0; i < 6; i++) {
          const next = c + steps[i];
          if (side[next] || kept[next] || next === extra || map[next] === WALL) continue;
          side[next] = room;
          stack[size++] = next;
        }
      }
      excess.push(count);
    }
    return { side, excess };
  }
  /**
   * What happens if a cell is filled for good. Returns null if that locks somebody in or out. If it closes
   * a door, `side` and `room` tell from which side the module has to come. Otherwise room is 0.
   */
  door(c) {
    const { map, kept, space, edges } = this,
      { steps } = space;
    let mask = 0;
    for (let i = 0; i < 6; i++) {
      const x = c + steps[i];
      if (!kept[x] && map[x] !== WALL) mask |= 1 << i;
    }
    for (let k = 0; k < 12; k++) {
      const x = c + edges[k];
      if (!kept[x] && map[x] !== WALL) mask |= 1 << (6 + k);
    }
    // If one can walk around the cell close by, nothing is cut off.
    if ((linked[mask] || link(mask)) > 1) {
      if (this.scout.linked(c, (x) => !kept[x] && map[x] !== WALL)) return wide;
      const { side, excess } = this.rooms(
        [0, 1, 2, 3, 4, 5].filter((i) => mask & (1 << i)).map((i) => c + steps[i]),
        c,
      );
      if (excess.length > 2)
        return excess.some((x) => x < 0) ? null : { side, room: excess.indexOf(1) };
    }
    return wide;
  }
  /** Whether a module that is in place can stay for good. */
  fits(c) {
    const door = this.door(c);
    return door !== null && door.room <= 0;
  }
  /** Keep every module that is in place, except for a few that would lock something in or out. */
  secure() {
    const { kept, goal, map, space } = this,
      spots = [];
    for (const c of this.modules()) if (goal[c] && !kept[c]) spots.push(c);
    if (!spots.length) return;
    for (const c of spots) kept[c] = 1;
    if (this.rooms(kept.keys()).excess.every((x) => !x)) return;
    for (const c of spots) kept[c] = 0;
    // Grow from the bottom, so that doors open at the top.
    let rest = spots;
    for (let changed = true; changed; ) {
      changed = false;
      const later = [],
        seen = new Set(),
        order = [];
      for (const seed of rest) {
        if (seen.has(seed)) continue;
        seen.add(seed);
        const queue = [seed];
        for (const c of queue) {
          order.push(c);
          for (const s of space.steps)
            if (goal[c + s] && map[c + s] === MODULE && !kept[c + s] && !seen.has(c + s)) {
              seen.add(c + s);
              queue.push(c + s);
            }
        }
      }
      for (const c of order)
        if (this.fits(c)) {
          kept[c] = 1;
          changed = true;
        } else later.push(c);
      rest = later;
    }
  }
  /**
   * Steps from a cell to every other one that no trip can beat. Only modules that stay are walls. With a timetable,
   * a module that has come to its place later is no wall either, because somebody may still pass there before.
   */
  field(to) {
    let far = this.fields.get(to);
    if (!far) {
      // Along a line there are too many of them to keep. Drop the oldest one first.
      if (this.fields.size * this.space.volume > 4e7)
        this.fields.delete(this.fields.keys().next().value);
      const { map, kept, fresh, empty, stack: queue } = this,
        [a, b, c, d, e, f] = this.space.steps;
      // With a timetable nothing changes here as long as it lasts, for whoever gets to a place is no wall.
      if (!this.blank || !this.table || this.log.careful) {
        this.blank = true;
        for (let q = 0; q < empty.length; q++)
          empty[q] = (kept[q] && !fresh[q]) || map[q] === WALL ? Infinity : -1;
      }
      far = empty.slice();
      far[to] = 0;
      queue[0] = to;
      for (let head = 0, tail = 1; head < tail; head++) {
        const q = queue[head],
          next = far[q] + 1;
        if (far[q + a] < 0) far[(queue[tail++] = q + a)] = next;
        if (far[q + b] < 0) far[(queue[tail++] = q + b)] = next;
        if (far[q + c] < 0) far[(queue[tail++] = q + c)] = next;
        if (far[q + d] < 0) far[(queue[tail++] = q + d)] = next;
        if (far[q + e] < 0) far[(queue[tail++] = q + e)] = next;
        if (far[q + f] < 0) far[(queue[tail++] = q + f)] = next;
      }
      // Caves that nobody gets into
      for (let q = 0; q < far.length; q++) if (far[q] < 0) far[q] = Infinity;
      this.fields.set(to, far);
    }
    return far;
  }
  /** Prices that tell which module suits which place if all of them are paired as cheaply as possible. */
  appraise() {
    const open = this.open(),
      spare = [...this.modules()].filter((c) => !this.goal[c]),
      m = open.length;
    /** @type {ArrayLike<number>} */
    let u = [],
      /** @type {ArrayLike<number>} */
      v = [];
    if (this.options.priced && m) {
      const dist = new Int32Array(m * m).fill(9999),
        { map, kept, space, stack: queue } = this,
        { steps } = space,
        far = new Int32Array(space.volume),
        /** Cells that nobody can pass, and the places of the spare modules in their list. */
        shut = new Uint8Array(space.volume),
        index = new Int32Array(space.volume).fill(-1);
      for (let c = 0; c < shut.length; c++) if (kept[c] || map[c] === WALL) shut[c] = 1;
      spare.forEach((c, i) => (index[c] = i));
      for (let j = 0; j < m; j++) {
        far.set(shut);
        const start = open[j];
        // Zero stands for a cell that was not seen yet, so all distances are one too long.
        far[start] = 1;
        let head = 0,
          tail = 1,
          left = m;
        queue[0] = start;
        while (head < tail && left) {
          const c = queue[head++],
            next = far[c] + 1;
          if (index[c] >= 0) {
            dist[index[c] * m + j] = next - 2;
            left--;
          }
          if (next > 9999) continue;
          for (let i = 0; i < 6; i++) {
            const q = c + steps[i];
            if (!far[q]) {
              far[q] = next;
              queue[tail++] = q;
            }
          }
        }
      }
      if (this.tint)
        for (let i = 0; i < m; i++)
          for (let j = 0; j < m; j++) dist[i * m + j] += this.clash(spare[i], open[j]);
      ({ u, v } = assign(m, dist));
    }
    /** As long as this holds, no pair costs less than its two prices. */
    this.fair = true;
    this.value = new Float64Array(this.space.volume);
    this.worth = new Float64Array(this.space.volume);
    for (let i = 0; i < spare.length; i++) this.value[spare[i]] = u[i] ?? 0;
    for (let j = 0; j < open.length; j++) this.worth[open[j]] = v[j] ?? 0;
  }
  /** Modules that can leave right now, with the regions that they face. */
  movers(label) {
    const { map, kept, links, space, goal } = this,
      { steps } = space,
      list = [];
    let anchor = -1,
      first = -1;
    for (let c = 0; c < map.length && anchor < 0; c++)
      if (map[c] === MODULE) {
        if (first < 0) first = c;
        if (kept[c]) anchor = c;
      }
    links.trace(map, anchor < 0 ? first : anchor);
    for (let c = 0; c < map.length; c++) {
      if (map[c] !== MODULE || kept[c] || !links.loose(c)) continue;
      const faces = [];
      for (let i = 0; i < 6; i++) {
        const near = c + steps[i];
        if (map[near] === FREE && !faces.includes(label[near])) faces.push(label[near]);
      }
      if (faces.length) list.push({ c, faces, spare: !goal[c] });
    }
    return list;
  }

  /* One decision after another */

  /**
   * Pick a module and an open cell, and send the one to the other. Returns false if none fits.
   *
   * The prices promise a number of steps to every pair. What counts is how much longer a pair really
   * takes: more steps, and in a timetable also a later arrival. So modules with a long way ahead are as
   * welcome as those close by, and they can start early. Pairs are checked in the order of the loss that
   * is certain from the start, until no other can win.
   */
  advance() {
    const { space, kept, map, table } = this,
      { tries } = this.options,
      rate = table ? prices.late + prices.step : 1,
      label = (this.air ??= regions(space, map).label),
      movers = this.movers(label),
      any = kept.includes(1),
      slots = this.open().filter((q) => this.near(q, (c) => (any ? kept[c] : map[c] === MODULE))),
      doors = new Map(slots.map((q) => [q, this.door(q)])),
      less = (a, b) => a.loss - b.loss || a.to - b.to || a.from - b.from;
    // Modules that are in place already move only if nobody else can.
    for (const spare of [true, false]) {
      const own = movers.filter((m) => m.spare === spare),
        valid = slots.filter((to) => doors.get(to)),
        cells = Int32Array.from(own, (m) => m.c),
        values = Float64Array.from(own, (m) => this.value[m.c]);
      if (!own.length || !valid.length) continue;
      /** Every pair that is possible and does not lose more than `most()`. */
      const pairs = (most, use) => {
        for (const to of valid) {
          const door = doors.get(to),
            region = label[to],
            far = this.field(to),
            w = this.worth[to];
          // No pair costs less than its prices. So once there are enough pairs without any loss, no later
          // one can be better, because cells come in order.
          if (spare && this.fair && most() === 0) continue;
          for (let i = 0; i < cells.length; i++) {
            const from = cells[i],
              // A wrong color costs as much as some more steps.
              promise = values[i] + w - this.clash(from, to),
              loss = far[from] - promise;
            if (loss > most() || !own[i].faces.includes(region)) continue;
            if (!door.room || door.side[from] === door.room) use({ from, to, promise, loss });
          }
        }
      };
      // Most pairs never get their turn, so only the best ones are sorted.
      const top = [];
      let cutoff = Infinity;
      pairs(
        () => cutoff,
        (item) => {
          let at = top.length;
          if (at === tries && less(item, top[at - 1]) >= 0) return;
          while (at && less(item, top[at - 1]) < 0) at--;
          top.splice(at, 0, item);
          if (top.length > tries) top.pop();
          if (top.length === tries) cutoff = top[tries - 1].loss;
        },
      );
      /** @type {{ from: number, to: number, trip: any, score: number } | null} */
      let best = null;
      const tryList = (list) => {
        for (let k = 0; k < list.length; k++) {
          const { from, to, promise, loss } = list[k];
          if (best && (k >= tries || rate * loss >= best.score)) break;
          const limit = best ? best.score + rate * promise : Infinity,
            trip = table ? this.schedule(from, to, limit) : null,
            price = table ? (trip?.price ?? Infinity) : this.walk(from, to, limit);
          if (price < limit) best = { from, to, trip, score: price - rate * promise };
        }
      };
      tryList(top);
      // Only if all top `tries` pairs failed (e.g. balance blocked them), scan the rest.
      if (!best && top.length === tries) {
        const rest = [],
          last = top[tries - 1];
        pairs(
          () => Infinity,
          (item) => {
            if (less(item, last) > 0) rest.push(item);
          },
        );
        rest.sort(less);
        tryList(rest);
      }
      if (best) {
        this.send(best.from, best.to, best.trip);
        kept[best.to] = 1;
        if (!spare) this.fair = false;
        return true;
      }
    }
    return false;
  }
}

/* Freeing a module that is stuck
 *
 * A module can leave if no other hangs on it and if it faces the room through which it has to go. In rare
 * shapes every module that faces the room holds others, which are hidden inside. Then take the one, m,
 * that holds the fewest, and call these D. None of them faces the room, or it would hold even fewer.
 * The paper shows what this means: m touches D with a single face, right opposite to the free cell in
 * front of it. Some other neighbor k of m lies at a right angle to this, and the cell between k and that
 * part of D is empty. One module of D that moves there links D to k, and m is free. That module is
 * found in the same way, one level deeper, where fewer modules are left. So this always ends. */

/**
 * Free a module that faces the room around an empty cell. Returns its cell, or -1.
 * @param {Builder} b
 * @param {number} spot empty cell
 * @param {Uint8Array} firm modules that must stay. They are connected
 * @param {(cell: number) => boolean} [suits] which modules may be chosen
 */
function release(b, spot, firm, suits = () => true) {
  const { space, map, links } = b,
    { steps, sides } = space;
  for (let round = 0; round <= b.count; round++) {
    const { label } = regions(space, map),
      root = map.findIndex((x, c) => x === MODULE && firm[c] === 1);
    links.trace(map, root);
    const facing = [...b.modules()].filter(
        (c) => !firm[c] && suits(c) && b.near(c, (x) => label[x] === label[spot]),
      ),
      least = facing.reduce((a, c) => Math.min(a, links.hangs[c]), Infinity),
      list = facing.filter((c) => links.hangs[c] === least);
    if (!list.length) return -1;
    if (!least) return nearest(b, list, spot);
    const m = list[0],
      i = steps.findIndex((s) => map[m + s] === MODULE && links.below(m + s, m)),
      side = sides[i].find((s) => map[m + s] === MODULE && !links.below(m + s, m)),
      gap = m + steps[i] + side,
      others = firm.map((_, c) => (map[c] === MODULE && !links.below(c, m) ? 1 : 0)),
      helper = release(b, gap, others);
    if (helper < 0 || !b.send(helper, gap)) return -1;
    b.log.releases++;
  }
  return -1;
}
/** The module with the shortest way to an empty cell. Modules in the wrong place go first. */
function nearest(b, list, to) {
  const spare = list.filter((c) => !b.goal[c]),
    set = new Set(spare.length ? spare : list);
  let best = -1;
  // Walk back from the cell over the present body. This is little work and good enough to choose.
  b.walker.search(b.map, to, (c) => {
    best = b.space.steps.map((s) => c + s).find((x) => set.has(x)) ?? -1;
    return best >= 0;
  });
  return best < 0 ? [...set][0] : best;
}

/* The four ways */

/** Send the nearest loose module on the outside to the nearest open cell, and hope for the best. */
function greedy(b, report) {
  const { map, goal, links, space, walker } = b;
  for (;;) {
    const open = b.open();
    if (!open.length) return null;
    report(open.length);
    const { label } = regions(space, map),
      root = b.kept.indexOf(1);
    links.trace(map, root < 0 ? map.indexOf(MODULE) : root);
    const loose = [...b.modules()].filter(
      (c) => !goal[c] && links.loose(c) && b.near(c, (x) => label[x] === 1),
    );
    if (!loose.length)
      return 'no module outside the target can leave: each one holds others or is shut in';
    const order = loose
      .map((c) => ({ c, least: open.reduce((a, q) => Math.min(a, space.apart(c, q)), Infinity) }))
      .sort((x, y) => x.least - y.least || x.c - y.c);
    /** @type {{ from: number, to: number, cost: number } | null} */
    let best = null;
    for (const { c, least } of order) {
      if (best && least >= best.cost) break;
      const allowed = b.footing(c);
      if (allowed && !allowed(c)) continue;
      map[c] = FREE;
      const to = walker.search(map, c, (x) => goal[x] === 1, { allowed, limit: best?.cost });
      map[c] = MODULE;
      if (to >= 0) best = { from: c, to, cost: walker.cost[to] };
    }
    if (!best) return 'no loose module can get there';
    b.send(best.from, best.to);
  }
}

/** Keep what is in place and place one module after another, or many at a time. */
function grow(b, report) {
  const next = () => {
    report(b.open().length);
    return b.advance();
  };
  b.secure();
  b.appraise();
  while (b.open().length && next());
  return !b.open().length || careful(b, next);
}
/**
 * Finish the target from a core that only grows. The core is connected, and every room around it has as many
 * modules as open cells. So there is always a module that faces the next open cell, and if it is stuck it
 * can be freed. Returns false if no next cell exists.
 * @param {Builder} b
 * @param {() => boolean} next the usual way, which gets a chance before every step
 */
function careful(b, next) {
  const { map, goal, kept, space, log } = b,
    seen = new Set();
  let core = [];
  // The core starts at the largest part of the target that is in place.
  for (const seed of b.modules()) {
    if (!goal[seed] || seen.has(seed)) continue;
    const part = [seed];
    seen.add(seed);
    for (const c of part)
      for (const s of space.steps)
        if (goal[c + s] && map[c + s] === MODULE && !seen.has(c + s)) {
          seen.add(c + s);
          part.push(c + s);
        }
    if (part.length > core.length) core = part;
  }
  log.careful = true;
  b.fair = false;
  if (!core.length) return false;
  kept.fill(0);
  kept[core[0]] = 1;
  b.fields.clear();
  for (;;) {
    for (let changed = true; changed; ) {
      changed = false;
      for (const c of b.modules())
        if (goal[c] && !kept[c] && b.near(c, (x) => kept[x]) && b.fits(c))
          ((kept[c] = 1), (changed = true));
    }
    if (!b.open().length) return true;
    if (next()) continue;
    const spot = b
      .open()
      .filter((q) => b.near(q, (c) => kept[c]))
      .find((q) => {
        const door = b.door(q),
          m = door ? release(b, q, kept, (c) => !door.room || door.side[c] === door.room) : -1;
        return m >= 0 && b.send(m, q);
      });
    if (spot === undefined) return false;
    kept[spot] = 1;
  }
}

/* Over a straight line
 *
 * p is a cell of the body that lies furthest in some direction. Beyond it there is nothing, so a line can
 * start there. Again and again a free module on the outside, but never p, walks over the others to the
 * end of the line. At last p and the first cells of the line follow. Rolling up is the same film
 * played backwards. */

/**
 * Where the line can lie, with the way from each of the two bodies to it. The shortest ways come first. Without
 * balance the first line always works. With it, a body may tip over while its first modules leave, so there
 * are several to choose from.
 */
function layouts(start, goal, { floor, support }) {
  const list = [];
  for (const way of directions) {
    const up = way[2] !== 0;
    if ((floor && way[2] < 0) || (support && up)) continue;
    const height = (c) => c[0] * way[0] + c[1] * way[1] + c[2] * way[2],
      ahead = (cells) => {
        const top = Math.max(...cells.map(height));
        return cells.filter((c) => height(c) === top);
      },
      [tops, others] = [start, goal].map((cells) =>
        // A line that has to stand lies on the floor, where nothing is beyond the last foot, whatever is above it.
        support ? [...new Set([cells.filter((c) => !c[2]), cells].flatMap(ahead))] : ahead(cells),
      );
    for (const p of tops)
      for (const q of others) {
        // The line runs right behind p. If it has to stand by itself, it lies on the floor.
        const axis = support ? [p[0], p[1], 0] : p,
          aside = (c) => c.reduce((sum, x, k) => sum + (way[k] ? 0 : Math.abs(x - axis[k])), 0),
          across = aside(p) + aside(q),
          cost = 2 * across + Math.abs(height(p) - height(q)) + (across ? 4 : 0);
        list.push({ cost, way, height, axis, across, roots: [p, q] });
      }
  }
  return list.sort((a, b) => a.cost - b.cost).slice(0, support ? lines : 1);
}
/** The cells of both ways to a line, and of the line itself. */
function pave({ way, height, axis, across, roots }, start) {
  // It begins at the higher of the two cells, or two layers above if somebody has to step aside.
  const base = Math.max(...roots.map(height)) + (across ? 2 : 0),
    along = (c, d) => c.map((x, k) => x + d * way[k]),
    first = along(axis, base - height(axis)),
    line = start.map((_, d) => along(first, d));
  return roots.map((root) => {
    const list = [root];
    while (height(list.at(-1)) < base) list.push(along(list.at(-1), 1));
    for (let k = 0; k < 3; k++)
      while (list.at(-1)[k] !== first[k])
        list.push(list.at(-1).map((x, j) => (j === k ? x + Math.sign(first[k] - x) : x)));
    return [...list, ...line.slice(1)];
  });
}

/**
 * Unroll a body along a way that starts at one of its cells. Returns false if it would tip over.
 * @param {Builder} b
 * @param {number[][]} cells
 */
function unroll(b, cells, report) {
  const firm = new Uint8Array(b.space.volume),
    way = cells.map((c) => b.space.at(c));
  firm[way[0]] = 1;
  b.goal.fill(0);
  b.places = [];
  for (let k = 1; k < way.length; k++) {
    report(k);
    const m = k < b.count ? release(b, way[k], firm) : way[k - b.count];
    if (m < 0 || !b.send(m, way[k])) return false;
    firm[way[k]] = 1;
  }
  return true;
}
/** From one shape over a line to the other. Returns false, and writes down nothing, if no line works. */
function roll(start, goal, options, log, report) {
  /** Cells of the goal at which no line can begin, because it would tip over. */
  const wrong = new Set();
  for (const plot of layouts(start, goal, options)) {
    const name = [...plot.way, ...plot.roots[1]].join();
    if (wrong.has(name)) continue;
    const ways = pave(plot, start),
      room = [...start, ...goal, ...ways.flat()],
      trial = journal(log.clock),
      body = new Builder(start, goal, { ...options, room }, trial),
      film = journal(),
      // Both work in the same box, so their cells have the same numbers.
      other = new Builder(goal, goal, { ...options, room, timed: false }, film);
    if (!unroll(other, ways[1], (k) => report(k))) {
      wrong.add(name);
      continue;
    }
    if (
      unroll(body, ways[0], (k) => report(start.length + k)) &&
      film.trips.reverse().every(([from, to]) => body.send(to, from))
    ) {
      for (const move of trial.moves) log.moves.push(move);
      log.clock = trial.clock;
      log.releases += trial.releases + film.releases;
      return true;
    }
  }
  return false;
}

/** One attempt from a start to a goal. Returns what was decided, with a reason if it did not work out. */
/** @param {any} set options, with paint if modules should go where their colors belong */
function attempt(mode, start, goal, set, report) {
  const log = Object.assign(journal(), { reason: null, careful: false, fallback: false }),
    tips = 'Every way that was tried would tip the structure over.';
  if (mode === 'canonical') {
    if (!roll(start, goal, set, log, report)) log.reason = tips;
    return log;
  }
  const b = new Builder(start, goal, set, log);
  if (mode === 'greedy') {
    b.secure();
    const trouble = greedy(b, report),
      { length } = b.open(),
      open = length === 1 ? 'one cell is' : length + ' cells are';
    if (trouble) log.reason = 'Stuck: ' + open + ' still open, but ' + trouble + '.';
  } else if (!grow(b, report)) {
    // Nothing to grow from, or no way in. Over a line it always works, unless the balance forbids it.
    log.fallback = true;
    if (!roll(b.cells(), goal, set, log, report)) log.reason = tips;
  }
  return log;
}

/** The film played backwards. Legal moves stay legal. */
function reverse(log, start, goal) {
  const last = goal.slice(),
    names = new Map(start.map((cell, id) => [text(cell), id]));
  for (const { id, to } of log.moves) last[id] = to;
  return {
    ...log,
    moves: log.moves.map(({ id, t, from, to, via }) => ({
      id: names.get(text(last[id])),
      t: tick(log.clock - t - (via ? 2 : 1)),
      from: to,
      to: from,
      via,
    })),
  };
}

/** Says what is wrong with a shape, or null. */
function flaw(cells, name, floor) {
  if (!cells.every((c) => c.length === 3 && c.every(Number.isInteger)))
    return 'The ' + name + ' has cells that are not whole numbers.';
  if (new Set(cells.map(text)).size !== cells.length)
    return 'The ' + name + ' has the same cell twice.';
  if (!connected(cells)) return 'The ' + name + ' is not in one piece.';
  if (floor && cells.some((c) => c[2] < 0)) return 'The ' + name + ' reaches below the floor.';
  return null;
}
/** Whether a shape stands on the floor by itself. */
function stands(cells) {
  // Counted from the first cell, all numbers are small and no digit is lost.
  const [[a, b]] = cells,
    near = cells.map(([x, y, z]) => [x - a, y - b, z]),
    sum = [0, 1].map((k) => near.reduce((all, c) => all + c[k], 0));
  return margin(footprint(near.filter((c) => c[2] === 0)), cells.length, sum) > steady;
}

/** Which planners also try the way back? */
const both = (mode) => mode === 'parallel' || mode === 'overlap';
/**
 * Stops if a task makes no sense. Otherwise returns why nobody has to plan, or null: a reason in words, or
 * nothing if both shapes are the same.
 */
function refuse(start, target, mode, { floor, support }) {
  const n = start.length;
  if (!Object.hasOwn(modes, mode)) throw Error('There is no planner called ' + mode + '.');
  const wrong = flaw(start, 'start', floor) ?? flaw(target, 'target', floor);
  if (wrong) throw Error(wrong);
  if (target.length !== n)
    throw Error('The start has ' + n + ' modules, but the target needs ' + target.length + '.');
  const goal = new Set(target.map(text)),
    same = start.every((c) => goal.has(text(c)));
  if (support && !stands(start)) return 'The start would fall over by itself.';
  if (support && !stands(target)) return 'The target would fall over by itself.';
  if (!same && n < 2) return 'A single module has nothing to hold on to.';
  return same ? '' : null;
}
const steps = ({ moves }) => moves.reduce((sum, { via }) => sum + (via ? 2 : 1), 0);
/**
 * One of the two directions of a plan, so that two workers can share the work. Returns null if there is
 * nothing to do.
 * @param {any} job @param {boolean} back @param {(done: number, label: string) => void} [progress]
 */
function half({ start, target, options = {}, paint = null }, back, progress = () => {}) {
  const { mode = 'parallel', floor = true, support = false } = options,
    set = {
      floor: floor || support,
      support,
      timed: mode === 'parallel',
      paint: paint && back ? { own: paint.want, want: paint.own } : paint,
    },
    [a, b] = back ? [target, start] : [start, target];
  if (refuse(start, target, mode, set) !== null || (back && !both(mode))) return null;
  const began = performance.now(),
    log = attempt(mode, a, b, set, (count) => progress(count, 'Planning'));
  return { ...log, ms: performance.now() - began };
}

/**
 * Plan how one shape turns into another.
 * @param {{ start: number[][], target: number[][], options?: { mode?: string, floor?: boolean, support?: boolean },
 *   paint?: { own: ArrayLike<number>, want: ArrayLike<number> } | null }} job paint: the colors of the modules, and
 *   those of the target. Then a module may make a detour to a place that has its color
 * @param {(done: number, label: string) => void} [progress]
 * @param {{ ways?: number, tries?: number, priced?: boolean, halves?: any[] }} [tune] switches off single
 *   ideas, to measure what they are worth. halves: both directions, if two workers have planned them already at the
 *   same time
 */
function plan(
  { start, target, options = {}, paint = null },
  progress = () => {},
  { ways = 2, halves, ...tune } = {},
) {
  const { mode = 'parallel', floor = true, support = false } = options,
    n = start.length,
    set = { floor: floor || support, support, timed: mode === 'parallel', paint, ...tune },
    began = performance.now(),
    trouble = refuse(start, target, mode, set);
  let log = Object.assign(journal(), { reason: trouble, careful: false, fallback: false }),
    reversed = false;
  if (trouble === null) {
    const say = (label) => (count) => progress(count, label);
    log = halves?.[0] ?? attempt(mode, start, target, set, say('Planning'));
    if (ways > 1 && both(mode)) {
      // Every plan also works backwards, so plan from the other end too and keep the shorter one. Of two plans that
      // take the same time, the one with fewer steps is better.
      const turned = { ...set, paint: paint && { own: paint.want, want: paint.own } },
        back =
          halves?.[1] ?? attempt(mode, target, start, turned, say('Planning from the other end'));
      if (
        !back.reason &&
        (log.reason ||
          back.clock < log.clock ||
          (back.clock === log.clock && steps(back) < steps(log)))
      ) {
        log = reverse(back, start, target);
        reversed = true;
      }
    }
  } else log.reason ||= null;
  const { reason, clock, releases, careful, fallback } = log,
    result = {
      format: 'shaping-plan',
      version: 1,
      mode,
      n,
      start,
      target,
      options: { floor: set.floor, support },
      ok: !reason,
      reason,
      ticks: clock,
      moves: log.moves.sort((a, b) => a.t - b.t || a.id - b.id),
    };
  return {
    ...result,
    metrics: measure(result),
    info: {
      planMs:
        performance.now() - began + Math.max(0, ...(halves ?? []).map((half) => half?.ms ?? 0)),
      shared: !!halves,
      reversed,
      careful,
      releases,
      fallback,
    },
  };
}

/** Where every module is after a plan, in the order of the ids. */
function settle({ start, moves }) {
  const cells = start.slice();
  for (const { id, to } of moves) cells[id] = to;
  return cells;
}

/** No shape is that wide, so a shift fits into one number. */
const WIDE = 2 ** 17;
/** Shift a target to where most of the start can stay. On the floor it is only moved sideways. */
function align(start, target, { floor = true } = {}) {
  const votes = new Map(),
    middle = (cells, k) => cells.reduce((sum, c) => sum + c[k], 0) / cells.length,
    offset = [0, 1, 2].map((k) => (floor && k === 2 ? 0 : middle(start, k) - middle(target, k))),
    far = ({ shift }) => shift.reduce((sum, x, k) => sum + (x - offset[k]) ** 2, 0);
  for (const [x, y, z] of start)
    for (const b of target) {
      if (floor && z !== b[2]) continue;
      const shift = [x - b[0], y - b[1], z - b[2]],
        key = shift[0] + WIDE * (shift[1] + WIDE * shift[2]),
        entry = votes.get(key);
      if (entry) entry.count++;
      else votes.set(key, { shift, count: 1 });
    }
  let best = { shift: [0, 0, 0], count: 0 };
  for (const entry of votes.values())
    if (entry.count > best.count || (entry.count === best.count && far(entry) < far(best) - 1e-9))
      best = entry;
  return target.map((c) => c.map((x, k) => x + best.shift[k]));
}

/** Numbers of a list of moves, by the definitions of RULES.md. */
function measure({ n, start, target, moves, ticks }) {
  const at = start.map(text),
    spot = new Map(at.map((key, id) => [key, id])),
    goal = new Set(target.map(text)),
    moved = new Uint8Array(n),
    crowd = new Int32Array(ticks),
    /** Moves by the tick in which they begin and by the one in which they end. */
    begin = new Map(),
    finish = new Map(),
    file = (map, t, move) => {
      if (!map.has(tick(t))) map.set(t, []);
      map.get(t).push(move);
    };
  let slides = 0,
    wraps = 0,
    lift = 0,
    latches = 0;
  for (const move of moves) {
    const d = move.via ? 2 : 1;
    move.via ? wraps++ : slides++;
    moved[move.id] = 1;
    for (let k = 0; k < d; k++) crowd[move.t + k]++;
    file(begin, move.t, move);
    file(finish, move.t + d - 1, move);
    const way = [move.from, ...(move.via ? [move.via] : []), move.to];
    for (let k = 1; k < way.length; k++) lift += Math.max(0, way[k][2] - way[k - 1][2]);
  }
  const busy = new Set(),
    beside = ([x, y, z]) => {
      let count = 0;
      for (const [a, b, c] of directions) {
        const id = spot.get(x + a + ',' + (y + b) + ',' + (z + c));
        if (id !== undefined && !busy.has(id)) count++;
      }
      return count;
    };
  for (let t = 0; t < ticks; t++) {
    for (const { id } of begin.get(t) ?? []) busy.add(id);
    for (const { from } of begin.get(t) ?? []) latches += beside(from);
    for (const { to } of finish.get(t) ?? []) latches += beside(to);
    for (const { from } of finish.get(t) ?? []) spot.delete(text(from));
    for (const { id, to } of finish.get(t) ?? []) {
      spot.set(text(to), id);
      busy.delete(id);
    }
  }
  return {
    moduleSteps: slides + 2 * wraps,
    slides,
    wraps,
    ticks,
    peakMoving: crowd.reduce((a, b) => Math.max(a, b), 0),
    overlapKept: start.filter((cell, id) => !moved[id] && goal.has(text(cell))).length,
    lift,
    latches,
  };
}

module.exports = { modes, plan, half, settle, align, measure, assign, seen };
