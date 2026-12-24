/* Tests for the module shapes, the synchronized crossings and their energy books.
 * Long replays run on a few worker threads. */
'use strict';
const assert = require('node:assert/strict'),
  os = require('node:os'),
  { Worker, isMainThread, parentPort } = require('node:worker_threads');
const K = require('../src/lattice'),
  X = require('../src/crossing'),
  S = require('../src/siphon'),
  audit = require('./crossing-audit');
const { sub, add, norm, dot } = K.vector;
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
/** Any monotone motion inside the time slot has to be safe, not only the smooth one. */
const pace = (part, e) => part ** (1 + 3 * Math.abs(Math.sin(e.id * 12.9898 + e.t * 78.233)));
const plan = ({ shape, stance, kind, options, ...rest }) =>
  X.cross({ shape, stance, course: X.fitted(shape, stance, kind, options), ...rest });

const jobs = {
  /** Plan, replay and check the energy books of one crossing. */
  replay(job) {
    const run = plan(job);
    assert(run.ok, `${job.shape} ${job.stance} ${job.kind}: ${run.reason}`);
    const seen = audit(run, { samples: 4 });
    audit(run, { samples: 3, profile: pace });
    const n = run.modules.length,
      flow = S.flows(run),
      total = (list) => list.reduce((a, b) => a + b, 0);
    assert.equal(n, Math.floor(job.modules / (job.lanes ?? 1)) * (job.lanes ?? 1));
    assert(near(total(flow.up), run.metrics.up, 2e-2 * run.metrics.up + 1e-6));
    // Whatever the route, the swarm ends exactly as much higher as the floor does.
    const gained = run.metrics.up - run.metrics.down,
      ends = run.modules.map((m) => m.at[2]);
    const last = [...run.modules.map((m) => m.at)];
    for (const e of run.events) last[e.id] = e.to;
    assert(near(gained, total(last.map((c) => c[2])) - total(ends), 1e-6 * run.metrics.up + 1e-6));
    let before = Infinity;
    for (const share of [0, 0.5, 0.8, 1]) {
      const { work, spilled } = S.battery(flow, { share });
      const least = S.bound(flow, share);
      assert(work >= least - 1e-6, 'Less battery work than the limit');
      assert(work <= before + 1e-9, 'Better sharing cannot cost more');
      // Only an endless store on the line gets there. Private stores never do better.
      assert(near(S.battery(flow, { share, buffer: 1e9 }).work, least, 1e-6 * least + 1e-6));
      assert(S.alone(run, { share, buffer: 1e9 }) >= least * (1 - 1e-3) - 1e-6);
      assert(S.alone(run, { share, buffer: 0.2 }) >= S.alone(run, { share, buffer: 1 }) - 1e-9);
      // Energy in equals energy out.
      assert(
        near(
          work - spilled,
          total(flow.up) - share * total(flow.down),
          1e-6 * run.metrics.up + 1e-6,
        ),
      );
      assert(S.battery(flow, { share, buffer: 2 }).work <= work + 1e-9);
      before = work;
    }
    assert(near(S.alone(run), total(flow.up), 1e-6 * run.metrics.up + 1e-6));
    return { time: run.metrics.time, lift: run.metrics.lift, stable: seen.stable };
  },
  /** The same crossing with and without climbing modules paired with falling ones. */
  siphon({ gain, ...job }) {
    const work = (run) => S.battery(S.flows(run), { share: 0.8 }).work / run.modules.length;
    const plain = plan(job),
      paired = plan({ ...job, siphon: true });
    assert(plain.ok && paired.ok);
    audit(paired, { samples: 3 });
    assert(work(paired) * gain < work(plain), `${work(plain)} to ${work(paired)}`);
    return { before: work(plain), after: work(paired) };
  },
  /** Lanes a fraction of a beat apart must stay safe and save battery work. */
  stagger({ gain, ...job }) {
    const work = (run) => S.battery(S.flows(run), { share: 0.8 }).work / run.modules.length;
    const run = plan({ ...job, keep: true });
    assert(run.ok, run.reason);
    const late = S.stagger(run, S.tune(run));
    audit(late, { samples: 2 });
    audit(late, { samples: 2, profile: pace });
    assert(late.metrics.time < run.metrics.time + 4 * job.lanes);
    assert(near(late.metrics.up, run.metrics.up));
    // Lanes that start at any other moment are just as safe.
    const loose = S.stagger(
      run,
      [5, 0, 10].slice(0, job.lanes).map((x) => x / 12),
    );
    audit(loose, { samples: 2 });
    assert(near(loose.metrics.up, run.metrics.up));
    assert(work(late) * gain < work(run), `${work(run)} to ${work(late)}`);
    return { before: work(run), after: work(late) };
  },
  /** Lanes that set out together, on clocks that disagree, spread out by themselves and stay safe. */
  listen({ gain, ...job }) {
    const work = (run) => S.battery(S.flows(run), { share: 0.8 }).work / run.modules.length;
    const run = plan({ ...job, keep: true });
    assert(run.ok, run.reason);
    const starts = Array.from({ length: job.lanes }, (_, i) => (0.02 * ((i * 7) % 5)) / 5),
      speed = (lane, beat) => (lane === 1 && beat > 60 && beat < 60.4 ? 0 : 1 - lane / 200);
    const own = S.listen(run, { starts, speed });
    audit(own, { samples: 1 });
    assert(near(own.metrics.up, run.metrics.up));
    assert(own.metrics.time < run.metrics.time * 1.12);
    assert(
      own.clocks.every((c) => c.length === run.beats + 1 && c.every((t, k) => !k || t > c[k - 1])),
    );
    assert(work(own) * gain < work(run), `${work(run)} to ${work(own)}`);
    // Without listening nothing changes, and lanes with equal clocks stay in step.
    const deaf = S.listen(run, { most: 0 });
    assert(near(deaf.metrics.time, run.metrics.time, 1e-6 * run.metrics.time));
    assert(near(work(deaf), work(run), 1e-3 * work(run)));
    return { before: work(run), after: work(own) };
  },
  /** The page mirrors plans that would pass on the far side. They have to be just as safe. */
  async mirror(job) {
    const { mirror } = await import('../src/crossing-kernel.mjs'),
      run = plan(job),
      other = mirror(run);
    assert(run.ok && other !== run, run.reason);
    assert(run.events.some((e, i) => e.from[1] * other.events[i].from[1] < -1));
    audit(other, { samples: 3 });
    return {};
  },
  /** A stance that has to dip below the floor cannot change level. */
  stuck(job) {
    assert(K.dip(K.shape(job.shape, job.stance)) > 0);
    const run = plan(job);
    assert(!run.ok, 'Expected no plan');
    return { reason: run.reason };
  },
  /** Contacts between edges can peak between two samples, so replay these three degrees at a time. */
  fine(job) {
    const run = plan(job);
    assert(run.ok, run.reason);
    audit(run, { samples: Math.round((run.beat * 60) / Math.PI), profile: (part) => part });
    return {};
  },
  /** The quick table of swept cells has to match one built with a far stricter tolerance. */
  strict({ base }) {
    const table = (made) =>
      made.moves.map((list) =>
        list.map((m) => [m.to, m.support, m.stop, m.clear.map(String).sort()]),
      );
    assert.deepEqual(table(K.derive(base)), table(K.derive(base, K.GRAZE)));
    return {};
  },
  /** The replay has to notice every kind of damage. */
  damage(job) {
    const run = plan(job);
    audit(run, { samples: 3 });
    const broken = (change) => {
      const copy = structuredClone(run);
      change(copy);
      assert.throws(() => audit(copy, { samples: 3 }), `Missed: ${change}`);
    };
    const busiest = run.events.findIndex((e) => e.t > run.beats / 2);
    broken((r) => r.events.splice(busiest, 1));
    broken((r) => (r.events[busiest].t += 1));
    broken((r) => (r.events[busiest].angle *= 0.9));
    broken((r) => (r.events[busiest].axis = r.events[busiest].axis.map((x) => -x)));
    broken((r) => (r.events[busiest].p[2] += 0.05));
    broken((r) => (r.modules[3].at[2] -= 0.05));
    broken((r) => (r.course.boxes.find((b) => b.tag === 'wall').high[2] += 0.1));
    broken((r) => (r.metrics.up *= 1.01));
    broken((r) => (r.beat *= 0.9));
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

function geometry() {
  // Face, edge and corner neighbors, then pivots and their angles in degrees.
  const expected = {
    triangle: [[5, 15, 18], 36, [60, 120, 180, 240]],
    cube: [[6, 12, 8], 48, [90, 180]],
    hexagon: [[8, 12, 0], 36, [120, 180]],
    dodecahedron: [[12, 0, 6], 48, [120]],
    octahedron: [[14, 0, 0], 0, []],
  };
  for (const [base, [contacts, count, angles]] of Object.entries(expected)) {
    const { basis, bodies, near: around, moves, at } = K.shape(base);
    const cell = Math.abs(dot(basis[0], K.vector.cross(basis[1], basis[2])));
    assert(near(cell, bodies.length), 'The solids do not fill space');
    for (const [type, body] of bodies.entries()) {
      assert(near(body.volume, 1));
      const kinds = ['face', 'edge', 'corner'].map(
        (c) => around[type].filter((n) => n.contact === c).length,
      );
      assert.deepEqual(kinds, contacts);
      assert.equal(body.faces.length, contacts[0]);
      for (const n of around[type])
        assert(K.overlap(body, K.carry(bodies[n.cell[3]], n.center)) < 1e-9, 'Neighbors overlap');
      assert.equal(moves[type].length, count);
      const found = new Set(moves[type].map((m) => Math.round((m.angle * 180) / Math.PI)));
      assert.deepEqual(
        [...found].sort((a, b) => a - b),
        angles,
      );
      const key = (list) => list.map(String).sort().join(' ');
      for (const m of moves[type]) {
        const target = sub(at(m.to), at([0, 0, 0, type]));
        const landed = body.points.map((p) => K.turn(p, m.p, m.d, m.angle));
        assert(
          K.matches(
            landed,
            bodies[m.to[3]].points.map((p) => add(p, target)),
          ),
          'A pivot leaves the lattice',
        );
        assert(!m.clear.some((c) => key([c]) === key([m.support]) || key([c]) === key([m.stop])));
        // The way back starts at the target, leans on the old stop and sweeps the same cells.
        const from = ([u, v, w, t]) => [u - m.to[0], v - m.to[1], w - m.to[2], t];
        const back = moves[m.to[3]].find(
          (r) =>
            key([r.to]) === key([from([0, 0, 0, type])]) &&
            key([r.support]) === key([from(m.stop)]) &&
            key([r.stop]) === key([from(m.support)]) &&
            near(r.angle, m.angle),
        );
        assert(back, 'A pivot cannot be undone');
        assert(near(back.up, m.down) && near(back.down, m.up) && near(back.net, -m.net));
        const cells = (list, own) => key([...list, own]);
        assert.equal(
          cells(back.clear, [0, 0, 0, m.to[3]]),
          cells(m.clear.map(from), from([0, 0, 0, type])),
        );
      }
    }
  }
  assert.throws(() => K.shape('ball'));
  assert.throws(() => K.shape('cube', 'upright'));
}
/** The planner's separating axes and the replay's GJK distance must agree on random pairs. */
function contacts() {
  let seed = 11;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
  const names = Object.keys(K.definitions);
  let touching = 0,
    apart = 0;
  for (let i = 0; i < 3000; i++) {
    const a = K.shape(names[i % 5]).bodies[0],
      b = K.shape(names[(i * 7 + 2) % 5]).bodies[0],
      axis = [random(), random(), random()],
      d = axis.map((x) => x / norm(axis)),
      moved = K.carry(b, [random() * 1.6, random() * 1.6, random() * 1.6], {
        p: [0, 0, 0],
        d,
        angle: random() * Math.PI,
      });
    const depth = K.overlap(a, moved, -Infinity),
      gap = audit.gap(a.points, moved.points);
    if (Math.abs(depth) < 1e-4) continue;
    assert.equal(depth > 0, gap === 0, 'The two collision tests disagree');
    if (depth > 0) touching++;
    else apart++;
  }
  assert(touching > 500 && apart > 500);
}
function dips() {
  const hex = Math.cbrt(2 / (3 * Math.sqrt(3))),
    tri = Math.cbrt(4 / Math.sqrt(3)),
    known = {
      'cube/flat': Math.SQRT2 - 1,
      'cube/flat-turned': Math.SQRT2 - 1,
      'triangle/flat': tri * (1 - Math.sqrt(3) / 2),
      'triangle/upright': tri * (Math.sqrt(7) / 2 - 1),
      'triangle/upright-turned': tri * (Math.sqrt(7) / 2 - 1),
      'hexagon/upright': hex,
      'hexagon/upright-turned': hex,
      'octahedron/flat': Infinity,
    };
  for (const [base, list] of Object.entries(K.stances))
    for (const stance of Object.keys(list)) {
      const s = K.shape(base, stance),
        depth = K.dip(s),
        exact = known[s.key] ?? 0;
      assert(
        depth === exact || near(depth, exact, 1e-9),
        `${s.key} dips ${depth}, expected ${exact}`,
      );
    }
}
function limits() {
  assert.throws(() => X.course('moat'));
  assert.throws(() => X.course('wall', { height: -1 }));
  assert.throws(() => X.course('gap', { gap: NaN }));
  assert.throws(() => X.cross({ modules: 3 }));
  assert.throws(() => X.cross({ lanes: 0 }));
  assert.throws(() => X.cross({ modules: 12, lanes: 6 }));
  const none = X.cross({ shape: 'octahedron', modules: 12 });
  assert(!none.ok && /cannot pivot/.test(none.reason) && !none.events.length);
}
/** The rounded courses stay close to the wish, and every step is a whole number of layers. */
function heights() {
  for (const [shape, list] of Object.entries(K.stances))
    for (const stance of Object.keys(list)) {
      const layer = K.layer(K.shape(shape, stance)),
        { height, steps } = X.fitted(shape, stance, 'stairs').options,
        rise = height / steps / layer;
      assert(near(rise, Math.round(rise), 1e-9), `${shape} ${stance}: steps of ${rise} layers`);
      assert(Math.abs(height - 4) < 0.55, `${shape} ${stance}: stairs of ${height}`);
    }
}
/** The last row stands on the upper floor, and a swarm that would hang in the air is refused. */
function feet() {
  const run = plan({ shape: 'dodecahedron', stance: 'flat', kind: 'ledge', modules: 48 });
  assert(run.ok, run.reason);
  const last = run.modules.map((m) => m.at);
  for (const e of run.events) last[e.id] = e.to;
  const floor = K.shape('dodecahedron', 'flat').floor,
    low = Math.min(...last.map((c) => c[2])) - floor;
  assert(near(low, run.course.end, 1e-6), `The swarm ends ${low - run.course.end} above the floor`);
  audit(run, { samples: 2 });
  const short = plan({ shape: 'triangle', stance: 'edge', kind: 'wall', modules: 16 });
  assert(!short.ok && /foot on the ground/.test(short.reason), short.reason);
}
async function main() {
  const start = performance.now();
  heights();
  feet();
  geometry();
  contacts();
  dips();
  limits();
  const small = { height: 3 };
  const list = [
    ['replay', { shape: 'hexagon', stance: 'edge', kind: 'wall', modules: 64, lanes: 2 }],
    [
      'replay',
      {
        shape: 'dodecahedron',
        stance: 'flat',
        kind: 'window',
        options: { opening: 4 },
        modules: 32,
      },
    ],
    ['replay', { shape: 'triangle', stance: 'edge', kind: 'wall', modules: 32 }],
    [
      'replay',
      { shape: 'cube', stance: 'edge', kind: 'around', options: { width: 6 }, modules: 32 },
    ],
    ['replay', { shape: 'dodecahedron', stance: 'flat', kind: 'ledge', modules: 28 }],
    [
      'replay',
      { shape: 'cube', stance: 'edge', kind: 'wall', options: { landing: -2 }, modules: 28 },
    ],
    ['replay', { shape: 'hexagon', stance: 'flat', kind: 'stairs', modules: 24 }],
    ['replay', { shape: 'cube', stance: 'flat', kind: 'gap', modules: 24 }],
    ['replay', { shape: 'hexagon', stance: 'edge', kind: 'under', modules: 24 }],
    ['replay', { shape: 'dodecahedron', stance: 'blunt-turned', kind: 'drop', modules: 24 }],
    [
      'replay',
      { shape: 'hexagon', stance: 'upright', kind: 'around', options: { width: 6 }, modules: 24 },
    ],
    // Lying prisms sidestep in a staircase and need a long way to do it.
    [
      'replay',
      { shape: 'hexagon', stance: 'edge', kind: 'around', options: { width: 10 }, modules: 32 },
    ],
    // The top of this wall pokes out of the region that the planner searches.
    [
      'replay',
      {
        shape: 'cube',
        stance: 'corner-turned',
        kind: 'around',
        options: { width: 6 },
        modules: 48,
        shift: [0.35, 0, 0],
      },
    ],
    [
      'siphon',
      { shape: 'dodecahedron', stance: 'flat', kind: 'wall', options: small, modules: 32, gain: 2 },
    ],
    [
      'siphon',
      { shape: 'triangle', stance: 'edge', kind: 'wall', options: small, modules: 32, gain: 1.1 },
    ],
    ['siphon', { shape: 'hexagon', stance: 'flat', kind: 'open', modules: 32, gain: 3 }],
    ['stagger', { shape: 'hexagon', stance: 'edge', kind: 'wall', modules: 64, lanes: 2, gain: 3 }],
    ['stagger', { shape: 'cube', stance: 'edge', kind: 'gap', modules: 48, lanes: 3, gain: 2 }],
    [
      'listen',
      { shape: 'hexagon', stance: 'edge', kind: 'wall', modules: 128, lanes: 4, gain: 2.5 },
    ],
    [
      'listen',
      { shape: 'triangle', stance: 'edge', kind: 'wall', modules: 192, lanes: 8, gain: 1.4 },
    ],
    ['mirror', { shape: 'triangle', stance: 'upright', kind: 'around', modules: 24 }],
    ['mirror', { shape: 'cube', stance: 'flat', kind: 'around', modules: 24 }],
    ['mirror', { shape: 'dodecahedron', stance: 'blunt-turned', kind: 'around', modules: 24 }],
    ['stuck', { shape: 'cube', stance: 'flat', kind: 'wall', modules: 16 }],
    ['stuck', { shape: 'hexagon', stance: 'upright', kind: 'ledge', modules: 16 }],
    ['stuck', { shape: 'triangle', stance: 'flat', kind: 'wall', modules: 16 }],
    ['strict', { base: 'triangle' }],
    ['strict', { base: 'hexagon' }],
    ['strict', { base: 'cube' }],
    ['strict', { base: 'dodecahedron' }],
    ['fine', { shape: 'cube', stance: 'corner-turned', kind: 'stairs', modules: 48 }],
    ['fine', { shape: 'dodecahedron', stance: 'flat', kind: 'wall', options: small, modules: 10 }],
    ['damage', { shape: 'hexagon', stance: 'edge', kind: 'wall', options: small, modules: 16 }],
  ];
  await new Promise((done, reject) => {
    let left = list.length;
    const queue = [...list.entries()],
      crew = Array.from(
        { length: Math.min(4, os.availableParallelism()) },
        () => new Worker(__filename),
      );
    const close = () => crew.forEach((w) => w.terminate());
    for (const worker of crew) {
      const next = () => {
        const item = queue.shift();
        if (item) worker.postMessage({ name: item[1][0], job: item[1][1] });
      };
      worker.on('error', reject);
      worker.on('message', ({ error }) => {
        if (error) {
          close();
          return reject(Error(error));
        }
        if (--left) next();
        else {
          close();
          done(undefined);
        }
      });
      next();
    }
  });
  console.log(
    `Crossing checks passed: 5 solids, 3,000 random contacts and ${list.length} replays in ${((performance.now() - start) / 1000).toFixed(0)} s.`,
  );
}
