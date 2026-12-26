/* Where every module is at any moment of a plan. At whole ticks a module is exactly in its
 * cell. In between it keeps its speed on a straight way, slows down at a corner and only stands
 * still where a trip begins or ends. */

/** Speed at a corner, compared with a straight way. */
const turning = 0.45,
  /** Ticks in which a module starts to glow, and in which it cools down again. */
  rise = 0.6,
  fall = 1.4,
  /** A module that waits on its way for no more than so many ticks keeps some of its glow. */
  patience = 24,
  glimmer = 0.32,
  /** Ticks for which the couplings flash when a trip begins or ends. */
  spark = 1;
export const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** How bright the couplings flash after a share of that time: up at once, then slowly down. */
export const flashing = (u) => smooth(u / 0.15) * (1 - smooth((u - 0.15) / 0.85));
/** One cell in one tick, with the given speeds at both ends. */
const cell = (u, a, b) => u * (a + u * (3 - 2 * a - b + u * (a + b - 2)));
/** How far a module is after u ticks on a straight way of d cells. */
function along({ d, enter, leave }, u) {
  if (u >= d) return d;
  if (d === 1) return cell(u, enter, leave);
  if (u < 1) return cell(u, enter, 1);
  return u > d - 1 ? d - 1 + cell(u - d + 1, 1, leave) : u;
}

/**
 * A straight way: d cells in d ticks from tick t on. The trip that it belongs to lasts from
 * tick a to tick b, first is the number of its first way, and it stays warm if another trip follows soon.
 * @typedef {{ t: number, d: number, from: number[], way: number[], enter: number, leave: number,
 *   a: number, b: number, first: number, warm: boolean }} Way
 */

/** Prepare a plan for playing. Works for unfinished plans too. */
export function trace(plan) {
  const n = plan.start.length,
    /** @type {Way[][]} */
    ways = plan.start.map(() => []),
    /** How many modules move in every tick. */
    busy = new Uint16Array(plan.ticks);
  const add = (id, t, from, to) => {
    const list = ways[id],
      way = to.map((x, k) => x - from[k]),
      last = list.at(-1);
    busy[t]++;
    const joined = last && last.t + last.d === t;
    if (joined && last.way.every((x, k) => x === way[k])) {
      last.d++;
      return;
    }
    const turn = joined ? last.way.reduce((sum, x, k) => sum + x * way[k], 0) : -1,
      speed = turn === 0 ? turning : 0;
    if (joined) last.leave = speed;
    list.push({ t, d: 1, from, way, enter: speed, leave: 0, a: 0, b: 0, first: 0, warm: false });
  };
  for (const { id, t, from, to, via } of plan.moves) {
    if (via) {
      add(id, t, from, via);
      add(id, t + 1, via, to);
    } else add(id, t, from, to);
  }
  for (const list of ways)
    for (let i = 0; i < list.length; ) {
      let j = i;
      while (j + 1 < list.length && list[j].t + list[j].d === list[j + 1].t) j++;
      const a = list[i].t,
        b = list[j].t + list[j].d,
        warm = j + 1 < list.length && list[j + 1].t - b <= patience;
      for (let k = i; k <= j; k++) Object.assign(list[k], { a, b, first: i, warm });
      i = j + 1;
    }

  /** The last way that began at or before a moment, or -1. */
  function find(list, time) {
    let low = 0,
      high = list.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (list[middle].t <= time) low = middle + 1;
      else high = middle;
    }
    return low - 1;
  }
  /** Glow of a module that rests after a trip. */
  const afterglow = ({ b, warm }, time, pace) =>
    Math.max(warm ? glimmer : 0, 1 - smooth((time - b) / (fall * pace)));
  /** What a module does at a moment. The result is reused, so read it before the next call. */
  const state = {
    x: 0,
    y: 0,
    z: 0,
    moving: false,
    /** It still has to move, now or later. */
    ahead: false,
    /** From 0, cold, to 1. */
    heat: 0,
    /** The same for the couplings, which flash when they let go and when they close. */
    flash: 0,
  };
  /**
   * @param {number} id
   * @param {number} time in ticks
   * @param {number} [pace] cools slower if several ticks pass in every picture
   */
  function look(id, time, pace = 1) {
    const list = ways[id],
      i = find(list, time);
    state.heat = state.flash = 0;
    if (i < 0) {
      [state.x, state.y, state.z] = plan.start[id];
      state.moving = false;
      state.ahead = list.length > 0;
      return state;
    }
    const way = list[i],
      u = time - way.t,
      s = along(way, u);
    state.x = way.from[0] + way.way[0] * s;
    state.y = way.from[1] + way.way[1] * s;
    state.z = way.from[2] + way.way[2] * s;
    state.moving = u < way.d;
    state.ahead = state.moving || i + 1 < list.length;
    if (time < way.b) {
      const left = way.first ? afterglow(list[way.first - 1], time, pace) : 0;
      state.heat = left + (1 - left) * smooth((time - way.a) / (rise * pace));
    } else state.heat = afterglow(way, time, pace);
    state.flash = flashing((time - (time < way.b ? way.a : way.b)) / (spark * pace));
    return state;
  }
  /**
   * The last part of the path of a module, newest piece first. Every piece comes with the
   * ages of both ends, from 0 (now) to 1 (length ticks ago).
   * @param {(from: number[], to: number[], old: number, young: number) => void} draw
   */
  function tail(id, time, length, draw, most = 24) {
    const list = ways[id];
    for (let i = find(list, time); i >= 0 && most--; i--) {
      const way = list[i],
        end = Math.min(time, way.t + way.d),
        start = Math.max(time - length, way.t);
      if (end <= time - length) return;
      const at = (when) => {
        const s = along(way, when - way.t);
        return way.from.map((x, k) => x + way.way[k] * s);
      };
      draw(at(start), at(end), (time - start) / length, (time - end) / length);
    }
  }
  return {
    n,
    plan,
    ways,
    busy,
    look,
    tail,
    /** Every corner of the way of a module, from its first cell to its last one. */
    path: (id) => [
      plan.start[id],
      ...ways[id].map(({ from, way, d }) => from.map((x, k) => x + way[k] * d)),
    ],
  };
}
/** Ticks after which nothing glows any more and every trail has faded. */
export const cooling = 1.8;
