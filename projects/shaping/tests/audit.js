/* Independent replay of a plan for a robot made of cubes.
 *
 * It was written from RULES.md alone and shares no code with the planner. All it takes from a
 * plan are the start cells, the target cells, the options and the bare moves. What else the plan
 * says about itself is only compared with the result. First it follows every module on its own: its
 * path must have no gap. Then it goes through the ticks, reads off the paths who is where, and
 * checks that all modules fit together. The page runs this file too, so it needs nothing from
 * Node. */
'use strict';

/** Up to this size every number of the balance test is whole and below 2^53, so it is exact. */
const MOST_MODULES = 50000,
  /** The report has one number per tick. Longer lists would not fit into memory. */
  MOST_TICKS = 1e7,
  /** The margin has to be greater than this. */
  LEAST_MARGIN = 1e-9,
  UNITS = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];

/** Says which rule is broken (`code`, see RULES.md), in which tick and by which module. */
class AuditError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {number} [tick]
   * @param {number} [id]
   */
  constructor(code, message, tick, id) {
    super(message);
    this.name = 'AuditError';
    this.code = code;
    this.tick = tick;
    this.id = id;
  }
}
/** @type {(code: string, message: string, tick?: number, id?: number) => never} */
const fail = (code, message, tick, id) => {
  throw new AuditError(code, message, tick, id);
};

const title = (x, y, z) => `(${x}, ${y}, ${z})`,
  apart = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z);
/** How many of these cells can be reached from the first one over shared faces. */
function reach(cells) {
  const [first] = cells.keys(),
    seen = new Set([first]);
  // A Set also hands out members that are added while the loop runs, so this goes on to the end.
  for (const c of seen) for (const d of c.near) if (cells.has(d)) seen.add(d);
  return seen.size;
}

/**
 * Check the form of a plan and copy all that counts. Every field is read once, and the plan itself
 * is not used after that.
 * @param {any} plan
 */
function read(plan) {
  const bad = (text) => fail('input', text),
    record = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  if (!record(plan)) bad('This is not a plan.');
  const { format, version, n, options, ok, reason, ticks, metrics, moves } = plan;
  if (format !== 'shaping-plan' || version !== 1) bad('This is not a "shaping-plan", version 1.');
  if (!Number.isInteger(n) || n < 1 || n > MOST_MODULES)
    bad(`The number of modules n has to be a whole number from 1 to ${MOST_MODULES}.`);
  const { floor, support } = record(options) ? options : {};
  if (typeof floor !== 'boolean' || typeof support !== 'boolean')
    bad('The options floor and support have to be true or false.');
  if (support && !floor) bad('The option support is on, but it needs the option floor too.');
  if (typeof ok !== 'boolean') bad('The field ok has to be true or false.');
  if (!ok && (typeof reason !== 'string' || !reason.trim()))
    bad('The plan has failed, but it gives no reason.');

  const cells = new Map(),
    /** Every cell gets a single object, so two cells are equal if they are the same object. */
    cell = (c, what) => {
      const at = Array.isArray(c) ? [...c] : [];
      if (at.length !== 3 || !at.every(Number.isSafeInteger))
        bad(`${what} is not a cell of three whole numbers.`);
      const [x, y, z] = at,
        name = title(x, y, z);
      if (!cells.has(name)) cells.set(name, { x, y, z, name, near: [] });
      return cells.get(name);
    },
    find = (x, y, z) => cells.get(title(x, y, z)),
    shape = (list, what) => {
      if (!Array.isArray(list) || list.length !== n)
        bad(`The ${what} has to be a list of n = ${n} cells.`);
      const seen = new Set();
      return Array.from(list, (c, i) => {
        const at = cell(c, `Entry ${i} of the ${what}`);
        if (seen.has(at)) bad(`The ${what} has the cell ${at.name} twice.`);
        seen.add(at);
        return at;
      });
    },
    start = shape(plan.start, 'start'),
    target = shape(plan.target, 'target');

  if (!Array.isArray(moves)) bad('The moves have to be a list.');
  let last = { t: -Infinity, id: 0 };
  const steps = Array.from(moves, (move, k) => {
    if (!record(move)) bad(`Move ${k} is not a move.`);
    const { id, t, from, to, via } = move;
    if (!Number.isInteger(id) || id < 0 || id >= n)
      bad(`Move ${k} belongs to no module: its id has to be a whole number from 0 to ${n - 1}.`);
    const what = `Move ${k} (module ${id})`;
    if (!Number.isInteger(t)) bad(`${what} does not start with a whole tick.`);
    if (t > MOST_TICKS) bad(`${what} starts after tick ${MOST_TICKS}, which is too late.`);
    if (t < last.t || (t === last.t && id < last.id))
      bad(`${what} in tick ${t} is not in order: moves are sorted by tick, then by module.`);
    const u = cell(from, `${what}: the field from`),
      v = cell(to, `${what}: the field to`),
      // A missing corner cell breaks another rule, but a slide has to say that it has none.
      none = via === null || (via === undefined && apart(u, v) !== 1),
      w = none ? null : cell(via, `${what}: the field via`);
    return (last = { id, t, from: u, to: v, via: w });
  });

  for (const c of cells.values())
    c.near = UNITS.map(([x, y, z]) => find(c.x + x, c.y + y, c.z + z)).filter(Boolean);
  for (const [what, list] of Object.entries({ start, target })) {
    const size = reach(new Set(list));
    if (size < n)
      bad(`The ${what} is not connected: only ${size} cells hang together with ${list[0].name}.`);
  }
  if (ticks !== undefined && !Number.isInteger(ticks))
    bad('The field ticks has to be a whole number.');
  if (metrics !== undefined && metrics !== null && !record(metrics))
    bad('The field metrics has to be an object.');
  const claims = Object.entries(metrics ?? {});
  if (ticks !== undefined) claims.push(['ticks', ticks]);
  return { n, floor, support, ok, reason, start, target, steps, claims, find };
}

