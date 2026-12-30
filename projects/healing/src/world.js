/* The world. It moves the modules, lets them feel and read, and refuses everything that a real cube
 * could not do. It never tells a module anything that this module could not feel or read by itself. */
'use strict';
const { DIR, STEP, drawing, pack } = require('./places'),
  program = require('./module');
const { EMPTY, REST, PASS, WALL, DEAD } = program;

/** @typedef {{ id: number, m: any, cell: number[], key: number, path: number[][] | null, eyes: any,
 *   from: Int32Array, slots: number[], hold: number[], pair: any[], views: any[], due: number, air: number,
 *   sum: number }} Unit
 * pair: two boards that take turns. views: what is read from either of them. due: the last round in which
 * something can change. air: the same for distances alone, sum: and for the numbers of those at home. */

const at = (cell) => pack(cell[0], cell[1], cell[2]);
/**
 * So far one can put a module or a flag, in cells from the middle of the world. Then no two cells that a robot can reach
 * or name are more than 8,191 apart, and every one of them has a number of its own for `pack`.
 */
const LIMIT = 3000,
  within = (cell) => cell.every((v) => Math.abs(v) <= LIMIT),
  edge = () => Error(`The world ends ${LIMIT} cells from its middle.`);

class World {
  /**
   * @param {{ talk?: number, loss?: number, seed?: number, record?: boolean, tape?: boolean,
   *   mind?: any }} [options]
   * talk: rounds of messages before the moves are agreed. loss: share of readings that fail. record: keep a
   * diary of all that happens. tape: also keep everything that the modules feel, read and write. mind: the
   * program that runs in every module.
   */
  constructor({
    talk = 24,
    loss = 0,
    seed = 1,
    record = false,
    tape = false,
    mind = program,
  } = {}) {
    this.talk = talk;
    this.loss = loss;
    this.seed = seed;
    this.record = record;
    this.mind = mind;
    this.time = 0;
    /** @type {Unit[]} */
    this.units = [];
    /** @type {Map<number, Unit>} */
    this.cells = new Map();
    /** Modules that neither move nor answer any more, by their cells. @type {Map<number, Unit>} */
    this.dead = new Map();
    /** @type {any[]} */
    this.boards = [];
    this.next = 0;
    this.version = 0;
    this.noise = Math.imul(seed + 7, 0x9e3779b1) >>> 0 || 1;
    /** @type {any[]} */
    this.log = [];
    /** @type {any[] | null} */
    this.tape = tape ? [] : null;
    this.count = { steps: 0, slides: 0, wraps: 0, peak: 0, reads: 0, alarms: 0 };
  }
  random() {
    this.noise ^= this.noise << 13;
    this.noise ^= this.noise >>> 17;
    this.noise ^= this.noise << 5;
    return (this.noise >>> 0) / 2 ** 32;
  }
  note(what, more) {
    if (this.record) this.log.push({ t: this.time, what, ...more });
  }

  /* From outside */

