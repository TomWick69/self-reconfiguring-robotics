/* How much battery work a swarm saves when falling modules lift climbing ones.
 *
 * node research/siphon-study.js              all parts, about ten minutes on four cores
 * node research/siphon-study.js delay loss   only these parts, merged into the table
 *
 * All energies are per module, in module weights times cube edges. Powers are per
 * module and per quarter-turn time. Work and peak of the battery are electricity, of
 * which a motor turns the part S.MOTOR into lifting work; `lift` is the lifting work
 * itself. Every plan is replayed by the independent check.
 * Two small tables, siphon-traces.csv and siphon-links.csv, are written every time. */
'use strict';
const fs = require('node:fs'),
  { resolve } = require('node:path'),
  K = require('../src/lattice'),
  X = require('../src/crossing'),
  S = require('../src/siphon'),
  audit = require('../tests/crossing-audit'),
  { serve, spread, csv } = require('./pool'),
  { stamp } = require('./stamp');
const results = (name) => resolve(__dirname, '../results', name),
  file = results('siphon.csv');
/** Part of the falling work that lifts another module, unless a sweep says otherwise. */
const SHARE = 0.8;
/** Stances whose lanes can run side by side, each in its own vertical plane. */
const pairs = [
  ['hexagon', 'edge'],
  ['hexagon', 'flat'],
  ['cube', 'edge'],
  ['triangle', 'edge'],
];
/** The three that the paper follows closely, and the beats after which their gaits repeat. */
const chosen = [
  ['hexagon', 'edge', 1],
  ['cube', 'edge', 2],
  ['triangle', 'edge', 4],
];
/** Dodecahedra interlock sideways, so they only cross in single file here. */
const files = [...pairs, ['dodecahedron', 'flat'], ['dodecahedron', 'blunt-turned']];
const total = (list) => list.reduce((a, b) => a + b, 0);
/** Repeatable random numbers from 0 to 1. */
function dice(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}
/** The median of many draws and the limits of the middle 80%. */
function middle(list) {
  const sorted = [...list].sort((a, b) => a - b),
    at = (part) => sorted[Math.round(part * (sorted.length - 1))];
  return { low: at(0.1), work: at(0.5), high: at(0.9) };
}
function plan({ shape, stance, course, options, ...rest }) {
  const run = X.cross({ shape, stance, course: X.fitted(shape, stance, course, options), ...rest });
  if (!run.ok) throw Error(`${shape} ${stance} ${course}: ${run.reason}`);
  audit(run, { samples: 3 });
  return run;
}
/** Lanes that keep to themselves and start a tuned moment apart. This is replayed too. */
function spaced(job) {
  const run = plan({ ...job, keep: true }),
    late = S.stagger(run, S.tune(run, { share: SHARE }));
  audit(late, { samples: 2 });
  return late;
}
/** The same task with climbing modules paired with falling ones by the planner. */
const paired = (job) => plan({ ...job, siphon: true });
/**
 * The fastest plan and one in the siphon gait. Prisms lose hardly any time if a lane keeps
 * to itself, so their lanes just start a moment apart. Cubes would lose a third of
 * their speed, so the planner pairs them, as it does in single file.
 */
