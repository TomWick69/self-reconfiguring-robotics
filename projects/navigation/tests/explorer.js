/* Tests for the robot that crosses unknown worlds: its memory, its search, the worlds
 * themselves, and checked trips through all of them. They run on a few worker threads. */
'use strict';
const assert = require('node:assert/strict'),
  os = require('node:os'),
  { isDeepStrictEqual } = require('node:util'),
  { Worker, isMainThread, parentPort } = require('node:worker_threads');
const X = require('../src/worlds'),
  F = require('../src/flood'),
  E = require('../src/explorer'),
  { library, occupied, swept, stands } = require('../src/body'),
  { Memory } = require('../src/memory'),
  { audit, certain, trusted, fits, contact, firm } = require('./explorer-audit');
const { W, H, FLOOR, WALL, HOLE, FREE, STOP, RIDE, COME, ways } = X;
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
/** Any monotone slide inside its time slot has to be safe, not only an even one. */
const pace = (u) => u ** 2.7;

/** A small busy world as a plain function of cell and tick, for the slow search. */
function playground(seed) {
  const random = X.rng(seed),
    pick = (a, b) => a + Math.floor(random() * (b - a + 1)),
    cells = new Map();
  for (let y = 4; y < 14; y++)
    for (let x = 5; x < 19; x++) {
      const kind = random(),
        c = x + W * y;
      if (kind < 0.07) continue;
      if (kind < 0.27) {
        const p = pick(3, 9),
          beat = Array.from({ length: p }, () => (random() < 0.8 ? FREE : STOP));
        cells.set(c, (k) => beat[k % p]);
      } else {
        const from = random() < 0.3 ? pick(1, 12) : 0;
        cells.set(c, (k) => (k >= from ? FREE : STOP));
      }
    }
  // A belt that moves now and then.
  const way = pick(0, 3),
    p = pick(5, 9),
    x0 = pick(6, 14),
    y0 = pick(5, 9);
  for (let y = y0; y < y0 + 4; y++)
    for (let x = x0; x < x0 + 4; x++) cells.set(x + W * y, (k) => (k % p < 2 ? RIDE + way : FREE));
  // What it carries things onto: ground as it is, or water that a raft comes over.
  if (random() < 0.6)
    for (let j = 0; j < 4; j++) {
      const [x, y] = [
        [x0 + 4, y0 + j],
        [x0 + j, y0 + 4],
        [x0 - 1, y0 + j],
        [x0 + j, y0 - 1],
      ][way];
      cells.set(x + W * y, (k) => (k % p < 2 ? COME + way : STOP));
    }
  return { cells, tell: (c, k) => cells.get(c)?.(k) ?? STOP };
}
/** Whether a ride can end on cells like these. */
const catches = (q, way) => q === FREE || q === RIDE + way || q === COME + way;
/** Some ticks of one kind after some of another: seq([0, 20], [1, 4]) moves in the last four. */
const seq = (...parts) => parts.flatMap(([what, ticks]) => new Array(ticks).fill(what));
/**
 * Two rooms and a corridor between them, with nothing in it. Things and holes can be added.
 * @param {number} n
 * @param {number} low first and last row of the corridor
 * @param {number} high
 */
function corridor(n, low, high) {
  const world = X.create('hammers', 0, n);
  world.things.length = 0;
  for (let c = 0; c < W * H; c++) if (c % W >= X.LEFT && c % W <= X.RIGHT) world.ground[c] = WALL;
  for (let y = low; y <= high; y++)
    for (let x = X.LEFT; x <= X.RIGHT; x++) world.ground[x + W * y] = FLOOR;
  return world;
}
/**
 * A robot on strings. It takes the steps that it is told to take, sees what any robot would
 * see, and never asks whether a step is wise. This makes trips that break a single rule.
 * @param {any} world
 * @param {any} options
 * @param {string[]} steps wait, drive or ride, and the way as a number, as in 'drive 0'
 */
function puppet(world, options, steps) {
  const o = { ...E.defaults, ...options },
    lib = library(o.n),
    table = X.timetable(world),
    dark = Uint8Array.from(world.ground, (g) => +(g === WALL)),
    log = [],
    done = [];
  let at = { p: world.start, s: lib.compact };
  for (const [t, step] of steps.entries()) {
    const [kind, way] = step.split(' '),
      [dx, dy] = kind === 'wait' ? [0, 0] : ways[+way],
      to = { p: at.p + dx + W * dy, s: at.s },
      seen = new Set();
    for (const b of occupied(lib, at))
      for (let c = 0; c < W * H; c++) {
        const [x, y, u, v] = [b % W, Math.floor(b / W), c % W, Math.floor(c / W)];
        if (world.ground[c] === WALL || world.ground[c] === X.POST || seen.has(c)) continue;
        if (Math.hypot(x - u, y - v) <= o.sight + 0.5 && E.sees(x, y, u, v, dark)) seen.add(c);
      }
    log.push(Uint16Array.from(seen, (c) => 16 * c + table.symbols(t)[c]));
    done.push({ kind, ...(kind === 'ride' && { way: +way }), from: at, to, t, d: 1, why: '' });
    at = to;
  }
  const ok = at.p === world.goal;
  return {
    world: { kind: world.kind, seed: world.seed },
    ...{ ok, why: ok ? 'reached' : 'time', ticks: steps.length, options: o },
    ...{ steps: done, plans: [], people: null, falls: [], stats: {}, log },
  };
}

