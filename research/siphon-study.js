/* How much battery work a swarm saves when falling modules lift climbing ones.
 *
 * node research/siphon-study.js              all parts, about three minutes on four cores
 * node research/siphon-study.js delay loss   only these parts, merged into the table
 *
 * All energies are per module, in module weights times cube edges. Powers are per
 * module and per quarter-turn time. Every plan is replayed by the independent check. */
'use strict';
const fs = require('node:fs'),
  { resolve } = require('node:path'),
  X = require('../src/crossing'),
  S = require('../src/siphon'),
  audit = require('../tests/crossing-audit'),
  { serve, spread, csv } = require('./pool');
const results = (name) => resolve(__dirname, '../results', name),
  file = results('siphon.csv'),
  traces = results('siphon-traces.csv');
/** Part of the falling work that reaches a climbing module, unless a sweep says otherwise. */
const SHARE = 0.8;
/** Stances whose lanes can run side by side, each in its own vertical plane. */
const pairs = [
  ['hexagon', 'edge'],
  ['hexagon', 'flat'],
  ['cube', 'edge'],
  ['triangle', 'edge'],
];
/** Dodecahedra interlock sideways, so they only cross in single file here. */
const files = [...pairs, ['dodecahedron', 'flat'], ['dodecahedron', 'blunt-turned']];
const total = (list) => list.reduce((a, b) => a + b, 0);
function plan({ shape, stance, course, options, ...rest }) {
  const run = X.cross({ shape, stance, course: X.fitted(shape, stance, course, options), ...rest });
  if (!run.ok) throw Error(`${shape} ${stance} ${course}: ${run.reason}`);
  audit(run, { samples: 3 });
  return run;
}
/** Start lanes a tuned moment apart and replay the result too. */
function spaced(run, share = SHARE) {
  const late = S.stagger(run, S.tune(run, { share }));
  audit(late, { samples: 2 });
  return late;
}
/** The fastest plan and one that saves battery work, by spacing out lanes or else by pairing pivots. */
function both(job) {
  const plain = plan({ ...job, keep: job.lanes > 1 });
  return [plain, job.lanes > 1 ? spaced(plain) : plan({ ...job, siphon: true })];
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
  /** Longer swarms in step, spaced out and with every module on its own. */
  size: {
    jobs: () =>
      [
        ['hexagon', 'edge'],
        ['cube', 'edge'],
        ['triangle', 'edge'],
      ].flatMap(([shape, stance]) =>
        [1, 2, 4].flatMap((lanes) =>
          [16, 32, 64, 128].map((row) => ({
            shape,
            stance,
            course: 'wall',
            modules: row * lanes,
            lanes,
            cost: row * row * lanes,
          })),
        ),
      ),
    run(job) {
      const [plain, better] = both(job);
      return [
        { ...label(job), mode: 'in step', delay: 0, travel: travel(plain), ...books(plain) },
        {
          ...label(job),
          mode: 'siphon',
          delay: better.delay,
          travel: travel(better),
          ...books(better),
        },
      ];
    },
  },
  /** From a line that passes nothing on to a perfect one. */
  share: {
    jobs: () =>
      pairs.map(([shape, stance]) => ({
        shape,
        stance,
        course: 'wall',
        modules: 128,
        lanes: 2,
        keep: true,
        cost: 2000,
      })),
    run(job) {
      const plain = plan(job),
        late = spaced(plain);
      return Array.from({ length: 21 }, (_, i) => i / 20).flatMap((share) => [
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
        [0, 1, 2, 3, 4, 5, 6, 8, 10, 12].flatMap((depth) =>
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
      const [plain, better] = both(job),
        landing = plain.course.end;
      return [
        { ...label(job), mode: 'in step', landing, ...books(plain) },
        { ...label(job), mode: 'siphon', landing, delay: better.delay, ...books(better) },
      ];
    },
  },
  /** A small store on the line can replace good timing. How big does it have to be? */
  buffer: {
    jobs: () =>
      pairs.map(([shape, stance]) => ({
        shape,
        stance,
        course: 'wall',
        modules: 128,
        lanes: 2,
        keep: true,
        cost: 2000,
      })),
    run(job) {
      const plain = plan(job),
        late = spaced(plain);
      return [0, 0.0025, 0.005, 0.01, 0.015, 0.02, 0.03, 0.04, 0.06, 0.08, 0.12, 0.2].flatMap(
        (buffer) => [
          { ...label(job), mode: 'in step', buffer, delay: 0, ...books(plain, { buffer }) },
          { ...label(job), mode: 'siphon', buffer, delay: late.delay, ...books(late, { buffer }) },
        ],
      );
    },
  },
  /** Motors that have to hold a load waste heat whether they climb or fall. */
  loss: {
    jobs: () =>
      pairs.map(([shape, stance]) => ({
        shape,
        stance,
        course: 'wall',
        modules: 128,
        lanes: 2,
        keep: true,
        cost: 2000,
      })),
    run(job) {
      const plain = plan(job),
        late = spaced(plain),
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
        keep: true,
        cost: 2000,
      })),
    run(job) {
      const plain = plan(job),
        late = spaced(plain);
      let seed = 7;
      const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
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
/** Power on the line over a few beats in the middle of a crossing. */
function record() {
  const rows = [];
  for (const [shape, stance] of [
    ['hexagon', 'edge'],
    ['cube', 'edge'],
  ]) {
    const plain = plan({ shape, stance, course: 'wall', modules: 128, lanes: 2, keep: true }),
      late = spaced(plain),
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
          climbing: flow.up[i] / flow.slice / n,
          falling: flow.down[i] / flow.slice / n,
          battery: trace[i] / n,
        });
    }
  }
  return rows;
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
    ...['buffer', 'loss', 'slack', 'travel', 'time', 'lift', 'work', 'peak', 'bound'],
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
  fs.writeFileSync(traces, csv(record()));
  console.log(
    `${rows.length} rows from ${jobs.length} jobs in ${((performance.now() - start) / 1000).toFixed(0)} s`,
  );
}
if (serve(({ study, job }) => parts[study].run(job))) main();