function both(job) {
  const lanes = job.lanes > 1 && job.shape !== 'cube';
  return [plan(job), lanes ? spaced(job) : paired(job)];
}
/** Mean distance that a module travels, in cube edges. */
function travel(run) {
  const x = run.modules.map((m) => m.at[0]),
    before = total(x);
  for (const e of run.events) x[e.id] = e.to[0];
  return (total(x) - before) / x.length;
}
/** The energy books of one run, per module. */
function books(run, { share = SHARE, buffer = 0, loss = 0, lag } = {}) {
  const n = run.modules.length,
    flow = S.flows(run, { lag }),
    { work, peak } = S.battery(flow, { share, buffer: buffer * n, loss });
  return {
    share,
    time: run.metrics.time,
    lift: total(flow.up) / n,
    work: work / n,
    peak: peak / n,
    bound: S.bound(flow, share) / n,
  };
}
const label = ({ shape, stance, course, modules, lanes = 1 }) => ({
  shape,
  stance,
  course,
  modules,
  lanes,
});
const parts = {
  /** Two or three identical lanes, one started a little after the other. */
  delay: {
    jobs: () =>
      pairs.flatMap(([shape, stance]) =>
        [2, 3].map((lanes) => ({
          shape,
          stance,
          course: 'wall',
          modules: 48 * lanes,
          lanes,
          keep: true,
        })),
      ),
    run(job) {
      const run = plan(job);
      return Array.from({ length: 49 }, (_, i) => ({
        ...label(job),
        delay: i / 12,
        ...books(run, { lag: (e) => (e.lane * i) / 12 }),
      }));
    },
  },
  /** Many lanes that run alike. Do they have to agree on a delay, or will chance do? */
  crowd: {
    jobs: () =>
      chosen.map(([shape, stance, period]) => ({
        shape,
        stance,
        period,
        course: 'wall',
        modules: 128,
        lanes: 2,
        keep: true,
        cost: 3000,
      })),
    run({ period, ...job }) {
      const run = plan(job),
        samples = 24,
        cycle = period * samples,
        row = job.modules / job.lanes,
        lane = S.flows({ ...run, events: run.events.filter((e) => e.lane === 0) }, { samples }),
        least = S.bound(lane, SHARE) / row;
      const pile = (starts) => {
        const size = lane.size + Math.max(...starts),
          up = new Float64Array(size),
          down = new Float64Array(size);
        for (const late of starts)
          for (let i = 0; i < lane.size; i++) {
            up[i + late] += lane.up[i];
            down[i + late] += lane.down[i];
          }
        const { work, peak } = S.battery({ ...lane, up, down, heat: up, size }, { share: SHARE });
        return { work: work / row / starts.length, peak: peak / row / starts.length };
      };
      const random = dice(11);
      return [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64].flatMap((lanes) => {
        const starts = (pick) => Array.from({ length: lanes }, (_, i) => pick(i)),
          draws = Array.from(
            { length: 401 },
            () => pile(starts(() => Math.floor(random() * cycle))).work,
          ),
          rest = { ...label(job), modules: row * lanes, lanes, share: SHARE, bound: least };
        return [
          { ...rest, mode: 'in step', delay: 0, ...pile(starts(() => 0)) },
          {
            ...rest,
            mode: 'siphon',
            delay: period / lanes,
            ...pile(starts((i) => Math.round((i * cycle) / lanes))),
          },
          { ...rest, mode: 'random', ...middle(draws) },
        ];
      });
    },
  },
  /**
   * Lanes that set out together and find their timing by listening to the line, against
   * lanes with the best delay and nothing to correct it. Clocks run slow by up to `clock`,
   * every lane is held up `stops` times for up to one round of its gait, and other
   * machines load the line at random with `noise` times the ripple of lanes in step.
   * That load changes four times per round, because a pace like the gait's disturbs most.
   */
  self: {
    jobs: () =>
      chosen.flatMap(([shape, stance, period]) =>
        [2, 3, 4, 8].map((lanes) => ({
          shape,
          stance,
          period,
          course: 'wall',
          modules: 64 * lanes,
          lanes,
          keep: true,
          cost: (lanes % 3 ? 9000 : 3000) * lanes,
        })),
      ),
    run({ period, ...job }) {
      const run = plan(job),
        n = run.modules.length,
        length = run.beats / run.phases,
        random = dice(3),
        each = (pick) => Array.from({ length: job.lanes }, (_, lane) => pick(lane)),
        costs = S.sweep(run, { share: SHARE, most: period }),
        best = costs.indexOf(Math.min(...costs)) / 12,
        even = each((lane) => lane * best),
        { up, down } = S.flows(run, { samples: 24 }),
        ripple =
          24 * Math.sqrt(up.reduce((a, x, i) => a + (x - SHARE * down[i]) ** 2, 0) / up.length);
      const go = (mode, { clock = 0, stops = 0, noise = 0 }) => {
        const slow = each(() => 1 - clock * random()),
          held = each(() =>
            Array.from({ length: stops }, () => {
              const from = random() * length;
              return [from, from + random() * period];
            }),
          );
        const loads = Array.from(
          { length: noise ? Math.ceil((8 * length) / period) : 0 },
          () => (2 * random() - 1) * Math.sqrt(3) * noise * ripple,
        );
        return S.listen(run, {
          share: SHARE,
          starts: mode === 'self' ? each(() => 0.02 * random()) : even,
          ...(mode === 'set' && { most: 0 }),
          speed: (lane, beat) =>
            held[lane].some(([a, b]) => beat >= a && beat < b) ? 0 : slow[lane],
          noise: (beat) => loads[Math.floor((4 * beat) / period)] ?? 0,
        });
      };
      audit(go('self', { clock: 0.05, stops: 5, noise: 1 }), { samples: 1 });
      const least = S.bound(S.flows(run), SHARE) / n,
        tests = [{}];
      if (job.lanes === 2 || job.lanes === 4)
        tests.push(
          ...[0.001, 0.002, 0.005, 0.01, 0.02, 0.05].map((clock) => ({ clock })),
          ...[1, 2, 5, 10, 20].map((stops) => ({ stops })),
          ...[0.25, 0.5, 1, 2].map((noise) => ({ noise })),
        );
      return tests.flatMap((test) =>
        (test.noise ? ['self'] : ['set', 'self']).map((mode) => {
          const alike = mode === 'set' && !test.clock && !test.stops,
            draws = Array.from({ length: alike ? 1 : 15 }, () => go(mode, test));
          return {
            ...label(job),
            mode,
            share: SHARE,
            clock: 0,
            stops: 0,
            noise: 0,
            ...test,
            time: middle(draws.map((r) => r.metrics.time)).work,
            bound: least,
            ...middle(draws.map((r) => S.battery(S.flows(r), { share: SHARE }).work / n)),
          };
        }),
      );
    },
  },
  /**
   * One lane whose clock runs slow by a fixed part, among lanes with good clocks. And four lanes
   * that start so evenly that nobody notices a difference: all at once, or in two pairs.
   */
  drift: {
    jobs: () =>
      [
        ['hexagon', 'edge', 2],
        ['hexagon', 'edge', 4],
        ['cube', 'edge', 2],
        ['cube', 'edge', 4],
      ].map(([shape, stance, lanes]) => ({
        shape,
        stance,
        course: 'wall',
        modules: 64 * lanes,
        lanes,
        keep: true,
        cost: 4000 * lanes,
      })),
    run(job) {
      const run = plan(job),
        random = dice(3),
        bound = S.bound(S.flows(run), SHARE) / run.modules.length,
        every = Array.from({ length: job.lanes }, (_, lane) => lane),
        row = (mode, clock, draws) => ({
          ...label(job),
          mode,
          share: SHARE,
          clock,
          time: middle(draws.map((r) => r.metrics.time)).work,
          bound,
          ...middle(
            draws.map((r) => S.battery(S.flows(r), { share: SHARE }).work / run.modules.length),
          ),
        });
      const rows = [0, 0.01, 0.02, 0.05, 0.07, 0.09, 0.095, 0.099, 0.12].map((clock) =>
        row(
          'self',
          clock,
          Array.from({ length: 15 }, () =>
            S.listen(run, {
              share: SHARE,
              starts: every.map(() => 0.02 * random()),
              speed: (lane) => (lane ? 1 : 1 - clock),
            }),
          ),
        ),
      );
      const half = chosen.find(([shape]) => shape === job.shape)[2] / 2;
      if (job.lanes === 4)
        for (const [mode, starts] of [
          ['together', [0, 0, 0, 0]],
          ['pairs', [0, 0, half, half]],
        ])
          rows.push(row(mode, 0, [S.listen(run, { share: SHARE, starts })]));
      return rows;
    },
  },
  /** Longer swarms, planned for speed, with a delay between lanes and with paired pivots. */
  size: {
    jobs: () =>
      [...chosen, ['dodecahedron', 'flat']].flatMap(([shape, stance]) =>
        (shape === 'dodecahedron' ? [1] : [1, 2, 4]).flatMap((lanes) =>
          [24, 32, 64, 128].map((row) => ({
            shape,
            stance,
            course: 'wall',
            modules: row * lanes,
            lanes,
            cost: row ** 3 * lanes ** 2,
          })),
        ),
      ),
    run(job) {
      const row = (mode, run) => ({
        ...label(job),
        mode,
        delay: run.delay ?? 0,
        travel: travel(run),
        ...books(run),
      });
      return [
        row('in step', plan(job)),
        ...(job.lanes > 1 ? [row('delay', spaced(job))] : []),
        row('siphon', paired(job)),
      ];
    },
  },
  /**
   * From a line that gets nothing of the falling work to one that gets it all. The climbing
   * motors stay the same, so they turn at most the part S.MOTOR of it into lifting work.
   */
  share: {
    jobs: () =>
      pairs.map(([shape, stance]) => ({
        shape,
        stance,
        course: 'wall',
        modules: 128,
        lanes: 2,
        cost: 2000,
      })),
    run(job) {
      const [plain, late] = both(job);
      return Array.from({ length: 21 }, (_, i) => (S.MOTOR * i) / 20).flatMap((share) => [
        { ...label(job), mode: 'in step', delay: 0, ...books(plain, { share }) },
        { ...label(job), mode: 'siphon', delay: late.delay, ...books(late, { share }) },
      ]);
    },
  },
  /** Single file on every course, planned for time alone and with climbers paired with fallers. */
  courses: {
    jobs: () =>
      files.flatMap(([shape, stance]) =>
        ['open', 'wall', 'gap', 'ledge', 'window', 'stairs'].map((course) => ({
          shape,
          stance,
          course,
          options: course === 'window' ? { opening: 4 } : {},
          modules: 48,
        })),
      ),
    run(job) {
      const [plain, better] = both(job);
      return [
        { ...label(job), mode: 'in step', ...books(plain) },
        { ...label(job), mode: 'siphon', ...books(better) },
      ];
    },
  },
  /** The far floor drops away. Past some depth the falling side carries the rest. */
  landing: {
    jobs: () =>
      [
        ['hexagon', 'edge', 2],
        ['cube', 'edge', 2],
        ['dodecahedron', 'flat', 1],
      ].flatMap(([shape, stance, lanes]) =>
        // Two depths can round to the same number of layers.
        [
          ...new Map(
            [0, 1, 2, 3, 4, 5, 6, 8, 10, 12].map((depth) => [
              X.fitted(shape, stance, 'wall', { height: 3, landing: -depth }).end.toFixed(6),
              depth,
            ]),
          ).values(),
        ].flatMap((depth) =>
          [24, 48].map((row) => ({
            shape,
            stance,
            course: 'wall',
            options: { height: 3, landing: -depth },
            modules: row * lanes,
            lanes,
            cost: row * row,
          })),
        ),
      ),
    run(job) {
      // Rows of 24 are too short for the deepest floors: no module would stand on the ground.
      const { shape, stance, course, options, ...rest } = job,
        site = X.fitted(shape, stance, course, options),
        trial = X.cross({ shape, stance, course: site, ...rest });
      if (!trial.ok && job.modules / job.lanes === 24 && /too short/.test(trial.reason)) return [];
      const [plain, better] = both(job),
        landing = plain.course.end;
      return [
        { ...label(job), mode: 'in step', landing, ...books(plain) },
        { ...label(job), mode: 'siphon', landing, delay: better.delay, ...books(better) },
      ];
    },
  },
  /** A store can replace good timing. How big, on a shared line and in every module? */
  buffer: {
    jobs: () =>
      pairs.map(([shape, stance]) => ({
        shape,
        stance,
        course: 'wall',
        modules: 128,
        lanes: 2,
        cost: 2000,
      })),
    run(job) {
      const [plain, late] = both(job),
        n = plain.modules.length,
        sizes = [0, 0.0025, 0.005, 0.01, 0.015, 0.02, 0.03, 0.04, 0.06, 0.08, 0.12, 0.16, 0.2],
        large = [0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.8, 1, 2, 4, 8, 16];
      return [...sizes, ...large].flatMap((buffer) => [
        {
          ...label(job),
          mode: 'alone',
          buffer,
          work: S.alone(plain, { share: SHARE, buffer }) / n,
        },
        { ...label(job), mode: 'in step', buffer, delay: 0, ...books(plain, { buffer }) },
        { ...label(job), mode: 'siphon', buffer, delay: late.delay, ...books(late, { buffer }) },
      ]);
    },
  },
  /** Motors that have to hold a load waste heat whether they climb or fall. It comes on top. */
  loss: {
    jobs: () =>
      pairs.map(([shape, stance]) => ({
        shape,
        stance,
        course: 'wall',
        modules: 128,
        lanes: 2,
        cost: 2000,
      })),
    run(job) {
      const [plain, late] = both(job),
        n = plain.modules.length;
      return [0, 0.02, 0.05, 0.1, 0.2, 0.3, 0.5, 0.75, 1].flatMap((loss) => [
        { ...label(job), mode: 'alone', loss, work: S.alone(plain, { share: SHARE, loss }) / n },
        { ...label(job), mode: 'in step', loss, delay: 0, ...books(plain, { loss }) },
        { ...label(job), mode: 'siphon', loss, delay: late.delay, ...books(late, { loss }) },
      ]);
    },
  },
  /**
   * Clocks are never perfect. Every slot is stretched by some slack and each pivot
   * starts at a random moment inside its slot, so the motion stays safe.
   */
  timing: {
    jobs: () =>
      pairs.map(([shape, stance]) => ({
        shape,
        stance,
        course: 'wall',
        modules: 128,
        lanes: 2,
        cost: 2000,
      })),
    run(job) {
      const [plain, late] = both(job),
        random = dice(7);
      const loosen = (run, slack) => ({
        ...run,
        beats: run.beats * (1 + slack),
        metrics: { ...run.metrics, time: run.metrics.time * (1 + slack) },
        events: run.events.map((e) => ({ ...e, t: e.t * (1 + slack) + random() * slack * e.d })),
      });
      return [0, 0.02, 0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5].flatMap((slack) => [
        { ...label(job), mode: 'in step', slack, delay: 0, ...books(loosen(plain, slack)) },
        { ...label(job), mode: 'siphon', slack, delay: late.delay, ...books(loosen(late, slack)) },
      ]);
    },
  },
};
/**
 * Power on the line over a few beats in the middle of a crossing, in two lanes and in one:
 * what the climbing motors take, what the falling modules feed in and what is missing.
 */