const jobs = {
  /** The bit tricks of the memory have to say the same as the definition, word for word. */
  recall({ seed }) {
    const random = X.rng(seed),
      pick = (a, b) => a + Math.floor(random() * (b - a + 1)),
      bound = pick(6, 32),
      watch = random() < 0.5 ? 0 : pick(3, bound),
      memory = new Memory(bound, watch);
    let compared = 0;
    for (let c = 0; c < 24; c++) {
      const period = pick(1, bound),
        quiet = random() < 0.25,
        beat = Array.from({ length: period }, () =>
          quiet || random() < 0.6 ? FREE : random() < 0.8 ? STOP : RIDE + pick(0, 3),
        ),
        looks = [];
      let tick = pick(0, 50);
      memory.first[c] = tick;
      for (let j = pick(1, 4 * bound); j; j--) {
        tick += random() < 0.8 ? 1 : pick(1, 9);
        memory.clock(tick);
        memory.note(c, tick, beat[tick % period]);
        looks.push([tick, beat[tick % period]]);
      }
      const now = tick + 1,
        varied = looks.some(([, q]) => q !== looks[0][1]);
      assert.equal(memory.proven[c] >= 0, trusted(looks, watch || bound));
      if (memory.proven[c] < 0)
        assert.deepEqual(
          memory.rhythms(c),
          Array.from({ length: bound }, (_, k) => k + 1).filter((p) =>
            looks.every(([t, q]) => looks.every(([u, r]) => (t - u) % p || q === r)),
          ),
        );
      let all = true;
      for (let t = now; t < now + 6 * bound; t++) {
        const sure = certain(looks, t, bound, watch || bound),
          real = beat[t % period];
        assert.equal(memory.tell(c, t), trusted(looks, watch || bound) ? FREE : sure);
        assert(sure < 0 || sure === real || (watch && looks.every(([, q]) => q === FREE)));
        if (memory.proven[c] < 0) assert.equal(memory.doubts(c, t, real) === 0, sure === real);
        all &&= memory.tell(c, t) >= 0;
        compared++;
      }
      // Certain for two bounds in a row means certain for good.
      assert.equal(memory.settled(c, now), all);
      if (!varied && looks[0][1] === FREE && memory.proven[c] < 0) {
        let more = 0;
        while (!trusted([...looks, ...run(now, more, () => FREE)], watch || bound)) more++;
        assert.equal(memory.missing(c, now), more);
      }
      if (varied) {
        // A forecast is what would be certain if the bet is right and somebody watches from then on.
        const from = pick(0, bound),
          guess = memory.guess(c),
          seen = Array.from({ length: guess }, () => FREE);
        for (const [t, q] of looks) seen[t % guess] = q;
        const tell = memory.forecast(c, now, from);
        for (let k = 0; k < 2 * bound + from; k += pick(1, 5)) {
          const later = run(now + from, Math.max(0, k - from), (t) => seen[t % guess]),
            sure = certain([...looks, ...later], now + k, bound, bound);
          assert.equal(tell(k), sure < 0 ? STOP : sure);
        }
      }
    }
    return { compared };
    function run(from, long, what) {
      return Array.from({ length: long }, (_, k) => [from + k, what(from + k)]);
    }
  },
  /** Every rhythm up to a bound B is settled after P + B - 1 ticks, and some need them all. */
  patience({ bound }) {
    let words = 0;
    for (let period = 1; period <= bound; period++) {
      let most = 0;
      for (let code = 0; code < 1 << period; code++) {
        const word = Array.from({ length: period }, (_, k) => (code >> k) & 1);
        let least = 1;
        while (word.some((q, k) => q !== word[(k + least) % period])) least++;
        if (least < period) continue;
        words++;
        const memory = new Memory(bound, 0);
        memory.first[0] = 0;
        let t = 0;
        do {
          memory.clock(t);
          memory.note(0, t, word[t % period]);
          t++;
        } while (!memory.settled(0, t));
        assert(t <= (period === 1 ? bound : period + bound - 1));
        most = Math.max(most, t);
      }
      // The worst case, from the theorem of Fine and Wilf.
      let worst = bound;
      for (let p = 1; p <= bound; p++) worst = Math.max(worst, period + p - gcd(period, p));
      assert.equal(most, worst, `Rhythm ${period}, bound ${bound}`);
    }
    return { words };
  },
  /**
   * The same for bounds that are too large to try everything. The proof tells how to build
   * the worst case: link all beats that two rhythms share while they look alike, and block
   * only those that hang together with the first beat on which they part.
   */
  twins({ bound }) {
    for (let period = 2; period <= bound; period++) {
      let most = 0,
        worst = 0;
      for (let p = 1; p <= bound; p++) {
        const alike = period + p - gcd(period, p) - 1,
          group = Array.from({ length: period + p }, (_, k) => k);
        for (let t = 0; t < alike; t++) {
          const [a, b] = [group[t % period], group[period + (t % p)]];
          if (a !== b) group.forEach((g, k) => (group[k] = g === b ? a : g));
        }
        const word = Array.from({ length: period }, (_, k) =>
          Number(group[k] === group[alike % period]),
        );
        worst = Math.max(worst, alike + 1);
        let least = 1;
        while (word.some((q, k) => q !== word[(k + least) % period])) least++;
        if (least < period) continue;
        const memory = new Memory(bound, 0);
        memory.first[0] = 0;
        let t = 0;
        do {
          memory.clock(t);
          memory.note(0, t, word[t % period]);
          t++;
        } while (!memory.settled(0, t));
        assert(t > alike, `Rhythm ${period} passes for ${p} until tick ${alike}`);
        most = Math.max(most, t);
      }
      assert.equal(most, worst, `Rhythm ${period}, bound ${bound}`);
    }
    return { words: bound - 1 };
  },
  /** A world that changes its rhythm is noticed and learned again. */
  slip({ seed }) {
    const random = X.rng(seed),
      bound = 16,
      memory = new Memory(bound, 0),
      period = 5 + Math.floor(random() * 11),
      beat = (t) => +((t + (t < 200 ? 0 : 3)) % period < 2);
    memory.first[0] = 0;
    for (let t = 0; t < 400; t++) {
      if (t > 60 && t < 200) assert.equal(memory.tell(0, t), beat(t));
      if (t > 200 + 4 * bound) assert.equal(memory.tell(0, t), beat(t), `Rhythm ${period} at ${t}`);
      memory.clock(t);
      memory.note(0, t, beat(t));
    }
    assert(memory.restarts > 0);
    return {};
  },
  /** The flood on bit boards against a plain search with sets. */
  search({ seed, n, rigid }) {
    const lib = library(n),
      board = new F.Board(lib),
      outlook = new F.Outlook(board),
      { cells, tell } = playground(seed),
      random = X.rng(seed + 1),
      far = 45,
      S = lib.list.length;
    for (const [c, f] of cells) {
      let from = 0;
      while (from < far && f(from) !== FREE) from++;
      const calm = Array.from({ length: far + 20 }, (_, k) => f(k)).findLastIndex((q) => q) + 1;
      if (calm <= 12) outlook.open(c, calm);
      else outlook.timed.push({ c, tell: f });
    }
    const all = (list, k, symbol) => list.every((c) => tell(c, k) === symbol),
      body = (p, s) => occupied(lib, { p, s }),
      memo = new Map();
    /** Everything that can follow on a state at tick k. */
    function moves(tag, k) {
      const key = tag * 100 + k;
      if (memo.has(key)) return memo.get(key);
      const s = tag % S,
        p = (tag - s) / S,
        own = body(p, s),
        out = [];
      memo.set(key, out);
      for (const [way, [x, y]] of ways.entries()) {
        const there = body(p + x + W * y, s).filter((c) => !own.includes(c));
        if (all(own, k, RIDE + way) && there.every((c) => catches(tell(c, k), way)))
          out.push([(p + x + W * y) * S + s, 1, 0]);
      }
      if (!all(own, k, FREE)) return out;
      out.push([tag, 1, 0]);
      for (const [x, y] of ways)
        if (all(body(p + x + W * y, s), k, FREE)) out.push([(p + x + W * y) * S + s, 1, 0]);
      if (!rigid)
        for (const e of lib.list[s].edges) {
          const need = [...own, ...body(p, e.to), ...e.sweep.map(([x, y]) => p + x + W * y)];
          let fine = true;
          for (let u = 0; u < e.ticks && fine; u++) fine = all(need, k + u, FREE);
          if (fine) out.push([p * S + e.to, e.ticks, 1]);
        }
      return out;
    }
    // A start that is free right now.
    const starts = [];
    for (const c of cells.keys())
      for (let s = 0; s < S; s++) if (all(body(c, s), 0, FREE)) starts.push(c * S + s);
    /** All states that can be reached, tick by tick, with the fewest changes of shape. */
    const spread = (from) => {
      const wet = Array.from({ length: far + 1 }, () => new Map());
      wet[0].set(from, 0);
      for (let k = 0; k < far; k++)
        for (const [tag, changes] of wet[k])
          for (const [to, d, c] of moves(tag, k))
            if (k + d <= far && !(wet[k + d].get(to) <= changes + c))
              wet[k + d].set(to, changes + c);
      return wet;
    };
    // Some starts are dead ends. Take the best of a few.
    let start = -1,
      wet = [];
    for (let j = 0; j < 6; j++) {
      const from = starts[Math.floor(random() * starts.length)],
        found = spread(from);
      if (start < 0 || found[far].size > wet[far].size) {
        start = from;
        wet = found;
      }
    }
    assert(wet[far].size > 50, 'This playground is too small');
    const water = new F.Water(board),
      from = { p: Math.floor(start / S), s: start % S };
    F.flood(water, outlook, { from, limit: far, rigid });
    let states = 0,
      rides = 0;
    const listed = (sheet, k) => {
      const out = [];
      for (let s = 0; s < S; s++)
        if (sheet.has(s, k))
          for (let c = 0; c < W * H; c++)
            if (F.has(sheet.rows[s], k * board.size, board.index(c))) out.push(c * S + s);
      return out.sort((a, b) => a - b);
    };
    for (let k = 0; k <= far; k++) {
      const slow = [...wet[k].keys()].sort((a, b) => a - b);
      assert.deepEqual(listed(water, k), slow, `Tick ${k}`);
      states += slow.length;
    }
    // Earliest arrival at some states, with the fewest changes of shape.
    const reached = [...new Set(wet.flatMap((m) => [...m.keys()]))];
    for (let j = 0; j < 12; j++) {
      const goal = reached[Math.floor(random() * reached.length)],
        [p, s] = [Math.floor(goal / S), goal % S],
        first = wet.findIndex((m) => m.has(goal)),
        end = F.flood(water, outlook, {
          from,
          limit: far,
          rigid,
          target: (shape, _, rows, here) =>
            shape === s && F.has(rows, here, board.index(p)) ? board.index(p) : -1,
        });
      assert.equal(end.k, first);
      const path = F.route(water, outlook, end, 100);
      let at = from,
        k = 0,
        changes = 0;
      for (const step of path) {
        assert.equal(step.t, 100 + k);
        assert.deepEqual(step.from, at);
        if (step.kind === 'ride') {
          const own = occupied(lib, step.from),
            there = occupied(lib, step.to).filter((c) => !own.includes(c));
          assert(all(own, k, RIDE + step.way), 'Nothing carries the robot');
          assert(
            there.every((c) => catches(tell(c, k), step.way)),
            'It is carried into something',
          );
          rides++;
        } else
          for (let u = 0; u < step.d; u++)
            assert(all(swept(lib, step), k + u, FREE), 'The way is blocked');
        changes += +(step.kind === 'change');
        k += step.d;
        at = step.to;
      }
      assert.deepEqual([at, k], [{ p, s }, first]);
      assert.equal(changes, wet[first].get(goal), 'A way with fewer changes exists');
    }
    // States with a way back to ground that stays free from now on.
    const back = F.returns(new F.Sheet(board), outlook, far, rigid),
      calm = new Set();
    for (const c of cells.keys())
      for (let s = 0; s < S; s++)
        if (body(c, s).every((q) => cells.has(q) && !outlook.timed.some((x) => x.c === q)))
          if (body(c, s).every((q) => tell(q, 0) === FREE)) calm.add(c * S + s);
    let good = calm;
    const layers = [good];
    for (let k = far - 1; k >= 0; k--) {
      const now = new Set(calm);
      for (const c of cells.keys())
        for (let s = 0; s < S; s++)
          if (moves(c * S + s, k).some(([to, d]) => k + d <= far && layers[far - k - d]?.has(to)))
            now.add(c * S + s);
      layers.push(now);
      good = now;
    }
    for (let k = 0; k <= far; k += 5)
      assert.deepEqual(
        listed(back, k).filter((tag) => cells.has(Math.floor(tag / S))),
        [...layers[far - k]].sort((a, b) => a - b),
        `Way back at ${k}`,
      );
    return { states, rides };
  },
  /**
   * A place can be left out on purpose at some ticks. Whoever waits through such a tick is
   * not there any more afterwards, but a change of shape can still lead there.
   */
  within({ n }) {
    const lib = library(n),
      board = new F.Board(lib),
      p = 10 + W * 8;
    let tried = 0;
    for (const edge of board.edges) {
      if (edge.ticks < 2 || edge.s === edge.to) continue;
      const outlook = new F.Outlook(board),
        fine = new F.Sheet(board),
        water = new F.Water(board);
      for (let y = 2; y < 18; y++) for (let x = 4; x < 24; x++) outlook.open(x + W * y, 0);
      // Only one place, and in the new shape not at tick 1.
      for (let k = 0; k <= edge.ticks; k++)
        for (const s of [edge.s, edge.to]) {
          const at = fine.open(s, k);
          if (k !== 1 || s === edge.s) board.set(fine.rows[s], p, at);
        }
      for (const s of [edge.s, edge.to]) {
        const also = lib.list.map(() => board.make());
        if (s === edge.to) board.set(also[edge.to], p);
        const end = F.flood(water, outlook, {
          from: { p, s: edge.s },
          also,
          limit: edge.ticks,
          within: fine,
          target: (j, k, wet, here) =>
            j === edge.to && k === edge.ticks && F.has(wet, here, board.index(p))
              ? board.index(p)
              : -1,
        });
        assert(end, 'One more place to start from must not close a way');
        tried++;
      }
    }
    assert(tried > 20);
    return {};
  },
  /** What the timetable says must cover everything that a thing really touches. */
  world({ kind }) {
    let hits = 0;
    for (const seed of [0, 1, 2]) {
      const world = X.create(kind, seed),
        table = X.timetable(world),
        given = new Set(world.given),
        body = occupied(library(8), { p: world.goal, s: library(8).compact });
      assert(body.every((c) => world.ground[c] === X.FLOOR));
      for (const period of table.periods) assert(Number.isInteger(period) && period <= 24);
      // From tick 60 on all clocks are wrong.
      for (const m of world.things) m.slip = { at: 60, by: 1 + (seed % 3) };
      for (const t of [3, 17, 40, 41, 77]) {
        const now = table.symbols(t);
        for (let c = 0; c < W * H; c++) {
          if (world.ground[c] !== X.FLOOR) continue;
          let touched = null;
          for (let k = 0; k < 10; k++)
            touched ??= contact(world, c % W, Math.floor(c / W), t + (k + 0.5) / 10);
          if (!touched) continue;
          hits++;
          assert.equal(
            now[c],
            STOP,
            `${kind} ${seed}: ${touched} at ${c % W},${Math.floor(c / W)}`,
          );
          assert(!given.has(c), 'The first room has to be safe');
        }
      }
      if (table.periods.length === 1) {
        const [p] = table.periods;
        assert.deepEqual(table.symbols(5), table.symbols(5 + 2 * p));
        assert.deepEqual(table.symbols(100), table.symbols((100 + world.things[0].slip.by) % p));
      }
      // Guests respect claims, walls and each other.
      const guests = X.hosts(world),
        random = X.rng(seed);
      for (let t = 0; t < 400 && guests.list.length; t++) {
        const taken = guests.taken(),
          x = 10 + Math.floor(random() * 24),
          y = 3 + Math.floor(random() * 14),
          claims = new Set();
        for (let j = 0; j < 3; j++)
          for (let i = 0; i < 4; i++)
            if (!taken.has(x + i + W * (y + j))) claims.add(x + i + W * (y + j));
        guests.choose(claims, y);
        guests.move();
        const after = guests.taken(),
          size = guests.list.reduce((a, g) => a + (g.w ?? 1) * (g.h ?? 1), 0);
        assert.equal(after.size, size, 'Two guests in one place');
        for (const c of after.keys()) {
          assert.equal(world.ground[c], X.FLOOR);
          assert(!claims.has(c), 'A guest ignores the robot');
        }
      }
    }
    return { hits };
  },
  /** A trip that has to arrive, replayed by the independent check. */
  trip({ kind, seed, options = {}, world = {}, fails }) {
    const make = () => X.create(kind, seed, options.n ?? 8, world),
      run = E.explore(make(), options),
      mind = options.mind ?? 'learn';
    if (fails) assert.equal(run.why, fails, `${kind} ${seed}: ${run.why} at ${run.ticks}`);
    else assert(run.ok, `${kind} ${seed}: ${run.why} at ${run.ticks}`);
    const careful = mind === 'learn' || mind === 'avoid',
      seen = audit(make(), run, { careful, pace });
    const { stats } = run;
    assert.equal(run.steps.filter((s) => s.kind === 'change').length, stats.changes);
    if (options.rigid) assert.equal(stats.changes, 0);
    return { ticks: run.ticks, looks: seen.looks, retreats: seen.retreats, trips: 1 };
  },
  /** Robots that are not careful run into things for real. */
  crash({ kind, seeds, mind }) {
    let real = 0;
    for (const seed of seeds) {
      const run = E.explore(X.create(kind, seed), { mind });
      assert.equal(run.why, 'hit', `${kind} ${seed}`);
      real += +!!audit(X.create(kind, seed), run, { careful: false }).hit;
    }
    // The planner counts a cell as hit a little earlier than the bare shapes do.
    assert(real >= seeds.length - 1, `${real} of ${seeds.length} are real`);
    return { crashes: real };
  },
  /** No careful robot gets through where the limit says that none can. */
  limit({ kind, seeds }) {
    for (const seed of seeds) {
      const most = E.limit(X.create(kind, seed)),
        run = E.explore(X.create(kind, seed), { limit: 700 });
      assert.equal(run.ok, most.ok, `${kind} ${seed}: ${run.why}, limit ${most.why}`);
    }
    return {};
  },
  /**
   * If nobody stops it, every trip comes to an end by itself, and the answer is right: the
   * robot arrives where a careful robot can arrive, and it gives up where none can.
   */
  ends({ kind, seed, n = 8, sight = 8 }) {
    const o = { n, sight, luck: seed },
      make = () => X.create(kind, seed, n),
      run = E.explore(make(), { ...o, limit: 30000 }),
      most = E.limit(make(), o);
    assert.equal(run.why, most.why, `${kind} ${seed}: ${run.why} after ${run.ticks} ticks`);
    return { ends: 1 };
  },
  /**
   * The search looks up openings by whole ticks. One at a part of a tick, or at a tick that has
   * been worked out already, would be lost, and the tile would stay blocked for good.
   */
  openings({ kind, seed, options }) {
    const { open } = F.Outlook.prototype;
    let later = 0;
    F.Outlook.prototype.open = function (c, k) {
      assert(
        k >= F.TICKS || (Number.isInteger(k) && k >= this.ready),
        `Cell ${c} opens at ${k}, and tick ${this.ready} is next`,
      );
      later += +(k > 0);
      return open.call(this, c, k);
    };
    try {
      E.explore(X.create(kind, seed), { luck: seed, limit: 90, ...options });
    } finally {
      F.Outlook.prototype.open = open;
    }
    assert(later > 0, 'No cell ever opens later');
    return {};
  },
  /** How long the robot waits for others is drawn at random, and the same seed repeats a trip. */
  luck({ mind, seeds }) {
    const steps = (seed, luck) =>
      E.explore(X.create('crowd', seed), { mind, luck, limit: 60 }).steps;
    let differ = 0;
    for (const seed of seeds) {
      const [a, b, c] = [1, 1, 2].map((luck) => steps(seed, luck));
      assert.deepEqual(a, b);
      differ += +!isDeepStrictEqual(a, c);
    }
    assert(differ > 0, 'The draw changes nothing');
    return {};
  },
  /**
   * A panel stands in the near gap of a wall, and the other gap is some rows away. The longer
   * the way round, the longer the robot waits before it takes it.
   */
  gaps() {
    /** A hall with walls. The first panel leaves after 14 ticks, the second one stays. */
    const trip = (walls, luck = 0) => {
      const world = X.create('belts', 0),
        { ground, guests } = world;
      world.things.length = 0;
      world.goal = 28 + W * 10;
      for (const { x, far } of walls) {
        for (let y = 2; y < 21; y++)
          if (y < 10 || (y > 12 && !(y >= 10 + far && y < 13 + far))) ground[x + W * y] = X.WALL;
        const stops = [10, guests.length ? 10 : 6];
        guests.push({ type: 'panel', x: x + 1, y: 10, w: 1, h: 3, stops, least: 999, most: 999 });
      }
      world.given = [...ground.keys()].filter((c) => ground[c] === X.FLOOR);
      while (X.hosts(world).list[0].rest !== 14) world.seed++;
      const run = E.explore(world, { rigid: true, luck, limit: 200 });
      assert(run.ok);
      audit(world, run);
      return run.steps;
    };
    // The panel is gone soon. The robot waits for it, unless the way round is short.
    const row = (far) => Math.max(...trip([{ x: 14, far }]).map((s) => Math.floor(s.to.p / W)));
    assert.equal(row(4), 14);
    assert.equal(row(8), 10);
    // The second panel never leaves. How long the robot waits for it is a matter of luck.
    const waits = (far, luck) => {
      const walls = [
        { x: 10, far: 99 },
        { x: 20, far },
      ];
      return trip(walls, luck).filter((s) => s.kind === 'wait' && s.to.p % W > 10).length;
    };
    const lucks = [0, 1, 2, 3, 4, 5],
      near = lucks.map((luck) => waits(5, luck)),
      far = lucks.map((luck) => waits(8, luck));
    assert(far.every((wait, j) => wait >= near[j] && wait <= 16));
    assert(new Set(far).size > 1 && Math.max(...far) > Math.max(...near));
    return {};
  },
  /** The check has to notice every kind of damage. */
  damage({ kind, seed }) {
    const run = E.explore(X.create(kind, seed)),
      look = (r) => audit(X.create(kind, seed), r);
    look(run);
    const broken = (what, change) => {
      const copy = structuredClone(run);
      change(copy);
      assert.throws(() => look(copy), `Missed: ${what}`);
    };
    const cross = run.steps.findIndex((s) => s.why === 'cross' && s.kind === 'drive');
    assert(cross > 0);
    broken('a missing step', (r) => r.steps.splice(cross, 1));
    broken('a step at another time', (r) => (r.steps[cross].t += 1));
    broken('a jump', (r) => (r.steps[cross].to.p += 1));
    broken('a later start', (r) => {
      const wait = structuredClone(r.steps[cross]);
      r.steps.splice(cross, 0, { ...wait, kind: 'wait', to: wait.from });
      for (const s of r.steps.slice(cross + 1)) s.t++;
      r.log.splice(cross, 0, r.log[cross]);
      r.ticks++;
    });
    broken('eyes that see too far', (r) => (r.log[3] = Uint16Array.of(16 * (40 + W * 11))));
    // A single tile at a single tick, anywhere on the trip. Close to a machine the planner
    // may call a tile blocked a little earlier than the bare shapes do.
    const table = X.timetable(X.create(kind, seed)),
      random = X.rng(seed);
    for (let j = 0; j < 25; j++) {
      const t = Math.floor(random() * run.log.length),
        i = Math.floor(random() * run.log[t].length),
        c = run.log[t][i] >> 4,
        around = [0, 1, -1, W, -W].map((d) => table.symbols(t)[c + d]);
      if (around.every((q) => q === around[0]))
        broken('a false look at a single tile', (r) => (r.log[t][i] ^= 1));
    }
    broken('a blind spell', (r) => {
      for (let t = 5; t < r.steps[cross].t; t++) if (t % 24 === 7) r.log[t] = new Uint16Array(0);
    });
    broken('a wrong end', (r) => (r.ticks -= 1));
    broken('a goal that is not proven', (r) => {
      // Nobody has looked at the last room on one of the beats.
      for (const [t, row] of r.log.entries())
        if (t % 24 === 7) r.log[t] = row.filter((e) => (e >> 4) % W < X.RIGHT);
    });
    return {};
  },
  /**
   * What lies behind a belt decides whether a ride is safe. In all of these worlds a robot
   * that only looked at the belt was carried into the press or onto the other belt.
   */
  rides({ behind, n, go, phase }) {
    const [low, high] = n === 4 ? [10, 11] : [9, 13],
      strip = { y: low, h: high - low + 1, period: 24 },
      make = () => {
        const world = corridor(n, low, high),
          plan = seq([0, 24 - go], [1, go]);
        world.things.push({ type: 'belt', x: 12, w: 6, way: 0, plan, phase, ...strip });
        world.things.push(
          behind === 'press'
            ? { type: 'press', x: 18, w: 3, beat: seq([1, 12], [0, 12]), phase: 0, ...strip }
            : {
                type: 'belt',
                x: 18,
                w: 4,
                way: 2,
                plan: seq([0, 12], [1, 12]),
                phase: 0,
                ...strip,
              },
        );
        return world;
      },
      run = E.explore(make(), { n, sight: 12, limit: 300 });
    assert(run.ok, run.why);
    audit(make(), run);
    return { trips: 1 };
  },
  /** A belt never carries the body to a place where it would tip into a hole. */
  brink() {
    const lib = library(6),
      board = new F.Board(lib),
      ground = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (const x of [18, 19, 20]) ground[x + W * y] = HOLE;
    const places = (keep) =>
        lib.list.map((_, s) => {
          const out = board.make();
          for (let c = 0; c < W * H; c++)
            if ((c % W) + lib.list[s].w <= W && c + W * lib.list[s].h <= W * H && keep({ p: c, s }))
              board.set(out, c);
          return out;
        }),
      outlook = new F.Outlook(
        board,
        board.make(~0),
        places((state) => stands(lib, state, ground)),
      );
    for (let y = 5; y < 12; y++)
      for (let x = 8; x < 30; x++)
        outlook.timed.push({ c: x + W * y, tell: () => (x < 18 ? RIDE : FREE) });
    let carried = 0,
      kept = 0;
    for (const [s, shape] of lib.list.entries()) {
      const ride = outlook.carries(s, 0, 0);
      for (let y = 5; y + shape.h <= 12; y++) {
        const p = 18 - shape.w + W * y,
          fine = stands(lib, { p: p + 1, s }, ground);
        assert.equal(!!ride && F.has(ride, 0, board.index(p)), fine, `Shape ${s}`);
        if (fine) carried++;
        else kept++;
      }
    }
    assert(carried > 10 && kept > 5, `${carried} rides over the brink, ${kept} refused`);
    return {};
  },
  /** A door closes behind the robot, and the ground on the other side is not proven yet. */
  doors({ sight }) {
    let trips = 0,
      early = 0;
    for (const open of [11, 12, 15]) {
      const make = () => {
          const world = corridor(4, 10, 11);
          for (let c = 0; c < W * H; c++) if (c % W > 17) world.ground[c] = WALL;
          world.goal = 16 + W * 10;
          const door = { type: 'press', x: 13, y: 10, w: 3, h: 2, period: 24, phase: 0 };
          world.things.push({ ...door, beat: seq([0, open], [1, 24 - open]) });
          return world;
        },
        run = E.explore(make(), { n: 4, sight });
      assert(run.ok, `Door ${open}: ${run.why}`);
      audit(make(), run);
      assert(E.limit(make(), { n: 4, sight }).ok);
      early += +occupied(library(4), run.steps.at(-1).to).some((c) => run.memory.proven[c] < 0);
      trips++;
    }
    return { trips, early };
  },
  /**
   * Two doors that are open together only once in 552 ticks. A search that looks 400 ticks
   * ahead must not say that there is no way.
   */
  rare({ turn }) {
    const at = 23 * turn,
      make = () => {
        const world = corridor(4, 10, 11),
          door = { type: 'press', y: 10, w: 2, h: 2 };
        world.things.push(
          { ...door, x: 13, period: 23, beat: seq([0, 4], [1, 19]), phase: 0 },
          { ...door, x: 15, period: 24, beat: seq([0, 4], [1, 20]), phase: 24 - ((at + 2) % 24) },
        );
        return world;
      },
      o = { n: 4, sight: 12 };
    const most = E.limit(make(), o),
      run = E.explore(make(), o),
      know = E.explore(make(), { ...o, mind: 'know' });
    assert(most.ok && most.stats.whole, `The limit says ${most.why}`);
    assert.equal(know.why, 'reached');
    assert.equal(run.why, 'reached');
    // It goes through when the doors allow it, now or 552 ticks later.
    for (const { steps } of [run, know]) {
      const through = steps.findLast((s) => (s.from.p % W) + 1 === 12 && (s.to.p % W) + 1 === 13);
      assert.equal(through.t % 552, at);
    }
    audit(make(), run);
    audit(make(), know, { careful: false });
    return { trips: 2 };
  },
  /** Trips by hand that break a single rule. The check has to find it. */
  puppets() {
    const wait = (ticks) => new Array(ticks).fill('wait'),
      east = (ticks) => new Array(ticks).fill('drive 0'),
      west = (ticks) => new Array(ticks).fill('drive 2'),
      check = ({ world, o }, steps, message) => {
        const run = puppet(world, o, steps.flat(2));
        if (message) assert.throws(() => audit(world, run), message);
        else audit(world, run);
      },
      /** A door three tiles deep, and right behind it the goal. */
      door = (sight, open) => {
        const world = corridor(4, 10, 11),
          beat = seq([0, open], [1, 24 - open]);
        for (let c = 0; c < W * H; c++) if (c % W > 17) world.ground[c] = WALL;
        world.goal = 16 + W * 10;
        world.things.push({ type: 'press', x: 13, y: 10, w: 3, h: 2, period: 24, beat, phase: 0 });
        return { world, o: { n: 4, sight } };
      },
      // To the end of the room, 30 ticks of watching, up to the door, and there until tick 96,
      // when a new round begins.
      ready = [east(4), wait(30), east(4), wait(58)];
    check(door(6, 14), [ready, east(5)]);
    check(door(6, 14), [ready, wait(10), east(5)], /No certain way back at 109/);
    // From there it cannot see where it will land.
    check(door(3, 14), [ready, east(5)], /not certain/);
    // It has seen the goal, but not for a whole round. While it is on its way every step is
    // certain. Then the door closes, and nobody knows whether the goal stays free.
    const glance = [east(4), wait(30), east(2), wait(34), east(2), wait(14), west(2), wait(6)];
    check(door(5, 24), [...glance, east(7)]);
    check(door(5, 6), [...glance, east(7)], /No certain way back at 100/);
    // A belt that it knows by heart, and the ground behind it. If it sees less far, it has
    // watched that ground for 22 ticks only when the belt starts to move under it.
    const belt = (sight) => {
        const world = corridor(4, 10, 11),
          plan = seq([0, 20], [1, 4]);
        world.things.push({
          ...{ type: 'belt', x: 12, y: 10, w: 6, h: 2 },
          ...{ way: 0, plan, period: 24, phase: 0 },
        });
        return { world, o: { n: 4, sight } };
      },
      onto = [east(4), wait(30), east(3), wait(59), east(3), wait(17)],
      ride = new Array(4).fill('ride 0');
    check(belt(12), [...onto, ride, east(1)]);
    check(belt(6), [...onto, ride, east(1)], /No certain way back at 116/);
    return {};
  },
  /** A tile that changes its ways is learned anew, and early trust does not cost any looks. */
  relearn() {
    const bound = 24,
      see = (memory, from, to, what) => {
        for (let t = from; t < to; t++) {
          memory.clock(t);
          memory.note(0, t, what(t));
        }
      };
    // It strikes now and then, breaks its rhythm and stays quiet from then on.
    const memory = new Memory(bound, 0);
    memory.first[0] = 0;
    see(memory, 0, 100, (t) => +(t % 7 === 0));
    assert(memory.moved[0] && memory.proven[0] < 0);
    see(memory, 100, 160, () => FREE);
    assert(memory.restarts > 0 && memory.ever[0]);
    assert(!memory.moved[0] && memory.proven[0] > 0, 'A tile that has calmed down can be trusted');
    // Whoever trusts after 12 ticks still counts the looks that come later.
    const hasty = new Memory(bound, 12);
    hasty.first[0] = 0;
    see(hasty, 0, 40, () => FREE);
    assert.equal(hasty.proven[0], 12);
    see(hasty, 40, 41, () => STOP);
    // No rhythm up to 24 is free for 40 ticks and then blocked. So it starts again.
    assert.equal(hasty.restarts, 1);
    assert.equal(hasty.proven[0], -1);
    return {};
  },
};
if (!isMainThread) {
  parentPort.on('message', async ({ name, job }) => {
    try {
      parentPort.postMessage({ result: await jobs[name](job) });
    } catch (error) {
      parentPort.postMessage({ error: `${name} ${JSON.stringify(job)}\n${error.stack}` });
    }
  });
} else main();

