/* What no plan can beat, and the best plans for tiny robots.
 *
 * limits() holds for robots of any size: every module has to get to some cell of the target, and it makes at
 * most one step per tick. fewestSteps() and fewestTicks() search all plans, so they only work
 * for a handful of modules. They follow RULES.md and share nothing with the planner except the lattice. */
'use strict';
const { FREE, MODULE, Space, moves, bounds } = require('../src/cubes'),
  { assign } = require('../src/planner');

const apart = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);

/** Smallest radius within which every source can have a target of its own. */
function widest(far) {
  const n = far.length,
    values = [...new Set(far.flat())].sort((a, b) => a - b),
    fits = (radius) => {
      const owner = Array(n).fill(-1);
      const place = (i, seen) => {
        for (let j = 0; j < n; j++) {
          if (far[i][j] > radius || seen[j]) continue;
          seen[j] = 1;
          if (owner[j] < 0 || place(owner[j], seen)) {
            owner[j] = i;
            return true;
          }
        }
        return false;
      };
      return far.every((_, i) => place(i, new Uint8Array(n)));
    };
  let low = 0,
    high = values.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (fits(values[middle])) high = middle;
    else low = middle + 1;
  }
  return values[low];
}
/** Lower bounds for the steps of all modules together and for the ticks. */
function limits(start, target) {
  const far = start.map((a) => target.map((b) => apart(a, b))),
    { partner } = assign(start.length, (i, j) => far[i][j]);
  return {
    leastSteps: far.reduce((sum, row, i) => sum + row[partner[i]], 0),
    leastTicks: widest(far),
  };
}

/** A box with room to spare, and the distance from each of its cells to each target cell. */
function room(start, target, spare) {
  const { low, high } = bounds([...start, ...target]),
    space = new Space(
      [
        ...start,
        low.map((x, k) => (k === 2 ? Math.max(0, x - spare) : x - spare)),
        high.map((x) => x + spare),
      ],
      { floor: true },
    ),
    goals = target.map((c) => space.at(c)),
    far = goals.map((g) => Uint8Array.from({ length: space.volume }, (_, c) => space.apart(c, g)));
  return { space, far, goals };
}
/** Whether some modules hang together. */
function whole(space, cells) {
  const rest = new Set(cells),
    stack = [cells[0]];
  rest.delete(cells[0]);
  while (stack.length) {
    const c = stack.pop();
    for (const s of space.steps) if (rest.delete(c + s)) stack.push(c + s);
  }
  return !rest.size;
}
/** Cheapest sum of distances from the modules to the targets, over all ways to pair them. */
function cheapest(far, cells) {
  const n = cells.length,
    best = new Int32Array(1 << n).fill(1e6);
  best[0] = 0;
  for (let used = 0; used < 1 << n; used++) {
    let i = 0;
    for (let bits = used; bits; bits &= bits - 1) i++;
    if (i === n) break;
    for (let j = 0; j < n; j++)
      if (!(used & (1 << j)))
        best[used | (1 << j)] = Math.min(best[used | (1 << j)], best[used] + far[j][cells[i]]);
  }
  return best[(1 << n) - 1];
}

/** Fewest steps of all plans that move one module at a time. */
function fewestSteps(start, target) {
  const least = limits(start, target).leastSteps;
  for (let spare = 2; ; spare += 2) {
    const { space, far, goals } = room(start, target, spare),
      key = (cells) => String.fromCharCode(...cells),
      sorted = (cells) => cells.toSorted((a, b) => a - b),
      end = key(sorted(goals)),
      first = sorted(start.map((c) => space.at(c))),
      cost = new Map([[key(first), 0]]),
      buckets = [],
      map = space.blank();
    (buckets[cheapest(far, first)] ??= []).push([first, 0]);
    for (let total = 0; total < buckets.length; total++)
      while (buckets[total]?.length) {
        const [cells, d] = buckets[total].pop(),
          name = key(cells);
        if (cost.get(name) < d) continue;
        if (name === end) {
          // A module that leaves the box has to come back. That costs more than this plan.
          if (d < least + 2 * (spare + 1)) return d;
          total = Infinity;
          break;
        }
        for (const c of cells) map[c] = MODULE;
        for (const c of cells) {
          const others = cells.filter((x) => x !== c);
          if (!whole(space, others)) continue;
          map[c] = FREE;
          moves(space, map, c, (to, corner) => {
            const next = sorted([...others, to]),
              price = d + (corner < 0 ? 1 : 2),
              id = key(next);
            if ((cost.get(id) ?? Infinity) <= price) return;
            cost.set(id, price);
            (buckets[price + cheapest(far, next)] ??= []).push([next, price]);
          });
          map[c] = MODULE;
        }
        for (const c of cells) map[c] = FREE;
      }
  }
}

