/* Independent check of a trip through an unknown world.
 *
 * It replays the trip in continuous time with its own geometry and never asks the
 * planner, its timetable or its memory. What the robot knew at every moment is worked
 * out again from the bare list of what it saw. Every look is compared with the things
 * themselves, and in every tick of a careful trip there has to be a certain way back. */
'use strict';
const assert = require('node:assert/strict');
const { library } = require('../src/body');
const TAU = 2 * Math.PI,
  FLOOR = 0,
  WALL = 1,
  HOLE = 2,
  CRACKED = 3,
  POST = 4,
  FREE = 0,
  STOP = 1,
  RIDE = 2,
  COME = 6,
  ways = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ];
/** Half the side of a module. A hair is left out, so that touching sides do not count. */
const HALF = 0.5 - 1e-6;

/* Things, each at a moment t in ticks */
/** By how many ticks the clock of a thing is ahead. */
const ahead = (m, t) => m.phase + (m.slip && t >= m.slip.at ? m.slip.by : 0);
const beat = (m, t) => (((Math.floor(t) + ahead(m, t)) % m.period) + m.period) % m.period;
/** Where the load bed of a ferry is, and which way it goes. A belt stays, only its top moves. */
function bed(m, t) {
  const k = beat(m, t),
    done = m.plan.slice(0, k).reduce((a, b) => a + b, 0) + m.plan[k] * (t - Math.floor(t)),
    [dx, dy] = m.type === 'ferry' ? ways[m.way] : [0, 0];
  return { x: m.x + done * dx, y: m.y + done * dy, w: m.w, h: m.h, go: m.plan[k] };
}
/** Distance from a point to a square. */
const toSquare = (px, py, x, y) =>
  Math.hypot(Math.max(0, Math.abs(px - x) - HALF), Math.max(0, Math.abs(py - y) - HALF));
/** Distance from a square to a segment, found by bisection: it has a single minimum. */
function toSegment(x, y, ax, ay, bx, by) {
  const at = (u) => toSquare(ax + u * (bx - ax), ay + u * (by - ay), x, y);
  let lo = 0,
    hi = 1;
  for (let k = 0; k < 40; k++) {
    const a = lo + (hi - lo) / 3,
      b = hi - (hi - lo) / 3;
    if (at(a) <= at(b)) hi = b;
    else lo = a;
  }
  return at((lo + hi) / 2);
}
/** Cells that a square covers. */
function covers(x, y) {
  const out = [];
  for (let j = Math.floor(y - HALF + 0.5); j <= Math.floor(y + HALF + 0.5); j++)
    for (let i = Math.floor(x - HALF + 0.5); i <= Math.floor(x + HALF + 0.5); i++) out.push([i, j]);
  return out;
}
/** Walk along a straight line and look for a wall in the way, apart from both ends. */
function blocked(solid, ax, ay, bx, by, depth) {
  const long = Math.hypot(bx - ax, by - ay),
    steps = Math.ceil(long / 0.04),
    ends = [ax, ay, bx, by].map(Math.round);
  for (let k = 1; k < steps; k++) {
    const x = ax + ((bx - ax) * k) / steps,
      y = ay + ((by - ay) * k) / steps,
      i = Math.round(x),
      j = Math.round(y);
    if ((i === ends[0] && j === ends[1]) || (i === ends[2] && j === ends[3])) continue;
    // Only what cuts well into a wall counts. Corners may be grazed.
    if (Math.max(Math.abs(x - i), Math.abs(y - j)) < 0.5 - depth && solid(i, j)) return true;
  }
  return false;
}

/**
 * Whether a thing hits a module that is at (x, y) at a moment. With some room around it, a
 * thing counts as larger than it is.
 */
