/* Who is where in every tick, when many modules move at once.
 *
 * The table keeps one layer per tick: the modules that rest, the cells that movers have booked, and
 * the resting modules that carry a mover. After the last layer everything rests for good.
 *
 * Trips are added one after another. Each of them may start long before the ones added earlier
 * have ended, as long as it disturbs none of them. If nothing better is found it starts when all
 * others are done, and then the way is the same as in a plan that moves one module at a time. That
 * is why a trip that works one by one always finds a place in the table. */
'use strict';
const { FREE, MODULE, Links, footprint, margin, tick } = require('./cubes');

/** How a leg of a trip begins if it is neither a slide (-1) nor a wrap (its corner cell). */
const PAUSE = -2,
  HOME = -3,
  /** Steps of a search that has something good already. Longer ones hardly ever pay off. */
  patience = 300;

class Timetable {
  /**
   * @param {import('./cubes').Space} space
   * @param {Uint8Array} map modules that rest at the beginning
   * @param {{ late?: number, step?: number, balance?: number }} [options] price of a tick and of a
   *   step, both whole numbers, and the least margin if the structure has to keep its balance
   */
  constructor(space, map, { late = 4, step = 1, balance } = {}) {
    this.space = space;
    this.late = late;
    this.step = step;
    this.balance = balance;
    this.links = new Links(space);
    this.none = new Uint8Array(space.volume);
    this.layers = [];
    this.final = this.fresh(map);
    this.seen = [];
    this.round = 0;
    /** Sum of all positions at every moment, to find the center of mass. */
    this.sums = [this.total(map)];
    this.count = map.reduce((n, x) => n + (x === MODULE ? 1 : 0), 0);
  }
  fresh(map) {
    return { rest: map.slice(), busy: this.none, holds: this.none, loose: null };
  }
  total(map) {
    let x = 0,
      y = 0;
    for (let c = 0; c < map.length; c++)
      if (map[c] === MODULE) {
        const cell = this.space.cell(c);
        x += cell[0];
        y += cell[1];
      }
    return [x, y];
  }
  /** Number of ticks in which something moves. */
  get end() {
    return this.layers.length;
  }
  layer(t) {
    return this.layers[tick(t)] ?? this.final;
  }
  /** Which resting modules of a layer could leave without splitting the others. */
  loose(layer) {
    if (!layer.loose) {
      const { links } = this,
        flags = (layer.loose = new Uint8Array(this.space.volume));
      links.trace(layer.rest, layer.rest.indexOf(MODULE));
      for (let c = 0; c < flags.length; c++) if (links.order[c] && !links.hangs[c]) flags[c] = 1;
    }
    return layer.loose;
  }
  /**
   * Fast local sufficient test: if all 6-neighbors of `from` in `rest` are mutually 6-connected
   * inside the 3x3x3 cube around `from` (without using `from`), removing `from` cannot split `rest`.
   */
  localLoose(rest, from) {
    const [w, d] = this.space.size,
      layer = w * d,
      { steps } = this.space;
    // Bitmask of the 27 cells in the 3x3x3 neighborhood (bit 13 is `from`).
    let mask = 0,
      near = 0,
      seed = -1;
    for (let dz = -1, bit = 0; dz <= 1; dz++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++, bit++)
          if (bit !== 13 && rest[from + dx + w * dy + layer * dz] === MODULE) mask |= 1 << bit;
    for (let i = 0; i < 6; i++) {
      if (rest[from + steps[i]] === MODULE) {
        const bit = [14, 12, 16, 10, 22, 4][i];
        near |= 1 << bit;
        seed = bit;
      }
    }
    if (!near || (near & (near - 1)) === 0) return true;
    // Flood-fill 6-connected bits within the 3x3x3 cube.
    let seen = 1 << seed;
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
    let t = this.end;
    for (; t > 0; t--) {
      const layer = this.layers[t - 1];
      if (
        layer.rest[from] !== MODULE ||
        layer.holds[from] ||
        (!this.localLoose(layer.rest, from) && !this.loose(layer)[from])
      )
        break;
    }
    return t;
  }
  /** First moment from which a module can stay in a cell for good, or -1 if it never can. */
  arrival(to, from) {
    const fits = ({ rest, busy }) =>
      rest[to] === FREE &&
      !busy[to] &&
      this.space.steps.some((s) => rest[to + s] === MODULE && to + s !== from);
    if (!fits(this.final)) return -1;
    let t = this.end;
    while (t > 0 && fits(this.layers[t - 1])) t--;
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
    const { space, late, step, seen } = this,
      { steps, sides, volume } = space,
      first = Math.max(tick(after), this.departure(from)),
      settled = this.arrival(to, from),
      // One by one everything is over by then.
      horizon = Math.max(first, this.end) + 2 * volume,
      round = ++this.round,
      // Nodes of the search: cell, moment, arrival, the node after it and how one gets there.
      nodes = { cell: [], time: [], last: [], next: [], corner: [], hold: [], other: [] },
      buckets = [];
    let found = -1,
      effort = limit < Infinity ? patience : Infinity;
    if (settled < 0 || far[to] === Infinity) return null;
    const push = (cell, time, last, next, corner, hold, other) => {
        const price = late * last + step * (last - time + far[cell]);
        if (!(price < limit) || time - far[cell] < first || seen[time]?.[cell] === round) return;
        (buckets[price] ??= []).push(nodes.cell.length);
        nodes.cell.push(cell);
        nodes.time.push(tick(time));
        nodes.last.push(last);
        nodes.next.push(next);
        nodes.corner.push(corner);
        nodes.hold.push(hold);
        nodes.other.push(other);
      },
      arrive = (t) => t <= horizon && push(to, t, t, -1, HOME, -1, -1),
      soonest = Math.max(settled, first + far[to]);
    // Its old cell is free for the module itself.
    for (let t = first; t < this.end; t++) this.layers[t].rest[from] = FREE;
    this.final.rest[from] = FREE;
    arrive(soonest);
    for (let price = late * soonest; price < buckets.length && found === -1; price++) {
      const bucket = buckets[price];
      while (bucket?.length) {
        // The youngest of equally good nodes is the closest to the start.
        const node = bucket.pop(),
          c = nodes.cell[node],
          t = nodes.time[node],
          last = nodes.last[node];
        if (t === last) arrive(t + 1);
        const marks = (seen[t] ??= new Int32Array(volume));
        if (marks[c] === round) continue;
        marks[c] = round;
        if (c === from || !effort--) {
          found = c === from ? node : -2;
          break;
        }
        if (t <= first) continue;
        const { rest, busy } = this.layers[t - 1] ?? this.final,
          before = t - 2 < first ? null : (this.layers[t - 2] ?? this.final);
        if (rest[c] !== FREE || busy[c]) continue;
        const turns = before && before.rest[c] === FREE && !before.busy[c];
        let hold = -1;
        for (let i = 0; i < 6; i++) {
          const near = c + steps[i];
          if (rest[near] === FREE) {
            if (busy[near]) continue;
            for (const b of sides[i])
              if (rest[c + b] === MODULE && rest[near + b] === MODULE) {
                push(near, t - 1, last, node, -1, near + b, c + b);
                break;
              }
          } else if (rest[near] === MODULE) {
            hold = near;
            if (!turns || before.rest[near] !== MODULE) continue;
            for (const b of sides[i]) {
              const w = c + b,
                u = near + b;
              if (
                rest[w] === FREE &&
                rest[u] === FREE &&
                before.rest[w] === FREE &&
                before.rest[u] === FREE &&
                !(busy[w] || busy[u] || before.busy[w] || before.busy[u])
              )
                push(u, t - 2, last, node, w, near, -1);
            }
          }
        }
        if (hold >= 0) push(c, t - 1, last, node, PAUSE, hold, -1);
      }
    }
    for (let t = first; t < this.end; t++) this.layers[t].rest[from] = MODULE;
    this.final.rest[from] = MODULE;
    if (found < 0) return null;
    const legs = [];
    for (let node = found, next; (next = nodes.next[node]) >= 0; node = next)
      legs.push({
        t: nodes.time[node],
        from: nodes.cell[node],
        to: nodes.cell[next],
        corner: nodes.corner[node],
        hold: nodes.hold[node],
        other: nodes.other[node],
      });
    const start = nodes.time[found],
      end = nodes.last[found];
    return { from, to, legs, start, end, price: late * end + step * (end - start) };
  }
  /** Enter a trip. From now on every other trip has to respect it. */
  book(trip) {
    const { from, to, legs, start, end } = trip,
      moment = (t) => (this.sums[t] ??= this.sums[t - 1].slice());
    while (this.end < end) {
      this.layers.push({
        rest: this.final.rest.slice(),
        busy: new Uint8Array(this.space.volume),
        holds: new Uint8Array(this.space.volume),
        loose: null,
      });
      moment(this.end);
    }
    for (let t = tick(start); t <= this.end; t++) {
      const layer = this.layer(t);
      layer.rest[from] = FREE;
      if (t >= tick(end)) layer.rest[to] = MODULE;
      layer.loose = null;
    }
    for (const { t, from: a, to: b, corner, hold, other } of legs)
      for (let k = t; k < t + (corner >= 0 ? 2 : 1); k++) {
        const { busy, holds } = this.layer(k);
        busy[a] = busy[b] = 1;
        if (corner >= 0) busy[corner] = 1;
        holds[hold] = 1;
        if (other >= 0) holds[other] = 1;
      }
    const home = this.space.cell(from);
    for (const [t, cell] of this.places(trip)) {
      const [x, y] = this.space.cell(cell);
      moment(t)[0] += x - home[0];
      this.sums[t][1] += y - home[1];
    }
  }
  /**
   * Cells of the module of a trip at every moment from its start to the end of the table.
   * @returns {Generator<[number, number]>}
   */
  *places({ from, to, legs, start, end }) {
    const at = new Map([[tick(start), from]]);
    for (const { t, to: b, corner } of legs) {
      if (corner >= 0) at.set(tick(t + 1), corner);
      at.set(tick(t + (corner >= 0 ? 2 : 1)), b);
    }
    for (let t = start; t <= Math.max(end, this.end); t++) yield [t, at.get(t) ?? to];
  }
  /** First tick in which a trip would tip the structure over, or -1. */
  tips(trip) {
    if (this.balance === undefined) return -1;
    const { space } = this,
      home = space.cell(trip.from),
      ground = space.size[0] * space.size[1],
      spots = new Map(this.places(trip)),
      last = Math.max(trip.end, this.end);
    for (let t = trip.start; t <= last; t++) {
      const { rest } = this.layer(t),
        feet = [];
      // The lowest layer of the box is the wall below the floor.
      for (let c = ground; c < 2 * ground; c++)
        if (rest[c] === MODULE ? c !== trip.from : c === trip.to && t >= trip.end)
          feet.push(space.cell(c));
      const hull = footprint(feet);
      for (const moment of [t, t + 1]) {
        const [x, y] = this.sums[Math.min(moment, this.end)],
          [u, v] = space.cell(spots.get(Math.min(moment, last)));
        const center = [(x + u - home[0]) / this.count, (y + v - home[1]) / this.count];
        if (!(margin(hull, center) > this.balance)) return t;
      }
    }
    return -1;
  }
}

module.exports = { Timetable, PAUSE };
