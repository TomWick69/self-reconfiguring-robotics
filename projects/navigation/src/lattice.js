/* Space-filling modules of equal volume and the edge pivots that keep them on
 * their lattice. Nothing here is tabulated by hand. Faces, neighbors, pivot
 * angles and swept cells all come from the vertex lists.
 *
 * World axes: x is the direction of travel, y is sideways and z is up. One
 * length unit is the edge of a cube with the volume of one module. */
'use strict';
const TAU = 2 * Math.PI,
  EPS = 1e-6,
  r3 = Math.sqrt(3);
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  norm = (a) => Math.hypot(a[0], a[1], a[2]),
  unit = (a) => scale(a, 1 / norm(a)),
  same = (a, b, eps = EPS) =>
    Math.abs(a[0] - b[0]) < eps && Math.abs(a[1] - b[1]) < eps && Math.abs(a[2] - b[2]) < eps;
/** Rotate v about the line through p along the unit vector d. */
function turn(v, p, d, angle) {
  const w = sub(v, p),
    c = Math.cos(angle),
    s = Math.sin(angle),
    k = dot(w, d) * (1 - c),
    x = cross(d, w);
  return [
    p[0] + w[0] * c + x[0] * s + d[0] * k,
    p[1] + w[1] * c + x[1] * s + d[1] * k,
    p[2] + w[2] * c + x[2] * s + d[2] * k,
  ];
}
const parallel = (list, v) => list.some((u) => Math.abs(Math.abs(dot(u, v)) - 1) < EPS);
/** Faces, edges and separating axes of a small convex solid centered on its centroid. */
function solid(points) {
  const faces = [];
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++)
      for (let k = j + 1; k < points.length; k++) {
        let n = cross(sub(points[j], points[i]), sub(points[k], points[i]));
        if (norm(n) < EPS) continue;
        n = unit(n);
        let offset = dot(n, points[i]);
        if (offset < 0) {
          n = scale(n, -1);
          offset = -offset;
        }
        if (points.some((p) => dot(n, p) > offset + EPS) || faces.some((f) => same(f.normal, n)))
          continue;
        const loop = points.flatMap((p, id) => (Math.abs(dot(n, p) - offset) < EPS ? [id] : []));
        const middle = scale(
            loop.reduce((a, id) => add(a, points[id]), [0, 0, 0]),
            1 / loop.length,
          ),
          u = unit(sub(points[loop[0]], middle)),
          v = cross(n, u),
          bearing = (id) => {
            const w = sub(points[id], middle);
            return Math.atan2(dot(w, v), dot(w, u));
          };
        loop.sort((a, b) => bearing(a) - bearing(b));
        faces.push({ normal: n, offset, loop });
      }
  const edges = [],
    directions = [],
    normals = [];
  for (const face of faces) {
    if (!parallel(normals, face.normal)) normals.push(face.normal);
    face.loop.forEach((a, i) => {
      const b = face.loop[(i + 1) % face.loop.length];
      if (a < b) {
        edges.push([a, b]);
        const d = unit(sub(points[b], points[a]));
        if (!parallel(directions, d)) directions.push(d);
      }
    });
  }
  let volume = 0;
  for (const { loop, normal, offset } of faces) {
    let area = 0;
    for (let i = 1; i + 1 < loop.length; i++)
      area +=
        dot(
          cross(sub(points[loop[i]], points[loop[0]]), sub(points[loop[i + 1]], points[loop[0]])),
          normal,
        ) / 2;
    volume += (area * offset) / 3;
  }
  return {
    points,
    faces,
    edges,
    normals,
    directions,
    volume,
    inner: Math.min(...faces.map((f) => f.offset)),
    outer: Math.max(...points.map(norm)),
  };
}
const span = (points, axis) => {
  let low = Infinity,
    high = -Infinity;
  for (const p of points) {
    const x = p[0] * axis[0] + p[1] * axis[1] + p[2] * axis[2];
    if (x < low) low = x;
    if (x > high) high = x;
  }
  return [low, high];
};
/** Depth of overlap of two convex solids. Zero or less means they are apart or only touching. */
function overlap(a, b, stop = 0) {
  let depth = Infinity;
  const test = (axis) => {
    const [p, q] = span(a.points, axis),
      [s, t] = span(b.points, axis);
    depth = Math.min(depth, q - s, t - p);
    return depth <= stop;
  };
  for (const n of a.normals) if (test(n)) return depth;
  for (const n of b.normals) if (test(n)) return depth;
  for (const u of a.directions)
    for (const v of b.directions) {
      const n = cross(u, v),
        length = norm(n);
      if (length > 1e-4 && test(scale(n, 1 / length))) return depth;
    }
  return depth;
}
/** A solid carried by a rigid motion. Axes need only the linear part. */
function carry(body, center, spin) {
  if (!spin)
    return {
      points: body.points.map((p) => add(p, center)),
      normals: body.normals,
      directions: body.directions,
    };
  const move = (p) => turn(add(p, center), spin.p, spin.d, spin.angle),
    linear = (v) => turn(v, [0, 0, 0], spin.d, spin.angle);
  return {
    points: body.points.map(move),
    normals: body.normals.map(linear),
    directions: body.directions.map(linear),
  };
}
function box([x0, y0, z0], [x1, y1, z1]) {
  const points = [];
  for (const x of [x0, x1])
    for (const y of [y0, y1]) for (const z of [z0, z1]) points.push([x, y, z]);
  const axes = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  return { points, normals: axes, directions: axes, low: [x0, y0, z0], high: [x1, y1, z1] };
}
// Regular polygon, counterclockwise from the given bearing.
const ring = (n, radius, bearing) =>
  Array.from({ length: n }, (_, i) => {
    const a = bearing + (TAU * i) / n;
    return [radius * Math.cos(a), radius * Math.sin(a)];
  });