function meets(world, m, x, y, t, room = 0) {
  const { W, ground, height } = world;
  if (m.type === 'hammer') {
    const at = m.y + m.swing * Math.sin((TAU * (t + ahead(m, t))) / m.period);
    return toSquare(m.x, at, x, y) < m.r + room;
  }
  if (m.type === 'press')
    return (
      m.beat[beat(m, t)] === 1 &&
      Math.abs(x - m.x - (m.w - 1) / 2) < m.w / 2 + HALF &&
      Math.abs(y - m.y - (m.h - 1) / 2) < m.h / 2 + HALF
    );
  if (m.type === 'arm') {
    if (Math.hypot(x - m.x, y - m.y) > m.long + m.r + room + 1) return false;
    for (let a = 0; a < m.arms; a++) {
      const angle = (TAU * (t + ahead(m, t))) / m.turn + (TAU * a) / m.arms,
        bx = m.x + m.long * Math.cos(angle),
        by = m.y + m.long * Math.sin(angle);
      if (toSegment(x, y, m.x, m.y, bx, by) < m.r + room) return true;
    }
    return false;
  }
  if (m.type === 'tide') {
    const top = 0.5 - 0.5 * Math.cos((TAU * (t + ahead(m, t))) / m.period) + room / 10;
    return covers(x, y).some(([i, j]) => ground[i + W * j] === FLOOR && height[i + W * j] < top);
  }
  if (m.type === 'lamp') {
    if (Math.hypot(x - m.x, y - m.y) > m.reach + room + 1) return false;
    const solid = (i, j) => ground[i + W * j] === WALL,
      axis = (TAU * (t + ahead(m, t))) / m.turn,
      half = room ? 4 : 1;
    for (let i = -half; i <= half; i++)
      for (let j = -half; j <= half; j++) {
        const px = x + (0.98 * i * HALF) / half,
          py = y + (0.98 * j * HALF) / half,
          dx = px - m.x,
          dy = py - m.y,
          far = Math.hypot(dx, dy);
        if (far > m.reach + room || far < 1e-9) continue;
        // The angle to the middle of the beam, from the dot product.
        const turn = Math.acos(
          Math.max(-1, Math.min(1, (dx * Math.cos(axis) + dy * Math.sin(axis)) / far)),
        );
        if (turn < m.wide / 2 + room / far && !blocked(solid, m.x, m.y, px, py, room / 5))
          return true;
      }
  }
  return false;
}
/** What hits a module that is at (x, y) at a moment, or null. */
const contact = (world, x, y, t) =>
  world.things.find((m) => meets(world, m, x, y, t))?.type ?? null;
/** The smallest number of ticks after which a machine does the same again. */
const round = (m) =>
  m.type === 'arm' ? Math.abs(m.turn) / m.arms : (m.period ?? Math.abs(m.turn));

/* What the robot knew */
/**
 * What is certain about a cell at a tick, straight from the definition: list every
 * rhythm that fits all looks, and see whether all of them have an answer for that beat.
 */
function certain(looks, tick, bound, watch) {
  const quiet = looks.every(([, q]) => q === FREE),
    top = quiet ? watch : bound;
  let answer = -1;
  for (let p = 1; p <= top; p++) {
    const beats = heard(looks, p);
    if (!beats) continue;
    const q = beats[tick % p];
    if (q < 0 || (answer >= 0 && answer !== q)) return -1;
    answer = q;
  }
  return answer;
}
/** What was seen on every beat of a rhythm, or null if the rhythm needs two answers for one. */
function heard(looks, p) {
  const beats = new Int8Array(p).fill(-1);
  for (const [t, q] of looks) {
    const k = t % p;
    if (beats[k] >= 0 && beats[k] !== q) return null;
    beats[k] = q;
  }
  return beats;
}
/** Whether a quiet cell has shown every beat of every rhythm up to the trust limit. */
function trusted(looks, watch) {
  if (looks.length < watch || !looks.every(([, q]) => q === FREE)) return false;
  for (let p = watch; p; p--) if (heard(looks, p).includes(-1)) return false;
  return true;
}
/** Whether any rhythm at all fits. */
function fits(looks, bound) {
  for (let p = bound; p; p--) if (heard(looks, p)) return true;
  return false;
}

