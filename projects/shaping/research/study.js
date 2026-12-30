/* The benchmark: how well and how fast the four planners turn shapes into each other.
 *
 * node research/study.js             everything, about half an hour. Nothing else should run meanwhile
 * node research/study.js matrix      only this part, to try something. It writes to results/draft/
 *
 * matrix       36 pairs of shapes in 3 sizes with all planners, more sizes up to 2048 for two of them. Timed.
 *              For greedy, which plans only one way, also the way back to the cube
 * heavy        how long it takes to find the loads in robots of 2048 modules. Timed.
 * limits       what no plan can beat, for the same pairs
 * random       random bodies, also thin ones, closed ones and pairs that do not touch
 * locked       bodies in which every module that one can see holds others
 * walks        every body with up to ten modules: can one more module reach every place beside it?
 * exact        tiny robots, compared with the best plans there are
 * ablation     the same pairs with single ideas switched off
 * balance      the same pairs on a floor where nothing may tip over
 * waves        how many modules move in every tick of a few plans
 * shapes       how well the shapes look with few and with many modules
 * proportions  how far 3D models of eggs get out of shape
 * loads        what the modules of every shape have to carry
 * colors       plans in which modules go where their color is needed
 * recognition  how often a sketch is recognized that the computer has made from the shapes
 * people       the same with drawings that people have made
 * wishes       which words of three public lists the robots understand
 * mutants      changes every line of the auditor and looks whether its tests notice
 *
 * Every plan is replayed by the independent auditor. Tables go to results/, and
 * results/shaping.json holds the SHA-256 of every table and of every file that made them.
 * The page is not among these files: a new button asks for no new study. */
'use strict';
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  { createHash } = require('node:crypto'),
  { isMainThread } = require('node:worker_threads'),
  planner = require('../src/planner'),
  { makeShape, presets } = require('../src/shapes'),
  { loads } = require('../src/loads'),
  { dye } = require('../src/hues'),
  { audit } = require('../tests/audit'),
  tiny = require('./tiny'),
  bodies = require('./bodies'),
  enumerate = require('./enumerate'),
  mutants = require('./mutants'),
  lockedBodies = require('../tests/fixtures/locked.json'),
  { serve, spread, csv, needs } = require('./pool');

const root = path.resolve(__dirname, '..'),
  modes = ['greedy', 'overlap', 'parallel', 'canonical'],
  /** The three classes of the benchmark. The cube is the usual start. */
  classes = {
    easy: ['cube', 'sphere', 'slab', 'cylinder'],
    everyday: ['arch', 'bridge', 'chair', 'mug', 'heart', 'hand', 'staircase', 'dome', 'torus'],
    adversarial: ['hollow-cube', 'hollow-sphere', 'helix', 'hourglass', 'combs', 'thin-bridge'],
  },
  names = Object.values(classes).flat().slice(1),
  /** From the cube to every shape, and from every shape to the next one. */
  pairs = [
    ...names.map((id) => ['cube', id]),
    ...names.map((id, i) => [id, names[(i + 1) % names.length]]),
  ],
  /**
   * From every shape back to the cube. Three of the planners go backwards as they go forwards, so for them these are
   * the same pairs once more. Only greedy plans one way.
   */
  back = names.map((id) => [id, 'cube']),
  tasks = [
    ...pairs.flatMap((pair) => modes.map((mode) => ({ pair, mode }))),
    ...back.map((pair) => ({ pair, mode: 'greedy' })),
  ];
/** A pair is as hard as the harder one of its two shapes. */
const level = (...ids) =>
  Object.keys(classes)
    .toReversed()
    .find((name) => ids.some((id) => classes[name].includes(id)));

const memory = new Map();
function shape(id, n, hollow = false) {
  const key = id + ' ' + n + ' ' + hollow;
  if (!memory.has(key))
    memory.set(key, makeShape({ type: 'preset', id }, n, { hollow, ground: true }));
  return memory.get(key);
}
function job([from, to], n) {
  const start = shape(from, n).cells;
  return { start, target: planner.align(start, shape(to, n).cells) };
}
/** Replay a plan. Returns the report, or the error as text. */
function check(plan) {
  try {
    return { ok: true, ...audit(plan, { partial: !plan.ok }) };
  } catch (error) {
    return { ok: false, error: error.code + ': ' + error.message };
  }
}
const median = (list) => {
  const sorted = list.toSorted((a, b) => a - b),
    k = sorted.length >> 1;
  return sorted.length % 2 ? sorted[k] : (sorted[k - 1] + sorted[k]) / 2;
};

