'use strict';
/* What a resting swarm has to carry. Every module is a rigid cube of weight 1. Two neighbors are held together
 * by a coupling that gives a little, like a short square beam: along its axis, across it, when it is bent and
 * when it is twisted. The floor only pushes. This gives one set of linear equations with six unknowns for every
 * module, three for its shift and three for its turn, and the forces in all couplings follow from it.
 *
 * The floor is rough: a foot that presses on it does not slip. `grip` tells how rough it has to be for that. */

/** Stiffness of a coupling for a pull, a shift, a bend and a twist: a cube with side 1 of a material with
 * modulus 1 that gets thinner by 0.3 of what it gets longer. Only the ratios matter for the forces. */
const PULL = 1,
  SHIFT = (5 / 6) * (1 / 2.6),
  BEND = 1 / 12,
  TWIST = 0.1406 / 2.6,
  /** The floor is only half a module away from the center of a foot. */
  FLOOR = 2,
  /** Stress at the corners of a square face for one unit of bending. */
  EDGE = 6;
/** A cell as one number. Works for coordinates between -8192 and 8191, as far as the pages go. */
const keyOf = (x, y, z) => x + 8192 + 16384 * (y + 8192 + 16384 * (z + 8192));

/**
 * Cholesky factor of a symmetric matrix, stored row by row. Row i begins with column from[i], because everything before
 * it is zero and stays zero, and column 0 of it would be at place[i].
 */
function factor(a, n, from, place) {
  for (let j = 0; j < n; j++) {
    const row = place[j],
      begin = from[j];
    for (let i = begin; i <= j; i++) {
      const other = place[i];
      let sum = a[row + i];
      for (let k = Math.max(begin, from[i]); k < i; k++) sum -= a[row + k] * a[other + k];
      if (i < j) a[row + i] = sum / a[other + i];
      // Whatever nothing holds gets a weak spring, so that the numbers stay finite.
      else a[row + j] = Math.sqrt(Math.max(sum, 1e-9));
    }
  }
}
function solve(a, n, from, place, b) {
  for (let i = 0; i < n; i++) {
    const row = place[i];
    let sum = b[i];
    for (let k = from[i]; k < i; k++) sum -= a[row + k] * b[k];
    b[i] = sum / a[row + i];
  }
  for (let i = n - 1; i >= 0; i--) {
    const row = place[i],
      x = (b[i] /= a[row + i]);
    for (let k = from[i]; k < i; k++) b[k] -= a[row + k] * x;
  }
}
/** A small matrix with all of its columns. */
const NONE = new Int32Array(6),
  ROWS = Int32Array.from({ length: 6 }, (_, i) => 6 * i);

