/* Independent replay of a diary of the swarm.
 *
 * It was written from part A of RULES.md alone and shares no code with the modules or with the world.
 * It keeps its own copy of all modules, moves them as the diary says, and stops at the first entry that
 * breaks a rule. It can follow a running world entry by entry, so the page uses it too and needs
 * nothing from Node. */
'use strict';

const SIDES = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];
const KINDS = new Set('add wish remove dead push fall move alarm done stranded'.split(' '));

/** Says which rule is broken (`code`, see RULES.md, section 9), when, and by which module. */
class AuditError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {number} [moment]
   * @param {number} [id]
   */
  constructor(code, message, moment, id) {
    super(message);
    this.name = 'AuditError';
    this.code = code;
    this.moment = moment;
    this.id = id;
  }
}

/** So many ideas of where one goal is are followed for every wish. Beyond that any place will do. */
const IDEAS = 256,
  /** Whoever stands so close to the place of a shape is in its way. */
  NEAR = 3;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  less = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  far = (a, b) => less(a, b).reduce((sum, x) => sum + Math.abs(x), 0),
  title = (cell) => `(${cell.join(', ')})`,
  isCell = (c) => Array.isArray(c) && c.length === 3 && c.every(Number.isSafeInteger);

/**
 * @typedef {{ id: number, cell: number[], move: Move | null, dead: boolean, told: number, news: News }} Module a
 *   module at the current moment. In the middle of a wrap, `cell` is the corner cell. told: the newest wish that it
 *   knows for sure.
 * @typedef {{ aims: Map<number, Set<string> | null>, moved: boolean }} News everything that can have reached a module by
 *   touch: the numbers of all wishes, and for each of them the places at which its goal can be in the mind of the
 *   module. Text, or "" if there is no goal. Null if there are too many. moved: it has been carried after somebody had
 *   died, and does not know that. So it can be wrong about where the dead are.
 * @typedef {{ from: number[], to: number[], via: number[] | null, begin: number, end: number,
 *   pivot: number }} Move
 */

/** Whoever has just been switched on has heard nothing. @type {News} */
const NOTHING = { aims: new Map(), moved: false };

class Auditor {
  /** @param {(shape: any, n: number, base?: number) => number[][] | null} shapeOf the shape maker, or null if it refuses */
  constructor(shapeOf) {
    this.shapeOf = shapeOf;
    /** @type {Map<number, Module>} */
    this.modules = new Map();
    /** Who is in which cell at this moment? Cells are written as text. @type {Map<string, Module>} */
    this.cells = new Map();
    this.known = new Set();
    /** All wishes by their numbers. @type {Map<number, any>} */
    this.wishes = new Map();
    /** All cells in which somebody dead has ever been. @type {Map<string, number[]>} */
    this.graves = new Map();
    this.moment = 0;
    /** The moves of the current tick. @type {{ module: Module, move: Move }[]} */
    this.starts = [];
    /** @type {Set<Module>} */
    this.starting = new Set();
    this.version = 0;
    this.numbers = {
      added: 0,
      removed: 0,
      dead: 0,
      moves: 0,
      slides: 0,
      wraps: 0,
      steps: 0,
      falls: 0,
      alarms: 0,
      done: 0,
      /** So many of them stand beside their goal, because somebody dead was in the way. */
      beside: 0,
      stranded: 0,
      ticks: 0,
      most: 0,
    };
  }

  /** @returns {never} */
  fail(code, message, id = undefined) {
    throw new AuditError(code, `Moment ${this.moment}: ${message}`, this.moment, id);
  }
  /** @returns {Module} */
  find(id, what) {
    const module = this.modules.get(id);
    if (!module) this.fail('input', `${what} names module ${id}, which does not exist.`, id);
    return module;
  }
  group(ids, what) {
    if (!Array.isArray(ids) || !ids.length || new Set(ids).size < ids.length)
      this.fail('input', `${what} needs a list of different modules.`);
    return ids.map((id) => this.find(id, what));
  }