/** Balance over holes, worked out in two ways. */
function balance() {
  const lib = library(8),
    random = X.rng(4);
  let steady = 0,
    tips = 0;
  for (let j = 0; j < 4000; j++) {
    const s = Math.floor(random() * lib.list.length),
      ground = new Uint8Array(W * H),
      p = 10 + W * 5;
    for (const c of occupied(lib, { p, s })) if (random() < 0.4) ground[c] = X.HOLE;
    const cells = occupied(lib, { p, s }).map((c) => [c % W, Math.floor(c / W)]),
      fine = stands(lib, { p, s }, ground);
    assert.equal(
      fine,
      firm(cells, (x, y) => ground[x + W * y] === X.HOLE),
    );
    if (fine) steady++;
    else tips++;
  }
  assert(steady > 300 && tips > 300);
}
function errors() {
  const world = X.create('hammers', 0);
  for (const bad of [
    { n: 3 },
    { n: 17 },
    { n: 6.5 },
    { sight: 0 },
    { bound: 40 },
    { bound: 0 },
    { watch: 30 },
    { mind: 'magic' },
  ])
    assert.throws(() => E.explore(world, bad), JSON.stringify(bad));
  assert.throws(() => X.create('volcano'));
  assert.throws(() => X.create('tide', -1));
  assert.throws(() => X.create('toString'));
  assert(
    !fits(
      [
        [0, 0],
        [1, 1],
        [2, 0],
        [3, 0],
      ],
      2,
    ),
  );
}
async function main() {
  const start = performance.now();
  balance();
  errors();
  const kinds = Object.keys(X.kinds),
    empty = (kind) => ['trip', { kind, seed: 0, options: { mind: 'avoid' }, fails: 'no way' }],
    list = [
      // The slowest ones first, so that no thread ends up with a long one alone.
      ['limit', { kind: 'lighthouse', seeds: [0, 2, 24] }],
      // Short sight and small bodies need the longest search. Some of these robots used to run in
      // circles: they came back to the same lookout at the same beats, or asked about a wall.
      ['ends', { kind: 'medley', seed: 0, n: 4, sight: 4 }],
      ['ends', { kind: 'lighthouse', seed: 113 }],
      ['ends', { kind: 'belts', seed: 2, n: 4, sight: 4 }],
      ['ends', { kind: 'carousel', seed: 1, n: 4, sight: 6 }],
      // Here the only way back leads over three belts and takes longer than two rounds.
      ['trip', { kind: 'belts', seed: 109, options: { rigid: true, luck: 109 } }],
      ['trip', { kind: 'ferries', seed: 4 }],
      ['trip', { kind: 'hammers', seed: 1, options: { n: 16, watch: 12 } }],
      ['trip', { kind: 'presses', seed: 2, options: { n: 12 } }],
      ...kinds
        .flatMap((kind) => [1, 3].map((seed) => ['trip', { kind, seed: seed + 30 }]))
        .filter(([, { kind, seed }]) => kind !== 'lighthouse' || seed !== 31),
      ['trip', { kind: 'carousel', seed: 2, options: { bound: 28, sight: 9 } }],
      ['trip', { kind: 'belts', seed: 3, options: { n: 6 } }],
      ['trip', { kind: 'tide', seed: 5, options: { n: 4 } }],
      ['trip', { kind: 'presses', seed: 4, options: { bound: 16 }, world: { longest: 16 } }],
      ['trip', { kind: 'hammers', seed: 3, options: { rigid: true } }],
      ['trip', { kind: 'crevasses', seed: 2, options: { mind: 'avoid' } }],
      ['trip', { kind: 'crowd', seed: 2, options: { luck: 5 }, world: { density: 0.12 } }],
      ...['hammers', 'carousel', 'belts'].map(empty),
      ...kinds.map((kind) => ['trip', { kind, seed: 2, options: { mind: 'know' } }]),
      ...['crowd', 'maze', 'keeper'].flatMap((kind) =>
        ['learn', 'guess'].map((mind) => ['openings', { kind, seed: 1, options: { mind } }]),
      ),
      ['openings', { kind: 'crowd', seed: 1, options: { mind: 'react' } }],
      ['openings', { kind: 'hammers', seed: 1, options: { watch: 1 } }],
      ['luck', { mind: 'learn', seeds: [1] }],
      ['rides', { behind: 'press', n: 8, go: 1, phase: 12 }],
      ['rides', { behind: 'press', n: 4, go: 2, phase: 12 }],
      ['rides', { behind: 'belt', n: 4, go: 1, phase: 0 }],
      ['rides', { behind: 'belt', n: 8, go: 3, phase: 0 }],
      ['brink', {}],
      ['doors', { sight: 3 }],
      ['doors', { sight: 4 }],
      ['rare', { turn: 1 }],
      ['rare', { turn: 19 }],
      ['puppets', {}],
      ['relearn', {}],
      ['within', { n: 4 }],
      ['within', { n: 6 }],
      ['luck', { mind: 'guess', seeds: [1, 2, 3] }],
      ['gaps', {}],
      ['damage', { kind: 'hammers', seed: 2 }],
      ['damage', { kind: 'carousel', seed: 1 }],
      ['crash', { kind: 'hammers', seeds: [0, 1, 2, 3], mind: 'guess' }],
      ['crash', { kind: 'presses', seeds: [0, 1, 2, 3], mind: 'guess' }],
      ['crash', { kind: 'carousel', seeds: [0, 1, 2], mind: 'react' }],
      ['crash', { kind: 'lighthouse', seeds: [1, 2, 3], mind: 'guess' }],
      ...kinds.map((kind) => ['world', { kind }]),
      ...[4, 5, 6].flatMap((n) =>
        Array.from({ length: 10 }, (_, j) => ['search', { seed: 10 * n + j, n }]),
      ),
      ['search', { seed: 7, n: 5, rigid: true }],
      ...Array.from({ length: 24 }, (_, seed) => ['recall', { seed }]),
      ...[4, 7, 10].map((bound) => ['patience', { bound }]),
      ...[12, 24, 32].map((bound) => ['twins', { bound }]),
      ...[1, 2, 3, 4].map((seed) => ['slip', { seed }]),
    ];
  const sums = {};
  await new Promise((done, reject) => {
    let left = list.length;
    const queue = [...list],
      crew = Array.from(
        { length: Math.min(4, os.availableParallelism()) },
        () => new Worker(__filename),
      );
    const close = () => crew.forEach((w) => w.terminate());
    for (const worker of crew) {
      const next = () => {
        const item = queue.shift();
        if (item) worker.postMessage({ name: item[0], job: item[1] });
      };
      worker.on('error', reject);
      worker.on('message', ({ error, result }) => {
        if (error) {
          close();
          reject(Error(error));
          return;
        }
        for (const [key, value] of Object.entries(result)) sums[key] = (sums[key] ?? 0) + value;
        if (!--left) {
          close();
          done(null);
        } else next();
      });
      next();
    }
  });
  console.log(
    `Explorer: ${sums.trips} trips, ${sums.looks} looks and ${sums.retreats} ways back checked, ` +
      `${sums.ends} long trips with the right end, ${sums.crashes} crashes of careless robots ` +
      `confirmed, ${sums.states} search states and ${sums.compared} forecasts equal to a slow ` +
      `search, ${sums.words} rhythms tried. ` +
      `${((performance.now() - start) / 1000).toFixed(1)} s`,
  );
}