/**
 * Every module on its own. Its path is a row of spans without a gap. In a span it rests in one
 * cell, or it moves: then it books all cells of the move, and k ticks after the begin it is in cell
 * number k. `holds` lists the groups of cells that can carry a move if modules rest in all of them.
 */
function follow({ floor, start, steps, find }) {
  const paths = start.map((c, id) => {
    if (floor && c.z < 0)
      fail('floor', `Module ${id} starts below the floor in ${c.name} (tick 0).`, 0, id);
    return [{ begin: 0, end: Infinity, cells: [c], holds: null }];
  });
  for (const { id, t, from, to, via } of steps) {
    const path = paths[id],
      rest = path[path.length - 1],
      way = [to.x - from.x, to.y - from.y, to.z - from.z],
      far = apart(from, to),
      diagonal = far === 2 && way.every((d) => Math.abs(d) < 2),
      cells = via ? [from, via, to] : [from, to],
      stop = (code, why) =>
        fail(code, `Module ${id} goes from ${from.name} to ${to.name} in tick ${t}${why}`, t, id);
    if (t < 0) stop('time', ', but time starts with tick 0.');
    if (t < rest.begin) stop('time', `, but its last move only ends at moment ${rest.begin}.`);
    if (from !== rest.cells[0]) stop('teleport', `, but it is in ${rest.cells[0].name}.`);
    if (!diagonal && (far !== 1 || via)) stop('teleport', '. This is neither a slide nor a wrap.');
    if (diagonal && !via) stop('clearance', ' around a corner, but names no corner cell.');
    if (diagonal && (apart(from, via) !== 1 || apart(via, to) !== 1))
      stop('clearance', `, but ${via.name} is no corner cell of this move.`);
    const low = cells.find((c) => c.z < 0);
    if (floor && low) stop('floor', ` and is below the floor in ${low.name}.`);
    const end = t + cells.length - 1,
      holds = via
        ? // The pivot is the fourth corner of the square.
          // In this order no number is larger than a coordinate, so none is rounded.
          [[find(from.x + (to.x - via.x), from.y + (to.y - via.y), from.z + (to.z - via.z))]]
        : UNITS.filter((b) => b.every((d, i) => !d || !way[i])).map(([x, y, z]) => [
            find(from.x + x, from.y + y, from.z + z),
            find(to.x + x, to.y + y, to.z + z),
          ]);
    rest.end = t;
    path.push(
      { begin: t, end, cells, holds },
      { begin: end, end: Infinity, cells: [to], holds: null },
    );
  }
  return paths;
}

/** Corners of the convex hull of different points with whole coordinates, counterclockwise. */
function hull(points) {
  if (points.length < 2) return points;
  const turn = ([ax, ay], [bx, by], [cx, cy]) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax),
    half = (list) => {
      const out = [];
      for (const p of list) {
        while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
        out.push(p);
      }
      return out.slice(0, -1);
    };
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return [...half(points), ...half(points.reverse())];
}
/**
 * Distance from the point (x / n, y / n) to the nearest edge of a convex area: positive inside,
 * zero on the edge, negative outside. Whole numbers decide the side, so no rounding can change it.
 */
