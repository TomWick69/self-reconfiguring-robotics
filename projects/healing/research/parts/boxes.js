/* Modules alone in a box, fed with a tape. Do they write the same? */
'use strict';
const { build, wait, hurt, split, shapeOf, shapes } = require('../life'),
  { inspect, bare } = require('../../tests/box');

module.exports = {
  jobs: () => shapes.map((id, i) => ({ id, i })),
  work({ id, i }) {
    const loss = (i % 4) * 0.2,
      n = 30 + i,
      world = build(id, shapes[(i + 5) % shapes.length], n, { seed: i, loss, tape: true });
    wait(world, 12);
    hurt(world, 'hole', 0.15);
    wait(world, 25);
    split(world);
    wait(world, 60);
    const { log, tape, time, talk, seed } = world,
      life = { log, tape: tape ?? [], ticks: time, talk, seed },
      { moves, felt, reads, boards } = inspect(
        life,
        shapeOf,
        bare(require.resolve('../../src/module')),
      );
    return [{ shape: id, n, loss, ticks: time, moves, felt, reads, boards, same: true }];
  },
};
