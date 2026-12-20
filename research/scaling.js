'use strict';
const L = require('../src/engine'),
  assert = require('node:assert/strict');
const F = require('../src/families');
const { clutter } = require('./factorial');
// Materialize a small, reproducible graph for a fair comparison. All
// algorithms consume the same exact directed edges, including reverse
// prices for asymmetric contact costs.
function instance(n, library) {
  const lib = L.catalog(n, library, library === 'poly'),
    width = lib.shapes[lib.home].w;
  const W = 2 * width + 1,
    H = lib.shapes[lib.home].h + 2,
    N = W * H;
  const walls = Array(N).fill(0);
  // Obstruct the shortest home-pose crossing. Allow a one-row detour.
  walls[W + width] = 1;
  const map = { W, H, walls, start: W, goal: W + W - width };
  const opt = { ...L.defaults, n, library, policy: 'point', battery: 20 };
  const pre = L.prepare(lib, opt, null),
    c = L.raster(map, walls);
  const start = lib.home * N + map.start,
    goal = lib.home * N + map.goal;
  const arcs = new Map(),
    back = new Map(),
    queue = new Set([start]);
  for (const id of queue) {
    const row = [],
      p = id % N,
      s = Math.floor(id / N);
    const add = (q, j, a) => {
      const to = q + N * j;
      queue.add(to);
      row.push({ to, a });
      if (!back.has(to)) back.set(to, []);
      back.get(to).push({ to: id, a });
    };
    for (const d of [1, -1, W, -W]) {
      if (Math.abs(d) === 1 && Math.abs((p % W) - ((p + d) % W)) !== 1) continue;
      if (L.fitsShape(lib.shapes[s], p + d, W, H, c)) add(p + d, s, pre.cost.drives[s]);
    }
    for (const a of pre.cost.edges[s])
      if (L.clearSweep(a, p, W, H, walls)) add(L.at(p, a.shift, W), a.to, a);
    arcs.set(id, row);
  }
  return { map, opt, start, goal, arcs, back, N, cap: opt.battery * 100, lib, pre };
}
function run(graph, algorithm) {
  const { map, opt, start, goal, arcs, back, N, cap, lib, pre } = graph;
  const t = performance.now();
  function report(J, expanded) {
    return { algorithm, J, expanded, ms: +(performance.now() - t).toFixed(3) };
  }
  if (algorithm === 'labelSearch') {
    const r = L.search(map, map.walls, lib, opt, pre, { p: map.start, s: lib.home }, cap);
    assert.notEqual(r.reason, 'search limit');
    return report(
      r.reason === 'solved' ? r.plan.reduce((x, q) => x + q.act.J, 0) : Infinity,
      r.expanded,
    );
  }
  // Consistent bound from the sum of all module coordinates.
  const position = (id) => {
    const s = lib.shapes[Math.floor(id / N)],
      p = id % N;
    const sum = s.cells.reduce(
      ([x, y], q) => {
        const [i, j] = L.xy(q);
        return [x + i, y + j];
      },
      [0, 0],
    );
    return [opt.n * (p % map.W) + sum[0], opt.n * Math.floor(p / map.W) + sum[1]];
  };
  const [gx, gy] = position(goal);
  const h = (id) => {
    const [x, y] = position(id);
    return Math.floor((Math.abs(x - gx) + Math.abs(y - gy)) * pre.J.centroid);
  };
  let best = Infinity,
    expanded = 0;
  if (algorithm === 'pulse') {
    const front = new Map();
    function visit(id, g, e) {
      if (e > cap || g + h(id) >= best) return;
      if (id === goal) {
        best = g;
        return;
      }
      const row = front.get(id) || [];
      if (row.some((x) => x.g <= g && x.e <= e)) return;
      row.push({ g, e });
      front.set(id, row);
      expanded++;
      for (const { to, a } of arcs.get(id)) visit(to, g + a.J, e + a.E);
    }
    visit(start, 0, 0);
  } else if (algorithm === 'boa') {
    const q = new L.Queue((a, b) => (a.f === b.f ? a.e < b.e : a.f < b.f)),
      closed = new Map();
    q.push({ id: start, g: 0, e: 0, f: h(start) });
    while (q.v.length) {
      const { id, g, e } = q.pop();
      if ((closed.get(id) ?? Infinity) <= e) continue;
      closed.set(id, e);
      if (id === goal) {
        best = g;
        break;
      }
      expanded++;
      for (const { to, a } of arcs.get(id))
        if (e + a.E <= cap) q.push({ id: to, e: e + a.E, g: g + a.J, f: g + a.J + h(to) });
    }
  } else if (algorithm === 'bidirectional') {
    // Join resource-feasible labels at a common state. No path can beat
    // the incumbent once the two unsettled cost minima sum to its price.
    const queues = [new L.Queue(), new L.Queue()],
      seen = [new Map(), new Map()];
    queues[0].push({ id: start, f: 0, e: 0 });
    queues[1].push({ id: goal, f: 0, e: 0 });
    while (queues.every((q) => q.v.length) && queues[0].v[0].f + queues[1].v[0].f < best) {
      const k = +(queues[0].v[0].f > queues[1].v[0].f),
        { id, f, e } = queues[k].pop();
      const row = seen[k].get(id) || [];
      if (row.length && row.at(-1).e <= e) continue;
      seen[k].set(id, [...row, { f, e }]);
      expanded++;
      for (const other of seen[1 - k].get(id) || [])
        if (e + other.e <= cap) best = Math.min(best, f + other.f);
      for (const { to, a } of (k ? back : arcs).get(id) || [])
        if (e + a.E <= cap) {
          for (const other of seen[1 - k].get(to) || [])
            if (e + a.E + other.e <= cap) best = Math.min(best, f + a.J + other.f);
          queues[k].push({ id: to, f: f + a.J, e: e + a.E });
        }
    }
  } else throw Error('Unknown algorithm');
  return report(best, expanded);
}

