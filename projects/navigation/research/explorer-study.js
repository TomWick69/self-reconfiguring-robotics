/* A robot without a map in worlds that move: how often it arrives, how long it takes,
 * and what breaks it.
 *
 * node research/explorer-study.js              all parts, about two hours on four cores
 * node research/explorer-study.js worlds hall  only these parts, merged into the table
 * node research/explorer-study.js worlds --robot=limit  only one robot in these parts
 * node research/explorer-study.js --people     only worlds in which somebody walks about
 *
 * The worlds and the planner were developed on seeds below 30. Everything here uses
 * seeds from 100 on. One rule was added after a first run of this study: the robot keeps
 * looking until it has learned something. So everything ran again, and "fresh" uses
 * worlds that nobody had seen before. Every run was replayed by tests/explorer-audit.js.
 * It checks every look, and for a careful robot also a certain way back in every tick.
 *
 * "limit" only asks whether any way exists. "starts" counts the ticks at which it began a
 * search, and "whole" is 1 if these starts cover everything that the machines ever do. */
'use strict';
const fs = require('node:fs'),
  { resolve } = require('node:path'),
  X = require('../src/worlds'),
  E = require('../src/explorer'),
  { Memory } = require('../src/memory'),
  { library } = require('../src/body'),
  { audit } = require('../tests/explorer-audit'),
  { serve, spread, csv } = require('./pool'),
  { stamp } = require('./stamp');
const results = resolve(__dirname, '../results');
const { W, H, WALL, MID } = { ...X, MID: 11 };

const seeds = (count, from = 100) => Array.from({ length: count }, (_, i) => from + i);
const kinds = Object.keys(X.kinds);
/** Worlds that keep a rhythm. */
const rhythmic = [
  'hammers',
  'presses',
  'carousel',
  'tide',
  'ferries',
  'lighthouse',
  'belts',
  'medley',
];
/** Settings of each robot in the comparison. */
const robots = {
  learn: {},
  stiff: { mind: 'learn', rigid: true },
  guess: { mind: 'guess' },
  avoid: { mind: 'avoid' },
  react: { mind: 'react' },
  know: { mind: 'know' },
  limit: { mind: 'limit' },
};
const cross = (...lists) =>
  lists.reduce((all, list) => all.flatMap((a) => list.map((b) => ({ ...a, ...b }))), [{}]);
const each = (name, list) => list.map((value) => ({ [name]: value }));

const parts = {
  /** Every robot in every world. */
  worlds: () =>
    cross(each('world', kinds), each('seed', seeds(20)), each('robot', Object.keys(robots))),
  /** The same with worlds that nobody had ever looked at. */
  fresh: () =>
    cross(
      each('world', kinds),
      each('seed', seeds(20, 200)),
      each('robot', ['learn', 'know', 'limit']),
    ),
  /** Nobody stops the robot. Does every trip come to an end, and is the answer right? */
  patient: () =>
    cross(each('world', rhythmic), each('seed', [...seeds(20), ...seeds(20, 200)]), [
      { robot: 'learn', stop: 30000 },
    ]),
  /** An empty hall: how fast can it go for how far it sees? */
  hall: () =>
    cross(
      [{ world: 'hall', seed: 0, robot: 'learn' }],
      each('sight', [3, 4, 5, 6, 7, 8, 10, 12, 14, 17, 20, 24, 30]),
      each('bound', [8, 16, 24]),
    ),
  /** How far does it have to see? */
  sight: () =>
    cross(
      each('world', rhythmic),
      each('seed', seeds(10)),
      each('sight', [4, 6, 10, 12, 16]),
      each('robot', ['learn', 'limit']),
    ),
  /** What if it trusts a quiet cell too early? */
  trust: () =>
    cross(
      each('world', rhythmic),
      each('seed', seeds(10)),
      each('watch', [1, 2, 4, 8, 12, 16, 20]),
      [{ robot: 'learn' }],
    ),
  /** What if there are longer rhythms than it expects? */
  bound: () =>
    cross(
      each('world', rhythmic),
      each('seed', seeds(10)),
      each('bound', [4, 8, 12, 16, 18, 20, 22, 28, 32]),
      [{ robot: 'learn' }],
    ),
  /** What if a clock jumps while it crosses? */
  slip: () =>
    cross(each('world', rhythmic), each('seed', seeds(20)), each('slip', ['one', 'all']), [
      { robot: 'learn' },
    ]),
  /** A river that is too wide to see the other side. */
  river: () =>
    cross(
      [{ world: 'ferries', bound: 32 }],
      each('seed', seeds(6)),
      each('river', [4, 6, 8, 10, 12]),
      each('sight', [4, 6, 8, 10, 12, 14]),
      each('robot', ['learn', 'limit']),
    ),
  /** Doors of glass and doors in solid walls. */
  glass: () =>
    cross(
      [{ world: 'carousel' }],
      each('seed', seeds(20)),
      each('glass', [0, 1]),
      each('robot', ['learn', 'limit', 'know']),
    ),
  crowd: () =>
    cross(
      [{ world: 'crowd' }],
      each('seed', seeds(12)),
      each('density', [0, 0.04, 0.08, 0.12, 0.16, 0.2, 0.25, 0.3]),
      each('robot', ['learn', 'know']),
    ),
  /** A keeper that steps every so many ticks. */
  keeper: () =>
    cross(
      [{ world: 'keeper' }],
      each('seed', seeds(20)),
      each('every', [1, 2, 3, 4, 5, 6, 8]),
      each('robot', ['learn', 'know']),
    ),
  /** More modules: time on the way and time to think. */
  size: () =>
    cross(
      each('world', ['hammers', 'presses', 'tide', 'ferries', 'lighthouse', 'medley']),
      each('seed', seeds(5)),
      each('n', [4, 6, 8, 10, 12]),
      [{ robot: 'learn', clock: true }, { robot: 'limit' }],
    ),
};

