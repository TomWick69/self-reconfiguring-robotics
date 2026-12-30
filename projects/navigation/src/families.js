/* Robot-specific finite motion models for the portability paper.
 * All coordinates are integer triples. Hex coordinates are axial (q,r,0).
 * These are kinematic research models, not digital twins of a prototype. */
'use strict';
const L = require('./engine');
const S = require('./spines');
const O = [0, 0, 0],
  X = [1, 0, 0],
  Y = [0, 1, 0],
  Z = [0, 0, 1];
const neg = (v) => v.map((a) => -a);
const add = (v, u) => v.map((a, i) => a + u[i]);
const square = [X, Y, neg(X), neg(Y)];
const hex = [X, Y, [-1, 1, 0], neg(X), neg(Y), [1, -1, 0]];
// One horizontal stride may include a supported climb or descent. This
// symmetric superset also defines adjacency in the relaxed bound.
const spatial = square.flatMap(([x, y]) => [0, 1, -1].map((z) => [x, y, z]));
function rotate([x, y, z], turns, axial = false) {
  for (let i = 0; i < turns; i++) [x, y] = axial ? [-y, x + y] : [-y, x];
  return [x, y, z];
}
function tariff(E, T) {
  return { E, T, J: E + 2 * T };
}
const drives = [
  { name: 'cruise', D: 1, ...tariff(1, 3) },
  { name: 'sprint', D: 1, ...tariff(3, 1) },
];
function halo(axial) {
  const a = [];
  for (let x = -2; x <= 2; x++)
    for (let y = -2; y <= 2; y++) if (!axial || Math.abs(x + y) <= 2) a.push([x, y, 0]);
  return a;
}
// A unit square turns 180 degrees about (-.5,.5). Relative to its
// fixed neighbor, the seven cells cover the three swept quadrants.
// The opposite quadrant is the support. The far corner is outside r=sqrt(2).
const swing = [
  [0, 1, 0],
  [0, 2, 0],
  [-1, 2, 0],
  [-1, 1, 0],
  [-1, 0, 0],
  [-2, 1, 0],
  [-2, 0, 0],
];
const original = {
  hinge: 'Four hinged squares',
  track: 'Folding tracked chassis',
  hex: 'Three hexagonal pods',
  dock: 'Mobile docking pod',
  cube: 'Sliding cubes in 3D',
};
const names = { ...original, ...S.names };
function model(key, { yaw = false } = {}) {
  if (!Object.hasOwn(names, key) && key !== 'bar') throw Error('Unknown mechanism');
  const spine = Object.hasOwn(S.names, key) || key === 'bar';
  const axial = key === 'hex',
    space = key === 'cube',
    dirs = axial ? hex : space ? spatial : square;
  const modes = [];
  function pose(body, label, driving = dirs) {
    const s = { body, label, driving, actions: [] };
    modes.push(s);
    return s;
  }
  function edge(s, to, name, sweep, e, t, kind = 'fold') {
    s.actions.push({ to, name, sweep, kind, D: 0, ...tariff(e, t) });
  }
  if (key === 'bar') {
    pose([O, neg(X), X, [-2, 0, 0], [2, 0, 0]], 'Rigid bar');
  } else if (spine) {
    S.modes(key, pose, edge);
  } else if (key === 'hinge') {
    for (let i = 0; i < 4; i++) {
      const a = pose(
        [O, X, i & 1 ? neg(X) : Y, i & 2 ? [2, 0, 0] : [1, 1, 0]],
        ['Block', 'Left out', 'Right out', 'Bar'][i],
      );
      edge(a, i ^ 1, 'Left hinge', swing, 2, 4);
      edge(
        a,
        i ^ 2,
        'Right hinge',
        swing.map(([x, y, z]) => [1 - x, y, z]),
        2,
        4,
      );
    }
  } else if (key === 'track') {
    // A heading is necessary even if two configurations occupy identical cells.
    for (let h = 0; h < 4; h++)
      for (let i = 0; i < 2; i++) {
        const R = (v) => rotate(v, h),
          v = i ? neg(X) : Y;
        const a = pose([O, R(v), R(neg(v))], (i ? 'Inline' : 'Wide') + ' / ' + h * 90 + '°', [
          R(X),
          R(neg(X)),
        ]);
        edge(a, h * 2 + 1 - i, 'Fold both pods', [...swing, ...swing.map(neg)].map(R), 4, 8);
        for (const d of [-1, 1])
          edge(a, ((h + d + 4) % 4) * 2 + i, 'Yaw ' + d * 90 + '°', halo(false), 2, 2, 'turn');
      }
  } else if (axial) {
    for (let h = 0; h < 6; h++)
      for (let i = 0; i < 3; i++) {
        const R = (v) => rotate(v, h, true);
        const a = pose(
          [O, R(neg(X)), R(hex[2 - i])],
          ['Triangle', 'Curve', 'Bar'][i] + ' / ' + h * 60 + '°',
        );
        // A radial guide extends to 1.30 pitches before orbiting by 60 degrees.
        // Keep the whole radius-two neighborhood clear of external obstacles.
        for (const d of [-1, 1]) {
          if (i + d >= 0 && i + d <= 2) edge(a, 3 * h + i + d, 'Orbit 60°', halo(true), 2, 3);
          edge(a, 3 * ((h + d + 6) % 6) + i, 'Yaw ' + 60 * d + '°', halo(true), 2, 2, 'turn');
        }
      }
  } else if (key === 'dock') {
    for (let i = 0; i < 2; i++) {
      const a = pose([O, X, [2, 0, 0], i ? [3, 0, 0] : [1, 1, 0]], i ? 'Inline' : 'Side dock');
      // Lower bound for routing the free pod. The actual edge is priced
      // from its shortest local obstacle-avoiding path, including two latches.
      edge(a, 1 - i, 'Redock pod', [], 5, 5, 'dock');
    }
  } else {
    const points = [Z, [1, 0, 1], [2, 0, 0], [1, 1, 0], Y, neg(X)];
    const supports = [O, X, X, X, O, O];
    for (let i = 0; i < 6; i++) {
      const a = pose([O, X, points[i]], ['Top L', 'Top R', 'Right', 'Side R', 'Side L', 'Left'][i]);
      for (const d of [-1, 1]) {
        const j = (i + d + 6) % 6,
          corner = supports[i] === supports[j];
        const via = add(add(points[i], points[j]), neg(supports[i]));
        edge(
          a,
          j,
          corner ? 'Round edge' : 'Slide face',
          corner ? [via] : [],
          corner ? 2 : 1,
          corner ? 3 : 2,
        );
      }
    }
  }
  if (yaw && spine) {
    const home = modes.splice(0),
      K = home.length;
    for (let h = 0; h < 4; h++)
      for (const [i, s] of home.entries()) {
        const R = (v) => rotate(v, h);
        const a = pose(s.body.map(R), s.label + ' / ' + h * 90 + '°', [R(X), R(neg(X))]);
        a.heading = h;
        for (const e of s.actions)
          a.actions.push({ ...e, to: h * K + e.to, sweep: e.sweep.map(R) });
        // A radius-two module can swing a far corner beyond 2.5 pitches.
        // Reserve all voxels intersecting each layer's bounding disk.
        const sweep = [];
        for (const z of [0, 1]) {
          const radius = Math.max(
            0,
            ...s.body
              .filter((v) => v[2] === z)
              .map(([x, y]) => Math.hypot(Math.abs(x) + 0.5, Math.abs(y) + 0.5)),
          );
          for (let x = -3; x <= 3; x++)
            for (let y = -3; y <= 3; y++)
              if (
                radius &&
                Math.hypot(Math.max(0, Math.abs(x) - 0.5), Math.max(0, Math.abs(y) - 0.5)) < radius
              )
                sweep.push([x, y, z]);
        }
        for (const d of [-1, 1])
          edge(a, ((h + d + 4) % 4) * K + i, 'Yaw ' + 90 * d + '°', sweep, 2, 2, 'turn');
      }
  }
  // A hexagon sliding straight across a shared face also sweeps the two
  // flanking hexagons. Square/voxel translations require only both endpoints.
  for (const s of modes)
    s.shifts = s.driving.map((d) => {
      const i = dirs.indexOf(d);
      const sweep = axial
        ? s.body.flatMap((u) => [add(u, hex[(i + 5) % 6]), add(u, hex[(i + 1) % 6])])
        : [];
      return { d, sweep };
    });
  return { key, name: names[key] || 'Rigid bar', modes, dirs, axial, space, spine };
}
function world(key, kind = 'slot', seed = 0, layout = key) {
  if (L.courses.isCourse(kind)) return L.courses.generate(kind, seed, key, layout);
  if (Object.hasOwn(S.names, key) || key === 'bar') return S.world(key, kind, seed, L.rng);
  if (!Object.hasOwn(original, key)) throw Error('Unknown mechanism');
  if (
    (!['open', 'sealed', 'slot', 'fork', 'clutter'].includes(kind) &&
      !(key === 'cube' && kind === 'step')) ||
    !Number.isInteger(seed) ||
    seed < 0 ||
    seed > 5
  )
    throw Error('Expected a map name and seed from 0 to 5');
  const W = 19,
    H = 13,
    D = key === 'cube' ? 5 : 1,
    z = 0,
    N = W * H * D;
  const walls = new Uint8Array(N),
    index = (x, y, k) => x + W * (y + H * k);
  const start = index(3, 6, z),
    goal = index(15, 6, z),
    rand = L.rng(seed + 101);
  const y0 = 6 + [0, -1, 1, -2, 2, -3][seed],
    z0 = D === 1 ? 0 : 1 - (seed % 2);
  for (let k = 0; k < D; k++)
    for (let y = 0; y < H; y++)
      for (let x = 6; x <= 12; x++) {
        const aperture = Math.abs(y - y0) <= (key === 'hex' ? 1 : 0) && k === z0;
        const bypass = y0 > 6 ? y >= 1 && y <= 4 : y >= 8 && y <= 11;
        let b = false;
        if (kind === 'step') b = k === 0 && x >= 7 && x <= 7 + seed;
        else if (kind === 'clutter')
          b = (!k || walls[index(x, y, k - 1)]) && rand() < (k ? 0.5 : 0.1 + 0.025 * seed);
        else if (kind !== 'open')
          b = kind === 'sealed' || (!aperture && !(kind === 'fork' && bypass));
        walls[index(x, y, k)] = +b;
      }
  return { key, kind, seed, W, H, D, walls, start, goal };
}
// Terrain is the uninterrupted solid column rising from the floor. A
// suspended obstacle still blocks motion but cannot act as a foundation.
function heights({ W, H, D, walls }) {
  const n = W * H;
  return Uint16Array.from({ length: n }, (_, p) => {
    let z = 0;
    while (z < D && walls[p + z * n]) z++;
    return z;
  });
}
// Every bottom module has a one-pitch telescoping skid. At rest at least
// one skid is fully retracted. There is no state with spare air underneath.
function stance(map, ground, p, body) {
  const { W, H } = map,
    x = p % W,
    y = Math.floor(p / W) % H;
  let low = Infinity,
    high = 0;
  for (const [dx, dy, dz] of body)
    if (!dz) {
      if (x + dx < 0 || x + dx >= W || y + dy < 0 || y + dy >= H) return null;
      const h = ground[x + dx + W * (y + dy)];
      low = Math.min(low, h);
      high = Math.max(high, h);
    }
  return high - low <= 1 ? { low, high } : null;
}
// Ground the home shape after an edit or a legacy import. The solver
// itself rejects unsupported inputs, including elevated start/goal poses.
function settleHome(map) {
  if (map.key !== 'cube') return;
  const ground = heights(map),
    n = map.W * map.H;
  for (const k of ['start', 'goal']) {
    const p = map[k] % n,
      z = stance(map, ground, p, [O, X])?.high ?? 0;
    map[k] = p + (z < map.D ? z : 0) * n;
  }
}
function stride(v, dz) {
  if (!dz) return v;
  return {
    D: 1,
    dz,
    kind: 'step',
    speed: v.name,
    name: (dz > 0 ? 'Climb' : 'Descend') + ' · ' + v.name,
    ...tariff(v.E + (dz > 0 ? 2 : 1), v.T + 2),
  };
}
function grid(map) {
  const { W, H, D, walls } = map,
    N = W * H * D;
  if (
    ![W, H, D, N, map.start, map.goal].every(Number.isSafeInteger) ||
    Math.min(W, H, D) < 1 ||
    N > 25000 ||
    walls.length !== N ||
    [map.start, map.goal].some((p) => p < 0 || p >= N) ||
    Array.from(walls).some((v) => v !== 0 && v !== 1)
  )
    throw Error('Invalid occupancy grid');
  const coords = Array.from({ length: N }, (_, p) => [
    p % W,
    Math.floor(p / W) % H,
    Math.floor(p / (W * H)),
  ]);
  function offset(p, [dx, dy, dz]) {
    const [x, y, z] = coords[p];
    if (x + dx < 0 || x + dx >= W || y + dy < 0 || y + dy >= H || z + dz < 0 || z + dz >= D)
      return -1;
    return p + dx + W * (dy + H * dz);
  }
  const clear = (p, mask) => mask.every((v) => walls[offset(p, v)] === 0);
  return { N, coords, clear, offset };
}
// At most one independent traveler. The connected backbone is stationary.
// Return the witness as local offsets so it is auditable and replayable.
function redock(g, p, from, to, rules) {
  const start = from.body[3],
    goal = to.body[3];
  const occupied = new Set(from.body.slice(0, 3).map(String));
  const paths = [[start]];
  occupied.add(String(start));
  for (const path of paths) {
    const v = path.at(-1);
    if (String(v) === String(goal)) return path;
    for (const d of square) {
      const q = add(v, d),
        k = String(q);
      if (
        q[0] < -2 ||
        q[0] > 4 ||
        Math.abs(q[1]) > 2 ||
        occupied.has(k) ||
        !g.clear(p, [q]) ||
        rules?.moving(p, q)
      )
        continue;
      occupied.add(k);
      paths.push([...path, q]);
    }
  }
  return null;
}
// Materialize each distinct geometrical primitive once per state.
// Speed choices use the same geometry but have different energy costs.
function compile(map, options = {}) {
  const m = model(map.key, options),
    g = grid(map),
    { N } = g,
    { modes } = m;
  if (m.spine ? map.D !== 2 : !m.space && map.D !== 1) throw Error('Invalid layer count');
  const ground = m.space ? heights(map) : null;
  const supports = m.space
    ? modes.map((a) => Array.from(ground, (_, p) => stance(map, ground, p, a.body)))
    : null;
  const layer = map.W * map.H;
  const rules = L.courses.isCourse(map.kind)
    ? L.courses.rules(
        map,
        modes.map((a) => a.body),
      )
    : null;
  const poses = modes.map((a, s) =>
    Uint8Array.from(
      g.coords,
      ([, , z], p) =>
        +(
          (!m.spine || z === 0) &&
          g.clear(p, a.body) &&
          (!ground || supports[s][p % layer]?.high === z) &&
          (!rules || rules.valid(p, s))
        ),
    ),
  );
  const arcs = Array.from({ length: N * modes.length }, () => []);
  for (let s = 0; s < modes.length; s++) {
    const a = modes[s];
    for (let p = 0; p < N; p++)
      if (poses[s][p]) {
        const list = arcs[N * s + p];
        for (const { d, sweep } of a.shifts) {
          const target = g.offset(p, d);
          if (!poses[s][target] || !g.clear(p, sweep) || (rules && !rules.drive(p, target, s)))
            continue;
          if (m.space) {
            const src = supports[s][p % layer],
              dst = supports[s][target % layer];
            const peak = Math.max(src.high, dst.high);
            if (peak - Math.min(src.low, dst.low) > 1) continue;
            // Lift before moving over a riser, lower only after clearing it.
            // The horizontal stroke sweeps exactly these two footprints.
            if (
              !g.clear((p % layer) + layer * peak, a.body) ||
              !g.clear((target % layer) + layer * peak, a.body)
            )
              continue;
          }
          for (const v of drives) list.push({ p: target, s, act: m.space ? stride(v, d[2]) : v });
        }
        // Park the two fixed modules flush on the terrain before a transfer.
        if (
          ground &&
          (ground[p % layer] !== g.coords[p][2] || ground[(p % layer) + 1] !== g.coords[p][2])
        )
          continue;
        for (const e of a.actions) {
          if (!poses[e.to][p] || !g.clear(p, e.sweep)) continue;
          let act = e;
          if (e.kind === 'dock') {
            const path = redock(g, p, a, modes[e.to], rules);
            if (!path) continue;
            act = { ...e, path, ...tariff(path.length + 1, path.length + 1) };
          }
          if (rules && !rules.transfer(p, s, p, e.to, act.path || act.sweep)) continue;
          list.push({ p, s: e.to, act });
        }
      }
  }
  return {
    map,
    m,
    g,
    ground,
    poses,
    arcs,
    N,
    valid: !!(poses[0][map.start] && poses[0][map.goal]),
  };
}
// Projection bound for arbitrary mode footprints. For each starting mode,
// sort the price of visiting any one mode on the way home. A real suffix
// fits entirely inside the union at its highest visited threshold.
function allowed(act, fixed) {
  return !fixed || act.D || act.kind === 'turn';
}

