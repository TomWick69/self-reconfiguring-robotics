'use strict';
/* Is the auditor strict enough? Small diaries that are right have to pass, and every wrong one has to be
 * refused for the right reason. The same is tried with tapes that somebody has tampered with. */
const assert = require('node:assert/strict'),
  { audit, AuditError } = require('./audit'),
  { inspect, bare } = require('./box'),
  { build, shapeOf, wait, hurt } = require('../research/life');

const add = (cells, t = 0, first = 0) => ({
    t,
    what: 'add',
    ids: cells.map((_, i) => first + i),
    cells,
  }),
  move = (t, id, from, to, via = null) => ({ t, what: 'move', id, from, to, via }),
  /** Three in a row on the floor, and number 3 on top of the first one. */
  row = add([
    [0, 0, 0],
    [1, 0, 0],
    [2, 0, 0],
    [0, 0, 1],
  ]),
  slide = move(0, 3, [0, 0, 1], [1, 0, 1]),
  wrap = move(0, 3, [0, 0, 1], [-1, 0, 0], [-1, 0, 1]),
  cube = { type: 'preset', id: 'cube' };

let right = 0,
  wrong = 0;
const passes = (name, log, ticks = 4) => {
  try {
    right++;
    return audit({ log, ticks }, shapeOf);
  } catch (error) {
    throw Error(`"${name}" should pass: ${error.message}`);
  }
};
const fails = (code, name, log, ticks = 4) => {
  wrong++;
  try {
    audit({ log, ticks }, shapeOf);
  } catch (error) {
    assert(error instanceof AuditError, `"${name}" breaks the auditor: ${error.stack}`);
    assert.equal(error.code, code, `"${name}" is refused as ${error.code}: ${error.message}`);
    return;
  }
  throw Error(`"${name}" passes, but it breaks the rule "${code}".`);
};

/* What is allowed */
const plain = passes('one slide', [row, slide]);
assert.deepEqual(
  [plain.moves, plain.slides, plain.wraps, plain.steps, plain.ticks],
  [1, 1, 0, 1, 4],
);
assert.equal(passes('one wrap', [row, wrap]).steps, 2);
passes('two slides in a row', [row, slide, move(1, 3, [1, 0, 1], [2, 0, 1])]);
passes('nothing at all', []);
passes('a fall', [
  add([
    [0, 0, 0],
    [0, 0, 1],
  ]),
  { t: 1, what: 'remove', ids: [0] },
  { t: 1, what: 'fall', ids: [1], by: [0, 0, -1] },
]);
passes('a push', [row, { t: 0, what: 'push', ids: [0, 3], by: [-1, 0, 0] }]);
passes('somebody new in the cell that a wrap has left', [row, wrap, add([[0, 0, 1]], 1, 9)]);
const dead = (t, ...ids) => ({ t, what: 'dead', ids });
passes('somebody dies and holds on', [row, dead(1, 0)]);
passes('a robot on top of a dead module', [
  add([
    [0, 0, 0],
    [0, 0, 1],
    [0, 0, 2],
  ]),
  dead(0, 0),
  move(0, 2, [0, 0, 2], [1, 0, 1], [1, 0, 2]),
]);
passes('somebody dies in the middle of a wrap and falls', [
  row,
  wrap,
  dead(1, 3),
  { t: 1, what: 'fall', ids: [3], by: [0, 0, -1] },
]);
passes('a dead module waits until nobody is below', [
  add([
    [0, 0, 0],
    [1, 0, 0],
    [2, 0, 0],
    [2, 0, 1],
    [1, 0, 1],
    [0, 0, 1],
    [1, 0, 2],
  ]),
  { t: 0, what: 'dead', ids: [6] },
  move(1, 4, [1, 0, 1], [1, 1, 0], [1, 1, 1]),
  { t: 2, what: 'fall', ids: [6], by: [0, 0, -1] },
]);
passes('a dead module fills a place of the shape', [
  add([
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
  ]),
  dead(0, 2),
  { t: 0, what: 'done', ids: [0, 1], shape: cube, dead: [2] },
]);
passes('a finished block', [
  add([
    [0, 0, 0],
    [1, 0, 0],
  ]),
  { t: 0, what: 'done', ids: [0, 1], shape: cube },
]);
passes('a finished cube', [
  add(shapeOf(cube, 27) ?? []),
  { t: 2, what: 'done', ids: [...Array(27).keys()], shape: cube },
]);
passes(
  'two pieces',
  [row, add([[9, 0, 0]], 1, 9), slide].toSorted((a, b) => a.t - b.t),
);
passes('a wish and an alarm', [
  row,
  { t: 1, what: 'wish', id: 2, version: 1, shape: cube, goal: [3, 4] },
  { t: 1, what: 'alarm', id: 2 },
]);