function record() {
  const rows = [];
  for (const [shape, stance, lanes] of [
    ['hexagon', 'edge', 2],
    ['dodecahedron', 'flat', 1],
  ]) {
    const [plain, late] = both({ shape, stance, course: 'wall', modules: 64 * lanes, lanes }),
      n = plain.modules.length,
      fine = 48;
    for (const [mode, run] of [
      ['in step', plain],
      ['siphon', late],
    ]) {
      const flow = S.flows(run, { samples: fine / run.phases }),
        { trace } = S.battery(flow, { share: SHARE }),
        middle = Math.round(plain.beats / 2) * fine;
      for (let i = middle; i < middle + 4 * fine; i++)
        rows.push({
          shape,
          stance,
          mode,
          beat: (i - middle) / fine,
          climbing: flow.up[i] / S.MOTOR / flow.slice / n,
          returned: (SHARE * flow.down[i]) / S.MOTOR / flow.slice / n,
          battery: trace[i] / n,
        });
    }
  }
  return rows;
}
/**
 * How far shared power travels along the swarm, and the most that crosses one section of it.
 * Whatever the falling modules cannot cover comes from each climbing module's own battery.
 * Powers are electric: a climbing motor takes its work divided by S.MOTOR, and a falling
 * module feeds in `share` times as much as a climbing one would take.
 */
