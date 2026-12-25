/* How many bits do the modules write in every round? */
'use strict';
const { build, whole, until, wait, check } = require('../life'),
  { full, changed } = require('../letters');

module.exports = {
  jobs: () =>
    [32, 64, 128, 256].flatMap((n) =>
      ['sphere', 'chair', 'helix'].map((id) => ({ id, n, cost: n * n })),
    ),
  work({ id, n }) {
    const world = build('cube', id, n, { tape: true }),
      rows = new Map();
    until(world, whole);
    wait(world, 3);
    check(world);
    let before = [];
    for (const { rounds } of world.tape ?? [])
      for (const { boards } of rounds) {
        boards.forEach((board, i) => {
          if (!board) return;
          const phase = !board.go ? 'counting' : board.home === n ? 'done' : 'working',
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
