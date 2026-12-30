/* Tests of the auditor itself.
 *
 * A guard that lets everything pass is worth nothing, so most plans here are wrong on purpose. The
 * first part is written by hand, with numbers that one can count on the fingers. In the second
 * part a naive checker, slow and built in another way, has to agree with the auditor about
 * thousands of random plans. For a longer search give the number of plans and a seed:
 * node tests/audit-cases.js 20000 7 */
'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { audit, AuditError } = require('./audit');

const UNITS = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];
const OPTIONS = {
  free: { floor: false, support: false },
  floor: { floor: true, support: false },
  stand: { floor: true, support: true },
};
const plus = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2],
  within = (c, list) => list.some((d) => same(c, d)),
  beside = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) === 1,
  sum = (list) => list.reduce((a, b) => a + b, 0),
  long = (m) => (m.via ? 2 : 1),
  inOrder = (moves) => moves.sort((a, b) => a.t - b.t || a.id - b.id),
  /** The way back, if the way there takes this many ticks. */
  back = (moves, end) =>
    inOrder(moves.map((m) => ({ ...m, t: end - m.t - long(m), from: m.to, to: m.from })));

/* Plans in short */
/** '0,0,1 1,0,1' stands for two cells. */
const cells = (text) => text.split(' ').map((c) => c.split(',').map(Number));
/** '4@2 0,0,1 > 1,0,1': module 4 slides in tick 2. A wrap has its corner cell in the middle. */
function move(text) {
  const [head, ...rest] = text.split(/ > | /),
    [id, t] = head.split('@').map(Number),
    way = cells(rest.join(' '));
  return { id, t, from: way[0], to: way[way.length - 1], via: way.length > 2 ? way[1] : null };
}
/** Where all modules are in the end. */
const settle = (start, moves) =>
  start.map((c, id) => moves.reduce((at, m) => (m.id === id ? m.to : at), c));
/** A complete plan. Its target is the place where the moves end. */
const plan = (start, moves = [], options = OPTIONS.free) => ({
  format: 'shaping-plan',
  version: 1,
  mode: 'test',
  n: start.length,
  start,
  target: settle(start, moves),
  options: { ...options },
  ok: true,
  reason: null,
  moves,
});
const draft = (start, moves = '', options = OPTIONS.free) =>
  plan(cells(start), moves ? moves.split('; ').map(move) : [], options);

/* A second opinion */
/** Everybody takes over the smallest number among the neighbors, until nothing changes any more. */
function onePiece(list) {
  const mark = list.map((_, i) => i);
  for (let busy = true; busy; ) {
    busy = false;
    for (let i = 0; i < list.length; i++)
      for (let j = 0; j < list.length; j++)
        if (mark[j] < mark[i] && beside(list[i], list[j])) {
          mark[i] = mark[j];
          busy = true;
        }
  }
  return mark.every((m) => m === 0);
}
/** A line through two corners is an edge of the support area if no corner is on its right. */
function slowMargin(feet, x, y) {
  const corners = feet.flatMap((c) =>
    [-0.5, 0.5].flatMap((i) => [-0.5, 0.5].map((j) => [c[0] + i, c[1] + j])),
  );
  let least = feet.length ? Infinity : -Infinity;
  for (const [ax, ay] of corners)
    for (const [bx, by] of corners) {
      const left = (px, py) => (bx - ax) * (py - ay) - (by - ay) * (px - ax);
      if ((ax !== bx || ay !== by) && corners.every((c) => left(c[0], c[1]) >= 0))
        least = Math.min(least, left(x, y) / Math.hypot(bx - ax, by - ay));
    }
  return least;
}
/** A whole number is one whose text has nothing but digits. */
const whole = (x) => /^-?\d+$/.test(JSON.stringify(x) ?? ''),
  isCell = (c) => Array.isArray(c) && c.length === 3 && whole(c[0]) && whole(c[1]) && whole(c[2]),
  isShape = (list, n) =>
    list.length === n &&
    list.every(isCell) &&
    new Set(list.map(String)).size === n &&
    onePiece(list),
  isMove = ({ id, t, from, to, via }, n) =>
    [id, t].every(whole) &&
    id >= 0 &&
    id < n &&
    [from, to].every(isCell) &&
    // A diagonal move without the field has lost its corner cell, which is another mistake.
    (via === null || isCell(via) || (via === undefined && !beside(from, to))),
  times = (moves) => JSON.stringify(moves.map((m) => [m.t, m.id]));
/**
 * As simple as possible, and slow. It writes down where every module is at every moment, compares
 * everybody with everybody and collects all rules that are broken somewhere. Ticks, steps and
 * heights are counted from the positions and not from the moves.
 */
function naive(p, partial = false) {
  const { n, start, target, moves, options } = p;
  if (
    ![start, target].every((list) => isShape(list, n)) ||
    !moves.every((m) => isMove(m, n)) ||
    times(moves) !== times(inOrder([...moves])) ||
    (options.support && !options.floor)
  )
    return { broken: new Set(['input']) };
  const broken = new Set(),
    check = (fine, code) => void (fine || broken.add(code)),
    all = start.map((_, i) => i),
    end = Math.max(0, ...moves.map((m) => m.t + long(m))),
    /** film[t][i] is the cell of module i at moment t, and acts[t][i] has its moves in tick t. */
    film = [start],
    acts = [];
  for (let t = 0; t < end; t++) {
    acts.push(all.map((i) => moves.filter((m) => m.id === i && m.t <= t && t < m.t + long(m))));
    film.push(
      all.map((i) => {
        const [m] = acts[t][i];
        return !m ? film[t][i] : m.via && t === m.t ? m.via : m.to;
      }),
    );
  }
  const still = (t) => film[t].filter((_, i) => t === end || !acts[t][i].length),
    /** The two other corners of the square that a diagonal move crosses. */
    corners = ({ from, to }) =>
      [0, 1, 2]
        .filter((k) => from[k] !== to[k])
        .map((k) => from.map((x, i) => (i === k ? to[k] : x)));

  check(moves.every((m) => m.t >= 0) && acts.flat().every((list) => list.length < 2), 'time');
  for (const m of moves) {
    const shape = minus(m.to, m.from).map(Math.abs).sort().join();
    check(same(film[Math.max(0, m.t)][m.id], m.from), 'teleport');
    if (shape === '0,1,1') check(m.via && within(m.via, corners(m)), 'clearance');
    else check(shape === '0,0,1' && !m.via, 'teleport');
  }
  const books = (t, i) => {
    const [m] = acts[t][i];
    return m ? [m.from, m.via ?? m.from, m.to] : [film[t][i]];
  };
  for (let t = 0; t < end; t++) {
    for (const i of all)
      for (const j of all)
        if (i < j && books(t, i).some((c) => within(c, books(t, j))))
          broken.add(acts[t][i].length === acts[t][j].length ? 'collision' : 'clearance');
    const calm = still(t);
    for (const m of acts[t].flat())
      check(
        m.via
          ? corners(m).some((c) => !same(c, m.via) && within(c, calm))
          : calm.some((c) => {
              const b = minus(c, m.from);
              return (
                beside(c, m.from) && !dot(b, minus(m.to, m.from)) && within(plus(m.to, b), calm)
              );
            }),
        'support',
      );
    check(calm.length > 0 && onePiece(calm), 'backbone');
  }
  if (options.floor)
    for (const c of [...film.flat(), ...moves.flatMap((m) => [m.from, m.to])])
      check(c[2] >= 0, 'floor');
  let margin = Infinity;
  if (options.support)
    for (let t = 0; t <= end; t++) {
      // Each of the modules that move may be early or late, so try all of these cases.
      const feet = still(t).filter((c) => c[2] === 0),
        after = film[t + 1] ?? film[t],
        busy = all.filter((i) => !same(film[t][i], after[i]));
      for (let early = 0; early < 2 ** busy.length; early++) {
        const ahead = busy.filter((_, k) => (early >> k) & 1),
          now = film[t].map((c, i) => (ahead.includes(i) ? after[i] : c)),
          [x, y] = [0, 1].map((k) => sum(now.map((c) => c[k])) / n);
        margin = Math.min(margin, slowMargin(feet, x, y));
      }
    }
  check(margin > 1e-9, 'balance');
  const text = (list) => list.map(String).sort().join(' '),
    reached = text(film[end]) === text(target);
  check(partial || (reached && p.ok), 'target');

  const moving = acts.map((_, t) => sum(all.map((i) => +!same(film[t][i], film[t + 1][i])))),
    bonds = (t, c) => (t < 0 ? 0 : still(t).filter((d) => beside(c, d)).length);
  return {
    broken,
    numbers: {
      n,
      ticks: end,
      moduleSteps: sum(moving),
      slides: moves.filter((m) => !m.via).length,
      wraps: moves.filter((m) => m.via).length,
      peakMoving: Math.max(0, ...moving),
      overlapKept: start.filter((c, i) => within(c, target) && film.every((now) => same(now[i], c)))
        .length,
      lift: sum(
        acts.flatMap((_, t) => all.map((i) => Math.max(0, film[t + 1][i][2] - film[t][i][2]))),
      ),
      latches: sum(moves.map((m) => bonds(m.t, m.from) + bonds(m.t + long(m) - 1, m.to))),
      margin: options.support ? margin : null,
      backbone: Math.min(n, ...acts.map((_, t) => still(t).length)),
      moving,
      reached,
    },
  };
}

