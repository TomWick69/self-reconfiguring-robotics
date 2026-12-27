/* How many bits do the modules write in every round? When the shape is complete, the distances to open places still
 * count up for a while until they say that there is none. This phase is called "fading". */
'use strict';
const { build, whole, until, pick, check } = require('../life'),
  { SHAKE } = require('../../src/module'),
  { full, changed } = require('../letters');

module.exports = {
  jobs: () =>
    [
      ...[32, 64, 128, 256].map((n) => ({ n, dead: 0 })),
      // The same with dead modules. They are noted on many boards.
      { n: 64, dead: 3 },
      { n: 64, dead: 6 },
    ].flatMap((task) =>
      ['sphere', 'chair', 'helix'].map((id) => ({ ...task, id, cost: task.n ** 2 })),
    ),
  work({ id, n, dead }) {
    const world = build(dead ? id : 'cube', id, n, { tape: true }),
      rows = new Map();
    if (dead) {
      until(world, whole);
      const list = new Set();
      while (list.size < dead) list.add(pick(world, world.units).id);
      world.kill([...list]);
      if (world.tape) world.tape.length = 0;
    }
    let before = [],
      calm = '';
    const drain = () => {
      for (const { rounds } of world.tape ?? [])
        for (const { boards } of rounds) {
          boards.forEach((board, i) => {
            if (!board) return;
            const phase = !board.go ? 'counting' : calm || 'working',
              row = rows.get(phase) ?? { boards: 0, full: 0, changed: 0, mostFull: 0, mostNew: 0 },
              all = full(board),
              some = changed(board, before[i] ?? null);
            rows.set(phase, {
              boards: row.boards + 1,
              full: row.full + all,
              changed: row.changed + some,
              mostFull: Math.max(row.mostFull, all),
              mostNew: Math.max(row.mostNew, some),
            });
          });
          before = boards;
        }
      if (world.tape) world.tape.length = 0;
    };
    const next = () => {
      world.tick();
      drain();
    };
    // Whoever has just lost somebody is not whole, even if the shape still fits.
    if (dead) next();
    while (!whole(world)) {
      if (world.time > 4000) throw Error('Not finished after 4000 ticks.');
      next();
    }
    // A distance grows by at least one in every two rounds, and more than 3n counts as "no way".
    calm = 'fading';
    for (let k = 0; k <= (6 * n) / (world.talk + SHAKE); k++) next();
    calm = 'done';
    for (let k = 0; k < 3; k++) next();
    check(world);
    return [...rows].map(([phase, row]) => ({
      target: id,
      n,
      dead,
      phase,
      ...row,
      full: row.full / row.boards,
      changed: row.changed / row.boards,
    }));
  },
};
