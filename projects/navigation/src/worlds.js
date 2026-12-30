/* Worlds that nobody drew a map of.
 *
 * A world is plain data: the ground, things that keep a rhythm, and guests that
 * move as they like but never bump into anyone. Time runs in ticks. The robot
 * drives one cell per tick. symbols() tells what a cell does during a tick. */
'use strict';
const W = 46,
  H = 23,
  // The rooms at both ends and the field between them.
  LEFT = 9,
  RIGHT = 36,
  MID = 11;
const FLOOR = 0,
  WALL = 1,
  HOLE = 2,
  CRACKED = 3,
  /** Blocks the way but not the view. */
  POST = 4;
/**
 * What a cell does during one tick. RIDE plus a way: the ground carries its load one cell
 * that way. COME plus a way: a raft moves that way and comes over this cell. Nobody can
 * stand there, but whoever rides on the raft arrives with it.
 */
const FREE = 0,
  STOP = 1,
  RIDE = 2,
  COME = 6;
const ways = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
const kinds = {
  hammers: 'Swinging hammers',
  presses: 'Stamping presses',
  carousel: 'Revolving doors',
  tide: 'Rising tide',
  ferries: 'Ferries',
  lighthouse: 'Lighthouse',
  belts: 'Stop-and-go belts',
  crumble: 'Crumbling floor',
  crevasses: 'Crevasses',
  crowd: 'Crowd',
  maze: 'Shifting walls',
  keeper: 'Goalkeeper',
  medley: 'All in a row',
};
const TAU = 2 * Math.PI;