const prism = (outline, height) =>
  outline.flatMap(([a, b]) => [-height / 2, height / 2].map((c) => [a, b, c]));
const X = [1, 0, 0],
  Y = [0, 1, 0],
  Z = [0, 0, 1];
/** Vertex lists and translations in each solid's own coordinates. */
function lattices() {
  const hex = Math.cbrt(2 / (3 * r3)),
    tri = Math.cbrt(4 / r3),
    fcc = Math.cbrt(1 / 2),
    bcc = Math.cbrt(1 / 4);
  const triangle = prism(ring(3, tri / r3, TAU / 4), tri);
  const dodeca = [],
    trunc = [];
  for (const a of [-1, 1]) {
    dodeca.push([a, 0, 0], [0, a, 0], [0, 0, a]);
    for (const b of [-0.5, 0.5]) {
      for (const c of [-0.5, 0.5]) dodeca.push([a / 2, b, c]);
      trunc.push([0, a, b], [0, b, a], [a, 0, b], [b, 0, a], [a, b, 0], [b, a, 0]);
    }
  }
  const one = [[0, 0, 0]];
  return {
    triangle: {
      name: 'Triangular prism',
      faces: 5,
      beat: TAU / 6,
      axis: Z,
      points: [triangle, triangle.map((p) => scale(p, -1))],
      basis: [scale(X, tri), [tri / 2, (r3 / 2) * tri, 0], scale(Z, tri)],
      types: [
        [0, 0, 0],
        [tri / 2, tri / (2 * r3), 0],
      ],
    },
    cube: {
      name: 'Cube',
      faces: 6,
      beat: TAU / 4,
      points: [box([-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]).points],
      basis: [X, Y, Z],
      types: one,
    },
    hexagon: {
      name: 'Hexagonal prism',
      faces: 8,
      beat: TAU / 3,
      axis: Z,
      points: [prism(ring(6, hex, 0), hex)],
      basis: [[1.5 * hex, (r3 / 2) * hex, 0], scale(Y, r3 * hex), scale(Z, hex)],
      types: one,
    },
    dodecahedron: {
      name: 'Rhombic dodecahedron',
      faces: 12,
      beat: TAU / 3,
      points: [dodeca.map((v) => scale(v, fcc))],
      basis: [
        [1, -1, 0],
        [1, 0, -1],
        [1, 1, 0],
      ].map((v) => scale(v, fcc)),
      types: one,
    },
    octahedron: {
      name: 'Truncated octahedron',
      faces: 14,
      beat: TAU / 3,
      points: [trunc.map((v) => scale(v, bcc))],
      basis: [
        [2, 0, 0],
        [0, 2, 0],
        [1, 1, 1],
      ].map((v) => scale(v, bcc)),
      types: one,
    },
  };
}
const definitions = lattices();
/* A stance says which way up the lattice stands and which way it travels, as
 * two directions in the solid's own coordinates. */
