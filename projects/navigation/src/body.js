/* The body of the robot: its shapes, the changes between them, and when it tips over. */
'use strict';
const L = require('./engine');
const { W, HOLE } = require('./worlds');
const STRIDE = 64;

/* Shapes and changes of shape, with their duration in ticks */
const libraries = new Map();
function library(n) {
  if (libraries.has(n)) return libraries.get(n);
  const { shapes } = L.catalog(n, 'full');
  const list = shapes.map((s) => {
    const kept = new Map();
    for (const e of s.edges) {
      const ticks = Math.ceil((35 * e.steps + 15 * (e.attach + e.detach)) / 100),
        tag = e.to + ':' + [...e.sweep].sort().join(' ');
      if (!kept.has(tag) || kept.get(tag).ticks > ticks)
        kept.set(tag, {
          to: e.to,
          ticks,
          sweep: e.sweep,
          steps: e.steps,
          links: [e.attach, e.detach],
          trace: e.trace,
        });
    }
    return {
      rows: s.rows,
      w: s.w,
      h: s.h,
      cells: s.cells.map((c) => [c % STRIDE, Math.floor(c / STRIDE)]),
      edges: [...kept.values()],
      /** Which of its modules may hang over holes, worked out on demand. */
      poise: new Map(),
    };
  });
  const compact = list.findIndex((s) => String(s.rows) === String(L.pack(n)));
  const out = { n, list, compact };
  libraries.set(n, out);
  return out;
}
const occupied = (lib, { p, s }) => lib.list[s].cells.map(([x, y]) => p + x + W * y);
/** Every cell that a step needs. */
function swept(lib, step) {
  const cells = new Set(occupied(lib, step.from));
  for (const c of occupied(lib, step.to)) cells.add(c);
  if (step.kind === 'change')
    for (const [x, y] of lib.list[step.from.s].edges[step.edge].sweep)
      cells.add(step.from.p + x + W * y);
  return [...cells];
}
/* Ground that does not carry everywhere */
/**
 * Whether a body can hang over holes: its center of mass stays a quarter cell
 * inside the ground it stands on, and no module hangs more than three links out.
 */
function stands(lib, { p, s }, ground) {
  const { cells, poise } = lib.list[s];
  let over = 0;
  for (let i = 0; i < cells.length; i++)
    if (ground[p + cells[i][0] + W * cells[i][1]] === HOLE) over |= 1 << i;
  if (!over) return true;
  if (!poise.has(over)) poise.set(over, balanced(cells, over));
  return poise.get(over);
}
/** The same for one shape whose modules hang over holes where a bit is set. */
function balanced(cells, over) {
  const firm = cells.map((_, i) => !((over >>> i) & 1));
  if (!firm.some(Boolean)) return false;
  // Links from the ground to every module.
  const far = firm.map((f) => (f ? 0 : 99));
  for (let round = 0; round < 3; round++)
    for (let i = 0; i < cells.length; i++)
      for (let j = 0; j < cells.length; j++)
        if (Math.abs(cells[i][0] - cells[j][0]) + Math.abs(cells[i][1] - cells[j][1]) === 1)
          far[i] = Math.min(far[i], far[j] + 1);
  if (far.some((d) => d > 3)) return false;
  const mx = cells.reduce((a, c) => a + c[0], 0) / cells.length,
    my = cells.reduce((a, c) => a + c[1], 0) / cells.length,
    points = [];
  for (let i = 0; i < cells.length; i++)
    if (firm[i])
      for (const u of [-0.5, 0.5])
        for (const v of [-0.5, 0.5]) points.push([cells[i][0] + u, cells[i][1] + v]);
  return depth(hull(points), mx, my) >= 0.25;
}
/** Corners of the smallest convex shape around some points, counterclockwise. */
function hull(points) {
  const list = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]),
    half = (side) => {
      const out = [];
      for (const p of side) {
        while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
        out.push(p);
      }
      out.pop();
      return out;
    };
  return [...half(list), ...half(list.reverse())];
}
/** Distance from a point inside a convex shape to its nearest side. */
function depth(corners, x, y) {
  let least = Infinity;
  for (let i = 0; i < corners.length; i++) {
    const [ax, ay] = corners[i],
      [bx, by] = corners[(i + 1) % corners.length],
      long = Math.hypot(bx - ax, by - ay);
    least = Math.min(least, ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / long);
  }
  return least;
}

module.exports = { library, occupied, swept, stands, hull, depth };