/* What the tests ask */
function verdict(p, partial = false) {
  try {
    return { report: audit(p, { partial }) };
  } catch (error) {
    // Anything else is a crash of the auditor and no verdict.
    if (!(error instanceof AuditError)) throw error;
    return { error };
  }
}
/** Two reports are the same. Only the margin may differ by rounding. */
function alike({ margin: a, ...one }, { margin: b, ...two }, what) {
  assert.deepEqual(one, two, what);
  assert(a === b || Math.abs(a - b) < 1e-11, `${what}: margin ${a} or ${b}`);
}
/** The auditor and the naive checker have to agree, and find the same numbers in a right plan. */
function compare(p, partial = false) {
  const { report, error } = verdict(p, partial),
    { broken, numbers } = naive(p, partial);
  if (error ? !broken.has(error.code) : broken.size)
    assert.fail(
      `The auditor says "${error ? `${error.code}: ${error.message}` : 'fine'}", but the naive ` +
        `checker finds [${[...broken]}] in ${JSON.stringify({ partial, ...p })}`,
    );
  if (report) alike(report, numbers, 'numbers');
  return error ? error.code : 'fine';
}
let count = 0;
/** This plan is right, and its report has these numbers. */
function good(name, p, numbers = {}) {
  const { report, error } = verdict(p);
  assert(report, `${name}: ${error?.message}`);
  alike(report, { ...report, ...numbers }, name);
  assert.equal(compare(p), 'fine', name);
  count++;
}
/**
 * This plan is wrong. Apart from the rules in `also` it breaks a single one, so a test really tests
 * what its name says. The message has to name the tick and the module.
 */
function bad(name, p, code, tick, id, also = [], partial = false) {
  const { error } = verdict(p, partial);
  assert(error, name + ' was accepted');
  assert.deepEqual([error.code, error.tick, error.id], [code, tick, id], name);
  if (tick !== undefined) assert.match(error.message, new RegExp(`tick ${tick}\\b`), name);
  if (id !== undefined) assert.match(error.message, new RegExp(`module ${id}\\b`, 'i'), name);
  assert.deepEqual([...naive(p, partial).broken].sort(), [code, ...also].sort(), name);
  count++;
}

/* Part 1, by hand */
const ROW = '0,0,0 1,0,0 2,0,0 3,0,0',
  PLATE = '0,0,0 1,0,0 2,0,0 0,1,0 1,1,0 2,1,0 0,2,0 1,2,0 2,2,0',
  CRANE = '0,0,0 1,0,0 0,0,1 1,0,1 2,0,1 3,0,1 0,0,2',
  ROBOTS = {
    one: '0,0,0',
    two: '0,0,0 1,0,0',
    three: '0,0,0 1,0,0 2,0,0',
    row: ROW,
    // Modules 4 and 5 ride on the row.
    first: ROW + ' 0,0,1',
    last: ROW + ' 3,0,1',
    pair: ROW + ' 0,0,1 1,0,1',
    queue: ROW + ' 3,0,1 2,0,1',
    apart: ROW + ' 0,0,1 2,0,1',
    split: ROW + ' 3,0,1 1,0,1',
    // Module 4 rides on the row, and the cell beside it is filled.
    fence: ROW + ' 3,0,1 4,0,1 4,1,1 4,1,0 3,1,0',
    // Module 4 comes down beside the cell 4,1,0, into which module 5 can slide.
    berth: ROW + ' 3,0,1 3,1,0 2,1,0 2,2,0 3,2,0 4,2,0',
    // A wall of two cells at the end of a row. Module 5 stands in the corner or on top.
    wall: '0,0,0 1,0,0 2,0,0 2,0,1 2,0,2 1,0,1',
    tower: '0,0,0 1,0,0 2,0,0 2,0,1 2,0,2 2,0,3',
    // The modules 7 and 8 can both go to the corner cell 1,0,1.
    hook: '0,0,0 -1,0,0 -1,0,1 -1,0,2 0,0,2 1,0,2 1,1,2 0,0,1 1,1,1',
    // The upper row has a gap at 2,0,1. Module 8 is in front of it or above it.
    before: ROW + ' 0,0,1 1,0,1 3,0,1 3,0,2 1,0,2',
    above: ROW + ' 0,0,1 1,0,1 3,0,1 3,0,2 2,0,2',
    // Module 8 wants to slide over the cell 1,0,0. Module 7 is there, or one step in front of it.
    table: '0,0,0 0,1,0 1,1,0 2,1,0 2,0,0 2,0,1 0,-1,0 1,0,0 0,0,1',
    door: '0,0,0 0,1,0 1,1,0 2,1,0 2,0,0 2,0,1 0,-1,0 1,-1,0 0,0,1',
    // Module 7 goes around module 6. On the post it needs 1,0,1 as pivot, where 6 can go.
    ring: '-1,0,0 -1,1,0 -1,2,0 0,2,0 1,2,0 1,1,0 0,0,0 0,0,1',
    post: '0,0,0 1,0,0 2,0,0 2,0,1 2,0,2 2,1,1 1,1,1 0,0,1',
    // Only module 4 joins the two halves.
    bridge: '0,0,0 0,1,0 2,0,0 2,1,0 1,0,0',
    cellar: '0,0,0 0,0,-1',
    // Robots that have to stand.
    middle: PLATE + ' 0,1,1',
    side: PLATE + ' 3,1,0',
    crane: CRANE,
    tip: CRANE + ' 4,0,1',
    tipped: '0,0,0 1,0,0 0,0,1 1,0,1 2,0,1 3,0,1 1,0,2 4,0,1',
    in: '0,0,0 0,0,1 1,0,1',
    edge: '0,0,0 0,0,1 1,0,1 1,0,2',
    out: '0,0,0 0,0,1 1,0,1 1,0,2 1,0,3',
    // The center (1.7, 0.1) is on the edge y = x / 2 - 3 / 4. Rounded numbers put it 3e-17 inside.
    slant: '0,0,0 2,1,0 0,0,1 1,0,1 2,0,1 2,1,1 2,-1,1 3,-1,1 3,0,1 2,1,2',
    balloon: '0,0,1 1,0,1 0,0,2',
    // Without its leg, module 4, the beam falls. The module on the leg is no foot, although it
    // touches the leg and the leg touches the floor.
    leg: '0,0,0 0,0,1 1,0,1 2,0,1 2,0,0',
    // The center lies 1 / 17 before the edge x + y = 2. Module 0 can go towards it and module 1 away.
    race:
      '0,0,2 2,1,2 0,0,0 1,0,0 0,1,0 0,0,1 1,0,1 0,1,1 1,1,1 2,0,1 2,1,1 ' +
      '3,0,1 3,1,1 4,0,1 1,2,1 0,2,1 0,3,1',
  };