  /**
   * Go through some more entries, and then on to a moment.
   * @param {any[]} entries
   * @param {number} [moment]
   */
  take(entries, moment = this.moment) {
    if (!Array.isArray(entries)) this.fail('input', 'The diary has to be a list.');
    for (const entry of entries) {
      if (entry === null || typeof entry !== 'object' || !KINDS.has(entry.what))
        this.fail('input', 'There is an entry of an unknown kind.');
      const { t, what } = entry;
      if (!Number.isSafeInteger(t) || t < this.moment)
        this.fail('input', `An entry of the kind "${what}" is not in the order of time.`);
      while (this.moment < t) this.tick();
      if (this.starts.length && what !== 'move')
        this.fail('input', `"${what}" comes after the first move of the same tick.`);
      this[what](entry);
    }
    if (!Number.isSafeInteger(moment) || moment < this.moment)
      this.fail('input', 'The diary goes on after its end.');
    while (this.moment < moment) this.tick();
    return this;
  }

  /* From outside */

  add({ ids, cells }) {
    if (!Array.isArray(ids) || !Array.isArray(cells) || !ids.length || ids.length !== cells.length)
      this.fail('input', 'New modules need as many cells as names.');
    const booked = this.booked();
    ids.forEach((id, i) => {
      if (!Number.isSafeInteger(id) || id < 0 || this.known.has(id))
        this.fail('input', `The name ${id} is not free.`, id);
      if (!isCell(cells[i])) this.fail('input', `Module ${id} gets no proper cell.`, id);
      const cell = [...cells[i]],
        key = String(cell);
      if (cell[2] < 0) this.fail('room', `Module ${id} is put below the floor.`, id);
      if (this.cells.has(key) || booked.has(key))
        this.fail('room', `Module ${id} is put into ${title(cell)}, which is taken.`, id);
      const module = { id, cell, move: null, dead: false, told: 0, news: NOTHING };
      this.known.add(id);
      this.modules.set(id, module);
      this.cells.set(key, module);
      this.numbers.added++;
    });
  }
  /** Cells to which somebody is under way. */
  booked() {
    const moves = [...this.modules.values()]
      .map(({ move }) => move)
      .filter((move) => move !== null);
    return new Set(moves.map(({ to }) => String(to)));
  }
  wish({ id, version, shape, goal }) {
    const module = this.find(id, 'A wish');
    if (module.dead) this.fail('input', `Module ${id} is dead and hears no wish.`, id);
    if (!Number.isSafeInteger(version) || version <= this.version)
      this.fail('input', 'Every wish needs a higher number than the one before.');
    if (shape === null || typeof shape !== 'object') this.fail('input', 'A wish needs a shape.');
    if (
      goal !== null &&
      !(Array.isArray(goal) && goal.length === 2 && goal.every(Number.isSafeInteger))
    )
      this.fail('input', 'The goal of a wish has to be a place on the floor.');
    this.version = version;
    this.wishes.set(version, shape);
    module.told = version;
    const aims = new Map(module.news.aims).set(version, new Set([goal ? String(goal) : '']));
    module.news = { ...module.news, aims };
  }
  /** Whoever touches somebody in this tick can have read all that the other one knows. */
  spread(pieces) {
    for (const part of pieces) {
      const list = new Set(part.map(({ news }) => news));
      if (list.size < 2) continue;
      /** @type {News} */
      const all = { aims: new Map(), moved: [...list].some(({ moved }) => moved) };
      for (const { aims } of list)
        for (const [version, goals] of aims) {
          const known = all.aims.get(version);
          if (known === undefined) all.aims.set(version, goals);
          else if (known !== goals) {
            const both = known && goals && new Set([...known, ...goals]);
            all.aims.set(version, both && both.size <= IDEAS ? both : null);
          }
        }
      for (const module of part) module.news = all;
    }
  }
  remove({ ids }) {
    for (const module of this.group(ids, 'A loss')) {
      this.modules.delete(module.id);
      this.cells.delete(String(module.cell));
      this.numbers.removed++;
    }
  }
  /** Modules die where they are. Whoever is dead rests forever. */
  dead({ ids }) {
    for (const module of this.group(ids, 'A death')) {
      if (module.dead) this.fail('input', `Module ${module.id} dies twice.`, module.id);
      module.dead = true;
      module.move = null;
      this.graves.set(String(module.cell), module.cell);
      this.numbers.dead++;
    }
  }
  /** Move some modules by whole cells. */
  shift(list, by) {
    for (const module of list) this.cells.delete(String(module.cell));
    for (const module of list) {
      module.cell = add(module.cell, by);
      if (module.move) {
        const { from, to, via } = module.move;
        Object.assign(module.move, {
          from: add(from, by),
          to: add(to, by),
          via: via && add(via, by),
        });
      }
      const key = String(module.cell);
      if (module.cell[2] < 0)
        this.fail('room', `Module ${module.id} is pressed into the floor.`, module.id);
      if (this.cells.has(key))
        this.fail(
          'room',
          `Module ${module.id} is pressed into module ${this.cells.get(key).id}.`,
          module.id,
        );
      this.cells.set(key, module);
      if (module.dead) this.graves.set(key, module.cell);
    }
  }
  push({ ids, by }) {
    const list = this.group(ids, 'A push');
    if (!isCell(by) || !by.some(Boolean))
      this.fail('input', 'A push needs a direction in whole cells.');
    this.shift(list, by);
    // Nobody can feel being carried. So whatever these modules know of places is carried along.
    const moved = new Map();
    for (const module of list) {
      const { news } = module;
      if (!moved.has(news))
        moved.set(news, {
          aims: new Map(
            [...news.aims].map(([version, goals]) => [
              version,
              goals && new Set([...goals].map((goal) => goal && String(shifted(goal, by)))),
            ]),
          ),
          moved: news.moved || this.graves.size > 0,
        });
      module.news = moved.get(news);
    }
  }
  fall({ ids, by }) {
    const list = this.group(ids, 'A fall');
    if (!isCell(by) || by[0] || by[1] || by[2] >= 0)
      this.fail('input', 'A fall goes straight down by whole cells.');
    const piece = this.pieces(true).find((part) => part.includes(list[0])),
      pieceSet = piece && new Set(piece);
    if (!pieceSet || pieceSet.size !== list.length || !list.every((module) => pieceSet.has(module)))
      this.fail('fall', 'Only a whole piece can fall.');
    const own = new Set(list),
      lands = () =>
        list.some(({ cell, move }) => {
          const below = this.cells.get(String(add(cell, SIDES[5])));
          return !move && (!cell[2] || (below && !below.move && !own.has(below)));
        });
    for (let k = by[2]; k < 0; k++) {
      if (lands()) this.fail('fall', 'A piece falls although something is below it.');
      this.shift(list, SIDES[5]);
    }
    if (!lands() && !this.waits(list)) this.fail('fall', 'A piece stops falling in the air.');
    this.numbers.falls++;
  }
  /**
   * Is somebody on the move below these modules, or on the way there? Or would one of their own that still moves hit
   * something? Then they cannot fall yet.
   */
  waits(list) {
    const own = new Set(list),
      moves = [...this.modules.values()].filter(({ move }) => move),
      paths = new Set(
        moves
          .filter((module) => !own.has(module))
          .flatMap(({ cell, move }) => [String(cell), String(move?.to)]),
      ),
      below = (cell) => String(add(cell, SIDES[5]));
    return (
      list.some(({ cell }) => paths.has(below(cell))) ||
      moves.some(
        (module) =>
          own.has(module) &&
          [module.cell, /** @type {Move} */ (module.move).to].some((cell) => {
            const other = this.cells.get(below(cell));
            return !cell[2] || paths.has(below(cell)) || (other && !own.has(other));
          }),
      )
    );
  }
  alarm({ id }) {
    if (this.find(id, 'An alarm').dead) this.fail('input', `Module ${id} is dead.`, id);
    if (this.find(id, 'An alarm').move)
      this.fail('input', `Module ${id} raises an alarm while it moves.`, id);
    this.numbers.alarms++;
  }
  done({ ids, version, dead = [], base = ids.length + dead.length }) {
    const list = this.group(ids, 'A finished piece'),
      shape = this.wishes.get(version),
      piece = this.pieces().find((part) => part.includes(list[0])),
      pieceSet = piece && new Set(piece);
    if (!pieceSet || pieceSet.size !== list.length || !list.every((module) => pieceSet.has(module)))
      this.fail('shape', 'These modules are not a whole piece.');
    if (list.some(({ move }) => move)) this.fail('shape', 'Somebody still moves.');
    if (!list.some(({ news }) => news.aims.has(version)))
      this.fail('wish', `Nobody in this piece can know wish ${version}.`);
    if (list.some(({ told }) => told > version))
      this.fail('wish', `Somebody in this piece knows a newer wish than ${version}.`);
    // Dead modules that fill a place of the shape count as filled.
    const filled = dead.length ? this.group(dead, 'A finished piece') : [];
    if (filled.some((module) => !module.dead)) this.fail('shape', 'One of the dead is alive.');
    const n = list.length + filled.length;
    // An old drawing is good for as long as at most one in sixteen of its places is missing or new.
    if (base !== n && !(Number.isInteger(base) && base <= 2048 && 16 * Math.abs(n - base) <= base))
      this.fail('shape', `The drawing for ${base} modules is not meant for ${n}.`);
    const wanted = goal(this.shapeOf, shape, n, base),
      cells = pack([...list, ...filled].map(({ cell }) => cell)),
      missing = [...pack(wanted)].filter((cell) => !cells.has(cell));
    if (missing.length)
      this.fail(
        'shape',
        `The shape is not finished: ${missing.length} of its ${wanted.length} cells are empty.`,
      );
    if (list.some(({ cell }) => cell[2] < 0) || Math.min(...list.map(({ cell }) => cell[2])) > 0)
      this.fail('floor', 'The finished piece does not stand on the floor.');
    this.arrived(
      list,
      version,
      [...list, ...filled].map(({ cell }) => cell),
    );
    for (const module of list) module.told = version;
    this.numbers.done++;
  }
  /**
   * Does the finished piece stand at the goal of its wish? If somebody dead was in the way there, it may stand somewhere
   * else, but not far beyond the outermost of the dead. A module alone cannot move, so it may stand anywhere.
   */
  arrived(list, version, cells) {
    /** @type {Set<string>} */
    const goals = new Set();
    for (const { news } of list) {
      const some = news.aims.get(version);
      // There are too many ideas of where the goal is.
      if (some === null) return;
      for (const goal of some ?? []) goals.add(goal);
    }
    if (goals.has('') || list.length === 1) return;
    // A shape stands where the mean of its cells is, rounded to whole numbers.
    const middle = [0, 1].map((k) =>
      Math.round(cells.reduce((sum, cell) => sum + cell[k], 0) / cells.length),
    );
    if (goals.has(String(middle))) return;
    this.numbers.beside++;
    // Whoever has been carried away does not know any more where the dead are.
    if (list.some(({ news }) => news.moved)) return;
    if (![...goals].some((goal) => this.blocked(goal.split(',').map(Number), middle, cells)))
      this.fail(
        'goal',
        `The finished piece stands at ${title(middle)}, not at its goal, and nobody dead was in the way there.`,
        list[0].id,
      );
  }
  /** Was somebody dead ever in the way of this shape at its goal, or on all ways there? */
  blocked(goal, middle, cells) {
    const way = [goal[0] - middle[0], goal[1] - middle[1], 0],
      there = cells.map((cell) => add(cell, way)),
      [low, high] = box(there),
      size = Math.max(...high.map((v, k) => v - low[k])) + 2 * NEAR,
      graves = [...this.graves.values()],
      most = Math.max(
        0,
        ...graves.flatMap((cell) => [0, 1].map((k) => Math.abs(cell[k] - goal[k]))),
      ),
      feet = (list) => list.filter((cell) => !cell[2]);
    if (!graves.length || Math.max(...way.map(Math.abs)) > most + size) return false;
    return (
      graves.some((cell) => cell.every((v, k) => v >= low[k] - NEAR && v <= high[k] + NEAR)) ||
      feet(there).some((to) => !feet(cells).some((from) => this.joined(from, to)))
    );
  }
  /** Does a way over the floor lead from here to there that passes nobody dead? */
  joined(from, to) {
    const [low, high] = box([...this.graves.values()]),
      /** All cells that one gets to from here, or null if one gets out of the box around the dead. */
      region = (start) => {
        const seen = new Map([[String(start), start]]);
        for (const cell of seen.values()) {
          if ([0, 1].some((k) => cell[k] < low[k] || cell[k] > high[k])) return null;
          for (const side of SIDES.slice(0, 4)) {
            const next = add(cell, side);
            if (!this.graves.has(String(next))) seen.set(String(next), next);
          }
        }
        return seen;
      },
      yard = region(from);
    return yard ? yard.has(String(to)) : region(to) === null;
  }
  /** A piece says that all of it together does not reach the floor. */
  stranded({ ids }) {
    const list = this.group(ids, 'A stranded piece'),
      piece = this.pieces().find((part) => part.includes(list[0]));
    if (!piece || piece.length !== list.length || !list.every((module) => piece.includes(module)))
      this.fail('shape', 'These modules are not a whole piece.');
    if (list.some(({ move }) => move)) this.fail('shape', 'Somebody still moves.');
    if (list.some(({ cell }) => !cell[2]))
      this.fail('floor', 'The stranded piece stands on the floor.');
    if (!list.some((module) => this.touches(module, (other) => other.dead)))
      this.fail('floor', 'The stranded piece hangs on nobody.');
    // It hangs down as a rope: one below the other, and only the topmost one may be a step beside the others.
    const [x, y, z] = list.map(({ cell }) => cell).reduce((a, b) => (b[2] < a[2] ? b : a)),
      own = new Set(list.map(({ cell }) => String(cell)));
    let high = z;
    while (own.has(String([x, y, high + 1]))) high++;
    const rest = list.filter(({ cell }) => cell[0] !== x || cell[1] !== y || cell[2] > high);
    if (rest.length > 1 || rest.some(({ cell }) => cell[2] < high || far(cell, [x, y, high]) > 1))
      this.fail('shape', 'The stranded piece could let itself down farther.');
    this.numbers.stranded++;
  }
  /** Does this module touch one that rests and passes the test? */
  touches({ cell }, test) {
    return SIDES.some((side) => {
      const other = this.cells.get(String(add(cell, side)));
      return other !== undefined && !other.move && test(other);
    });
  }
  /**
   * What holds up a piece that does not touch the floor? Dead modules with a chain of dead ones down to the floor, or
   * otherwise dead ones that another piece holds. A dead module that just hangs on the piece itself holds nobody. The
   * answer is null if there is no one, for example because the other piece has just gone away. It knows nothing of those
   * who hang on the far side of a dead module, so then they fall without any fault of theirs.
   * @param {Module[]} piece
   * @returns {Set<Module> | null}
   */
  holders(piece) {
    const own = new Set(piece),
      seen = new Set(),
      firm = new Set(),
      others = new Set();
    for (const first of this.modules.values()) {
      if (!first.dead || seen.has(first)) continue;
      const chain = new Set([first]);
      for (const module of chain)
        for (const side of SIDES) {
          const next = this.cells.get(String(add(module.cell, side)));
          if (next?.dead) chain.add(next);
        }
      const list = [...chain];
      for (const module of list) seen.add(module);
      if (list.some(({ cell }) => !cell[2])) for (const module of list) firm.add(module);
      else if (
        list.some((module) => this.touches(module, (other) => !other.dead && !own.has(other)))
      )
        for (const module of list) others.add(module);
    }
    const reached = (set) =>
      piece.some((module) => !module.move && this.touches(module, (o) => set.has(o)));
    return reached(firm) ? firm : reached(others) ? others : null;
  }