const stances = {
  triangle: {
    flat: ['On a side', Y, X],
    edge: ['On an edge', X, Y],
    upright: ['Upright', Z, X],
    'upright-turned': ['Upright, turned', Z, Y],
  },
  cube: {
    flat: ['On a face', Z, X],
    edge: ['On an edge', [1, 0, 1], [1, 0, -1]],
    'flat-turned': ['On a face, turned', Z, [1, 1, 0]],
    'edge-along': ['On an edge, turned', [0, 1, 1], X],
    corner: ['On a corner', [1, 1, 1], [1, 1, -2]],
    'corner-turned': ['On a corner, turned', [1, 1, 1], [1, -1, 0]],
  },
  hexagon: {
    flat: ['On a side', Y, X],
    edge: ['On an edge', X, Y],
    upright: ['Upright', Z, Y],
    'upright-turned': ['Upright, turned', Z, X],
  },
  dodecahedron: {
    flat: ['On a face', [1, 1, 0], [1, -1, 0]],
    'flat-turned': ['On a face, turned', [1, 1, 0], Z],
    corner: ['On a sharp corner', Z, [1, 1, 0]],
    'corner-turned': ['On a sharp corner, turned', Z, X],
    blunt: ['On a blunt corner', [1, 1, 1], [1, -1, 0]],
    'blunt-turned': ['On a blunt corner, turned', [1, 1, 1], [1, 1, -2]],
    edge: ['On an edge', [2, 1, 1], [0, 1, -1]],
    'edge-turned': ['On an edge, turned', [2, 1, 1], [-1, 1, 1]],
  },
  octahedron: { flat: ['On a square', Z, X] },
};
/**
 * Separating axes between a solid and obstacles whose faces and edges run along the
 * given directions, each with the solid's extent. One table serves every place.
 */
function profile(body, normals = [X, Y, Z], directions = normals) {
  const axes = [...normals, ...body.normals];
  for (const u of body.directions)
    for (const v of directions) {
      const n = cross(u, v),
        length = norm(n);
      if (length > 1e-4) axes.push(scale(n, 1 / length));
    }
  return Float64Array.from(axes.flatMap((n) => [...n, ...span(body.points, n)]));
}
/** Range of an upright box along an axis, seen from c. */
const boxed =
  ({ low, high }, c) =>
  (x, y, z, out) => {
    const shift = c[0] * x + c[1] * y + c[2] * z;
    out[0] =
      (x > 0 ? low[0] : high[0]) * x +
      (y > 0 ? low[1] : high[1]) * y +
      (z > 0 ? low[2] : high[2]) * z;
    out[1] =
      (x > 0 ? high[0] : low[0]) * x +
      (y > 0 ? high[1] : low[1]) * y +
      (z > 0 ? high[2] : low[2]) * z;
    out[0] -= shift;
    out[1] -= shift;
  };
/** Does a solid with this profile, moved to c, enter the box by more than the slack? */
function enters(table, c, box, slack) {
  const range = boxed(box, c),
    out = [0, 0];
  for (let i = 0; i < table.length; i += 5) {
    range(table[i], table[i + 1], table[i + 2], out);
    if (table[i + 4] - out[0] <= slack || out[1] - table[i + 3] <= slack) return false;
  }
  return true;
}
/** Contact shallower than this counts as touching, for terrain and between two modules. */
const GRAZE = 1e-4,
  RUB = 1e-3;
/**
 * One pivot of a solid, ready to be tested against many obstacles.
 *
 * Samples alone can miss a sharp corner that dips in between two of them. Here a
 * part of the turn counts as clear only if one fixed axis keeps every corner of
 * the solid outside for all of it. Along such an axis a corner moves as a sine
 * wave, so its extreme is known exactly. Otherwise the part is split in two. The
 * answer is exact to twice the given graze.
 */