/** Every line of a table has a name, a robot with its option, the moves, and what must come out. */
const rows = (table) =>
  table
    .trim()
    .split('\n')
    .map((line) => {
      const [name, robot, moves, ...rest] = line.split('|').map((s) => s.trim()),
        [body, option = 'free'] = robot.split(' ');
      return { name, p: draft(ROBOTS[body], moves, OPTIONS[option]), rest };
    });

function directions() {
  for (const a of UNITS)
    for (const b of UNITS) {
      if (dot(a, b)) continue;
      const u = [1000, -7, 0],
        [ahead, side] = [plus(u, a), plus(u, b)],
        beyond = plus(ahead, b),
        slide = { id: 0, t: 0, from: u, to: ahead, via: null },
        wrap = { id: 0, t: 0, from: u, to: beyond, via: side },
        up = (v) => Math.max(0, v[2]);
      good('slide', plan([u, side, beyond], [slide]), { ticks: 1, latches: 2, lift: up(a) });
      good('wrap', plan([u, ahead], [wrap]), { ticks: 2, latches: 2, lift: up(a) + up(b) });
    }
  return 'slides and wraps, one in every direction';
}

/* The numbers come in the order of NUMBERS, and after them the moving modules of every tick. */
const NUMBERS = 'ticks moduleSteps slides wraps peakMoving overlapKept lift latches backbone',
  RIGHT = `
the example of RULES.md | three floor | 0@0 0,0,0 > 0,0,1 > 1,0,1; 0@2 1,0,1 > 2,0,1 | 3 3 1 1 1 2 1 4 2 | 1 1 1
no moves                | row         |                                              | 0 0 0 0 0 4 0 0 4 |
a single module         | one         |                                              | 0 0 0 0 0 1 0 0 1 |
two at once             | apart       | 4@0 0,0,1 > 1,0,1; 5@0 2,0,1 > 3,0,1         | 1 2 2 0 2 4 0 4 4 | 2
one after the other     | pair        | 5@0 1,0,1 > 2,0,1; 4@1 0,0,1 > 1,0,1         | 2 2 2 0 1 4 0 6 5 | 1 1
a rest on the way       | first       | 4@0 0,0,1 > 1,0,1; 4@5 1,0,1 > 2,0,1         | 6 2 2 0 1 4 0 4 4 | 1 0 0 0 0 1
a late start            | first       | 4@3 0,0,1 > 1,0,1                            | 4 1 1 0 1 4 0 2 4 | 0 0 0 1
a slide during a wrap   | split       | 4@0 3,0,1 > 4,0,1 > 4,0,0; 5@1 1,0,1 > 2,0,1 | 2 3 1 1 2 4 0 4 4 | 1 2
a neighbor that arrives | berth       | 4@0 3,0,1 > 4,0,1 > 4,0,0; 5@0 3,1,0 > 4,1,0 | 2 3 1 1 2 8 0 7 8 | 2 1
up a wall               | wall        | 5@0 1,0,1 > 1,0,2; 5@1 1,0,2 > 1,0,3 > 2,0,3 | 3 3 1 1 1 5 2 5 5 | 1 1 1
down a wall             | tower       | 5@0 2,0,3 > 3,0,3 > 3,0,2; 5@2 3,0,2 > 3,0,1 | 3 3 1 1 1 5 0 4 5 | 1 1 1
there and back          | first       | 4@0 0,0,1 > 1,0,1; 4@1 1,0,1 > 0,0,1         | 2 2 2 0 1 4 0 4 4 | 1 1
`;
function rightPlans() {
  for (const { name, p, rest } of rows(RIGHT)) {
    const [counted, moving] = rest.map((text) => (text ? text.split(' ').map(Number) : [])),
      numbers = Object.fromEntries(NUMBERS.split(' ').map((key, i) => [key, counted[i]]));
    good(name, p, { ...numbers, moving, n: p.n, margin: null, reached: true });
  }
  const p = draft(ROBOTS.first, '4@0 0,0,1 > 1,0,1'),
    zero = (c) => c.map((x) => x || -0);
  good('a target in another order', { ...p, target: [...p.target].reverse() });
  good('minus zero', {
    ...p,
    start: p.start.map(zero),
    target: p.target.map(zero),
    moves: [{ id: 4, t: -0, from: [-0, -0, 1], to: [1, -0, 1], via: null }],
  });
  return 'right plans, with numbers counted by hand';
}

