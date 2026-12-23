/* Replay checker. Uses coordinate pairs and explicit contacts, independent of
 * the grid stride, placement cache, perimeter generator and planner search. */
'use strict';
const assert = require('node:assert/strict'),
  L = require('../src/engine');
const near = ([x, y], [a, b]) => Math.abs(x - a) + Math.abs(y - b) === 1;
const same = ([x, y], [a, b]) => x === a && y === b;
const has = (body, p) => body.some((q) => same(q, p));
function linked(body) {
  const reached = new Set([0]);
  for (const i of reached)
    body.forEach((q, j) => {
      if (near(q, body[i])) reached.add(j);
    });
  return reached.size === body.length;
}
// Integrate positive tractive force over acceleration, cruising and braking
// distances independently of the motion model's work/energy calculation.
function checkMotion(o, failed, a, steps, attach, detach) {
  const p = L.dynamics.parameters(o.profile, o.physics),
    m = a.motion;
  const count = a.D ? o.n : 1,
    weight = count * p.mass * 9.81,
    mass = count * p.mass * (1 + p.inertia),
    active = count - Number(a.D && failed);
  const theta = Math.atan(p.grade / 100);
  const limit = active * Math.min(p.force, 9.81 * p.grip * p.mass * Math.cos(theta)),
    drag = weight * (Math.sin(theta) + Math.cos(theta) * p.rolling);
  assert(m && !m.blocked && limit > drag);
  const acceleration = Math.min(p.accel, (limit - drag) / mass);
  const length = (a.D || 1) * p.pitch;
  const braking = Math.min(p.accel, (limit + drag) / mass);
  const distance = Math.min(
    (length * braking) / (braking + acceleration),
    p.speed ** 2 / (2 * acceleration),
  );
  const peak = Math.sqrt(2 * acceleration * distance);
  const brake = peak ** 2 / (2 * braking);
  const cruise = length - distance - brake;
  const t = peak / acceleration + peak / braking + cruise / peak;
  const work =
    (drag + mass * acceleration) * distance + drag * cruise + Math.max(0, drag - mass * braking) * brake;
  assert(
    Math.abs(t - m.duration) < 1e-7 && Math.abs(work - m.work) < 1e-7 && Math.abs(peak - m.peak) < 1e-7,
  );

  const t100 = t * 100 * steps + 100 * p.latchSeconds * (attach + detach);
  const e100 =
    (100 * steps * work) / p.efficiency +
    a.T * p.idle * o.n +
    100 * (attach * p.attachJ + detach * p.detachJ);
  assert(a.T >= t100 - 1e-6 && a.T < t100 + 1 + 1e-6);
  assert(a.E >= e100 - 1e-6 && a.E < e100 + 1 + 1e-6);
}
function audit(map, run) {
  const o = run.options,
    lib = L.catalog(o.n, o.library),
    p = L.profiles[o.profile],
    { W, H } = map;
  const asPair = (v) => [v % W, Math.floor(v / W)];
  function body(f) {
    const [x, y] = asPair(f.p);
    if (lib.general)
      return lib.shapes[f.s].cells.map((q) => {
        const [i, j] = L.xy(q);
        return [x + i, y + j];
      });
    return lib.shapes[f.s].rows.flatMap((w, j) => Array.from({ length: w }, (_, i) => [x + i, y + j]));
  }
  let last,
    prior,
    energy = 0,
    time = 0,
    risk = 0,
    drives = 0,
    moves = 0,
    contacts = 0,
    checked = 0;
  for (const f of run.frames) {
    const b = body(f),
      [x, y] = asPair(f.p),
      a = f.act;
    const abs = (v) => {
      const [dx, dy] = L.xy(v);
      return [x + dx, y + dy];
    };
    function free([i, j], gate = f.gate) {
      assert(i >= 0 && i < W && j >= 0 && j < H);
      assert(!map.walls[i + W * j] && !(gate && map.door.includes(i + W * j)));
    }
    assert(b.length === o.n && new Set(b.map(String)).size === o.n && linked(b));
    b.forEach((q) => free(q));
    if (f.lock !== null) assert(has(b, abs(f.lock)));
    if (a?.D) {
      const [u, v] = asPair(last.p),
        dx = (x - u) / a.D,
        dy = (y - v) / a.D;
      assert(last.s === f.s && Number.isInteger(a.D) && a.D >= 1 && (o.cruise || a.D === 1));
      assert(Number.isInteger(dx) && Number.isInteger(dy) && Math.abs(dx) + Math.abs(dy) === 1);
      for (let k = 1; k < a.D; k++)
        for (const [i, j] of prior) free([i + k * dx, j + k * dy], last.gate);
      drives += a.D;
      if (o.physics) {
        checkMotion(o, last.lock !== null, a, 1, 0, 0);
        energy += a.E;
        time += a.T;
      } else {
        energy += p.drive * o.n + (last.lock === null ? 0 : 20);
        time += p.time;
      }
      risk += a.D * Number(b.some((q, i) => !linked(b.filter((_, j) => i !== j))));
    } else if (a) {
      assert(a.fromCell !== last.lock);
      const [sx, sy] = L.xy(a.shift || 0);
      const [lx, ly] = asPair(last.p);
      assert(x === lx + sx && y === ly + sy);
      if (last.lock !== null) assert.equal(f.lock, last.lock - (a.shift || 0));
      const abs = (v) => {
        const [dx, dy] = L.xy(v);
        return [lx + dx, ly + dy];
      };
      let cur = abs(a.fromCell);
      const core = prior.filter((q) => !same(q, cur));
      assert(core.length === o.n - 1 && linked(core));
      let attach = 0,
        detach = 0,
        steps = 0,
        turns = 0;
      for (const t of a.trace) {
        const u = abs(t.from),
          v = abs(t.to),
          s = abs(t.support);
        assert(same(u, cur) && has(core, s) && near(u, s) && !has(core, v));
        free(v, last.gate);
        if (t.via === null) {
          assert(near(u, v) && has(core, [s[0] + v[0] - u[0], s[1] + v[1] - u[1]]));
          steps++;
        } else {
          const m = abs(t.via);
          assert(near(u, m) && near(m, v) && near(s, v) && !same(u, v) && !has(core, m));
          free(m, last.gate);
          steps += 2;
          turns++;
        }
        for (const z of core) {
          if (near(u, z) && !near(v, z)) detach++;
          if (near(v, z) && !near(u, z)) attach++;
        }
        cur = v;
        checked++;
      }
      assert(has(b, cur) && core.every((q) => has(b, q)) && !has(core, cur));
      assert(a.steps === steps && a.attach === attach && a.detach === detach && a.turns === turns);
      if (o.physics) {
        checkMotion(o, last.lock !== null, a, steps, attach, detach);
        energy += a.E;
        time += a.T;
      } else {
        energy += steps * p.step + attach * p.attach + detach * p.detach;
        time += 35 * steps + 15 * (attach + detach);
      }
      risk += turns;
      contacts += attach + detach;
      moves++;
    } else
      assert(
        f.p === map.start ||
          (!map.custom && o.initial === 'line' && f.p === L.presetStart(map, o.n, o.initial)),
      );
    const [wd, we, wt, wr] = o.weights;
    assert(f.E === energy && f.T === time && f.D === drives && f.R === risk);
    assert(f.J === 100 * wd * drives + we * energy + wt * time + 100 * wr * risk);
    assert(energy <= Math.round(o.battery * 100));
    last = f;
    prior = b;
  }
  assert.equal(run.ok, last.p === map.goal && last.s === lib.home);
  for (const k of ['E', 'J', 'D', 'R', 'T', 'transfers', 'steps']) assert.equal(run.metrics[k], last[k]);
  assert.equal(run.metrics.transfers, moves);
  assert.equal(run.metrics.attach + run.metrics.detach, contacts);
  return { checked, frames: run.frames.length };
}
module.exports = audit;
