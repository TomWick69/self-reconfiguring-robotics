/* Independent replay of a planned crossing.
 *
 * It reads only starting poses, hinge lines, angles and times. It shares no
 * collision code, swept cells, reservations or lattice indices with the
 * planner. Solids are shrunk by 0.1% so that flush faces count as apart, and
 * the distance between them is then measured with the GJK algorithm. */
'use strict';
const assert = require('node:assert/strict');
const { shape: build } = require('../src/lattice');
const SHRINK = 0.999;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  size = (a) => Math.sqrt(dot(a, a));
/** Rotation matrix about a unit axis, written out from Rodrigues' formula. */
function matrix([x, y, z], angle) {
  const c = Math.cos(angle),
    s = Math.sin(angle),
    k = 1 - c;
  return [
    [c + x * x * k, x * y * k - z * s, x * z * k + y * s],
    [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
    [z * x * k - y * s, z * y * k + x * s, c + z * z * k],
  ];
}
const spin = (p, axis, angle) => {
  const m = matrix(axis, angle);
  return (q) => {
    const v = sub(q, p);
    return add(p, [dot(m[0], v), dot(m[1], v), dot(m[2], v)]);
  };
};
const middle = (points) =>
  mul(
    points.reduce((a, b) => add(a, b)),
    1 / points.length,
  );
const shrink = (points, c = middle(points)) => points.map((p) => add(c, mul(sub(p, c), SHRINK)));
function furthest(points, d) {
  let best = points[0],
    high = -Infinity;
  for (const p of points) {
    const h = dot(p, d);
    if (h > high) {
      high = h;
      best = p;
    }
  }
  return best;
}
/** Closest point to the origin on a simplex, with the vertices that carry it. */
function closest(simplex) {
  let best = null;
  const n = simplex.length;
  for (let mask = 1; mask < 1 << n; mask++) {
    const s = simplex.filter((_, i) => mask & (1 << i)),
      o = s[0],
      e = s.slice(1).map((p) => sub(p, o)),
      k = e.length;
    // Minimize |o + sum w e| by Gaussian elimination on the normal equations.
    const a = e.map((u, i) => [...e.map((v) => dot(u, v)), -dot(e[i], o)]);
    let good = true;
    for (let i = 0; i < k && good; i++) {
      let pivot = i;
      for (let j = i + 1; j < k; j++) if (Math.abs(a[j][i]) > Math.abs(a[pivot][i])) pivot = j;
      if (Math.abs(a[pivot][i]) < 1e-14) good = false;
      else {
        [a[i], a[pivot]] = [a[pivot], a[i]];
        for (let j = 0; j < k; j++)
          if (j !== i) {
            const f = a[j][i] / a[i][i];
            for (let c = i; c <= k; c++) a[j][c] -= f * a[i][c];
          }
      }
    }
    if (!good) continue;
    const w = a.map((row, i) => row[k] / row[i]);
    if (w.some((x) => x < -1e-10) || w.reduce((x, y) => x + y, 0) > 1 + 1e-10) continue;
    const p = e.reduce((q, u, i) => add(q, mul(u, w[i])), o),
      d = size(p);
    if (!best || d < best.d - 1e-13) best = { p, d, s };
  }
  return best;
}
/** Gap between two convex point sets, or zero if they meet. */
function gap(a, b) {
  let d = sub(middle(a), middle(b));
  if (size(d) < 1e-9) return 0;
  let simplex = [sub(furthest(a, mul(d, -1)), furthest(b, d))],
    near = closest(simplex);
  for (let i = 0; i < 60; i++) {
    if (near.d < 1e-7) return 0;
    d = near.p;
    const p = sub(furthest(a, mul(d, -1)), furthest(b, d));
    // No vertex lies closer along this direction, so the distance is final.
    if (dot(d, d) - dot(d, p) < 1e-10) return near.d;
    simplex = [...near.s, p];
    const next = closest(simplex);
    if (next.d >= near.d - 1e-13) return near.d;
    near = next;
  }
  return near.d;
}
const label = (p) => p.map((x) => Math.round(x * 1e4) / 1e4 + 0).join();
/** Do two solids share a complete face? Compare the corners they have in common. */
function latched(a, faces, b) {
  const set = b.map((q) => q);
  return faces.some((loop) =>
    loop.every((i) =>
      set.some(
        (q) =>
          Math.abs(q[0] - a[i][0]) + Math.abs(q[1] - a[i][1]) + Math.abs(q[2] - a[i][2]) < 1e-5,
      ),
    ),
  );
}
function corners(box) {
  const out = [];
  for (const x of [box.low[0], box.high[0]])
    for (const y of [box.low[1], box.high[1]])
      for (const z of [box.low[2], box.high[2]]) out.push([x, y, z]);
  return out;
}
/** Signed distance from a point to the edge of the convex hull of floor contacts. */
function margin(points, c) {
  const p = [...new Map(points.map((q) => [label([q[0], q[1], 0]), q])).values()].sort(
    (a, b) => a[0] - b[0] || a[1] - b[1],
  );
  if (p.length < 3) return -Infinity;
  const side = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const chain = (list) => {
    const h = [];
    for (const q of list) {
      while (h.length > 1 && side(h.at(-2), h.at(-1), q) <= 1e-9) h.pop();
      h.push(q);
    }
    return h.slice(0, -1);
  };
  const hull = [...chain(p), ...chain([...p].reverse())];
  if (hull.length < 3) return -Infinity;
  return Math.min(
    ...hull.map((a, i) => {
      const b = hull[(i + 1) % hull.length];
      return side(a, b, c) / Math.hypot(b[0] - a[0], b[1] - a[1]);
    }),
  );
}
/**
 * What a foot really stands on, among box tops at its height. A foot that only touches a
 * rim would slip off at the next breath. So some point of it needs ground all around, but
 * this ground can belong to two boxes that meet there.
 */
function stands(foot, tops) {
  const around = Array.from({ length: 16 }, (_, k) => (Math.PI * k) / 8).map((angle) => [
    2e-6 * Math.cos(angle),
    2e-6 * Math.sin(angle),
    0,
  ]);
  return tops.flatMap((b) => {
    const part = clip(foot, b);
    if (!part.length) return [];
    const m = middle(part);
    return around.every((d) => tops.some((top) => clip([add(m, d)], top).length)) ? part : [];
  });
}
/** Part of a flat contact patch that really lies on a box top. */
function clip(poly, box) {
  let list = poly;
  for (const [axis, limit, sign] of [
    [0, box.low[0], 1],
    [0, box.high[0], -1],
    [1, box.low[1], 1],
    [1, box.high[1], -1],
  ]) {
    const out = [];
    list.forEach((a, i) => {
      const b = list[(i + 1) % list.length],
        u = sign * (a[axis] - limit),
        v = sign * (b[axis] - limit);
      if (u >= -1e-9) out.push(a);
      if ((u > 1e-9 && v < -1e-9) || (u < -1e-9 && v > 1e-9))
        out.push(add(a, mul(sub(b, a), u / (u - v))));
    });
    list = out;
    if (!list.length) return [];
  }
  return list;
}
/**
 * Replay a crossing and throw at the first physical violation.
 *
 * A joint starts and stops smoothly unless another profile is given. The profile
 * gets the part of the pivot's time that has passed and must return the part of
 * its angle, both from 0 to 1.
 * @param {any} run
 * @param {{samples?: number, profile?: (part: number, event: any) => number}} [options]
 */
function audit(run, { samples = 6, profile = (u) => (1 - Math.cos(Math.PI * u)) / 2 } = {}) {
  assert(run.ok, run.reason);
  const { bodies } = build(run.shape, run.stance),
    faces = bodies.map((b) => b.faces.map((f) => f.loop)),
    reach = bodies[0].outer,
    rocks = run.course.boxes;
  const near = (c, r, b) => b.low.every((x, i) => c[i] + r > x && c[i] - r < b.high[i]);
  // Only the part of a long floor close to the module matters, and short edges keep the math exact.
  const local = (b, c) =>
    corners({
      low: b.low.map((x, i) => Math.max(x, c[i] - 8)),
      high: b.high.map((x, i) => Math.min(x, c[i] + 8)),
    });
  const place = (type, at) => bodies[type].points.map((p) => add(p, at));
  const state = run.modules.map(({ at, type }) => ({
    at,
    type,
    points: place(type, at),
    busy: false,
  }));
  let checks = 0,
    closestCall = Infinity,
    stable = Infinity;
  const apart = (a, b, what) => {
    checks++;
    const d = gap(a, b);
    assert(d > 0, what);
    closestCall = Math.min(closestCall, d);
  };
  const terrain = (points, c, what) => {
    for (const b of rocks) if (near(c, reach, b)) apart(shrink(points, c), local(b, c), what);
  };
  state.forEach((m, i) => {
    terrain(m.points, m.at, 'Module ' + i + ' starts inside the terrain');
    for (let j = 0; j < i; j++)
      if (size(sub(m.at, state[j].at)) < 2 * reach)
        apart(
          shrink(m.points, m.at),
          shrink(state[j].points, state[j].at),
          'Modules start inside each other',
        );
  });
  const starts = new Map(),
    ends = new Map();
  for (const e of run.events) {
    assert(Number.isInteger(e.t) && Number.isInteger(e.d) && e.d > 0 && e.t >= 0);
    assert(
      e.angle > 0 && e.angle / e.d <= run.beat + 1e-6,
      'A pivot is faster than the shared beat',
    );
    starts.set(e.t, [...(starts.get(e.t) ?? []), e]);
    ends.set(e.t + e.d, [...(ends.get(e.t + e.d) ?? []), e]);
  }
  const active = new Map(),
    // Who has held the hinge of every running pivot since its start.
    hinges = new Map();
  let up = 0,
    pairs = 0;
  const last = Math.max(0, ...ends.keys());
  assert.equal(last, run.beats);
  for (let t = 0; t <= last; t++) {
    for (const e of ends.get(t) ?? []) {
      const m = state[e.id],
        landed = m.points.map(spin(e.p, e.axis, e.angle)),
        expected = place(e.kind, e.to);
      // The turned solid must coincide with an upright copy at the new place.
      assert(
        landed.every((p) => expected.some((q) => size(sub(p, q)) < 1e-5)),
        'A pivot ends off the lattice',
      );
      m.points = expected;
      m.at = e.to;
      m.type = e.kind;
      m.busy = false;
      active.delete(e.id);
      const grip = state.some(
        (s, i) =>
          i !== e.id &&
          !s.busy &&
          size(sub(s.at, m.at)) < 2 * reach &&
          latched(m.points, faces[m.type], s.points),
      );
      assert(grip, 'A module lands without a face to hold');
    }
    const begin = starts.get(t) ?? [];
    for (const e of begin) {
      assert(!state[e.id].busy, 'A module starts two pivots at once');
      assert(size(sub(state[e.id].at, e.from)) < 1e-6, 'A pivot starts from the wrong place');
    }
    for (const e of begin) {
      state[e.id].busy = true;
      active.set(e.id, e);
    }
    for (const e of begin) {
      const m = state[e.id];
      // The hinge line must be an edge of the mover and of a still neighbor behind one of its faces.
      const on = (p) => {
        const v = sub(p, e.p);
        return size(sub(v, mul(e.axis, dot(v, e.axis)))) < 1e-5;
      };
      const own = m.points.filter(on);
      assert.equal(own.length, 2, 'The hinge is not an edge of the mover');
      const holders = state.filter(
        (s, i) =>
          i !== e.id &&
          !s.busy &&
          size(sub(s.at, m.at)) < 2 * reach &&
          own.every((p) => s.points.some((q) => size(sub(p, q)) < 1e-5)) &&
          latched(m.points, faces[m.type], s.points),
      );
      assert(holders.length, 'A pivot has nothing still to turn on');
      hinges.set(e.id, holders);
    }
    // A hinge has to stay with somebody until the pivot has landed.
    for (const id of active.keys()) {
      const still = hinges.get(id).filter((s) => !s.busy);
      assert(still.length, 'The holder of a hinge leaves in the middle of a pivot');
      hinges.set(id, still);
    }
    // Everything at rest must hang together through complete faces.
    if (begin.length || (ends.get(t) ?? []).length || !t) {
      const rest = state.map((s, i) => ({ ...s, i })).filter((s) => !s.busy),
        seen = new Set([0]),
        queue = [0];
      while (queue.length) {
        const a = rest[queue.pop()];
        rest.forEach((b, j) => {
          if (
            !seen.has(j) &&
            size(sub(a.at, b.at)) < 2 * reach &&
            latched(a.points, faces[a.type], b.points)
          ) {
            seen.add(j);
            queue.push(j);
          }
        });
      }
      assert.equal(seen.size, rest.length, 'The swarm splits at beat ' + t);
    }
    if (t === last) break;
    for (let k = 1; k <= samples; k++) {
      const now = t + k / samples,
        movers = [];
      for (const [id, e] of active) {
        const part = profile(Math.min(1, (now - e.t) / e.d), e),
          move = spin(e.p, e.axis, e.angle * part),
          points = state[id].points.map(move),
          c = move(state[id].at);
        movers.push({ id, points: shrink(points, c), c });
      }
      for (const [i, a] of movers.entries()) {
        terrain(
          a.points,
          a.c,
          'Module ' + a.id + ' cuts into the terrain at beat ' + now.toFixed(2),
        );
        for (let j = 0; j < i; j++)
          if (size(sub(a.c, movers[j].c)) < 2 * reach) {
            pairs++;
            apart(a.points, movers[j].points, 'Two movers collide at beat ' + now.toFixed(2));
          }
        for (const s of state)
          if (!s.busy && size(sub(a.c, s.at)) < 2 * reach)
            apart(
              a.points,
              shrink(s.points, s.at),
              'A mover hits a resting module at beat ' + now.toFixed(2),
            );
      }
      if (k === samples >> 1 || k === samples) {
        const weight = [0, 0, 0],
          contact = [];
        for (const s of state) if (!s.busy) for (let i = 0; i < 3; i++) weight[i] += s.at[i];
        for (const m of movers) for (let i = 0; i < 3; i++) weight[i] += m.c[i];
        for (const s of state) {
          if (s.busy) continue;
          const low = Math.min(...s.points.map((p) => p[2])),
            foot = s.points.filter((p) => p[2] < low + 1e-6),
            m = middle(foot);
          foot.sort(
            (p, q) => Math.atan2(p[1] - m[1], p[0] - m[0]) - Math.atan2(q[1] - m[1], q[0] - m[0]),
          );
          contact.push(
            ...stands(
              foot,
              rocks.filter((b) => Math.abs(b.high[2] - low) < 1e-3),
            ),
          );
        }
        assert(contact.length, 'Nothing stands on the ground at beat ' + now.toFixed(2));
        stable = Math.min(stable, margin(contact, mul(weight, 1 / state.length)));
      }
    }
  }
  assert.equal(active.size, 0);
  // Climb work by direct integration along each arc.
  for (const e of run.events) {
    let z = e.from[2];
    for (let i = 1; i <= 240; i++) {
      const next = spin(e.p, e.axis, (e.angle * i) / 240)(e.from)[2];
      up += Math.max(0, next - z);
      z = next;
    }
  }
  assert(Math.abs(up - run.metrics.up) < 1e-3 * Math.max(1, up), 'The climb work does not add up');
  assert(
    state.every((s) => s.at[0] > run.course.exit),
    'A module is left behind',
  );
  return { checks, pairs, closest: closestCall, stable, up };
}
module.exports = audit;
Object.assign(audit, { gap, margin, stands });
