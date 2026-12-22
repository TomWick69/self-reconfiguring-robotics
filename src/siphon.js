/* Gravity accounting for synchronized crossings.
 *
 * A module that climbs needs work and a module that descends gives work back.
 * When both happen in the same instant a shared power line can pass the second
 * to the first. Like water in a siphon, the falling side then lifts the rising
 * side and the battery only pays for what is left. No storage is assumed unless
 * a buffer is given. Energy is in module weights times cube edges. */
'use strict';
/** Joint progress with a smooth start and stop. */
const ease = (u) => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, u)))) / 2;
/** Height of a pivoting module above its start, a fraction u of the way through its turn. */
function rise(m, u) {
  const angle = m.angle * ease(u);
  return m.a * (Math.cos(angle) - 1) + m.b * Math.sin(angle);
}
/** Lever arm of the module's weight about the hinge, a fraction u of the way through its turn. */
function torque(m, u) {
  const angle = m.angle * ease(u);
  return m.b * Math.cos(angle) - m.a * Math.sin(angle);
}
/** Length of one tick of the run's clock, in the time a joint needs for a quarter turn. */
const tick = (run) => run.beat / (Math.PI / 2);
/**
 * Work done against and by gravity in each short slice of the run.
 *
 * Heat is the squared joint torque over time. A motor with constant K wastes
 * (weight x edge)^2 / K^2 times that as heat, however slowly it moves.
 * @param {any} run
 * @param {{samples?: number, lag?: (e: any) => number}} [options] samples per tick.
 * lag starts a pivot late, in ticks.
 */
function flows(run, { samples = Math.max(2, Math.ceil(24 / run.phases)), lag = () => 0 } = {}) {
  const most = run.events.reduce((a, e) => Math.max(a, lag(e)), 0),
    size = Math.ceil((run.beats + most) * samples) + 1,
    up = new Float64Array(size),
    down = new Float64Array(size),
    heat = new Float64Array(size),
    stock = new Float64Array(size + 1),
    slice = tick(run) / samples;
  for (const e of run.events) {
    const late = lag(e),
      first = Math.floor((e.t + late) * samples),
      last = Math.ceil((e.t + e.d + late) * samples),
      part = (i) => (i / samples - late - e.t) / e.d;
    let before = 0;
    for (let i = first; i < last; i++) {
      const now = rise(e, part(i + 1)),
        step = now - before,
        middle = part(i + 0.5);
      if (step > 0) up[i] += step;
      else down[i] -= step;
      if (middle > 0 && middle < 1) heat[i] += torque(e, middle) ** 2 * slice;
      before = now;
    }
  }
  // Height gained by the whole swarm since the start.
  for (let i = 0; i < size; i++) stock[i + 1] = stock[i] + up[i] - down[i];
  return { up, down, heat, stock, slice, size };
}
/**
 * Battery work for one crossing when all joints share a power line.
 *
 * @param {ReturnType<typeof flows>} flow
 * @param {{share?: number, buffer?: number, loss?: number}} [options] share is the
 * part of the falling work that arrives as lifting work elsewhere. buffer is the
 * capacity of a small store for whatever cannot be used at once. loss weighs the
 * motor heat: weight x edge x quarter-turn time / motor constant^2. The trace and
 * its peak are powers, in weights x edges per quarter-turn time.
 */
function battery({ up, down, heat, size, slice }, { share = 0, buffer = 0, loss = 0 } = {}) {
  let work = 0,
    peak = 0,
    store = 0,
    spilled = 0;
  const trace = new Float64Array(size);
  for (let i = 0; i < size; i++) {
    let need = up[i] - share * down[i] + loss * heat[i];
    if (need < 0) {
      const kept = Math.min(buffer - store, -need);
      store += kept;
      spilled += -need - kept;
      need = 0;
    } else if (store > 0) {
      const used = Math.min(store, need);
      store -= used;
      need -= used;
    }
    work += need;
    trace[i] = need / slice;
    peak = Math.max(peak, trace[i]);
  }
  return { work, peak, spilled, trace };
}
/**
 * Battery work when every module lives on its own supply and can pass nothing on.
 * A falling joint may still pay for its own heat. Timing makes no difference here.
 */