  /** Put new modules into the world. They know nothing, and nobody knows them. */
  add(cells) {
    const booked = new Set(this.units.flatMap((u) => (u.path ?? []).map(at))),
      keys = cells.map(at);
    if (new Set(keys).size < keys.length || keys.some((key) => this.there(key) || booked.has(key)))
      throw Error('There is no room for the new modules.');
    if (cells.some((cell) => cell[2] < 0)) throw Error('A module cannot be below the floor.');
    if (!cells.every(within)) throw edge();
    const ids = cells.map((cell, i) => {
      const id = this.next++,
        eyes = {
          face: new Uint8Array(6),
          /** Was the contact at this face interrupted since the last tick? */
          swap: new Uint8Array(6),
          look: new Uint8Array(36),
          /** Does a chain of dead modules lead from this face down to the floor? */
          wire: new Uint8Array(6),
          touch: new Array(6).fill(null),
          across: new Array(36).fill(null),
        },
        unit = {
          id,
          m: this.mind.born(id, this.seed),
          cell: [...cell],
          key: keys[i],
          path: null,
          eyes,
          from: new Int32Array(42).fill(-1),
          slots: [],
          hold: [],
          pair: [new this.mind.Board(), new this.mind.Board()],
          views: [0, 1].map(() => ({
            touch: new Array(6).fill(null),
            across: new Array(36).fill(null),
          })),
          due: 0,
          air: 0,
          sum: 0,
        };
      this.units.push(unit);
      this.cells.set(unit.key, unit);
      return id;
    });
    this.note('add', { ids, cells: cells.map((cell) => [...cell]) });
    this.settle();
    return ids;
  }
  /** Tell a wish to one module, which passes it on. The goal is a place on the floor. */
  wish(shape, id = this.units[0].id, goal = null) {
    if (goal && !within(goal)) throw edge();
    const { m, cell, path } = this.units.find((u) => u.id === id),
      version = ++this.version,
      // In the middle of a wrap a module still counts from the cell in which the move has begun.
      way = path ? DIR[m.want.e] : [0, 0];
    m.wish = {
      version,
      shape,
      goal: goal && [0, 1].map((k) => [m.x, m.y][k] + goal[k] - cell[k] + way[k]),
    };
    this.note('wish', { id, version, shape, goal: goal && [...goal] });
    return version;
  }
  /** Who is in this cell, dead or alive? */
  there(key) {
    return this.cells.get(key) ?? this.dead.get(key);
  }
  /** Modules break off. Whoever is on the move and loses its support is lost, too. */
  remove(ids) {
    const gone = new Set(ids);
    if (!gone.size) return [];
    for (const u of this.units) if (u.path && u.hold.some((id) => gone.has(id))) gone.add(u.id);
    for (const u of this.units) if (gone.has(u.id)) this.cells.delete(u.key);
    for (const u of this.dead.values()) if (gone.has(u.id)) this.dead.delete(u.key);
    this.units = this.units.filter((u) => !gone.has(u.id));
    this.note('remove', { ids: [...gone] });
    return [...gone, ...this.settle()];
  }
  /**
   * Modules die. They stay where they are and hold on to whatever they touch, but they never move, think or answer
   * again. Whoever is just carried by one of them breaks off.
   */
  kill(ids) {
    const gone = new Set(ids);
    if (!this.units.some((u) => gone.has(u.id))) return [];
    const loose = this.units
        .filter((u) => u.path && !gone.has(u.id) && u.hold.some((id) => gone.has(id)))
        .map((u) => u.id),
      lost = loose.length ? this.remove(loose) : [],
      // What breaks off can bring something down, and that can hit one of those who are about to die.
      list = this.units.filter((u) => gone.has(u.id));
    if (!list.length) return lost;
    for (const u of list) {
      this.cells.delete(u.key);
      this.dead.set(u.key, Object.assign(u, { path: null, hold: [] }));
    }
    this.units = this.units.filter((u) => !gone.has(u.id));
    this.note('dead', { ids: list.map((u) => u.id) });
    return [...lost, ...this.settle()];
  }
  /** Take some modules and move them, for example to cut a robot in two or to bring two together. */
  push(ids, [x, y, z]) {
    const own = new Set(ids),
      // Whoever is on the move goes along with its carriers. If they are torn apart, it is lost.
      torn = this.units.filter((u) => u.path && own.has(u.hold[0]) !== own.has(u.hold[1])),
      tornSet = new Set(torn),
      part = this.units.filter((u) => !tornSet.has(u) && own.has(u.path ? u.hold[0] : u.id));
    if (!this.fits(part, [x, y, z], tornSet))
      throw Error('There is no room to move these modules.');
    if (!part.every(({ cell }) => within([cell[0] + x, cell[1] + y, cell[2] + z]))) throw edge();
    const lost = torn.length ? this.remove(torn.map((u) => u.id)) : [];
    this.shift(part, [x, y, z], 'push');
    return [...lost, ...this.settle()];
  }
  /** Is there room for these modules if they move by that much? */
  fits(part, [x, y, z], ignore = null) {
    const own = new Set(part),
      step = x * STEP[0] + y * STEP[2] + z * STEP[4];
    return part.every((u) => {
      const other = this.there(u.key + step);
      return u.cell[2] + z >= 0 && (!other || own.has(other) || ignore?.has(other));
    });
  }
  /** @param {Unit[]} part @param {number[]} by @param {string} what */
  shift(part, by, what) {
    const move = (cell) => cell.map((v, k) => v + by[k]),
      homes = part.map((u) => (this.dead.get(u.key) === u ? this.dead : this.cells));
    part.forEach((u, i) => homes[i].delete(u.key));
    part.forEach((u, i) => {
      u.cell = move(u.cell);
      u.key = at(u.cell);
      if (u.path) u.path = u.path.map(move);
      homes[i].set(u.key, u);
    });
    this.note(what, { ids: part.map((u) => u.id), by });
  }
  /** After every blow: what hangs in the air falls down, and whoever is on the move and blocked breaks off. */
  settle() {
    // The lowest one first, so nobody falls through somebody else.
    const [loose] = this.loose();
    if (loose) {
      const { part, height } = loose,
        own = new Set(part),
        below = (u, k) => this.there(u.key + k * STEP[5]),
        meets = (k) =>
          part.some((u) => !u.path && below(u, k) && !own.has(below(u, k)) && !below(u, k).path);
      let by = 1;
      while (by < height && !meets(by + 1)) by++;
      // It crushes whoever is just moving below it, and its own modules on the move if they are in between.
      const crushed = new Set();
      for (const u of part)
        for (let k = 1; k <= by; k++) {
          const other = below(u, k);
          if (u.path && (u.cell[2] < k || (other && !own.has(other)))) crushed.add(u.id);
          else if (other?.path && !own.has(other)) crushed.add(other.id);
        }
      if (crushed.size) return this.remove(crushed);
      this.shift(part, [0, 0, -by], 'fall');
      return this.settle();
    }
    const booked = new Set(),
      lost = [];
    for (const u of this.units) {
      if (!u.path) continue;
      const keys = u.path.map(at);
      if (keys.some((key, i) => u.path[i][2] < 0 || this.there(key) || booked.has(key)))
        lost.push(u.id);
      else for (const key of keys) booked.add(key);
    }
    return lost.length ? this.remove(lost) : [];
  }
  /** Whatever has lost its hold in the middle of the work falls, but only as far as nobody on the move is below. */
  drop() {
    const booked = new Set();
    for (const u of this.units)
      if (u.path) for (const cell of [u.cell, ...u.path]) booked.add(at(cell));
    for (const { part, height } of this.loose()) {
      const own = new Set(part),
        // Whoever hangs on it on the move comes along.
        cells = part.flatMap((u) => [u.cell, ...(u.path ?? [])]),
        mine = new Set(cells.map(at)),
        free = (k) =>
          cells.every((cell) => {
            const next = at(cell) + k * STEP[5],
              other = this.there(next);
            return (
              cell[2] >= k && (mine.has(next) || (!booked.has(next) && (!other || own.has(other))))
            );
          });
      let by = 0;
      while (by < height && free(by + 1)) by++;
      if (!by) continue;
      this.shift(part, [0, 0, -by], 'fall');
      return this.drop();
    }
  }
  /** Everything that does not stand on the floor, the lowest one first. The dead hold on to whatever they touch. */
  loose() {
    return this.parts(true)
      .map((part) => ({
        part,
        height: Math.min(...part.map((u) => (u.path ? Infinity : u.cell[2]))),
      }))
      .filter(({ height }) => height > 0)
      .sort((a, b) => a.height - b.height);
  }
  /**
   * The connected pieces. Somebody on the move belongs to whoever holds it.
   * @param {boolean} [dead] together with the dead, which hold on to them
   * @returns {Unit[][]}
   */
  parts(dead = false) {
    const seen = new Set(),
      home = new Map(),
      list = [];
    for (const start of dead ? [...this.units, ...this.dead.values()] : this.units) {
      if (start.path || seen.has(start)) continue;
      const part = [start];
      seen.add(start);
      for (const u of part) {
        home.set(u.id, part);
        for (const step of STEP) {
          const other = dead ? this.there(u.key + step) : this.cells.get(u.key + step);
          if (other && !other.path && !seen.has(other)) {
            seen.add(other);
            part.push(other);
          }
        }
      }
      list.push(part);
    }
    for (const u of this.units) if (u.path) home.get(u.hold[0]).push(u);
    return list;
  }