/** Add up rows that agree in some columns. */
function total(rows, keys) {
  const sums = new Map();
  for (const row of rows) {
    const key = keys.map((k) => row[k]).join(),
      sum = sums.get(key);
    if (!sum) sums.set(key, { ...row });
    else for (const k of Object.keys(row)) if (!keys.includes(k)) sum[k] += row[k];
  }
  return [...sums.values()];
}

/* The parts. Each one is a list of jobs and the work for one of them, which gives rows. */
const parts = {
  matrix: {
    // One after another, so that the clock measures only the planner.
    alone: true,
    jobs: () => [
      ...[32, 64, 128].flatMap((n) => tasks.map((task) => ({ ...task, n }))),
      ...names.flatMap((id) =>
        ['overlap', 'parallel'].map((mode) => ({ pair: ['cube', id], n: 256, mode })),
      ),
      ...['sphere', 'heart', 'chair', 'hollow-sphere'].flatMap((id) =>
        ['overlap', 'parallel'].map((mode) => ({ pair: ['cube', id], n: 512, mode })),
      ),
      ...[1024, 2048].flatMap((n) =>
        ['sphere', 'heart', 'chair', 'hollow-sphere'].map((id) => ({
          pair: ['cube', id],
          n,
          mode: 'parallel',
        })),
      ),
    ],
    work({ pair, n, mode }) {
      const { start, target } = job(pair, n),
        run = () => planner.plan({ start, target, options: { mode } }),
        // The first run warms up the caches and does not count.
        plan = run(),
        times = [];
      for (let sum = 0; times.length < (n > 512 ? 1 : 3) || (times.length < 9 && sum < 400); )
        sum += times[times.push(run().info.planMs) - 1];
      const { overlapKept, moduleSteps, ticks, peakMoving, latches, lift } = plan.metrics,
        { iou, repairedVoxels, hasInternalVoids } = shape(pair[1], n).metrics,
        verdict = check(plan);
      if (!verdict.ok) throw Error(`${pair} ${n} ${mode}: ${verdict.error}`);
      return [
        {
          start: pair[0],
          target: pair[1],
          n,
          mode,
          ok: plan.ok,
          reason: plan.reason,
          overlapKept,
          moduleSteps,
          ticks,
          peakMoving,
          latches,
          lift,
          planMs: median(times),
          auditOk: verdict.ok,
          targetIoU: iou,
          repairedVoxels,
          hasInternalVoids,
        },
      ];
    },
  },

  heavy: {
    alone: true,
    jobs: () => ['cube', ...names].flatMap((id) => [false, true].map((hollow) => ({ id, hollow }))),
    work({ id, hollow }) {
      const n = 2048,
        { cells } = shape(id, n, hollow),
        began = performance.now(),
        [{ joints, rounds }] = loads(cells).robots,
        ms = performance.now() - began;
      return [{ shape: id, hollow, n, joints: joints.length, rounds, ms }];
    },
  },

  limits: {
    jobs: () => [
      ...[32, 64, 128].flatMap((n) => pairs.map((pair) => ({ pair, n, cost: n ** 3 }))),
      ...names.map((id) => ({ pair: ['cube', id], n: 256, cost: 256 ** 3 })),
    ],
    work({ pair, n }) {
      const { start, target } = job(pair, n);
      return [{ start: pair[0], target: pair[1], n, ...tiny.limits(start, target) }];
    },
  },

  random: {
    jobs: () =>
      Object.keys(bodies.kinds).flatMap((kind) =>
        [true, false].flatMap((floor) =>
          ['4-16', '17-40', '41-90'].flatMap((size) =>
            // The large ones take longer, so they come in smaller portions.
            Array.from({ length: size === '41-90' ? 10 : 2 }, (_, part) => ({
              kind,
              floor,
              size,
              part,
              count: size === '41-90' ? 10 : 50,
              cost: Number(size.split('-')[1]) ** 2,
            })),
          ),
        ),
      ),
    work({ kind, floor, size, part, count }) {
      const [low, high] = size.split('-').map(Number),
        random = bodies.dice(1 + part + 100 * low + (floor ? 7 : 0) + 1000 * kind.length),
        rows = modes.map((mode) => ({ kind, floor, size, mode, pairs: 0, solved: 0 })),
        add = (row, key, x) => (row[key] = (row[key] ?? 0) + x);
      for (let k = 0; k < count; k++) {
        const { start, target } = bodies.pair(random, kind, low, high, floor);
        for (const row of rows) {
          const plan = planner.plan({ start, target, options: { mode: row.mode, floor } }),
            verdict = check(plan);
          if (!verdict.ok) throw Error(kind + ' ' + size + ' ' + row.mode + ': ' + verdict.error);
          row.pairs++;
          row.solved += plan.ok ? 1 : 0;
          add(row, 'core', plan.info.careful ? 1 : 0);
          add(row, 'freed', plan.info.releases);
          add(row, 'line', plan.info.fallback ? 1 : 0);
          add(row, 'moduleSteps', plan.metrics.moduleSteps);
          add(row, 'ticks', plan.metrics.ticks);
        }
      }
      return rows;
    },
    // Put the portions together again.
    merge: (rows) => total(rows, ['kind', 'floor', 'size', 'mode']),
  },

  locked: {
    jobs: () =>
      Object.keys(lockedBodies).flatMap((name) =>
        modes.flatMap((mode) => [true, false].map((out) => ({ name, mode, out }))),
      ),
    work({ name, mode, out }) {
      const { cells } = lockedBodies[name],
        n = cells.length,
        floor = name === 'floor',
        block = Array.from({ length: n }, (_, k) => [k % 4, (k >> 2) % 4, k >> 4]),
        [start, shape] = out ? [cells, block] : [block, cells],
        plan = planner.plan({
          start,
          target: planner.align(start, shape, { floor }),
          options: { mode, floor },
        }),
        verdict = check(plan),
        { moduleSteps, ticks } = plan.metrics;
      if (!verdict.ok) throw Error(name + ' ' + mode + ': ' + verdict.error);
      return [
        {
          body: name,
          n,
          way: out ? 'out' : 'into',
          mode,
          ok: plan.ok,
          reason: plan.reason,
          freed: plan.info.releases,
          line: plan.info.fallback,
          moduleSteps,
          ticks,
        },
      ];
    },
  },

  walks: {
    jobs: () =>
      [
        { height: 0, most: 10, of: 32 },
        { height: 1, most: 9, of: 6 },
        { height: null, most: 9, of: 6 },
      ].flatMap((set) =>
        Array.from({ length: set.of }, (_, mine) => ({ ...set, mine, cost: set.most })),
      ),
    work: ({ height, most, mine, of }) => enumerate.check(height, most, [mine, of]),
    merge: (rows) => total(rows, ['height', 'n']),
  },

  exact: {
    jobs: () =>
      [4, 5, 6].flatMap((n) =>
        Array.from({ length: 60 }, (_, seed) => ({ n, seed, cost: 10 ** n })),
      ),
    work({ n, seed }) {
      const random = bodies.dice(9000 + 100 * n + seed),
        { start, target } = bodies.pair(random, 'loose', n, n, true),
        plan = (mode) => planner.plan({ start, target, options: { mode } }).metrics,
        one = plan('overlap'),
        all = plan('parallel');
      return [
        {
          n,
          seed,
          leastSteps: tiny.fewestSteps(start, target),
          overlapSteps: one.moduleSteps,
          parallelSteps: all.moduleSteps,
          leastTicks: tiny.fewestTicks(start, target, 400000),
          parallelTicks: all.ticks,
        },
      ];
    },
  },

  ablation: {
    jobs: () =>
      [32, 64, 128].flatMap((n) =>
        pairs.flatMap((pair) =>
          ['overlap', 'parallel'].map((mode) => ({ pair, n, mode, cost: n ** 2 })),
        ),
      ),
    work({ pair, n, mode }) {
      const variants = {
        full: {},
        'one way': { ways: 1 },
        'no prices': { priced: false },
        '1 candidate': { tries: 1 },
        '8 candidates': { tries: 8 },
      };
      return Object.entries(variants).map(([variant, tune]) => {
        const plan = planner.plan({ ...job(pair, n), options: { mode } }, undefined, tune),
          { moduleSteps, ticks } = plan.metrics;
        return {
          start: pair[0],
          target: pair[1],
          n,
          mode,
          variant,
          ok: plan.ok,
          moduleSteps,
          ticks,
        };
      });
    },
  },

  balance: {
    jobs: () => tasks.map((task) => ({ ...task, n: 64, cost: task.mode.length })),
    work({ pair, n, mode }) {
      const task = job(pair, n),
        plan = planner.plan({ ...task, options: { mode, support: true } }),
        free = planner.plan({ ...task, options: { mode } }),
        report = check(plan),
        // The same plan without the rule, looked at by an auditor who insists on it.
        careless = check({ ...free, options: { floor: true, support: true } });
      if (!report.ok) throw Error(`${pair} ${mode}: ${report.error}`);
      return [
        {
          start: pair[0],
          target: pair[1],
          n,
          mode,
          ok: plan.ok,
          reason: plan.reason,
          line: plan.info.fallback,
          moduleSteps: plan.metrics.moduleSteps,
          ticks: plan.metrics.ticks,
          margin: report.margin,
          freeOk: free.ok,
          freeSteps: free.metrics.moduleSteps,
          freeTicks: free.metrics.ticks,
          freeStands: careless.ok,
        },
      ];
    },
  },

  waves: {
    jobs: () =>
      ['chair', 'heart', 'hollow-sphere', 'thin-bridge'].map((id) => ({
        pair: ['cube', id],
        n: 128,
      })),
    work({ pair, n }) {
      const { start, target } = job(pair, n),
        plan = planner.plan({ start, target, options: { mode: 'parallel' } }),
        goal = new Set(target.map(String)),
        moving = Array(plan.ticks).fill(0),
        placed = Array(plan.ticks + 1).fill(0),
        last = new Map(start.map((cell, id) => [id, { t: 0, cell }]));
      for (const { id, t, to, via } of plan.moves) {
        moving[t]++;
        if (via) moving[t + 1]++;
        last.set(id, { t: t + (via ? 2 : 1), cell: to });
      }
      for (const { t, cell } of last.values()) if (goal.has(String(cell))) placed[t]++;
      let sum = 0;
      return moving.map((count, tick) => ({
        start: pair[0],
        target: pair[1],
        n,
        tick,
        moving: count,
        placed: (sum += placed[tick]),
      }));
    },
  },

  shapes: {
    jobs: () =>
      presets.flatMap(({ id }) => [16, 32, 64, 128, 256, 512].map((n) => ({ id, n, cost: n }))),
    work({ id, n }) {
      return [false, true].map((hollow) => {
        const { metrics, notes } = shape(id, n, hollow),
          { size, ...rest } = metrics;
        return { shape: id, hollow, ...rest, size: size.join('x'), notes: notes.length };
      });
    },
  },

  proportions: {
    jobs: () =>
      ['1 1 1', '1 1 1.37', '1.73 1.13 0.91', '2.6 1 1'].flatMap((half) =>
        [64, 128, 256, 512, 1024, 2048].map((n) => ({ half, n, cost: n })),
      ),
    work({ half, n }) {
      const axes = half.split(' ').map(Number),
        { cells, metrics } = makeShape({ type: 'mesh', triangles: bodies.egg(axes) }, n),
        // How far the cells spread along every axis, compared with a full egg
        logs = axes.map((v, k) => {
          const middle = cells.reduce((sum, c) => sum + c[k], 0) / n,
            square = cells.reduce((sum, c) => sum + (c[k] - middle) ** 2, 0) / n;
          return Math.log(Math.sqrt(square + 1 / 12) / v);
        }),
        mean = (logs[0] + logs[1] + logs[2]) / 3;
      return [
        {
          half,
          n,
          size: metrics.size.join('x'),
          off: Math.max(...logs.map((v) => Math.abs(v - mean))),
          likeness: metrics.likeness,
        },
      ];
    },
  },

  loads: {
    jobs: () =>
      presets.flatMap(({ id }) =>
        [64, 256, 1024].flatMap((n) =>
          [false, true].map((hollow) => ({ id, n, hollow, cost: n * n })),
        ),
      ),
    work({ id, n, hollow }) {
      const { cells } = shape(id, n, hollow),
        { most, pull, push, bend, robots } = loads(cells),
        [{ glued, margin, grip, slips, loose }] = robots,
        /** The same on ice, where nothing holds the feet to the side */
        ice = loads(cells, null, null, { ice: true });
      for (const { floor, rest } of [...robots, ...ice.robots])
        if (!(Math.abs(floor - n) < 1e-4 * n && rest < 1e-7))
          throw Error(id + ': the forces are not in balance');
      return [
        {
          shape: id,
          hollow,
          n,
          tips: glued,
          margin,
          pull,
          push,
          bend,
          most,
          grip,
          slips,
          loose,
          icePull: ice.pull,
          iceMost: ice.most,
        },
      ];
    },
  },

  colors: {
    // Pairs in which at least one of ten modules more could be in a place of its color. In many others there is
    // nothing to gain, for example if one of the two shapes has a single color.
    jobs: () =>
      [
        ['rocket', 'mushroom'],
        ['cat', 'fish'],
        ['house', 'car'],
        ['flower', 'cactus'],
        ['mushroom', 'house'],
        ['person', 'robot'],
        ['ice-cream', 'mushroom'],
        ['boat', 'lighthouse'],
        ['cake', 'pizza'],
        ['rocket', 'lighthouse'],
        ['house', 'boat'],
        ['umbrella', 'mushroom'],
      ].flatMap((pair) =>
        [64, 128, 256, 512].flatMap((n) => [false, true].map((match) => ({ pair, n, match }))),
      ),
    work({ pair, n, match }) {
      const { start, target } = job(pair, n),
        [own, want] = [start, target].map((cells, i) =>
          dye({ type: 'preset', id: pair[i] }, cells),
        ),
        // Distances between colors as people see them, the same as in the planner.
        [a, b] = [own, want].map(planner.seen),
        alike = (i, j) => Math.hypot(...[0, 1, 2].map((k) => a[3 * i + k] - b[3 * j + k])) < 0.1,
        plan = planner.plan({ start, target, paint: match ? { own, want } : null }),
        verdict = check(plan),
        places = new Map(target.map((c, j) => [String(c), j])),
        last = planner.settle(plan),
        /** The module that would get this place, in the best that any plan could do. */
        owner = new Int32Array(n).fill(-1),
        /** Find a place of its color for one more module. Others may have to change theirs for it. */
        seat = (i, asked) => {
          for (let j = 0; j < n; j++) {
            if (asked[j] || !alike(i, j)) continue;
            asked[j] = 1;
            if (owner[j] < 0 || seat(owner[j], asked)) {
              owner[j] = i;
              return true;
            }
          }
          return false;
        };
      let possible = 0;
      for (let i = 0; i < n; i++) if (seat(i, new Uint8Array(n))) possible++;
      if (!verdict.ok) throw Error(pair + ': ' + verdict.error);
      return [
        {
          start: pair[0],
          target: pair[1],
          n,
          match,
          same: last.filter((c, i) => alike(i, places.get(String(c)))).length,
          possible,
          moduleSteps: plan.metrics.moduleSteps,
          ticks: plan.metrics.ticks,
        },
      ];
    },
  },

  recognition: {
    jobs: () => require('./sketches').jobs(),
    work: (task) => require('./sketches').work(task),
  },

  people: {
    jobs: () => require('./human').jobs(),
    work: (task) => require('./human').work(task),
  },

  wishes: {
    jobs: () => require('./vocabulary').jobs(),
    work: (task) => require('./vocabulary').work(task),
  },

  mutants: {
    jobs: () => mutants.changes().map((_, i) => ({ i })),
    work: ({ i }) => [mutants.face(i).row],
  },
};