/* The form */
fails('input', 'an unknown kind', [{ t: 0, what: 'jump' }]);
fails('input', 'no entry', [null]);
fails('input', 'time runs backwards', [
  row,
  move(2, 3, [0, 0, 1], [1, 0, 1]),
  move(1, 2, [2, 0, 0], [2, 0, 1]),
]);
fails('input', 'half a tick', [{ ...row, t: 0.5 }]);
fails('input', 'the diary goes on after its end', [row, { ...slide, t: 5 }], 3);
fails('input', 'a name twice', [row, add([[5, 0, 0]], 1, 3)]);
fails('input', 'the name of somebody who is gone', [
  row,
  { t: 1, what: 'remove', ids: [3] },
  add([[5, 0, 0]], 1, 3),
]);
fails('input', 'fewer cells than names', [{ t: 0, what: 'add', ids: [0, 1], cells: [[0, 0, 0]] }]);
fails('input', 'half a cell', [add([[0.5, 0, 0]])]);
fails('input', 'a move of nobody', [row, move(0, 7, [0, 0, 1], [1, 0, 1])]);
fails('input', 'the loss of nobody', [row, { t: 0, what: 'remove', ids: [7] }]);
fails('input', 'the same loss twice', [row, { t: 0, what: 'remove', ids: [3, 3] }]);
fails('input', 'something from outside in the middle of a tick', [
  row,
  slide,
  { t: 0, what: 'remove', ids: [2] },
]);
fails('input', 'an old wish', [
  row,
  ...[2, 2].map((version) => ({ t: 0, what: 'wish', id: 0, version, shape: cube, goal: null })),
]);
fails('input', 'a goal in the air', [
  row,
  { t: 0, what: 'wish', id: 0, version: 1, shape: cube, goal: [1, 2, 3] },
]);
fails('input', 'a fall to the side', [row, { t: 0, what: 'fall', ids: [3], by: [1, 0, -1] }]);
fails('input', 'an alarm on the move', [row, wrap, { t: 1, what: 'alarm', id: 3 }]);

/* Room */
fails('room', 'two in one cell', [row, add([[1, 0, 0]], 0, 9)]);
fails('room', 'below the floor', [add([[0, 0, -1]])]);
fails('room', 'in the way of a wrap', [row, wrap, add([[-1, 0, 0]], 1, 9)]);
fails('room', 'pushed into somebody', [row, { t: 0, what: 'push', ids: [3], by: [0, 0, -1] }]);
fails('room', 'pushed into the floor', [row, { t: 0, what: 'push', ids: [2], by: [0, 0, -1] }]);

/* Moves */
fails('teleport', 'from somewhere else', [row, move(0, 3, [1, 0, 1], [2, 0, 1])]);
fails('teleport', 'two cells at once', [row, move(0, 3, [0, 0, 1], [2, 0, 1])]);
fails('teleport', 'around a corner without a corner cell', [row, { ...wrap, via: null }]);
fails('teleport', 'a corner cell on the wrong side', [row, { ...wrap, via: [0, 1, 1] }]);
fails('teleport', 'a slide with a corner cell', [row, { ...slide, via: [0, 0, 2] }]);
fails('teleport', 'two moves in one tick', [row, slide, move(0, 3, [0, 0, 1], [0, 1, 1])]);
fails('teleport', 'a new move in the middle of a wrap', [
  row,
  wrap,
  move(1, 3, [-1, 0, 1], [0, 0, 1]),
]);
fails('clearance', 'into somebody', [row, move(0, 3, [0, 0, 1], [0, 0, 0])]);
fails('clearance', 'around a corner that is taken', [
  add([
    [0, 0, 0],
    [1, 0, 0],
    [2, 0, 0],
    [0, 0, 1],
    [-1, 0, 1],
    [-1, 1, 1],
    [-1, 1, 0],
    [0, 1, 0],
  ]),
  wrap,
]);
fails('collision', 'two into the same cell', [
  add([
    [0, 0, 0],
    [1, 0, 0],
    [2, 0, 0],
    [0, 0, 1],
    [2, 0, 1],
  ]),
  slide,
  move(0, 4, [2, 0, 1], [1, 0, 1]),
]);
fails('collision', 'right behind somebody', [
  add([
    [0, 0, 0],
    [1, 0, 0],
    [2, 0, 0],
    [0, 0, 1],
    [1, 0, 1],
  ]),
  slide,
  move(0, 4, [1, 0, 1], [2, 0, 1]),
]);
fails('collision', 'into a cell that a wrap has left only half', [
  add([
    [0, 0, 0],
    [1, 0, 0],
    [2, 0, 0],
    [0, 0, 1],
    [1, 0, 1],
  ]),
  wrap,
  move(1, 4, [1, 0, 1], [0, 0, 1]),
]);

