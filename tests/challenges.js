'use strict';
const assert = require('node:assert/strict');
const L = require('../src/engine');
const F = require('../src/families');
const { compute } = require('../src/planning.js');
const audit = require('./audit');
const { replay } = require('./family-audit');

// Check the actual footprints at every cell boundary, independent of the
// planner's per-shape column cache. Include the interior of cruise strokes.
function checkCrossings(map, frames, offsets) {
  const { W, H } = map;
  const { decks, locks, belts } = L.courses.equipment(map, offsets(0).length);
  const visited = new Set();
  const inside = (r, [x, y]) => x >= r.x && x <= r.end && y >= r.top && y <= r.bottom;
  let prior = frames[0].p,
    last = [];
  for (const { p, s, act } of frames) {
    const steps = act?.D || 1;
    const delta = (p - prior) / steps;
    for (let i = 0; i < steps; i++) {
      const next = prior + delta;
      const x = next % W,
        y = Math.floor(next / W) % H,
        z = Math.floor(next / (W * H));
      const cells = offsets(s).map(([u, v, h = 0]) => [x + u, y + v, z + h]);
      for (const gate of locks) {
        if (gate.x !== x) continue;
        for (const pad of gate.pads) assert(cells.some((v) => String(v) === String(pad)));
        visited.add(gate);
      }
      for (const deck of decks) {
        const load = cells.filter((v) => inside(deck, v));
        if (!load.length) continue;
        assert(act.D);
        for (const [u] of load) assert(load.filter(([v]) => v === u).length <= deck.limit);
        visited.add(deck);
      }
      for (const belt of belts) {
        if (![...last, ...cells].some((v) => inside(belt, v))) continue;
        assert.equal(delta - (act.dz || 0) * W * H, belt.dir);
        assert(new Set(cells.map(([u]) => u)).size >= belt.span);
        visited.add(belt);
      }
      prior = next;
      last = cells;
    }
  }
  assert.equal(visited.size, decks.length + locks.length + Number(belts.length > 0));
}
let atlas = 0,
  lab = 0;
for (const kind of ['tide', 'relay', 'freight']) {
  for (let seed = 0; seed < 6; seed++) {
    for (const key of Object.keys(F.names)) {
      const map = F.world(key, kind, seed);
      const task = F.compile(map),
        result = F.solve(task, 40);
      const locked = F.solve(task, 40, { fixed: true });
      assert(result.ok, [kind, key, seed].join('/'));
      assert(result.plan.some(({ act }) => !act.D && act.kind !== 'turn'));
      replay(task, result, 40);
      checkCrossings(map, [{ p: map.start, s: 0 }, ...result.plan], (s) => task.m.modes[s].body);
      if (!seed) {
        assert.equal(result.J, F.solve(task, 40, { zero: true }).J);
        // Same masonry, electronics off. The default rigid pose can pass.
        assert(F.solve(F.compile({ ...map, kind: 'open' }), 40, { fixed: true }).ok);
      }
      assert.equal(locked.ok, kind === 'freight');
      if (locked.ok) {
        replay(task, locked, 40);
        assert(locked.D > result.D && locked.J > result.J);
      }
      if (key === 'cube') assert(result.plan.some(({ act }) => act.dz === 1));
      atlas++;
    }
    const map = L.scenario(kind, seed);
    for (const profile of Object.keys(L.profiles)) {
      const { frames, metrics, ok, fixed, options } = compute(
        {
          type: 'lab',
          map,
          o: { profile, policy: 'coupled' },
        },
        () => {},
      );
      assert(ok && metrics.transfers > 0);
      assert.equal(fixed.ok, kind === 'freight');
      if (fixed.ok) assert(fixed.metrics.D > metrics.D && fixed.metrics.J > metrics.J);
      const lib = L.catalog(options.n);
      checkCrossings(map, frames, (s) => lib.shapes[s].cells.map(L.xy));
      lab++;
    }
  }
  const map = L.scenario(kind);
  const cruise = L.simulate(map, { policy: 'coupled', physics: {}, cruise: true });
  assert(cruise.ok && cruise.frames.some((f) => f.act?.D > 1));
  audit(map, cruise);
  checkCrossings(map, cruise.frames, (s) => L.catalog(12).shapes[s].cells.map(L.xy));
  const small = L.simulate(map, { n: 4, policy: 'coupled' });
  assert(small.ok && small.metrics.transfers);
  assert.equal(small.metrics.J, L.simulate(map, { n: 4, policy: 'zero' }).metrics.J);
}

// A belt rejects a reversal even when the full shape fits. Replaying with
// another spine must retain the original station's sensor locations.
const freight = F.world('track', 'freight');
const t = F.compile(freight);
const p = 11 + freight.W * 5;
const row = t.arcs[t.N + p];
assert(row.some((a) => a.p === p + 1));
assert(row.every((a) => a.p === p + 1 && a.act.D));
const relay = F.world('switchback', 'relay', 2);
const alternate = F.world('cradle', 'relay', 2, relay.layout);
assert.deepEqual(L.courses.equipment(relay), L.courses.equipment(alternate));
assert(!F.solve(F.compile(alternate), 40).ok);
assert.throws(() => F.world('track', 'relay', 6));
assert.throws(() => F.world('hex', 'relay', 1, 'hinge'));
console.log(
  'Smart obstacles passed across',
  atlas,
  'Atlas and',
  lab,
  'Lab missions plus cruise and small bodies.',
);
