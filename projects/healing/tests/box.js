'use strict';
/* Does a module really know nothing but what it has felt and read?
 *
 * The world can keep a tape of everything that the modules feel, read and write. This file first checks with
 * the auditor's own copy of the world that every feeling is true and that every board was within reach
 * (RULES.md, sections 4 and 5). Then it puts a fresh copy of every module alone into a box: a bare context
 * without a clock, files or a world. There the module gets nothing but its share of the tape. If it raises the
 * same alarms, writes the same boards and makes the same moves, nobody has whispered to it. */
const fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm'),
  { Auditor, AuditError, SIDES } = require('./audit');

const EMPTY = 0,
  REST = 1,
  PASS = 2,
  WALL = 3,
  DEAD = 4,
  OPPOSITE = [1, 0, 3, 2, 5, 4],
  FACES = [0, 1, 2, 3, 4, 5];

/** Load a program and all that it needs into a context that has nothing but the language itself. */
function bare(file) {
  const context = vm.createContext({}),
    cache = new Map();
  const load = (name) => {
    const known = cache.get(name);
    if (known) return known.exports;
    const module = { exports: {} };
    cache.set(name, module);
    const wrap = vm.runInContext(
      `(function (module, exports, require) {${fs.readFileSync(name, 'utf8')}\n})`,
      context,
      { filename: name },
    );
    wrap(module, module.exports, (next) =>
      load(require.resolve(path.resolve(path.dirname(name), next))),
    );
    return module.exports;
  };
  return load(require.resolve(file));
}

const plus = (a, b) => a.map((x, k) => x + b[k]),
  outside = new Set('add wish remove dead push fall done stranded'.split(' '));

/**
 * @param {{ log: any[], tape: any[], ticks: number, talk: number, seed: number }} life
 * @param {(shape: any, n: number, base?: number) => number[][] | null} shapeOf
 * @param {any} mind the program of a module, loaded with `bare`
 */
