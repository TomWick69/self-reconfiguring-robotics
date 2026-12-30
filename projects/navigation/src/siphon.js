/* Gravity accounting for synchronized crossings.
 *
 * A module that climbs needs work and a module that descends gives work back.
 * When both happen in the same instant a shared power line can pass the second
 * to the first. Like water in a siphon, the falling side then lifts the rising
 * side and the battery only pays for what is left. No storage is assumed unless
 * a buffer is given.
 *
 * Energy is in module weights times cube edges, so one unit lifts a module by one
 * edge. Whatever the battery pays is electricity. A motor turns only a part of it
 * into lifting work, and it makes no difference whether that electricity comes from
 * the battery or from a falling module. */
'use strict';
/**
 * The part of its electricity that a motor with its gear turns into lifting work. Brakes that
 * feed the line are taken to be as good, so 0.8 of the falling work can lift another module.
 */
const MOTOR = Math.sqrt(0.8);
/** No line hands on more than all of the falling work, and the motor behind it wastes its part. */
function possible(share, motor) {
  if (!(motor > 0 && motor <= 1)) throw Error('A motor turns a part of its electricity into work');
  if (!(share >= 0 && share <= motor * (1 + 1e-9)))
    throw Error('The share of the falling work lies between zero and the efficiency of the motor');
}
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
  if (run.events.some((e) => !(e.t + lag(e) >= 0)))
    throw Error('A pivot cannot start before the run does');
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
        // A pivot can begin and end inside a slice. It wastes heat only while it lasts.
        begin = Math.max(0, part(i)),
        end = Math.min(1, part(i + 1));
      if (step > 0) up[i] += step;
      else down[i] -= step;
      if (end > begin)
        heat[i] += torque(e, (begin + end) / 2) ** 2 * (end - begin) * e.d * tick(run);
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
 * Climbing motors take the work that they do divided by `motor` out of the line. Falling
 * modules feed in their work times share / motor, which the climbing motors turn into
 * lifting work times `share`. The battery adds what is missing.
 *
 * @param {ReturnType<typeof flows>} flow
 * @param {{share?: number, motor?: number, buffer?: number, loss?: number}} [options] share
 * is the part of the falling work that arrives as lifting work elsewhere, and motor the
 * part of its electricity that a motor turns into lifting work. buffer is the capacity
 * of a small store for whatever cannot be used at once. loss weighs the heat of holding
 * a load: weight x edge x quarter-turn time / motor constant^2. The trace and its peak
 * are powers, in weights x edges per quarter-turn time.
 */