function sweeper(body, spin, { normals = [X, Y, Z], directions = normals, graze = GRAZE } = {}) {
  const frames = new Map(),
    out = [0, 0];
  const frame = (parts, k) => {
    let f = frames.get(parts + k);
    if (!f) {
      const pose = carry(body, [0, 0, 0], { ...spin, angle: (spin.angle * (k + 0.5)) / parts });
      const corners = pose.points.map((q) => {
        const w = sub(q, spin.p),
          arm = sub(w, scale(spin.d, dot(w, spin.d)));
        return [sub(q, arm), arm, cross(spin.d, arm)];
      });
      f = { table: profile(pose, normals, directions), corners };
      frames.set(parts + k, f);
    }
    return f;
  };
  /**
   * Do all corners stay beyond the wall while they turn by up to half either way?
   * A corner's height along n is c + a cos t + b sin t.
   */
  const beyond = (corners, n, wall, c, s) => {
    for (const [still, arm, tangent] of corners) {
      const a = dot(arm, n),
        b = dot(tangent, n),
        r = Math.sqrt(a * a + b * b),
        low = -a >= r * c ? -r : a * c - Math.abs(b) * s;
      if (dot(still, n) + low - wall < -2 * graze) return false;
    }
    return true;
  };
  /** @param {(x: number, y: number, z: number, out: number[]) => void} range obstacle's range along an axis */
  return (range) => {
    const stack = [[1, 0]];
    for (let part = stack.pop(); part; part = stack.pop()) {
      const [parts, k] = part,
        { table, corners } = frame(parts, k),
        half = spin.angle / parts / 2,
        c = Math.cos(half),
        s = Math.sin(half);
      let best = -Infinity,
        clear = false,
        mean = [0, 0, 0];
      for (let i = 0; i < table.length && !clear; i += 5) {
        range(table[i], table[i + 1], table[i + 2], out);
        const above = table[i + 3] - out[1],
          below = out[0] - table[i + 4],
          apart = Math.max(above, below),
          side = above > below ? 1 : -1;
        if (apart > best) best = apart;
        if (apart < -graze) continue;
        const n = [side * table[i], side * table[i + 1], side * table[i + 2]];
        clear = beyond(corners, n, above > below ? out[1] : -out[0], c, s);
        mean = add(mean, n);
      }
      if (clear) continue;
      if (best < -graze) return false;
      // Solids that share one corner have many separating planes. The one in the middle holds longest.
      if (norm(mean) > 1e-3) {
        const n = unit(mean);
        range(n[0], n[1], n[2], out);
        if (beyond(corners, n, out[1], c, s)) continue;
      }
      stack.push([2 * parts, 2 * k], [2 * parts, 2 * k + 1]);
    }
    return true;
  };
}
/** Do two vertex lists describe the same solid? */
const matches = (a, b, eps = 1e-5) => a.every((p) => b.some((q) => same(p, q, eps)));
/** Height of a point carried around an axis, as a(cos t - 1) + b sin t, and
 * what that costs. Up and down are the total climb and fall along the arc. */
function climb(center, p, d, angle) {
  const w = sub(center, p),
    flat = sub(w, scale(d, dot(w, d))),
    a = flat[2],
    b = cross(d, flat)[2],
    height = (t) => a * (Math.cos(t) - 1) + b * Math.sin(t);
  // The height is one sine wave, so its only turning points are these.
  const turns = [Math.atan2(b, a), Math.atan2(-b, -a)]
    .map((t) => (t < 0 ? t + TAU : t))
    .filter((t) => t > 0 && t < angle)
    .sort((x, y) => x - y);
  const stops = [0, ...turns, angle].map(height);
  let up = 0,
    down = 0;
  for (let i = 1; i < stops.length; i++) {
    up += Math.max(0, stops[i] - stops[i - 1]);
    down += Math.max(0, stops[i - 1] - stops[i]);
  }
  const slope = (t) => Math.abs(b * Math.cos(t) - a * Math.sin(t));
  const steep = Math.atan2(-a, b),
    lever = Math.max(
      slope(0),
      slope(angle),
      ...[steep, steep + Math.PI, steep + TAU].filter((t) => t > 0 && t < angle).map(slope),
    );
  return { a, b, net: height(angle), up, down, rise: Math.max(...stops), lever };
}
/**
 * Neighbors and lattice-preserving pivots of one solid, in its own coordinates.
 * @param {string} base
 */