  /* Moves */

  move({ id, from, to, via }) {
    const module = this.find(id, 'A move'),
      what = `Module ${id}`;
    if (module.dead) this.fail('teleport', `${what} is dead.`, id);
    if (!isCell(from) || !isCell(to) || (via !== null && !isCell(via)))
      this.fail('input', `${what} moves without proper cells.`, id);
    if (module.move || this.starting.has(module))
      this.fail('teleport', `${what} already moves.`, id);
    if (String(from) !== String(module.cell))
      this.fail('teleport', `${what} is in ${title(module.cell)}, not in ${title(from)}.`, id);
    const slide = via === null && far(from, to) === 1,
      wrap =
        via !== null &&
        far(from, via) === 1 &&
        far(via, to) === 1 &&
        far(from, to) === 2 &&
        less(to, from).every((x) => Math.abs(x) < 2);
    if (!slide && !wrap)
      this.fail(
        'teleport',
        `${what} makes neither a slide nor a wrap from ${title(from)} to ${title(to)}.`,
        id,
      );
    this.starting.add(module);
    this.starts.push({
      module,
      move: { from, to, via, begin: this.moment, end: this.moment + (via ? 2 : 1), pivot: -1 },
    });
  }

  /**
   * All that rests at this moment, piece by piece, together with those that hang on them while they move. The dead
   * belong to no piece, but they hold on to whatever they touch: `held` gives everything that hangs together.
   */
  pieces(held = false) {
    const seen = new Map(),
      list = [];
    for (const first of this.modules.values()) {
      if (first.move || seen.has(first) || (first.dead && !held)) continue;
      const part = [first];
      seen.set(first, part);
      for (const { cell } of part)
        for (const side of SIDES) {
          const other = this.cells.get(String(add(cell, side)));
          if (!other || other.move || seen.has(other) || (other.dead && !held)) continue;
          seen.set(other, part);
          part.push(other);
        }
      list.push(part);
    }
    for (const module of this.modules.values()) {
      if (!module.move) continue;
      const pivot = this.modules.get(module.move.pivot);
      if (pivot) seen.get(pivot)?.push(module);
    }
    return list;
  }