function inspect({ log, tape, ticks, talk, seed }, shapeOf, mind) {
  const auditor = new Auditor(shapeOf),
    fail = (code, message, id) => auditor.fail(code, message, id),
    /** @type {Map<number, any>} */
    boxes = new Map(),
    count = { boards: 0, reads: 0, felt: 0, moves: 0, alarmed: 0 };
  let next = 0,
    boards = [];
  // Entries of one moment that belong together
  const take = (test) => {
    const list = [];
    while (next < log.length && log[next].t <= auditor.moment && test(log[next]))
      list.push(log[next++]);
    auditor.take(list);
    return list;
  };
  for (let t = 0; t < ticks; t++) {
    const film = tape[t];
    if (!film || film.t !== t) fail('input', `The tape has no tick ${t}.`);
    for (const { what, id, version, shape, goal } of take(({ what }) => outside.has(what)))
      if (what === 'wish') {
        if (!boxes.has(id)) boxes.set(id, open(mind, id, seed));
        const { m } = boxes.get(id),
          { cell, move } = auditor.find(id, 'A wish'),
          // The module does not know its place in the world. It counts from the cell in which its last move has begun.
          at = move ? move.from : cell;
        m.wish = {
          version,
          shape,
          goal: goal && [m.x + goal[0] - at[0], m.y + goal[1] - at[1]],
        };
      }
    for (const id of boxes.keys()) {
      const module = auditor.modules.get(id);
      if (!module || module.dead) boxes.delete(id);
    }
    const { cells, modules } = auditor,
      there = (cell) => cells.get(String(cell)),
      resting = [...modules.values()].filter(({ move, dead }) => !move && !dead);
    if (film.felt.length !== resting.length)
      fail('sense', `${film.felt.length} modules feel something, but ${resting.length} rest.`);
    const felt = new Map(film.felt.map((entry) => [entry.id, entry])),
      /** Who can be read at which face or across which cell? */
      slots = new Map(),
      /** Dead modules from which one gets down to the floor over dead ones alone */
      down = new Set([...modules.values()].filter(({ dead, cell }) => dead && !cell[2])),
      /** Who notices at the beginning of this tick that something is missing? @type {number[]} */
      alarms = [];
    for (const { cell } of down)
      for (const side of SIDES) {
        const next = there(plus(cell, side));
        if (next?.dead) down.add(next);
      }
    for (const { id, cell } of resting) {
      const tale = felt.get(id),
        faces = SIDES.map((side) => plus(cell, side)),
        who = new Array(42).fill(-1);
      if (!tale) return fail('sense', `Module ${id} rests, but has felt nothing.`, id);
      const sees = (other) => (other ? (other.dead ? DEAD : other.move ? PASS : REST) : EMPTY);
      for (const f of FACES) {
        const other = there(faces[f]),
          truth = other ? sees(other) : f === 5 && !cell[2] ? WALL : EMPTY;
        if (tale.face[f] !== truth)
          fail('sense', `Module ${id} feels ${tale.face[f]} at side ${f}.`, id);
        if (truth === REST) who[f] = other.id;
        if (Boolean(tale.wire[f]) !== down.has(other))
          fail('sense', `Module ${id} is wrong about what holds its neighbor at side ${f}.`, id);
        for (const g of FACES) {
          const behind =
            truth === EMPTY && g !== OPPOSITE[f] ? there(plus(faces[f], SIDES[g])) : null;
          if (tale.look[f * 6 + g] !== sees(behind))
            fail('sense', `Module ${id} sees something wrong across side ${f}.`, id);
          if (behind && !behind.move && !behind.dead) who[6 + f * 6 + g] = behind.id;
        }
      }
      if (!boxes.has(id)) boxes.set(id, open(mind, id, seed));
      const box = boxes.get(id),
        { eyes } = box;
      if (box.caught) {
        // It has just arrived. Only the contact to the module that has caught it is an old one.
        box.who.fill(-1);
        eyes.touch.fill(null);
        eyes.across.fill(null);
        box.who[box.caught.face] = box.caught.id;
        box.caught = null;
      }
      for (let k = 0; k < 42; k++) {
        const same = box.who[k] === who[k];
        if (k < 6 && Boolean(tale.swap[k]) === same)
          fail('sense', `Module ${id} is wrong about the contact at side ${k}.`, id);
        if (same) continue;
        if (k < 6) eyes.touch[k] = null;
        else eyes.across[k - 6] = null;
      }
      box.who = who;
      slots.set(id, who);
      eyes.face.set(tale.face);
      eyes.swap.set(tale.swap);
      eyes.look.set(tale.look);
      eyes.wire.set(tale.wire);
      count.felt++;
      const { name } = box.m;
      mind.wake(box.m, eyes, t);
      // Whoever notices that something is missing takes a new name.
      if (box.m.name !== name) alarms.push(id);
    }
    const heard = take(({ what }) => what === 'alarm').map(({ id }) => id),
      wrong = heard.find((id, i) => !alarms.includes(id) || heard.indexOf(id) !== i);
    if (wrong !== undefined)
      fail('mind', `Alone in a box, module ${wrong} raises no alarm, or only one.`, wrong);
    const silent = alarms.find((id) => !heard.includes(id));
    if (silent !== undefined)
      fail('mind', `Alone in a box, module ${silent} raises an alarm.`, silent);
    count.alarmed += alarms.length;
    if (film.rounds.length !== talk + mind.SHAKE)
      fail('input', 'The tape has the wrong number of rounds.');
    film.rounds.forEach(({ read, boards: written }, round) => {
      for (const [id, k, from] of read) {
        if (slots.get(id)?.[k] !== from)
          fail('reach', `Module ${id} reads module ${from}, which is too far away.`, id);
        const board = boards[from];
        if (!board) return fail('reach', `Module ${id} reads a board that nobody has written.`, id);
        const { eyes } = boxes.get(id);
        if (k < 6) eyes.touch[k] = board;
        else eyes.across[k - 6] = board;
        count.reads++;
      }
      for (const { id } of resting) {
        const box = boxes.get(id),
          mine = JSON.stringify(mind.think(box.m, box.eyes, round, talk, t));
        if (mine !== JSON.stringify(written[id]))
          fail('mind', `Alone in a box, module ${id} writes something else in round ${round}.`, id);
        count.boards++;
      }
      boards = written;
    });
    boards = [...boards];
    const moves = new Map(take(({ what }) => what === 'move').map((entry) => [entry.id, entry]));
    for (const { id, cell } of resting) {
      const { m } = boxes.get(id),
        entry = moves.get(id) ?? null;
      let way = null;
      if (m.off) {
        const side = plus(cell, SIDES[m.want.e]);
        way = m.want.turn ? [side, plus(side, SIDES[m.want.d])] : [side];
      }
      const done = entry && (entry.via ? [entry.via, entry.to] : [entry.to]);
      if (String(way) !== String(done))
        fail('mind', `Alone in a box, module ${id} moves in another way.`, id);
      if (entry) count.moves++;
    }
    // Which modules arrive at the end of this tick? They wake up in a new place.
    const before = new Set(resting);
    for (const { module } of auditor.starts) before.delete(module);
    const under = [...modules.values()].filter((module) => !before.has(module) && !module.dead);
    auditor.tick();
    for (const { id, cell, move } of under) {
      if (move) continue;
      const box = boxes.get(id),
        { d, e, turn } = box.m.want;
      mind.land(box.m, box.eyes);
      const face = turn ? OPPOSITE[e] : d;
      box.caught = { face, id: auditor.cells.get(String(plus(cell, SIDES[face]))).id };
      boards[id] = null;
    }
  }
  auditor.take(log.slice(next), ticks);
  return { ...auditor.report(), ...count };
}
/** A module that has just been switched on. */
const open = (mind, id, seed) => ({
  m: mind.born(id, seed),
  eyes: {
    face: new Uint8Array(6),
    swap: new Uint8Array(6),
    look: new Uint8Array(36),
    wire: new Uint8Array(6),
    touch: new Array(6).fill(null),
    across: new Array(36).fill(null),
  },
  who: new Array(42).fill(-1),
  caught: null,
});

module.exports = { inspect, bare, AuditError };