/* Code, tick and module of the error. After a plus sign: other rules that the plan breaks too. */
const WRONG = `
teleporting                    | first        | 4@0 0,0,1 > 3,0,1                                       | teleport 0 4
starting from elsewhere        | first        | 4@0 1,0,1 > 2,0,1                                       | teleport 0 4
two cells at once              | first        | 4@0 0,0,1 > 2,0,1                                       | teleport 0 4
two cells in a line            | first        | 4@0 0,0,1 > 1,0,1 > 2,0,1                               | teleport 0 4 + support
across a whole cube            | first        | 4@0 0,0,1 > 1,1,0                                       | teleport 0 4 + support
from a cell to itself          | first        | 4@0 0,0,1 > 0,0,1                                       | teleport 0 4
a slide with a corner cell     | first        | 4@0 0,0,1 > 0,0,2 > 1,0,1                               | teleport 0 4 + support
no corner cell                 | last         | 4@0 3,0,1 > 4,0,0                                       | clearance 0 4 + support
a wrong corner cell            | last         | 4@0 3,0,1 > 3,1,1 > 4,0,0                               | clearance 0 4
through the pivot              | last         | 4@0 3,0,1 > 3,0,0 > 4,0,0                               | clearance 0 4 + support
a taken corner cell            | fence        | 4@0 3,0,1 > 4,0,1 > 4,0,0                               | clearance 0 4
a taken new cell               | pair         | 4@0 0,0,1 > 1,0,1; 4@1 1,0,1 > 2,0,1                    | clearance 0 4
another one in the corner cell | hook         | 7@0 0,0,1 > 1,0,1 > 1,0,0; 8@0 1,1,1 > 1,0,1            | collision 0 8 + clearance
... as the first one leaves it | hook         | 7@0 0,0,1 > 1,0,1 > 1,0,0; 8@1 1,1,1 > 1,0,1            | collision 1 8
... after it has left          | hook         | 7@0 0,0,1 > 1,0,1 > 1,0,0; 8@2 1,1,1 > 1,0,1            | fine
into a cell that is being left | pair         | 4@0 0,0,1 > 1,0,1; 5@0 1,0,1 > 2,0,1                    | collision 0 5
into the first cell of a wrap  | queue        | 4@0 3,0,1 > 4,0,1 > 4,0,0; 5@1 2,0,1 > 3,0,1            | collision 1 5
... after the wrap             | queue        | 4@0 3,0,1 > 4,0,1 > 4,0,0; 5@2 2,0,1 > 3,0,1            | fine
swapping places                | pair         | 4@0 0,0,1 > 1,0,1; 5@0 1,0,1 > 0,0,1                    | collision 0 5
two into one cell              | apart        | 4@0 0,0,1 > 1,0,1; 5@0 2,0,1 > 1,0,1; 5@1 1,0,1 > 2,0,1 | collision 0 5 + clearance
out over a gap                 | before       | 8@0 1,0,2 > 2,0,2                                       | support 0 8
back from a gap                | above        | 8@0 2,0,2 > 1,0,2                                       | support 0 8
over a module that leaves      | table        | 7@0 1,0,0 > 1,-1,0; 8@0 0,0,1 > 1,0,1                   | support 0 8
over a module that arrives     | door         | 7@0 1,-1,0 > 1,0,0; 8@0 0,0,1 > 1,0,1                   | support 0 8
... that has arrived           | door         | 7@0 1,-1,0 > 1,0,0; 8@1 0,0,1 > 1,0,1                   | fine
a pivot that leaves too early  | ring         | 7@0 0,0,1 > 1,0,1 > 1,0,0; 6@1 0,0,0 > 0,1,0            | support 1 7
... that leaves after the wrap | ring         | 7@0 0,0,1 > 1,0,1 > 1,0,0; 6@2 0,0,0 > 0,1,0            | fine
a pivot that arrives too late  | post         | 6@0 1,1,1 > 1,0,1; 7@0 0,0,1 > 0,0,2 > 1,0,2            | support 0 7
... that arrives in time       | post         | 6@0 1,1,1 > 1,0,1; 7@1 0,0,1 > 0,0,2 > 1,0,2            | fine
no pivot at all                | post         | 7@0 0,0,1 > 0,0,2 > 1,0,2                               | support 0 7
two halves for a single tick   | bridge       | 4@0 1,0,0 > 1,1,0                                       | backbone 0
nobody rests                   | one          | 0@0 0,0,0 > 1,0,0                                       | backbone 0 + support
two that carry each other      | two          | 0@0 0,0,0 > 0,1,0; 1@0 1,0,0 > 1,1,0                    | backbone 0 + support
a corner cell below the floor  | two floor    | 0@0 0,0,0 > 0,0,-1 > 1,0,-1                             | floor 0 0
... without a floor            | two          | 0@0 0,0,0 > 0,0,-1 > 1,0,-1                             | fine
a start below the floor        | cellar floor |                                                         | floor 0 1
before the time                | first        | 4@-1 0,0,1 > 1,0,1                                      | time -1 4 + target
a move during a wrap           | last         | 4@0 3,0,1 > 4,0,1 > 4,0,0; 4@1 4,0,0 > 4,0,-1 > 3,0,-1  | time 1 4 + teleport
... after the wrap             | last         | 4@0 3,0,1 > 4,0,1 > 4,0,0; 4@2 4,0,0 > 4,0,-1 > 3,0,-1  | fine
two moves in one tick          | first        | 4@0 0,0,1 > 1,0,1; 4@0 1,0,1 > 2,0,1                    | time 0 4 + teleport + target
`;
function wrongPlans() {
  const judge = (name, p, said, partial) => {
    const [rule, ...also] = said.split(' + '),
      [code, tick, id] = rule.split(' ');
    if (code === 'fine') good(name, p);
    else bad(name, p, code, Number(tick), id && Number(id), also, partial);
  };
  for (const { name, p, rest } of rows(WRONG)) judge(name, p, rest[0]);
  // A robot that ends like this would not even be in one piece, so it cannot be a target.
  const sink = { ...draft(ROBOTS.two, '', OPTIONS.floor), moves: [move('0@0 0,0,0 > 0,0,-1')] };
  judge('a new cell below the floor', sink, 'floor 0 0 + support', true);
  const p = draft(ROBOTS.first, '4@0 0,0,1 > 1,0,1');
  judge('one other cell', { ...p, target: cells(ROW + ' 2,0,1') }, 'target 1 4');
  judge('nobody moves', { ...p, moves: [] }, 'target 0 4');
  return 'plans that break a rule, and some that only just do not';
}

/* Coordinates may be as large as whole numbers go in a double. The pivot of a wrap must not be
 * rounded there: a module that rests beside the pivot carries nobody. */
function farAway() {
  const shift = (text, x) => cells(text).map((c) => [c[0] + x, c[1], c[2]]),
    wrap = (way, x) => {
      const [from, via, to] = shift(way, x);
      return [{ id: 0, t: 0, from, to, via }];
    };
  for (const x of [0, 2 ** 51, 2 ** 52 + 1, 5e15, 5e15 + 1, 9e15, -5e15, -9e15 + 1]) {
    good('around a module', plan(shift('0,0,0 1,0,0', x), wrap('0,0,0 0,0,1 1,0,1', x)));
    // The pivot 0,0,1 is empty, but its neighbors on both sides rest.
    const hook = shift('0,0,0 -1,0,0 -1,0,1 -1,0,2 0,0,2 1,0,2', x);
    bad('around thin air', plan(hook, wrap('0,0,0 1,0,0 1,0,1', x)), 'support', 0, 0);
  }
  return 'wraps at coordinates of up to 9e15';
}

/* The smallest margin, or the tick in which the robot falls. On the plate the rider pulls the
 * center from 0.9 over 1 to 1.1. Beside it, module 9 is no foot while it moves: 2.5 - 12 / 10. On
 * the crane the center goes from 7 / 7 to 10 / 7 with the feet up to 3 / 2. With one more module
 * out there it comes to 12 / 8, exactly onto the edge, at the end or at the begin of a tick. In the
 * race the center would stay at the same distance from the edge if both modules kept the same pace.
 * But if one is early and the other one late, it reaches the edge in between. */