  /** Does the world look right after everything that has come from outside? */
  order() {
    const booked = new Map();
    for (const { id, move } of this.modules.values()) {
      if (!move) continue;
      const pivot = this.modules.get(move.pivot),
        place = less(add(move.from, move.to), /** @type {number[]} */ (move.via));
      if (!pivot || pivot.move || pivot.dead || String(pivot.cell) !== String(place))
        this.fail('carrier', `Module ${id} has lost its pivot in the middle of a wrap.`, id);
      if (move.to[2] < 0) this.fail('floor', `Module ${id} is on its way below the floor.`, id);
      const key = String(move.to),
        other = this.cells.get(key) ?? booked.get(key);
      if (other)
        this.fail(
          'clearance',
          `Module ${id} is on its way into ${title(move.to)}, which is taken.`,
          id,
        );
      booked.set(key, this.modules.get(id));
    }
    for (const part of this.pieces(true))
      if (!part.some(({ cell, move }) => !move && cell[2] === 0) && !this.waits(part))
        this.fail('fall', `A piece of ${part.length} modules hangs in the air.`, part[0].id);
    return this.pieces();
  }

  /** One tick: all moves together, and then one moment on. */
  tick() {
    const pieces = this.order(),
      movers = new Set(this.starts.map(({ module }) => module)),
      rests = (cell) => {
        const module = this.cells.get(String(cell));
        return module && !module.move && !module.dead && !movers.has(module) ? module : null;
      };
    this.spread(pieces);
    // Who books which cell in this tick?
    /** @type {Map<string, Module>} */
    const booked = new Map();
    const book = (module, cell, own) => {
      const key = String(cell),
        there = this.cells.get(key),
        name = `Module ${module.id} needs ${title(cell)}`;
      if (cell[2] < 0) this.fail('floor', `${name}, which is below the floor.`, module.id);
      // Its first cell and the corner cell in which it is now are its own.
      if (!own && there && there !== module) {
        if (rests(cell) || there.dead)
          this.fail('clearance', `${name}, but module ${there.id} rests there.`, module.id);
        this.fail(
          'collision',
          `${name}, but module ${there.id} is only just leaving it.`,
          module.id,
        );
      }
      if (booked.has(key))
        this.fail('collision', `${name}, but so does module ${booked.get(key).id}.`, module.id);
      booked.set(key, module);
    };
    const running = [...this.modules.values()].filter((module) => module.move);
    for (const module of running) {
      const { to, via } = /** @type {Move} */ (module.move);
      book(module, via, true);
      book(module, to, false);
    }
    for (const { module, move } of this.starts) {
      book(module, move.from, true);
      if (move.via) book(module, move.via, false);
      book(module, move.to, false);
    }
    // A blow from outside may have brought somebody into the cell that a wrap has left. That does no harm, and
    // whoever is there may go away again. But nobody may start a move into it.
    /** @type {Map<string, Module>} */
    const entered = new Map();
    for (const { module, move } of this.starts)
      for (const cell of [move.via, move.to]) if (cell) entered.set(String(cell), module);
    for (const module of running) {
      const { from } = /** @type {Move} */ (module.move),
        other = entered.get(String(from));
      if (other)
        this.fail(
          'collision',
          `Module ${other.id} needs ${title(from)}, which module ${module.id} has booked for its wrap.`,
          other.id,
        );
    }
    // Who carries them?
    for (const module of running) {
      const pivot = this.modules.get(/** @type {Move} */ (module.move).pivot);
      if (!pivot || movers.has(pivot))
        this.fail(
          'carrier',
          `The pivot of module ${module.id} leaves in the middle of a wrap.`,
          module.id,
        );
    }
    for (const { module, move } of this.starts) {
      const { from, to, via } = move;
      if (via) {
        const pivot = rests(less(add(from, to), via));
        if (!pivot) this.fail('carrier', `Module ${module.id} has no pivot that rests.`, module.id);
        move.pivot = pivot.id;
      } else {
        const way = less(to, from),
          carried = SIDES.some(
            (d) => d.every((x, k) => !x || !way[k]) && rests(add(from, d)) && rests(add(to, d)),
          );
        if (!carried)
          this.fail(
            'carrier',
            `Module ${module.id} slides, but no two resting modules carry it.`,
            module.id,
          );
      }
    }
    // What rests in this tick has to hang together, piece by piece, and stand on the floor.
    if (movers.size)
      for (const part of pieces) {
        const rest = part.filter((module) => !module.move && !movers.has(module));
        if (rest.length === part.length) continue;
        if (!rest.length)
          this.fail('apart', `Nobody rests in a piece of ${part.length} modules.`, part[0].id);
        const reached = new Set([rest[0]]);
        for (const { cell } of reached)
          for (const side of SIDES) {
            const other = rests(add(cell, side));
            if (other) reached.add(other);
          }
        if (reached.size < rest.length)
          this.fail(
            'apart',
            `Only ${reached.size} of ${rest.length} resting modules hang together.`,
            rest[0].id,
          );
        // Who had no foot on the floor before is held up by somebody dead and has to hold on to it.
        const floor = part.some(({ cell, move }) => !move && cell[2] === 0),
          held = floor ? null : this.holders(part);
        if (!floor && !held) continue;
        if (
          !rest.some((module) =>
            held ? this.touches(module, (other) => held.has(other)) : module.cell[2] === 0,
          )
        )
          this.fail(
            'floor',
            `A piece of ${part.length} modules loses touch with the floor.`,
            rest[0].id,
          );
      }

    // Everybody gets on.
    const { numbers } = this;
    numbers.most = Math.max(numbers.most, running.length + this.starts.length);
    for (const { module, move } of this.starts) {
      module.move = move;
      numbers.moves++;
      numbers[move.via ? 'wraps' : 'slides']++;
    }
    const under = [...running, ...this.starts.map(({ module }) => module)];
    for (const module of under) this.cells.delete(String(module.cell));
    this.moment++;
    for (const module of under) {
      const move = /** @type {Move} */ (module.move);
      module.cell = move.end === this.moment ? move.to : /** @type {number[]} */ (move.via);
      if (move.end === this.moment) module.move = null;
      this.cells.set(String(module.cell), module);
      numbers.steps++;
    }
    this.starts = [];
    this.starting.clear();
    numbers.ticks = this.moment;
  }