function alone(run, { share = 0, loss = 0, samples = 24 } = {}) {
  let work = 0;
  for (const e of run.events) {
    const steps = e.d * samples,
      slice = tick(run) / samples;
    let before = 0;
    for (let i = 0; i < steps; i++) {
      const now = rise(e, (i + 1) / steps),
        step = now - before;
      work += Math.max(
        0,
        (step > 0 ? step : share * step) + loss * torque(e, (i + 0.5) / steps) ** 2 * slice,
      );
      before = now;
    }
  }
  return work;
}
/**
 * Least battery work for these pivots, however well they are timed and shared.
 *
 * The battery has to raise the swarm's weight to its highest point, and it has to
 * make up for the part of the falling work that is lost on the way.
 */
function bound(flow, share = 1) {
  const total = (list) => list.reduce((a, b) => a + b, 0),
    high = flow.stock.reduce((a, b) => Math.max(a, b), 0);
  return Math.max(high, total(flow.up) - share * total(flow.down));
}
/** Part of the falling work that finds a climbing partner in the same instant, from 0 to 1. */
function match(flow, share = 1) {
  const lift = flow.up.reduce((a, b) => a + b, 0);
  return lift ? (lift - battery(flow, { share }).work) / (share * lift) : 0;
}
/**
 * Start every lane a fixed delay after the one beside it, like the cylinders of an engine.
 *
 * Routes, pivots and their order stay the same, so nothing has to be planned again
 * and the crossing takes only the delay longer. Every lane has to keep to its own
 * cells, so plan with `keep`. The delay is in beats and rounded to twelfths.
 */
function stagger(run, delay) {
  const twelfths = Math.round(delay * 12),
    divisor = [12, 6, 4, 3, 2, 1].find((k) => twelfths % k === 0),
    phases = 12 / divisor,
    events = run.events.map((e) => ({
      ...e,
      t: e.t * phases + (e.lane * twelfths) / divisor,
      d: e.d * phases,
    }));
  events.sort((a, b) => a.t - b.t || a.id - b.id);
  const beats = events.reduce((a, e) => Math.max(a, e.t + e.d), 0);
  return {
    ...run,
    phases: run.phases * phases,
    beat: run.beat / phases,
    beats,
    delay: twelfths / 12,
    events,
    metrics: { ...run.metrics, beats, time: (beats * tick(run)) / phases },
  };
}
/** Battery work for every delay between lanes, from none to `most` ticks in steps of a twelfth. */
function sweep(run, { share = 0.8, most = 4 } = {}) {
  const steps = 12,
    lanes = Array.from({ length: run.lanes }, (_, lane) =>
      flows({ ...run, events: run.events.filter((e) => e.lane === lane) }, { samples: steps }),
    ),
    { size, slice } = lanes[0];
  return Array.from({ length: most * steps + 1 }, (_, late) => {
    const total = size + late * (run.lanes - 1),
      up = new Float64Array(total),
      down = new Float64Array(total);
    for (const [k, lane] of lanes.entries())
      for (let i = 0; i < size; i++) {
        up[i + k * late] += lane.up[i];
        down[i + k * late] += lane.down[i];
      }
    return battery({ up, down, heat: up, stock: up, size: total, slice }, { share }).work;
  });
}
/** Shortest delay between lanes that comes within 3% of the least battery work. */
function tune(run, { share = 0.8, most = 4, costs = sweep(run, { share, most }) } = {}) {
  if (run.lanes < 2) return 0;
  const least = Math.min(...costs);
  return costs.findIndex((c) => c <= least * 1.03) / 12;
}
module.exports = {
  ease,
  rise,
  torque,
  tick,
  flows,
  battery,
  alone,
  bound,
  match,
  stagger,
  sweep,
  tune,
};
