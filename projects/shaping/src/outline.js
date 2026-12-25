/* The skin of a set of cells. Everything comes out in scene axes: x to the right, y up and the
 * front of a shape towards the viewer. */

/** Cells are packed into one number for quick lookups. They stay far below the limit of 2048. */
const pack = (x, y, z) => x + 2048 + 4096 * (y + 2048 + 4096 * (z + 2048));
const ways = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];
/** Corners of the six sides of a cube around the origin, in the order of ways. */
const sides = ways.map((n) => {
  const axis = n.findIndex(Boolean),
    u = (axis + 1) % 3,
    v = (axis + 2) % 3;
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([a, b]) => {
    const p = [0, 0, 0];
    p[axis] = n[axis] / 2;
    p[u] = (a * n[axis]) / 2;
    p[v] = b / 2;
    return p;
  });
});

/**
 * Lines run only where the surface bends, so flat areas stay empty.
 * @param {number[][]} cells
 * @returns {{ lines: number[][], faces: number[], owners: number[] }} lines hold two points each.
 *   Four corners of faces belong to the cell with the number in owners
 */
export function surface(cells) {
  const at = cells.map(([x, y, z]) => [x, z, -y]),
    full = new Set(at.map(([x, y, z]) => pack(x, y, z))),
    faces = [],
    owners = [],
    seen = [new Set(), new Set(), new Set()],
    runs = [new Map(), new Map(), new Map()];
  const has = (x, y, z) => full.has(pack(x, y, z));
  at.forEach((c, i) => {
    ways.forEach((n, side) => {
      if (has(c[0] + n[0], c[1] + n[1], c[2] + n[2])) return;
      for (const p of sides[side]) faces.push(c[0] + p[0], c[1] + 0.5 + p[1], c[2] + p[2]);
      owners.push(i);
    });
    // Look at the four cells around each of the twelve edges.
    for (let axis = 0; axis < 3; axis++) {
      const u = (axis + 1) % 3,
        v = (axis + 2) % 3;
      for (const a of [0, 1])
        for (const b of [0, 1]) {
          const e = [...c];
          e[u] += a;
          e[v] += b;
          const key = pack(e[0], e[1], e[2]);
          if (seen[axis].has(key)) continue;
          seen[axis].add(key);
          const near = [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ].map(([p, q]) => {
            const d = [...e];
            d[u] -= p;
            d[v] -= q;
            return has(d[0], d[1], d[2]);
          });
          const sum = near.filter(Boolean).length;
          // Two cells side by side are flat. Four hide the edge.
          if (sum === 4 || (sum === 2 && near[0] !== near[2])) continue;
          const line = e[u] + 2048 + 4096 * (e[v] + 2048);
          if (!runs[axis].has(line)) runs[axis].set(line, []);
          runs[axis].get(line).push(e);
        }
    }
  });
  const lines = [];
  runs.forEach((map, axis) => {
    for (const list of map.values()) {
      list.sort((a, b) => a[axis] - b[axis]);
      for (let i = 0; i < list.length; ) {
        let j = i;
        while (j + 1 < list.length && list[j + 1][axis] === list[j][axis] + 1) j++;
        // An edge starts half a cell before the middle of its first cell.
        const from = list[i].map((x) => x - 0.5),
          to = [...from];
        to[axis] += j - i + 1;
        from[1] += 0.5;
        to[1] += 0.5;
        lines.push([...from, ...to]);
        i = j + 1;
      }
    }
  });
  return { lines, faces, owners };
}
