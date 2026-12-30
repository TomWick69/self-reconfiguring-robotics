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
    // No line can share more than its motors turn into work, so only ideal ones share it all.
    for (const [share, motor] of [
      [0, 0.7],
      [0, S.MOTOR],
      [0.5, S.MOTOR],
      [0.8, S.MOTOR],
      [1, 1],
    ]) {
      const { work, spilled } = S.battery(flow, { share, motor });
      const least = S.bound(flow, share, motor);
      assert(work >= least - 1e-6, 'Less battery work than the limit');
      assert(work <= before + 1e-9, 'Better sharing cannot cost more');
      // Only an endless store on the line gets there. Private stores never do better.
      assert(near(S.battery(flow, { share, motor, buffer: 1e9 }).work, least, 1e-6 * least + 1e-6));
      assert(S.alone(run, { share, motor, buffer: 1e9 }) >= least * (1 - 1e-3) - 1e-6);
      assert(
        S.alone(run, { share, motor, buffer: 0.2 }) >=
          S.alone(run, { share, motor, buffer: 1 }) - 1e-9,
      );
      // Energy in equals energy out: electricity becomes lifting work at the rate of the motor.
      assert(
        near(
          motor * (work - spilled),
          total(flow.up) - share * total(flow.down),
          1e-6 * run.metrics.up + 1e-6,
        ),
      );
      assert(S.battery(flow, { share, motor, buffer: 2 }).work <= work + 1e-9);
      const used = S.match(flow, share);
      assert(used >= 0 && used <= 1 + 1e-9, 'More falling work used than there is');
      before = work;
    }
    assert(near(S.alone(run) * S.MOTOR, total(flow.up), 1e-6 * run.metrics.up + 1e-6));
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
    counted(late);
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
    counted(own);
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
  /** Whoever holds a hinge has to rest until the pivot on it has landed. */
  holder(job) {
    const run = plan({ ...job, siphon: true });
    audit(run, { samples: 1 });
    let found = 0;
    for (const [i, e] of run.events.slice(0, 40).entries())
      for (let early = 1; early < 5; early++) {
        const own = run.events.filter((x) => x.id === e.id && x.t < e.t);
        if (e.t - early < Math.max(0, ...own.map((x) => x.t + x.d))) continue;
        const events = run.events.map((x, j) => (j === i ? { ...x, t: x.t - early } : x)),
          beats = Math.max(...events.map((x) => x.t + x.d));
        try {
          audit({ ...run, events, beats }, { samples: 1 });
        } catch (error) {
          found += +/leaves in the middle/.test(error.message);
        }
      }
    assert(found, 'No holder of a hinge was seen leaving');
    return {};
  },
};
/** The totals of a run have to fit its clock, whatever was done to its timing. */
function counted(run) {
  const moving = Array(run.beats).fill(0);
  for (const e of run.events) for (let t = e.t; t < e.t + e.d; t++) moving[t]++;
  const { beats, peak, mean, time } = run.metrics;
  assert.equal(beats, run.beats);
  assert.equal(peak, Math.max(...moving));
  assert(near(mean, moving.reduce((a, b) => a + b, 0) / run.beats));
  assert(near(time, (run.beats * run.beat) / (Math.PI / 2)));
}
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
      assert(around[type].length <= 64, 'The keys of the strand search are too narrow');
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
/** Every size that the page offers gives real boxes, also with a far floor above the wall. */
function boxes() {
  for (const kind of Object.keys(X.courses))
    for (const landing of [-8, -1, 0, 0.5, 1, 3, 6])
      for (const height of [1, 3, 10])
        for (const [opening, sill] of [
          [1, 0],
          [3, 1.5],
          [6, 5],
        ]) {
          const { boxes: list } = X.course(kind, { landing, height, opening, sill });
          for (const { low, high, tag } of list) {
            assert(
              low.every((x, i) => x < high[i]),
              `${kind} ${landing} ${height} has an empty box`,
            );
            assert(tag === 'floor' || low[2] >= Math.min(landing, 1) - 1e-9);
          }
        }
  const wall = X.course('wall', { height: 3, landing: 5 });
  assert(!wall.boxes.some((b) => b.tag === 'wall'));
  const run = plan({
    ...{ shape: 'cube', stance: 'edge', kind: 'wall', modules: 24 },
    options: { height: 1, landing: 2 },
  });
  assert(run.ok, run.reason);
  audit(run, { samples: 2 });
}
/** Does the planner see a foot on the ground just where the replay finds one? */
function soles() {
  let feet = 0,
    near = 0;
  for (const [base, list] of Object.entries(K.stances))
    for (const stance of Object.keys(list))
      for (const kind of ['around', 'window', 'gap', 'stairs']) {
        const shape = K.shape(base, stance);
        if (!shape.moves[0].length) continue;
        const site = X.fitted(base, stance, kind),
          world = new X.World(shape, site.boxes, { ceiling: 9, side: 7, range: [-3, 7] }),
          start = X.perch(world, [-2, 0, 0.5]),
          queue = [start],
          seen = new Set(queue);
        assert(start >= 0 && world.stands(start));
        for (const id of queue) {
          for (const n of queue.length < 1500 ? world.neighbors(id) : [])
            if (!seen.has(n.id) && !world.blocked(n.id)) {
              seen.add(n.id);
              queue.push(n.id);
            }
          const c = world.centers[id],
            points = shape.bodies[world.cells[id][3]].points.map((p) => add(p, c)),
            low = Math.min(...points.map((p) => p[2])),
            foot = points.filter((p) => p[2] < low + 1e-6),
            [x, y] = [0, 1].map((i) => foot.reduce((sum, p) => sum + p[i], 0) / foot.length);
          foot.sort((p, q) => Math.atan2(p[1] - y, p[0] - x) - Math.atan2(q[1] - y, q[0] - x));
          const under = site.boxes.filter((b) => Math.abs(b.high[2] - low) < 1e-3),
            real = audit.stands(foot, under).length > 0;
          assert.equal(world.stands(id), real, `${shape.key} ${kind} at ${c}`);
          feet += +real;
          near += +(under.length && !real);
        }
      }
  assert(feet > 1000 && near > 1000, `${feet} feet and ${near} that hang beside a floor`);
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
/** A run made by hand: every row is a module's start, duration, rise a, rise b and angle. */
function byHand(rows, more = {}) {
  const events = rows.map(([t, d, a, b, angle, lane = 0], id) => ({ id, lane, t, d, a, b, angle })),
    beats = Math.max(...events.map((e) => e.t + e.d));
  return {
    ...{ lanes: 1, phases: 1, beat: Math.PI / 2, beats, metrics: {} },
    ...{ modules: events.map(() => ({ at: [0, 0, 0], type: 0 })), events, ...more },
  };
}
/** The energy model against sums that can be done on paper. */
function energy() {
  const sum = (list) => list.reduce((a, b) => a + b, 0),
    motor = S.MOTOR;
  assert(near(motor ** 2, 0.8));
  // A quarter turn with the hinge at the height of the center lifts a module by its lever.
  const up = [0, 1, 0, 2, Math.PI / 2],
    fall = [0, 1, 0, -2, Math.PI / 2],
    works = (rows, options) => S.battery(S.flows(byHand(rows)), options).work;
  assert(near(works([up], { share: 0.8 }), 2 / motor));
  assert(near(works([up], { share: 0.5, motor: 0.5 }), 4));
  assert(near(works([fall], { share: 0.8 }), 0));
  // One falls while the other climbs. The battery pays for what is lost on the way.
  assert(near(works([up, fall], { share: 0.8 }), (0.2 * 2) / motor));
  assert(near(works([up, fall, fall], { share: 0.8 }), 0));
  // Half a turn later the fall comes too late, but an endless store keeps it.
  const late = [1, 1, 0, -2, Math.PI / 2];
  assert(near(works([up, late], { share: 0.8 }), 2 / motor));
  assert(near(works([late, [2, 1, 0, 2, Math.PI / 2]], { share: 0.8, buffer: 9 }), 0.4 / motor));
  assert(near(S.alone(byHand([up, fall]), { share: 0.8 }), 2 / motor));
  assert(near(S.bound(S.flows(byHand([up, late])), 0.8), 2 / motor));
  // Of twice as much falling work a single climb can use only a part, and never more than all.
  for (const [rows, part] of /** @type {[number[][], number][]} */ ([
    [[up, fall], 1],
    [[up, up, fall], 1],
    [[up, fall, fall], 1 / 1.6],
    [[up, late], 0],
    [[up], 0],
  ]))
    assert(near(S.match(S.flows(byHand(rows)), 0.8), part, 1e-9), `${rows}: ${part}`);
  assert.equal(S.match(S.flows(byHand([up, fall])), 0), 0);
  // The heat of a pivot does not depend on where the slices of the clock begin.
  const run = byHand([up, [1, 2, 1, 1, Math.PI], fall]),
    warm = sum(S.flows(run).heat);
  for (const lag of [1 / 48, 1 / 100, 0.3, 0.77]) {
    const flow = S.flows(run, { lag: () => lag });
    assert(near(sum(flow.heat), warm, 1e-3 * warm), `${lag}: ${sum(flow.heat)} for ${warm}`);
    assert(near(sum(flow.up), sum(S.flows(run).up), 1e-2));
  }
  assert.throws(() => S.flows(run, { lag: () => -1 }), /before the run/);
  for (const options of [{ share: 0.9 }, { share: -0.1 }, { motor: 0 }, { motor: 1.1 }])
    assert.throws(() => works([up], options), /A motor turns|The share of/);
}
/** What lanes hear on the line, and what happens to a lane that is held up. */
function hearing() {
  const run = plan({
      ...{ shape: 'triangle', stance: 'edge', kind: 'wall', options: { height: 3 } },
      ...{ modules: 48, lanes: 2, keep: true },
    }),
    most = (r) => Math.max(...r.events.map((e) => e.d / e.angle));
  assert(run.ok, run.reason);
  // Even a huge load says nothing as long as it is steady.
  const deaf = S.listen(run, { most: 0 }),
    loaded = S.listen(run, { noise: () => 1e6, starts: [0, 0.3] });
  counted(deaf);
  assert(near(loaded.metrics.time, S.listen(run, { most: 0, starts: [0, 0.3] }).metrics.time));
  // Pivots in the air finish at their usual pace, and the lane waits between two pivots.
  for (const at of [20.3, 31.5, 44.9]) {
    const beats = 7,
      speed = (lane, beat) => (lane === 1 && beat > at && beat < at + beats ? 0 : 1),
      held = S.listen(run, { most: 0, speed });
    audit(held, { samples: 1 });
    counted(held);
    assert(most(held) <= most(deaf) + 1e-9, 'A pivot lasts longer because its lane is held up');
    const start = Math.ceil(at) * held.phases,
      end = (at + beats) * held.phases;
    assert(held.events.some((e) => e.lane === 1 && e.t < start && e.t + e.d > start));
    assert(!held.events.some((e) => e.lane === 1 && e.t > start && e.t < end - 1));
    assert(held.events.some((e) => e.lane === 0 && e.t > start && e.t < end));
    assert(held.beats > deaf.beats + 12 * (beats - 1));
  }
  const refused = (options, reason) => assert.throws(() => S.listen(run, options), reason);
  refused({ speed: () => 1.005 }, /full rate or slower/);
  refused({ speed: () => -1 }, /full rate or slower/);
  refused({ speed: () => 0 }, /for good/);
  refused({ starts: [0, -1] }, /before the run/);
  refused({ starts: [NaN, 0] }, /before the run/);
  assert.throws(() => S.stagger(run, -1), /before the run/);
  assert.throws(() => S.stagger(run, [0, -1]), /before the run/);
}
async function main() {
  const start = performance.now();
  energy();
  hearing();
  boxes();
  soles();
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
    ['holder', { shape: 'cube', stance: 'edge', kind: 'wall', modules: 24 }],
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
