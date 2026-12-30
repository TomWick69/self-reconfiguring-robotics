/* A robot without a map in a world that moves.
 *
 * It sees the cells around it and remembers what each of them did. It plans through
 * the world that it hopes for, but it takes a step only if the step is certain and
 * if a certain way back to a safe place remains. When waiting teaches it nothing
 * more about its plan, it goes to the nearest place from which it can learn more. */
'use strict';
const L = require('./engine');
const X = require('./worlds');
const { Memory, N } = require('./memory');
const { library, occupied, swept, needs: demands, stands } = require('./body');
const {
  AHEAD,
  Board,
  Sheet,
  Outlook,
  Water,
  flood,
  route,
  returns,
  shift,
  has,
} = require('./flood');
const { W, H, FLOOR, WALL, HOLE, CRACKED, POST, FREE, STOP, ways } = X;
const defaults = {
  n: 8,
  /** Cells that a module can see. */
  sight: 8,
  /** The longest rhythm that the robot expects, in ticks. */
  bound: 24,
  /** How long it watches a quiet cell before it trusts it. 0 stands for the bound. */
  watch: 0,
  /** learn, guess, avoid, react, know or limit */
  mind: 'learn',
  /** Keep the first shape. */
  rigid: false,
  /** Seed for how long it waits for others. */
  luck: 0,
  limit: 1500,
};
const minds = {
  learn: 'Learns the rhythm',
  guess: 'Trusts its first guess',
  avoid: 'Avoids what ever moved',
  react: 'Reacts to what it sees',
  know: 'Knows everything',
  limit: 'Limit of every careful robot',
};
/** A plan is given up after this many ticks if something new has turned up. */
const PATIENCE = 5;
/**
 * So many plans may fail in one tick, and so many plans and errands in a row may bring no
 * news. Then the robot drops its plan and goes where it can learn anything at all.
 */
const ROUNDS = 20;
/** So many ticks somebody may stand in front of a cell before the robot looks from elsewhere. */
const BLOCKED = 12;
/** So long it waits for others before it says that there is no way. */
const PERSIST = 200;
/**
 * A search looks only so far ahead. Machines may meet in a better way much later. So before
 * it says that there is no way, the robot also tries to set out later, in strides of this
 * many ticks, until all rhythms begin again together or until the start is this distant.
 */
const FAR = AHEAD - 20,
  STRIDE = FAR / 2,
  DISTANT = 24 * STRIDE;
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
/** After so many ticks two rhythms begin again together. */
const together = (a, b) => (a / gcd(a, b)) * b;

/** A straight look from one cell to another. Walls and panels end it. */
const sees = (x, y, u, v, dark) => L.lineOfSight(x, y, u, v, W, dark);

/**
 * Send the robot through a world. It only ever gets what its modules can see.
 * @param {ReturnType<typeof X.create>} world
 * @param {Partial<typeof defaults>} [options]
 * @param {(tick: number, label: string) => void} [report]
 */