function battery(
  { up, down, heat, size, slice },
  { share = 0, motor = MOTOR, buffer = 0, loss = 0 } = {},
) {
  possible(share, motor);
  let work = 0,
    peak = 0,
    store = 0,
    spilled = 0;
  const trace = new Float64Array(size);
  for (let i = 0; i < size; i++) {
    let need = (up[i] - share * down[i]) / motor + loss * heat[i];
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
 * A falling joint may still pay for its own heat. With a buffer it also saves up to
 * that much for the next climbs of the same module. Timing makes no difference here.
 */
function alone(run, { share = 0, motor = MOTOR, loss = 0, buffer = 0, samples = 24 } = {}) {
  possible(share, motor);
  const stores = new Float64Array(run.modules.length);
  let work = 0;
  // Events come in the order of their start, and a module makes one move at a time.
  for (const e of run.events) {
    const steps = e.d * samples,
      slice = tick(run) / samples;
    let before = 0,
      store = stores[e.id];
    for (let i = 0; i < steps; i++) {
      const now = rise(e, (i + 1) / steps),
        step = now - before,
        need =
          (step > 0 ? step : share * step) / motor +
          loss * torque(e, (i + 0.5) / steps) ** 2 * slice,
        paid = Math.max(0, need - store);
      store = Math.min(buffer, store - need + paid);
      work += paid;
      before = now;
    }
    stores[e.id] = store;
  }
  return work;
}
/**
 * Least battery work for this run, even with a perfect store of any size on the line.
 *
 * Up to any moment the battery has paid for all the climbing so far, less what the
 * falling so far could pass on. At the end this is the work that was lost on the way.
 * Before that it is the price of the first climb, which primes the siphon.
 */
function bound({ up, down }, share = MOTOR ** 2, motor = MOTOR) {
  possible(share, motor);
  let paid = 0,
    most = 0;
  for (let i = 0; i < up.length; i++) {
    paid += up[i] - share * down[i];
    most = Math.max(most, paid);
  }
  return most / motor;
}
/**
 * Of the falling work that the line could hand on, the part that finds a climbing partner
 * in the same instant, from 0 to 1. The swarm may end higher or lower than it began.
 */
function match(flow, share = 1) {
  const sum = (list) => list.reduce((a, b) => a + b, 0),
    offer = share * sum(flow.down);
  // Ideal motors would leave to the battery just the climbing that nobody falls for.
  return offer ? (sum(flow.up) - battery(flow, { share, motor: 1 }).work) / offer : 0;
}
/** The totals of a run after a change of its timing. The moves stay the same. */
function retimed(run, events, beats, phases) {
  const change = new Int32Array(beats + 1);
  let busy = 0,
    now = 0,
    peak = 0;
  for (const e of events) {
    change[e.t]++;
    change[e.t + e.d]--;
    busy += e.d;
  }
  for (const x of change) peak = Math.max(peak, (now += x));
  const mean = beats ? busy / beats : 0;
  return { ...run.metrics, beats, time: (beats * tick(run)) / phases, peak, mean };
}
/**
 * Start every lane a fixed delay after the one beside it, like the cylinders of an engine.
 *
 * Routes, pivots and their order stay the same, so nothing has to be planned again
 * and the crossing takes only the delay longer. Every lane has to keep to its own
 * cells, so plan with `keep`. The delay is in beats and rounded to twelfths. A list
 * gives every lane a start of its own.
 * @param {any} run
 * @param {number | number[]} delay
 */
function stagger(run, delay) {
  const starts = Array.from({ length: run.lanes }, (_, lane) =>
    Array.isArray(delay) ? Math.round(delay[lane] * 12) : lane * Math.round(delay * 12),
  );
  if (starts.some((late) => !(late >= 0))) throw Error('A lane cannot start before the run does');
  const divisor = [12, 6, 4, 3, 2, 1].find((k) => starts.every((late) => late % k === 0)),
    phases = 12 / divisor,
    events = run.events.map((e) => ({
      ...e,
      t: e.t * phases + starts[e.lane] / divisor,
      d: e.d * phases,
    }));
  events.sort((a, b) => a.t - b.t || a.id - b.id);
  const beats = events.reduce((a, e) => Math.max(a, e.t + e.d), 0);
  return {
    ...run,
    phases: run.phases * phases,
    beat: run.beat / phases,
    beats,
    delay: Array.isArray(delay) ? starts.map((late) => late / 12) : Math.round(delay * 12) / 12,
    events,
    metrics: retimed(run, events, beats, phases),
  };
}
/**
 * Let the lanes find their timing by listening to the shared line.
 *
 * Every lane runs on its own clock. It knows its own draw and the load on the line,
 * which shows as a dip in the voltage. If the line is loaded more while its own draw
 * grows than while it shrinks, the lane slows down by up to `most`. This leads
 * downhill on the ripple of the line, so lanes that climb together drift apart. No
 * lane has to know how many others there are or what they are doing.
 *
 * What a lane adds to the line is the draw of its plan times the pace at which it runs.
 * It compares both signals over the last part of its own plan, and only their ups and
 * downs count. So a steady load says nothing, and a lane learns nothing while it waits.
 *
 * Plan with `keep`, as for `stagger`. The result is a run like any other, on a clock
 * twelve times as fine. `starts` are the beats in which the lanes begin. `speed` gives
 * the rate of a lane's clock at some beat, from 1 down to 0, and `noise` any other load on
 * the line. At rate 0 the lane is held up: pivots in the air finish, and no other starts.
 * `memory` is the time over which a lane listens, in ticks of its plan.
 * @param {any} run
 * @param {{share?: number, most?: number, gain?: number, memory?: number, starts?: number[], speed?: (lane: number, beat: number) => number, noise?: (beat: number) => number}} [options]
 */
function listen(
  run,
  {
    share = 0.8,
    most = 0.1,
    gain = 4,
    memory = 8,
    starts = [],
    speed = () => 1,
    noise = () => 0,
  } = {},
) {
  const samples = 24,
    fade = 1 / (memory * samples),
    lanes = Array.from({ length: run.lanes }, (_, i) => {
      const late = (starts[i] ?? 0) * run.phases;
      if (!(late >= 0 && late < 1e6)) throw Error('A lane cannot start before the run does');
      return {
        // Pivots that start in the same tick, and the next of these groups.
        groups: together(run, i, share, samples),
        next: 0,
        air: [],
        // Where the lane is in its own plan, in samples, how fast it moves on, and when it
        // left every tick of the plan behind.
        place: -late * samples,
        pace: 1,
        passed: [],
        // Fading sums: of nothing, of its own growing draw, of the load, and of their products.
        sums: new Float64Array(6),
      };
    }),
    at = (list, x) => {
      const i = Math.floor(x);
      return i < 0 || i + 1 >= list.length ? 0 : list[i] + (list[i + 1] - list[i]) * (x - i);
    },
    growth = ({ draw }, x) => at(draw, x + 1.5) - at(draw, x - 0.5),
    patience = 100 * (run.beats * samples - Math.min(...lanes.map((l) => l.place)) + samples);
  for (let now = 0; lanes.some((l) => l.passed.length <= run.beats || l.air.length); now++) {
    if (now > patience) throw Error('A lane is held up for good');
    const beat = now / samples / run.phases;
    let net = noise(beat) / samples;
    for (const l of lanes)
      for (const group of l.air) net += l.pace * at(group.draw, group.place + 0.5);
    for (const [i, l] of lanes.entries()) {
      const clock = speed(i, beat);
      if (!(clock >= 0 && clock <= 1))
        throw Error('The clock of a lane runs at its full rate or slower');
      if (clock > 0) {
        let slope = 0;
        for (const group of l.air) slope += growth(group, group.place);
        for (let k = l.next; k < l.groups.length && l.groups[k].from < l.place + 1.5; k++)
          slope += growth(l.groups[k], l.place - l.groups[k].from);
        const alike = l.place < 0 ? 0 : heard(l, slope, net, fade);
        l.pace = clock * (1 - Math.min(most, Math.max(0, gain * most * alike)));
      }
      const begin = l.place,
        // A lane that is held up still gets to the end of a tick, where the next pivots wait.
        end = clock ? begin + l.pace : Math.min(begin + l.pace, whole(begin, samples));
      for (const group of l.air) {
        const from = group.place;
        group.place += l.pace;
        for (let k = whole(from, samples) / samples || 1; k * samples <= group.place + 1e-9; k++)
          group.ends[k] ??= now + (k * samples - from) / l.pace;
      }
      l.air = l.air.filter((group) => group.place + 1e-9 < group.lasts * samples);
      for (let k = Math.max(0, whole(begin, samples) / samples); k * samples < end - 1e-9; k++)
        l.passed[k] ??= (now + (k * samples - begin) / l.pace) / samples;
      for (; l.next < l.groups.length && l.groups[l.next].from < end - 1e-9; l.next++) {
        const group = l.groups[l.next];
        group.ends[0] = now + (group.from - begin) / l.pace;
        group.place = end - group.from;
        l.air.push(group);
      }
      l.place = end;
    }
  }
  const fine = 12,
    // Equal moments have to round alike, whatever the last digits say.
    when = (x) => Math.round((x * fine) / samples + 1e-6),
    events = lanes.flatMap((l) =>
      l.groups.flatMap(({ events, ends }) =>
        events.map((e) => ({ ...e, t: when(ends[0]), d: when(ends[e.d]) - when(ends[0]) })),
      ),
    );
  events.sort((a, b) => a.t - b.t || a.id - b.id);
  const beats = events.reduce((a, e) => Math.max(a, e.t + e.d), 0);
  return {
    ...run,
    phases: run.phases * fine,
    beat: run.beat / fine,
    beats,
    events,
    // The moment when every lane leaves each tick of the plan. Fast lanes have run on past its end.
    clocks: lanes.map((l) => l.passed.slice(0, run.beats + 1)),
    metrics: retimed(run, events, beats, fine),
  };
}
/** The end of the tick that a place lies in, or the place itself between two ticks. */
const whole = (place, samples) => Math.ceil(place / samples - 1e-9) * samples;
/** The pivots of one lane by the tick in which they start, with what they draw from then on. */
function together(run, lane, share, samples) {
  const groups = new Map();
  for (const e of run.events) {
    if (e.lane !== lane) continue;
    let group = groups.get(e.t);
    if (!group)
      groups.set(
        e.t,
        (group = { from: e.t * samples, lasts: 0, events: [], draw: [0], place: 0, ends: [] }),
      );
    group.events.push(e);
    group.lasts = Math.max(group.lasts, e.d);
    const steps = e.d * samples;
    let before = 0;
    for (let i = 0; i < steps; i++) {
      const now = rise(e, (i + 1) / steps),
        step = now - before;
      group.draw[i + 1] = (group.draw[i + 1] ?? 0) + (step > 0 ? step : share * step);
      before = now;
    }
  }
  for (const group of groups.values()) group.draw.push(0);
  return [...groups.values()].sort((a, b) => a.from - b.from);
}
/**
 * How much the load on the line rises and falls along with the growing draw of a lane, from
 * -1 to 1. Older values fade. Both means are taken off the product, so a steady load says
 * nothing, and a small ripple on a large load says little.
 */
function heard({ sums, pace }, own, load, fade) {
  const part = fade * pace,
    keep = (i, x) => (sums[i] += part * (x - sums[i])),
    all = keep(0, 1),
    both = all * keep(5, own * load) - keep(1, own) * keep(2, load),
    size = all * Math.sqrt(keep(3, own * own) * keep(4, load * load));
  return size > 1e-12 ? both / size : 0;
}
/** Battery work for every delay between lanes, from none to `most` ticks in steps of a twelfth. */
function sweep(run, { share = 0.8, motor = MOTOR, most = 4 } = {}) {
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
    return battery({ up, down, heat: up, stock: up, size: total, slice }, { share, motor }).work;
  });
}
/** Shortest delay between lanes that comes within 3% of the least battery work. */
function tune(run, { share = 0.8, most = 4, costs = sweep(run, { share, most }) } = {}) {
  if (run.lanes < 2) return 0;
  const least = Math.min(...costs);
  return costs.findIndex((c) => c <= least * 1.03) / 12;
}
module.exports = {
  MOTOR,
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
  listen,
  sweep,
  tune,
};
