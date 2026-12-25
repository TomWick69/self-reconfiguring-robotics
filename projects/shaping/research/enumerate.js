/* Every small body there is. The paper proves that a single module can walk to every free place beside a
 * resting body that lies in the same region. This file checks the statement with the real move rule for
 * all bodies of up to nine or ten modules: without a floor, on the floor, and one cell above it. */
'use strict';
const { FREE, MODULE, WALL, Space, moves } = require('../src/cubes');

const MOST = 10,
  /** Room for every body in any direction. The first cell of each body has the lowest z. */
  corners = [
    [-MOST, -MOST, 0],
    [MOST, MOST, MOST],
  ];

/**
 * Visit all bodies with up to `most` modules, each one once up to shifts, after Redelmeier: grow from the cell
 * that comes first in the order z, y, x, and never go back to a cell that was passed over.
 * @param {Space} space
 * @param {number} most
 * @param {(cells: number[]) => void} visit
 * @param {[number, number]} [share] only the branches k, k + of, k + 2 of, ... at depth 5
 */
function bodies(space, most, visit, [mine, of] = [0, 1]) {
  const root = space.at([0, 0, 0]),
    // Cells before the first one in this order belong to other bodies.
    known = space.blank().map((x, c) => (x || c < root ? 1 : 0)),
    cells = [];
  let branch = 0;
  known[root] = 1;
  const grow = (open) => {
    for (let next = open; next.length; ) {
      const c = next[next.length - 1];
      next = next.slice(0, -1);
      cells.push(c);
      const deep = cells.length === 5;
      if (cells.length < 5 ? !mine : !deep || branch % of === mine) {
        visit(cells);
        if (cells.length < most) enter(next, c);
      } else if (cells.length < 5) enter(next, c);
      if (deep) branch++;
      cells.pop();
    }
  };
  const enter = (next, c) => {
    const fresh = space.steps.map((s) => c + s).filter((d) => !known[d]);
    for (const d of fresh) known[d] = 1;
    grow([...next, ...fresh]);
    for (const d of fresh) known[d] = 0;
  };
  grow([root]);
}

/**
 * Count bodies, closed rooms and places that a walk does not reach although it should.
 * @param {number | null} height of the lowest module above the floor, null if there is none
 * @param {number} most
 * @param {[number, number]} [share]
 */
function check(height, most, share) {
  const space = new Space(corners, { floor: false }),
    { steps, volume } = space,
    [w, d] = space.size,
    map = space.blank(),
    // The box starts two layers below the lowest module, and its first layer is a wall already.
    ground = height === null ? 0 : 2 - height;
  for (let c = 0; c < ground * w * d; c++) map[c] = WALL;
  const label = new Int32Array(volume),
    walked = new Int32Array(volume),
    rows = Array.from({ length: most }, (_, i) => ({
      height: height ?? 'none',
      n: i + 1,
      bodies: 0,
      closed: 0,
      places: 0,
      missed: 0,
    }));
  let round = 0;
  const beside = (c) => steps.some((s) => map[c + s] === MODULE);
  bodies(
    space,
    most,
    (cells) => {
      const row = rows[cells.length - 1],
        [low, high] = [
          [w, d, space.size[2]],
          [0, 0, 0],
        ];
      row.bodies++;
      for (const c of cells) {
        map[c] = MODULE;
        const x = c % w,
          y = ((c - x) / w) % d,
          at = [x, y, (c - x - w * y) / (w * d)];
        for (let k = 0; k < 3; k++) {
          low[k] = Math.min(low[k], at[k] - 1);
          high[k] = Math.max(high[k], at[k] + 1);
        }
      }
      const inside = (c) => {
        const x = c % w,
          y = ((c - x) / w) % d,
          z = (c - x - w * y) / (w * d);
        return (
          x >= low[0] &&
          x <= high[0] &&
          y >= low[1] &&
          y <= high[1] &&
          z >= low[2] &&
          z <= high[2] &&
          map[c] === FREE
        );
      };
      // One free layer around the body holds the outside together. What it does not reach is closed.
      const begin = ++round,
        flood = (seed) => {
          const name = ++round,
            stack = [seed],
            places = [];
          label[seed] = name;
          while (stack.length) {
            const c = stack.pop();
            if (beside(c)) places.push(c);
            for (const s of steps)
              if (label[c + s] <= begin && inside(c + s)) {
                label[c + s] = name;
                stack.push(c + s);
              }
          }
          return places;
        };
      const rooms = [flood(low[0] + w * (low[1] + d * high[2]))];
      for (const c of cells)
        for (const s of steps)
          if (map[c + s] === FREE && label[c + s] <= begin) {
            rooms.push(flood(c + s));
            row.closed++;
          }
      for (const places of rooms) {
        const name = ++round,
          stack = [places[0]];
        walked[places[0]] = name;
        while (stack.length)
          moves(space, map, stack.pop(), (to, corner) => {
            if (label[to] !== label[places[0]] || (corner >= 0 && label[corner] !== label[to]))
              throw Error('A walk has left its room.');
            if (walked[to] === name) return;
            walked[to] = name;
            stack.push(to);
          });
        row.places += places.length;
        for (const c of places) if (walked[c] !== name) row.missed++;
      }
      for (const c of cells) map[c] = FREE;
    },
    share,
  );
  return rows;
}

module.exports = { bodies, check, MOST };
if (require.main === module) {
  const [height, most, mine, of] = process.argv.slice(2);
  console.table(
    check(height === 'none' ? null : Number(height), Number(most), [
      Number(mine ?? 0),
      Number(of ?? 1),
    ]),
  );
}
