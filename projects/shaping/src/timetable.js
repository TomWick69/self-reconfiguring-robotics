/* Who is where in every tick, when many modules move at once.
 *
 * The table keeps one layer per tick: the modules that rest, the cells that movers have booked, and
 * the resting modules that carry a mover. After the last layer everything rests for good.
 *
 * A search looks at few cells, but at many moments. So one block of memory holds all moments of the first
 * cell, then all moments of the second one, and so on. What is looked at together lies close together.
 *
 * Trips are added one after another. Each of them may start long before the ones added earlier
 * have ended, as long as it disturbs none of them. If nothing better is found it starts when all
 * others are done, and then the way is the same as in a plan that moves one module at a time. That
 * is why a trip that works one by one always finds a place in the table. */
'use strict';
const { FREE, MODULE, STILL, Scout, footprint, margin, tick } = require('./cubes');

/** How a leg of a trip begins if it is neither a slide (-1) nor a wrap (its corner cell). */
const PAUSE = -2,
  /** What a cell holds besides FREE, MODULE and WALL: it is free, but a mover needs it. */
  BUSY = 4,
  /** Steps of a search that has something good already. Longer ones hardly ever pay off. */
  patience = 300,
  /** More cells than any box has. */
  WIDE = 2 ** 30,
  /** An entry that has to be worked out first. */
  UNKNOWN = -2,
  /** Codes for the way from one node of a search to the next one. Below them: 8 i + k for a slide, and that
   *  much more for a wrap, where i is the direction and k the side. */
  WRAP = 64,
  STAY = 128,
  ARRIVED = 129,
  /** Room for the nodes of a search: cell, moment, arrival, the node after it, the way to that one, and the
   *  node below in the same bucket. */
  pool = (size) => ({
    size,
    cell: new Int32Array(size),
    time: new Int32Array(size),
    last: new Int32Array(size),
    next: new Int32Array(size),
    how: new Uint8Array(size),
    under: new Int32Array(size),
  });