/** Everything that was seen of one cell, sorted by the beats of every rhythm that fits. */
class Record {
  constructor(bound) {
    this.bound = bound;
    this.looks = [];
    this.sort();
  }
  sort() {
    this.beats = Array.from({ length: this.bound }, (_, k) => new Int8Array(k + 1).fill(-1));
    this.quiet = this.looks.every(([, q]) => q === FREE);
    for (const look of this.looks) this.mark(look);
  }
  mark([t, q]) {
    for (const [k, beats] of this.beats.entries()) {
      const at = t % (k + 1);
      if (!beats) continue;
      if (beats[at] >= 0 && beats[at] !== q) this.beats[k] = null;
      else beats[at] = q;
    }
  }
  add(t, q) {
    this.looks.push([t, q]);
    if (q !== FREE) this.quiet = false;
    this.mark([t, q]);
    // Looks from before the last change of ways do not count any more.
    while (!this.beats.some(Boolean)) {
      this.looks.shift();
      this.sort();
    }
  }
  /** What is certain about a tick, or -1. */
  tell(tick, watch) {
    let answer = -1;
    for (let k = 0; k < (this.quiet ? watch : this.bound); k++) {
      const beats = this.beats[k];
      if (!beats) continue;
      const q = beats[tick % (k + 1)];
      if (q < 0 || (answer >= 0 && answer !== q)) return -1;
      answer = q;
    }
    return answer;
  }
  trusted(watch) {
    return this.quiet && this.beats.every((beats, k) => k >= watch || !beats.includes(-1));
  }
}

/**
 * Whether a body stands firmly although some modules hang over holes. The distance from
 * its center of mass to the edge of its base is worked out from the widths of the base in
 * many directions, not from its corners.
 */
function firm(cells, isHole) {
  const base = cells.filter(([x, y]) => !isHole(x, y));
  if (base.length === cells.length) return true;
  if (!base.length) return false;
  const mx = cells.reduce((a, c) => a + c[0], 0) / cells.length,
    my = cells.reduce((a, c) => a + c[1], 0) / cells.length;
  /** How far the base reaches from the center of mass in one direction. */
  const reach = (angle) => {
    const ux = Math.cos(angle),
      uy = Math.sin(angle);
    return Math.max(
      ...base.map(([x, y]) => ux * (x - mx) + uy * (y - my) + (Math.abs(ux) + Math.abs(uy)) / 2),
    );
  };
  for (let k = 0; k < 360; k++) {
    const step = TAU / 360;
    if (reach(k * step) > 0.35) continue;
    // Close to a slanted side the exact direction matters.
    let lo = (k - 1) * step,
      hi = (k + 1) * step;
    for (let j = 0; j < 40; j++) {
      const a = lo + (hi - lo) / 3,
        b = hi - (hi - lo) / 3;
      if (reach(a) <= reach(b)) hi = b;
      else lo = a;
    }
    if (reach((lo + hi) / 2) < 0.25 - 1e-7) return false;
  }
  // No module hangs more than three links away from the ground.
  const near = new Map(base.map((c) => [String(c), 0])),
    queue = [...base];
  for (const [x, y] of queue)
    for (const [dx, dy] of ways) {
      const next = cells.find((c) => c[0] === x + dx && c[1] === y + dy);
      if (!next || near.has(String(next))) continue;
      near.set(String(next), near.get(String([x, y])) + 1);
      queue.push(next);
    }
  return cells.every((c) => near.get(String(c)) <= 3);
}

/**
 * @param {any} world fresh copy of the world
 * @param {any} run result of explore()
 * @param {{
 *   samples?: number, careful?: boolean, pace?: (part: number) => number,
 * }} [options] samples per tick, whether to check what the robot knew, and how fast a module
 *   slides during its change
 */
