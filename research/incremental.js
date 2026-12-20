'use strict';
// Reverse lifelong planning on exact remaining-energy layers for small
// Lab fields. The goal stays fixed. New observations only remove arcs.
// Labels at different exact energies can recover independently.
const assert = require('node:assert/strict');
const L = require('../src/engine');
function incremental(map, options, budget) {
  const o = { ...L.defaults, ...options, anchors: 'fixed', policy: 'point' };
  L.validate(map, o);
  if (o.cruise || o.failure || o.shutter || o.physics || o.library === 'poly')
    throw Error('Use fixed-anchor study tariffs and static walls');
  if (!Number.isSafeInteger(budget) || budget < 0) throw Error('Supply a cap in integer hundredths');
  const { W, H } = map,
    N = W * H,
    lib = L.catalog(o.n, o.library),
    pre = L.prepare(lib, o, null);
  const known = new Uint8Array(N),
    c = L.raster(map, known),
    reverse = new Map();
  const affected = new Map(),
    labels = new Map(),
    queue = new L.Queue();
  let repairs = 0;
  // Build the geometric reverse graph once, with an inverted sweep index.
  for (const s of lib.shapes)
    for (let p = 0; p < N; p++) {
      if (!L.fitsShape(s, p, W, H, c)) continue;
      const start = { s: s.id, p },
        from = p + s.id * N;
      function add(next) {
        const to = next.p + next.s * N;
        const edge = { from, to, next, dependencies: [], open: true };
        if (!reverse.has(to)) reverse.set(to, []);
        reverse.get(to).push(edge);
        for (const cell of new Set([...L.occupied(start, lib, W), ...L.sweep(start, next, lib, W)])) {
          if (!affected.has(cell)) affected.set(cell, []);
          affected.get(cell).push(edge);
        }
      }
      for (const d of [1, -1, W, -W]) {
        if (Math.abs(d) === 1 && Math.abs((p % W) - ((p + d) % W)) !== 1) continue;
        if (L.fitsShape(s, p + d, W, H, c)) add({ p: p + d, s: s.id, act: pre.cost.drives[s.id] });
      }
      for (const act of pre.cost.edges[s.id])
        if (L.clearSweep(act, p, W, H, known)) add({ p, s: act.to, act });
    }
  const goal = lib.home * N + map.goal;
  function label(id, e) {
    if (!labels.has(id)) labels.set(id, new Map());
    const row = labels.get(id);
    if (!row.has(e))
      row.set(e, { id, e, g: Infinity, rhs: Infinity, incoming: [], children: [], version: 0 });
    return row.get(e);
  }
  function update(x) {
    x.rhs = x.id === goal && x.e === 0 ? 0 : Infinity;
    x.best = null;
    for (const item of x.incoming) {
      const price = item.source.g + item.edge.next.act.J;
      if (item.edge.open && price < x.rhs) {
        x.best = item;
        x.rhs = price;
      }
    }
    x.version++;
    if (x.g !== x.rhs) queue.push({ f: Math.min(x.g, x.rhs), x, version: x.version });
  }
  update(label(goal, 0));
  function disclose(cells) {
    const dirty = new Set();
    for (const p of cells) {
      known[p] = 1;
      for (const edge of affected.get(p) || [])
        if (edge.open) {
          edge.open = false;
          for (const x of edge.dependencies) dirty.add(x);
        }
    }
    dirty.forEach(update);
  }
  function plan(start, cap) {
    if (cap > budget || cap < 0) throw Error('Cap outside initial range');
    const id = start.p + start.s * N;
    if ([start, { p: map.goal, s: lib.home }].some((q) => L.occupied(q, lib, W).some((p) => known[p])))
      return null;
    function target() {
      let best;
      for (const x of labels.get(id)?.values() || [])
        if (x.e <= cap && x.g < Infinity && (!best || x.g < best.g)) best = x;
      return best;
    }
    let best = target();
    while (queue.v.length && (!best || queue.v[0].f <= best.g)) {
      const { x, version } = queue.pop();
      if (x.version !== version) continue;
      repairs++;
      if (x.g > x.rhs) {
        x.g = x.rhs;
        if (!x.built) {
          x.built = true;
          for (const edge of reverse.get(x.id) || [])
            if (edge.open && x.e + edge.next.act.E <= budget) {
              const child = label(edge.from, x.e + edge.next.act.E);
              child.incoming.push({ edge, source: x });
              edge.dependencies.push(child);
              x.children.push(child);
            }
        }
      } else {
        x.g = Infinity;
        update(x);
      }
      x.children.forEach(update);
      if (x.id === id) best = target();
    }
    if (!best) return null;
    const path = [];
    for (let x = best; x.id !== goal; x = x.best.source) {
      assert(x.best.edge.open && x.g === x.rhs);
      path.push(x.best.edge.next);
    }
    return { J: best.g, E: best.e, path, repairs };
  }
  return { disclose, plan };
}
function demo() {
  const W = 9,
    H = 6,
    map = { W, H, start: 2 * W, goal: 2 * W + 7, walls: Array(W * H).fill(0) };
  const o = { ...L.defaults, n: 4, policy: 'zero', anchors: 'fixed' },
    lib = L.catalog(4);
  const solver = incremental(map, o, 400),
    costs = L.prepare(lib, o, null),
    rows = [];
  let start = { p: map.start, s: lib.home },
    cap = 400;
  for (const cells of [[], [W * 2 + 5], [W * 3 + 5], [W + 5], [5], [W * 4 + 5]]) {
    solver.disclose(cells);
    for (const cell of cells) map.walls[cell] = 1;
    const answer = solver.plan(start, cap);
    const check = L.search(map, map.walls, lib, o, costs, start, cap);
    const score = check.reason === 'solved' ? check.plan.reduce((a, q) => a + q.act.J, 0) : Infinity;
    assert.equal(answer?.J ?? Infinity, score);
    rows.push({ start: start.p, cap, score, repairs: answer?.repairs });
    if (answer?.path.length) {
      const next = answer.path[0];
      cap -= next.act.E;
      start = next;
    }
  }
  return rows;
}
if (require.main === module) console.table(demo());
module.exports = { incremental, demo };