/* Carriers */
fails('carrier', 'nobody beside the new cell', [row, move(0, 3, [0, 0, 1], [0, 0, 2])]);
fails('carrier', 'the floor carries nobody', [
  row,
  add([[0, 5, 0]], 0, 9),
  move(0, 9, [0, 5, 0], [1, 5, 0]),
]);
fails('carrier', 'no pivot', [row, { ...wrap, to: [-1, 1, 1] }]);
fails('carrier', 'a carrier that moves itself', [
  add([
    [0, 0, 0],
    [1, 0, 0],
    [2, 0, 0],
    [3, 0, 0],
    [3, 0, 1],
    [2, 0, 1],
  ]),
  move(0, 5, [2, 0, 1], [1, 0, 1]),
  move(0, 2, [2, 0, 0], [2, 1, 0]),
]);
fails('carrier', 'the pivot leaves in the middle of a wrap', [
  add([
    [0, 0, 0],
    [0, 1, 0],
    [1, 1, 0],
    [1, 0, 0],
    [0, 0, 1],
  ]),
  move(0, 4, [0, 0, 1], [-1, 0, 0], [-1, 0, 1]),
  move(1, 0, [0, 0, 0], [0, -1, 0]),
]);
fails('carrier', 'the pivot is lost in the middle of a wrap', [
  row,
  wrap,
  { t: 1, what: 'remove', ids: [0] },
]);
fails('carrier', 'torn away from the pivot', [
  row,
  wrap,
  { t: 1, what: 'push', ids: [0], by: [0, -1, 0] },
]);

/* Falling apart */
fails('apart', 'the middle of a bridge leaves', [
  add([
    [0, 0, 0],
    [0, 0, 1],
    [1, 0, 1],
    [2, 0, 1],
    [2, 0, 0],
  ]),
  move(0, 2, [1, 0, 1], [0, 0, 2], [1, 0, 2]),
]);
fails('apart', 'two who hold a third one together leave', [
  add([
    [0, 0, 0],
    [1, 0, 0],
    [2, 0, 0],
    [0, 1, 0],
    [1, 1, 0],
    [2, 1, 0],
  ]),
  move(0, 1, [1, 0, 0], [0, 0, 1], [1, 0, 1]),
  move(0, 4, [1, 1, 0], [0, 1, 1], [1, 1, 1]),
]);

/* The dead */
fails('teleport', 'a dead module moves', [row, dead(0, 3), slide]);
fails('input', 'dead twice', [row, dead(0, 3), dead(1, 3)]);
fails('input', 'a dead module raises an alarm', [row, dead(0, 3), { t: 0, what: 'alarm', id: 3 }]);
fails('carrier', 'around a dead pivot', [row, dead(0, 0), wrap]);
fails('carrier', 'over a dead module', [row, dead(0, 1), slide]);
fails('clearance', 'into a dead module', [
  add([
    [0, 0, 0],
    [1, 0, 0],
    [0, 0, 1],
    [1, 0, 1],
  ]),
  dead(0, 3),
  move(0, 2, [0, 0, 1], [1, 0, 1]),
]);
fails('fall', 'a dead module hangs in the air', [
  add([
    [0, 0, 0],
    [0, 0, 1],
  ]),
  dead(0, 1),
  { t: 1, what: 'remove', ids: [0] },
]);
fails('floor', 'a robot lets go of the dead module that carries it', [
  add([
    [0, 0, 0],
    [0, 0, 1],
    [0, 0, 2],
    [1, 0, 2],
    [2, 0, 2],
  ]),
  dead(0, 0),
  move(0, 1, [0, 0, 1], [1, 0, 1]),
]);
fails('shape', 'one of the dead is alive', [
  add([
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
  ]),
  { t: 0, what: 'done', ids: [0, 1], shape: cube, dead: [2] },
]);
fails('shape', 'an old drawing that is far too large', [
  add([...Array(27)].map((_, i) => [i % 3, Math.floor(i / 3) % 3, Math.floor(i / 9)])),
  { t: 0, what: 'done', ids: [...Array(27).keys()], shape: cube, base: 30 },
]);