function inset(corners, x, y, n) {
  let near = Infinity,
    side = 1;
  corners.forEach(([ax, ay], i) => {
    const [bx, by] = corners[(i + 1) % corners.length],
      ex = bx - ax,
      ey = by - ay,
      px = x - n * ax,
      py = y - n * ay,
      cross = ex * py - ey * px,
      along = ex * px + ey * py,
      long = ex * ex + ey * ey;
    if (cross < 0) side = -1;
    // The nearest point of an edge is one of its ends, or it lies in between.
    if (along < 0) near = Math.min(near, Math.hypot(px, py));
    else if (along > n * long) near = Math.min(near, Math.hypot(px - n * ex, py - n * ey));
    else near = Math.min(near, Math.abs(cross) / Math.sqrt(long));
  });
  return (side * near) / n;
}
/** The modules that rest in a tick, and their cells. `now` has the span of every module. */
function resting(now, t) {
  const rests = new Map();
  now.forEach(({ holds, cells: [c] }, id) => {
    if (holds) return;
    // This cannot happen if all ticks before were right, but nothing is taken for granted here.
    if (rests.has(c)) {
      const other = rests.get(c);
      fail('collision', `Modules ${other} and ${id} both rest in ${c.name} in tick ${t}.`, t, id);
    }
    rests.set(c, id);
  });
  if (!rests.size) fail('backbone', `No module rests in tick ${t}, so nothing carries them.`, t);
  return rests;
}
/** Room and support for all modules that move in a tick. Returns the number of switched bonds. */
function checkMoves(now, t, rests) {
  const movers = [],
    booked = new Map();
  now.forEach((span, id) => span.holds && movers.push([id, span]));
  for (const [id, { cells }] of movers)
    for (const c of cells) {
      const stop = (code, why) =>
        fail(code, `Module ${id} needs ${c.name} for its move in tick ${t}, but ${why}.`, t, id);
      if (rests.has(c)) stop('clearance', `module ${rests.get(c)} rests there`);
      if (booked.has(c)) stop('collision', `module ${booked.get(c)} moves through it as well`);
      booked.set(c, id);
    }
  let bonds = 0;
  for (const [id, { begin, end, cells, holds }] of movers) {
    const [from, to] = [cells[0], cells[cells.length - 1]],
      beside = (c) => c.near.filter((d) => rests.has(d)).length;
    if (!holds.some((group) => group.every((c) => rests.has(c))))
      fail(
        'support',
        `Module ${id} goes from ${from.name} to ${to.name} in tick ${t}, but ` +
          (cells.length > 2 ? 'its pivot does not rest.' : 'no two resting modules carry it.'),
        t,
        id,
      );
    if (t === begin) bonds += beside(from);
    if (t === end - 1) bonds += beside(to);
  }
  return bonds;
}
/** All resting modules have to hang together, without any help from those that move. */
function checkBackbone(rests, t) {
  const size = reach(rests),
    [[c, id]] = rests;
  if (size < rests.size)
    fail(
      'backbone',
      `The backbone falls apart in tick ${t}: only ${size} of ${rests.size} resting modules hang ` +
        `together with module ${id} in ${c.name}.`,
      t,
    );
}
/** The support area. It is counted in half cells from the first foot, so its corners are whole. */
function supportArea(rests, t) {
  const feet = [...rests.keys()].filter((c) => c.z === 0);
  if (!feet.length) fail('balance', `No resting module touches the floor in tick ${t}.`, t);
  const { x, y } = feet[0],
    // The hull of equal squares has its corners at the squares around the corners of the hull of
    // their centers.
    centers = hull(feet.map((c) => [2 * (c.x - x), 2 * (c.y - y)])),
    squares = centers.flatMap(([i, j]) => [
      [i - 1, j - 1],
      [i - 1, j + 1],
      [i + 1, j - 1],
      [i + 1, j + 1],
    ]);
  return { x, y, corners: hull(squares) };
}
/**
 * The smallest margin in a tick, however fast every module goes. One that moves is somewhere between
 * its cells of the moments t and t + 1, so the center of mass lies in a rectangle. The support area
 * is convex: if the four corners of the rectangle are inside, so is all of it.
 */