function derive(base, graze = RUB) {
  const def = definitions[base],
    bodies = def.points.map(solid),
    reach = 5 * bodies[0].outer;
  const at = (/** @type {number[]} */ [u, v, w, t]) =>
    add(
      add(scale(def.basis[0], u), scale(def.basis[1], v)),
      add(scale(def.basis[2], w), def.types[t]),
    );
  const cells = [];
  for (let u = -5; u <= 5; u++)
    for (let v = -5; v <= 5; v++)
      for (let w = -5; w <= 5; w++)
        for (let t = 0; t < bodies.length; t++) cells.push([u, v, w, t]);
  const near = [],
    moves = [];
  for (const [type, body] of bodies.entries()) {
    const home = at([0, 0, 0, type]);
    const around = cells
      .map((cell) => ({ cell, center: sub(at(cell), home) }))
      .filter(({ center }) => norm(center) > EPS && norm(center) < reach)
      .map((n) => {
        return { ...n, points: bodies[n.cell[3]].points.map((p) => add(p, n.center)) };
      });
    const touching = around.flatMap((n) => {
      if (norm(n.center) > 2 * body.outer + EPS) return [];
      const shared = body.points.flatMap((p, i) => (n.points.some((q) => same(p, q)) ? [i] : []));
      return shared.length ? [{ ...n, shared }] : [];
    });
    near.push(
      touching.map(({ cell, center, shared }) => ({
        cell,
        center,
        contact: shared.length > 2 ? 'face' : shared.length === 2 ? 'edge' : 'corner',
        axial: !!def.axis && shared.length > 2 && parallel([def.axis], unit(center)),
      })),
    );
    const list = [];
    for (const support of touching.filter((n) => n.shared.length > 2)) {
      for (const edge of body.edges.filter((e) => e.every((i) => support.shared.includes(i)))) {
        const p = body.points[edge[0]],
          d = unit(sub(body.points[edge[1]], p));
        // Every cell that owns this edge, sorted by bearing from the support.
        const u = unit(sub(sub(support.center, p), scale(d, dot(sub(support.center, p), d)))),
          v = cross(d, u),
          bearing = (c) => {
            const w = sub(c, p),
              a = Math.atan2(dot(w, v), dot(w, u));
            return a < -EPS ? a + TAU : a;
          };
        /** @type {any[]} */
        const owners = [
          { cell: [0, 0, 0, type], center: [0, 0, 0], points: body.points, self: true },
          ...touching.filter((n) => edge.every((i) => n.shared.includes(i))),
        ].sort((a, b) => bearing(a.center) - bearing(b.center));
        // Turn away from the support. The mover then sits at position one.
        let sense = 1;
        if (!owners[1].self) {
          owners.push(owners.shift());
          owners.reverse();
          sense = -1;
        }
        if (!owners[1].self) throw Error('Unexpected contact order');
        for (let j = 2; j < owners.length; j++) {
          const target = owners[j];
          let angle = sense * (bearing(target.center) - bearing([0, 0, 0]));
          if (angle < 0) angle += TAU;
          const spin = { p, d: scale(d, sense), angle };
          if (
            !matches(
              body.points.map((q) => turn(q, spin.p, spin.d, angle)),
              target.points,
            )
          )
            continue;
          const swept = new Set(owners.slice(2, j + 1)),
            misses = sweeper(body, spin, {
              normals: body.normals,
              directions: body.directions,
              graze,
            });
          for (const n of around) {
            if (owners.some((o) => same(o.center, n.center))) continue;
            const range = (x, y, z, out) => {
              [out[0], out[1]] = span(n.points, [x, y, z]);
            };
            if (!misses(range)) swept.add(n);
          }
          list.push({
            to: target.cell,
            support: support.cell,
            stop: owners[(j + 1) % owners.length].cell,
            clear: [...swept].map((n) => n.cell),
            p,
            d: spin.d,
            angle,
          });
        }
      }
    }
    moves.push(list);
  }
  return { ...def, bodies, near, moves };
}
const bases = new Map(),
  cache = new Map();
