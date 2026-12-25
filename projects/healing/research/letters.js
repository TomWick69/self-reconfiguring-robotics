/* How much do the modules have to say? The size of a board in bits.
 *
 * Every field gets as many bits as it needs for robots of up to 2,048 modules (with 16-bit identities and
 * coordinates within 8,192 cells). A module need not repeat what has not changed: then a mask tells which
 * fields follow. The wish itself, a word or a drawing, is sent once to every new neighbor and only counts
 * with its number here. */
'use strict';
const NAME = 16,
  COUNT = 12,
  WAY = 13,
  PLACE = 41,
  list = (size) => (value) => 3 + size * value.filter((x) => x !== undefined).length;

/** @type {Record<string, number | ((value: any) => number)>} */
const sizes = {
  id: NAME,
  stamp: 16,
  // Term, suitability and identity
  name: 26 + 10 + NAME,
  up: 3,
  beat: 16,
  go: 1,
  x: 14,
  y: 14,
  z: 13,
  stage: 2,
  ready: 1,
  // Number of the wish, count, middle, goal, carpet
  ask: (ask) => (ask ? 1 + 16 + COUNT + PLACE + 29 + 1 : 1),
  sum: (sum) => (sum ? 1 + COUNT + 48 + PLACE + 2 * COUNT * (sum.votes?.length ?? 0) : 1),
  counted: 6,
  wish: (wish) => (wish ? 1 + 16 + 29 : 1),
  // Number of the wish, kind of shape, count, place, head, how many can stay, and what the others are for
  plan: (plan) => (plan ? 1 + 16 + 2 + COUNT + 2 * PLACE + COUNT + 2 : 1),
  home: COUNT,
  walk: 1,
  set: 1,
  rank: COUNT,
  drop: 1,
  own: 6 * WAY,
  way: 6 * WAY,
  cry: WAY,
  want: (want) => (want ? 1 + 3 + 3 + 1 + 16 : 1),
  sure: 1,
  kids: 6,
  bye: 6 * 3,
  yes: list(NAME),
  give: (give) => 6 + NAME * give.filter((id) => id >= 0).length,
  relay: list(3 + NAME + 16),
  got: list(NAME),
};
const fields = Object.keys(sizes),
  size = (key, value) => {
    const bits = sizes[key];
    return typeof bits === 'number' ? bits : bits(value);
  };
/** Everything on the board. */
const full = (board) => fields.reduce((sum, key) => sum + size(key, board[key]), 0);
/** Only what has changed since the round before. */
const changed = (board, before) =>
  before === null
    ? full(board)
    : fields.reduce(
        (sum, key) =>
          board[key] === before[key] || JSON.stringify(board[key]) === JSON.stringify(before[key])
            ? sum
            : sum + size(key, board[key]),
        fields.length,
      );

module.exports = { sizes, full, changed };