const STANDING = `
a rider on a row          | first stand   | 4@0 0,0,1 > 1,0,1                                       | 0.5
across a plate            | middle stand  | 9@0 0,1,1 > 1,1,1; 9@1 1,1,1 > 2,1,1                    | 1.4
along a plate             | side stand    | 9@0 3,1,0 > 3,2,0                                       | 1.3
out on a beam             | crane stand   | 6@0 0,0,2 > 1,0,2; 6@1 1,0,2 > 2,0,2; 6@2 2,0,2 > 3,0,2 | 1/14
too far out               | tip stand     | 6@0 0,0,2 > 1,0,2                                       | tick 0
back from there           | tipped stand  | 6@0 1,0,2 > 0,0,2                                       | tick 0
... if it need not stand  | tip floor     | 6@0 0,0,2 > 1,0,2                                       | none
center inside             | in stand      |                                                         | 1/6
center on the edge        | edge stand    |                                                         | tick 0
center outside            | out stand     |                                                         | tick 0
center on a slanted edge  | slant stand   |                                                         | tick 0
levitating                | balloon stand | 2@0 0,0,2 > 1,0,2                                       | tick 0
levitating without a move | balloon stand |                                                         | tick 0
a leg that walks away     | leg stand     | 4@0 2,0,0 > 1,0,0                                       | tick 0
... one tick later        | leg stand     | 4@1 2,0,0 > 1,0,0                                       | tick 1
... if it stays           | leg stand     |                                                         | 0.5
one goes, one comes       | race stand    | 0@0 0,0,2 > 1,0,2; 1@0 2,1,2 > 2,0,2                    | tick 0
the first one too early   | race stand    | 0@0 0,0,2 > 1,0,2; 1@1 2,1,2 > 2,0,2                    | tick 0
`;
function standing() {
  for (const { name, p, rest } of rows(STANDING)) {
    const [a, b = 1] = rest[0].split('/').map(Number);
    if (rest[0].startsWith('tick')) bad(name, p, 'balance', Number(rest[0].slice(5)));
    else good(name, p, { margin: rest[0] === 'none' ? null : a / b });
  }
  // Three feet have a support area with a slanted edge, x + y = 2. The center is at (5/7, 4/7).
  const corner = '0,0,0 1,0,0 0,1,0 ';
  good('inside a slanted edge', draft(corner + '1,0,1 1,1,1 1,1,2 1,1,3', '', OPTIONS.stand), {
    margin: 5 / 7 / Math.SQRT2,
  });
  // On its way from 0,1,1 to 1,0,1 the module 4 comes closest to that edge in the corner cell.
  const bend = corner + '0,0,1 0,1,1 0,0,2 1,0,2 1,1,2 1,1,3 1,1,4';
  good('around a corner', draft(bend, '4@0 0,1,1 > 1,1,1 > 1,0,1', OPTIONS.stand), {
    margin: 0.9 / Math.SQRT2,
  });
  const late = '1@0 2,1,2 > 2,0,2; 0@1 0,0,2 > 1,0,2';
  good('first away from the edge, then towards it', draft(ROBOTS.race, late, OPTIONS.stand), {
    margin: 1 / 17 / Math.SQRT2,
  });
  // Beyond a corner of the area the nearest point of its edge is that corner. The center is at
  // (5/6, 5/6), and the corner at (1/2, 1/2).
  const lean = draft('0,0,0 0,0,1 1,0,1 1,1,1 1,2,1 2,2,1', '', OPTIONS.stand);
  bad('beyond a corner', lean, 'balance', 0);
  assert.match(verdict(lean).error.message, /margin is -0\.4714045/);
  // Two columns side by side, but only the left one has a foot. One module more or less decides.
  const columns = (left, right) =>
    [0, 1].flatMap((x) => Array.from({ length: x ? right : left }, (_, z) => [x, 0, z + x]));
  good('just inside', plan(columns(20, 19), [], OPTIONS.stand), { margin: 1 / 78 });
  bad('just on the edge', plan(columns(20, 20), [], OPTIONS.stand), 'balance', 0);
  bad('just outside', plan(columns(20, 21), [], OPTIONS.stand), 'balance', 0);
  // Two feet far apart, joined by a long bridge. The place of its last module can be chosen so that
  // the margin is 1 / (2 n sqrt(d^2 + 1)). For d = 22400 that is 0.996e-9: positive, but too small.
  const far = (d, last) => {
    const start = [...cells(`0,0,0 ${d},1,0 ${d},1,1 ${last},0,2`)];
    for (let x = 0; x <= d; x++) start.push([x, 0, 1]);
    for (let z = 2; z < 6; z++) start.push([d, 0, z]);
    return verdict(plan(start, [], OPTIONS.stand));
  };
  const { report, error } = far(22000, 11004);
  assert(report, error?.message);
  assert(Math.abs(report.margin * 2 * 22009 * Math.hypot(22000, 1) - 1) < 1e-9);
  assert.equal(far(22400, 11204).error?.code, 'balance');
  assert.equal(far(22000, 11005).error?.code, 'balance');
  // Tables with legs anywhere and a pile of modules on top.
  const { below } = dice(5),
    fate = { fine: 0, balance: 0 };
  for (let k = 0; k < 600; k++) {
    const [w, d, x, y, pile] = [3 + below(8), 3 + below(6), below(3), below(3), below(30)],
      start = Array.from({ length: w * d }, (_, i) => [i % w, Math.floor(i / w), 1]);
    for (let z = 0; z < pile; z++) start.push([x, y, 2 + z]);
    for (let leg = 3 + below(5); leg; leg--) {
      const foot = [below(w), below(d), 0];
      if (!within(foot, start)) start.push(foot);
    }
    fate[compare(plan(start, [], OPTIONS.stand))]++;
    count++;
  }
  assert(fate.fine > 100 && fate.balance > 100, JSON.stringify(fate));
  return 'robots that stand or fall, by as little as 1e-9';
}

