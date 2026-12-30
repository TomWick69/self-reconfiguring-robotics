/* How much do the modules have to say? The size of a board in bits.
 *
 * Every field gets as many bits as it needs for robots of up to 2,048 modules, with 16-bit identities, coordinates
 * within 8,192 cells of the point from which a robot counts, and clocks that run for a hundred million ticks of 36
 * rounds. A module need not repeat what has not changed: then a mask tells which fields follow. The wish itself, a word
 * or a drawing with all that belongs to it, is sent once to every new neighbor and only counts with its number here. */
'use strict';
const NAME = 16,
  /** 0 to 2,048 */
  COUNT = 12,
  /** Up to 3 times 2,048 steps, and one more value for "no way" */
  WAY = 13,
  /** Rounds and ticks. With 96 rounds of talk in a tick this lasts for forty million ticks. */
  TIME = 32,
  VERSION = 16,
  /** One coordinate with its sign, and a cell */
  AXIS = 14,
  PLACE = 3 * AXIS,
  /** A sum of 2,048 coordinates */
  SUM = 26,
  URGE = 16,
  list = (size) => (value) => 5 + size * value.filter((x) => x !== undefined).length,
  /** A list that is hardly ever there: places of dead modules, for example. */
  many = (some, size) => (some?.length ? 1 + COUNT + size * some.length : 1),
  /** A note about a dead module: where, seen when, still there, or a place to which nobody gets. */
  NOTE = PLACE + TIME + 2,
  /** For every place: who is there already, who of them on the floor, and with dead modules a third number. */
  votes = (all) => (all ? 2 + (all.some((v) => v >= 2 ** 32) ? 3 : 2) * COUNT * all.length : 1);

/** @type {Record<string, number | ((value: any) => number)>} */
const sizes = {
  id: NAME,
  stamp: TIME,
  // Term, suitability and identity: 53 bits, as many as a number in JavaScript holds exactly
  name: 27 + 10 + NAME,
  up: 3,
  beat: TIME,
  go: 1,
  x: AXIS,
  y: AXIS,
  z: AXIS,
  stage: 2,
  ready: 1,
  // Number of the wish, count, size of the drawing, middle, goal, carpet, the dead, places to which nobody gets, and
  // the module that is caught
  ask: (ask) =>
    ask
      ? 1 +
        VERSION +
        2 * COUNT +
        PLACE +
        (ask.goal ? 1 + 2 * AXIS : 1) +
        1 +
        many(ask.dead, PLACE) +
        many(ask.bad, PLACE) +
        (ask.caught ? 1 + PLACE : 1)
      : 1,
  // Count, sums, lowest module, a place to let ourselves down from (with its foot and its five sides), floor, old
  // drawing, last wound, the dead, votes, and who is caught for how long
  sum: (sum) =>
    sum
      ? 1 +
        COUNT +
        2 * SUM +
        PLACE +
        (sum.hook ? 1 + PLACE + 2 + 1 + 5 : 1) +
        1 +
        (sum.old ? 1 + VERSION + COUNT : 1) +
        (sum.scar >= 0 ? 1 + TIME : 1) +
        many(sum.dead, NOTE) +
        votes(sum.votes) +
        votes(sum.pleas) +
        (sum.caught ? 1 + TIME + PLACE : 1)
      : 1,
  counted: 6,
  wish: (wish) => (wish ? 1 + VERSION + (wish.goal ? 1 + 2 * AXIS : 1) : 1),
  // Number of the wish, kind of shape, count, size of the drawing with and without its patches, place, head, how many
  // can stay, whether there is more to come, shaking or hanging, side and hold of a rope, and all dead modules that
  // are known. Everybody can work out itself for which of them the drawing leaves room
  plan: (plan) =>
    plan
      ? 1 + VERSION + 2 + 3 * COUNT + 2 * PLACE + COUNT + 1 + 2 + 3 + 2 + many(plan.dead, NOTE)
      : 1,
  // Four notes: is there one, is it the latest one, on whom did I hang, and how many of my branch are at home? Notes are
  // made at fixed times, and when a board is written, every note on it is the latest one or the one before. The board has
  // a stamp, so one bit is enough to tell when a note was made
  tally: (tally) => tally.reduce((sum, { t }) => sum + noted(t), 0),
  walk: 1,
  set: 1,
  rank: COUNT,
  drop: 1,
  own: 6 * WAY,
  way: 6 * WAY,
  cry: WAY,
  want: (want) => (want ? 1 + 3 + 3 + 1 + URGE : 1),
  sure: 1,
  kids: 6,
  bye: 6 * 3,
  yes: list(NAME),
  give: (give) => 6 + NAME * give.filter((id) => id >= 0).length,
  relay: list(3 + NAME + URGE),
  got: list(NAME),
};
const noted = (t) => (t < 0 ? 1 : 1 + 1 + 3 + COUNT),
  fields = Object.keys(sizes),
  size = (key, value) => {
    const bits = sizes[key];
    return typeof bits === 'number' ? bits : bits(value);
  },
  same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
/** Everything on the board. */
const full = (board) => fields.reduce((sum, key) => sum + size(key, board[key]), 0);
/** Only what has changed since the round before. The four notes about who is at home count one by one. */
function changed(board, before) {
  if (before === null) return full(board);
  let sum = fields.length + board.tally.length - 1;
  for (const key of fields)
    if (key === 'tally')
      board.tally.forEach((note, i) => {
        if (!same(note, before.tally[i])) sum += noted(note.t);
      });
    else if (!same(board[key], before[key])) sum += size(key, board[key]);
  return sum;
}

module.exports = { sizes, full, changed };