/** Corners of the smallest convex outline around points in the plane. */
function outline(points) {
  const list = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const chain = (all) => {
    const out = [];
    for (const p of all) {
      while (out.length > 1 && turn(out.at(-2), out.at(-1), p) <= 0) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...chain(list), ...chain(list.reverse())];
}
/** How far the center of mass is inside the outline of the feet. Below 0 the robot tips over. */
function balance(cells, weights, feet) {
  let x = 0,
    y = 0,
    all = 0;
  cells.forEach((c, i) => {
    x += c[0] * weights[i];
    y += c[1] * weights[i];
    all += weights[i];
  });
  // Without any weight nothing tips over.
  if (!all) return Infinity;
  x /= all;
  y /= all;
  const corners = outline(
    feet.flatMap((i) =>
      [
        [-0.5, -0.5],
        [-0.5, 0.5],
        [0.5, -0.5],
        [0.5, 0.5],
      ].map(([a, b]) => [cells[i][0] + a, cells[i][1] + b]),
    ),
  );
  return corners.reduce((least, [a, b], i) => {
    const [c, d] = corners[(i + 1) % corners.length];
    return Math.min(least, ((c - a) * (y - b) - (d - b) * (x - a)) / Math.hypot(c - a, d - b));
  }, Infinity);
}

/**
 * Groups of up to side × side × side modules that hang together. Each one moves as one block in the coarse step. They
 * are numbered from one end of the robot to the other, so that neighbors have close numbers.
 */
function blocks(cells, pairs, side) {
  const n = cells.length,
    group = new Int32Array(n).fill(-1),
    box = cells.map((c) => keyOf(...c.map((x) => Math.floor(x / side)))),
    near = Array.from({ length: n }, () => []);
  for (const [i, j] of pairs)
    if (box[i] === box[j]) {
      near[i].push(j);
      near[j].push(i);
    }
  let count = 0;
  for (let i = 0; i < n; i++) {
    if (group[i] >= 0) continue;
    const line = [i];
    group[i] = count;
    for (const a of line)
      for (const b of near[a])
        if (group[b] < 0) {
          group[b] = count;
          line.push(b);
        }
    count++;
  }
  const beside = Array.from({ length: count }, () => new Set());
  for (const [i, j] of pairs)
    if (group[i] !== group[j]) {
      beside[group[i]].add(group[j]);
      beside[group[j]].add(group[i]);
    }
  /** All groups in the order of their distance from this one. */
  const walk = (start) => {
    const line = new Set([start]);
    for (const g of line)
      for (const next of [...beside[g]].sort((a, b) => beside[a].size - beside[b].size))
        line.add(next);
    return [...line];
  };
  // The one that is farthest from the farthest one lies at an end.
  const line = walk(walk(walk(0).at(-1)).at(-1)),
    turn = new Int32Array(count);
  line.forEach((g, i) => (turn[g] = i));
  for (let i = 0; i < n; i++) group[i] = turn[group[i]];
  return { group, count };
}

/** One robot: modules that hang together. */
function robot(cells, weights) {
  const n = cells.length,
    index = new Map(cells.map(([x, y, z], i) => [keyOf(x, y, z), i])),
    /** Couplings: two modules and the axis from the first to the second. */
    pairs = [];
  cells.forEach(([x, y, z], i) => {
    for (const [a, j] of [
      index.get(keyOf(x + 1, y, z)),
      index.get(keyOf(x, y + 1, z)),
      index.get(keyOf(x, y, z + 1)),
    ].entries())
      if (j !== undefined) pairs.push([i, j, a]);
  });
  const ground = cells.reduce((low, c) => Math.min(low, c[2]), Infinity),
    feet = cells.flatMap((c, i) => (c[2] === ground ? [i] : [])),
    margin = balance(cells, weights, feet),
    /** A robot that tips over is held at its feet, otherwise it would not stay for any answer. */
    glued = margin < 1e-6,
    m = pairs.length,
    first = Int32Array.from(pairs, (p) => p[0]),
    second = Int32Array.from(pairs, (p) => p[1]),
    axis = Uint8Array.from(pairs, (p) => p[2]),
    /** Which corners of the feet press on the floor. */
    held = new Uint8Array(4 * feet.length).fill(1),
    /** Which feet cannot slip, because they press. */
    firm = new Uint8Array(feet.length).fill(1),
    size = 6 * n;

  /** out = K x: the forces that belong to these shifts and turns. */
  function apply(x, out) {
    out.fill(0);
    for (let e = 0; e < m; e++) {
      const i = 6 * first[e],
        j = 6 * second[e],
        a = axis[e],
        b = a === 2 ? 0 : a + 1,
        c = b === 2 ? 0 : b + 1,
        fa = PULL * (x[j + a] - x[i + a]),
        fb = SHIFT * (x[j + b] - x[i + b] - 0.5 * (x[i + 3 + c] + x[j + 3 + c])),
        fc = SHIFT * (x[j + c] - x[i + c] + 0.5 * (x[i + 3 + b] + x[j + 3 + b])),
        ta = TWIST * (x[j + 3 + a] - x[i + 3 + a]),
        tb = BEND * (x[j + 3 + b] - x[i + 3 + b]),
        tc = BEND * (x[j + 3 + c] - x[i + 3 + c]);
      out[i + a] -= fa;
      out[j + a] += fa;
      out[i + b] -= fb;
      out[j + b] += fb;
      out[i + c] -= fc;
      out[j + c] += fc;
      out[i + 3 + a] -= ta;
      out[j + 3 + a] += ta;
      out[i + 3 + b] += 0.5 * fc - tb;
      out[j + 3 + b] += 0.5 * fc + tb;
      out[i + 3 + c] -= 0.5 * fb + tc;
      out[j + 3 + c] += tc - 0.5 * fb;
    }
    for (let f = 0; f < feet.length; f++) {
      const i = 6 * feet[f];
      for (let k = 0; k < 4; k++) {
        if (!held[4 * f + k]) continue;
        const rx = k & 1 ? 0.5 : -0.5,
          ry = k & 2 ? 0.5 : -0.5,
          force = (FLOOR / 4) * (x[i + 2] + x[i + 3] * ry - x[i + 4] * rx);
        out[i + 2] += force;
        out[i + 3] += force * ry;
        out[i + 4] -= force * rx;
      }
      if (!firm[f]) continue;
      // Where a foot presses on the floor, it does not slip.
      const sx = 2 * SHIFT * (x[i] - 0.5 * x[i + 4]),
        sy = 2 * SHIFT * (x[i + 1] + 0.5 * x[i + 3]);
      out[i] += sx;
      out[i + 4] -= 0.5 * sx;
      out[i + 1] += sy;
      out[i + 3] += 0.5 * sy;
      out[i + 5] += 2 * TWIST * x[i + 5];
    }
  }

  /* A good guess for the answer makes the search short: every module for itself, and blocks of modules together. */
  const side = n <= 64 ? 2 : n <= 512 ? 3 : 4,
    { group, count } = blocks(cells, pairs, side),
    middle = new Float64Array(3 * count),
    many = new Float64Array(count);
  cells.forEach((c, i) => {
    many[group[i]]++;
    for (let k = 0; k < 3; k++) middle[3 * group[i] + k] += c[k];
  });
  for (let g = 0; g < count; g++) for (let k = 0; k < 3; k++) middle[3 * g + k] /= many[g];
  const arm = (i, k) => cells[i][k] - middle[3 * group[i] + k],
    wide = 6 * count;
  /** Adds the forces on the modules up to forces on their blocks. */
  function gather(r, out) {
    out.fill(0);
    for (let i = 0; i < n; i++) {
      const g = 6 * group[i],
        a = 6 * i,
        x = arm(i, 0),
        y = arm(i, 1),
        z = arm(i, 2);
      for (let k = 0; k < 6; k++) out[g + k] += r[a + k];
      out[g + 3] += y * r[a + 2] - z * r[a + 1];
      out[g + 4] += z * r[a] - x * r[a + 2];
      out[g + 5] += x * r[a + 1] - y * r[a];
    }
  }
  /** How the modules move if their blocks move like this. */
  function spread(v, out) {
    for (let i = 0; i < n; i++) {
      const g = 6 * group[i],
        a = 6 * i,
        x = arm(i, 0),
        y = arm(i, 1),
        z = arm(i, 2);
      out[a] += v[g] + v[g + 4] * z - v[g + 5] * y;
      out[a + 1] += v[g + 1] + v[g + 5] * x - v[g + 3] * z;
      out[a + 2] += v[g + 2] + v[g + 3] * y - v[g + 4] * x;
      for (let k = 3; k < 6; k++) out[a + k] += v[g + k];
    }
  }
  /** Which column of the matrix for the blocks is the first one in every row that is not zero? */
  const from = Int32Array.from({ length: wide }, (_, i) => i - (i % 6)),
    place = new Int32Array(wide);
  for (let e = 0; e < m; e++) {
    const [a, b] = [group[first[e]], group[second[e]]],
      low = 6 * Math.min(a, b),
      high = 6 * Math.max(a, b);
    for (let k = 0; k < 6; k++) from[high + k] = Math.min(from[high + k], low);
  }
  let room = 0;
  for (let i = 0; i < wide; i++) {
    place[i] = room - from[i];
    room += i + 1 - from[i];
  }
  const single = new Float64Array(36 * n),
    coarse = new Float64Array(room),
    part = new Float64Array(wide);
  /**
   * Builds both parts of the guess. Every coupling and every foot is a sum of springs, and a spring is a list of
   * numbers that tells how much it is stretched by every unknown.
   */
  function prepare() {
    single.fill(0);
    coarse.fill(0);
    /** @type {[number, number[]][]} */
    let ends = [];
    const spring = (k) => {
      for (const [i, w] of ends)
        for (let a = 0; a < 6; a++)
          if (w[a]) for (let b = 0; b < 6; b++) single[36 * i + 6 * a + b] += k * w[a] * w[b];
      // The same spring, seen from the blocks at its ends
      const all = ends.map(([i, w]) => {
        const [x, y, z] = [arm(i, 0), arm(i, 1), arm(i, 2)];
        return /** @type {[number, number[]]} */ ([
          6 * group[i],
          [
            w[0],
            w[1],
            w[2],
            w[3] + y * w[2] - z * w[1],
            w[4] + z * w[0] - x * w[2],
            w[5] + x * w[1] - y * w[0],
          ],
        ]);
      });
      if (all.length === 2 && all[0][0] === all[1][0]) return;
      for (const [p, v] of all)
        for (const [q, w] of all)
          for (let a = 0; a < 6; a++)
            if (v[a])
              for (let b = 0; b < 6 && q + b <= p + a; b++)
                coarse[place[p + a] + q + b] += k * v[a] * w[b];
    };
    const row = (list) => {
      const w = [0, 0, 0, 0, 0, 0];
      for (const [k, value] of list) w[k] = value;
      return w;
    };
    for (let e = 0; e < m; e++) {
      const i = first[e],
        j = second[e],
        a = axis[e],
        b = (a + 1) % 3,
        c = (a + 2) % 3;
      const both = (k, p, q) => {
        ends = [
          [i, row(p)],
          [j, row(q)],
        ];
        spring(k);
      };
      both(PULL, [[a, -1]], [[a, 1]]);
      both(
        SHIFT,
        [
          [b, -1],
          [3 + c, -0.5],
        ],
        [
          [b, 1],
          [3 + c, -0.5],
        ],
      );
      both(
        SHIFT,
        [
          [c, -1],
          [3 + b, 0.5],
        ],
        [
          [c, 1],
          [3 + b, 0.5],
        ],
      );
      both(TWIST, [[3 + a, -1]], [[3 + a, 1]]);
      both(BEND, [[3 + b, -1]], [[3 + b, 1]]);
      both(BEND, [[3 + c, -1]], [[3 + c, 1]]);
    }
    feet.forEach((i, f) => {
      const one = (k, list) => {
        ends = [[i, row(list)]];
        spring(k);
      };
      for (let k = 0; k < 4; k++)
        if (held[4 * f + k])
          one(FLOOR / 4, [
            [2, 1],
            [3, k & 2 ? 0.5 : -0.5],
            [4, k & 1 ? -0.5 : 0.5],
          ]);
      if (!firm[f]) return;
      one(2 * SHIFT, [
        [0, 1],
        [4, -0.5],
      ]);
      one(2 * SHIFT, [
        [1, 1],
        [3, 0.5],
      ]);
      one(2 * TWIST, [[5, 1]]);
    });
    for (let i = 0; i < n; i++) factor(single.subarray(36 * i, 36 * i + 36), 6, NONE, ROWS);
    factor(coarse, wide, from, place);
  }
  const six = new Float64Array(6);
  function guess(r, z) {
    z.set(r);
    for (let i = 0; i < n; i++) {
      six.set(z.subarray(6 * i, 6 * i + 6));
      solve(single.subarray(36 * i, 36 * i + 36), 6, NONE, ROWS, six);
      z.set(six, 6 * i);
    }
    gather(r, part);
    solve(coarse, wide, from, place, part);
    spread(part, z);
  }

  /* Conjugate gradients, until the forces are in balance everywhere */
  const x = new Float64Array(size),
    r = new Float64Array(size),
    z = new Float64Array(size),
    p = new Float64Array(size),
    q = new Float64Array(size),
    dot = (a, b) => {
      let sum = 0;
      for (let i = 0; i < size; i++) sum += a[i] * b[i];
      return sum;
    };
  let steps = 0,
    rest = 0;
  const total = Math.sqrt(weights.reduce((sum, w) => sum + w * w, 0));
  function balanceForces() {
    apply(x, r);
    for (let i = 0; i < size; i++) r[i] = -r[i];
    for (let i = 0; i < n; i++) r[6 * i + 2] -= weights[i];
    guess(r, z);
    p.set(z);
    let old = dot(r, z);
    for (let k = 0; k < 3000; k++) {
      rest = total ? Math.sqrt(dot(r, r)) / total : 0;
      if (!(rest >= 1e-8)) return;
      apply(p, q);
      const alpha = old / dot(p, q);
      for (let i = 0; i < size; i++) {
        x[i] += alpha * p[i];
        r[i] -= alpha * q[i];
      }
      guess(r, z);
      const next = dot(r, z),
        beta = next / old;
      old = next;
      for (let i = 0; i < size; i++) p[i] = z[i] + beta * p[i];
      steps++;
    }
  }
  const lift = (f, k, at = x) => {
    const i = 6 * feet[f];
    return at[i + 2] + at[i + 3] * (k & 2 ? 0.5 : -0.5) - at[i + 4] * (k & 1 ? 0.5 : -0.5);
  };
  /** Three corners that press and do not lie in a line are enough to stand on. */
  function stands() {
    const spots = feet.flatMap((i, f) =>
      [0, 1, 2, 3]
        .filter((k) => held[4 * f + k])
        .map((k) => [cells[i][0] + (k & 1), cells[i][1] + (k >> 1)]),
    );
    const [a] = spots,
      b = spots.find((s) => s[0] !== a[0] || s[1] !== a[1]);
    return (
      b !== undefined &&
      spots.some((s) => (b[0] - a[0]) * (s[1] - a[1]) !== (b[1] - a[1]) * (s[0] - a[0]))
    );
  }
  /**
   * How far to go from one state towards x. The energy of all springs together with the height of all weights is
   * lowest where everything is in balance. Its slope along the way only grows, so one looks for the place where
   * the slope is zero. A corner presses only as long as it is below the floor.
   */
  function reach(start) {
    const way = p;
    for (let i = 0; i < size; i++) way[i] = x[i] - start[i];
    const was = held.slice();
    held.fill(0);
    apply(start, q);
    let slope = dot(way, q);
    for (let i = 0; i < n; i++) slope += weights[i] * way[6 * i + 2];
    apply(way, q);
    const more = dot(way, q),
      corners = Array.from(held, (_, c) => [lift(c >> 2, c & 3, start), lift(c >> 2, c & 3, way)]),
      steep = (t) =>
        corners.reduce(
          (sum, [l, m]) => sum + (FLOOR / 4) * Math.min(l + t * m, 0) * m,
          slope + t * more,
        );
    held.set(was);
    if (steep(1) <= 0) return 1;
    let low = 0,
      high = 1;
    for (let k = 0; k < 50; k++) {
      const t = (low + high) / 2;
      if (steep(t) < 0) low = t;
      else high = t;
    }
    return high;
  }
  const start = new Float64Array(size),
    /**
     * How often a foot has got its hold back. A few robots have a foot that is lifted if it holds on to the floor, and
     * pressed down again if it does not. So little weight rests on such a foot that no real floor would hold it. It slips.
     */
    again = new Uint8Array(feet.length);
  let rounds = 0,
    done = glued;
  for (; rounds < 100; rounds++) {
    // Without three corners there is no answer. Then all of them show the way.
    if (!stands()) held.fill(1);
    start.set(x);
    prepare();
    balanceForces();
    if (glued) break;
    // A corner that would pull at the floor lets go, and one that would sink into it presses again.
    let same = true;
    for (let c = 0; c < held.length && same; c++)
      same = +(lift(c >> 2, c & 3) < (held[c] ? 1e-9 : -1e-9)) === held[c];
    if (!same) {
      // Whoever lets all of them change at once may go round in circles. So go only as far as it helps.
      const t = reach(start);
      for (let i = 0; i < size; i++) x[i] = start[i] + t * (x[i] - start[i]);
      for (let c = 0; c < held.length; c++) held[c] = +(lift(c >> 2, c & 3) < 0);
      continue;
    }
    // A foot in the air cannot hold on to the floor, and one that presses does not slip.
    for (let f = 0; f < feet.length; f++) {
      const on = +(held[4 * f] || held[4 * f + 1] || held[4 * f + 2] || held[4 * f + 3]);
      if (on === firm[f] || (on && again[f]++ > 2)) continue;
      firm[f] = on;
      same = false;
    }
    if (same) {
      done = true;
      break;
    }
    if (!firm.includes(1)) firm.fill(1);
  }
  if (!done) {
    // The last step has only gone a part of the way, so the forces are not in balance yet.
    prepare();
    balanceForces();
  }

  /* What every face carries */
  const stress = new Float64Array(n),
    joints = [];
  let pull = 0,
    push = 0,
    bend = 0,
    shear = 0,
    twist = 0,
    floor = 0,
    grip = 0,
    /** Feet that slip, and the most that presses on one of them. */
    slips = 0,
    loose = 0;
  const note = (i, force, turn) => {
    const edge = Math.abs(force) + EDGE * turn;
    if (edge > stress[i]) stress[i] = edge;
  };
  for (let e = 0; e < m; e++) {
    const i = 6 * first[e],
      j = 6 * second[e],
      a = axis[e],
      b = (a + 1) % 3,
      c = (a + 2) % 3,
      force = PULL * (x[j + a] - x[i + a]),
      across = Math.hypot(
        SHIFT * (x[j + b] - x[i + b] - 0.5 * (x[i + 3 + c] + x[j + 3 + c])),
        SHIFT * (x[j + c] - x[i + c] + 0.5 * (x[i + 3 + b] + x[j + 3 + b])),
      ),
      one = BEND * Math.abs(x[j + 3 + b] - x[i + 3 + b]),
      other = BEND * Math.abs(x[j + 3 + c] - x[i + 3 + c]),
      turn = one + other;
    note(first[e], force, turn);
    note(second[e], force, turn);
    /* A magnet in the middle pulls with F, and the faces press on each other with F - force somewhere inside the square.
     * This place cannot be farther than half a module from the middle in either direction, so F - force has to be at
     * least twice the larger one of the two bends. */
    const need = Math.max(0, force + 2 * Math.max(one, other));
    joints.push({ i: first[e], j: second[e], force, across, turn, need });
    pull = Math.max(pull, need);
    push = Math.max(push, -force);
    bend = Math.max(bend, turn);
    shear = Math.max(shear, across);
    twist = Math.max(twist, TWIST * Math.abs(x[j + 3 + a] - x[i + 3 + a]));
  }
  feet.forEach((i, f) => {
    let force = 0,
      mx = 0,
      my = 0;
    for (let k = 0; k < 4; k++) {
      if (!held[4 * f + k]) continue;
      const up = (-FLOOR / 4) * lift(f, k);
      force += up;
      mx += up * (k & 2 ? 0.5 : -0.5);
      my += up * (k & 1 ? 0.5 : -0.5);
    }
    floor += force;
    note(i, force, Math.abs(mx) + Math.abs(my));
    push = Math.max(push, force);
    if (!firm[f]) {
      if (force > 0) slips++;
      loose = Math.max(loose, force);
      return;
    }
    // How rough does the floor have to be? Only feet that carry at least one module count.
    const side =
      2 * SHIFT * Math.hypot(x[6 * i] - 0.5 * x[6 * i + 4], x[6 * i + 1] + 0.5 * x[6 * i + 3]);
    if (force >= 1) grip = Math.max(grip, side / force);
  });
  return {
    stress,
    joints,
    pull,
    push,
    bend,
    shear,
    twist,
    floor,
    grip,
    slips,
    loose,
    glued,
    margin,
    steps,
    rounds,
    rest,
  };
}

/**
 * The load on every module of one or more robots that stand on the floor.
 * @param {number[][]} cells
 * @param {ArrayLike<number> | null} [weights] of the modules, 1 by default. A module may carry others that move
 * @returns {{ stress: Float64Array, most: number, pull: number, push: number, bend: number, shear: number,
 *   twist: number, robots: any[] }}
 *   stress: the largest stress at a corner of any face, in weights of one module for each face.
 *   pull: how strongly the couplings must hold at least, if something else keeps the faces from sliding. push: the
 *   largest force that squeezes one face. bend: the largest sum of the two bends in one face. shear and twist: the
 *   largest force across a face, and the largest torque around its middle
 */
function loads(cells, weights = null) {
  const index = new Map(cells.map(([x, y, z], i) => [keyOf(x, y, z), i])),
    seen = new Uint8Array(cells.length),
    stress = new Float64Array(cells.length),
    robots = [];
  for (let i = 0; i < cells.length; i++) {
    if (seen[i]) continue;
    const list = [i];
    seen[i] = 1;
    for (const a of list) {
      const [x, y, z] = cells[a];
      for (const j of [
        index.get(keyOf(x + 1, y, z)),
        index.get(keyOf(x - 1, y, z)),
        index.get(keyOf(x, y + 1, z)),
        index.get(keyOf(x, y - 1, z)),
        index.get(keyOf(x, y, z + 1)),
        index.get(keyOf(x, y, z - 1)),
      ])
        if (j !== undefined && !seen[j]) {
          seen[j] = 1;
          list.push(j);
        }
    }
    const answer = robot(
      list.map((a) => cells[a]),
      list.map((a) => weights?.[a] ?? 1),
    );
    list.forEach((a, k) => (stress[a] = answer.stress[k]));
    robots.push({ ...answer, ids: list });
  }
  const most = (name) => robots.reduce((max, r) => Math.max(max, r[name]), 0);
  return {
    stress,
    most: stress.reduce((max, x) => Math.max(max, x), 0),
    pull: most('pull'),
    push: most('push'),
    bend: most('bend'),
    shear: most('shear'),
    twist: most('twist'),
    robots,
  };
}

const AROUND = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];
/**
 * How many weights every resting module holds while others move. One that slides hangs on the modules beside it. One that
 * is just going around an edge touches nobody with a face. It hangs on its pivot, which touches both its corner cell
 * with an edge and the next cell with a face.
 * @param {number[][]} cells the modules that rest
 * @param {{ at: number[], to: number[] }[]} moving where the others are, and where they go in this tick
 */
function carry(cells, moving) {
  const index = new Map(cells.map(([x, y, z], i) => [keyOf(x, y, z), i])),
    weights = new Float64Array(cells.length).fill(1),
    beside = (/** @type {number[]} */ [x, y, z]) =>
      AROUND.flatMap(([a, b, c]) => index.get(keyOf(x + a, y + b, z + c)) ?? []),
    far = (i, at) => cells[i].reduce((sum, v, k) => sum + (v - at[k]) ** 2, 0);
  for (const { at, to } of moving) {
    let near = beside(at);
    // The square of the distance across an edge is 2.
    if (!near.length) near = beside(to).filter((i) => far(i, at) === 2);
    // Nobody is there, so the closest one gets the weight.
    if (!near.length && cells.length)
      near = [cells.reduce((best, _, i) => (far(i, at) < far(best, at) ? i : best), 0)];
    for (const i of near) weights[i] += 1 / near.length;
  }
  return weights;
}

module.exports = { loads, carry, PULL, SHIFT, BEND, TWIST, FLOOR, EDGE };