  /* Time */

  tick() {
    const { time, loss, mind } = this,
      list = this.units.filter((u) => !u.path);
    this.feel(list);
    const film = this.tape && { t: time, felt: list.map(sense), rounds: [] };
    for (const u of list) {
      const { name } = u.m;
      mind.wake(u.m, u.eyes, time);
      if (u.m.name === name) continue;
      this.count.alarms++;
      this.note('alarm', { id: u.id });
    }
    if (loss || film) this.carefully(list, film);
    else this.quickly(list);
    if (film) this.tape.push(film);
    const booked = new Set();
    for (const u of this.units) if (u.path) for (const c of u.path) booked.add(at(c));
    for (const u of list) if (u.m.off) this.go(u, booked);
    const movers = this.units.filter((u) => u.path);
    this.count.peak = Math.max(this.count.peak, movers.length);
    for (const u of movers) this.cells.delete(u.key);
    for (const u of movers) {
      u.cell = u.path.shift();
      u.key = at(u.cell);
      if (this.cells.has(u.key)) throw Error(`Two modules in cell ${u.cell} at ${time}`);
      this.cells.set(u.key, u);
      if (!u.path.length) this.arrive(u);
    }
    this.time++;
    if (this.dead.size) this.drop();
  }
  /** All rounds of a tick, if readings can fail or somebody films them. Then old boards are still needed. */
  carefully(list, film) {
    const { time, loss, talk, mind } = this;
    for (let r = 0; r < talk + mind.SHAKE; r++) {
      const read = [];
      for (const { id, eyes, from, slots } of list)
        for (const k of slots) {
          if (loss && this.random() < loss) continue;
          const board = this.boards[from[k]];
          if (!board) continue;
          this.count.reads++;
          if (k < 6) eyes.touch[k] = board;
          else eyes.across[k - 6] = board;
          if (film) read.push([id, k, from[k]]);
        }
      const boards = [];
      for (const u of list) boards[u.id] = mind.think(u.m, u.eyes, r, talk, time);
      this.boards = boards;
      if (film) film.rounds.push({ read, boards: [...boards] });
    }
  }
  /**
   * The same if every reading works. It saves work in two ways, and nobody can tell the difference.
   *
   * Nobody needs a board any more that is two rounds old. So every module has two boards that take turns, and
   * who reads what is settled once for the whole tick.
   *
   * A module that has changed nothing in a round, waits for no moment and reads the same as before would
   * change nothing in the next round either. So it is not asked again until something around it changes. Mostly
   * these are only the distances to open places, and then it only has to smell.
   */
  quickly(list) {
    const { time, talk, mind, boards, count } = this,
      rounds = talk + mind.SHAKE,
      /** @type {Unit[]} */
      units = [];
    for (const u of list) {
      units[u.id] = u;
      // The board that can still be read is written last.
      if (u.pair[0] === boards[u.id]) u.pair.reverse();
      count.reads += (rounds - 1) * u.slots.length;
    }
    /** Where to read the boards of one side. In the first round there are still those of the last tick. */
    const view = ({ views, slots, from }, side, old) => {
      const { touch, across } = views[side];
      touch.fill(null);
      across.fill(null);
      for (const k of slots) {
        const board = old ? boards[from[k]] : units[from[k]].pair[side];
        if (!board) continue;
        if (k < 6) touch[k] = board;
        else across[k - 6] = board;
        if (old) count.reads++;
      }
    };
    for (let r = 0; r < rounds; r++) {
      const side = r % 2,
        // At the start and when the agreement begins, everybody is asked.
        all = r < 3 || (r >= talk && r < talk + 3);
      for (const u of list) {
        if (r < 3) view(u, 1 - side, !r);
        const full = all || u.due >= r;
        if (!full && u.air < r && u.sum < r) continue;
        const { m, eyes, pair, slots, from } = u;
        eyes.touch = u.views[1 - side].touch;
        eyes.across = u.views[1 - side].across;
        const last = pair[1 - side],
          board = full
            ? mind.think(m, eyes, r, talk, time, pair[side])
            : mind.sniff(m, eyes, pair[side], u.air >= r, u.sum >= r);
        if (r < 2) continue;
        // Whoever can be read can also read. Most of a board is only read by those who touch it.
        const seems = !full || board.seems(last);
        if (!seems || !board.same(last)) {
          u.due = r + 1;
          for (const k of slots) if (k < 6 || !seems) units[from[k]].due = r + 1;
          // The others may still have new distances to read.
          if (seems && !board.smells(last))
            for (const k of slots) if (k > 5) units[from[k]].air = r + 1;
        } else {
          if (m.want || m.held > m.shown) u.due = r + 1;
          if (!board.smells(last)) {
            u.air = r + 1;
            for (const k of slots) units[from[k]].air = r + 1;
          }
          if (board.counts(last)) continue;
          // Only the one on whom it hung at that moment wants to know this.
          u.sum = r + 1;
          for (const { up } of board.tally)
            if (from[up] >= 0 && up < 6) units[from[up]].sum = r + 1;
        }
      }
    }
    this.boards = [];
    for (const u of list) {
      u.due = u.air = u.sum = 0;
      this.boards[u.id] = u.pair[(rounds - 1) % 2];
      // What everybody has read last, also those who had nothing to do in the last round
      u.eyes.touch = u.views[rounds % 2].touch;
      u.eyes.across = u.views[rounds % 2].across;
    }
  }
  /** What does every face feel, and who can be seen across an empty cell? @param {Unit[]} list */
  feel(list) {
    const { dead } = this,
      wired = this.wired();
    for (const u of list) {
      const { eyes, from, key, cell } = u;
      u.slots = [];
      const link = (k, other) => {
        const id = other ? other.id : -1,
          swap = from[k] !== id;
        if (k < 6) eyes.swap[k] = swap ? 1 : 0;
        if (swap) {
          from[k] = id;
          if (k < 6) eyes.touch[k] = null;
          else eyes.across[k - 6] = null;
        }
        if (id >= 0) u.slots.push(k);
      };
      for (let f = 0; f < 6; f++) {
        const other = this.cells.get(key + STEP[f]);
        eyes.face[f] = other
          ? other.path
            ? PASS
            : REST
          : f === 5 && !cell[2]
            ? WALL
            : dead.has(key + STEP[f])
              ? DEAD
              : EMPTY;
        eyes.wire[f] = eyes.face[f] === DEAD && wired.has(key + STEP[f]) ? 1 : 0;
        link(f, eyes.face[f] === REST ? other : null);
        for (let g = 0; g < 6; g++) {
          const open = eyes.face[f] === EMPTY && g !== (f ^ 1),
            seen = open && this.cells.get(key + STEP[f] + STEP[g]);
          eyes.look[f * 6 + g] = seen
            ? seen.path
              ? PASS
              : REST
            : open && dead.size && dead.has(key + STEP[f] + STEP[g])
              ? DEAD
              : EMPTY;
          link(6 + f * 6 + g, seen && !seen.path ? seen : null);
        }
      }
    }
  }
  /** The cells of all dead modules from which a chain of dead ones leads down to the floor. */
  wired() {
    const list = new Set();
    for (const [key, { cell }] of this.dead) if (!cell[2]) list.add(key);
    for (const key of list)
      for (const step of STEP) if (this.dead.has(key + step)) list.add(key + step);
    return list;
  }
  /** Start a move, but only if it is possible. @param {Unit} u @param {Set<number>} booked */
  go(u, booked) {
    const { d, e, turn } = u.m.want,
      next = (...list) => list.reduce((cell, k) => cell.map((x, i) => x + DIR[k][i]), u.cell),
      rests = (cell) => {
        const other = this.cells.get(at(cell));
        return other && !other.path && !other.m.off ? other : null;
      },
      a = rests(next(d)),
      b = turn ? a : rests(next(d, e)),
      path = turn ? [next(e), next(d, e)] : [next(e)],
      stop = (why) => {
        throw Error(`Module ${u.id} at ${this.time}: ${why}`);
      };
    if (!a || !b) stop('nobody carries it');
    for (const cell of path) {
      const k = at(cell);
      if (this.there(k) || cell[2] < 0) stop('the way is blocked');
      if (booked.has(k)) stop('somebody else wants the same cell');
    }
    for (const cell of path) booked.add(at(cell));
    this.note('move', {
      id: u.id,
      from: u.cell,
      to: path[path.length - 1],
      via: turn ? path[0] : null,
    });
    u.path = path;
    u.hold = [b.id, a.id];
    // It remembers what it has read last.
    const { touch, across } = u.eyes;
    u.eyes.touch = touch.map((board) => board && { ...board });
    u.eyes.across = across.map((board) => board && { ...board });
    this.count.steps += path.length;
    this.count[turn ? 'wraps' : 'slides']++;
  }
  /** @param {Unit} u */
  arrive(u) {
    const [holder] = u.hold;
    u.path = null;
    u.hold = [];
    this.mind.land(u.m, u.eyes);
    // What it wrote and read in the old place does not count here.
    this.boards[u.id] = null;
    u.from.fill(-1);
    u.from[u.m.up] = holder;
    u.eyes.touch.fill(null);
    u.eyes.across.fill(null);
  }