function explore(world, options = {}, report = () => {}) {
  const o = { ...defaults, ...options };
  if (!Number.isInteger(o.n) || o.n < 4 || o.n > 16) throw Error('Select 4 to 16 modules.');
  if (!Number.isInteger(o.sight) || o.sight < 1 || o.sight > 40) throw Error('Invalid sight.');
  if (!Number.isInteger(o.bound) || o.bound < 1 || o.bound > 32) throw Error('Invalid bound.');
  if (!Number.isInteger(o.watch) || o.watch < 0 || o.watch > o.bound) throw Error('Invalid watch.');
  if (!Object.hasOwn(minds, o.mind)) throw Error('Unknown mind.');
  const lib = library(o.n),
    board = new Board(lib),
    table = X.timetable(world),
    guests = X.hosts(world),
    memory = new Memory(o.bound, o.watch, o.mind !== 'guess'),
    { first, proven, moved, ever } = memory,
    ground = Uint8Array.from(world.ground),
    careful = o.mind === 'learn' || o.mind === 'avoid' || o.mind === 'limit',
    knows = o.mind === 'know',
    shy = o.mind === 'avoid',
    { rigid } = o,
    { start, goal } = world,
    end = board.index(goal);
  let at = { p: start, s: lib.compact },
    tick = 0,
    /** When the robot came to the place where it is, and when it last had something to do. */
    arrived = 0,
    busyAt = 0;
  const stats = {
    searches: 0,
    surveys: 0,
    ms: 0,
    slowest: 0,
    waits: 0,
    drives: 0,
    rides: 0,
    changes: 0,
    returns: 0,
    errands: 0,
    /** For the limit: how many starts it tried, and whether they cover all there are. */
    starts: 0,
    whole: true,
  };
  const inside = (c) => occupied(lib, at).includes(c);

  /* Looking */
  const reach = o.sight + 0.5,
    dark = Uint8Array.from(ground, (g) => +(g === WALL)),
    /** Walls that the robot knows about. */
    walls = new Uint8Array(N),
    others = guests.list.length > 0,
    opaque = guests.list.some((g) => g.type !== 'walker'),
    disc = [];
  for (let y = -o.sight; y <= o.sight; y++)
    for (let x = -o.sight; x <= o.sight; x++) if (Math.hypot(x, y) <= reach) disc.push([x, y]);
  /** Cells around c that can be seen from it, or that it can be seen from. */
  function view(c, dark) {
    const x = c % W,
      y = Math.floor(c / W),
      out = [];
    for (const [i, j] of disc)
      if (x + i >= 0 && y + j >= 0 && x + i < W && y + j < H && sees(x, y, x + i, y + j, dark))
        out.push(c + i + W * j);
    return out;
  }
  const views = new Map(),
    mark = new Int32Array(N).fill(-1),
    /** Ticks for which somebody has hidden a cell that should have been in view. */
    veil = new Uint16Array(N),
    veiled = new Int32Array(N).fill(-1),
    company = new Map(),
    /** Ticks for which a panel or a keeper has kept the robot out of a cell that it wanted. */
    held = new Uint16Array(N),
    /** What was in view in every tick: 16 times the cell plus its symbol. */
    log = [];
  for (const c of world.given) {
    first[c] = 0;
    proven[c] = 0;
    memory.ground[c] = ground[c];
  }
  const uneven = ground.some((g) => g === HOLE || g === CRACKED),
    stand = uneven ? lib.list.map(() => board.make(~0)) : null,
    solid = uneven ? board.make(~0) : null;
  /** A hole came into view: check every body that would hang over it. */
  function hollow(c) {
    const i = board.index(c);
    solid[i >> 5] &= ~(1 << (i & 31));
    for (let s = 0; s < lib.list.length; s++)
      for (const [x, y] of lib.list[s].cells) {
        const p = c - x - W * y;
        if (p < 0 || (c % W) - x < 0) continue;
        const j = board.index(p);
        if (stands(lib, { p, s }, memory.ground)) stand[s][j >> 5] |= 1 << (j & 31);
        else stand[s][j >> 5] &= ~(1 << (j & 31));
      }
  }

  if (knows) {
    memory.ground.set(ground);
    if (uneven) for (let c = 0; c < N; c++) if (ground[c] === HOLE) hollow(c);
  }

  /* Plans */
  let path = null,
    /** Something on the plan turned out to be different. */
    broken = false,
    planned = -99,
    errand = [],
    /** The place that the robot has chosen to look around from. */
    post = null,
    /** Last tick at which a look brought any news. */
    heard = -1,
    /** Plans and errands since then. */
    idle = 0,
    /** The place where the plan ends, if the robot has to be able to stay there. */
    rests = null,
    /** What the plan needs and the robot is not sure about yet. */
    needs = [],
    /**
     * Why it does what it does: it can watch, drive over safe ground, cross, wait for the
     * right moment, look from elsewhere, go back, or yield to somebody.
     */
    mood = 'watch';
  /** Cells for which there is no hope in this tick, and cells with blind beats. */
  let wallCount = 0;
  /** Places from which a module has looked around. Panels may hide something, so they expire. */
  const stood = board.make(),
    /** The places among them that showed a cell. */
    shown = Array.from({ length: N }, () => null),
    lost = new Uint8Array(N),
    dim = new Uint8Array(N),
    /** Last tick at which the plan needs a cell. */
    uses = new Int32Array(N).fill(-1),
    plans = [],
    water = new Water(board),
    hopes = new Outlook(board, solid, stand),
    trip = new Water(board),
    facts = new Outlook(board, solid, stand),
    back = new Sheet(board);
  /** Ticks at which the certain world and the ways back were worked out. */
  let known = -1,
    backed = -1,
    span = 0;

  /** A cell is in view for the first time. */
  function discover(c, t) {
    first[c] = t;
    memory.ground[c] = ground[c];
    if (ground[c] === WALL) {
      walls[c] = 1;
      wallCount++;
    }
    if (ground[c] === HOLE) hollow(c);
  }
  /** A look has brought news. */
  function learned() {
    heard = tick;
    idle = 0;
  }
  /** Everything that the modules see during this tick. */
  function look() {
    const real = table.symbols(tick),
      taken = guests.list.length ? guests.taken() : null;
    let shade = dark;
    if (opaque) {
      shade = dark.slice();
      for (const [c, g] of taken) if (g.type !== 'walker') shade[c] = 1;
    }
    memory.clock(tick);
    const seen = [];
    if (opaque && tick % 30 === 0) stood.fill(0);
    for (const b of occupied(lib, at)) {
      board.set(stood, b);
      let cells = opaque ? null : views.get(b);
      if (!cells) {
        cells = view(b, shade);
        if (!opaque) {
          views.set(b, cells);
          for (const c of cells) board.set((shown[c] ??= board.make()), b);
        }
      }
      for (const c of cells) {
        if (mark[c] === tick) continue;
        mark[c] = tick;
        veil[c] = 0;
        if (first[c] < 0) {
          discover(c, tick);
          learned();
          if (!knows && uses[c] >= tick && ground[c] !== FLOOR) broken = true;
        }
        if (memory.blocks(c)) continue;
        const guest = taken?.get(c),
          symbol = real[c];
        if (guest) {
          const old = company.get(c);
          company.set(c, { since: old && old.last === tick - 1 ? old.since : tick, last: tick });
          if (uses[c] >= tick) {
            broken = true;
            // A walker is one of many. A panel or a keeper will be back.
            if (guest.type !== 'walker') held[c]++;
          }
        } else company.delete(c);
        if (!knows && uses[c] >= tick && memory.expect(c, tick) !== symbol) broken = true;
        if (memory.note(c, tick, symbol)) learned();
        seen.push(16 * c + symbol);
      }
    }
    log.push(Uint16Array.from(seen));
  }
  /**
   * How long a guest will probably stay, in whole ticks. It has been in view for some
   * time, or a panel or keeper has kept the robot out for longer than that. Divided by
   * the nerve this is the rule for renting skis: go around when stay > nerve * detour.
   * The clock starts at the first sight and not with the wait, so the bounds for the
   * plain game are no promise here.
   */
  function busy(c) {
    const g = company.get(c);
    if (!g) return 0;
    const stay = Math.max(g.last - g.since, held[c]);
    // Tiles open at whole ticks, so a part of a tick counts as a full one.
    const ticks = Math.ceil(Math.min(90, 2 + (stay && stay / nerve)));
    return Math.max(0, ticks - (tick - 1 - g.last));
  }
  const dice = X.rng(o.luck + 7919);
  /** Part of the price of a detour that it is ready to wait, between 0 and 1. */
  let nerve = 1;
  const draw = () => (nerve = Math.log(1 + dice() * (Math.E - 1)));

  /* Thinking ahead */
  /** The world that the robot hopes for. */
  function hope() {
    const out = hopes;
    out.clear();
    unwatched = [];
    since.fill(-1);
    if (knows) {
      for (let c = 0; c < N; c++)
        if (ground[c] !== WALL && ground[c] !== POST)
          out.timed.push({ c, tell: (k) => (busy(c) > k ? STOP : table.symbols(tick + k)[c]) });
      return out;
    }
    for (let c = 0; c < N; c++) {
      if (first[c] >= 0 && memory.blocks(c)) continue;
      const stay = company.size ? busy(c) : 0;
      if (proven[c] >= 0) {
        out.open(c, stay);
        continue;
      }
      if (o.mind === 'react') {
        if (first[c] < 0 || (!stay && !(memory.last[c] >= tick - 1 && latest[c] !== FREE)))
          out.open(c, 0);
        continue;
      }
      if (lost[c] || (shy && ever[c])) continue;
      if (o.mind === 'guess') {
        if (moved[c]) out.timed.push({ c, tell: (k) => memory.expect(c, tick + k) });
        else out.open(c, stay);
        continue;
      }
      // Everything else has to be seen first. What is certain so far may be used.
      const cell = { c, stay, sight: watchers(c), entry: null, glimpsed: false };
      if (first[c] >= 0) out.timed.push((cell.entry = { c, tell: certainly(c, tick) }));
      unwatched.push(cell);
    }
    return out;
  }
  /**
   * Where others walk about, somebody may block the way back. So there the robot never
   * relies on quiet ground that it only half knows.
   */
  const vague = (c) => others && !moved[c] && proven[c] < 0;
  /** What is certain about a cell at a tick, or -1. */
  const sure = (c, t) => (vague(c) ? -1 : memory.tell(c, t));
  /** Rhythms that keep a cell from being certain, one bit for each. */
  const doubts = (c, t, symbol) => (vague(c) ? memory.all : memory.doubts(c, t, symbol));
  /** Only what every rhythm that is left promises. */
  const certainly = (c, now) => (k) => {
    const q = sure(c, now + k);
    return q < 0 ? STOP : q;
  };
  /** Cells that no eye has reached yet in the present flood. */
  let unwatched = [];
  const calm = board.make(),
    all = board.make(),
    /** Places that have been safe so far, or that anybody has reached at all. */
    wasCalm = board.make(),
    wasAll = board.make(),
    /** Ticks from now until a safe place has a cell in view for the first time. */
    since = new Int32Array(N);
  /** From tick k on somebody can stand at a safe place and watch this cell. */
  function watch({ c, stay, entry }, k) {
    since[c] = k;
    if (first[c] < 0) return hopes.open(c, k + memory.watch);
    if (!memory.varied(c)) {
      // A cell that never changed may turn out to be free, even if it is blocked so far.
      const missing = memory.missing(c, tick + k);
      if (!moved[c] || missing) hopes.open(c, Math.max(k + 1, stay, k + missing));
      return;
    }
    const tell = memory.forecast(c, tick, k);
    if (tell) entry.tell = tell;
  }
  /** From tick k on a cell can be seen now and then, but only from places that are not safe. */
  function glimpse(cell, k) {
    const { c, stay, entry } = cell,
      late = k + 6 * memory.watch,
      now = tick;
    cell.glimpsed = true;
    if (first[c] < 0) return hopes.open(c, late);
    const before = entry.tell,
      tell = memory.varied(c)
        ? memory.forecast(c, tick, k)
        : () => (moved[c] && !memory.missing(c, now) ? STOP : FREE);
    if (tell)
      entry.tell = (j) =>
        j < Math.max(late, stay) || (dim[c] && memory.dim(c, now + j)) ? before(j) : tell(j);
  }
  /** Look around from every place that is wet at tick k. */
  function gaze(k) {
    if (!unwatched.length) return null;
    const { size, shapes, bodies, offsets } = board,
      spare = board.make(),
      rest = board.make(),
      wild = moved.some(Boolean);
    calm.fill(0);
    all.fill(0);
    if (!k) {
      wasCalm.fill(0);
      wasAll.fill(0);
    }
    for (let s = 0; s < shapes; s++) {
      if (!water.has(s, k)) continue;
      const row = water.rows[s],
        here = k * size,
        from = hopes.stays(s, k),
        stays = hopes.rest[s];
      let any = 0;
      for (let i = 0; i < size; i++) any |= rest[i] = row[here + i] & stays[from + i];
      for (const id of bodies[s]) {
        if (any) {
          shift(spare, 0, rest, 0, -offsets[id], size);
          for (let i = 0; i < size; i++) calm[i] |= spare[i];
        }
        if (wild) {
          shift(spare, 0, row, here, -offsets[id], size);
          for (let i = 0; i < size; i++) all[i] |= spare[i];
        }
      }
    }
    // A place that was there before has shown its cells already.
    const fresh = [];
    for (let i = 0; i < size; i++) {
      calm[i] &= ~wasCalm[i];
      all[i] &= ~wasAll[i];
      wasCalm[i] |= calm[i];
      wasAll[i] |= all[i];
      if (calm[i] | all[i]) fresh.push(i);
    }
    if (!fresh.length) return null;
    let n = 0,
      news = false;
    for (const cell of unwatched) {
      const { sight } = cell;
      let safe = 0,
        any = 0;
      for (const i of fresh) {
        safe |= sight[i] & calm[i];
        any |= sight[i] & all[i];
      }
      // Changes of shape have looked some ticks ahead. What comes into view now was not known.
      if (!news && (safe || (any && !cell.glimpsed))) {
        hopes.renew(k + 1);
        news = true;
      }
      if (safe) {
        watch(cell, k);
        continue;
      }
      if (any && !cell.glimpsed) glimpse(cell, k);
      unwatched[n++] = cell;
    }
    unwatched.length = n;
    return null;
  }
  const latest = new Uint8Array(N);
  /** The world as far as it is certain. */
  function certainty() {
    if (known === tick) return facts;
    known = tick;
    facts.clear();
    for (let c = 0; c < N; c++) {
      if (first[c] < 0 || memory.blocks(c) || (shy && ever[c])) continue;
      if (proven[c] >= 0) facts.open(c, company.size ? busy(c) : 0);
      else facts.timed.push({ c, tell: certainly(c, tick) });
    }
    return facts;
  }
  /** States from which a certain way back exists, for the next ticks. */
  function retreats(ticks) {
    const outlook = certainty();
    if (backed !== tick || span < ticks) {
      returns(back, outlook, ticks, rigid);
      backed = tick;
      span = ticks;
    }
    return back;
  }
  const horizon = Math.min(AHEAD, 2 * o.bound + board.longest),
    home = occupied(lib, { p: goal, s: lib.compact });
  /** Whether the goal is a place to stay, k ticks from now, in the world that it hopes for. */
  function settles(k) {
    const at = hopes.stays(lib.compact, k);
    return has(hopes.rest[lib.compact], at, end);
  }
  /**
   * Whether the trip may end at the goal k ticks from now. No care is worth much that ends
   * there. So the robot can stay at the goal for good, or it is certain how to get away.
   */
  function mayEnd(k) {
    if (settles(k)) return true;
    // Ground that moves will never be a place to stay, so look for a way back farther ahead.
    const limit = home.some((c) => moved[c]) ? FAR : horizon,
      { rows } = retreats(limit);
    return k <= limit && has(rows[lib.compact], k * board.size, end);
  }
  /** Cells that are left to the goal, over ground that may be free. */
  function distances() {
    const far = new Int32Array(N).fill(-1),
      queue = [goal];
    far[goal] = 0;
    for (const c of queue)
      for (const [x, y] of ways) {
        const q = c + x + W * y;
        if (q < 0 || q >= N || far[q] >= 0) continue;
        const g = knows ? ground[q] : first[q] >= 0 ? memory.ground[q] : FLOOR;
        if (g === WALL || g === POST) continue;
        far[q] = far[c] + 1;
        queue.push(q);
      }
    return far;
  }
  function plan() {
    const outlook = hope(),
      far = distances();
    stats.searches++;
    const result = flood(water, outlook, {
      from: at,
      limit: AHEAD,
      rigid,
      target: (s, k, wet, here) =>
        s === lib.compact && has(wet, here, end) && (!careful || mayEnd(k)) ? end : -1,
      visit: careful ? gaze : undefined,
    });
    path = result && route(water, outlook, result, tick, (c) => (far[c] < 0 ? 9999 : far[c]));
    planned = tick;
    broken = false;
    needs = [];
    if (path) {
      const way = path.map((step) => step.to);
      if (careful) aim(result);
      const open = careful ? [...openCells()] : [];
      plans.push({ t: tick, end: tick + result.k, way, via: rests, open });
    }
    claim();
  }
  /** Write down until when the plan needs each cell. */
  function claim() {
    uses.fill(-1);
    for (const step of path ?? []) for (const c of swept(lib, step)) uses[c] = step.t + step.d;
  }
  /**
   * The plan may need cells that can be seen only from a place that has to be reached
   * first. Then that place is the next goal, and so on, until the next open cells are
   * in view from places that can be reached already.
   */
  function aim(goal) {
    for (;;) {
      needs = questions(goal);
      const hidden = needs.find(
        ({ c, t, symbol }) =>
          since[c] > 0 && (first[c] < 0 || doubts(c, t, symbol)) && !inSight(c) && !fromPosts(c),
      );
      const place = hidden && viewpoint(water, hopes, hidden.c, since[hidden.c]);
      if (!place || place.k >= goal.k) return;
      goal = place;
      path = route(water, hopes, goal, tick);
    }
  }
  /** Whether some safe place that can be reached for certain has a cell in view. */
  function fromPosts(c) {
    scan(horizon);
    const sight = watchers(c);
    for (let i = 0; i < board.size; i++) if (sight[i] & posts[i]) return true;
    return false;
  }
  /** The plan is of no use any more. */
  function replan() {
    path = null;
    planned = -99;
  }

  /* Deciding */
  function safeBody(state) {
    for (const [x, y] of lib.list[state.s].cells) if (proven[state.p + x + W * y] < 0) return false;
    return true;
  }
  const atGoal = (state) => state.p === goal && state.s === lib.compact;
  /** Cells of a step that are not certain at the time it needs them, with what they may do. */
  function unsure(step) {
    return demands(lib, step).filter(([c, may]) => {
      if (proven[c] >= 0 && may & (1 << FREE)) return false;
      if (first[c] < 0 || memory.blocks(c) || (shy && ever[c])) return true;
      for (let u = 0; u < step.d; u++) {
        const symbol = sure(c, step.t + u);
        if (symbol < 0 || !((may >> symbol) & 1)) return true;
      }
      return false;
    });
  }
  /** Nobody stands where the robot wants to go, and the ground will carry it. */
  function clear(step) {
    if (uneven) {
      if (step.kind === 'change' && swept(lib, step).some((c) => memory.ground[c] === HOLE))
        return false;
      if (!stands(lib, step.to, memory.ground)) return false;
    }
    if (!guests.list.length) return true;
    const taken = guests.taken();
    return !swept(lib, step).some((c) => taken.has(c));
  }
  /**
   * A step of the plan is taken only if it ends at a safe place, or if everything is
   * certain up to the next safe place.
   */
  const allowed = (step) =>
    clear(step) && !unsure(step).length && (!needs.length || safeBody(step.to));
  /** What is not certain on the way to the next safe place of the plan. */
  function questions(goal = null) {
    // The robot stays where the plan ends, unless that is the goal and it can get away.
    if (goal)
      rests =
        goal.s === lib.compact && goal.i === end && !settles(goal.k)
          ? null
          : { s: goal.s, p: board.cell(goal.i) };
    const out = [],
      asked = new Set();
    let left = false,
      /** Whether the way goes on to its end without a safe place on it. */
      through = true,
      order = -1;
    for (const step of path) {
      if (step.t < tick) continue;
      if (left && safeBody(step.from)) {
        through = false;
        break;
      }
      if (!safeBody(step.to)) left = true;
      const open = unsure(step);
      if (!open.length) continue;
      order++;
      for (const [c, may] of open)
        for (let t = step.t; t < step.t + step.d; t++) {
          const tag = c + N * (t - tick),
            hoped = memory.expect(c, t),
            symbol = (may >> hoped) & 1 ? hoped : 31 - Math.clz32(may & -may);
          if (!asked.has(tag)) out.push({ c, t, symbol, order });
          asked.add(tag);
        }
    }
    // A place to stay has to be proven for good.
    if (rests && through && path.length)
      for (const c of occupied(lib, rests))
        if (proven[c] < 0)
          for (let j = 0; j < memory.watch; j++)
            out.push({ c, t: path[path.length - 1].t + j, symbol: FREE, order: order + 1 });
    return out;
  }
  const hold = () => ({ from: at, to: at, t: tick, d: 1, kind: 'wait' });
  /** Stay here if that is certain, or go back to a safe place. */
  function stay(why) {
    const step = hold();
    mood = why;
    if (safeBody(at)) return step;
    if (!unsure(step).length && has(retreats(horizon).rows[at.s], board.size, board.index(at.p)))
      return step;
    const outlook = certainty(),
      { size } = board;
    stats.returns++;
    // The way back is almost always short, but an errand may count on a long one.
    for (const limit of [horizon, AHEAD]) {
      const result = flood(trip, outlook, {
        from: at,
        limit,
        rigid,
        target(s, k, wet, here) {
          const from = outlook.stays(s, k),
            rest = outlook.rest[s];
          for (let i = 0; i < size; i++) {
            const both = wet[here + i] & rest[from + i];
            if (both) return 32 * i + 31 - Math.clz32(both & -both);
          }
          return -1;
        },
      });
      if (!result) continue;
      mood = 'back';
      return begin(route(trip, outlook, result, tick));
    }
    return step;
  }
  /** Take the first step of an errand, unless somebody stands in the way. */
  function begin(way) {
    errand = way;
    const step = errand.shift();
    if (clear(step)) return step;
    errand = [];
    mood = 'yield';
    return hold();
  }
  const visible = new Map();
  let lastPlace = null,
    scanned = -1;
  const eyes = new Uint32Array((AHEAD + 1) * board.size),
    posts = board.make(),
    safe = lib.list.map(() => board.make()),
    score = new Int16Array(board.shapes * board.size * 32);
  let scope = 0,
    /** Whether the eyes include looks in the middle of a change of shape. */
    deep = false;
  /**
   * Places from which a module can see a cell, as far as the robot knows the walls. A
   * place that did not show the cell so far will not show it later either: there has to
   * be a wall that is still unknown.
   */
  function watchers(c) {
    let out = visible.get(c);
    if (!out || out.walls !== wallCount) {
      out = { walls: wallCount, places: -1, open: board.make(), board: board.make() };
      for (const b of view(c, walls)) board.set(out.open, b);
      visible.set(c, out);
    }
    if (out.places !== views.size) {
      out.places = views.size;
      for (let i = 0; i < board.size; i++)
        out.board[i] = opaque ? out.open[i] : out.open[i] & (~stood[i] | (shown[c]?.[i] ?? 0));
    }
    if (!opaque || (first[c] >= 0 && !hidden(c))) return out.board;
    return out.board.map((word, i) => word & ~stood[i]);
  }
  /** Whether somebody has been standing in front of a cell for a while. */
  const hidden = (c) => veil[c] > BLOCKED;
  /** Whether a module can see a cell k ticks from now without giving up its way back. */
  function inView(c, k) {
    const sight = watchers(c),
      at = k * board.size;
    for (let i = 0; i < board.size; i++) if (sight[i] & eyes[at + i]) return true;
    return false;
  }
  /** More places to set out from, for the limit of all careful robots. @type {Uint32Array[] | null} */
  let camps = null;
  /** Follow every certain way that has a certain way back, and note where the eyes can be. */
  function scan(limit) {
    if (scanned === tick && scope >= limit) return;
    const outlook = certainty(),
      within = retreats(limit),
      { size, shapes, bodies, offsets } = board,
      spare = board.make();
    stats.surveys++;
    eyes.fill(0);
    flood(trip, outlook, {
      from: at,
      also: camps,
      limit,
      within,
      rigid,
      visit(k) {
        for (let s = 0; s < shapes; s++)
          if (trip.has(s, k))
            for (const id of bodies[s]) {
              shift(spare, 0, trip.rows[s], k * size, -offsets[id], size);
              for (let i = 0; i < size; i++) eyes[k * size + i] |= spare[i];
            }
        return null;
      },
    });
    // Safe places that can be reached, and everything that a module can see from them.
    posts.fill(0);
    for (let s = 0; s < shapes; s++) {
      safe[s].fill(0);
      if (!trip.has(s, limit)) continue;
      const row = trip.rows[s],
        from = outlook.stays(s, 0),
        rest = outlook.rest[s];
      for (let i = 0; i < size; i++) safe[s][i] = row[limit * size + i] & rest[from + i];
      for (const id of bodies[s]) {
        shift(spare, 0, safe[s], 0, -offsets[id], size);
        for (let i = 0; i < size; i++) posts[i] |= spare[i];
      }
    }
    scanned = tick;
    scope = limit;
    deep = false;
  }
  /**
   * Call back for every change of shape that is certain, together with its way back.
   * The robot cannot stop in the middle, but it can look around.
   * @param {(start: Uint32Array, s: number, k: number, e: number) => boolean} found gets the
   *   places where change e of shape s can start at tick k. It returns true to stop.
   */
  function changes(found) {
    const { size, shapes, edges, begin } = board,
      start = board.make(),
      outlook = certainty();
    for (let s = 0; s < shapes && !rigid; s++)
      for (let k = 0; k < scope; k++) {
        if (!trip.has(s, k)) continue;
        const fits = outlook.fits(s, k),
          fit = outlook.fit[s],
          row = trip.rows[s];
        for (let e = begin[s]; e < begin[s + 1]; e++) {
          const { to, ticks } = edges[e],
            then = (k + ticks) * size;
          if (ticks < 2 || k + ticks > scope) continue;
          let any = 0;
          for (let i = 0; i < size; i++)
            any |= start[i] = row[k * size + i] & fit[fits + i] & back.rows[to][then + i];
          if (any && outlook.window(edges[e], k, start) && found(start, s, k, e)) return;
        }
      }
  }
  /** Add everything that can be seen in the middle of a change. This is slow, so it comes last. */
  function between() {
    if (deep) return;
    deep = true;
    const { size, bodies, offsets, edges } = board,
      spare = board.make();
    changes((start, s, k, e) => {
      for (const id of bodies[s]) {
        shift(spare, 0, start, 0, -offsets[id], size);
        for (let u = 1; u < edges[e].ticks; u++)
          for (let i = 0; i < size; i++) eyes[(k + u) * size + i] |= spare[i];
      }
      return false;
    });
  }
  /** Where to be, and when, to see cell c exactly k ticks from now. */
  function spot(c, k) {
    let out = viewpoint(trip, null, c, k);
    if (out || !deep) return out;
    const { size, bodies, offsets, edges } = board,
      sight = watchers(c),
      spare = board.make();
    changes((start, s, from, e) => {
      if (from >= k || from + edges[e].ticks <= k) return false;
      for (const id of bodies[s]) {
        shift(spare, 0, sight, 0, offsets[id], size);
        for (let i = 0; i < size; i++) {
          const both = start[i] & spare[i];
          if (!both) continue;
          out = { k: from, s, i: 32 * i + 31 - Math.clz32(both & -both), change: e };
          return true;
        }
      }
      return false;
    });
    return out;
  }
  /** A state of a flood that sees cell c, k ticks from now. It can stay there if calm is given. */
  function viewpoint(sheet, calm, c, k) {
    const sight = watchers(c),
      { size, shapes, bodies, offsets } = board,
      spare = board.make();
    for (let j = -1; j < shapes; j++) {
      const s = j < 0 ? at.s : j;
      if (!sheet.has(s, k)) continue;
      const rest = calm && calm.stays(s, k);
      for (const id of bodies[s]) {
        shift(spare, 0, sight, 0, offsets[id], size);
        for (let i = 0; i < size; i++) {
          let both = spare[i] & sheet.rows[s][k * size + i];
          if (calm) both &= calm.rest[s][rest + i];
          if (both) return { k, s, i: 32 * i + 31 - Math.clz32(both & -both) };
        }
      }
    }
    return null;
  }
  /** The safe place that shows most of these cells for its distance. */
  function lookout(cells) {
    if (!cells.size) return null;
    const { size, shapes, bodies, offsets } = board,
      spare = board.make(),
      sum = board.make(),
      found = [];
    score.fill(0);
    for (const c of cells) {
      const sight = watchers(c);
      for (let s = 0; s < shapes; s++) {
        sum.fill(0);
        for (const id of bodies[s]) {
          shift(spare, 0, sight, 0, offsets[id], size);
          for (let i = 0; i < size; i++) sum[i] |= spare[i];
        }
        for (let i = 0; i < size; i++)
          for (let word = sum[i] & safe[s][i]; word; word &= word - 1) {
            const place = 32 * i + 31 - Math.clz32(word & -word),
              slot = s * size * 32 + place;
            if (!score[slot]++) found.push({ s, i: place, slot, k: 0 });
          }
      }
    }
    found.sort((a, b) => score[b.slot] - score[a.slot]);
    let best = null,
      most = 0;
    for (const spot of found) {
      // Even a place next door would not be better than the best one so far.
      if (score[spot.slot] / (1 + memory.watch) <= most) break;
      let k = 0;
      while (!(trip.has(spot.s, k) && has(trip.rows[spot.s], k * size, spot.i))) k++;
      const value = score[spot.slot] / (k + memory.watch);
      if (value > most) {
        most = value;
        best = { k, s: spot.s, i: spot.i };
      }
    }
    return best;
  }
  /** Whether a cell is in view from where the robot stands, or will be as soon as somebody moves. */
  function inSight(c) {
    if (lastPlace === at && mark[c] === tick - 1) return true;
    if (lastPlace === at && (!opaque || first[c] < 0)) return false;
    if (!shows(at, c)) return false;
    if (lastPlace === at && veiled[c] !== tick) {
      veiled[c] = tick;
      veil[c]++;
    }
    return !hidden(c);
  }
  /** Whether a cell is in view from a place, as far as the robot knows the walls. */
  function shows(state, c) {
    const sight = watchers(c);
    return occupied(lib, state).some((b) => has(sight, 0, board.index(b)));
  }
  /** Cells that the plan needs and that are still open. */
  function openCells() {
    const out = new Set();
    for (const { c, t, symbol } of needs) if (first[c] < 0 || doubts(c, t, symbol)) out.add(c);
    return out;
  }
  /** Whether the robot learns something for its plan if it stays where it is. */
  function watching() {
    if (safeBody(at)) {
      for (const c of openCells()) if (inSight(c)) return true;
      return false;
    }
    // No time to wait here, so only the look of this very tick counts.
    for (const { c, t, symbol } of needs) {
      if (!inSight(c)) continue;
      if (first[c] < 0) return true;
      if (memory.settles(c, doubts(c, t, symbol), t, symbol, tick)) return true;
    }
    return false;
  }
  /** Whether something that the plan needs is in view right now. */
  function learning() {
    for (const c of openCells()) if (mark[c] === tick - 1) return true;
    return false;
  }
  /** Whether a move on safe ground keeps as many open cells in view. */
  function better(step) {
    let now = 0,
      then = 0;
    for (const c of openCells()) {
      now += +inSight(c);
      then += +shows(step.to, c);
    }
    return then >= now;
  }
  /**
   * Where to go for an answer. A safe place with a view of the open cells is best. If
   * there is none, a glimpse at the right beat has to do.
   * @returns {{ k: number, s: number, i: number } | null} null if the next step of the
   *   plan will stay in doubt
   */
  function errandFor() {
    const watched = new Set();
    let best = null;
    for (const { c, t, symbol, order } of needs) {
      let open = first[c] < 0 ? 1 : doubts(c, t, symbol);
      if (!open) continue;
      const sight = watchers(c);
      let any = 0;
      for (let i = 0; i < board.size; i++) any |= sight[i] & posts[i];
      if (any) {
        watched.add(c);
        continue;
      }
      let early = null;
      for (let k = 0; k <= scope && open; k++) {
        const done = first[c] < 0 ? 1 : memory.settles(c, open, t, symbol, tick + k);
        if (!(done & open) || !inView(c, k)) continue;
        open &= ~done;
        if (k) early ??= { c, k };
        if (order && early) break;
      }
      if (open && !order) return null;
      if (early && (!best || early.k < best.k)) best = early;
    }
    return watched.size ? lookout(watched) : best && spot(best.c, best.k);
  }
  /** Work out which beats of all cells cannot be seen from any place with a way back. */
  function shade() {
    for (let c = 0; c < N; c++) {
      if (first[c] < 0 || memory.blocks(c) || proven[c] >= 0 || (shy && ever[c])) continue;
      const looks = [];
      for (let k = 0; k <= scope; k++) if (inView(c, k)) looks.push(tick + k);
      dim[c] = +memory.shade(c, looks);
    }
  }
  /** Whether nothing more can be learned about a cell. */
  const closed = (c) =>
    first[c] >= 0 && (memory.blocks(c) || (shy && ever[c]) || memory.settled(c, tick));
  /**
   * Where to go if there is no plan at all: to a place with any news. Unseen ground
   * comes first, and safe places come before glimpses.
   */
  function curious() {
    const unseen = new Set(),
      open = new Set();
    for (let c = 0; c < N; c++) {
      if (closed(c)) continue;
      const sight = watchers(c);
      let any = 0;
      for (let i = 0; i < board.size; i++) any |= sight[i] & posts[i];
      if (any) (first[c] < 0 ? unseen : open).add(c);
    }
    const place = lookout(unseen.size ? unseen : open);
    if (place) return place;
    let best = null;
    for (let c = 0; c < N; c++) {
      if (closed(c)) continue;
      const fresh = first[c] < 0;
      if (best && best.fresh && !fresh) continue;
      const most = best && best.fresh === fresh ? best.k - 1 : scope;
      for (let k = 1; k <= most; k++)
        if (memory.fresh(c, tick + k) && inView(c, k)) {
          best = { c, k, fresh };
          break;
        }
    }
    return best && spot(best.c, best.k);
  }
  /** Whether the robot learns something sooner or later if it stays where it is. */
  function promising() {
    if (lastPlace !== at) return false;
    for (let c = 0; c < N; c++) if (mark[c] === tick - 1 && !closed(c)) return true;
    return false;
  }
  const due = () => {
    const step = path?.find((s) => s.t === tick);
    return step && step.from.p === at.p && step.from.s === at.s ? step : null;
  };
  /** Decide what to do in this tick. Returns a step or the reason to stop. */
  function decide() {
    if (errand.length) {
      const step = errand.shift();
      if (step.t === tick && clear(step)) {
        // Whatever the robot came for has to be seen before it makes a new plan.
        planned = tick + step.d - 1;
        if (mood !== 'back') mood = 'look';
        return step;
      }
      errand = [];
    }
    // Whoever leaves a place before it has brought news may see the same beats on every visit.
    const old =
      tick - planned >= PATIENCE && (!careful || others || heard > planned || !promising());
    let next = due();
    /** Too long without any news. */
    const stuck = careful && !others && idle >= ROUNDS;
    // A crossing that is certain up to the next safe place is finished before anything else.
    if (careful && next && !safeBody(at) && !questions().length && clear(next)) {
      mood = 'cross';
      return next;
    }
    if (stuck) {
      path = next = null;
      needs = [];
    } else if (
      o.mind === 'react' ||
      (next
        ? broken && (old || next.kind !== 'wait') && !(others && next.kind === 'wait' && learning())
        : old || (path && !needs.length))
    ) {
      lost.fill(0);
      dim.fill(0);
      idle++;
      plan();
      next = due();
    }
    if (!careful) {
      mood = next ? (next.kind === 'wait' ? 'wait' : 'cross') : 'yield';
      if (next && clear(next)) return next;
      if (knows && !path && planned === tick && !guests.list.length) {
        if (!later()) return 'no way';
        mood = 'wait';
        return due() ?? hold();
      }
      mood = 'yield';
      return hold();
    }
    for (let round = stuck ? ROUNDS : 0, final = false; ; round++) {
      if (next) {
        needs = questions();
        if (allowed(next)) {
          if (!needs.length || (next.kind === 'wait' ? watching() : better(next))) {
            const calm = safeBody(at) && safeBody(next.to);
            mood =
              next.kind === 'wait' && calm
                ? needs.length
                  ? 'watch'
                  : 'wait'
                : calm
                  ? 'drive'
                  : 'cross';
            return next;
          }
        }
        // Certain, but somebody stands in the way.
        if (!needs.length) {
          replan();
          return stay('yield');
        }
      }
      if (needs.length) {
        if (watching()) return stay('watch');
        scan(horizon);
        let goal = errandFor();
        if (!goal && !deep) {
          between();
          goal = errandFor();
        }
        if (goal) return go(goal);
        // The next step will stay in doubt. Plan without what cannot be seen.
        shade();
        if (round < ROUNDS) {
          for (const { c, order } of needs) if (!order && first[c] < 0) lost[c] = 1;
          plan();
          next = due();
          if (path) continue;
        } else {
          // Every plan hangs on something that nobody can see. Now any news will do.
          path = null;
          needs = [];
          next = null;
        }
      }
      if (path) return stay('watch');
      // Without a plan the robot watches everything that is open from the best place.
      if (post === at && promising()) return stay('watch');
      scan(horizon);
      let goal = curious();
      if (!goal) {
        scan(FAR);
        between();
        goal = curious();
      }
      if (goal) return go(goal);
      // Nothing is left to learn. If plans were cut short, a way without doubt may remain.
      if (round >= ROUNDS && !final) {
        final = true;
        shade();
        for (let c = 0; c < N; c++) if (first[c] < 0) lost[c] = 1;
        plan();
        next = due();
        idle = 0;
        if (path) continue;
      }
      // The others may still make room.
      if (others && tick - busyAt < PERSIST) return stay('yield');
      if (!safeBody(at)) return stay('back');
      if (!later()) return 'no way';
      next = due();
      if (!next) return begin(errand);
    }
  }
  /**
   * Nothing works within the next ticks, and nothing is left to learn there. Think through
   * later starts from this safe place. If one of them leads to the goal or to anything new,
   * the robot has a plan or an errand that begins with a long wait.
   */
  function later() {
    if (others) return false;
    const now = tick,
      last = now + Math.min(cycle(), DISTANT),
      { compact } = lib;
    let way = null,
      arrives = false;
    for (tick += STRIDE; tick < last && !way; tick += STRIDE) {
      if (knows) {
        const outlook = hope(),
          target = (s, k, wet, here) => (s === compact && has(wet, here, end) ? end : -1),
          result = flood(water, outlook, { from: at, limit: AHEAD, rigid, target });
        stats.searches++;
        arrives = !!result;
        way = result && route(water, outlook, result, tick);
        continue;
      }
      scan(FAR);
      for (let k = 0; k <= FAR && !way; k++)
        if (trip.has(compact, k) && has(trip.rows[compact], k * board.size, end)) {
          arrives = true;
          way = route(trip, certainty(), { k, s: compact, i: end }, tick);
        }
      if (way) continue;
      between();
      const goal = curious();
      if (goal) way = journey(goal);
    }
    tick = now;
    if (!way) return false;
    const waits = [];
    for (let t = now; t < way[0].t; t++) waits.push({ ...hold(), t });
    planned = now;
    idle = 0;
    if (arrives) {
      path = [...waits, ...way];
      needs = [];
      rests = null;
      broken = false;
      plans.push({
        t: now,
        end: way[way.length - 1].t,
        way: path.map((s) => s.to),
        via: null,
        open: [],
      });
      claim();
    } else {
      stats.errands++;
      errand = [...waits, ...way];
      mood = 'look';
    }
    return true;
  }
  /** Ticks until everything that the robot has seen begins again, as far as it matters. */
  function cycle() {
    if (knows) return table.periods.reduce(together, 1);
    let all = 1;
    for (let c = 0; c < N && all < DISTANT; c++) {
      if (first[c] < 0 || memory.blocks(c) || proven[c] >= 0 || (shy && ever[c])) continue;
      const left = memory.rhythms(c);
      // Rhythms that agree forever make no difference.
      for (const p of memory.settled(c, tick) ? [left[0]] : left) all = together(all, p);
    }
    return all;
  }
  /** Set out for a look. */
  function go(goal) {
    if (goal.change === undefined && goal.s === at.s && board.cell(goal.i) === at.p) {
      post = at;
      return stay('watch');
    }
    stats.errands++;
    idle++;
    mood = 'look';
    return begin(journey(goal));
  }
  /** The way to a lookout, and the change of shape in the middle of which there is a view. */
  function journey(goal) {
    const from = { s: goal.s, p: board.cell(goal.i) },
      change = board.edges[goal.change],
      way = goal.k ? route(trip, certainty(), goal, tick) : [];
    post = from;
    if (change)
      way.push({
        t: tick + goal.k,
        d: change.ticks,
        kind: 'change',
        edge: change.edge,
        from,
        to: { ...from, s: change.to },
      });
    return way;
  }

  /* Acting */
  const steps = [],
    people = guests.list.length ? [] : null,
    falls = [];
  /** Do one step in the real world. Returns what went wrong. */
  function act(step) {
    const cells = swept(lib, step),
      body = occupied(lib, step.from),
      asked = demands(lib, step);
    steps.push({ ...step, t: tick, why: mood });
    for (let u = 0; u < step.d; u++) {
      if (people) {
        const row = body.reduce((a, c) => a + Math.floor(c / W), 0) / body.length;
        guests.choose(new Set(cells), row);
        people.push(guests.list.map((g) => [g.x, g.y, g.dx, g.dy]));
      }
      const real = table.symbols(tick);
      if (asked.some(([c, may]) => !((may >> real[c]) & 1))) return 'hit';
      look();
      lastPlace = at;
      for (const entry of log[log.length - 1]) latest[entry >> 4] = entry & 15;
      guests.move();
      tick++;
    }
    if (uneven && !stands(lib, step.to, ground)) return 'fell';
    if (step.kind !== 'wait') {
      busyAt = tick;
      // When it moves on after a stop and knows of somebody, it draws a new number.
      if (company.size && arrived < tick - step.d) draw();
      at = step.to;
      arrived = tick;
      if (post && post.p === at.p && post.s === at.s) post = at;
    }
    if (uneven)
      for (const c of cells)
        if (ground[c] === CRACKED && !inside(c)) {
          ground[c] = HOLE;
          memory.ground[c] = HOLE;
          hollow(c);
          falls.push([c, tick]);
          if (uses[c] > tick) replan();
        }
    const counts = { wait: 'waits', drive: 'drives', ride: 'rides', change: 'changes' };
    stats[counts[step.kind]] += step.kind === 'wait' ? step.d : 1;
    return null;
  }
  function finish(why) {
    return {
      world: { kind: world.kind, seed: world.seed },
      ok: why === 'reached',
      why,
      ticks: tick,
      options: o,
      steps,
      plans,
      people,
      falls,
      stats: { ...stats, restarts: memory.restarts },
      log,
      memory: { first, proven, moved },
    };
  }
  /** Everything that can be seen from any certain place with a certain way back. */
  function fathom() {
    const cycle = table.periods.reduce(together, 1),
      /** Times at which the robot may set out, one stride apart. */
      starts = Math.ceil(Math.min(cycle, DISTANT) / STRIDE),
      /**
       * The robot can be in the same place whole cycles later and see the same thing. After
       * this many cycles that brings no new beat of any rhythm.
       */
      turns = Math.max(...Array.from({ length: o.bound }, (_, k) => (k + 1) / gcd(k + 1, cycle))),
      /** Looks that are in the memory already, by tick and cell. */
      noted = new Uint8Array(N * Math.min(cycle, DISTANT + FAR)),
      sights = new Map(),
      /** Places from which a cell can really be seen. */
      sight = (c) => {
        if (!sights.has(c)) {
          const out = board.make();
          for (const b of view(c, dark)) board.set(out, b);
          sights.set(c, out);
        }
        return sights.get(c);
      },
      /** Write down everything that is new. Returns whether there was anything. */
      gather = (deep = false) => {
        known = backed = scanned = -1;
        scope = span = 0;
        scan(FAR);
        if (deep) between();
        const list = [];
        for (let c = 0; c < N; c++) if (!closed(c)) list.push(c);
        let fresh = false;
        for (let k = 0; k <= FAR; k++) {
          const truth = table.symbols(tick + k),
            seen = list.filter((c) => {
              const from = sight(c);
              for (let i = 0; i < board.size; i++)
                if (from[i] & eyes[k * board.size + i]) return true;
              return false;
            });
          for (const c of seen)
            if (first[c] < 0) {
              discover(c, 0);
              fresh = true;
            }
          const slot = N * ((tick + k) % cycle),
            looks = seen.filter((c) => !memory.blocks(c) && !noted[slot + c]);
          for (let j = 0; j < turns && looks.length; j++) {
            const now = tick + k + j * cycle;
            memory.clock(now);
            for (const c of looks) if (memory.note(c, now, truth[c])) fresh = true;
          }
          for (const c of looks) noted[slot + c] = 1;
        }
        return fresh;
      };
    look();
    stats.starts = starts;
    stats.whole = cycle <= DISTANT;
    // Set out from all safe places at once, and do so again whenever there are more of them
    // or anything new was seen. Both can only grow, so this ends. What a robot can do from
    // one safe place does not depend on where else it could have gone. Whatever is new counts
    // for every start, so the end is a round of all starts that brings nothing.
    camps = lib.list.map(() => board.make());
    let why = 'no way';
    for (let quiet = 0, j = 0; quiet < starts; ) {
      tick = j * STRIDE;
      let grew = false;
      do while (gather()) grew = true;
      while (gather(true));
      const goal = lib.compact;
      for (let k = 0; k <= FAR; k++)
        if (trip.has(goal, k) && has(trip.rows[goal], k * board.size, end)) why = 'reached';
      if (why === 'reached') break;
      for (const [s, camp] of camps.entries())
        for (let i = 0; i < board.size; i++) {
          const all = (camp[i] | safe[s][i]) >>> 0;
          if (all !== camp[i]) grew = true;
          camp[i] = all;
        }
      quiet = grew ? 0 : quiet + 1;
      if (!grew) j = (j + 1) % starts;
    }
    tick = 0;
    return finish(why);
  }
  if (o.mind === 'limit') return fathom();
  /** Last tick at which a careless robot had a plan. */
  let hopeful = 0;
  while (tick < o.limit) {
    if (atGoal(at)) return finish('reached');
    report(tick, 'Tick ' + tick);
    const from = performance.now(),
      step = decide(),
      ms = performance.now() - from;
    stats.ms += ms;
    stats.slowest = Math.max(stats.slowest, ms);
    if (typeof step === 'string') return finish(step);
    const wrong = act(step);
    if (wrong) return finish(wrong);
    if (path || careful) hopeful = tick;
    else if (tick - hopeful > PERSIST) return finish('no way');
  }
  return finish('time');
}

/**
 * Can any robot do it that never takes a risk? This one stands at every safe place and
 * at every certain lookout at once, for as long as it likes. If even that is not enough
 * to find a certain way, no careful robot with the same eyes will ever cross, unless it
 * needs more than STRIDE ticks from one safe place to the next. If the rhythms take longer
 * than DISTANT ticks to begin again together, a later start might still work. Then
 * stats.whole is false. It leaves out all guests.
 */
const limit = (world, options = {}) => explore(world, { ...options, mind: 'limit' });

module.exports = { defaults, minds, explore, limit, sees };