/* Floor and falling */
fails('floor', 'around a corner below the floor', [
  row,
  move(0, 2, [2, 0, 0], [1, 0, -1], [2, 0, -1]),
]);
fails('floor', 'the only foot goes up', [
  add([
    [0, 0, 0],
    [0, 0, 1],
    [0, 0, 2],
  ]),
  move(0, 0, [0, 0, 0], [1, 0, 1], [1, 0, 0]),
]);
fails('fall', 'left hanging in the air', [
  add([
    [0, 0, 0],
    [0, 0, 1],
  ]),
  { t: 1, what: 'remove', ids: [0] },
]);
fails('fall', 'put into the air', [row, add([[7, 7, 3]], 0, 9)]);
fails('fall', 'a fall that is too short', [
  add([
    [0, 0, 0],
    [0, 0, 1],
    [0, 0, 2],
  ]),
  { t: 1, what: 'remove', ids: [0, 1] },
  { t: 1, what: 'fall', ids: [2], by: [0, 0, -1] },
]);
fails('fall', 'a fall through the floor', [
  row,
  { t: 1, what: 'fall', ids: [0, 1, 2, 3], by: [0, 0, -1] },
]);
fails('fall', 'only half of a piece falls', [
  add([
    [0, 0, 1],
    [1, 0, 1],
  ]),
  { t: 0, what: 'fall', ids: [0], by: [0, 0, -1] },
]);

/* The dead */
const pillar = add([
    [0, 0, 0],
    [0, 0, 1],
    [0, 0, 2],
    [1, 0, 2],
    [1, 0, 1],
    [2, 0, 1],
    [3, 0, 1],
  ]),
  gone = { t: 0, what: 'dead', ids: [0, 1, 6] };
passes('a robot lets go of a dead module that hangs on it, but not of the dead column', [
  pillar,
  gone,
  { t: 0, what: 'move', id: 5, from: [2, 0, 1], to: [1, 0, 0], via: [2, 0, 0] },
  { t: 1, what: 'fall', ids: [6], by: [0, 0, -1] },
]);
fails('floor', 'a robot lets go of the dead column and keeps only what hangs on it', [
  add([
    [0, 0, 0],
    [0, 0, 1],
    [1, 0, 1],
    [1, 0, 2],
    [2, 0, 1],
    [3, 0, 1],
    [2, 0, 2],
  ]),
  { t: 0, what: 'dead', ids: [0, 1, 5] },
  { t: 0, what: 'move', id: 2, from: [1, 0, 1], to: [2, 0, 0], via: [1, 0, 0] },
]);
/** A robot on the floor, a dead module on top of it, and another robot that hangs on the dead one. */
const tower = [
  add([
    [0, 0, 0],
    [1, 0, 0],
    [0, 0, 1],
    [0, 0, 2],
    [0, 0, 3],
    [1, 0, 3],
  ]),
  { t: 0, what: 'dead', ids: [3] },
];
passes('a robot goes away and does not know who hangs on the dead module above it', [
  ...tower,
  move(0, 2, [0, 0, 1], [1, 0, 1]),
  { t: 1, what: 'fall', ids: [3, 4, 5], by: [0, 0, -1] },
]);
fails('floor', 'a robot lets go of the dead module that another robot holds', [
  ...tower,
  move(0, 4, [0, 0, 3], [1, 0, 4], [0, 0, 4]),
]);
passes('a module that hangs on somebody dead is stranded', [
  add([
    [0, 0, 0],
    [0, 0, 1],
    [1, 0, 1],
  ]),
  { t: 0, what: 'dead', ids: [0, 1] },
  { t: 3, what: 'stranded', ids: [2] },
]);
fails('floor', 'whoever stands on the floor is not stranded', [
  row,
  { t: 0, what: 'stranded', ids: [0, 1, 2, 3] },
]);
fails('shape', 'only half of a stranded piece', [
  add([
    [0, 0, 0],
    [0, 0, 1],
    [1, 0, 1],
    [2, 0, 1],
  ]),
  { t: 0, what: 'dead', ids: [0, 1] },
  { t: 0, what: 'stranded', ids: [2] },
]);

