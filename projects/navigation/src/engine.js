/* Lattice Lab | deterministic browser + Node planning kernel. No dependencies. */
(function (root) {
  'use strict';
  const dynamics =
    typeof module !== 'undefined' && module.exports ? require('./dynamics') : root.Dynamics;
  const courses =
    typeof module !== 'undefined' && module.exports ? require('./challenges') : root.Challenges;
  const S = 64,
    dirs = [1, S, -1, -S],
    xy = (p) => [p - S * Math.floor((p + 24) / S), Math.floor((p + 24) / S)];
  const key = (x, y) => x + S * y;
  class Queue {
    constructor(less = (a, b) => a.f < b.f) {
      this.v = [];
      this.less = less;
    }
    push(a) {
      let i = this.v.length;
      this.v.push(a);
      while (i > 0) {
        const j = (i - 1) >> 1;
        if (!this.less(a, this.v[j])) break;
        this.v[i] = this.v[j];
        i = j;
      }
      this.v[i] = a;
    }
    pop() {
      const v = this.v,
        b = v[0],
        e = v.pop();
      if (v.length) {
        let i = 0,
          j = 1;
        while (j < v.length) {
          if (j + 1 < v.length && this.less(v[j + 1], v[j])) j++;
          if (!this.less(v[j], e)) break;
          v[i] = v[j];
          i = j;
          j = 2 * i + 1;
        }
        v[i] = e;
      }
      return b;
    }
  }
  const profiles = {
    rover: { name: 'Omni rover', drive: 7, step: 12, attach: 8, detach: 6, time: 100 },
    cargo: { name: 'Cargo crawler', drive: 12, step: 8, attach: 5, detach: 5, time: 155 },
    latch: { name: 'Magnetic train', drive: 4, step: 19, attach: 25, detach: 18, time: 80 },
  };
  const defaults = {
    n: 12,
    profile: 'rover',
    policy: 'joint',
    vision: 0,
    battery: 200,
    weights: [1, 4, 2, 1],
    failure: 0,
    shutter: 0,
    initial: 'compact',
    library: 'full',
    limit: 350000,
    physics: null,
    cruise: false,
    sensing: 'ray',
    clock: 'actions',
    anchors: 'auto',
    traces: 'all',
  };
  function connected(a) {
    if (!a.length) return false;
    const rem = new Set(a),
      q = [a[0]];
    rem.delete(a[0]);
    for (const p of q) for (const d of dirs) if (rem.delete(p + d)) q.push(p + d);
    return rem.size === 0;
  }
  function* partitions(n, cap = n, prefix = []) {
    if (!n) {
      yield prefix;
      return;
    }
    for (let a = Math.min(cap, n); a; a--) yield* partitions(n - a, a, prefix.concat(a));
  }
  function pack(n, w = Math.ceil(Math.sqrt(n))) {
    const a = [];
    while (n > 0) {
      a.push(Math.min(w, n));
      n -= w;
    }
    return a;
  }
  function transpose(rows) {
    return Array.from({ length: rows[0] }, (_, x) => rows.filter((w) => w > x).length);
  }
  function shape(rows, id = 0) {
    const cells = rows.flatMap((w, y) => Array.from({ length: w }, (_, x) => key(x, y)));
    return {
      id,
      sum: null,
      rows,
      cells,
      w: rows[0],
      h: rows.length,
      fragile: +cells.some((p) => !connected(cells.filter((c) => c !== p))),
      square: rows.filter((w, i) => w >= i + 1).length,
      edges: [],
    };
  }
  // A module moves along an exposed pair of faces, or around a convex corner.
  // At a corner the path visits the empty outer cell. Its inner corner touches
  // the stationary support. Parent arcs retain this cell for validation/playback.
  function perimeter(core, start, end) {
    const c = new Set(core),
      q = new Queue(),
      seen = new Map();
    q.push({ p: start, f: 0, prev: null });
    seen.set(start, 0);
    while (q.v.length) {
      const top = q.pop(),
        p = top.p;
      if (top.f !== seen.get(p)) continue;
      if (p === end) {
        const trace = [];
        for (let a = top; a.prev; a = a.prev)
          trace.push({ from: a.prev.p, to: a.p, via: a.via, support: a.support });
        return trace.reverse();
      }
      for (const d of dirs) {
        const support = p + d;
        if (!c.has(support)) continue;
        for (const t of Math.abs(d) === 1 ? [S, -S] : [1, -1]) {
          if (c.has(p + t)) continue;
          const slide = c.has(support + t),
            to = slide ? p + t : support + t;
          const f = top.f + (slide ? 1 : 2);
          if ((seen.get(to) ?? Infinity) <= f) continue;
          seen.set(to, f);
          q.push({ f, p: to, via: slide ? null : p + t, support, prev: top });
        }
      }
    }
    return null;
  }
  // Enumerate all ways that never stop in the same cell twice. Stopping there again would close a
  // loop of nonnegative cost, so leaving the loop out keeps the way feasible. The empty outer cell
  // of a corner may still be passed twice, for example at a niche that is one cell wide. Keep the
  // original shortest witness first for deterministic study replay.
  function* routes(core, start, end, limit, first) {
    const c = new Set(core),
      visited = new Set([start]),
      path = [];
    function* visit(p, length) {
      if (p === end) {
        if (
          !first ||
          first.length !== path.length ||
          path.some((t, i) => t.to !== first[i].to || t.via !== first[i].via)
        )
          yield path.map((t) => ({ ...t }));
        return;
      }
      // Between two walls the same slide has two supports. It is one way, not two.
      const tried = new Set();
      for (const d of dirs) {
        const support = p + d;
        if (!c.has(support)) continue;
        for (const t of Math.abs(d) === 1 ? [S, -S] : [1, -1]) {
          if (c.has(p + t)) continue;
          const slide = c.has(support + t),
            to = slide ? p + t : support + t;
          const n = length + (slide ? 1 : 2);
          if (visited.has(to) || n > limit || (slide && tried.has(to))) continue;
          if (slide) tried.add(to);
          visited.add(to);
          path.push({ from: p, to, via: slide ? null : p + t, support });
          yield* visit(to, n);
          path.pop();
          visited.delete(to);
        }
      }
    }
    yield* visit(start, 0);
  }
  // A catalog of connected shapes has many transfers and few different steps. Share equal cells
  // and equal steps between them, which saves most of the memory.
  const cellsSeen = new Map(),
    stepsSeen = new Map();
  function shared(cache, key, make) {
    let v = cache.get(key);
    if (!v) cache.set(key, (v = make()));
    return v;
  }
  /** The same way in the other direction. */
  function reversed(path) {
    return path
      .map((t) => ({
        from: t.to,
        to: t.from,
        via: t.via,
        support: t.via === null ? t.support + t.to - t.from : t.support,
      }))
      .reverse();
  }
  function arc(a, b, core, trace, shift = 0, alternate = false) {
    const c = new Set(core),
      sweep = new Set();
    let attach = 0,
      detach = 0,
      turns = 0;
    trace = trace.map(({ from, to, via, support }) => {
      if (via !== null) {
        turns++;
        sweep.add(via);
      }
      sweep.add(to);
      const before = dirs.map((d) => from + d).filter((x) => c.has(x));
      const after = dirs.map((d) => to + d).filter((x) => c.has(x));
      // Retain the common corner tether. Sliding transfers all contacts.
      const gain = after.filter((x) => !before.includes(x)).length,
        loss = before.filter((x) => !after.includes(x)).length;
      attach += gain;
      detach += loss;
      return shared(stepsSeen, [from, to, via, support, gain, loss].join(), () => ({
        from,
        to,
        via,
        support,
        attach: gain,
        detach: loss,
      }));
    });
    a.edges.push({
      to: b.id,
      shift,
      alternate,
      fromCell: trace[0].from,
      toCell: trace.at(-1).to,
      sweep: Array.from(sweep, (v) => shared(cellsSeen, v, () => xy(v))),
      steps: trace.length + turns,
      turns,
      attach,
      detach,
      trace,
    });
  }
  // Fixed polyominoes. Anchor the leftmost occupied cell of the top row.
  // Lower rows may extend to its left. Each orientation is a distinct state.
  function polyominoes(n) {
    if (n > 8) throw Error('Connected shapes support 4 to 8 modules.');
    let bodies = [[0]];
    for (let size = 1; size < n; size++) {
      const next = new Map();
      for (const cells of bodies)
        for (const p of cells)
          for (const d of dirs) {
            if (cells.includes(p + d)) continue;
            const extended = [...cells, p + d].sort((a, b) => a - b);
            const normalized = extended.map((x) => x - extended[0]);
            next.set(normalized.join(','), normalized);
          }
      bodies = [...next.values()];
    }
    return bodies.map((cells, id) => {
      const coords = cells.map(xy),
        xs = coords.map((p) => p[0]),
        h = xy(cells.at(-1))[1] + 1;
      const rows = Array.from({ length: h }, (_, j) => coords.filter(([, y]) => y === j).length);
      return {
        id,
        sum: null,
        cells,
        coords,
        rows,
        w: Math.max(...xs) - Math.min(...xs) + 1,
        h,
        edges: [],
        fragile: +cells.some((p) => !connected(cells.filter((v) => v !== p))),
      };
    });
  }
  const catalogs = new Map();
  function catalog(n, library = 'full', shifting = false) {
    if (!Number.isInteger(n) || n < 4 || n > 24) throw Error('Select 4 to 24 modules.');
    const tag = n + '/' + library + '/' + shifting;
    if (catalogs.has(tag)) return catalogs.get(tag);
    const rows = pack(n),
      all = [...partitions(n)].filter((r) => library !== 'horizontal' || r.length <= rows.length);
    const general = library === 'poly';
    const shapes = general ? polyominoes(n) : all.map(shape);
    const idOf = (r) =>
      general
        ? shapes.findIndex((a) => String(a.cells) === String(shape(r).cells))
        : all.findIndex((a) => String(a) === String(r));
    const lazy = general ? n > 6 : n > 16;
    const limit = library === 'short' ? 4 : Infinity;
    const cores = new Map();
    // Index the stationary backbone in its own coordinate system. Matching
    // two copies determines the exact translation of the destination anchor.
    if (shifting || lazy) {
      const byShape = shapes.map(() => []);
      for (const a of shapes)
        for (const p of a.cells) {
          const core = a.cells.filter((v) => v !== p);
          if (!connected(core)) continue;
          const origin = shifting ? core[0] : 0;
          const tag = core.map((v) => v - origin).join('.');
          if (!cores.has(tag)) cores.set(tag, []);
          const group = cores.get(tag);
          group.push({ a, p, origin });
          byShape[a.id].push({ group, p, origin });
        }
      for (const a of shapes) {
        const compile = () => {
          const out = { edges: [] };
          for (const { group, p, origin } of byShape[a.id]) {
            const core = a.cells.filter((v) => v !== p);
            for (const { a: b, p: q, origin: z } of group) {
              const shift = origin - z,
                end = q + shift;
              if (end === p) continue;
              // Re-anchoring may span a long top-row overhang in polyominoes.
              // Partition anchors only move to an adjacent rail cell.
              // Look for the shortest way in one direction only. The other transfer
              // takes the same way back, also where several ways are equally short.
              const back = b.id < a.id || (b.id === a.id && shift < 0);
              const found = back ? perimeter(core, end, p) : perimeter(core, p, end);
              if (!found || found.reduce((l, t) => l + (t.via === null ? 1 : 2), 0) > limit)
                continue;
              const path = back ? reversed(found) : found;
              arc(out, b, core, path, shift);
              for (const alt of routes(core, p, end, limit, path))
                arc(out, b, core, alt, shift, true);
            }
          }
          return out.edges;
        };
        let edges;
        Object.defineProperty(a, 'edges', { get: () => (edges ??= compile()) });
      }
    } else
      for (const a of shapes)
        for (const p of general
          ? a.cells
          : a.rows.flatMap((w, y) => (w === a.rows[y + 1] ? [] : [key(w - 1, y)]))) {
          const core = a.cells.filter((v) => v !== p),
            tag = core.join('.');
          if (general && !connected(core)) continue;
          if (!cores.has(tag)) cores.set(tag, []);
          for (const [b, q] of cores.get(tag)) {
            const path = perimeter(core, p, q);
            if (!path) continue;
            // The short-reach machine must fully dock after at most four cell
            // steps. A corner uses two steps. All larger transfers are unavailable.
            if (library === 'short' && path.reduce((n, t) => n + (t.via === null ? 1 : 2), 0) > 4)
              continue;
            const add = (path, alternate) => {
              arc(a, b, core, path, 0, alternate);
              arc(b, a, core, reversed(path), 0, alternate);
            };
            add(path, false);
            for (const alt of routes(core, p, q, limit, path)) add(alt, true);
          }
          cores.get(tag).push([a, p]);
        }
    if (shifting)
      for (const shape of shapes) {
        shape.sum = shape.cells.reduce(
          ([x, y], q) => {
            const [i, j] = xy(q);
            return [x + i, y + j];
          },
          [0, 0],
        );
      }
    const lib = {
      general,
      shifting,
      lazy,
      shapes,
      home: idOf(rows),
      line: idOf([n]),
      slim: idOf(pack(n, Math.ceil(n / 2))),
      upright: idOf(transpose(rows)),
    };
    catalogs.set(tag, lib);
    return lib;
  }
  const score = (m, w) => m.D * 100 * w[0] + m.E * w[1] + m.T * w[2] + m.R * 100 * w[3];
  function costs(lib, opt, lock) {
    const p = profiles[opt.profile],
      w = opt.weights;
    const model = opt.physics ? dynamics.model(opt, lock !== null) : null;
    const drive = model
      ? dynamics.action(model, p, null)
      : { E: opt.n * p.drive + (lock === null ? 0 : 20), T: p.time };
    const drives = [],
      edges = [];
    for (const a of lib.shapes) {
      const m = { D: 1, ...drive, R: a.fragile };
      drives.push(drive ? { ...m, J: score(m, w) } : null);
      const price = () =>
        a.edges
          .filter(
            (t) =>
              (lib.shifting || t.fromCell !== lock) &&
              !model?.single.blocked &&
              (!t.alternate || opt.traces !== 'first'),
          )
          .map((t) => {
            const charge = model
              ? dynamics.action(model, p, t)
              : {
                  E: t.steps * p.step + t.attach * p.attach + t.detach * p.detach,
                  T: t.steps * 35 + 15 * (t.attach + t.detach),
                };
            const m = { D: 0, ...charge, R: t.turns };
            return { ...t, ...m, J: score(m, w) };
          });
      if (lib.lazy) {
        let row;
        Object.defineProperty(edges, a.id, { get: () => (row ??= price()) });
      } else edges.push(price());
    }
    // Every straight, unobstructed run is a stop-to-stop action. Shorter
    // prefixes remain legal to allow turns and transfers at any cell.
    let strokes;
    if (opt.cruise && model && drive) {
      strokes = [null, drive];
      for (let cells = 2; cells < 120; cells++) {
        const motion = dynamics.stroke(model.p, opt.n, opt.n - Number(lock !== null), cells);
        strokes.push(dynamics.action({ ...model, drive: motion }, p, null));
      }
    }
    const motion =
      strokes &&
      [0, 1].map((risk) =>
        strokes.map((stroke, D) => {
          if (!stroke) return null;
          const a = { ...stroke, D, R: D * risk };
          return { ...a, J: score(a, w) };
        }),
      );
    const single = model
      ? dynamics.action(model, p, { steps: 1, attach: 0, detach: 0 })
      : { E: p.step, T: 35 };
    // Ignore idle time rounding for a per-step lower bound on long transfers.
    const stepE = model
      ? single
        ? Math.floor(100 * (model.single.batteryWork + model.idle * model.single.duration))
        : 0
      : p.step;
    const stepT = model ? (single ? Math.floor(100 * model.single.duration) : 0) : 35;
    const step = { E: stepE, J: stepE * w[1] + stepT * w[2] };
    return { drives, edges, model, strokes: motion, step };
  }
  function distances(adj, seeds) {
    const d = new Float64Array(adj.length).fill(Infinity),
      q = new Queue();
    for (const [p, f] of seeds)
      if (f < d[p]) {
        d[p] = f;
        q.push({ p, f });
      }
    while (q.v.length) {
      const a = q.pop();
      if (a.f > d[a.p]) continue;
      for (const [p, c] of adj[a.p]) {
        const f = a.f + c;
        if (f >= d[p]) continue;
        d[p] = f;
        q.push({ p, f });
      }
    }
    return d;
  }
  // Fold the price of reaching the goal shape into a multi-source reverse search.
  function abstract(lib, cost, metric, enhanced, coupled) {
    const adj = lib.shapes.map(() => []),
      home = lib.shapes[lib.home];
    if (!lib.lazy) cost.edges.forEach((es, i) => es.forEach((e) => adj[e.to].push([i, e[metric]])));
    const end = lib.lazy ? new Float64Array(adj.length) : distances(adj, [[home.id, 0]]),
      bounds = {};
    if (enhanced)
      for (const k of ['h', 'w', 'square']) {
        bounds[k] = [null];
        for (let t = 1; t <= home[k]; t++) {
          const seeds = lib.shapes.filter((s) => s[k] === t).map((s) => [s.id, end[s.id]]);
          bounds[k].push(distances(adj, seeds));
        }
      }
    const pairs = [];
    if (coupled) {
      // A suffix must attain BOTH minimum dimensions. Charge the transfers
      // once by relaxing the two possible orders of those visits.
      function via(k, t, tail) {
        const seeds = [];
        for (const a of lib.shapes) if (a[k] === t) seeds.push([a.id, tail[a.id]]);
        return distances(adj, seeds);
      }
      for (let h = 1; h <= home.h; h++)
        for (let w = 1; w <= home.w; w++) {
          const hw = via('h', h, bounds.w[w]),
            wh = via('w', w, bounds.h[h]);
          for (let i = 0; i < hw.length; i++) hw[i] = Math.min(hw[i], wh[i]);
          pairs.push({ h, w, price: hw });
        }
    }
    let drive = cost.drives[0] ? Math.min(...cost.drives.map((x) => x[metric])) : 0;
    if (cost.strokes) {
      // Round down for a per-cell lower bound. Include the minimum risk.
      const risk = lib.shapes.some((s) => !s.fragile) ? 0 : 1;
      drive = Math.min(...cost.strokes[risk].slice(1).map((a) => Math.floor(a[metric] / a.D)));
    }
    const centroid = Math.min(drive / lib.shapes[0].cells.length, cost.step[metric]);
    if (lib.shifting) {
      // A single transfer may also pay for shape progress. Take the max
      // with the shape price below, never charge that action twice.
      if (lib.lazy) drive = 0;
      else
        for (const row of cost.edges)
          for (const a of row)
            if (a.shift) {
              const [x, y] = xy(a.shift);
              drive = Math.min(drive, a[metric] / (Math.abs(x) + Math.abs(y)));
            }
    }
    return { drive, end, bounds, pairs, centroid };
  }
  // Shape prices do not depend on occupancy. Keep the last few parameter
  // sets, including actuator state, so revisiting a setting is inexpensive.
  const priceCache = new WeakMap();
  function prepare(lib, opt, lock) {
    const regular = !lib.shifting && !lib.general && !lib.lazy,
      coupled = regular && opt.policy === 'coupled',
      enhanced = coupled || (regular && opt.policy === 'joint');
    let cache = priceCache.get(lib);
    if (!cache) priceCache.set(lib, (cache = new Map()));
    const tag = JSON.stringify([
      opt.n,
      opt.profile,
      profiles[opt.profile],
      opt.weights,
      lock,
      enhanced,
      coupled,
      opt.physics,
      opt.cruise,
      opt.traces,
    ]);
    if (cache.has(tag)) return cache.get(tag);
    const cost = costs(lib, opt, lock);
    const table = {
      cost,
      J: abstract(lib, cost, 'J', enhanced, coupled),
      E: abstract(lib, cost, 'E', enhanced, coupled),
    };
    if (cache.size >= 6) cache.delete(cache.keys().next().value);
    cache.set(tag, table);
    return table;
  }
  function raster(map, walls) {
    const { W, H } = map,
      N = W * H,
      right = new Uint8Array(N),
      down = new Uint8Array(N),
      square = new Uint8Array(N);
    for (let p = N - 1; p >= 0; p--)
      if (!walls[p]) {
        const next = (p + 1) % W;
        right[p] = 1 + (next ? right[p + 1] : 0);
        down[p] = 1 + (down[p + W] || 0);
        square[p] = Math.min(right[p], down[p], 1 + (next ? square[p + W + 1] || 0 : 0));
      }
    return { w: right, h: down, square };
  }
  function flood(W, H, goal, clear, t) {
    const d = new Int32Array(W * H).fill(1000000);
    if (clear[goal] < t) return d;
    const q = new Int32Array(W * H);
    let i = 0,
      j = 0;
    q[j++] = goal;
    d[goal] = 0;
    while (i < j) {
      const p = q[i++],
        x = p % W;
      for (let z = 0; z < 4; z++) {
        if ((z === 0 && x === W - 1) || (z === 2 && !x)) continue;
        const to = p + (z === 0 ? 1 : z === 1 ? W : z === 2 ? -1 : -W);
        if (clear[to] >= t && d[to] === 1000000) {
          d[to] = d[p] + 1;
          q[j++] = to;
        }
      }
    }
    return d;
  }
  // Repair a reverse distance field after observations delete clear cells.
  // Invalidate descendants of the deleted shortest-path DAG, then propagate
  // from its unaffected boundary. Masks that gain cells need a fresh flood.
  function repair(W, H, goal, clear, t, cache, key) {
    if (!cache) return flood(W, H, goal, clear, t);
    const previous = cache.get(key);
    const mask = Uint8Array.from(clear, (v) => +(v >= t));
    if (!previous || mask.some((v, i) => v && !previous.mask[i])) {
      const d = flood(W, H, goal, clear, t);
      cache.set(key, { mask, d });
      return d;
    }
    const { d } = previous,
      affected = [],
      far = 1000000,
      heap = new Queue();
    const adjacent = (p, fn) => {
      if (p % W) fn(p - 1);
      if (p % W < W - 1) fn(p + 1);
      if (p >= W) fn(p - W);
      if (p + W < d.length) fn(p + W);
    };
    function remove(p) {
      if (d[p] === far) return;
      affected.push({ p, old: d[p] });
      d[p] = far;
    }
    for (let p = 0; p < mask.length; p++) if (!mask[p] && previous.mask[p]) remove(p);
    previous.mask = mask;
    for (const { p, old } of affected)
      adjacent(p, (q) => {
        if (d[q] === old + 1) remove(q);
      });
    function relax(p, f) {
      if (mask[p] && f < d[p]) {
        d[p] = f;
        heap.push({ p, f });
      }
    }
    for (const { p } of affected) if (mask[p]) adjacent(p, (q) => relax(p, d[q] + 1));
    while (heap.v.length) {
      const { p, f } = heap.pop();
      if (f === d[p]) adjacent(p, (q) => relax(q, f + 1));
    }
    return d;
  }
  function coupledBounds(map, c, pre, lib, opt, cache) {
    const { W, H, goal } = map,
      N = W * H,
      home = lib.shapes[lib.home];
    const valid = new Uint8Array(N),
      mask = new Uint8Array(N);
    // The largest partition at p uses the running minimum of free row
    // lengths. If its area is too small no shape can ever visit p.
    for (let p = 0; p < N; p++) {
      let area = 0,
        width = opt.n;
      for (let q = p; q < N && width && area < opt.n; q += W) {
        width = Math.min(width, c.w[q]);
        area += width;
      }
      valid[p] = +(area >= opt.n);
    }
    const walks = pre.J.pairs.map(({ h, w }) => {
      for (let p = 0; p < N; p++) mask[p] = Number(valid[p] && c.h[p] >= h && c.w[p] >= w);
      return repair(W, H, goal, mask, 1, cache, 'pair' + h + '/' + w);
    });
    const squares = [null, walks[0]];
    for (let t = 2; t <= home.square; t++) {
      for (let p = 0; p < N; p++) mask[p] = Number(valid[p] && c.square[p] >= t);
      squares.push(repair(W, H, goal, mask, 1, cache, 'square' + t));
    }
    const indices = lib.shapes.map((s) => {
      const a = [];
      pre.J.pairs.forEach(({ h, w }, i) => {
        if (h <= s.h && w <= s.w) a.push(i);
      });
      return a;
    });
    function bound(p, s, metric) {
      const a = pre[metric],
        ids = indices[s];
      let h = Infinity;
      for (let j = 0; j < ids.length; j++) {
        const i = ids[j],
          d = walks[i][p];
        if (d !== 1000000) h = Math.min(h, d * a.drive + a.pairs[i].price[s]);
      }
      if (h === Infinity) return h;
      let square = Infinity;
      for (let t = Math.min(home.square, lib.shapes[s].square); t >= 1; t--) {
        const d = squares[t][p];
        if (d !== 1000000) square = Math.min(square, d * a.drive + a.bounds.square[t][s]);
      }
      return Math.max(h, square);
    }
    return { c, point: walks[0], bound };
  }
  function relaxation(map, walls, pre, lib, opt, cache = null) {
    const { W, H, goal } = map,
      c = raster(map, walls),
      home = lib.shapes[lib.home];
    if (pre.J.pairs.length) return coupledBounds(map, c, pre, lib, opt, cache);
    const point = repair(W, H, goal, c.w, 1, cache, 'point'),
      maps = {};
    const filters = Object.keys(pre.J.bounds);
    for (const k of filters) {
      maps[k] = [null, point];
      for (let t = 2; t <= home[k]; t++) maps[k].push(repair(W, H, goal, c[k], t, cache, k + t));
    }
    function bound(p, s, metric) {
      if (opt.policy === 'zero') return 0;
      const a = pre[metric];
      if (point[p] === 1000000) return Infinity;
      if (lib.shifting) {
        const d =
          Math.abs((p % W) - (goal % W)) + Math.abs(Math.floor(p / W) - Math.floor(goal / W));
        // One body drive changes the coordinate sum by n per cell,
        // a perimeter step by one. This also works for lazy catalogs.
        const [x, y] = lib.shapes[s].sum,
          [u, v] = home.sum;
        const travel =
          Math.abs(opt.n * ((p % W) - (goal % W)) + x - u) +
          Math.abs(opt.n * (Math.floor(p / W) - Math.floor(goal / W)) + y - v);
        return Math.max(Math.floor(d * a.drive), a.end[s], Math.floor(travel * a.centroid));
      }
      let h = point[p] * a.drive + a.end[s];
      for (const k of filters) {
        let best = Infinity;
        const cap = Math.min(home[k], lib.shapes[s][k]);
        for (let t = 1; t <= cap; t++) {
          const d = maps[k][t][p];
          if (d === 1000000) break;
          best = Math.min(best, d * a.drive + a.bounds[k][t][s]);
        }
        if (best > h) h = best;
      }
      return h;
    }
    return { c, point, bound };
  }
  function fits(rows, p, W, H, c) {
    if (p < 0 || p + W * (rows.length - 1) >= W * H) return false;
    for (const w of rows) {
      if (c.w[p] < w) return false;
      p += W;
    }
    return true;
  }
  // Collapse each connected component of valid placements of a single
  // shape into a node. Drives inside it are free. Any shared placement can
  // host a transfer here, even when the real swept trace would not fit.
  // Scanline spans let us find component overlaps without testing every
  // transfer at every cell. Only build this graph on difficult searches.
  function regions(map, lib, c, cost) {
    const { W, H, goal } = map,
      N = W * H;
    const owner = new Int32Array(N * lib.shapes.length).fill(-1);
    const queue = new Int32Array(N),
      spans = [],
      scoreArcs = [],
      energyArcs = [];
    for (const s of lib.shapes) {
      const base = N * s.id,
        n = N - W * (s.h - 1),
        runs = [];
      for (let p = 0; p < n; p++) {
        if (c.w[p] < s.w || c.h[p] < s.h) continue;
        let y = 1;
        while (y < s.h && c.w[p + y * W] >= s.rows[y]) y++;
        if (y === s.h) owner[base + p] = -2;
      }
      for (let p = 0; p < n; p++) {
        if (owner[base + p] === -2) {
          const id = scoreArcs.length;
          scoreArcs.push([]);
          energyArcs.push([]);
          owner[base + p] = id;
          queue[0] = p;
          let tail = 1;
          for (let i = 0; i < tail; i++) {
            const v = queue[i],
              x = v % W;
            for (let j = 0; j < 4; j++) {
              if ((j === 0 && !x) || (j === 1 && x === W - 1)) continue;
              const u = v + (j === 0 ? -1 : j === 1 ? 1 : j === 2 ? W : -W);
              if (u >= 0 && u < n && owner[base + u] === -2) {
                owner[base + u] = id;
                queue[tail++] = u;
              }
            }
          }
        }
        const id = owner[base + p];
        if (id < 0) continue;
        const left = p;
        while (p + 1 < n && owner[base + p + 1] === id) p++;
        runs.push({ left, right: p, id });
      }
      spans.push(runs);
    }
    for (const a of lib.shapes)
      for (const edge of cost.edges[a.id]) {
        const u = spans[a.id],
          v = spans[edge.to];
        let prevU = -1,
          prevV = -1;
        for (let i = 0, j = 0; i < u.length && j < v.length; ) {
          const x = u[i],
            y = v[j];
          if (x.left <= y.right && y.left <= x.right && (x.id !== prevU || y.id !== prevV)) {
            scoreArcs[y.id].push([x.id, edge.J]);
            energyArcs[y.id].push([x.id, edge.E]);
            prevU = x.id;
            prevV = y.id;
          }
          if (x.right <= y.right) i++;
          if (y.right <= x.right) j++;
        }
      }
    const target = owner[lib.home * N + goal];
    return {
      owner,
      J: distances(scoreArcs, [[target, 0]]),
      E: distances(energyArcs, [[target, 0]]),
    };
  }
  function clearSweep(edge, p, W, H, walls) {
    const x = p % W,
      y = Math.floor(p / W);
    for (const [dx, dy] of edge.sweep)
      if (x + dx < 0 || x + dx >= W || y + dy < 0 || y + dy >= H || walls[p + dx + dy * W])
        return false;
    return true;
  }
  // What the search asks of the transfers of one shape most often, as flat arrays for maps of
  // width W: the box around the swept cells, the cells themselves, the step of the anchor, and a
  // number that is equal for transfers that lead to the same state.
  const flat = new WeakMap();
  function flatten(row, W) {
    const known = flat.get(row);
    if (known?.W === W) return known;
    const n = row.length,
      names = new Map(),
      start = new Int32Array(n + 1),
      box = new Int16Array(4 * n),
      move = new Int32Array(n),
      group = new Int32Array(n),
      cells = [];
    row.forEach((a, i) => {
      let [left, right, top, low] = [0, 0, 0, 0];
      for (const [dx, dy] of a.sweep) {
        left = Math.min(left, dx);
        right = Math.max(right, dx);
        top = Math.min(top, dy);
        low = Math.max(low, dy);
        cells.push(dx + dy * W);
      }
      box.set([left, right, top, low], 4 * i);
      start[i + 1] = cells.length;
      move[i] = at(0, a.shift, W);
      const name = a.to + '/' + a.shift;
      if (!names.has(name)) names.set(name, names.size);
      group[i] = names.get(name);
    });
    const made = {
      W,
      start,
      box,
      move,
      group,
      cells: Int32Array.from(cells),
      // The transfer of each group that went through in the present expansion, and which one it is.
      best: new Array(names.size),
      seen: new Float64Array(names.size),
      round: 0,
    };
    flat.set(row, made);
    return made;
  }
  function fitsShape(shape, p, W, H, c) {
    if (!shape.coords) return fits(shape.rows, p, W, H, c);
    if (p < 0 || p >= W * H) return false;
    const x = p % W;
    return shape.coords.every(([dx, dy]) => x + dx >= 0 && x + dx < W && c.w[p + dx + dy * W] > 0);
  }
  function courseRules(map, lib) {
    if (!courses?.isCourse(map.kind)) return null;
    return courses.rules(
      map,
      lib.shapes.map((s) => s.cells.map(xy)),
    );
  }
  function search(
    map,
    walls,
    lib,
    opt,
    pre,
    start,
    budget,
    progress = null,
    lock = null,
    cache = null,
  ) {
    const { W, H, goal } = map,
      N = W * H,
      { cost } = pre,
      { policy } = opt;
    if (
      !cost.drives[start.s] &&
      (!lib.shifting || cost.model?.single.blocked || policy === 'fixed') &&
      (start.p !== goal || (start.s !== lib.home && cost.model?.single.blocked))
    )
      return {
        plan: [],
        reason: 'insufficient drive force or traction',
        expanded: 0,
        created: 0,
        pruned: 0,
        dominated: 0,
        regions: 0,
      };
    const { point, c, bound } = relaxation(map, walls, pre, lib, opt, cache);
    const rules = courseRules(map, lib);
    const valid =
      fitsShape(lib.shapes[start.s], start.p, W, H, c) &&
      fitsShape(lib.shapes[lib.home], goal, W, H, c) &&
      (!rules || (rules.valid(start.p, start.s) && rules.valid(goal, lib.home)));
    const regionAt = pre.J.pairs.length
      ? Math.max(1200, Math.ceil((N * lib.shapes.length) / 110))
      : Infinity;
    const K = lib.shapes.length,
      track = lib.shifting && lock !== null;
    const encode = (s, q) => {
      if (!track) return s;
      const index = lib.shapes[s].cells.indexOf(q);
      if (index < 0) throw Error('Passive module lost during transfer');
      return s + K * index;
    };
    const result = labelSearch({
      N,
      modes: K * (track ? opt.n : 1),
      // Along every action each of the bounds falls by no more than its price.
      consistent: policy !== 'greedy',
      start: { p: start.p, s: encode(start.s, lock) },
      progress,
      goal: { p: goal, s: lib.home },
      budget,
      valid,
      limit: opt.limit,
      point,
      greedy: policy === 'greedy',
      bound: (p, s, m) => bound(p, s % K, m),
      goalMode: (s) => s % K === lib.home,
      regionAt,
      tighten() {
        const region = regions(map, lib, c, cost);
        return {
          count: region.J.length,
          price: (p, id, m) => point[p] * pre[m].drive + region[m][region.owner[id]],
        };
      },
      expand(p, mode, offer) {
        const s = mode % K,
          sh = lib.shapes[s],
          frozen = track ? sh.cells[Math.floor(mode / K)] : lock;
        let downhill = false;
        if (cost.drives[s])
          for (const d of [1, W, -1, -W]) {
            for (let q = p, length = 1; ; length++) {
              if (
                (d === 1 && q % W === W - 1) ||
                (d === -1 && q % W === 0) ||
                !fitsShape(sh, q + d, W, H, c) ||
                (rules && (!rules.valid(q + d, s) || !rules.drive(q, q + d, s)))
              )
                break;
              q += d;
              if (point[q] < point[p]) downhill = true;
              offer(q, mode, length === 1 ? cost.drives[s] : cost.strokes[sh.fragile][length]);
              if (!cost.strokes) break;
            }
          }
        if (policy === 'fixed' || (policy === 'reactive' && downhill)) return;
        const row = cost.edges[s],
          { start, box, move, group, cells, best, seen } = flatten(row, W),
          x = p % W,
          y = (p - x) / W,
          round = ++flat.get(row).round;
        for (let i = 0; i < row.length; i++) {
          const a = row[i],
            g = group[i];
          // A longer way to the same state is of no use once a shorter one went through.
          if (seen[g] === round && best[g].J <= a.J && best[g].E <= a.E) continue;
          if (
            a.fromCell === frozen ||
            x + box[4 * i] < 0 ||
            x + box[4 * i + 1] >= W ||
            y + box[4 * i + 2] < 0 ||
            y + box[4 * i + 3] >= H
          )
            continue;
          let k = start[i];
          const end = start[i + 1];
          while (k < end && !walls[p + cells[k]]) k++;
          if (k < end) continue;
          const q = p + move[i];
          if (rules && (!rules.valid(q, a.to) || !rules.transfer(p, s, q, a.to, a.sweep))) continue;
          offer(q, encode(a.to, track ? frozen - a.shift : null), a);
          best[g] = a;
          seen[g] = round;
        }
      },
    });
    if (track) for (const step of result.plan) step.s %= K;
    return result;
  }
  // Shared resource-constrained search. Robot adapters own geometry, action
  // legality, costs and lower bounds. A zero bound is the portable fallback.
  // A state key is s*N + p. Expand synchronously calls offer(p,s,{J,E,...}).
  function labelSearch({
    N,
    start,
    goal,
    budget,
    expand,
    bound = (_position, _shape, _metric) => 0,
    modes = 0,
    consistent = false,
    goalMode = (s) => s === goal.s,
    valid = true,
    limit = Infinity,
    progress = null,
    greedy = false,
    point = null,
    regionAt = Infinity,
    tighten = null,
  }) {
    function checkState(p, s) {
      if (
        !Number.isInteger(p) ||
        p < 0 ||
        p >= N ||
        !Number.isInteger(s) ||
        s < 0 ||
        (modes && s >= modes) ||
        !Number.isSafeInteger(s * N + p)
      )
        throw Error('Invalid state key');
    }
    if (!Number.isSafeInteger(N) || N <= 0 || !Number.isSafeInteger(budget) || budget < 0)
      throw Error('Invalid state stride or budget');
    checkState(start.p, start.s);
    checkState(goal.p, goal.s);
    const q = new Queue((a, b) =>
      a.f !== b.f
        ? a.f < b.f
        : greedy && a.local !== b.local
          ? a.local < b.local
          : a.aux !== b.aux
            ? a.aux < b.aux
            : a.seq < b.seq,
    );
    // The waiting labels of each state. A number per state leads to its list. Untouched parts of
    // the array cost no memory, and it is much faster than a map.
    const size = modes * N,
      small = size > 0 && size <= 30000000;
    const place = small ? new Int32Array(size) : null,
      sparse = small ? null : new Map(),
      lists = [undefined];
    const waiting = (id) => (small ? lists[place[id]] : sparse.get(id));
    // Only adapters certifying consistency may discard closed labels.
    // Arbitrary bounds and greedy order retain the full frontier so a
    // lower-cost reopening is never suppressed. With a consistent bound the
    // labels of a state are expanded in the order of their scores. This also
    // holds after a stronger bound took over, since every later label of the
    // state descends from one that was still waiting. So of the expanded
    // labels only the least energy counts. Zero means none yet.
    const closed =
      small && consistent && !greedy
        ? new (budget < 2 ** 31 - 2 ? Int32Array : Float64Array)(size)
        : null;
    let expanded = 0,
      seq = 0,
      pruned = 0,
      dominated = 0,
      region = null;
    function estimate(p, s, id, metric) {
      const h = bound(p, s, metric);
      return region ? Math.max(h, region.price(p, id, metric)) : h;
    }
    function push(p, s, prev, act) {
      checkState(p, s);
      const g = prev ? prev.g + act.J : 0,
        e = prev ? prev.e + act.E : 0;
      if (
        !Number.isSafeInteger(g) ||
        !Number.isSafeInteger(e) ||
        (prev && (act.J < 0 || act.E < 0))
      )
        throw Error('Expected nonnegative safe integer costs');
      if (e > budget) {
        pruned++;
        return;
      }
      const id = s * N + p;
      if (closed !== null && closed[id] > 0 && closed[id] <= e + 1) {
        dominated++;
        return;
      }
      const old = waiting(id);
      if (old)
        for (let i = 0; i < old.length; i++)
          if (old[i].g <= g && old[i].e <= e) {
            dominated++;
            return;
          }
      const h = estimate(p, s, id, 'J');
      if (h === Infinity) return;
      if (e + estimate(p, s, id, 'E') > budget) {
        pruned++;
        return;
      }
      const next = {
        p,
        s,
        g,
        e,
        prev,
        act,
        local: prev && !act.D ? prev.local + 1 : 0,
        f: greedy ? point[p] : g + h,
        aux: greedy ? g : h,
        seq: seq++,
      };
      const keep = old || [];
      for (let i = keep.length - 1; i >= 0; i--) {
        const b = keep[i];
        if (g <= b.g && e <= b.e) {
          b.dead = true;
          keep[i] = keep[keep.length - 1];
          keep.pop();
        }
      }
      keep.push(next);
      if (!old) {
        if (small) place[id] = lists.push(keep) - 1;
        else sparse.set(id, keep);
      }
      q.push(next);
    }
    if (valid) push(start.p, start.s, null, null);
    const report = (reason, plan = []) => ({
      reason,
      plan,
      expanded,
      created: seq,
      pruned,
      dominated,
      regions: region?.count || 0,
    });
    while (q.v.length) {
      if (!region && expanded >= regionAt) {
        region = tighten();
        // Restore exact priority order and reject labels with no affordable
        // continuation. No closed labels have to be discarded or re-expanded.
        const pending = q.v;
        q.v = [];
        for (const a of pending) {
          if (a.dead) continue;
          const id = a.s * N + a.p,
            rest = region.price(a.p, id, 'E');
          // No way home at any price says nothing about the budget.
          if (rest === Infinity) continue;
          if (a.e + rest > budget) {
            pruned++;
            continue;
          }
          a.aux = Math.max(a.aux, region.price(a.p, id, 'J'));
          a.f = a.g + a.aux;
          q.push(a);
        }
        if (!q.v.length) break;
      }
      const cur = q.pop();
      if (cur.dead) continue;
      const { p, s } = cur;
      if (closed) {
        const id = s * N + p;
        if (closed[id] > 0 && closed[id] <= cur.e + 1) {
          dominated++;
          continue;
        }
        closed[id] = cur.e + 1;
        const row = waiting(id),
          index = row.indexOf(cur);
        row[index] = row[row.length - 1];
        row.pop();
      }
      if (p === goal.p && goalMode(s)) {
        const plan = [];
        for (let a = cur; a.prev; a = a.prev) plan.push({ p: a.p, s: a.s, act: a.act });
        return report('solved', plan.reverse());
      }
      if (++expanded > limit) return report('search limit');
      if (progress && expanded % 1024 === 0) progress(expanded);
      expand(p, s, (to, mode, act) => push(to, mode, cur, act));
    }
    return report(pruned ? 'no plan within budget or policy' : 'no feasible route');
  }

  function rng(seed) {
    let a = Math.imul(seed, 0x9e3779b1) >>> 0;
    return () => {
      a = (Math.imul(1664525, a) + 1013904223) >>> 0;
      return a / 4294967296;
    };
  }
  const cases = {
    fork: 'Three routes',
    ...courses?.names,
    tunnel: 'Needle passage',
    maze: 'Offset gates',
    elbow: 'Right-angle maze',
    hidden: 'Blind alley',
    open: 'Warehouse',
    yard: 'Switchyard',
    court: 'Courtyard',
    funnel: 'Funnel',
    fault: 'Motor failure',
    door: 'Closing gate',
    sealed: 'Sealed wall',
    blank: 'Empty grid',
  };
  // Keep the original anchor whenever possible. Only generated presets
  // may relocate a line. Edited or imported anchors are always respected.
  function presetStart(map, n, initial) {
    if (initial !== 'line') return map.start;
    const { W, H, start, walls } = map;
    const rules = courses?.isCourse(map.kind)
      ? courses.rules(map, [Array.from({ length: n }, (_, x) => [x, 0])])
      : null;
    let best = start,
      distance = Infinity;
    for (let y = 0; y < H; y++)
      for (let x = 0; x <= W - n; x++) {
        const p = x + y * W,
          d = Math.abs(x - (start % W)) + Math.abs(y - Math.floor(start / W));
        if (d < distance && !walls.slice(p, p + n).some(Boolean) && (!rules || rules.valid(p, 0))) {
          best = p;
          distance = d;
        }
      }
    return best;
  }
  function scenario(kind = 'fork', seed = 0, n = 12, initial = 'compact') {
    if (courses?.isCourse(kind)) {
      const map = courses.generate(kind, seed);
      map.start = presetStart(map, n, initial);
      return map;
    }
    const W = 48,
      H = 27,
      walls = new Uint8Array(W * H),
      mid = 12;
    const rand = rng(seed),
      pick = (a, b) => a + Math.floor(rand() * (b - a + 1));
    const idx = (x, y) => y * W + x;
    function box(x, y, w, h, v = 1) {
      for (let j = y; j < y + h; j++)
        for (let i = x; i < x + w; i++)
          if (i >= 0 && i < W && j >= 0 && j < H) walls[idx(i, j)] = v;
    }
    function wall(x, w, gaps) {
      box(x, 0, w, H);
      for (const [y, h] of gaps) box(x, y, w, h, 0);
    }
    let start = idx(2, mid),
      goal = idx(41, mid),
      door = [];
    const t = seed ? pick(18, 24) : 21,
      d = seed ? pick(2, 6) : 5;
    const wide = Math.ceil(Math.sqrt(n));
    if (kind === 'tunnel') wall(t, d, [[seed ? pick(6, 18) : mid, 1]]);
    if (kind === 'sealed') wall(t, d, []);
    if (['fork', 'door', 'fault'].includes(kind)) {
      const y = seed ? pick(4, 9) : 7;
      wall(t, d, [
        [mid, 1],
        [y, 2],
        [seed ? pick(18, 22) : 22, wide + 1],
      ]);
      for (let x = t; x < t + d; x++) for (const r of [mid, y, y + 1]) door.push(idx(x, r));
    }
    if (kind === 'maze') {
      wall(16, 2, [[seed ? pick(4, 9) : 6, seed ? pick(1, 3) : 2]]);
      wall(31, 2, [[seed ? pick(16, 21) : 19, seed ? pick(1, 3) : 1]]);
    }
    if (kind === 'elbow') {
      start = idx(1, 4);
      goal = idx(41, 21);
      wall(16, 2, [[seed ? pick(2, 7) : 4, seed ? pick(1, 3) : 2]]);
      const gap = seed ? pick(26, 34) : 29;
      box(18, 13, W - 18, 2);
      box(gap, 13, seed ? pick(1, 3) : 2, 2, 0);
      box(39, 0, 2, 10);
      box(18, 18, 4, 9);
    }
    if (kind === 'hidden') {
      wall(30, 3, [
        [seed ? pick(2, 6) : 4, 2],
        [21, 5],
      ]);
      box(14, 9, 16, 1);
      box(14, 16, 16, 1);
      box(18, 0, 3, 3);
      box(12, 21, 4, 6);
    }
    if (kind === 'open') {
      for (let i = 0; i < 11; i++) box(pick(12, 37), pick(0, 24), pick(1, 3), pick(2, 5));
    }
    if (kind === 'yard') {
      for (const [x, y] of [
        [12, 4],
        [23, 19],
        [34, 4],
      ]) {
        const lane = seed ? pick(10, 15) : mid;
        wall(x, 2, [
          [lane, 2],
          [y + pick(-1, 1), wide + 1],
        ]);
      }
    }
    if (kind === 'court') {
      const y = seed ? pick(9, 16) : mid;
      box(12, 5, 24, 17);
      box(12, y, 24, 1, 0);
      box(16, 8, 16, 11, 0);
      box(22, 9, 3, 9);
      box(22, y, 3, 1, 0);
      for (const x of [7, 38]) box(x, pick(3, 5), 2, 3);
    }
    if (kind === 'funnel') {
      const y = seed ? pick(8, 16) : mid;
      for (let x = 10; x <= 37; x++) {
        const free = Math.min(9, Math.floor(Math.abs(x - 24) / 2));
        box(x, 0, 1, y - free);
        box(x, y + free + 2, 1, H);
      }
    }
    const map = { W, H, walls: Array.from(walls), start, goal, kind, seed, door };
    map.start = presetStart(map, n, initial);
    return map;
  }
  function at(p, v, W) {
    const [x, y] = xy(v);
    return p + x + y * W;
  }
  function occupied(st, lib, W) {
    return lib.shapes[st.s].cells.map((v) => at(st.p, v, W));
  }
  function sweep(st, next, lib, W) {
    if (!next.act.D) return next.act.sweep.map(([dx, dy]) => st.p + dx + dy * W);
    if (next.act.D === 1) return occupied(next, lib, W);
    const delta = (next.p - st.p) / next.act.D,
      body = occupied(st, lib, W),
      cells = [];
    for (let i = 1; i <= next.act.D; i++) for (const p of body) cells.push(p + i * delta);
    return cells;
  }
  // Traverse center-to-center rays. Exact vertex crossings enter the
  // diagonal cell only if at least one side of the vertex is open.
  function lineOfSight(x, y, u, v, W, walls) {
    const dx = Math.abs(u - x),
      dy = Math.abs(v - y),
      sx = Math.sign(u - x),
      sy = Math.sign(v - y);
    let i = 0,
      j = 0;
    while (i < dx || j < dy) {
      const delta = (2 * i + 1) * dy - (2 * j + 1) * dx;
      if (!delta && walls[x + sx + W * y] && walls[x + W * (y + sy)]) return false;
      if (delta <= 0) {
        x += sx;
        i++;
      }
      if (delta >= 0) {
        y += sy;
        j++;
      }
      if (walls[x + W * y]) return x === u && y === v;
    }
    return true;
  }
  function observe(st, lib, map, r, seen, known, walls, sensing) {
    const { W, H } = map,
      found = [],
      added = [];
    function read(i) {
      if (!seen[i]) {
        seen[i] = 1;
        added.push(i);
      }
      if (walls[i] && !known[i]) {
        found.push(i);
        known[i] = 1;
      }
    }
    if (!r) {
      for (let i = 0; i < walls.length; i++) read(i);
    } else
      for (const p of occupied(st, lib, W)) {
        const x = p % W,
          y = Math.floor(p / W);
        for (let j = Math.max(y - r, 0); j <= Math.min(y + r, H - 1); j++)
          for (let i = Math.max(x - r, 0); i <= Math.min(x + r, W - 1); i++) {
            const q = j * W + i;
            if (seen[q] && (!walls[q] || known[q])) continue;
            if (sensing === 'square' || lineOfSight(x, y, i, j, W, walls)) read(q);
          }
      }
    return { found, added };
  }
  function validate(map, o) {
    if (!Number.isInteger(o.n) || o.n < 4 || o.n > 24) throw Error('Select 4 to 24 modules.');
    if (o.physics !== null && o.physics !== undefined) dynamics.parameters(o.profile, o.physics);
    const { W, H, start, goal, walls } = map;
    if (
      courses?.isCourse(map.kind) &&
      (W !== 48 || H !== 27 || map.key || !Number.isSafeInteger(map.seed))
    )
      throw Error('Invalid Morph Lab course.');
    if (map.seed !== undefined && (!Number.isSafeInteger(map.seed) || map.seed < 0))
      throw Error('Expected a nonnegative integer seed.');
    if (
      ![W, H, start, goal].every(Number.isInteger) ||
      W < 5 ||
      H < 5 ||
      W > 120 ||
      H > 100 ||
      Math.min(start, goal) < 0 ||
      Math.max(start, goal) >= W * H ||
      walls.length !== W * H ||
      Array.from(walls).some((v) => v !== 1 && v !== 0)
    )
      throw Error('Invalid grid, occupancy or anchors.');
    if (
      !Object.hasOwn(profiles, o.profile) ||
      !['coupled', 'joint', 'point', 'zero', 'fixed', 'reactive', 'greedy'].includes(o.policy) ||
      !['compact', 'slim', 'line', 'upright'].includes(o.initial) ||
      !['full', 'horizontal', 'short', 'poly'].includes(o.library) ||
      !['actions', 'seconds', 'distance'].includes(o.clock ?? 'actions') ||
      !['auto', 'fixed', 'shift'].includes(o.anchors ?? 'auto') ||
      !['first', 'all'].includes(o.traces ?? 'all') ||
      !['ray', 'square'].includes(o.sensing ?? 'ray') ||
      typeof (o.cruise ?? false) !== 'boolean' ||
      (o.cruise && !o.physics) ||
      ![o.failure, o.shutter].every(
        (v) =>
          Number.isFinite(v) &&
          v >= 0 &&
          v <= 1000000 &&
          (o.clock === 'seconds'
            ? Math.abs(v * 100 - Math.round(v * 100)) < 1e-6
            : Number.isInteger(v)),
      ) ||
      ![o.vision, o.limit].every((v) => Number.isInteger(v) && v >= 0 && v <= 1000000) ||
      !Number.isFinite(o.battery) ||
      o.battery < 0 ||
      o.battery > 10000 ||
      !Array.isArray(o.weights) ||
      o.weights.length !== 4 ||
      !o.weights.every((w) => Number.isInteger(w) && w >= 0 && w <= 100) ||
      !(o.weights[1] + o.weights[2])
    )
      throw Error('Invalid robot, policy, constraints or weights.');
    if (
      map.door &&
      (!Array.isArray(map.door) ||
        map.door.some((v) => !Number.isInteger(v) || v < 0 || v >= W * H))
    )
      throw Error('Invalid gate cells.');
  }
  function simulate(map, options = {}, progress = null) {
    if (!options || typeof options !== 'object' || Array.isArray(options))
      throw Error('Invalid options.');
    const begin = performance.now(),
      o = { ...defaults, ...options };
    validate(map, o);
    const { W, H } = map,
      lib = catalog(
        o.n,
        o.library,
        o.anchors === 'shift' || (o.library === 'poly' && o.anchors === 'auto'),
      ),
      walls = Uint8Array.from(map.walls),
      seen = new Uint8Array(W * H),
      known = new Uint8Array(W * H);
    const fields = o.vision ? new Map() : null;
    let activeLib = lib,
      gateTried = false;
    let st = { p: map.start, s: lib[o.initial === 'compact' ? 'home' : o.initial] },
      plan = [],
      lock = null,
      pre = null;
    if (st.s < 0) throw Error('Initial pose is outside this library.');
    const startFits = () => fitsShape(lib.shapes[st.s], st.p, W, H, raster(map, walls));
    if (!startFits() && !map.custom && o.initial === 'line' && Object.hasOwn(cases, map.kind)) {
      const preset = scenario(map.kind, map.seed, o.n);
      if (
        map.start === preset.start &&
        map.goal === preset.goal &&
        W === preset.W &&
        H === preset.H &&
        walls.every((v, i) => v === preset.walls[i])
      )
        st.p = presetStart(map, o.n, o.initial);
    }
    if (!startFits()) throw Error('Start body overlaps a wall or grid edge.');
    const rules = courseRules(map, lib);
    if (rules && !rules.valid(st.p, st.s)) throw Error('Start body violates a course sensor.');
    const m = {
      D: 0,
      E: 0,
      T: 0,
      R: 0,
      J: 0,
      transfers: 0,
      turns: 0,
      steps: 0,
      attach: 0,
      detach: 0,
      reshapeTime: 0,
      calls: 0,
      expanded: 0,
      created: 0,
      pruned: 0,
      dominated: 0,
      violations: 0,
      failed: false,
      gate: false,
    };
    const log = [],
      history = [],
      frames = [];
    let ms = 0;
    function done(reason) {
      return {
        ok: reason === 'solved',
        reason,
        metrics: { ...m, planMs: ms, ms: performance.now() - begin },
        frames,
        log,
        history,
        size: lib.shapes.length,
        options: o,
      };
    }
    for (let tick = 0; tick <= 1500; tick++) {
      const events = [];
      if (tick === 0 && st.p !== map.start)
        events.push('Line start moved to the nearest clear row segment.');
      const now = o.clock === 'distance' ? m.D : o.clock === 'seconds' ? m.T : tick;
      const due = (v) => (o.clock === 'seconds' ? Math.round(100 * v) : v);
      if (o.failure && !m.failed && now >= due(o.failure)) {
        if (o.anchors === 'auto') activeLib = catalog(o.n, o.library, true);
        const cells = lib.shapes[st.s].cells;
        lock = cells.at(-1);
        m.failed = true;
        pre = null;
        plan = [];
        events.push('Motor offline. Module rides passively.');
      }
      const closing = o.shutter && !gateTried && now >= due(o.shutter) && map.door?.length;
      if (closing) {
        gateTried = true;
        const body = new Set(occupied(st, lib, W));
        if (!map.door.some((p) => body.has(p))) {
          for (const p of map.door) {
            walls[p] = 1;
            // A previously observed opening is no longer evidence that a
            // cruise prefix may cross a dynamically changing cell.
            if (o.vision && o.cruise) seen[p] = 0;
          }
          m.gate = true;
          events.push('Gate closed.');
        } else events.push('Gate held open by occupancy interlock.');
      }
      // With full visibility new information can arrive only on a gate event.
      const { found, added } =
        o.vision || !tick || closing
          ? observe(st, lib, map, o.vision, seen, known, walls, o.sensing)
          : { found: [], added: [] };
      if (found.length && plan.length) {
        let last = st;
        for (const a of plan) {
          if (sweep(last, a, lib, W).some((v) => known[v])) {
            plan = [];
            events.push('New wall blocks the plan.');
            break;
          }
          last = a;
        }
      }
      const frame = {
        p: st.p,
        s: st.s,
        act: st.act || null,
        seen: added,
        found,
        events,
        lock,
        gate: m.gate,
        D: m.D,
        E: m.E,
        T: m.T,
        R: m.R,
        J: m.J,
        transfers: m.transfers,
        steps: m.steps,
      };
      frames.push(frame);
      if (st.p === map.goal && st.s === lib.home) {
        events.push('Docked at destination.');
        return done('solved');
      }
      if (tick === 1500) return done('episode limit');
      if (!plan.length) {
        const t = performance.now();
        pre ??= prepare(activeLib, o, lock);
        const result = search(
          map,
          known,
          activeLib,
          o,
          pre,
          st,
          Math.round(o.battery * 100) - m.E,
          progress ? (count) => progress(m.expanded + count) : null,
          lock,
          fields,
        );
        ms += performance.now() - t;
        for (const k of ['expanded', 'created', 'pruned', 'dominated']) m[k] += result[k];
        m.calls++;
        plan = result.plan;
        history.push({
          tick,
          expanded: result.expanded,
          reason: result.reason,
          regions: result.regions,
          cost: plan.reduce((v, a) => v + a.act.J, 0),
          route: [st.p, ...plan.map((a) => a.p)],
        });
        events.push('Search ' + m.calls + ' / ' + result.expanded + ' expansions');
        if (!plan.length) {
          events.push(result.reason);
          return done(result.reason);
        }
      }
      // Cruise only over verified footprints. Reprice the longest usable
      // prefix as its own stop-to-stop stroke, including acceleration.
      const head = plan[0],
        length = head.act.D;
      if (length > 1) {
        const delta = (head.p - st.p) / length,
          body = occupied(st, lib, W);
        const strokes = pre.cost.strokes[lib.shapes[st.s].fragile];
        const deadline = Math.min(
          o.failure && !m.failed ? due(o.failure) : Infinity,
          o.shutter && !gateTried && map.door?.length ? due(o.shutter) : Infinity,
        );
        let k = 0;
        while (k < length) {
          if (o.vision && body.some((q) => !seen[q + (k + 1) * delta])) break;
          k++;
          if (
            (o.clock === 'distance' && now + k >= deadline) ||
            (o.clock === 'seconds' && now + strokes[k].T >= deadline)
          )
            break;
        }
        if (!k) return done('no visible drive step');
        if (k < length) {
          plan = [{ s: st.s, p: st.p + k * delta, act: strokes[k] }];
          events.push('Shortened drive at sensor or event boundary.');
        }
      }
      const next = plan.shift(),
        a = next.act;
      if (m.E + a.E > Math.round(o.battery * 100)) return done('no plan within budget or policy');
      if (sweep(st, next, lib, W).some((v) => walls[v]))
        throw Error('Execution guard failed at action ' + tick);
      if (rules) {
        const steps = a.D || 1,
          delta = (next.p - st.p) / steps;
        for (let j = 1; j <= steps; j++) {
          const q = st.p + delta * j;
          if (
            !rules.valid(q, next.s) ||
            !(a.D
              ? rules.drive(q - delta, q, st.s)
              : rules.transfer(st.p, st.s, q, next.s, a.sweep))
          )
            throw Error('Course interlock failed at action ' + tick);
        }
      }
      if (!a.D) {
        m.transfers++;
        m.reshapeTime += a.T;
        for (const k of ['turns', 'steps', 'attach', 'detach']) m[k] += a[k];
        const body = lib.shapes[st.s].cells.filter((v) => v !== a.fromCell);
        if (!connected(body) || a.fromCell === lock)
          throw Error('Backbone or motor invariant failed');
        if (lock !== null) lock -= a.shift;
        log.push({ tick, from: lib.shapes[st.s].rows, to: lib.shapes[next.s].rows });
      }
      for (const k of ['D', 'E', 'T', 'R', 'J']) m[k] += a[k];
      st = next;
    }
    return done('episode limit');
  }
  const api = {
    lineOfSight,
    observe,
    sweep,
    fitsShape,
    Queue,
    presetStart,
    S,
    dirs,
    key,
    xy,
    connected,
    pack,
    transpose,
    catalog,
    defaults,
    profiles,
    scenario,
    cases,
    courses,
    rng,
    dynamics,
    occupied,
    at,
    simulate,
    score,
    search,
    labelSearch,
    raster,
    prepare,
    relaxation,
    clearSweep,
    fits,
    validate,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Lab = api;
})(globalThis);