function malformed() {
  const p = draft(ROBOTS.last, '4@0 3,0,1 > 4,0,1 > 4,0,0; 4@2 4,0,0 > 4,0,-1 > 3,0,-1'),
    input = (name, q, message = /./) => {
      const { error } = verdict(q);
      assert.equal(error?.code, 'input', `${name}: ${error?.message ?? 'accepted'}`);
      assert.match(error.message, message, name);
      count++;
    },
    /** The same plan with other fields, or with other fields in its first move. */
    but = (fields) => ({ ...p, ...fields }),
    first = (fields) => but({ moves: [{ ...p.moves[0], ...fields }, p.moves[1]] }),
    all = (name, make, values) => values.forEach((x) => input(`${name} ${String(x)}`, make(x)));
  assert(verdict(p).report);
  const no = [undefined, null, 5, 'text', true, []],
    noFlag = [undefined, null, 0, 1, '', 'true'],
    noNumber = [0.5, NaN, Infinity, -Infinity, '1', null, undefined, [1], {}, true],
    noCell = [undefined, 1, '1,0,0', {}, [], [1, 0], [1, 0, 0, 0], new Int8Array(3), false];
  all('plan', (x) => x, [...no, [p], () => p]);
  all('format', (format) => but({ format }), [...no, 'Shaping-plan']);
  all('version', (version) => but({ version }), [...noNumber, 2, 0]);
  all('n', (n) => but({ n }), [...noNumber, -5, 0, 4, 6, 1e9, '5']);
  all('options', (options) => but({ options }), [...no, {}, { floor: true }, { support: false }]);
  all('floor', (floor) => but({ options: { floor, support: false } }), noFlag);
  all('support', (support) => but({ options: { floor: true, support } }), noFlag);
  input('balance without a floor', but({ options: { floor: false, support: true } }));
  all('ok', (ok) => but({ ok }), noFlag);
  all('reason', (reason) => but({ ok: false, reason }), [undefined, null, '', ' ', 7]);
  for (const list of ['start', 'target']) {
    const cell = (c) => but({ [list]: p[list].map((d, i) => (i === 1 ? c : d)) });
    all(list, (x) => but({ [list]: x }), [...no, {}, { length: 5 }, new Set(p[list])]);
    all(list + ' cell', cell, [...noCell, null]);
    input('two pieces', cell([1, 1, 1]), /not connected/);
    input('a doubled module', cell(p[list][0]), /twice/);
    for (const k of [0, 1, 2])
      all(list + ' number', (x) => cell(p[list][1].with(k, x)), [...noNumber, 2 ** 53, 1e300]);
    input('a lost module', but({ [list]: p[list].slice(1) }));
    input('one module too many', but({ [list]: [...p[list], [0, 1, 0]] }));
  }
  // Holes are easy to miss, because most loops of the language skip them.
  const hole = [...p.start],
    pit = [0, 0, 0];
  delete hole[4];
  delete pit[1];
  input('a hole in a list', but({ start: hole }));
  input('a hole in a cell', plan([pit]));
  input('a number that is not exact any more', plan([[2 ** 53, 0, 0]]));
  all('moves', (moves) => but({ moves }), [undefined, null, 5, {}, 'text', { length: 2 }]);
  all('move', (x) => but({ moves: [x] }), no);
  all('id', (id) => first({ id }), [...noNumber, -1, 5, '4', '__proto__', 'constructor']);
  all('tick', (t) => first({ t }), [...noNumber, 1e-17, 1e-9, -0.5, '0']);
  all('later tick', (t) => but({ moves: [p.moves[0], { ...p.moves[1], t }] }), [2 + 1e-9, 1e7 + 1]);
  for (const field of ['from', 'to', 'via']) {
    all(field, (x) => first({ [field]: x }), field === 'via' ? noCell.slice(1) : [...noCell, null]);
    all(field, (x) => first({ [field]: p.moves[0][field].with(0, x) }), noNumber);
  }
  const slide = draft(ROBOTS.first, '4@0 0,0,1 > 1,0,1');
  delete slide.moves[0].via;
  input('a slide that does not say so', slide);
  input('the later move first', but({ moves: [...p.moves].reverse() }));
  input('the later module first', draft(ROBOTS.apart, '5@0 2,0,1 > 3,0,1; 4@0 0,0,1 > 1,0,1'));
  all('ticks', (ticks) => but({ ticks }), [null, NaN, 3.5, '4', Infinity]);
  all('metrics', (metrics) => but({ metrics }), [5, 'text', [], true]);
  // The limits themselves are still fine.
  const row = (n) => plan(Array.from({ length: n }, (_, x) => [x, 0, 0]));
  assert(verdict(row(50000)).report);
  assert(verdict(draft(ROBOTS.first, '4@10000000 0,0,1 > 1,0,1')).report);
  for (const n of [0, 50001]) input(`${n} modules`, row(n), /from 1 to 50000/);
  // JSON can carry a field with this name. It is data like any other.
  const tricky = JSON.parse(JSON.stringify(p).replace('"n":5', '"__proto__":{"n":4},"n":5'));
  assert(Object.hasOwn(tricky, '__proto__') && verdict(tricky).report);
  return 'malformed plans';
}

function claims() {
  const p = draft(ROBOTS.split, '4@0 3,0,1 > 4,0,1 > 4,0,0; 5@1 1,0,1 > 2,0,1'),
    truth = {
      ticks: 2,
      moduleSteps: 3,
      slides: 1,
      wraps: 1,
      peakMoving: 2,
      overlapKept: 4,
      lift: 0,
      latches: 4,
    },
    ask = (metrics, ticks) => verdict({ ...p, metrics, ticks }).error?.code;
  for (const metrics of [undefined, null, {}, truth]) assert.equal(ask(metrics, 2), undefined);
  assert.equal(ask(truth), undefined);
  for (const [name, x] of Object.entries(truth))
    for (const lie of [x + 1, x - 1, x + 1e-9, String(x), NaN, null, undefined, [x], { x }]) {
      assert.equal(ask({ ...truth, [name]: lie }, 2), 'metrics', `${name} = ${lie}`);
      count++;
    }
  for (const ticks of [0, 1, 3, -2]) assert.equal(ask(truth, ticks), 'metrics');
  // A number that nobody can check must not look as if it had been checked.
  for (const name of ['energy', 'Lift', 'toString', '__proto__'])
    assert.equal(ask(JSON.parse(`{ "${name}": 1 }`), 2), 'metrics');
  return 'wrong claims about the numbers';
}

function early() {
  const full = draft(ROBOTS.first, '4@0 0,0,1 > 1,0,1; 4@1 1,0,1 > 2,0,1; 4@2 2,0,1 > 3,0,1'),
    failed = { ok: false, reason: 'Somebody has stopped it.' },
    half = { ...full, ...failed, moves: full.moves.slice(0, 2) };
  assert.equal(compare(half), 'target');
  assert.equal(compare(half, true), 'fine');
  const { reached, ticks, overlapKept } = verdict(half, true).report;
  assert.deepEqual([reached, ticks, overlapKept], [false, 2, 4]);
  // The rider rests all the time, but not in a target cell.
  const { report } = verdict({ ...half, moves: [] }, true);
  assert.deepEqual([report.ticks, report.overlapKept], [0, 4]);
  for (const options of [undefined, {}, { partial: false }])
    assert.throws(() => audit(half, options), { code: 'target' });
  assert.equal(verdict(full, true).report.reached, true);
  // Whoever says that the plan has failed gets no stamp for a complete plan.
  assert.equal(compare({ ...full, ...failed }), 'target');
  assert.equal(compare({ ...full, ...failed }, true), 'fine');
  // Everything else is checked as always.
  const wrong = (fields) => verdict({ ...half, ...fields }, true).error?.code;
  assert.equal(wrong({ moves: full.moves.slice(1) }), 'teleport');
  assert.equal(wrong({ metrics: { lift: 1 } }), 'metrics');
  assert.equal(wrong({ ticks: 3 }), 'metrics');
  assert.equal(wrong({ target: cells(ROW + ' 7,0,0') }), 'input');
  assert.equal(wrong(draft(ROBOTS.balloon, '', OPTIONS.stand)), 'balance');
  return 'plans that stop early have to be right up to there';
}

