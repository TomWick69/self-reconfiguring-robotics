/* How many bits do the modules write in every round? */
'use strict';
const { build, whole, check } = require('../life'),
  { full, changed } = require('../letters');

module.exports = {
  jobs: () =>
    [32, 64, 128, 256].flatMap((n) =>
      ['sphere', 'chair', 'helix'].map((id) => ({ id, n, cost: n * n })),
    ),
  work({ id, n }) {
    const world = build('cube', id, n, { tape: true }),
      rows = new Map();
    let before = [],
      doneTick = Infinity;
    const drain = () => {
      for (const { t, rounds } of world.tape ?? [])
        for (const { boards } of rounds) {
          boards.forEach((board, i) => {
            if (!board) return;
            const phase = !board.go ? 'counting' : t >= doneTick ? 'done' : 'working',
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
    const limit = 4000;
    while (!whole(world)) {
      if (world.time >= limit) throw Error(`Not finished after ${limit} ticks.`);
      world.tick();
      drain();
    }
    doneTick = world.time;
    for (let k = 0; k < 3; k++) {
      world.tick();
      drain();
    }
    check(world);
    return [...rows].map(([phase, row]) => ({
      target: id,
      n,
      phase,
      ...row,
      full: row.full / row.boards,
      changed: row.changed / row.boards,
    }));
  },
};