function traffic(run, share = SHARE) {
  const fine = Math.max(2, Math.ceil(24 / run.phases)),
    slice = S.tick(run) / fine,
    moments = Array.from({ length: Math.ceil(run.beats * fine) }, () => []);
  let single = 0;
  for (const e of run.events) {
    const steps = e.d * fine;
    let before = 0;
    for (let i = 0; i < steps; i++) {
      const now = S.rise(e, (i + 1) / steps),
        power = (now - before) / slice / S.MOTOR,
        part = S.ease((i + 0.5) / steps);
      moments[e.t * fine + i].push([e.from[0] + (e.to[0] - e.from[0]) * part, power]);
      single = Math.max(single, power);
      before = now;
    }
  }
  let carried = 0,
    shared = 0,
    section = 0;
  for (const list of moments) {
    const need = total(list.map(([, p]) => Math.max(0, p))),
      offer = share * total(list.map(([, p]) => Math.max(0, -p))),
      passed = Math.min(need, offer);
    if (passed < 1e-9) continue;
    list.sort((a, b) => a[0] - b[0]);
    let flow = 0;
    for (const [i, [x, p]] of list.entries()) {
      // Every falling module hands on its share of what is used, every climbing one gets its share.
      flow += p > 0 ? (-p * passed) / need : (-share * p * passed) / offer;
      section = Math.max(section, Math.abs(flow));
      if (i + 1 < list.length) carried += Math.abs(flow) * (list[i + 1][0] - x);
    }
    shared += passed;
  }
  return { reach: carried / shared, section, single };
}
/** Inertia of a solid with unit mass about its center, from tetrahedra between center and faces. */
function inertia({ points, faces }) {
  const { dot, cross } = K.vector,
    second = [0, 1, 2].map(() => [0, 0, 0]);
  let volume = 0;
  for (const { loop } of faces)
    for (let i = 1; i + 1 < loop.length; i++) {
      const corners = [loop[0], loop[i], loop[i + 1]].map((k) => points[k]),
        part = Math.abs(dot(corners[0], cross(corners[1], corners[2]))) / 6;
      volume += part;
      for (let p = 0; p < 3; p++)
        for (let q = 0; q < 3; q++)
          for (const [j, a] of corners.entries())
            for (const [k, b] of corners.entries())
              second[p][q] += (part * a[p] * b[q] * (j === k ? 2 : 1)) / 20;
    }
  const trace = second[0][0] + second[1][1] + second[2][2];
  return second.map((row, p) => row.map((x, q) => ((p === q ? trace : 0) - x) / volume));
}
/**
 * Could a module coast from one roll into the next? At a landing its new hinge stops
 * all motion except a turn about that hinge in the next direction. `lost` is the part
 * of all rolls after which nothing useful is left, `kept` the mean part of the motion
 * energy that is.
 */
