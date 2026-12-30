import worlds from './worlds.js';
import explorer from './explorer.js';
import body from './body.js';
import memory from './memory.js';

export const { W, H, LEFT, RIGHT, FLOOR, WALL, HOLE, CRACKED, POST, FREE, STOP, COME } = worlds;
export const { kinds, ways, swing, level, heading, down, travel, rhythm } = worlds;
export const { minds, defaults } = explorer;
export const { library } = body;
export const { Memory } = memory;
const N = W * H;

/**
 * What the robot knows about a cell in a frame of the film: nothing, quiet so far,
 * proven to be free for good, seen moving, or a wall.
 */
export const HIDDEN = 0,
  QUIET = 1,
  PROVEN = 2,
  MOVES = 3,
  SOLID = 4,
  /** Added while a module looks at the cell. */
  SEEN = 8,
  /** What the cell does in this tick, times 16: not known, free, blocked or carrying. */
  NOW = 16,
  /** Added if the robot is sure what the cell does from now on. */
  SETTLED = 64;

/** Nobody can stand where a raft is about to arrive, so that counts as blocked. */
const sign = (symbol) => NOW * (symbol === FREE ? 1 : symbol === STOP || symbol >= COME ? 2 : 3);

/** One small picture of the robot's knowledge for every tick. */
export function film(world, run) {
  const { ticks, log, options, falls } = run,
    frames = ticks + 1,
    state = new Uint8Array(frames * N),
    share = new Uint8Array(frames * N),
    mind = new Memory(options.bound, options.watch),
    { first, proven, moved } = mind,
    /** Part of the coming ticks for which a cell is certain. */
    sure = new Uint8Array(N),
    all = options.mind === 'know',
    table = all ? worlds.timetable(world) : null,
    /** Cells that ever do anything, for the robot that has the timetable. */
    busy = new Uint8Array(N),
    ground = Uint8Array.from(world.ground),
    dropped = new Map();
  for (const [c, t] of falls) dropped.set(t, [...(dropped.get(t) ?? []), c]);
  const known = new Set(world.given);
  for (const c of world.given) first[c] = proven[c] = 0;
  if (all)
    for (let c = 0; c < N; c++) {
      known.add(c);
      // No clock needs longer than 32 ticks for one round.
      for (let t = 0; t < 32 && !busy[c]; t++) busy[c] = +(table.symbols(t)[c] !== FREE);
    }
  const cells = [...known],
    /** Walls never change, so the log leaves them out. This is when each one was found. */
    found = new Map();
  for (let c = 0; c < N; c++) {
    const t = run.memory.first[c];
    if (t >= 0 && !known.has(c) && (ground[c] === WALL || ground[c] === POST))
      found.set(t, [...(found.get(t) ?? []), c]);
  }
  for (let t = 0; t < frames; t++) {
    const at = t * N,
      row = log[t] ?? [];
    mind.clock(t);
    for (const c of dropped.get(t) ?? []) ground[c] = HOLE;
    for (const c of found.get(t) ?? []) {
      known.add(c);
      cells.push(c);
    }
    for (const entry of row) {
      const c = entry >> 4,
        symbol = entry & 15;
      if (first[c] < 0) first[c] = t;
      if (!known.has(c)) {
        known.add(c);
        cells.push(c);
      }
      const news = mind.note(c, t, symbol);
      state[at + c] = SEEN + sign(symbol);
      if (!news || all) continue;
      if (moved[c]) {
        let count = 0;
        for (let k = 1; k <= 2 * options.bound; k++) count += +(mind.tell(c, t + k) >= 0);
        sure[c] = Math.round((255 * count) / (2 * options.bound));
      } else if (proven[c] < 0)
        sure[c] = Math.round(255 * (1 - mind.missing(c, t + 1) / mind.watch));
    }
    for (const c of cells) {
      let code = state[at + c];
      if (ground[c] === WALL || ground[c] === POST) {
        state[at + c] = (code & SEEN) + SOLID;
        continue;
      }
      if (all) {
        state[at + c] = busy[c]
          ? (code & SEEN) + SETTLED + MOVES + sign(table.symbols(t)[c])
          : (code & SEEN) + SETTLED + PROVEN;
        share[at + c] = 255;
        continue;
      }
      if (proven[c] >= 0) {
        state[at + c] = code | PROVEN | SETTLED;
        share[at + c] = 255;
        continue;
      }
      if (moved[c]) {
        // What it does not see it may still know by heart.
        const q = code ? 0 : mind.tell(c, t);
        if (!code && q >= 0) code = sign(q);
        state[at + c] = code | MOVES | (sure[c] === 255 ? SETTLED : 0);
      } else state[at + c] = code | QUIET;
      share[at + c] = sure[c];
    }
  }
  return { state, share, frames };
}

/** The first tick at which the robot saw something of every thing. */
function meetings(world, run) {
  const seen = world.things.map(() => (run.options.mind === 'know' ? 0 : -1)),
    water = new Set(world.water ?? []),
    touches = (m, x, y, c, symbol) => {
      if (m.type === 'hammer')
        return Math.abs(x - m.x) < m.r + 1 && Math.abs(y - m.y) < m.swing + m.r + 1;
      if (m.type === 'press' || m.type === 'belt')
        return x >= m.x && x < m.x + m.w && y >= m.y && y < m.y + m.h;
      if (m.type === 'ferry')
        return (
          symbol !== STOP && water.has(c) && Math.abs(x - m.x) < 9 && y >= m.y && y < m.y + m.h
        );
      if (m.type === 'arm') return Math.hypot(x - m.x, y - m.y) < m.long + 1;
      if (m.type === 'lamp') return Math.hypot(x - m.x, y - m.y) < m.reach + 1;
      return true;
    };
  run.log.forEach((row, t) => {
    if (!seen.includes(-1)) return;
    for (const entry of row) {
      const c = entry >> 4,
        symbol = entry & 15;
      if (symbol === FREE && !water.has(c)) continue;
      world.things.forEach((m, i) => {
        if (seen[i] < 0 && touches(m, c % W, Math.floor(c / W), c, symbol)) seen[i] = t;
      });
    }
  });
  return seen;
}

/** Build a world, send a robot through it and film what the robot knows. */
export function compute(job, report) {
  const { kind, seed, options, extra } = job,
    make = () => worlds.create(kind, seed, options.n, extra),
    world = make(),
    run = explorer.explore(make(), options, report);
  if (job.brief) return { ok: run.ok, why: run.why, ticks: run.ticks, stats: run.stats };
  report(run.ticks, 'Developing the film');
  return { world, run, film: film(world, run), met: meetings(world, run) };
}