// Pack the reverse projection once for both metrics. A predecessor is
// usable only if an actual surviving drive exists in a permitted pose.
// The second word is needed by the optional 36-mode yaw mechanisms.
function driveProjection({ arcs, poses, N, m, g, archive }) {
  const words = Math.ceil(poses.length / 32),
    mask = new Uint32Array(N * words);
  const reverse = Array.from({ length: N }, () => []);
  for (let s = 0; s < poses.length; s++)
    for (let p = 0; p < N; p++)
      if (poses[s][p]) {
        const bit = 1 << s % 32,
          w = s >> 5;
        mask[p * words + w] |= bit;
        if (archive) continue;
        for (const a of arcs[s * N + p])
          if (a.act.D) {
            const list = reverse[a.p];
            let entry = list.find((v) => v.p === p && v.w === w);
            if (!entry) list.push((entry = { p, w, bits: 0 }));
            entry.bits |= bit;
          }
      }
  if (archive)
    for (let q = 0; q < N; q++)
      for (const d of m.dirs) {
        const p = g.offset(q, d);
        // One entry for every word, or the modes from 32 on would seem to have no way home.
        if (p >= 0) for (let w = 0; w < words; w++) reverse[q].push({ p, w, bits: -1 });
      }
  return { reverse, mask, words, walks: new Map() };
}
function projection(task, metric, fixed, graph) {
  const { map, m, N } = task,
    K = m.modes.length;
  const price = m.modes.map((a, s) => {
    const d = new Float64Array(K).fill(Infinity);
    d[s] = 0;
    // Use the cheapest surviving transfer at any placement. This also
    // accounts for jams, stability filters and custom energy prices.
    if (task.constrained || fixed) {
      for (let p = s * N; p < (s + 1) * N; p++)
        for (const { s: to, act } of task.arcs[p]) {
          if (!act.D && allowed(act, fixed)) d[to] = Math.min(d[to], act[metric]);
        }
    } else for (const e of a.actions) d[e.to] = Math.min(d[e.to], e[metric]);
    return d;
  });
  for (let k = 0; k < K; k++)
    for (let i = 0; i < K; i++)
      for (let j = 0; j < K; j++) price[i][j] = Math.min(price[i][j], price[i][k] + price[k][j]);
  const b = Math.min(...drives.map((d) => d[metric]));
  const { reverse, mask, words, walks } = graph;
  return price.map((row) => {
    const values = Array.from(row, (d, v) => d + price[v][0]);
    const h = new Float64Array(N).fill(Infinity);
    for (const t of new Set(values)) {
      if (!Number.isFinite(t)) continue;
      const ids = new Int32Array(words);
      for (let i = 0; i < K; i++) if (values[i] <= t) ids[i >> 5] |= 1 << i % 32;
      const key = words === 1 ? ids[0] : ids.join(',');
      if (!walks.has(key)) {
        const d = new Int32Array(N).fill(-1),
          q = [map.goal];
        d[map.goal] = 0;
        for (const p of q)
          for (const { p: r, w, bits } of reverse[p]) {
            if (d[r] === -1 && mask[r * words + w] & ids[w] & bits) {
              d[r] = d[p] + 1;
              q.push(r);
            }
          }
        walks.set(key, d);
      }
      const d = walks.get(key);
      for (let p = 0; p < N; p++) if (d[p] >= 0) h[p] = Math.min(h[p], t + d[p] * b);
    }
    return h;
  });
}
function solve(
  task,
  budget,
  { fixed = false, zero = false, limit = Infinity, progress = null, minimumEnergy = false } = {},
) {
  const { map, N, valid, arcs } = task;
  const locked = fixed && !task.archive,
    name = locked ? 'fixedTables' : 'tables';
  if (!zero && !task[name]) {
    const graph = driveProjection(task);
    task[name] = {
      J: projection(task, 'J', locked, graph),
      E: projection(task, 'E', locked, graph),
    };
  }
  const tables = task[name];
  const result = L.labelSearch({
    N,
    modes: task.m.modes.length,
    consistent: true,
    valid,
    budget,
    limit,
    progress,
    start: { s: 0, p: map.start },
    goal: { s: 0, p: map.goal },
    bound: zero ? undefined : (p, s, k) => tables[minimumEnergy ? 'E' : k][s][p],
    expand(p, s, offer) {
      for (const a of arcs[s * N + p])
        if (allowed(a.act, fixed))
          offer(a.p, a.s, minimumEnergy ? { ...a.act, J: a.act.E, score: a.act.J } : a.act);
    },
  });
  if (minimumEnergy) for (const { act } of result.plan) act.J = act.score;
  result.ok = result.reason === 'solved';
  for (const k of ['E', 'T', 'J', 'D']) result[k] = result.plan.reduce((x, a) => x + a.act[k], 0);
  return result;
}
module.exports = {
  model,
  world,
  compile,
  solve,
  names,
  original,
  spines: S.names,
  layouts: S.layouts,
  courses: L.courses,
  grid,
  heights,
  settleHome,
};