  /** What has happened so far, in numbers. */
  report() {
    this.order();
    return { ...this.numbers, modules: this.modules.size, pieces: this.pieces().length };
  }
}

/** The cells of a finished piece (RULES.md, section 7). */
function goal(shapeOf, shape, n, base) {
  const cells = shape && n >= 16 && n <= 2048 ? shapeOf(shape, n, base) : null;
  if (cells) {
    if (cells.length !== n) throw Error('The shape maker gives the wrong number of cells.');
    return cells;
  }
  let s = 1;
  while (s ** 3 < n) s++;
  return Array.from({ length: n }, (_, i) => [i % s, Math.floor(i / s) % s, Math.floor(i / s / s)]);
}
/** The corners of the box around some cells. */
const box = (cells) =>
  [Math.min, Math.max].map((most) =>
    cells[0].map((v, k) => cells.reduce((end, cell) => most(end, cell[k]), v)),
  );
/** The place of a goal, moved along. */
const shifted = (goal, by) => {
  const [x, y] = goal.split(',').map(Number);
  return [x + by[0], y + by[1]];
};
/** The same set of cells for all shapes that differ only by a shift. */
function pack(cells) {
  const low = [0, 1, 2].map((k) => Math.min(...cells.map((cell) => cell[k])));
  return new Set(cells.map((cell) => String(less(cell, low))));
}

/**
 * Replay a whole diary and throw an AuditError at the first broken rule.
 * @param {{ log: any[], ticks: number }} diary
 * @param {(shape: any, n: number, base?: number) => number[][] | null} shapeOf
 */
const audit = (diary, shapeOf) => new Auditor(shapeOf).take(diary.log, diary.ticks).report();

module.exports = { audit, Auditor, AuditError, SIDES };
