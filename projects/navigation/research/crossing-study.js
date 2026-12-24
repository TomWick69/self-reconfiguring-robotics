/* How module shape and stance change the way past an obstacle.
 *
 * node research/crossing-study.js            all parts, about four minutes on four cores
 * node research/crossing-study.js walls gaps only these parts, merged into the table
 *
 * Every crossing in the table was replayed by tests/crossing-audit.js. */
'use strict';
const fs = require('node:fs'),
  { resolve } = require('node:path'),
  K = require('../src/lattice'),
  X = require('../src/crossing'),
  audit = require('../tests/crossing-audit'),
  { serve, spread, csv } = require('./pool'),
  { stamp } = require('./stamp');
const file = resolve(__dirname, '../results/crossings.csv');
/** The way the lattice lines up with the obstacle changes the result, so try several. */
const offsets = [0, 0.35, 0.7];
/** Stances that can change level: the ones that roll straight ahead, and the best all-rounders. */
const climbers = [
  ['triangle', 'edge'],
  ['cube', 'edge'],
  ['cube', 'edge-along'],
  ['hexagon', 'edge'],
  ['dodecahedron', 'flat'],
  ['dodecahedron', 'blunt-turned'],
];
/** Fastest stance per shape that can turn a corner on the floor. */
const walkers = [
  ['triangle', 'upright'],
  ['cube', 'flat'],
  ['cube', 'edge'],
  ['cube', 'edge-along'],
  ['hexagon', 'upright'],
  ['hexagon', 'edge'],
  ['dodecahedron', 'flat'],
  ['dodecahedron', 'blunt-turned'],
];
const parts = {
  stances() {
    const courses = [
      ['open'],
      ['gap'],
      ['under'],
      ['around', { width: 6 }],
      ['wall'],
      ['ledge'],
      ['window', { opening: 4 }],
      ['stairs'],
    ];
    return Object.entries(K.stances).flatMap(([shape, list]) =>
      Object.keys(list).flatMap((stance) =>
        courses.flatMap(([course, options]) =>
          offsets.map((offset) => ({ shape, stance, course, options, offset, modules: 48 })),
        ),
      ),
    );
  },
  walls: () =>
    climbers.flatMap(([shape, stance]) =>
      [0, 1, 2, 3, 4, 5, 6, 8].flatMap((height) =>
        offsets.map((offset) => ({
          shape,
          stance,
          course: height ? 'wall' : 'open',
          options: { height },
          offset,
          modules: 48,
        })),
      ),
    ),
  gaps: () =>
    climbers.flatMap(([shape, stance]) =>
      [1, 2, 3, 4, 6, 8].flatMap((gap) =>
        offsets.map((offset) => ({
          shape,
          stance,
          course: 'gap',
          options: { gap },
          offset,
          modules: 48,
        })),
      ),
    ),
  around: () =>
    walkers.flatMap(([shape, stance]) =>
      [0, 2, 4, 6, 8, 10, 12].flatMap((width) =>
        offsets.map((offset) => ({
          shape,
          stance,
          course: width ? 'around' : 'open',
          options: { width },
          offset,
          modules: 48,
        })),
      ),
    ),
  /** The search stops at the first opening that works, so each job covers one offset. */
  clearance: () =>
    [...climbers, ['cube', 'flat'], ['hexagon', 'upright'], ['triangle', 'upright']].flatMap(
      ([shape, stance]) =>
        ['under', 'window'].flatMap((course) =>
          offsets.map((offset) => ({
            shape,
            stance,
            course,
            offset,
            modules: 24,
            find: 'opening',
          })),
        ),
    ),
  lanes: () =>
    [
      ['hexagon', 'edge'],
      ['cube', 'edge'],
      ['triangle', 'edge'],
    ].flatMap(([shape, stance]) =>
      [1, 2, 4].flatMap((lanes) =>
        [24, 48, 96, 144].map((modules) => ({
          shape,
          stance,
          course: 'wall',
          modules,
          lanes,
          cost: modules ** 2,
        })),
      ),
    ),
  /** Time grows in a straight line with the length of the row. Its slope is the headway. */
  length: () =>
    [...climbers, ['cube', 'flat'], ['hexagon', 'upright'], ['triangle', 'upright']].flatMap(
      ([shape, stance]) =>
        ['open', 'gap', 'wall'].flatMap((course) =>
          [24, 48, 72, 96].map((modules) => ({
            shape,
            stance,
            course,
            modules,
            cost: modules ** 2,
          })),
        ),
    ),
  balance: () =>
    climbers.flatMap(([shape, stance]) =>
      ['wall', 'gap'].flatMap((course) =>
        [12, 16, 20, 24, 28, 32, 40, 48].map((modules) => ({ shape, stance, course, modules })),
      ),
    ),
};
function measure(job) {
  const { shape, stance, course, options = {}, offset = 0, modules, lanes = 1 } = job;
  const attempt = (more) => {
    const site = X.fitted(shape, stance, course, { ...options, ...more });
    return X.cross({ shape, stance, course: site, modules, lanes, shift: [offset, 0, 0] });
  };
  let run;
  if (job.find)
    for (let size = 0.5; size <= 5 && !run?.ok; size += 0.125) run = attempt({ [job.find]: size });
  else run = attempt();
  const o = run.course.options,
    row = {
      study: job.study,
      shape,
      stance,
      dip: K.dip(K.shape(shape, stance)),
      course,
      height: ['wall', 'ledge', 'stairs'].includes(course) ? o.height : undefined,
      gap: course === 'gap' ? o.gap : undefined,
      width: course === 'around' ? o.width : undefined,
      opening: ['under', 'window'].includes(course) ? o.opening : undefined,
      offset,
      modules,
      lanes,
      ok: +run.ok,
      reason: run.reason,
    };
  if (!run.ok) return row;
  const seen = audit(run, { samples: 4 }),
    m = run.metrics;
  return {
    ...row,
    time: m.time,
    lift: m.lift,
    moves: m.moves,
    peak: m.peak,
    lever: m.lever,
    strand: Math.max(...run.strands.map((s) => s.length)) - 2 * run.row,
    margin: seen.stable,
  };
}
async function main() {
  const asked = process.argv.slice(2),
    names = asked.length ? asked : Object.keys(parts);
  for (const name of names) if (!Object.hasOwn(parts, name)) throw Error('Unknown part ' + name);
  const start = performance.now();
  const jobs = names.flatMap((study) => parts[study]().map((job) => ({ study, ...job })));
  const rows = await spread(__filename, jobs, (done) => {
    if (done % 50 === 0) console.log(`${done} of ${jobs.length}`);
  });
  // Parts that were not run again keep their old rows.
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trimEnd().split('\n') : [],
    text = csv(rows).trimEnd().split('\n');
  const order = Object.keys(parts),
    kept =
      old[0] === text[0] ? old.slice(1).filter((line) => !names.includes(line.split(',')[0])) : [];
  const lines = [...kept, ...text.slice(1)].sort(
    (a, b) => order.indexOf(a.split(',')[0]) - order.indexOf(b.split(',')[0]),
  );
  fs.writeFileSync(file, [text[0], ...lines].join('\n') + '\n');
  if (!asked.length) stamp(__filename, ['crossings']);
  const good = rows.filter((r) => r.ok).length;
  console.log(
    `${rows.length} crossings, ${good} planned and audited, in ${((performance.now() - start) / 1000).toFixed(0)} s`,
  );
}
if (serve(measure)) main();
