/* The rules that only help to get finished, switched off one by one. */
'use strict';
const { dice, kinds } = require('../../../shaping/research/bodies'),
  locked = require('../../../shaping/tests/fixtures/locked.json'),
  own = require('../../src/module'),
  { helpful, load } = require('../variants'),
  { pairs, shapes, run, ground } = require('../life');

const bodies = ['loose', 'thin', 'strand', 'dense', 'closed'],
  seeds = [1, 2, 3, 4, 5, 6];
module.exports = {
  jobs: () =>
    ['none', ...Object.keys(helpful)].flatMap((name) => [
      ...pairs.map((pair, i) => ({ name, pair, seed: i + 1, cost: 2 })),
      ...bodies.flatMap((kind) => seeds.map((seed) => ({ name, kind, seed, cost: 2 }))),
      ...Object.keys(locked).flatMap((kind) =>
        ['cube', 'chair', 'heart', 'arch'].map((to) => ({ name, kind, to, seed: 3, cost: 9 })),
      ),
    ]),
  work({ name, pair, kind, to, seed }) {
    const mind = name === 'none' ? own : load(helpful[name].change),
      cells = pair ? null : (locked[kind]?.cells ?? kinds[kind](dice(seed), 64)),
      n = cells?.length ?? 64,
      target = pair?.[1] ?? to ?? shapes[seed],
      start = pair?.[0] ?? (locked[kind] ? 'locked ' + kind : kind);
    return [
      {
        off: name,
        rule: helpful[name]?.rule ?? 'All rules',
        group: pair ? 'pair' : locked[kind] ? 'locked' : 'random',
        start,
        target,
        n,
        seed,
        ...run(pair ? start : ground(cells), target, n, { seed, mind }, locked[kind] ? 3000 : 800),
      },
    ];
  },
};