function balance(now, t, area) {
  const n = now.length,
    low = { x: 0, y: 0 },
    high = { x: 0, y: 0 };
  // In half cells from the first foot, n times the center of mass is whole.
  for (const { begin, cells } of now) {
    const [a, b] = [t, t + 1].map((moment) => cells[Math.min(moment - begin, cells.length - 1)]);
    for (const k of /** @type {const} */ (['x', 'y'])) {
      low[k] += 2 * (Math.min(a[k], b[k]) - area[k]);
      high[k] += 2 * (Math.max(a[k], b[k]) - area[k]);
    }
  }
  let least = Infinity;
  for (const x of new Set([low.x, high.x]))
    for (const y of new Set([low.y, high.y])) {
      const margin = inset(area.corners, x, y, n) / 2;
      if (!(margin > LEAST_MARGIN))
        fail(
          'balance',
          `The robot can tip over in tick ${t}: its center of mass may come to ` +
            `x = ${area.x + x / n / 2}, y = ${area.y + y / n / 2}, where the margin is ${margin}.`,
          t,
        );
      least = Math.min(least, margin);
    }
  return least;
}

/**
 * Replay a plan and throw an AuditError at the first broken rule. First comes the form of the plan,
 * then the path of every module, then tick by tick all modules together, then the target and at
 * last the numbers that the plan claims.
 *
 * The report has all numbers of RULES.md, section 9. Apart from these, `margin` is the smallest
 * margin (null if the robot need not stand), `backbone` is the smallest number of resting modules,
 * `moving` has the number of moving modules for every tick, and `reached` says whether the target
 * is filled in the end.
 * @param {any} plan
 * @param {{ partial?: boolean }} [options] partial: the plan may stop before it reaches the target
 */
function audit(plan, { partial = false } = {}) {
  const form = read(plan),
    { n, support, ok, reason, start, target, steps, claims } = form,
    paths = follow(form),
    final = paths.map((path) => path[path.length - 1].cells[0]),
    ticks = paths.reduce((t, path) => Math.max(t, path[path.length - 1].begin), 0),
    moving = new Array(ticks).fill(0),
    /** Which span of its path each module is in. */
    current = new Array(n).fill(0);
  let margin = Infinity,
    backbone = n,
    latches = 0,
    before = null,
    rests = null,
    area = null;
  // One more round after the last tick looks at the robot at rest, so that a plan without moves is
  // checked too.
  for (let t = 0; t <= ticks; ) {
    const now = paths.map((path, id) => {
        while (path[current[id]].end <= t) current[id]++;
        return path[current[id]];
      }),
      // The backbone and the support area depend on nothing but which modules rest in which cells.
      // If every module is in the same span as in the round before, or moves in both rounds, that
      // is still the same, and they have passed already.
      fresh = !before || now.some((s, id) => s !== before[id] && !(s.holds && before[id].holds));
    if (fresh) rests = resting(now, t);
    latches += checkMoves(now, t, rests);
    if (fresh) {
      checkBackbone(rests, t);
      if (support) area = supportArea(rests, t);
    }
    if (support) margin = Math.min(margin, balance(now, t, area));
    backbone = Math.min(backbone, rests.size);
    if (rests.size < n) moving[t++] = n - rests.size;
    // If nobody moves, all stay as they are until the next move starts. Every tick up to there has
    // the same modules in the same cells, all at rest, so it passes exactly if this one does.
    else t = now.reduce((next, { end }) => Math.min(next, end), Infinity);
    before = now;
  }

  const goal = new Set(target),
    filled = new Set(final),
    empty = target.filter((c) => !filled.has(c)),
    reached = !empty.length;
  if (!partial && !reached) {
    const id = final.findIndex((c) => !goal.has(c));
    fail(
      'target',
      `At the end (tick ${ticks}) the target is not reached. Module ${id} is in ` +
        `${final[id].name}, and ${empty.length} target cells are empty, such as ${empty[0].name}.`,
      ticks,
      id,
    );
  }
  if (!partial && !ok) fail('target', `The planner itself says that the plan failed: ${reason}`);

  const slides = steps.filter((s) => !s.via).length,
    wraps = steps.length - slides,
    numbers = {
      ticks,
      moduleSteps: slides + 2 * wraps,
      slides,
      wraps,
      peakMoving: moving.reduce((a, b) => Math.max(a, b), 0),
      overlapKept: start.filter((c, id) => goal.has(c) && paths[id].length === 1).length,
      // The two halves of a wrap go along different axes, so only one of them can lead up.
      lift: steps.filter(({ from, to }) => to.z > from.z).length,
      latches,
    };
  for (const [name, claim] of claims) {
    if (!Object.hasOwn(numbers, name))
      fail('metrics', `The plan claims a number "${name}", but RULES.md does not know it.`);
    if (claim !== numbers[name])
      fail(
        'metrics',
        `The plan claims ${name} = ${typeof claim === 'number' ? claim : typeof claim}, ` +
          `but the replay gives ${numbers[name]}.`,
      );
  }
  return { n, ...numbers, margin: support ? margin : null, backbone, moving, reached };
}

module.exports = { audit, AuditError };