function audit(world, run, { samples = 6, careful = true, pace = (u) => u } = {}) {
  const { W, H } = world,
    o = run.options,
    lib = library(o.n),
    watch = o.watch || o.bound,
    ground = Uint8Array.from(world.ground),
    water = new Set(world.water ?? []),
    given = new Set(world.given),
    ferries = world.things.filter((m) => m.type === 'ferry'),
    carriers = world.things.filter((m) => m.type === 'ferry' || m.type === 'belt'),
    cellsOf = ({ p, s }) => lib.list[s].cells.map(([x, y]) => [(p % W) + x, Math.floor(p / W) + y]);
  assert.deepEqual(run.world, { kind: world.kind, seed: world.seed });
  let at = { p: world.start, s: lib.compact },
    tick = 0;
  const seen = { looks: 0, checks: 0, strict: 0, retreats: 0, crossings: 0, hit: null },
    /** Everything that was seen, cell by cell. @type {Map<number, Record>} */
    records = new Map(),
    /** Cells that have moved at any time. */
    restless = new Set(),
    trust = new Set(given),
    falls = [];
  let hit = null;

  /** Positions of all modules during a step, as a function of the part that is done. */
  function motion(step) {
    const from = cellsOf(step.from);
    if (step.kind === 'wait') return () => from;
    if (step.kind !== 'change') {
      const dx = (step.to.p % W) - (step.from.p % W),
        dy = Math.floor(step.to.p / W) - Math.floor(step.from.p / W);
      return (u) => from.map(([x, y]) => [x + u * dx, y + u * dy]);
    }
    // One module follows its track around the others.
    const edge = lib.list[step.from.s].edges[step.edge],
      px = step.from.p % W,
      py = Math.floor(step.from.p / W),
      // The engine counts 64 cells per row, and the track may leave the box on every side.
      place = (k) => {
        const x = ((((k + 32) % 64) + 64) % 64) - 32;
        return [px + x, py + (k - x) / 64];
      },
      track = [];
    for (const { from, to, via } of edge.trace) {
      if (!track.length) track.push(place(from));
      if (via !== null) track.push(place(via));
      track.push(place(to));
    }
    const rest = from.slice(),
      j = rest.findIndex(([x, y]) => x === track[0][0] && y === track[0][1]);
    assert(j >= 0, 'The moving module is part of the body');
    rest.splice(j, 1);
    const after = [...rest, track[track.length - 1]].map(String).sort();
    assert.deepEqual(
      after,
      cellsOf(step.to).map(String).sort(),
      'The change ends in the new shape',
    );
    for (let k = 1; k < track.length; k++) {
      const [ax, ay] = track[k - 1],
        [bx, by] = track[k];
      assert(Math.abs(ax - bx) + Math.abs(ay - by) === 1, 'One cell at a time');
      assert(!rest.some(([x, y]) => x === bx && y === by), 'A module runs into another');
      // It always holds on to the rest of the body, straight or across a corner.
      const holds = ([x, y]) =>
        rest.some(([u, v]) => Math.max(Math.abs(u - x), Math.abs(v - y)) === 1);
      assert(holds([ax, ay]) && holds([bx, by]), 'A module lets go');
    }
    return (u) => {
      const s = Math.min(pace(u) * (track.length - 1), track.length - 1 - 1e-9),
        k = Math.floor(s),
        [ax, ay] = track[k],
        [bx, by] = track[k + 1];
      return [...rest, [ax + (s - k) * (bx - ax), ay + (s - k) * (by - ay)]];
    };
  }
  /** Whether a square overlaps a rectangle of cells. */
  const over = ([x, y], r) =>
    Math.abs(x - r.x - (r.w - 1) / 2) < r.w / 2 + HALF &&
    Math.abs(y - r.y - (r.h - 1) / 2) < r.h / 2 + HALF;
  const within = ([x, y], r) =>
    x > r.x - 1e-6 && y > r.y - 1e-6 && x < r.x + r.w - 1 + 1e-6 && y < r.y + r.h - 1 + 1e-6;

  /** Everything that must hold at one moment of a step. */
  function moment(step, body, t, end) {
    for (const part of body) {
      const [x, y] = part;
      for (const [i, j] of covers(x, y)) {
        const g = ground[i + W * j];
        // The ground can carry a careless robot into a wall.
        if (step.kind === 'ride' && run.why === 'hit' && (g === WALL || g === POST)) hit ??= 'wall';
        else assert(g !== WALL && g !== POST, `In a wall at ${i},${j} at ${t}`);
        if (step.kind === 'change') assert(g !== HOLE, 'A change of shape over a hole');
      }
      hit ??= contact(world, x, y, t);
      for (const m of carriers) {
        const b = bed(m, t);
        if (!b.go || !over(part, b)) continue;
        const go = (m.way + (b.go < 0 ? 2 : 0)) % 4;
        if (step.kind !== 'ride' || step.way !== go) hit ??= m.type;
      }
      if (!dry(part, t)) hit ??= 'water';
    }
    if (run.people) guests(body, t, end);
  }
  /** Over water a module stands on one ferry, or between the shore and ferries at the pier. */
  function dry([x, y], t) {
    const wet = covers(x, y).filter(([i, j]) => water.has(i + W * j));
    if (!wet.length) return true;
    const beds = ferries.map((m) => bed(m, t));
    return (
      beds.some((b) => within([x, y], b)) ||
      wet.every((c) => beds.some((b) => !b.go && within(c, b)))
    );
  }
  /** Nobody is touched, and guests do not jump or run into each other. */
  function guests(body, t, end) {
    const k = Math.min(Math.floor(t), run.people.length - 1),
      u = end ? 1 : t - Math.floor(t),
      now = run.people[k].map(([x, y, dx, dy], i) => ({
        x: x + u * dx,
        y: y + u * dy,
        w: world.guests[i].w ?? 1,
        h: world.guests[i].h ?? 1,
      }));
    for (const g of now) {
      assert(!body.some((part) => over(part, g)), `Somebody is touched at ${t}`);
      for (let j = 0; j < g.h; j++)
        for (let i = 0; i < g.w; i++)
          for (const [a, b] of covers(g.x + i, g.y + j)) assert.equal(ground[a + W * b], FLOOR);
    }
    if (u === 0)
      for (let a = 0; a < now.length; a++)
        for (let b = a + 1; b < now.length; b++)
          assert(
            now[a].x >= now[b].x + now[b].w ||
              now[b].x >= now[a].x + now[a].w ||
              now[a].y >= now[b].y + now[b].h ||
              now[b].y >= now[a].y + now[a].h,
            'Two guests in one place',
          );
  }

  /** Check what was seen during a tick, and add it to what is known. */
  function look(t, body) {
    const people = run.people?.[t],
      tall = new Set();
    people?.forEach(([x, y], i) => {
      const g = world.guests[i];
      if (g.type !== 'walker')
        for (let j = 0; j < g.h; j++) for (let k = 0; k < g.w; k++) tall.add(x + k + W * (y + j));
    });
    const solid = (i, j) => ground[i + W * j] === WALL || tall.has(i + W * j);
    for (const entry of run.log[t]) {
      const c = entry >> 4,
        symbol = entry & 15,
        x = c % W,
        y = Math.floor(c / W);
      seen.looks++;
      assert(
        body.some(
          ([u, v]) =>
            Math.hypot(x - u, y - v) <= o.sight + 0.5 && !blocked(solid, u, v, x, y, 0.03),
        ),
        `Cell ${x},${y} cannot be in view at ${t}`,
      );
      truth(c, x, y, t, symbol);
      if (!records.has(c)) records.set(c, new Record(o.bound));
      records.get(c).add(t, symbol);
      if (symbol !== FREE) {
        trust.delete(c);
        restless.add(c);
      }
    }
  }
  /**
   * Whether a machine touches a cell at any moment of a tick, or at least comes close to it.
   * The planner leaves a little room around every machine. Each beat is worked out once.
   */
  const machines = world.things
    .filter((m) => !carriers.includes(m))
    .map((m) => ({
      m: { ...m, slip: undefined },
      slip: m.slip,
      period: round(m),
      known: new Map(),
    }));
  function threat(c, x, y, t) {
    let most = 0;
    for (const { m, slip, period, known } of machines) {
      const k = (t + (slip && t >= slip.at ? slip.by : 0)) % period,
        tag = c + W * H * k;
      if (!known.has(tag)) {
        const moments = Array.from({ length: 24 }, (_, j) => k + (j + 0.5) / 24);
        known.set(
          tag,
          moments.some((u) => meets(world, m, x, y, u))
            ? 2
            : +moments.some((u) => meets(world, m, x, y, u, 0.3)),
        );
      }
      most = Math.max(most, known.get(tag));
    }
    return most;
  }
  /** Compare one symbol with the things themselves. */
  function truth(c, x, y, t, symbol) {
    const where = `${x},${y} at ${t}`;
    assert(ground[c] !== WALL && ground[c] !== POST, 'A look at a wall tells nothing: ' + where);
    let real = water.has(c) ? STOP : FREE;
    for (const m of ferries) {
      const b = bed(m, t);
      if (b.go && within([x, y], bed(m, t + 1 - 1e-9)) && !within([x, y], b))
        real = COME + ((m.way + (b.go < 0 ? 2 : 0)) % 4);
    }
    for (const m of carriers) {
      const b = bed(m, t);
      if (within([x, y], b)) real = b.go ? RIDE + ((m.way + (b.go < 0 ? 2 : 0)) % 4) : FREE;
    }
    const danger = threat(c, x, y, t);
    if (danger === 2) assert.equal(symbol, STOP, 'Something hits ' + where);
    else if (danger === 1 && symbol === STOP) seen.strict++;
    else assert.equal(symbol, real, 'A false look at ' + where);
    seen.checks++;
  }

  /**
   * What the robot could be sure of at the present tick about another one, or -1. The memory
   * has no looks yet from the present tick itself.
   */
  function sure(c, k) {
    if (trust.has(c)) return FREE;
    const record = records.get(c);
    if (!record) return -1;
    if (record.trusted(watch)) {
      trust.add(c);
      return FREE;
    }
    // Somebody may block the way back over ground that has only been quiet so far.
    if (run.people && record.quiet) return -1;
    if (o.mind === 'avoid' && restless.has(c)) return -1;
    return record.tell(k, watch);
  }
  /** Cells that a step needs, and what each of them may do meanwhile. */
  function needed(step) {
    const cells = new Map(),
      add = (list, symbols) => {
        for (const [x, y] of list) if (!cells.has(x + W * y)) cells.set(x + W * y, symbols);
      };
    if (step.kind === 'ride') {
      add(cellsOf(step.from), [RIDE + step.way]);
      add(cellsOf(step.to), [FREE, RIDE + step.way, COME + step.way]);
      return cells;
    }
    add([...cellsOf(step.from), ...cellsOf(step.to)], [FREE]);
    if (step.kind === 'change') {
      const [px, py] = [step.from.p % W, Math.floor(step.from.p / W)];
      add(
        lib.list[step.from.s].edges[step.edge].sweep.map(([x, y]) => [px + x, py + y]),
        [FREE],
      );
    }
    return cells;
  }
  const isHole = (x, y) => ground[x + W * y] === HOLE;
  /** Whether a step is certain, and ends where the ground carries the whole body. */
  function works(step, t) {
    for (const [c, symbols] of needed(step)) {
      if (ground[c] === WALL || ground[c] === POST) return false;
      if (step.kind === 'change' && ground[c] === HOLE) return false;
      for (let u = 0; u < step.d; u++) if (!symbols.includes(sure(c, t + u))) return false;
    }
    return !holes || firm(cellsOf(step.to), isHole);
  }
  const holes = ground.some((g) => g === HOLE || g === CRACKED);
  /** A place where the body can stay for good: every cell is proven. */
  const safe = (state) =>
    cellsOf(state).every(([x, y]) => (sure(x + W * y, 0), trust.has(x + W * y)));
  /**
   * Search for a certain way from a dangerous place to one that is safe for good. What was
   * certain once stays certain. So as long as the robot follows the last way that was found,
   * there is no need for a new search.
   */
  let escape = [];
  function wayBack(state, t) {
    const [step] = escape;
    if (step && step.t === t && step.from.p === state.p && step.from.s === state.s) return true;
    escape = [];
    const FAR = 420,
      tag = (s) => s.p + W * H * s.s,
      came = new Map(),
      waves = [new Map([[tag(state), state]])];
    for (let k = 0; k <= FAR && k < waves.length; k++) {
      for (const from of waves[k]?.values() ?? []) {
        if (safe(from)) {
          for (let at = from, u = k; u > 0; ) {
            const step = came.get(tag(at) + W * H * lib.list.length * u);
            escape.unshift(step);
            at = step.from;
            u -= step.d;
          }
          return true;
        }
        const moves = [{ kind: 'wait', to: from, d: 1 }];
        for (const [way, [dx, dy]] of ways.entries())
          for (const kind of ['drive', 'ride'])
            moves.push({ kind, way, to: { p: from.p + dx + W * dy, s: from.s }, d: 1 });
        if (!o.rigid)
          for (const [edge, e] of lib.list[from.s].edges.entries())
            moves.push({ kind: 'change', edge, to: { p: from.p, s: e.to }, d: e.ticks });
        for (const move of moves) {
          const then = (waves[k + move.d] ??= new Map()),
            step = { ...move, from, t: t + k };
          if (then.has(tag(move.to)) || !works(step, t + k)) continue;
          then.set(tag(move.to), move.to);
          came.set(tag(move.to) + W * H * lib.list.length * (k + move.d), step);
        }
      }
      // Whatever is left has to come from this wave or an earlier one.
      while (waves.length && !waves[waves.length - 1]?.size) waves.pop();
    }
    return false;
  }
  /** The robot has to be in a safe place, or know a certain way to one. */
  function covered(state, t) {
    const calm = safe(state);
    if (!calm) {
      assert(wayBack(state, t), `No certain way back at ${t}`);
      seen.retreats++;
    }
    return calm;
  }

  for (const step of run.steps) {
    assert.equal(step.t, tick, 'Steps follow each other');
    assert.deepEqual(step.from, at);
    const dx = (step.to.p % W) - (step.from.p % W),
      dy = Math.floor(step.to.p / W) - Math.floor(step.from.p / W);
    if (step.kind === 'wait') assert(step.from.p === step.to.p && step.d === 1);
    else if (step.kind === 'change') {
      const edge = lib.list[step.from.s].edges[step.edge];
      assert(!o.rigid && step.from.p === step.to.p && edge.to === step.to.s);
      const work = 35 * edge.steps + 15 * (edge.links[0] + edge.links[1]);
      assert(step.d * 100 >= work && (step.d - 1) * 100 < work, 'A change takes its time');
    } else {
      assert(step.from.s === step.to.s && step.d === 1 && Math.abs(dx) + Math.abs(dy) === 1);
      if (step.kind === 'ride') {
        assert.deepEqual([dx, dy], ways[step.way]);
        const moving = carriers.map((m) => ({ m, ...bed(m, tick) })).filter((b) => b.go),
          carried = cellsOf(step.from).every((c) =>
            moving.some((b) => within(c, b) && (b.m.way + (b.go < 0 ? 2 : 0)) % 4 === step.way),
          );
        // After a slip of its clock the ground may not move when the robot counts on it.
        if (!carried && run.why === 'hit' && step === run.steps[run.steps.length - 1]) hit = 'ride';
        else assert(carried, 'Nothing carries this module');
      }
    }
    // Everything that the robot is about to use has to be certain by now.
    if (careful) {
      for (const [c, symbols] of needed(step))
        for (let u = 0; u < step.d; u++)
          assert(
            symbols.includes(sure(c, tick + u)),
            `Cell ${c % W},${Math.floor(c / W)} is not certain at ${tick + u}`,
          );
      if (covered(step.from, tick) && !safe(step.to)) seen.crossings++;
      if (escape[0]?.t === tick) {
        const { to, kind } = escape[0];
        if (to.p === step.to.p && to.s === step.to.s && kind === step.kind) escape.shift();
        else escape = [];
      }
    }
    const body = motion(step);
    for (let u = 0; u < step.d; u++) {
      if (hit) break;
      // Whoever is hit sees nothing more.
      if (run.why === 'hit' && tick + u === run.log.length) {
        for (let k = 0; k < 4 * samples; k++)
          moment(step, body((u + k / 4 / samples) / step.d), tick + u + k / 4 / samples, false);
        break;
      }
      look(tick + u, cellsOf(step.from));
      for (let k = 0; k <= samples; k++) {
        // The very last moment of a tick already belongs to the next one.
        const part = Math.min(k / samples, 1 - 1e-7);
        moment(
          step,
          body((u + (k === samples ? 1 : part)) / step.d),
          tick + u + part,
          k === samples,
        );
      }
      if (run.people && u + 1 < step.d + 1 && run.people[tick + u + 1])
        run.people[tick + u].forEach(([x, y, a, b], i) => {
          assert(Math.abs(a) + Math.abs(b) <= 1);
          assert.deepEqual(
            run.people[tick + u + 1][i].slice(0, 2),
            [x + a, y + b],
            'A guest jumps',
          );
        });
    }
    tick += step.d;
    at = step.to;
    if (hit) break;
    const cells = cellsOf(at);
    assert(firm(cells, isHole), `Tips over at ${tick}`);
    // Cracked plates fall as soon as no module is on them any more.
    for (const c of needed(step).keys())
      if (ground[c] === CRACKED && !cells.some(([x, y]) => x + W * y === c)) {
        ground[c] = HOLE;
        falls.push([c, tick]);
      }
  }
  if (run.why === 'hit') {
    // The planner counts a cell as hit a little earlier than the bare geometry does.
    seen.hit = hit;
    return seen;
  }
  assert.equal(hit, null, `Hit by the ${hit} before ${tick}`);
  assert.equal(run.ticks, tick);
  assert.deepEqual(
    run.falls.map(String).sort(),
    falls.map(String).sort(),
    'The same plates have fallen',
  );
  assert.equal(run.ok, run.why === 'reached');
  // The rule holds at the end, too, wherever the trip ends.
  if (careful) covered(at, tick);
  if (run.ok) assert.deepEqual(at, { p: world.goal, s: lib.compact });
  return seen;
}
module.exports = { audit, certain, trusted, fits, contact, firm };