/** What the whole study says, split by class. No pooled numbers, and failures stand in their own column. */
function summary(rows) {
  const lines = [];
  for (const [name, title] of [
    ['easy', 'Easy: cube, sphere, slab, cylinder'],
    ['everyday', 'Everyday: at least one everyday shape'],
    ['adversarial', 'Adversarial: at least one adversarial shape'],
  ]) {
    lines.push(
      '',
      title,
      '   n  planner     solved     steps (median)  ticks (median)  most moving  planning ms',
    );
    for (const n of [32, 64, 128, 256, 512, 1024, 2048])
      for (const mode of modes) {
        const all = rows.filter(
            (r) => r.n === n && r.mode === mode && level(r.start, r.target) === name,
          ),
          done = all.filter((r) => r.ok),
          mid = (key) => (done.length ? String(Math.round(median(done.map((r) => r[key])))) : '-');
        if (all.length)
          lines.push(
            String(n).padStart(4) +
              '  ' +
              mode.padEnd(10) +
              `${done.length} of ${all.length}`.padStart(9) +
              mid('moduleSteps').padStart(17) +
              mid('ticks').padStart(16) +
              mid('peakMoving').padStart(13) +
              String(Number(median(all.map((r) => r.planMs)).toPrecision(3))).padStart(13),
          );
      }
  }
  return lines.join('\n');
}