  /* For whoever watches */

  /** Is everybody of this piece where the plan wants it, and does nobody know a newer wish? @param {Unit[]} part */
  ready(part) {
    const { plan } = part[0].m;
    return (
      plan !== null &&
      !plan.on &&
      plan.n === part.length &&
      part.every(
        ({ path, m }) =>
          !path && m.go && m.set && m.plan.n === plan.n && m.wish?.version === plan.version,
      ) &&
      this.filled(part[0]) !== null
    );
  }
  /** A piece is done if everybody rests in the right place of the shape. @param {Unit[]} part */
  done(part) {
    return !part[0].m.plan?.hang && this.ready(part);
  }
  /**
   * A piece is stranded if it hangs on somebody dead and all of it together does not reach the floor. It has nothing
   * to do any more, but it is not done. @param {Unit[]} part
   */
  stranded(part) {
    return part[0].m.plan?.hang === true && this.ready(part);
  }
  /** The dead modules that fill a place in the shape of this robot, or null if one of them is not there any more. */
  filled({ cell, m }) {
    const { plan } = m,
      list = [];
    if (plan.hang || plan.size === plan.n) return list;
    for (const [x, y, z] of drawing(plan.shape, plan.size, plan.base).cells) {
      const key = pack(
        x + plan.x - m.x + cell[0],
        y + plan.y - m.y + cell[1],
        z + plan.z - m.z + cell[2],
      );
      if (this.cells.has(key)) continue;
      const other = this.dead.get(key);
      if (!other) return null;
      list.push(other.id);
    }
    return list;
  }
  /** Write down that these pieces claim to be done, for the auditor. */
  claim() {
    const parts = this.parts(),
      list = parts.filter((part) => this.done(part));
    for (const part of parts)
      if (this.stranded(part)) this.note('stranded', { ids: part.map((u) => u.id) });
    for (const part of list) {
      const { plan } = part[0].m,
        dead = this.filled(part[0]);
      this.note('done', {
        ids: part.map((u) => u.id),
        version: plan.version,
        base: plan.base,
        ...(dead?.length && { dead }),
      });
    }
    return list.length;
  }
}
/** What a module feels, for the tape. */
const sense = ({ id, eyes: { face, swap, look, wire } }) => ({
  id,
  face: [...face],
  swap: [...swap],
  look: [...look],
  wire: [...wire],
});

module.exports = { World, LIMIT };