function rng(seed) {
  let a = Math.imul(seed + 1, 0x9e3779b1) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Shapes of things, seen from above */
/** By how many ticks the clock of a thing is ahead. A slip moves its hand all of a sudden. */
const ahead = (m, t) => m.phase + (m.slip && t >= m.slip.at ? m.slip.by : 0);
const clock = (m, t) => t + ahead(m, t);
/** Position of a hammer, straight from its pendulum. */
const swing = (m, t) => m.y + m.swing * Math.sin((TAU * clock(m, t)) / m.period);
/** How high the water stands, between 0 and 1. */
const level = (m, t) => (1 - Math.cos((TAU * clock(m, t)) / m.period)) / 2;
/** Angle of an arm or a beam. */
const heading = (m, t) => (TAU * clock(m, t)) / m.turn;
/** Beat of a thing that moves in whole ticks. */
const beat = (m, t) => (((Math.floor(t) + ahead(m, t)) % m.period) + m.period) % m.period;
/** Whether a press is down at a moment. */
const down = (m, t) => m.beat[beat(m, t)] === 1;
/**
 * How far a ferry or a belt has moved after t ticks, and its way during this tick.
 * @returns {[number, number]} cells along the track, and -1, 0 or 1
 */
function travel(m, t) {
  const at = beat(m, t);
  let cells = 0;
  for (let k = 0; k < at; k++) cells += m.plan[k];
  return [cells + m.plan[at] * (t - Math.floor(t)), m.plan[at]];
}

/** Distance between the square of a cell and a point. */
function gap(x, y, px, py) {
  return Math.hypot(Math.max(Math.abs(px - x) - 0.5, 0), Math.max(Math.abs(py - y) - 0.5, 0));
}
/** Distance between the square of a cell and a segment. */
function gapSegment(x, y, ax, ay, bx, by) {
  const dx = bx - ax,
    dy = by - ay;
  // Clip the segment to the square. A part that survives touches it.
  let lo = 0,
    hi = 1;
  for (const [p, d, c] of [
    [ax, dx, x],
    [ay, dy, y],
  ]) {
    if (Math.abs(d) < 1e-12) {
      if (Math.abs(p - c) > 0.5) hi = -1;
      continue;
    }
    const u = (c - 0.5 - p) / d,
      v = (c + 0.5 - p) / d;
    lo = Math.max(lo, Math.min(u, v));
    hi = Math.min(hi, Math.max(u, v));
  }
  if (lo <= hi) return 0;
  const long = dx * dx + dy * dy || 1;
  let best = Math.min(gap(x, y, ax, ay), gap(x, y, bx, by));
  for (const i of [-0.5, 0.5])
    for (const j of [-0.5, 0.5]) {
      const u = Math.max(0, Math.min(1, ((x + i - ax) * dx + (y + j - ay) * dy) / long));
      best = Math.min(best, Math.hypot(ax + u * dx - x - i, ay + u * dy - y - j));
    }
  return best;
}
/** Whether the straight line from the lamp to a point is free. */
function clearLine(ground, x0, y0, x1, y1, shrink = 0) {
  const dx = x1 - x0,
    dy = y1 - y0,
    n = Math.ceil(Math.hypot(dx, dy) * 2) + 1;
  const tried = new Set();
  for (let k = 0; k <= n; k++) {
    const cx = Math.round(x0 + (dx * k) / n),
      cy = Math.round(y0 + (dy * k) / n);
    for (let j = cy - 1; j <= cy + 1; j++)
      for (let i = cx - 1; i <= cx + 1; i++) {
        const c = i + W * j;
        if (tried.has(c) || i < 0 || j < 0 || i >= W || j >= H) continue;
        tried.add(c);
        if (ground[c] !== WALL) continue;
        const r = 0.5 - shrink;
        let lo = 0,
          hi = 1;
        for (const [p, d, m] of [
          [x0, dx, i],
          [y0, dy, j],
        ]) {
          if (Math.abs(d) < 1e-12) {
            if (Math.abs(p - m) >= r) hi = -1;
            continue;
          }
          const u = (m - r - p) / d,
            v = (m + r - p) / d;
          lo = Math.max(lo, Math.min(u, v));
          hi = Math.min(hi, Math.max(u, v));
        }
        if (hi - lo > 1e-9) return false;
      }
  }
  return true;
}
const wrap = (a) => a - TAU * Math.round(a / TAU);
/** Whether the lamp shines on a point, with some slack in the angle and at the edge of shadows. */
function lit(world, m, x, y, t, slack = 0, shrink = 0) {
  const dx = x - m.x,
    dy = y - m.y,
    far = Math.hypot(dx, dy);
  if (far > m.reach + slack || far < 1e-9) return false;
  const off = Math.abs(wrap(Math.atan2(dy, dx) - heading(m, t)));
  return off <= m.wide / 2 + slack / far && clearLine(world.ground, m.x, m.y, x, y, shrink);
}

/* What the things do to the cells */
const STEPS = 16;
/** Cells that a thing touches at any moment of a tick, never one too few. */
function touched(world, m, tick) {
  const cells = new Set(),
    add = (x, y) => {
      if (x >= 0 && y >= 0 && x < W && y < H) cells.add(x + W * y);
    };
  if (m.type === 'press') {
    if (down(m, tick))
      for (let j = 0; j < m.h; j++) for (let i = 0; i < m.w; i++) add(m.x + i, m.y + j);
    return cells;
  }
  for (let k = 0; k < STEPS; k++) {
    const t = tick + (k + 0.5) / STEPS;
    if (m.type === 'hammer') {
      // Between two samples the head moves at most this far.
      const slack = (TAU * m.swing) / m.period / STEPS / 2 + 1e-6,
        at = swing(m, t),
        r = Math.ceil(m.r + slack);
      for (let y = Math.floor(at - r); y <= Math.ceil(at + r); y++)
        for (let x = Math.floor(m.x - r); x <= Math.ceil(m.x + r); x++)
          if (gap(x, y, m.x, at) < m.r + slack) add(x, y);
    } else if (m.type === 'arm') {
      const slack = (TAU * m.long) / Math.abs(m.turn) / STEPS / 2 + 1e-6,
        far = m.long + m.r + slack;
      for (let a = 0; a < m.arms; a++) {
        const angle = heading(m, t) + (TAU * a) / m.arms,
          bx = m.x + m.long * Math.cos(angle),
          by = m.y + m.long * Math.sin(angle);
        for (let y = Math.floor(m.y - far); y <= Math.ceil(m.y + far); y++)
          for (let x = Math.floor(m.x - far); x <= Math.ceil(m.x + far); x++)
            if (gapSegment(x, y, m.x, m.y, bx, by) < m.r + slack) add(x, y);
      }
    } else if (m.type === 'tide') {
      const top = level(m, t) + Math.PI / m.period / STEPS / 2 + 1e-6;
      for (let c = 0; c < W * H; c++)
        if (world.ground[c] === FLOOR && world.height[c] < top) cells.add(c);
    } else if (m.type === 'lamp') {
      const slack = (TAU * m.reach) / Math.abs(m.turn) / STEPS / 2 + 0.13,
        far = m.reach + slack;
      for (let y = Math.floor(m.y - far); y <= Math.ceil(m.y + far); y++)
        for (let x = Math.floor(m.x - far); x <= Math.ceil(m.x + far); x++) {
          const c = x + W * y;
          if (x < 0 || y < 0 || x >= W || y >= H || cells.has(c) || world.ground[c] === WALL)
            continue;
          find: for (let j = -2; j <= 2; j++)
            for (let i = -2; i <= 2; i++)
              if (lit(world, m, x + i / 4, y + j / 4, t, slack, 0.02)) {
                cells.add(c);
                break find;
              }
        }
    }
  }
  return cells;
}
/** Smallest rhythm of a thing in ticks. */
const rhythm = (m) =>
  m.type === 'arm' ? Math.abs(m.turn) / m.arms : (m.period ?? Math.abs(m.turn));

/**
 * The timetable of a world. The robot never sees it, it only gets single symbols
 * of cells in view.
 */
function timetable(world) {
  const base = new Uint8Array(W * H);
  for (let c = 0; c < W * H; c++)
    base[c] = world.ground[c] === WALL || world.ground[c] === POST ? STOP : FREE;
  for (const c of world.water ?? []) base[c] = STOP;
  const tables = world.things.map((thing) => {
    // One round of its clock is enough. A slip only moves the hand.
    const m = { ...thing, slip: undefined },
      period = rhythm(m);
    if (m.type === 'ferry' || m.type === 'belt')
      return {
        thing,
        period,
        rows: Array.from({ length: period }, (_, k) => {
          const [cells, way] = travel(m, k),
            at = m.type === 'ferry' ? cells : 0,
            go = (m.way + (way < 0 ? 2 : 0)) % 4,
            out = [],
            front = [];
          for (let j = 0; j < m.h; j++)
            for (let i = 0; i < m.w; i++) {
              const x = m.x + i + at * ways[m.way][0],
                y = m.y + j + at * ways[m.way][1];
              out.push(x + W * y);
              if (way && m.type === 'ferry') front.push([x + ways[go][0], y + ways[go][1]]);
            }
          return {
            cells: out,
            symbol: way ? RIDE + go : FREE,
            /** Cells that a raft comes over in this tick. It cannot come over a wall. */
            front: front
              .filter(([x, y]) => x >= 0 && y >= 0 && x < W && y < H)
              .map(([x, y]) => x + W * y)
              .filter((c) => !out.includes(c) && ![WALL, POST].includes(world.ground[c])),
            come: COME + go,
          };
        }),
      };
    return {
      thing,
      period,
      rows: Array.from({ length: period }, (_, k) => ({
        cells: [...touched(world, m, k)],
        symbol: STOP,
      })),
    };
  });
  const memo = new Map();
  return {
    /** What every cell does during a tick. */
    symbols(tick) {
      let out = memo.get(tick);
      if (out) return out;
      out = base.slice();
      const rows = tables.map(({ thing: { type, slip }, period, rows }) => ({
        ...rows[(tick + (slip && tick >= slip.at ? slip.by : 0)) % period],
        carries: type === 'ferry' || type === 'belt',
      }));
      // Whatever hits a cell counts more than what carries it, and a raft that is there
      // counts more than one that comes.
      for (const { front, come } of rows) for (const c of front ?? []) out[c] = come;
      for (const { cells, symbol, carries } of rows)
        if (carries) for (const c of cells) out[c] = symbol;
      for (const { cells, carries } of rows)
        if (!carries) for (const c of cells) if (world.ground[c] !== WALL) out[c] = STOP;
      if (memo.size > 400) memo.clear();
      memo.set(tick, out);
      return out;
    },
    periods: tables.map((x) => x.period),
  };
}

/* Guests: they see the cells that the robot claims and stay out of them */
function hosts(world) {
  const random = rng(world.seed * 31 + 7),
    pick = (a, b) => a + Math.floor(random() * (b - a + 1));
  const list = world.guests.map((g, i) => ({
    ...g,
    i,
    dx: 0,
    dy: 0,
    rest: g.type === 'panel' ? pick(4, 30) : 0,
    aim: g.type === 'panel' ? 1 : 0,
    slow: 0,
    /** For how long its way has been blocked. */
    stuck: 0,
  }));
  const cellsOf = (g, dx = 0, dy = 0) => {
    const out = [];
    for (let j = 0; j < (g.h ?? 1); j++)
      for (let i = 0; i < (g.w ?? 1); i++) out.push(g.x + dx + i + W * (g.y + dy + j));
    return out;
  };
  return {
    list,
    /** Cells that are taken right now, with the guest that stands there. */
    taken() {
      const map = new Map();
      for (const g of list) for (const c of cellsOf(g)) map.set(c, g);
      return map;
    },
    /**
     * Everyone chooses a move for this tick, one after the other.
     * @param {Set<number>} claimed cells that the robot uses during the tick
     * @param {number} robot row of the robot's middle
     */
    choose(claimed, robot) {
      const map = this.taken();
      for (const g of list) {
        g.dx = g.dy = 0;
        if (g.type === 'walker') {
          // Mostly straight on, sometimes a turn, sometimes a pause.
          const wish = random() < g.turn ? pick(0, 3) : g.way;
          if (random() < g.pause) continue;
          for (const way of [wish, (wish + (random() < 0.5 ? 1 : 3)) % 4]) {
            const [dx, dy] = ways[way],
              c = g.x + dx + W * (g.y + dy);
            if (world.ground[c] !== FLOOR || claimed.has(c) || map.has(c)) continue;
            if (g.x + dx < LEFT || g.x + dx > RIGHT) continue;
            g.way = way;
            g.dx = dx;
            g.dy = dy;
            map.set(c, g);
            break;
          }
          continue;
        }
        let want = 0;
        if (g.type === 'panel') {
          if (g.rest > 0) {
            g.rest--;
            continue;
          }
          want = Math.sign(g.stops[g.aim] - g.y);
          if (!want) {
            g.aim = 1 - g.aim;
            g.rest = pick(g.least, g.most);
            continue;
          }
        } else {
          if (++g.slow < g.every) continue;
          want = Math.sign(Math.round(robot - (g.h - 1) / 2) - g.y);
          if (g.rest > 0) {
            g.rest--;
            want = -want;
          }
          if (g.y + want < g.stops[0] || g.y + want > g.stops[1]) want = 0;
          if (!want) continue;
        }
        const next = cellsOf(g, 0, want);
        if (next.some((c) => claimed.has(c) || (map.get(c) ?? g) !== g)) {
          // Like the door of a lift, it turns round if something stays in its way.
          if (++g.stuck > 10) {
            g.stuck = 0;
            if (g.type === 'panel') g.aim = 1 - g.aim;
            else g.rest = 5;
          }
          continue;
        }
        g.slow = g.stuck = 0;
        g.dy = want;
        for (const c of next) map.set(c, g);
      }
    },
    /** Finish the moves of this tick. */
    move() {
      for (const g of list) {
        g.x += g.dx;
        g.y += g.dy;
        g.dx = g.dy = 0;
      }
    },
  };
}

/* The thirteen worlds */
/**
 * @param {string} kind
 * @param {number} [seed]
 * @param {number} [n] number of modules that ferries have to carry
 * @param {Record<string, any>} [options]
 */
function create(kind, seed = 0, n = 8, options = {}) {
  if (!Object.hasOwn(kinds, kind)) throw Error('Unknown world');
  if (!Number.isSafeInteger(seed) || seed < 0) throw Error('Expected a nonnegative integer seed.');
  const random = rng(seed * 101 + Object.keys(kinds).indexOf(kind) * 7919),
    pick = (a, b) => a + Math.floor(random() * (b - a + 1)),
    chance = (p) => random() < p,
    ground = new Uint8Array(W * H).fill(WALL),
    things = [],
    guests = [],
    I = (x, y) => x + W * y;
  const fill = (x0, y0, x1, y1, what) => {
    for (let y = Math.max(1, y0); y <= Math.min(H - 2, y1); y++)
      for (let x = Math.max(1, x0); x <= Math.min(W - 2, x1); x++) ground[I(x, y)] = what;
  };
  fill(1, MID - 4, LEFT - 1, MID + 4, FLOOR);
  fill(RIGHT + 1, MID - 4, W - 2, MID + 4, FLOOR);
  const given = [];
  for (let c = 0; c < W * H; c++) if (c % W < LEFT && ground[c] === FLOOR) given.push(c);
  const world = {
    kind,
    seed,
    n,
    W,
    H,
    ground,
    things,
    guests,
    start: I(3, MID - 1),
    goal: I(40, MID - 1),
    /** The robot starts in a room that it knows to be safe. */
    given,
    height: null,
    water: null,
  };
  const longest = options.longest ?? 24,
    period = (a, b) => Math.min(longest, pick(a, b));
  /**
   * A plan of stops and goes, in ticks. If it takes longer than the longest rhythm that is
   * asked for, its stops get shorter, the longest one first.
   */
  const round = (parts) => {
    const long = () => parts.reduce((sum, [ticks]) => sum + ticks, 0);
    while (long() > longest) {
      const most = parts.reduce((a, b) => (!b[1] && b[0] > (a?.[0] ?? 1) ? b : a), null);
      if (!most) throw Error('Rafts and belts need a longer rhythm.');
      most[0]--;
    }
    return parts.flatMap(([ticks, go]) => new Array(ticks).fill(go));
  };

  /** A column of presses from wall to wall. */
  const presses = (x, w) => {
    for (let y = 3; y <= H - 4; ) {
      const h = Math.min(pick(3, 5), H - 3 - y),
        p = period(12, 22),
        beat = new Array(p).fill(0),
        hit = (at, long) => {
          for (let k = 0; k < long; k++) beat[(at + k) % p] = 1;
        };
      hit(0, pick(2, 3));
      if (chance(0.5) && p > 14) hit(pick(5, 6), 2);
      things.push({ type: 'press', x, y, w, h, period: p, beat, phase: pick(0, p - 1) });
      y += h + (chance(0.35) ? 1 : 0);
    }
  };
  /** A river with ferries that are just big enough for the robot. */
  const river = (x0, wide) => {
    world.water ??= [];
    for (let y = 3; y <= H - 4; y++) for (let x = x0; x < x0 + wide; x++) world.water.push(I(x, y));
    for (let y = 3 + pick(0, 2); ; ) {
      const w = pick(2, 3),
        h = Math.ceil(n / w),
        steps = wide - w;
      if (y + h > H - 3) break;
      const plan = round([
        [pick(4, 6), 0],
        [steps, 1],
        [pick(4, 6), 0],
        [steps, -1],
      ]);
      const phase = pick(0, plan.length - 1);
      things.push({ type: 'ferry', x: x0, y, w, h, way: 0, plan, period: plan.length, phase });
      y += h + pick(1, 3);
    }
  };
  /** A belt from wall to wall that starts and stops. */
  const belt = (x, w, y, h) => {
    const go = pick(3, 6),
      stop = pick(4, 6),
      back = chance(0.5),
      plan = round([
        [stop, 0],
        [go, 1],
        ...(back
          ? [
              [pick(2, 4), 0],
              [go, -1],
            ]
          : []),
      ]),
      way = chance(0.5) ? 1 : 3,
      phase = pick(0, plan.length - 1);
    things.push({ type: 'belt', x, y, w, h, way, plan, period: plan.length, phase });
  };

  if (kind === 'hammers') {
    fill(LEFT, MID - 3, RIGHT, MID + 3, FLOOR);
    for (let x = LEFT + pick(3, 5); x < RIGHT - 1; x += pick(5, 7)) {
      fill(x - 1, MID - 7, x + 1, MID + 7, FLOOR);
      const p = period(15, 24);
      things.push({
        type: 'hammer',
        x,
        y: MID,
        swing: 5.7,
        r: 1.1,
        period: p,
        phase: random() * p,
      });
    }
  } else if (kind === 'presses') {
    fill(LEFT, 3, RIGHT, H - 4, FLOOR);
    for (let x = LEFT + 2; x + 3 <= RIGHT - 1; ) {
      const w = pick(3, 4);
      presses(x, w);
      x += w + pick(1, 2);
    }
  } else if (kind === 'carousel') {
    const centers = [15, 31];
    // The walls around a revolving door are glass, unless the option says otherwise.
    if (options.glass !== false)
      for (const cx of centers)
        for (let y = 1; y < H - 1; y++)
          for (let x = LEFT; x <= RIGHT; x++)
            if (Math.hypot(x - cx, y - MID) < 9.3) ground[I(x, y)] = POST;
    for (const cx of centers) {
      for (let y = MID - 6; y <= MID + 6; y++)
        for (let x = cx - 6; x <= cx + 6; x++)
          if (Math.hypot(x - cx, y - MID) < 5.75) ground[I(x, y)] = FLOOR;
      // Two bays that no arm can reach.
      fill(cx - 2, MID - 8, cx + 2, MID - 6, FLOOR);
      fill(cx - 2, MID + 6, cx + 2, MID + 8, FLOOR);
      const arms = pick(1, 3),
        p = period(arms === 3 ? 16 : 18, 24);
      things.push({
        type: 'arm',
        x: cx,
        y: MID,
        long: 5,
        r: 0.3,
        arms,
        turn: (chance(0.5) ? 1 : -1) * arms * p,
        phase: random() * p,
      });
    }
    for (const x of [LEFT, 21, 25]) fill(x, MID - 1, x, MID + 1, FLOOR);
    fill(22, MID - 4, 24, MID + 4, FLOOR);
  } else if (kind === 'tide') {
    fill(LEFT, 2, RIGHT, H - 3, FLOOR);
    const height = new Float32Array(W * H).fill(2),
      knots = Array.from({ length: 80 }, random),
      noise = (x, y) => {
        const u = x / 4.5,
          v = y / 4.5,
          i = Math.floor(u),
          j = Math.floor(v),
          s = (q) => q * q * (3 - 2 * q),
          a = s(u - i),
          b = s(v - j),
          k = (p, q) => knots[(p * 7 + q * 13) % 80];
        return (
          (1 - b) * ((1 - a) * k(i, j) + a * k(i + 1, j)) +
          b * ((1 - a) * k(i, j + 1) + a * k(i + 1, j + 1))
        );
      };
    for (let y = 2; y <= H - 3; y++)
      for (let x = LEFT; x <= RIGHT; x++) height[I(x, y)] = 0.35 + 0.5 * noise(x, y);
    // Rocks that stay dry. The body has to fit onto them.
    const rock = (x, y) => {
      const [w, h] = [
        [3, 3],
        [2, 4],
        [4, 2],
        [2, 5],
        [5, 2],
        [3, 4],
      ][pick(0, 5)];
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++)
          if (y + j < H - 2 && x + i < RIGHT) height[I(x + i, y + j)] = 1.15;
    };
    // One row of stepping stones, and some more that may lead nowhere.
    for (let x = LEFT + 3, y = MID - 1; x < RIGHT - 2; x += pick(5, 6)) {
      rock(x, y);
      y = Math.max(3, Math.min(H - 7, y + pick(-3, 3)));
    }
    for (let k = 0; k < 6; k++) rock(pick(LEFT + 2, RIGHT - 5), pick(3, H - 6));
    for (let y = MID - 4; y <= MID + 4; y++) height[I(LEFT, y)] = height[I(RIGHT, y)] = 1.15;
    world.height = height;
    const p = period(18, 24);
    things.push({ type: 'tide', period: p, phase: random() * p });
  } else if (kind === 'ferries') {
    fill(LEFT, 3, RIGHT, H - 4, FLOOR);
    // The robot has to see the far bank from the near one.
    const wide = options.river ?? 6;
    for (const x0 of options.banks ?? (wide > 6 ? [12, 25] : [12, 21, 30])) river(x0, wide);
  } else if (kind === 'lighthouse') {
    fill(LEFT, 2, RIGHT, H - 3, FLOOR);
    const cx = 22,
      cy = MID + pick(-3, 3);
    const p = period(20, 24);
    things.push({
      type: 'lamp',
      x: cx,
      y: cy,
      reach: 10.2,
      wide: 0.42,
      turn: (chance(0.5) ? 1 : -1) * p,
      phase: random() * p,
    });
    const free = (x0, y0, x1, y1) => {
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) if (ground[I(x, y)] !== FLOOR) return false;
      return true;
    };
    for (let k = 0, tries = 0; k < 18 && tries < 600; tries++) {
      const [w, h] = [
          [2, 4],
          [4, 2],
          [3, 3],
          [1, 5],
          [5, 1],
          [3, 2],
        ][pick(0, 5)],
        x = pick(LEFT + 2, RIGHT - w - 1),
        y = pick(3, H - 4 - h),
        far = Math.hypot(x + (w - 1) / 2 - cx, y + (h - 1) / 2 - cy);
      if (far < 3.4 || !free(x - 2, Math.max(2, y - 2), x + w + 1, Math.min(H - 3, y + h + 1)))
        continue;
      fill(x, y, x + w - 1, y + h - 1, WALL);
      k++;
    }
    ground[I(cx, cy)] = POST;
  } else if (kind === 'belts') {
    fill(LEFT, 2, RIGHT, H - 3, FLOOR);
    for (let x = LEFT + 2; x + 3 < RIGHT; ) {
      const w = pick(3, 5);
      if (x + w >= RIGHT) break;
      belt(x, w, 2, H - 4);
      x += w + pick(1, 3);
    }
  } else if (kind === 'crumble') {
    fill(LEFT, 2, RIGHT, H - 3, HOLE);
    fill(LEFT, 2, LEFT + 2, H - 3, FLOOR);
    fill(RIGHT - 2, 2, RIGHT, H - 3, FLOOR);
    // Islands of solid ground, joined by plates that drop behind the robot.
    const rows = [3, 9, 15],
      isle = [15, 22, 28].map((x) => rows.map((y) => ({ x: x - pick(0, 1), y: y + pick(0, 1) })));
    for (const { x, y } of isle.flat()) fill(x, y, x + 3, y + 3, FLOOR);
    const plate = (i, j) => {
      if (ground[I(i, j)] === HOLE) ground[I(i, j)] = CRACKED;
    };
    /** Plates between two islands, or between an island and the shore. */
    const plank = (a, b) => {
      const w = pick(2, 3);
      if (!a || !b || a.x !== b.x) {
        const y = Math.max(a?.y ?? 0, b?.y ?? 0) + pick(0, 1);
        for (let i = a ? a.x + 4 : LEFT + 3; i < (b ? b.x : RIGHT - 2); i++)
          for (let j = y; j < y + w; j++) plate(i, j);
      } else {
        const x = a.x + pick(0, 1);
        for (let j = Math.min(a.y, b.y) + 4; j < Math.max(a.y, b.y); j++)
          for (let i = x; i < x + w; i++) plate(i, j);
      }
    };
    // One way through for sure, then some more plates that may lead nowhere.
    let row = pick(0, 2);
    plank(null, isle[0][row]);
    for (let k = 0; k < 3; k++) {
      if (chance(0.7)) {
        const next = row === 1 ? pick(0, 1) * 2 : 1;
        plank(isle[k][row], { x: isle[k][row].x, y: isle[k][next].y });
        row = next;
      }
      plank(isle[k][row], isle[k + 1]?.[row]);
    }
    for (let k = 0; k <= 3; k++)
      for (let r = 0; r < 3; r++) if (chance(0.35)) plank(isle[k - 1]?.[r], isle[k]?.[r]);
  } else if (kind === 'crevasses') {
    fill(LEFT, 2, RIGHT, H - 3, FLOOR);
    for (let x = LEFT + pick(3, 4); x < RIGHT - 4; x += pick(6, 8)) {
      let at = x,
        wide = pick(1, 3);
      for (let y = 2; y <= H - 3; y++) {
        if (chance(0.3)) at += pick(-1, 1);
        if (chance(0.25)) wide = Math.max(1, Math.min(4, wide + (chance(0.5) ? 1 : -1)));
        at = Math.max(x - 1, Math.min(x + 1, at));
        for (let i = 0; i < wide; i++) ground[I(at + i, y)] = HOLE;
      }
    }
  } else if (kind === 'crowd') {
    fill(LEFT, 2, RIGHT, H - 3, FLOOR);
    for (let k = 0; k < 9; k++) {
      const x = pick(LEFT + 2, RIGHT - 3),
        y = pick(3, H - 5);
      fill(x, y, x + pick(0, 1), y + pick(0, 1), WALL);
    }
    const count = Math.round((options.density ?? 0.08) * 28 * 19),
      used = new Set();
    for (let tries = 0; guests.length < count && tries < 9999; tries++) {
      const x = pick(LEFT, RIGHT),
        y = pick(2, H - 3);
      if (ground[I(x, y)] !== FLOOR || used.has(I(x, y))) continue;
      used.add(I(x, y));
      guests.push({ type: 'walker', x, y, way: pick(0, 3), turn: 0.12, pause: 0.15 });
    }
  } else if (kind === 'maze') {
    fill(LEFT, 2, RIGHT, H - 3, FLOOR);
    for (let x = LEFT + 4; x < RIGHT - 2; x += 6) {
      fill(x, 2, x, H - 3, WALL);
      const h = 4,
        first = pick(3, 7),
        second = pick(first + 6, H - 8);
      for (const y of [first, second]) fill(x, y, x, y + h - 1, FLOOR);
      // The panel slides on the far side of the wall and closes one of both gaps.
      guests.push({
        type: 'panel',
        x: x + 1,
        y: chance(0.5) ? first : second,
        w: 1,
        h,
        stops: [first, second],
        least: 12,
        most: 45,
      });
    }
  } else if (kind === 'keeper') {
    fill(LEFT, 2, RIGHT, H - 3, FLOOR);
    const x = pick(18, 24),
      shift = pick(-1, 1);
    fill(x, 2, x + 1, H - 3, WALL);
    for (const y of [3 + pick(0, 1), 9 + shift, 16 - pick(0, 1)]) fill(x, y, x + 1, y + 3, FLOOR);
    guests.push({
      type: 'keeper',
      x: x + 3,
      y: 9,
      w: 1,
      h: 5,
      stops: [2, H - 7],
      every: options.every ?? pick(3, 5),
    });
  } else if (kind === 'medley') {
    // One robot, one memory, four kinds of danger in a row.
    fill(LEFT, 3, RIGHT, H - 4, FLOOR);
    presses(LEFT + 2, 3);
    river(17, 6);
    belt(26, 4, 3, H - 6);
    const p = period(18, 24);
    const phase = random() * p;
    things.push({ type: 'hammer', x: 34, y: MID, swing: 7.6, r: 1.1, period: p, phase });
  }
  return world;
}

module.exports = {
  W,
  H,
  LEFT,
  RIGHT,
  FLOOR,
  WALL,
  HOLE,
  CRACKED,
  POST,
  FREE,
  STOP,
  RIDE,
  COME,
  ways,
  kinds,
  rng,
  create,
  timetable,
  hosts,
  rhythm,
  swing,
  level,
  heading,
  down,
  travel,
  lit,
};
