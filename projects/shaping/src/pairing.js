/* Who goes where, if all pairs together shall cost as little as possible?
 *
 * Every source and every place gets a price. No pair costs less than its two prices together, and the best pairs cost
 * exactly that. There are many such prices. This program always returns the same ones: no place costs a positive
 * number, and none of them could be higher without breaking the rule. Such prices exist only once, whatever the way to
 * find them, and for equal costs the pairs may differ, but the prices do not.
 *
 * As with Kuhn and Munkres, one source after another looks for the cheapest chain of changes to a free place. In a
 * lattice very many chains cost the same. So the search looks at all places at the same distance together, as Jonker
 * and Volgenant do, and ends as soon as one of them is free. */
'use strict';

/**
 * @param {number} n
 * @param {ArrayLike<number> | ((i: number, j: number) => number)} cost a function, or a table with one row
 *   for every source
 * @returns {{ u: Float64Array, v: Float64Array, partner: Int32Array }} prices of the sources and of the places, and
 *   the place of every source
 */
function assign(n, cost) {
  const table =
      typeof cost === 'function'
        ? Float64Array.from({ length: n * n }, (_, k) => cost(Math.floor(k / n), k % n))
        : cost,
    v = new Float64Array(n),
    place = new Int32Array(n).fill(-1),
    owner = new Int32Array(n).fill(-1);
  search(n, table, v, place, owner);
  highest(n, table, v, place, owner);
  return { u: rows(n, table, v, place), v, partner: place };
}
/** What a source pays if the places have these prices and everybody has a place. */
const rows = (n, table, v, place) =>
  Float64Array.from(place, (j, i) => table[i * n + j] - v[j] + 0);

/** Every source gets a place. Those that have one already may have to change for it. */
function search(n, table, v, place, owner) {
  const far = new Float64Array(n),
    from = new Int32Array(n),
    /** All places: first those that are done, up to `low`, then those at the present distance, up to `high`. */
    line = Int32Array.from({ length: n }, (_, j) => j);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      far[j] = table[i * n + j] - v[j];
      from[j] = i;
    }
    let low = 0,
      high = 0,
      closer = 0,
      now = 0,
      end = -1;
    while (end < 0) {
      if (low === high) {
        // The next distance, and all places that have it
        closer = low;
        now = Infinity;
        for (let k = low; k < n; k++) {
          const j = line[k];
          if (far[j] > now) continue;
          if (far[j] < now) {
            now = far[j];
            high = low;
          }
          line[k] = line[high];
          line[high++] = j;
        }
        for (let k = low; k < high && end < 0; k++) if (owner[line[k]] < 0) end = line[k];
        if (end >= 0) break;
      }
      const j = line[low++],
        row = owner[j],
        at = row * n,
        base = now - table[at + j] + v[j];
      for (let k = high; k < n; k++) {
        const q = line[k],
          all = base + table[at + q] - v[q];
        if (all >= far[q]) continue;
        far[q] = all;
        from[q] = row;
        if (all > now) continue;
        if (owner[q] < 0) {
          end = q;
          break;
        }
        line[k] = line[high];
        line[high++] = q;
      }
    }
    for (let k = 0; k < closer; k++) v[line[k]] += far[line[k]] - now;
    for (let j = end, row = -1; row !== i; ) {
      row = from[j];
      const next = place[row];
      place[row] = j;
      owner[j] = row;
      j = next;
    }
  }
}

/**
 * Raise all prices of the places as far as possible, but to no more than zero. They limit each other: whoever owns a
 * place with a higher price pays less for itself, and then no other place may be so cheap for it that it would rather
 * go there. `change` is what has to be taken off every price at least. A negative number means that the price goes up.
 * Changes spread from owner to owner like ways on a map and only get smaller, so the largest one comes first, as in
 * the search for shortest ways.
 */
function highest(n, table, v, place, owner) {
  const u = rows(n, table, v, place),
    change = v.slice(),
    done = new Uint8Array(n);
  for (let round = 0; round < n; round++) {
    let j = -1;
    for (let q = 0; q < n; q++) if (!done[q] && (j < 0 || change[q] > change[j])) j = q;
    done[j] = 1;
    const at = owner[j] * n,
      base = change[j] + u[owner[j]];
    for (let q = 0; q < n; q++)
      if (!done[q]) change[q] = Math.max(change[q], base - table[at + q] + v[q]);
  }
  for (let j = 0; j < n; j++) v[j] = v[j] - change[j] + 0;
}

module.exports = { assign };