class Timetable {
  /**
   * @param {import('./cubes').Space} space
   * @param {Uint8Array} map modules that rest at the beginning
   * @param {{ late?: number, step?: number, balance?: number }} [options] price of a tick and of a
   *   step, both whole numbers, and the least margin if the structure has to keep its balance
   */
  constructor(space, map, { late = 4, step = 1, balance } = {}) {
    const { volume } = space,
      [w, d] = space.size;
    this.space = space;
    this.late = late;
    this.step = step;
    this.balance = balance;
    this.scout = new Scout(space);
    /** Number of ticks in which something moves. */
    this.end = 0;
    /** Room for so many moments of every cell. Number 0 is the rest after the last tick, then come the ticks. */
    this.room = 32;
    this.cells = new Uint8Array(this.room * volume);
    for (let c = 0; c < volume; c++) this.cells[c * this.room] = map[c];
    /** Resting modules that carry a mover. */
    this.holds = new Uint8Array(this.room * volume);
    /** What the present search has seen, by cell and tick. */
    this.marks = new Uint16Array(this.room * volume);
    /** The same for ticks long after the end. */
    this.later = new Map();
    this.round = 0;
    /** Departures and arrivals that are known already, until something changes around them. */
    this.leaves = new Int32Array(volume).fill(UNKNOWN);
    this.lands = new Int32Array(volume).fill(UNKNOWN);
    /** Departures that depend on the whole body. They only hold until the next trip is booked. */
    this.brief = [];
    /** The nodes of a search, and the buckets with equal prices as chains of nodes. */
    this.nodes = pool(4096);
    this.found = new Int32Array(3 * 32);
    this.heads = new Int32Array(4096).fill(-1);
    /** The cells around a cell, and the cell itself. */
    this.around = [-1, 0, 1].flatMap((z) =>
      [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((x) => x + w * (y + d * z))),
    );
    /** The steps in six directions, and for each of them the four steps square to it. */
    this.steps = Int32Array.from(space.steps);
    this.sides = Int32Array.from(space.sides.flat());
    this.stretch();
    /** Sum of all places in the box at every moment, to find the center of mass. */
    this.sums = [this.total(map)];
    /** How many modules go towards +x, -x, +y and -y in every tick. */
    this.flows = [];
    this.count = map.reduce((n, x) => n + (x === MODULE ? 1 : 0), 0);
  }
  total(map) {
    let x = 0,
      y = 0;
    for (let c = 0; c < map.length; c++)
      if (map[c] === MODULE) {
        const spot = this.space.spot(c);
        x += spot[0];
        y += spot[1];
      }
    return [x, y];
  }
  /** The same steps in the block of all moments. */
  stretch() {
    const wide = (list) => Int32Array.from(list, (s) => s * this.room);
    this.jumps = wide(this.steps);
    this.turns = wide(this.sides);
    this.ring = wide(this.around);
  }
  /** The number of a tick in the block. After the last one everything rests. */
  slot(t) {
    return tick(t) < this.end ? t + 1 : 0;
  }
  /** Whether a module could leave at a moment without splitting the others. */
  loose(slot, from) {
    const { cells, room } = this;
    return this.scout.linked(from, (c) => cells[c * room + slot] === MODULE);
  }
  /**
   * Fast local sufficient test: if all neighbors of a module are linked over the 26 cells around it, the
   * module can go without splitting the others.
   * @param {number} at place of the module and the moment in the block
   */
  localLoose(at) {
    const { cells, ring } = this;
    // The 27 cells of the cube as bits. Bit 13 is the module itself.
    let mask = 0;
    for (let bit = 0; bit < 27; bit++)
      if (bit !== 13 && cells[at + ring[bit]] === MODULE) mask |= 1 << bit;
    const near = mask & 0o20252020;
    if (!(near & (near - 1))) return true;
    // Spread from one neighbor to all cells that are linked to it.
    let seen = near & -near;
    for (;;) {
      const next =
        seen |
        (((seen & 0o333333333) << 1) & mask) |
        (((seen & 0o666666666) >> 1) & mask) |
        (((seen & 0o077077077) << 3) & mask) |
        (((seen & 0o770770770) >> 3) & mask) |
        ((seen << 9) & mask) |
        ((seen >>> 9) & mask);
      if ((next & near) === near) return true;
      if (next === seen) return false;
      seen = next;
    }
  }
  /** First moment from which the others never need this module in its place again. */
  departure(from) {
    if (this.leaves[from] !== UNKNOWN) return this.leaves[from];
    // As long as the cells around it tell enough, only a change among them can change the answer.
    const { cells, holds } = this,
      place = from * this.room;
    let near = this.localLoose(place),
      t = this.end;
    for (; t > 0; t--) {
      const at = place + t;
      if (cells[at] !== MODULE || holds[at]) break;
      if (this.localLoose(at)) continue;
      near = false;
      if (!this.loose(t, from)) break;
    }
    if (!near) this.brief.push(from);
    return (this.leaves[from] = t);
  }
  /** First moment from which a module can stay in a cell for good, or -1 if it never can. */
  arrival(to, from) {
    // The module cannot hold on to itself.
    if (this.steps.includes(from - to)) return this.settled(to, from - to);
    if (this.lands[to] === UNKNOWN) this.lands[to] = this.settled(to, 0);
    return this.lands[to];
  }
  settled(to, own) {
    const { cells, steps, jumps } = this,
      place = to * this.room,
      fits = (at) => {
        if (cells[at] !== FREE) return false;
        for (let i = 0; i < 6; i++)
          if (cells[at + jumps[i]] === MODULE && steps[i] !== own) return true;
        return false;
      };
    if (!fits(place)) return -1;
    let t = this.end;
    while (t > 0 && fits(place + t)) t--;
    return t;
  }
  /**
   * The trip with the lowest price: ticks until the arrival, plus a little for every tick on the way.
   * The search runs backwards in time from the arrival, so a module stays at home until it has to go.
   * It may rest on its way. Returns null if no trip costs less than the limit, or if that takes too long
   * to find out.
   * @param {number} from
   * @param {number} to
   * @param {ArrayLike<number>} far steps from the start of the trip to every cell that no way through
   *   free cells can beat, Infinity where there is no way
   * @param {{ after?: number, limit?: number }} [options]
   */
  find(from, to, far, { after = 0, limit = Infinity } = {}) {
    const { late, step, steps, sides, jumps, turns, cells, marks, later, room, end: ending } = this,
      first = Math.max(tick(after), this.departure(from)),
      settled = this.arrival(to, from);
    if (settled < 0 || far[to] === Infinity) return null;
    const soonest = tick(Math.max(settled, first + far[to])),
      least = late * soonest + step * far[to];
    // Most pairs cost too much even if nobody were in the way.
    if (!(least < limit)) return null;
    // One by one everything is over by then.
    const horizon = Math.max(first, ending) + 2 * this.space.volume,
      round = this.begin(),
      /** All moments of the old cell. From the first one on it counts as free for the module itself. */
      home = from * room,
      /** What one step of the search finds: cells, ticks before, and the ways. */
      { found: list } = this;
    let { nodes, heads } = this,
      { cell, time, last, next, how, under } = nodes,
      count = 1,
      top = least,
      goal = -1,
      effort = limit < Infinity ? patience : Infinity;
    cells[home] = FREE;
    for (let t = first; t < ending; t++) cells[home + t + 1] = FREE;
    cell[0] = to;
    time[0] = last[0] = soonest;
    next[0] = under[0] = -1;
    how[0] = ARRIVED;
    heads[0] = 0;
    search: for (let price = least; price <= top; price++)
      for (let node; (node = heads[price - least]) >= 0; ) {
        // The youngest of equally good nodes is the closest to the start.
        heads[price - least] = under[node];
        const c = cell[node],
          t = time[node],
          l = last[node];
        let size = 0;
        if (t === l && t < horizon) {
          // Or one tick later.
          list[0] = to;
          list[1] = -1;
          list[2] = ARRIVED;
          size = 3;
        }
        const mark = c * room + t;
        if (t < room ? marks[mark] !== round : later.get(t * WIDE + c) !== round) {
          if (t < room) marks[mark] = round;
          else later.set(t * WIDE + c, round);
          if (c === from || !effort--) {
            if (c === from) goal = node;
            break search;
          }
          if (t > first) {
            const a = c * room + (t - 1 < ending ? t : 0),
              e = t - 2 < first ? -1 : c * room + (t - 2 < ending ? t - 1 : 0);
            if (cells[a] === FREE) {
              const free = e >= 0 && cells[e] === FREE;
              let holds = false;
              for (let i = 0; i < 6; i++) {
                const s = jumps[i],
                  what = cells[a + s];
                if (what === FREE) {
                  for (let k = 4 * i; k < 4 * i + 4; k++) {
                    const b = a + turns[k];
                    if (cells[b] === MODULE && cells[b + s] === MODULE) {
                      list[size++] = c + steps[i];
                      list[size++] = 1;
                      list[size++] = k;
                      break;
                    }
                  }
                } else if (what === MODULE) {
                  holds = true;
                  if (!free || cells[e + s] !== MODULE) continue;
                  for (let k = 4 * i; k < 4 * i + 4; k++) {
                    const b = turns[k];
                    if (
                      cells[a + b] === FREE &&
                      cells[a + b + s] === FREE &&
                      cells[e + b] === FREE &&
                      cells[e + b + s] === FREE
                    ) {
                      list[size++] = c + sides[k] + steps[i];
                      list[size++] = 2;
                      list[size++] = WRAP + k;
                    }
                  }
                }
              }
              if (holds) {
                list[size++] = c;
                list[size++] = 1;
                list[size++] = STAY;
              }
            }
          }
        }
        for (let k = 0; k < size; k += 3) {
          const q = list[k],
            when = t - list[k + 1],
            way = list[k + 2],
            late_ = way === ARRIVED ? when : l,
            all = late * late_ + step * (late_ - when + far[q]);
          if (!(all < limit) || when - far[q] < first) continue;
          if (all < price) throw Error('The list of steps promises more than there are.');
          if ((when < room ? marks[q * room + when] : later.get(when * WIDE + q)) === round)
            continue;
          if (count === nodes.size) {
            nodes = this.grow();
            ({ cell, time, last, next, how, under } = nodes);
          }
          if (all > top) top = all;
          if (all - least >= heads.length) heads = this.widen(all - least);
          cell[count] = q;
          time[count] = when;
          last[count] = late_;
          next[count] = way === ARRIVED ? -1 : node;
          how[count] = way;
          under[count] = heads[all - least];
          heads[all - least] = count++;
        }
      }
    heads.fill(-1, 0, top - least + 1);
    const trip = goal < 0 ? null : this.legs(from, to, goal);
    cells[home] = MODULE;
    for (let t = first; t < ending; t++) cells[home + t + 1] = MODULE;
    return trip;
  }
  /** A new number for a search. Marks with other numbers are old. */
  begin() {
    if (this.later.size) this.later.clear();
    if (++this.round < 65536) return this.round;
    this.marks.fill(0);
    return (this.round = 1);
  }
  /** Write down the way that a search has found. */
  legs(from, to, goal) {
    const { nodes, steps, sides, late, step } = this,
      { cell, time, last, next, how } = nodes,
      legs = [];
    for (let node = goal; next[node] >= 0; node = next[node]) {
      const way = how[node],
        a = cell[node],
        b = cell[next[node]];
      let corner = PAUSE,
        hold = -1,
        other = -1;
      if (way < WRAP) {
        // Seen from its end, a slide goes along direction i with its carriers at side k.
        corner = -1;
        hold = a + sides[way];
        other = b + sides[way];
      } else if (way < STAY) {
        corner = b + sides[way - WRAP];
        hold = b + steps[(way - WRAP) >> 2];
      } else {
        // Of all neighbors that rest, the last one counts.
        const moment = this.slot(time[node]);
        for (const s of steps)
          if (this.cells[(a + s) * this.room + moment] === MODULE) hold = a + s;
      }
      legs.push({ t: time[node], from: a, to: b, corner, hold, other });
    }
    const start = tick(time[goal]),
      end = last[goal];
    return { from, to, legs, start, end, price: late * end + step * (end - start) };
  }
  /** Twice the room for nodes. */
  grow() {
    const old = this.nodes,
      nodes = (this.nodes = pool(2 * old.size));
    for (const key of /** @type {const} */ (['cell', 'time', 'last', 'next', 'how', 'under']))
      nodes[key].set(old[key]);
    return nodes;
  }
  widen(price) {
    const old = this.heads;
    this.heads = new Int32Array(2 * price + 2).fill(-1);
    this.heads.set(old);
    return this.heads;
  }
  /** After a trip was booked: forget the departures and arrivals that it may have changed. */
  forget({ from, to, legs }) {
    const { leaves, lands, brief, around, steps } = this;
    for (const c of brief) leaves[c] = UNKNOWN;
    brief.length = 0;
    for (const center of [from, to]) {
      for (const s of around) leaves[center + s] = UNKNOWN;
      lands[center] = UNKNOWN;
      for (const s of steps) lands[center + s] = UNKNOWN;
    }
    for (const { from: a, to: b, corner, hold, other } of legs) {
      lands[a] = lands[b] = UNKNOWN;
      if (corner >= 0) lands[corner] = UNKNOWN;
      leaves[hold] = UNKNOWN;
      if (other >= 0) leaves[other] = UNKNOWN;
    }
  }
  /** Make the table longer. The new ticks are copies of what rests at the end. */
  extend(end) {
    const { volume } = this.space;
    if (end >= this.room) {
      const { room } = this;
      this.room = Math.max(end + 1, 2 * room);
      for (const key of /** @type {const} */ (['cells', 'holds'])) {
        const old = this[key],
          next = (this[key] = new Uint8Array(this.room * volume));
        for (let c = 0; c < volume; c++)
          next.set(old.subarray(c * room, c * room + this.end + 1), c * this.room);
      }
      this.marks = new Uint16Array(this.room * volume);
      this.stretch();
    }
    if (end <= this.end) return;
    const { cells, room } = this;
    for (let at = 0; at < cells.length; at += room)
      if (cells[at]) cells.fill(cells[at], at + this.end + 1, at + end + 1);
    while (this.end < end) {
      this.end++;
      this.sums[this.end] ??= this.sums[this.end - 1].slice();
    }
  }
  /** Enter a trip. From now on every other trip has to respect it. */
  book(trip) {
    const { from, to, legs, start, end } = trip;
    this.extend(end);
    const { cells, holds, room } = this;
    for (let t = tick(start); t <= this.end; t++) {
      const slot = this.slot(t);
      cells[from * room + slot] = FREE;
      if (t >= tick(end)) cells[to * room + slot] = MODULE;
    }
    for (const { t, from: a, to: b, corner, hold, other } of legs)
      for (let k = t; k < t + (corner >= 0 ? 2 : 1); k++) {
        const slot = this.slot(k);
        cells[a * room + slot] = cells[b * room + slot] = BUSY;
        if (corner >= 0) cells[corner * room + slot] = BUSY;
        holds[hold * room + slot] = 1;
        if (other >= 0) holds[other * room + slot] = 1;
      }
    this.forget(trip);
    if (this.balance === undefined) return;
    const list = this.places(trip),
      [x, y] = this.space.spot(from);
    for (let t = start; t <= this.end; t++) {
      const at = list[Math.min(t, end) - start],
        [u, v] = this.space.spot(at),
        sum = (this.sums[t] ??= this.sums[t - 1].slice());
      sum[0] += u - x;
      sum[1] += v - y;
      if (t >= end) continue;
      const way = this.steps.indexOf(list[t + 1 - start] - at);
      if (way >= 0) (this.flows[t] ??= STILL.slice())[way]++;
    }
  }
  /** Cells of the module of a trip at every moment from its start to its end. */
  places({ from, legs, start, end }) {
    const list = Array(tick(end - start) + 1);
    let at = from;
    for (let t = start, k = 0; t <= end; t++) {
      // A leg shows at the moment at which it ends. A wrap passes its corner cell one tick earlier.
      while (k < legs.length && legs[k].t + (legs[k].corner >= 0 ? 2 : 1) <= t) at = legs[k++].to;
      list[t - start] =
        k < legs.length && legs[k].corner >= 0 && legs[k].t < t ? legs[k].corner : at;
    }
    return list;
  }
  /** First tick in which a trip would tip the structure over, or -1. */
  tips(trip) {
    if (this.balance === undefined) return -1;
    const { space, steps } = this,
      { from, to, start, end } = trip,
      home = space.spot(from),
      ground = space.size[0] * space.size[1],
      list = this.places(trip),
      last = Math.max(end, this.end);
    for (let t = start; t <= last; t++) {
      const slot = this.slot(t),
        feet = [];
      // The lowest layer of the box is the wall below the floor.
      for (let c = ground; c < 2 * ground; c++)
        if (this.cells[c * this.room + slot] === MODULE ? c !== from : c === to && t >= end)
          feet.push(space.spot(c));
      const [x, y] = this.sums[Math.min(t, this.end)],
        at = list[Math.min(t, end) - start],
        [u, v] = space.spot(at),
        flow = (this.flows[t] ?? STILL).slice(),
        way = t < end ? steps.indexOf(list[t + 1 - start] - at) : -1;
      if (way >= 0) flow[way]++;
      const inside = margin(footprint(feet), this.count, [x + u - home[0], y + v - home[1]], flow);
      if (!(inside > this.balance)) return t;
    }
    return -1;
  }
}

module.exports = { Timetable, PAUSE };