// Remove individual undirected links between the three sockets on
// either Switchback arm. Price each graph by its fabricated links.
function design(seeds = 6) {
  const rows = Array.from({ length: 64 }, (_, mask) => ({
    mask,
    links: mask.toString(2).split('1').length - 1,
    solved: 0,
    score: 0,
  }));
  const fields = Array.from({ length: seeds }, (_, i) => clutter('switchback', i + 1, 0.275, 0.245));
  for (const kind of ['elbow', 'slot', 'pockets', 'canopy', 'warehouse', 'weave'])
    for (const seed of [0, 1]) fields.push(F.world('switchback', kind, seed));
  for (const map of fields) {
    const t = F.compile(map);
    const bits = t.m.modes.map(
      (mode, s) =>
        new Map(
          mode.actions.map((a) => {
            const side = a.pod === 3 ? 0 : 1,
              index = (i) => (side ? i % 3 : Math.floor(i / 3));
            return [a, 1 << (side * 3 + index(s) + index(a.to) - 1)];
          }),
        ),
    );
    for (const row of rows) {
      const arcs = t.arcs.map((edges, id) =>
        edges.filter((a) => a.act.D || row.mask & bits[Math.floor(id / t.N)].get(a.act)),
      );
      const r = F.solve({ ...t, arcs, constrained: true }, 40);
      if (r.ok) row.solved++;
      // Every feasible score is below 1000. Penalize a missed mission.
      row.score += r.ok ? r.J : 1000;
    }
  }
  return rows.filter(
    (a) =>
      !rows.some(
        (b) => b.score <= a.score && b.links <= a.links && (b.score < a.score || b.links < a.links),
      ),
  );
}
if (require.main === module) {
  const rows = [];
  for (const n of [16, 20, 24, 6, 7, 8]) {
    const graph = instance(n, n > 8 ? 'full' : 'poly');
    let score;
    for (const method of ['labelSearch', 'boa', 'pulse', 'bidirectional']) {
      const row = run(graph, method);
      score ??= row.J;
      assert.equal(row.J, score);
      rows.push({ n, states: graph.arcs.size, ...row });
    }
  }
  console.table(rows);
  console.table(design());
}
module.exports = { instance, run, design };