/** One solid in one stance, in world coordinates. Results are shared, so treat them as read-only. */
function shape(base, stance = 'flat') {
  if (!Object.hasOwn(definitions, base)) throw Error('Unknown module shape');
  if (!Object.hasOwn(stances[base], stance)) throw Error('Unknown stance');
  const key = base + '/' + stance;
  if (cache.has(key)) return cache.get(key);
  if (!bases.has(base)) bases.set(base, derive(base));
  const own = bases.get(base),
    [title, up, ahead] = stances[base][stance],
    z = unit(up),
    x = unit(ahead),
    y = cross(z, x);
  const world = (v) => [dot(v, x), dot(v, y), dot(v, z)].map((c) => (Math.abs(c) < 1e-12 ? 0 : c));
  const bodies = own.points.map((points) => solid(points.map(world))),
    basis = own.basis.map(world),
    types = own.types.map(world);
  const outlines = bodies.map((b) => profile(b)),
    sweeps = new Map();
  const result = {
    key,
    base,
    stance,
    title,
    name: own.name,
    faces: own.faces,
    beat: own.beat,
    basis,
    types,
    bodies,
    floor: -Math.min(...bodies[0].points.map((p) => p[2])),
    near: own.near.map((list) => list.map((n) => ({ ...n, center: world(n.center) }))),
    moves: own.moves.map((list) =>
      list.map((m) => {
        const p = world(m.p),
          d = world(m.d);
        return { ...m, p, d, ...climb([0, 0, 0], p, d, m.angle) };
      }),
    ),
    at: (/** @type {number[]} */ [u, v, w, t]) =>
      add(add(scale(basis[0], u), scale(basis[1], v)), add(scale(basis[2], w), types[t])),
    outlines,
    /** Does the pivot, started at c, get past an upright box? */
    passes(type, index, c, box) {
      const id = index * 2 + type;
      if (!sweeps.has(id)) sweeps.set(id, sweeper(bodies[type], result.moves[type][index]));
      return sweeps.get(id)(boxed(box, c));
    },
  };
  cache.set(key, result);
  return result;
}
/** Vertical distance between neighboring layers of a stance. */
function layer({ near }) {
  return Math.min(
    ...near
      .flat()
      .map((n) => Math.abs(n.center[2]))
      .filter((z) => z > EPS),
  );
}
/**
 * How far a module must dip below a flat floor to set the first foot down.
 *
 * Whatever holds the first module on a new floor is still in the air. This is
 * the least depth over all pivots that end on the floor with both the support
 * and the stop above it. Time reversed, it is what the last module needs to
 * leave. A stance can change level only if the answer is zero.
 */
function dip(s) {
  let best = Infinity;
  const step = layer(s);
  for (const [type, moves] of s.moves.entries()) {
    const { points } = s.bodies[type],
      rest = -Math.min(...points.map((p) => p[2]));
    // Lowest layer of this cell type that lies on or above the floor.
    let z = s.floor + s.types[type][2] - rest;
    z -= Math.floor(z / step + EPS) * step;
    if (z > EPS) continue;
    const home = s.at([0, 0, 0, type]),
      foot = (cell) =>
        rest + s.at(cell)[2] - home[2] + Math.min(...s.bodies[cell[3]].points.map((p) => p[2]));
    for (const m of moves) {
      // Nobody holds a module or takes it in below the floor.
      if (foot(m.support) < EPS || foot(m.stop) < EPS || foot(m.to) < -EPS) continue;
      let low = Infinity;
      for (const p of points) {
        // The lowest point of an arc is at one end or straight under the hinge.
        const { a, b } = climb(p, m.p, m.d, m.angle),
          under = Math.atan2(-b, -a),
          turns = [0, m.angle, under < 0 ? under + TAU : under].filter((t) => t <= m.angle);
        low = Math.min(low, ...turns.map((t) => p[2] + a * (Math.cos(t) - 1) + b * Math.sin(t)));
      }
      best = Math.min(best, Math.max(0, -low - rest));
    }
  }
  return best < EPS ? 0 : best;
}
module.exports = {
  shape,
  derive,
  GRAZE,
  layer,
  dip,
  definitions,
  stances,
  solid,
  overlap,
  carry,
  box,
  turn,
  climb,
  matches,
  profile,
  enters,
  vector: { add, sub, scale, dot, cross, norm, unit, same },
};