/* The shape */
fails('shape', 'a row is no cube', [
  add([...Array(27)].map((_, i) => [i, 0, 0])),
  { t: 0, what: 'done', ids: [...Array(27).keys()], shape: cube },
]);
fails('shape', 'somebody is missing in the list', [
  row,
  { t: 0, what: 'done', ids: [0, 1], shape: cube },
]);
fails('shape', 'somebody is still on the way', [
  row,
  wrap,
  { t: 1, what: 'done', ids: [0, 1, 2, 3], shape: cube },
]);

/* Tapes */
const mind = bare(require.resolve('../src/module')),
  world = build('chair', 'arch', 26, { seed: 4, loss: 0.2, tape: true });
wait(world, 9);
hurt(world, 'hole', 0.2);
wait(world, 22);
const life = () => ({
  log: structuredClone(world.log),
  tape: structuredClone(world.tape ?? []),
  ticks: world.time,
  talk: world.talk,
  seed: world.seed,
});
const seen = inspect(life(), shapeOf, mind);
assert(seen.moves > 30 && seen.boards > 10000, JSON.stringify(seen));
const tampers = (code, name, change) => {
  wrong++;
  const copy = life();
  change(copy);
  try {
    inspect(copy, shapeOf, mind);
  } catch (error) {
    assert(error instanceof AuditError, `"${name}" breaks the box: ${error.stack}`);
    assert.equal(error.code, code, `"${name}" is refused as ${error.code}: ${error.message}`);
    return;
  }
  throw Error(`"${name}" passes, but it breaks the rule "${code}".`);
};
tampers('sense', 'a wall that is not there', ({ tape }) => (tape[3].felt[2].face[4] = 3));
tampers('sense', 'a look around the corner', ({ tape }) => {
  const { look } = tape[5].felt.find(({ look }) => look.includes(1));
  look[look.indexOf(1)] = 0;
});
tampers('sense', 'a contact that was not interrupted', ({ tape }) => {
  const { swap } = tape[6].felt.find(({ swap }) => !swap.every(Boolean));
  swap[swap.indexOf(0)] = 1;
});
tampers('sense', 'a dead module that seems to stand on the floor', ({ tape }) => {
  tape[5].felt[0].wire[0] = 1;
});
tampers('reach', 'a letter from far away', ({ tape }) => {
  const { read } = tape[4].rounds[3],
    [id] = read[0],
    near = new Set(read.filter(([to]) => to === id).map(([, , from]) => from));
  read[0][2] = tape[4].felt
    .map((entry) => entry.id)
    .find((other) => other !== id && !near.has(other));
});
tampers('reach', 'the right letter at the wrong side', ({ tape }) => {
  const entry = tape[4].rounds[3].read[0];
  entry[1] = entry[1] ^ 1;
});
tampers('mind', 'a board that somebody else has written', ({ tape }) => {
  const { boards } = tape[7].rounds[2];
  boards[tape[7].felt[0].id].way = [1, 1, 1, 1, 1, 1];
});
tampers('mind', 'a whisper: a letter that did not arrive', ({ tape }) => {
  // The first board that a module reads anew after an alarm changes what it does.
  const film = tape.find(({ rounds }) => rounds[1].read.length > 20);
  film.rounds[1].read.splice(0, film.rounds[1].read.length);
});
tampers('mind', 'a move that nobody has decided', ({ log }) => {
  const k = log.findIndex(({ what }) => what === 'move');
  log.splice(k, 1);
});

console.log(`  ${right} right diaries pass, ${wrong} wrong ones are refused for the right reason`);
console.log(
  `  ${seen.boards} boards of modules in a box are the same, after ${seen.reads} readings`,
);
