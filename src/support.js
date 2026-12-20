// Flat-floor quasi-static screen for the two-pod designs. Coordinates are
// normalized by module pitch. Moving pods receive no floor reaction.
'use strict';
/** @param {number[]} arg0 @param {number[]} arg1 @param {number[]} arg2 */
const cross = ([x, y], [u, v], [a, b]) => (u - x) * (b - y) - (v - y) * (a - x);
function hull(points) {
  points = [...new Map(points.map((p) => [String(p), p])).values()];
  if (points.length < 3) return points;
  points.sort(([x, y], [a, b]) => x - a || y - b);
  function chain(list) {
    const h = [];
    for (const p of list) {
      while (h.length > 1 && cross(h.at(-2), h.at(-1), p) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  }
  return [...chain(points), ...chain(points.reverse())];
}
function balance(body, moving = [], pad = 0.35, ratio = 1) {
  if (!body.length || !Number.isFinite(pad) || pad < 0 || !Number.isFinite(ratio) || ratio < 0)
    throw Error('Expected a nonempty body and nonnegative pad and pod mass.');
  const mass = Math.min(3, body.length) + Math.max(0, body.length - 3) * ratio;
  const corners = [],
    center = [0, 0, 0];
  body.forEach(([x, y, z], i) => {
    if (!moving.includes(i) && z === 0)
      for (const u of [-pad, pad]) for (const v of [-pad, pad]) corners.push([x + u, y + v]);
    const w = (i >= 3 ? ratio : 1) / mass;
    center[0] += w * x;
    center[1] += w * y;
    center[2] += w * (z + 0.5);
  });
  const polygon = hull(corners);
  return { polygon, center, margin: marginAt(polygon, center) };
}
function marginAt(polygon, center) {
  // Zero-area contact cannot have a positive stability margin.
  if (!polygon.length) return -Infinity;
  if (polygon.length < 3) {
    const [a, b = a] = polygon,
      dx = b[0] - a[0],
      dy = b[1] - a[1];
    const u = center[0] - a[0],
      v = center[1] - a[1];
    const t = Math.min(1, Math.max(0, (u * dx + v * dy) / (dx * dx + dy * dy || 1)));
    return -Math.hypot(u - t * dx, v - t * dy) || 0;
  }
  const margin = Math.min(
    ...polygon.map((p, i) => {
      const q = polygon[(i + 1) % polygon.length];
      return cross(p, q, center) / Math.hypot(q[0] - p[0], q[1] - p[1]);
    }),
  );
  return margin;
}
function transitions(model, pad = 0.35, ratio = 1) {
  const byAction = new Map();
  for (const s of model.modes)
    for (const a of s.actions) {
      if (a.kind === 'turn') continue;
      const moving = a.kind === 'pair' ? [3, 4] : [a.pod],
        end = model.modes[a.to].body;
      const via = s.body.map((v, i) => a.sweep[moving.indexOf(i)] || v);
      const samples = [s.body, via, end].map((q) => balance(q, moving, pad, ratio));
      byAction.set(a, Math.min(...samples.map((x) => x.margin)));
    }
  return byAction;
}
function screen(task, pad = 0.35, ratio = 1) {
  const margins = transitions(task.m, pad, ratio);
  const stable = task.m.modes.map((s) => balance(s.body, [], pad, ratio).margin > 1e-9);
  return restrict(task, stable, (a) => a.act.D || a.act.kind === 'turn' || margins.get(a.act) > 1e-9);
}
// Remove invalid vertices as well as incoming and outgoing arcs. In particular
// start == goal still has to be a valid supported pose.
function restrict(task, allowed, accept) {
  return {
    ...task,
    constrained: true,
    tables: null,
    fixedTables: null,
    valid: task.valid && allowed[0],
    poses: task.poses.map((row, s) => (allowed[s] ? row : new Uint8Array(task.N))),
    arcs: task.arcs.map((row, id) =>
      allowed[Math.floor(id / task.N)] ? row.filter((a) => allowed[a.s] && accept(a, id)) : [],
    ),
  };
}
module.exports = { balance, transitions, screen, marginAt, restrict };
