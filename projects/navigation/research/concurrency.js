'use strict';
// A separate Atlas adapter. Retain socket identities, and reserve disjoint
// swept voxels throughout a simultaneous guide move and its translation.
const F = require('../src/families');
const { Queue } = require('../src/engine');
const { resultants, ratings } = require('../src/loads.mjs');
const plus = (x, y) => x.map((v, k) => v + y[k]);
const delta = (x, y) => x.map((v, k) => v - y[k]);
const zero = [0, 0, 0];
function groups(mode, modes, width) {
  const results = [];
  function visit(start, moves, reserved) {
    if (moves.length) {
      const body = mode.body.slice();
      for (const { id, path } of moves) body[id] = path.at(-1);
      const s = modes.findIndex((q) => String(q.body) === String(body));
      if (s >= 0)
        results.push({ s, moves, sweep: [...mode.body, ...moves.flatMap((q) => q.path.slice(1))] });
    }
    for (let j = start; j < mode.actions.length; j++) {
      const a = mode.actions[j];
      const ids = a.kind === 'pair' ? [3, 4] : [a.pod];
      if (moves.length + ids.length > width) continue;
      const batch = ids.map((id, k) => ({
        id,
        path: [mode.body[id], ...a.sweep.slice(k, k + 1), modes[a.to].body[id]],
        E: a.E / ids.length,
        T: a.T,
      }));
      const used = new Set(reserved);
      let ok = true;
      for (const move of batch)
        for (const q of move.path) {
          if (used.has(String(q))) ok = false;
          used.add(String(q));
        }
      if (ok) visit(j + 1, [...moves, ...batch], used);
    }
  }
  visit(0, [], new Set());
  return results;
}

// A synchronized leg progresses as 3u²-2u³. The base follows one smooth
// translation. Independent signs and endpoints bound their summed loads.
function envelope(mode, moves, d, T, settings) {
  const legs = Math.max(1, ...moves.map((q) => q.path.length - 1));
  const moving = moves.map((q) => q.id);
  const rating = ratings[settings.rating];
  let margin = Infinity;
  const at = (q, k) => q.path[Math.min(q.path.length - 1, k)];
  for (let leg = 0; leg < legs; leg++)
    for (const k of [leg, leg + 1]) {
      const body = mode.body.slice();
      for (const q of moves) body[q.id] = at(q, k);
      const scale = (6 * settings.pitch) / (9.81 * (T * settings.seconds) ** 2);
      for (const base of [-1, 1])
        for (const guide of [-1, 1]) {
          const acc = body.map(() => d.map((v) => v * base * scale));
          for (const q of moves)
            acc[q.id] = plus(
              acc[q.id],
              delta(at(q, leg + 1), at(q, leg)).map((x) => x * legs * legs * guide * scale),
            );
          const r = resultants(body, moving, acc, settings);
          if (
            r.grip > settings.grip ||
            r.force > rating.force ||
            r.moment > rating.moment ||
            r.hub > 2 * rating.moment
          )
            return -Infinity;
          margin = Math.min(margin, r.margin);
        }
    }
  return margin;
}
function schedule(map, options = {}) {
  const settings = {
    width: 2,
    overlap: true,
    peak: Infinity,
    pitch: 0.1,
    seconds: 0.4,
    pad: 0.45,
    massRatio: 1,
    grip: 0.5,
    rating: 'heavy',
    ...options,
  };
  const task = F.compile(map),
    { m, g, N, poses } = task;
  if (!m.spine) throw Error('Requires a spine layout');
  const arcs = task.arcs.map(() => []);
  for (const [s, mode] of m.modes.entries()) {
    const batches = [{ s, moves: [], sweep: mode.body }, ...groups(mode, m.modes, settings.width)];
    for (const batch of batches) {
      const { moves, s: to, sweep } = batch;
      const drives = moves.length ? [null] : [];
      if (!moves.length || settings.overlap)
        for (const d of mode.driving) {
          drives.push({ d, E: 1, T: 3 }, { d, E: 3, T: 1 });
        }
      for (const drive of drives) {
        const d = drive?.d || zero,
          components = drive ? [...moves, drive] : moves;
        const T = Math.max(...components.map((q) => q.T)),
          E = components.reduce((n, q) => n + q.E, 0);
        // Each channel uses a normalized triangular power pulse over its
        // nominal service time. Bound coincident peaks by their sum.
        const peak = components.reduce((n, q) => n + (2 * q.E) / q.T, 0);
        if (peak > settings.peak) continue;
        const margin = envelope(mode, moves, d, T, settings);
        if (!(margin > 1e-9)) continue;
        const debit = mode.body.map(() => 2 * (drive?.E || 0));
        for (const q of moves) debit[q.id] += 10 * q.E;
        const act = { D: +!!drive, E, T, J: E + 2 * T, peak, margin, debit, moves, d };
        for (let p = 0; p < N; p++)
          if (poses[s][p]) {
            const q = g.offset(p, d);
            if (poses[to][q] && g.clear(p, sweep) && g.clear(q, sweep))
              arcs[s * N + p].push({ s: to, p: q, act });
          }
      }
    }
  }
  return { ...task, arcs, constrained: true };
}

