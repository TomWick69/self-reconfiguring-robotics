'use strict';
// Online variants for static, partially observed Lab missions in study
// units. Never use the hidden occupancy to rank a sensing action.
const L = require('../src/engine');
function explore({ map, options }, strategy = 'reserve') {
  const o = { ...L.defaults, ...options };
  L.validate(map, o);
  if (
    !o.vision ||
    o.physics ||
    o.failure ||
    o.shutter ||
    o.initial !== 'compact' ||
    o.library !== 'full' ||
    o.anchors === 'shift' ||
    !['reserve', 'peek', 'optimistic'].includes(strategy)
  )
    throw Error('Expected a compact static study mission with partial sensing and fixed anchors');
  const { W, H, walls } = map,
    N = W * H,
    lib = L.catalog(o.n),
    pre = L.prepare(lib, o, null);
  const seen = new Uint8Array(N),
    known = new Uint8Array(N),
    fields = new Map(),
    probed = new Set();
  const budget = Math.round(o.battery * 100),
    trail = [],
    frames = [];
  let state = { p: map.start, s: lib.home },
    energy = 0,
    reserve = 0,
    calls = 0,
    peeks = 0,
    plan = [];
  const sweep = (a, b) => L.sweep(a, b, lib, W);
  function reverse(a, b) {
    if (b.act.D) return { ...a, act: pre.cost.drives[b.s] };
    const path = b.act.trace.slice().reverse();
    const back = pre.cost.edges[b.s].find(
      (e) =>
        e.to === a.s &&
        e.trace.length === path.length &&
        e.trace.every((v, i) => v.via === path[i].via && v.to === path[i].from),
    );
    if (!back) throw Error('Missing reverse witness');
    return { p: a.p, s: a.s, act: back };
  }
  function move(next) {
    if (sweep(state, next).some((v) => !seen[v] || walls[v]) || energy + next.act.E > budget)
      throw Error('Unverified exploration step');
    energy += next.act.E;
    state = next;
    frames.push({ p: state.p, s: state.s, E: energy });
  }
  function end(reason) {
    return { strategy, reason, energy: energy / 100, calls, peeks, frames };
  }
  function retreat() {
    while (trail.length) move(trail.pop());
    return end('returned to start');
  }
  // Price one reversible side probe. Estimate gain on the known map and
  // require that both the planned route and a retreat remain affordable.
  function peek() {
    const code = state.s * N + state.p;
    if (probed.has(code) || peeks >= 8) return;
    probed.add(code);
    const candidates = pre.cost.edges[state.s]
      .filter((a) => a.steps <= 4 && L.clearSweep(a, state.p, W, H, known))
      .map((act) => ({ p: state.p, s: act.to, act }));
    const raster = L.raster(map, known);
    for (const d of [1, -1, W, -W]) {
      const p = state.p + d;
      if (Math.abs(d) === 1 && Math.abs((p % W) - (state.p % W)) !== 1) continue;
      if (L.fitsShape(lib.shapes[state.s], p, W, H, raster))
        candidates.push({ p, s: state.s, act: pre.cost.drives[state.s] });
    }
    let best,
      rate = 0;
    const after = seen.slice();
    L.observe(plan[0], lib, map, o.vision, after, known.slice(), known, o.sensing);
    const remaining = plan.reduce((n, a) => n + a.act.E, 0);
    for (const next of candidates) {
      if (sweep(state, next).some((p) => !seen[p] || known[p])) continue;
      const back = reverse(state, next),
        cost = next.act.E + back.act.E;
      if (cost + energy + Math.max(remaining, reserve) > budget) continue;
      const { added } = L.observe(
        next,
        lib,
        map,
        o.vision,
        after.slice(),
        known.slice(),
        known,
        o.sensing,
      );
      const gain = added.length / cost;
      if (added.length >= o.vision && gain > rate) {
        rate = gain;
        best = [next, back];
      }
    }
    return best;
  }
  for (let tick = 0; tick < 1500; tick++) {
    const { found } = L.observe(state, lib, map, o.vision, seen, known, walls, o.sensing);
    if (state.p === map.goal && state.s === lib.home) return end('solved');
    if (found.length && plan.some((x, i) => sweep(i ? plan[i - 1] : state, x).some((p) => known[p])))
      plan = [];
    if (!plan.length) {
      calls++;
      const result = L.search(map, known, lib, o, pre, state, budget - energy, null, null, fields);
      plan = result.plan;
      if (!plan.length) return strategy === 'optimistic' ? end(result.reason) : retreat();
      const probe = strategy === 'peek' && peek();
      if (probe) {
        move(probe[0]);
        L.observe(state, lib, map, o.vision, seen, known, walls, o.sensing);
        move(probe[1]);
        peeks++;
        plan = [];
        continue;
      }
    }
    const next = plan[0],
      back = reverse(state, next);
    // Release the return guarantee only once every remaining sweep is
    // verified. With static walls this is a certificate of safe arrival.
    if (strategy !== 'optimistic' && energy + next.act.E + reserve + back.act.E > budget) {
      if (plan.some((x, i) => sweep(i ? plan[i - 1] : state, x).some((p) => !seen[p]))) return retreat();
      for (const step of plan) move(step);
      return end('solved');
    }
    trail.push(back);
    reserve += back.act.E;
    move(plan.shift());
  }
  return end('episode limit');
}
if (require.main === module) {
  const mission = require('../examples/clutter-106.json');
  const rows = [];
  for (const vision of [2, 5])
    for (const policy of ['optimistic', 'reserve', 'peek']) {
      const result = explore({ ...mission, options: { ...mission.options, vision } }, policy);
      const { frames, ...summary } = result;
      rows.push({ vision, ...summary, actions: frames.length });
    }
  console.table(rows);
}
module.exports = { explore };