function momentum(run) {
  const { dot, cross, sub, add } = K.vector,
    bodies = K.shape(run.shape, run.stance).bodies.map(inertia),
    before = [];
  let kept = 0,
    lost = 0,
    rolls = 0;
  for (const e of run.events) {
    const old = before[e.id];
    before[e.id] = e;
    if (!old) continue;
    const body = bodies[e.type],
      turn = (w) => body.map((row) => dot(row, w)),
      about = ({ p, axis }) => {
        const speed = cross(axis, sub(e.from, p));
        return dot(axis, turn(axis)) + dot(speed, speed);
      },
      motion = cross(old.axis, sub(e.from, old.p)),
      spin = dot(e.axis, add(turn(old.axis), cross(sub(e.from, e.p), motion))),
      part = spin > 1e-9 ? spin ** 2 / about(e) / about(old) : 0;
    kept += part;
    lost += part ? 0 : 1;
    rolls++;
  }
  return { lost: lost / rolls, kept: kept / rolls };
}
/** What the line, its contacts and momentum have to do with it, for one swarm of every shape. */
function links() {
  return [...chosen, ['dodecahedron', 'flat']].flatMap(([shape, stance]) => {
    const lanes = shape === 'dodecahedron' ? 1 : 2,
      job = { shape, stance, course: 'wall', modules: 64 * lanes, lanes };
    return both(job).map((run, i) => ({
      ...label(job),
      mode: i ? 'siphon' : 'in step',
      match: S.match(S.flows(run), SHARE),
      ...traffic(run),
      ...momentum(run),
    }));
  });
}
async function main() {
  const asked = process.argv.slice(2),
    names = asked.length ? asked : Object.keys(parts);
  for (const name of names) if (!Object.hasOwn(parts, name)) throw Error('Unknown part ' + name);
  const start = performance.now(),
    jobs = names.flatMap((study) =>
      parts[study].jobs().map((job) => ({ study, job, cost: job.cost })),
    );
  const found = await spread(__filename, jobs, (done) => {
    if (done % 20 === 0) console.log(`${done} of ${jobs.length}`);
  });
  const rows = found.flatMap((list, i) => list.map((row) => ({ study: jobs[i].study, ...row })));
  // Rows of every part share one set of columns, so a rerun can replace just its own.
  const columns = [
    ...[
      'study',
      'shape',
      'stance',
      'course',
      'modules',
      'lanes',
      'mode',
      'delay',
      'share',
      'landing',
    ],
    ...['buffer', 'loss', 'slack', 'clock', 'stops', 'noise', 'travel', 'time', 'lift'],
    ...['low', 'work', 'high', 'peak', 'bound'],
  ];
  const text = csv([Object.fromEntries(columns.map((c) => [c, 0])), ...rows])
    .trimEnd()
    .split('\n');
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trimEnd().split('\n') : [],
    kept =
      old[0] === text[0] ? old.slice(1).filter((line) => !names.includes(line.split(',')[0])) : [],
    order = Object.keys(parts);
  const lines = [...kept, ...text.slice(2)].sort(
    (a, b) => order.indexOf(a.split(',')[0]) - order.indexOf(b.split(',')[0]),
  );
  fs.writeFileSync(file, [text[0], ...lines].join('\n') + '\n');
  fs.writeFileSync(results('siphon-traces.csv'), csv(record()));
  fs.writeFileSync(results('siphon-links.csv'), csv(links()));
  if (!asked.length) stamp(__filename, ['siphon', 'siphon-links', 'siphon-traces']);
  console.log(
    `${rows.length} rows from ${jobs.length} jobs in ${((performance.now() - start) / 1000).toFixed(0)} s`,
  );
}
if (serve(({ study, job }) => parts[study].run(job))) main();