/**
 * Fewest ticks of all plans, with any number of modules on the move. Tries one duration after the other. In
 * each tick it goes through all sets of modules that can rest, and through all moves of the others.
 * Returns null if there are too many positions to look at.
 */
function fewestTicks(start, target, most = 200000) {
  const { space, far } = room(start, target, 3),
    n = start.length,
    map = space.blank(),
    // A module is one number: its cell, or its corner cell, new cell and old cell in the middle of a wrap.
    { volume } = space,
    pack = (w, v, u) => ((w * volume + v) * volume + u) * 2 + 1,
    begin = start.map((c) => space.at(c) * 2);
  /** Ticks that are missing at least. */
  const missing = (modules) =>
    widest(
      modules.map((m) => {
        const v = m % 2 ? Math.floor((m - 1) / 2 / volume) % volume : m / 2;
        return far.map((f) => f[v] + (m % 2));
      }),
    );
  const options = (modules, resting) => {
    const rest = modules.map((m, i) => (resting & (1 << i) ? m / 2 : -1)),
      own = rest.filter((c) => c >= 0);
    if (!whole(space, own)) return null;
    for (const c of own) map[c] = MODULE;
    const lists = modules.map((m, i) => {
      if (rest[i] >= 0) return null;
      if (m % 2) {
        const all = (m - 1) / 2,
          u = all % volume,
          v = Math.floor(all / volume) % volume,
          w = Math.floor(all / volume / volume);
        // The module that carries the wrap has to rest, and nobody rests in the way.
        return map[u + v - w] === MODULE && !map[u] && !map[v] && !map[w]
          ? [{ next: v * 2, books: [u, v, w] }]
          : [];
      }
      const c = m / 2,
        list = [];
      if (map[c] !== FREE) return [];
      moves(space, map, c, (to, corner) =>
        list.push(
          corner < 0
            ? { next: to * 2, books: [c, to] }
            : { next: pack(corner, to, c), books: [c, corner, to] },
        ),
      );
      return list;
    });
    for (const c of own) map[c] = FREE;
    return lists;
  };
  for (let ticks = missing(begin); ; ticks++) {
    let layer = [begin],
      count = 1;
    for (let left = ticks; left > 0; left--) {
      const seen = new Set(),
        next = [];
      for (const modules of layer)
        for (let resting = 1; resting < (1 << n) - 1; resting++) {
          if (modules.some((m, i) => m % 2 && resting & (1 << i))) continue;
          const lists = options(modules, resting);
          if (!lists || lists.some((list) => list && !list.length)) continue;
          const taken = new Set(),
            after = modules.slice();
          const choose = (i) => {
            if (i === n) {
              const sorted = after.toSorted((a, b) => a - b),
                id = sorted.join();
              if (seen.has(id)) return;
              seen.add(id);
              if (missing(sorted) <= left - 1) next.push(sorted);
              return;
            }
            if (!lists[i]) {
              after[i] = modules[i];
              return choose(i + 1);
            }
            for (const { next: to, books } of lists[i]) {
              if (books.some((c) => taken.has(c))) continue;
              for (const c of books) taken.add(c);
              after[i] = to;
              choose(i + 1);
              for (const c of books) taken.delete(c);
            }
          };
          choose(0);
        }
      layer = next;
      count += seen.size;
      if (count > most) return null;
    }
    if (layer.length) return ticks;
  }
}

module.exports = { limits, fewestSteps, fewestTicks };