const digest = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
/** All files below a folder, sorted, with forward slashes. */
const files = (folder) =>
  fs
    .readdirSync(path.join(root, folder), { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => path.relative(root, path.join(f.parentPath, f.name)).split(path.sep).join('/'))
    .sort();

/** The checksums of everything that decides about the tables. */
function sources() {
  const all = needs(root, 'research/study.js');
  needs(root, 'tests/audit-cases.js', all);
  for (const list of [...files('research/wishes'), 'research/people.txt']) all.add(list);
  return Object.fromEntries([...all].sort().map((f) => [f, digest(path.join(root, f))]));
}

async function main() {
  const wanted = process.argv.slice(2),
    everything = !wanted.length,
    results = path.join(root, everything ? 'results' : 'results/draft'),
    before = sources(),
    began = Date.now();
  fs.mkdirSync(results, { recursive: true });
  for (const name of everything ? Object.keys(parts) : wanted) {
    const part = parts[name],
      jobs = part.jobs(),
      since = Date.now(),
      show = (done) => {
        if (process.stdout.isTTY) process.stdout.write(`\r${name} ${done} of ${jobs.length} `);
      };
    let lists = [];
    if (part.alone)
      jobs.forEach((task, i) => {
        lists.push(part.work(task));
        show(i + 1);
      });
    else
      lists = await spread(
        __filename,
        jobs.map((task) => ({ ...task, part: name, piece: task.part })),
        show,
      );
    const rows = part.merge ? part.merge(lists.flat()) : lists.flat(),
      table = name === 'matrix' ? 'shaping' : name;
    fs.writeFileSync(path.join(results, table + '.csv'), csv(rows));
    console.log(
      `${table}.csv · ${rows.length} rows · ${Math.round((Date.now() - since) / 1000)} s`,
    );
    if (name === 'matrix') {
      const keys = new Set(rows.map((r) => [r.start, r.target, r.n, r.mode].join()));
      if (keys.size !== rows.length) throw Error('A row appears twice');
      console.log(summary(rows));
    }
  }
  if (!everything) return;
  if (JSON.stringify(before) !== JSON.stringify(sources()))
    throw Error('Somebody has changed the program while the study was running.');
  fs.writeFileSync(
    path.join(results, 'shaping.json'),
    JSON.stringify(
      {
        made: new Date().toISOString().slice(0, 10),
        node: process.version,
        cpu: os.cpus()[0].model,
        minutes: Math.round((Date.now() - began) / 60000),
        classes,
        sources: before,
        tables: Object.fromEntries(
          files('results')
            .filter((f) => f.endsWith('.csv') && !f.includes('draft'))
            .map((f) => [f, digest(path.join(root, f))]),
        ),
      },
      null,
      2,
    ) + '\n',
  );
  console.log(
    `shaping.json · checksums of ${Object.keys(before).length} source files and all tables`,
  );
}

serve(({ part, piece, ...task }) => parts[part].work({ ...task, part: piece }));
if (isMainThread && require.main === module) main();
module.exports = {
  parts,
  pairs,
  back,
  names,
  classes,
  level,
  job,
  summary,
  digest,
  files,
  sources,
};