/** The page runs the auditor in a worker. It must not need Node, change a plan or remember one. */
function alone() {
  const code = readFileSync(require.resolve('./audit'), 'utf8'),
    box = { module: { exports: {} } };
  assert.doesNotMatch(code, /\brequire\s*\(|\bimport\b|\bprocess\b|\bglobal/);
  vm.runInNewContext(code, box);
  const freeze = (x) => {
    if (x && typeof x === 'object') Object.values(Object.freeze(x)).forEach(freeze);
    return x;
  };
  const p = freeze(draft(ROBOTS.last, '4@0 3,0,1 > 4,0,1 > 4,0,0', OPTIONS.floor)),
    before = JSON.stringify(audit(p));
  assert.throws(() => audit({ ...p, n: 4 }), AuditError);
  assert.equal(JSON.stringify(box.module.exports.audit(p)), before);
  assert.equal(JSON.stringify(audit(p)), before);
  return 'the auditor runs without Node, changes no plan and remembers nothing';
}

/* Part 2, by chance */
/** All shapes of n modules, no matter where they are in space. */
function shapes(n) {
  if (n === 1) return [[[0, 0, 0]]];
  const found = new Map();
  for (const shape of shapes(n - 1))
    for (const c of shape.flatMap((d) => UNITS.map((e) => plus(d, e)))) {
      if (within(c, shape)) continue;
      const all = [...shape, c],
        low = [0, 1, 2].map((k) => Math.min(...all.map((d) => d[k]))),
        moved = all.map((d) => minus(d, low));
      found.set(moved.map(String).sort().join(' '), moved);
    }
  return [...found.values()];
}
/** Every single move that one can write down, for every shape of up to three modules. */
function everyMove() {
  const near = [-1, 0, 1],
    box = near.flatMap((x) => near.flatMap((y) => near.map((z) => [x, y, z]))),
    legal = [0, 0, 0];
  let tried = 0;
  for (const n of [1, 2, 3])
    for (const start of shapes(n))
      start.forEach((from, id) => {
        for (const way of [...box, ...UNITS.map((d) => plus(d, d))])
          for (const via of [null, ...box.map((d) => plus(from, d))]) {
            const moves = [{ id, t: 0, from, to: plus(from, way), via }],
              p = { ...plan(start), ok: false, reason: 'This is only one move.', moves };
            if (compare(p, true) === 'fine') legal[n - 1]++;
            tried++;
          }
      });
  // Two modules: 3 shapes, and each module can go around the other one to 4 sides. Three in a line:
  // 3 shapes, 2 ends, 4 sides. Three in an angle: 12 shapes, 2 ends, 3 sides and 1 slide.
  assert.deepEqual(legal, [0, 3 * 2 * 4, 3 * 2 * 4 + 12 * 2 * (3 + 1)]);
  return `${tried} single moves of up to three modules, ${sum(legal)} of them legal`;
}

/** Random numbers that are the same in every run. */
function dice(seed) {
  const roll = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
      return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32;
    },
    below = (n) => Math.floor(roll() * n);
  return { below, pick: (list) => list[below(list.length)] };
}
/** A random robot of 2 to 9 modules. If it has to stand, it does so on a few feet. */
function grow({ below, pick }, { floor, support }) {
  const n = 2 + below(8),
    feet = support ? 1 + below(4) : n,
    start = [pick(cells(floor ? '0,0,0 -3,8,0 999,-999,0' : '0,0,0 -5,3,-9 1000000000000,0,7'))];
  while (start.length < n) {
    const c = plus(pick(start), pick(UNITS));
    if (within(c, start) || (floor && c[2] < 0)) continue;
    if (c[2] || start.filter((d) => !d[2]).length < feet) start.push(c);
  }
  return start;
}
/** All ways out of a cell that `calm` modules can carry and that no `taken` cell blocks. */
function ways(from, calm, taken, { floor }) {
  const free = (c) => !within(c, taken) && !(floor && c[2] < 0),
    out = [];
  for (const a of UNITS)
    for (const b of UNITS) {
      if (dot(a, b)) continue;
      const [ahead, side] = [plus(from, a), plus(from, b)],
        beyond = plus(ahead, b);
      if (free(ahead) && within(side, calm) && within(beyond, calm)) out.push([null, ahead]);
      if (within(ahead, calm) && free(side) && free(beyond)) out.push([side, beyond]);
    }
  return out;
}
/**
 * A random right plan, built from the rules once more. In every round a few modules move, and all
 * others hold still for two ticks. So a wrap fits into a round, and a slide into either half.
 */
function careful(luck, options) {
  const { below, pick } = luck;
  let p;
  do p = plan(grow(luck, options), [], options);
  while (naive(p).broken.size);
  for (let round = 2 + below(8), t = below(2); round--; ) {
    const at = settle(p.start, p.moves),
      crew = new Set(Array.from({ length: pick([1, 1, 2, 3, 4]) }, () => below(p.n))),
      calm = at.filter((_, i) => !crew.has(i)),
      taken = [...at],
      moves = [];
    for (const id of crew) {
      const [via, to] = pick(ways(at[id], calm, taken, options)) ?? [];
      if (!to) continue;
      taken.push(to, via ?? to);
      moves.push({ id, t: via ? t : t + below(2), from: at[id], to, via });
    }
    // Whoever has found no way rests as well, and has to hang together with the others.
    if (!moves.length || !onePiece(at.filter((_, i) => !moves.some((m) => m.id === i)))) continue;
    const next = plan(p.start, inOrder([...p.moves, ...moves]), options);
    if (options.support && naive(next).broken.size) continue;
    p = next;
    t += 2 + pick([0, 0, 0, 1, 4]);
  }
  return p;
}
/**
 * A careless plan. Every single move fits to the places where the others will be in the end, but
 * not to what they do in the meantime. So all paths are fine, and the mistakes are in between.
 */
function careless(luck, options) {
  const start = grow(luck, options),
    at = [...start],
    busy = start.map(() => 0),
    moves = [];
  for (let t = 0; t < 4; t++)
    for (const id of start.keys()) {
      if (busy[id] > t || luck.below(4)) continue;
      const others = at.filter((_, i) => i !== id),
        [via, to] = luck.pick(ways(at[id], others, others, options)) ?? [];
      if (!to) continue;
      moves.push({ id, t, from: at[id], to, via });
      busy[id] = t + (via ? 2 : 1);
      at[id] = to;
    }
  return { ...plan(start, [], options), ok: false, reason: 'Nobody has checked it.', moves };
}

/** A right plan stays right if one runs it backwards, turns it, mirrors it or renames modules. */
function relatives({ n, start, moves, options }, { below, pick }) {
  const ask = (from, list) => audit(plan(from, inOrder(list), options)),
    report = ask(start, moves),
    end = settle(start, moves),
    late = moves.length ? moves[0].t : 0;
  // What went down goes up on the way back, and a late start is a long rest at the end.
  const mirrored = {
    ...report,
    ticks: report.ticks - late,
    moving: report.moving.slice(late).reverse(),
    lift: report.lift - sum(end.map((c, i) => c[2] - start[i][2])),
  };
  alike(ask(end, back(moves, report.ticks)), mirrored, 'backwards');
  const first = below(n),
    name = (id) => (first + n - id) % n,
    named = start.map((_, id) => start[name(id)]),
    others = moves.map((m) => ({ ...m, id: name(m.id) }));
  alike(ask(named, others), report, 'renamed');
  const axes = pick(options.floor ? ['012', '102'] : ['012', '021', '102', '120', '201', '210']),
    signs = [pick([1, -1]), pick([1, -1]), options.floor ? 1 : pick([1, -1])],
    shift = [below(99) - 50, below(99) - 50, options.floor ? 0 : below(99) - 50],
    turn = (c) => c && [0, 1, 2].map((k) => signs[k] * c[axes[k]] + shift[k]),
    around = moves.map((m) => ({ ...m, from: turn(m.from), to: turn(m.to), via: turn(m.via) })),
    turned = ask(start.map(turn), around);
  // Lying on its side, the robot climbs another way.
  alike({ ...turned, lift: report.lift }, report, 'turned');
  if (options.floor) assert.equal(turned.lift, report.lift);
}