// Exact lower quantile of the number of retries before n independent
// successes. The retry reserve belongs to a separate common latch supply.
function retries(n, fail, confidence) {
  if (!n || !fail) return 0;
  let p = (1 - fail) ** n,
    sum = p,
    k = 0;
  while (sum < confidence) {
    if (!p || k >= 10000) return Infinity;
    p *= (fail * (n + k)) / (k + 1);
    sum += p;
    k++;
  }
  return k;
}
function vectorSolve(
  task,
  { budget = 40, cell = Infinity, fail = 0, confidence = 0.95, retryE = 1, limit = 250000 } = {},
) {
  if (
    !(
      fail >= 0 &&
      fail < 1 &&
      confidence > 0 &&
      confidence < 1 &&
      retryE >= 0 &&
      budget >= 0 &&
      cell >= 0
    )
  )
    throw Error('Invalid resource or reliability limit');
  const { map, N, arcs, m } = task;
  const q = new Queue(),
    rows = new Map(),
    cache = [0];
  const dominates = (a, b) =>
    a.f <= b.f && a.E <= b.E && a.n <= b.n && a.use.every((x, i) => x <= b.use[i]);
  function push(x) {
    const k = (cache[x.n] ??= retries(x.n, fail, confidence));
    if (x.E + k * retryE > budget || x.use.some((v) => v > cell * 10)) return;
    const row = rows.get(x.id) || [];
    if (row.some((a) => dominates(a, x))) return;
    for (const a of row) if (dominates(x, a)) a.dead = true;
    rows.set(x.id, [...row.filter((a) => !a.dead), x]);
    q.push(x);
  }
  if (task.valid) push({ id: map.start, f: 0, E: 0, n: 0, use: m.modes[0].body.map(() => 0) });
  let expanded = 0;
  while (q.v.length) {
    const x = q.pop();
    if (x.dead) continue;
    if (x.id === map.goal) {
      const plan = [];
      for (let a = x; a.prev; a = a.prev) plan.push(a.edge);
      return {
        ok: true,
        J: x.f,
        E: x.E,
        T: (x.f - x.E) / 2,
        energy: x.use.map((v) => v / 10),
        reserve: cache[x.n] * retryE,
        expanded,
        plan: plan.reverse(),
      };
    }
    if (++expanded > limit) return { ok: false, reason: 'limit', expanded };
    for (const edge of arcs[x.id]) {
      const a = edge.act;
      push({
        id: edge.s * N + edge.p,
        f: x.f + a.J,
        E: x.E + a.E,
        n: x.n + (fail ? a.moves.length : 0),
        use: x.use.map((v, i) => v + a.debit[i]),
        prev: x,
        edge,
      });
    }
  }
  return { ok: false, reason: 'infeasible', expanded };
}
// A longer fixed rail admits more than two simultaneous shuttles.
// Each input is a unit-cell guide witness for a separate powered pod.
// Optimize batches exactly. An idle pod stays at its current socket, so
// a route blocked by that pod may become available after it has moved.
function batches(core, guides, { width = guides.length, peak = Infinity } = {}) {
  const n = guides.length;
  if (n > 12) throw Error('This subset experiment supports at most 12 shuttles');
  const distance = (a, b) => delta(a, b).reduce((sum, v) => sum + Math.abs(v), 0);
  const connected = new Set([0]);
  for (const i of connected)
    core.forEach((v, j) => {
      if (distance(v, core[i]) === 1) connected.add(j);
    });
  if (!core.length || connected.size !== core.length || new Set(core.map(String)).size !== core.length)
    throw Error('Rail must be connected and have distinct cells');
  for (const { path, T, E } of guides) {
    if (
      !(T > 0 && E >= 0 && path.length >= 2) ||
      path.some(
        (p, i) =>
          p.length !== 3 ||
          !p.every(Number.isInteger) ||
          !core.some((v) => distance(v, p) === 1) ||
          core.some((v) => distance(v, p) === 0) ||
          (i && distance(p, path[i - 1]) !== 1),
      )
    )
      throw Error('Every guide step needs a free face along the fixed rail');
  }
  for (const i of [0, -1])
    if (new Set(guides.map((a) => String(a.path.at(i)))).size !== n)
      throw Error('Duplicate occupied socket');
  const end = (1 << n) - 1,
    best = [{ time: 0, steps: [] }];
  for (let done = 0; done < end; done++)
    if (best[done]) {
      const pending = end ^ done;
      for (let group = pending; group; group = (group - 1) & pending) {
        const taken = new Set(),
          ids = [];
        let load = 0,
          time = 0,
          valid = true;
        for (const [j, { path, E, T }] of guides.entries()) {
          const selected = group & (1 << j);
          if (selected) {
            ids.push(j);
            load += (2 * E) / T;
            time = Math.max(time, T);
          }
          for (const p of selected ? path : [path.at(done & (1 << j) ? -1 : 0)]) {
            if (taken.has(String(p))) valid = false;
            taken.add(String(p));
          }
        }
        if (!valid || ids.length > width || load > peak) continue;
        const next = done | group,
          finish = best[done].time + time;
        if (!best[next] || finish < best[next].time)
          best[next] = { time: finish, steps: [...best[done].steps, { ids, time, load }] };
      }
    }
  return best[end] || null;
}
function railExample(peak) {
  const core = Array.from({ length: 8 }, (_, i) => [i, 0, 0]);
  const guides = [0, 2, 4, 6].map((x) => ({
    path: [
      [x, 1, 0],
      [x + 1, 1, 0],
    ],
    E: 1,
    T: 2,
  }));
  return batches(core, guides, { peak });
}
if (require.main === module) {
  console.table([1, 2, 4].map((peak) => ({ peak, shuttles: 4, time: railExample(peak).time })));

  const table = [];
  for (const key of ['compass', 'saddle', 'switchback'])
    for (const [width, overlap, peak, cell, fail] of [
      [1, false, 8, 20, 0],
      [2, false, 8, 20, 0],
      [2, true, 8, 20, 0],
      [2, true, 4, 20, 0],
      [2, true, 8, 8, 0],
      [2, true, 8, 20, 0.2],
    ]) {
      const task = schedule(F.world(key, 'slot', 0), { width, overlap, peak });
      const { plan, ...result } = vectorSolve(task, { cell, fail });
      table.push({
        key,
        width,
        overlap,
        peak,
        cell,
        fail,
        ...result,
        energy: result.energy?.join('/'),
        paired: plan?.filter((a) => a.act.moves.length > 1).length,
        moving: plan?.filter((a) => a.act.D && a.act.moves.length).length,
      });
    }
  console.table(table);
}
module.exports = { schedule, vectorSolve, retries, batches, railExample };