/** The world of a job. */
function build(job) {
  const { world: kind, seed, n = 8 } = job,
    { river, density, every } = job;
  if (kind === 'hall' || kind === 'door') {
    const world = X.create('belts', 0, n);
    world.things.length = 0;
    if (kind === 'door') {
      const { wide, depth, open, period } = job,
        y = MID - Math.floor(wide / 2),
        x = 22;
      for (let i = x; i < x + depth; i++)
        for (let j = 0; j < H; j++) if (j < y || j >= y + wide) world.ground[i + W * j] = WALL;
      const beat = Array.from({ length: period }, (_, k) => +(k >= open));
      world.things.push({ type: 'press', x, y, w: depth, h: wide, period, beat, phase: 0 });
    }
    return world;
  }
  const options = { density, every, river };
  if (job.glass !== undefined) options.glass = !!job.glass;
  // A single river, so that every width has room for a bank on both sides.
  if (river) Object.assign(options, { banks: [16], longest: 32 });
  const world = X.create(kind, seed, n, options);
  if (job.slip) {
    const random = X.rng(seed * 17 + 3),
      at = 40 + Math.floor(random() * 160),
      pick = Math.floor(random() * world.things.length);
    world.things.forEach((m, i) => {
      if (job.slip === 'all' || i === pick)
        m.slip = { at, by: 1 + Math.floor(random() * (X.rhythm(m) - 1)) };
    });
  }
  return world;
}
function drive(job) {
  const { n = 8, sight = 8, bound = 24, watch = 0 } = job,
    limit = job.stop ?? E.defaults.limit,
    o = { n, sight, bound, watch, limit, luck: job.seed, ...robots[job.robot] },
    run = E.explore(build(job), o),
    row = {
      study: job.study,
      world: job.world,
      seed: job.seed,
      robot: job.robot,
      n,
      sight,
      bound,
      watch: watch || bound,
      slip: job.slip,
      river: job.river,
      glass: job.glass,
      density: job.density,
      every: job.every,
      ok: +run.ok,
      why: run.why,
    };
  if (job.robot === 'limit') return { ...row, starts: run.stats.starts, whole: +run.stats.whole };
  const steady = !job.slip && bound >= 24 && !watch,
    careful = steady && ['learn', 'stiff', 'avoid'].includes(job.robot),
    seen = audit(build(job), run, { careful, samples: 4 }),
    { stats } = run;
  if (careful && run.why === 'hit') throw Error('A careful robot was hit');
  return {
    ...row,
    ticks: run.ticks,
    waits: stats.waits,
    changes: stats.changes,
    rides: stats.rides,
    errands: stats.errands,
    searches: stats.searches,
    crossings: careful ? seen.crossings : undefined,
    looks: seen.looks,
    checks: seen.checks,
    retreats: careful ? seen.retreats : undefined,
    real: run.why === 'hit' ? +!!seen.hit : undefined,
    ms: job.clock ? stats.ms / run.ticks : undefined,
    slowest: job.clock ? stats.slowest : undefined,
    ...(job.world === 'hall' ? pace(run) : {}),
  };
}
/** When the front of the robot enters the first unknown column, and the last one. */
function pace(run) {
  const lib = library(run.options.n),
    front = (s) => (s.p % W) + lib.list[s.s].w - 1;
  let enter = -1,
    leave = -1;
  for (const step of run.steps) {
    if (enter < 0 && front(step.to) >= X.LEFT) enter = step.t;
    if (leave < 0 && front(step.to) > X.RIGHT) leave = step.t;
  }
  return { enter, leave };
}
/** A wall with a single door that opens for a few ticks in every round. */
function door(job) {
  const { n, wide, depth, open, robot, sight = 8 } = job,
    period = 24,
    world = () => build({ world: 'door', seed: 0, period, ...job }),
    o = { n, sight, ...robots[robot] },
    run = E.explore(world(), o);
  audit(world(), run, { careful: robot === 'learn', samples: 4 });
  const shapes = library(n).list.filter((s) => s.h <= wide),
    list = robot === 'stiff' ? [library(n).list[library(n).compact]] : shapes,
    short = Math.min(...list.filter((s) => s.h <= wide).map((s) => s.w));
  return {
    n,
    depth,
    wide,
    open,
    sight,
    robot,
    ok: +run.ok,
    why: run.why,
    ticks: run.ticks,
    /** Ticks that the shortest body needs if it fits. */
    law: Number.isFinite(short) ? depth + short : undefined,
  };
}
const doors = () => [
  ...cross(
    each('n', [6, 8, 12]),
    each('depth', [1, 3]),
    each('wide', [1, 2, 3, 4, 5, 6, 7, 8]),
    each('open', [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]),
    [{ robot: 'know' }],
  ),
  ...cross(
    [{ n: 8, depth: 2 }],
    each('wide', [1, 2, 3, 4, 5, 6, 7, 8]),
    each('open', [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
    each('robot', ['learn', 'know']),
  ),
  // The door is open for long enough. Can it see the ground behind it?
  ...cross(
    [{ n: 8, open: 16, robot: 'learn' }],
    each('depth', [1, 2, 3, 4, 5, 6]),
    each('wide', [1, 2, 3]),
    each('sight', [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]),
  ),
];
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
/**
 * A timetable that looks like rhythm p for as long as it can. All beats that both rhythms
 * share while they look alike are linked. Only those that hang together with the first
 * beat on which they part are blocked.
 */
function twin(period, p) {
  const alike = period + p - gcd(period, p) - 1,
    group = Array.from({ length: period + p }, (_, k) => k);
  for (let t = 0; t < alike; t++) {
    const a = group[t % period],
      b = group[period + (t % p)];
    if (a !== b) group.forEach((g, k) => (group[k] = g === b ? a : g));
  }
  return group.slice(0, period).map((g) => +(g === group[alike % period]));
}
/** Ticks until a rhythm is certain for good: the mean of random timetables and the hardest one. */
function settle({ period, bound }) {
  const random = X.rng(period * 101 + bound);
  let sum = 0,
    worst = 0,
    count = 0;
  const time = (word) => {
    const memory = new Memory(bound, 0);
    for (let t = 0; ; t++) {
      memory.clock(t);
      memory.first[0] = 0;
      memory.note(0, t, word[t % word.length]);
      if (memory.settled(0, t + 1)) return t + 1;
    }
  };
  const whole = (word) =>
    !word.some((_, d) => d && !(period % d) && word.every((q, i) => q === word[(i + d) % period]));
  // All timetables that have exactly this period, or many of them.
  const all = period <= 10,
    tries = all ? 2 ** period : 3000;
  for (let k = 0; k < tries; k++) {
    const word = Array.from({ length: period }, (_, i) => (all ? (k >> i) & 1 : +(random() < 0.3)));
    if (whole(word)) {
      const t = time(word);
      sum += t;
      count++;
      worst = Math.max(worst, t);
    }
  }
  let law = 0;
  for (let p = 1; p <= bound; p++) {
    law = Math.max(law, period + p - gcd(period, p));
    const word = twin(period, p);
    if (whole(word)) worst = Math.max(worst, time(word));
  }
  return { period, bound, count, mean: sum / count, worst, law };
}
const rhythms = () =>
  cross(each('bound', [12, 24]), each('period', seeds(24, 1))).filter((j) => j.period <= j.bound);

const work = { drive, door, settle };
async function main() {
  // With --robot=limit only the runs of this robot are made again, in all parts asked for,
  // and with --people only the runs in worlds with people, panels or a keeper.
  const robot = process.argv.find((a) => a.startsWith('--robot='))?.slice(8),
    people = process.argv.includes('--people'),
    some = robot || people,
    asked = process.argv.slice(2).filter((a) => !a.startsWith('--')),
    names = asked.length ? asked : [...Object.keys(parts), ...(some ? [] : ['doors', 'rhythms'])],
    start = performance.now();
  const clock = () => ((performance.now() - start) / 1000).toFixed(0) + ' s';
  for (const name of names)
    if (!Object.hasOwn(parts, name) && !['doors', 'rhythms'].includes(name))
      throw Error('Unknown part ' + name);
  const tick = (total) => (done) => {
    if (done % 100 === 0) console.log(`${done} of ${total}, ${clock()}`);
  };
  for (const [name, jobs, task, target] of [
    ['doors', doors, 'door', 'explorer-doors.csv'],
    ['rhythms', rhythms, 'settle', 'explorer-rhythms.csv'],
  ])
    if (names.includes(name)) {
      const list = jobs().map((job) => ({ task, ...job })),
        rows = await collect(list, tick(list.length));
      fs.writeFileSync(resolve(results, target), csv(rows));
      console.log(`${name}: ${rows.length} rows, ${clock()}`);
    }
  const file = resolve(results, 'explorer.csv');
  for (const study of names.filter((name) => Object.hasOwn(parts, name))) {
    const jobs = parts[study]()
        .filter((job) => !robot || job.robot === robot)
        .filter((job) => !people || build(job).guests.length)
        .map((job) => ({ task: 'drive', study, ...job })),
      rows = await collect(jobs, tick(jobs.length));
    if (!rows.length) continue;
    // Every part has the same columns, so that parts can be run one by one.
    const text = csv([Object.fromEntries(columns.map((c) => [c, undefined])), ...rows])
      .trimEnd()
      .split('\n');
    if (text[0] !== columns.join()) throw Error('Unknown column in ' + text[0]);
    const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trimEnd().split('\n') : [],
      // The first columns say which run it was. Runs that were not made again keep their rows.
      job = (line) => line.split(',').slice(0, columns.indexOf('ok')).join(),
      fresh = new Set(text.slice(2).map(job)),
      stale = some ? (line) => fresh.has(job(line)) : (line) => line.split(',')[0] === study,
      kept = old[0] === text[0] ? old.slice(1).filter((line) => !stale(line)) : [],
      place = new Map(old.map((line, i) => [job(line), i])),
      order = Object.keys(parts),
      lines = [...kept, ...text.slice(2)].sort(
        (a, b) =>
          order.indexOf(a.split(',')[0]) - order.indexOf(b.split(',')[0]) ||
          (some ? (place.get(job(a)) ?? 0) - (place.get(job(b)) ?? 0) : 0),
      );
    fs.writeFileSync(file, [text[0], ...lines].join('\n') + '\n');
    const good = rows.filter((r) => r.ok).length;
    console.log(`${study}: ${rows.length} runs, ${good} arrived, ${clock()}`);
  }
  if (!asked.length && !some) stamp(__filename, ['explorer', 'explorer-doors', 'explorer-rhythms']);
}
const columns = [
  'study',
  'world',
  'seed',
  'robot',
  'n',
  'sight',
  'bound',
  'watch',
  'slip',
  'river',
  'glass',
  'density',
  'every',
  'ok',
  'why',
  'ticks',
  'waits',
  'changes',
  'rides',
  'errands',
  'searches',
  'crossings',
  'looks',
  'checks',
  'retreats',
  'real',
  'ms',
  'slowest',
  'enter',
  'leave',
  'starts',
  'whole',
];
/** A run that fails its check must not stop the others, but nothing is written then. */
function attempt(job) {
  try {
    return work[job.task](job);
  } catch (error) {
    return { failed: JSON.stringify(job) + '\n' + String(error.message).split('\n')[0] };
  }
}
/** Run all jobs of one part. */
async function collect(jobs, tick) {
  const rows = await spread(__filename, jobs, tick),
    failed = rows.filter((r) => r.failed);
  if (failed.length)
    throw Error(failed.length + ' runs failed\n' + failed.map((r) => r.failed).join('\n'));
  return rows;
}
if (serve(attempt)) main();