/** Small changes, such as a planner with a mistake could make them. */
const CHANGES = {
  tick: (p, m, { pick }) => (m.t += pick([-2, -1, 1, 2])),
  /** All that comes after this, or all that this module does later, is a tick sooner or later. */
  pause: (p, m, { below, pick }) => {
    const { t } = m,
      alone = below(2),
      d = pick([-1, 1]);
    for (const o of p.moves) if (o.t >= t && (!alone || o.id === m.id)) o.t += d;
  },
  from: (p, m, { pick }) => (m.from = plus(m.from, pick(UNITS))),
  to: (p, m, { pick }) => (m.to = plus(m.to, pick(UNITS))),
  /** Another way from the same cell. The next move of the module starts where this one ends. */
  detour: (p, m, { pick }) => {
    const next = p.moves.find((o) => o.id === m.id && o.t > m.t),
      a = pick(UNITS);
    m.via = pick([null, plus(m.from, pick(UNITS.filter((b) => !dot(a, b))))]);
    m.to = plus(m.via ?? m.from, a);
    if (next) next.from = m.to;
  },
  corner: (p, m, { pick }) => (m.via = plus(m.via ?? m.from, pick(UNITS))),
  pivot: (p, m) => (m.via &&= minus(plus(m.from, m.to), m.via)),
  'no corner': (p, m, { below }) => (below(4) ? (m.via = null) : delete m.via),
  halves: (p, m) => {
    if (!m.via) return;
    p.moves.push({ ...m, t: m.t + 1, from: m.via, via: null });
    Object.assign(m, { to: m.via, via: null });
  },
  drop: (p, m) => p.moves.splice(p.moves.indexOf(m), 1),
  stop: (p, m) => (p.moves = p.moves.filter((o) => o.id !== m.id || o.t < m.t)),
  twice: (p, m, { below }) => p.moves.push({ ...m, t: m.t + below(3) }),
  back: (p, m, { below }) =>
    p.moves.push({ ...m, t: m.t + long(m) + below(2), from: m.to, to: m.from }),
  /** Two moves change their modules, or two modules change all moves from now on. */
  swap: (p, m, { below, pick }) => {
    const { id, t } = m,
      o = pick(p.moves);
    [m.id, o.id] = [o.id, m.id];
    if (below(2))
      for (const q of p.moves) if (q.t > t) q.id = q.id === id ? m.id : q.id === m.id ? id : q.id;
  },
  start: (p, m, { pick }) => {
    const i = pick([...p.start.keys()]);
    p.start[i] = plus(p.start[i], pick(UNITS));
  },
  target: (p, m, { pick }) => {
    const i = pick([...p.start.keys()]);
    p.target[i] = plus(p.target[i], pick(UNITS));
  },
  options: (p, m, { pick }) => (p.options = pick(Object.values(OPTIONS))),
  failed: (p) => Object.assign(p, { ok: false, reason: 'It gave up.' }),
  malformed: (p, m, { pick }) => {
    const what = pick(['t', 'id', 'from', 'to', 'start']),
      by = pick([0.5, 1e-9, NaN, p.n]);
    if (what in m && !Array.isArray(m[what])) m[what] += by;
    else (m[what] ?? pick(p.start))[pick([0, 1, 2])] += by;
  },
};
function chance({ plans, seed }) {
  const luck = dice(seed),
    { below, pick } = luck,
    found = {},
    ask = (p, partial) => {
      const code = compare(p, partial);
      found[code] = (found[code] ?? 0) + 1;
      return code === 'fine';
    };
  for (let k = 0; k < plans; k++) {
    const options = Object.values(OPTIONS)[k % 3];
    let p = careful(luck, options);
    assert(ask(p));
    relatives(p, luck);
    const versions = [p];
    // Pull every move forward as far as it goes. All plans on this way are right by a hair or wrong
    // by a hair, and both checkers have to see the same.
    for (let m of p.moves)
      for (let fine = true; fine; ) {
        const sooner = { ...m, t: m.t - 1 },
          q = { ...p, moves: inOrder(p.moves.map((o) => (o === m ? sooner : o))) };
        fine = ask(q);
        if (fine) [p, m] = [q, sooner];
      }
    versions.push(p);
    for (let i = 0; i < 24; i++) {
      const q = structuredClone(versions[i % 2]);
      for (let more = pick([1, 1, 2]); more-- && q.moves.length; )
        CHANGES[pick(Object.keys(CHANGES))](q, pick(q.moves), luck);
      if (below(20)) inOrder(q.moves);
      // Often the end is the only thing that is wrong, and hides all others from a full check.
      if (below(2)) q.target = settle(q.start, q.moves);
      ask(q);
      ask(q, true);
    }
    for (let i = 0; i < 12; i++) ask(careless(luck, options), true);
  }
  const text = Object.entries(found).sort((a, b) => b[1] - a[1]);
  // A search that never meets some kind of mistake would prove nothing about it.
  if (plans >= 300) assert(text.length === 11 && text.every(([, n]) => n > 100), String(text));
  return (
    `${plans} random plans are right, also backwards, turned and renamed\n` +
    `auditor · ${sum(Object.values(found))} changed or careless plans, and the naive checker ` +
    `always agrees: ${text.map(([code, n]) => `${code} ${n}`).join(', ')}`
  );
}

function large() {
  const lines = [],
    time = (p, ticks) => {
      const begin = performance.now();
      assert.equal(audit(p).ticks, ticks);
      lines.push(
        `${p.n} modules, ${p.moves.length} moves and ${ticks} ticks in ` +
          `${((performance.now() - begin) / 1000).toFixed(1)} s`,
      );
    };
  // A slab with 128 riders that all slide to and fro at the same time.
  const start = [],
    moves = [];
  for (let x = 0; x < 24; x++) for (let y = 0; y < 16; y++) start.push([x, y, 0]);
  for (let x = 0; x < 16; x += 2) for (let y = 0; y < 16; y++) start.push([x, y, 1]);
  const at = [...start];
  for (let t = 0; t < 400; t++)
    for (let id = 384; id < 512; id++) {
      const from = at[id];
      at[id] = plus(from, [t % 16 < 8 ? 1 : -1, 0, 0]);
      moves.push({ id, t, from, to: at[id], via: null });
    }
  time(plan(start, moves, OPTIONS.stand), 400);
  // One module climbs over a wall and back, 2500 times. Each way takes 6 slides and 2 wraps.
  const wall = cells('0,14,0'),
    up = '127@0 -1,5,0 > -1,5,1; 127@1 -1,5,1 > -1,5,2; 127@2 -1,5,2 > -1,5,3 > 0,5,3; ',
    across = '127@4 0,5,3 > 1,5,3; 127@5 1,5,3 > 2,5,3; 127@6 2,5,3 > 3,5,3 > 3,5,2; ',
    down = '127@8 3,5,2 > 3,5,1; 127@9 3,5,1 > 3,5,0',
    way = (up + across + down).split('; ').map(move),
    climbs = Array.from({ length: 2500 }, (_, k) =>
      (k % 2 ? back(way, 10) : way).map((m) => ({ ...m, t: m.t + 10 * k })),
    );
  for (let k = 0; k < 126; k++) wall.push([k % 3, Math.floor(k / 9), Math.floor(k / 3) % 3]);
  time(plan([...wall, way[0].from], climbs.flat(), OPTIONS.stand), 25000);
  // A rest costs nothing, however long it is.
  time(draft(ROBOTS.first, '4@5000000 0,0,1 > 1,0,1'), 5000001);
  return lines.join('\n          ');
}

/** @param {{ plans?: number, seed?: number }} [options] */
function run({ plans = 300, seed = 1 } = {}) {
  const say = (text) => console.log('auditor · ' + text);
  const groups = [directions, rightPlans, wrongPlans, farAway, standing, malformed, claims];
  for (const group of groups) {
    count = 0;
    const text = group();
    say(`${count} ${text}`);
  }
  for (const group of [early, alone, everyMove]) say(group());
  say(chance({ plans, seed }));
  say(large());
}
module.exports = { run };
if (require.main === module) {
  const [plans, seed] = process.argv.slice(2).map(Number);
  run({ plans, seed });
}
