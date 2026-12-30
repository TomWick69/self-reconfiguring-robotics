import lattice from './lattice.js';
import crossing from './crossing.js';
import siphon from './siphon.js';

export const { definitions, stances, shape, dip } = lattice;
export const { courses, defaults, fitted } = crossing;
export const {
  MOTOR,
  ease,
  torque,
  tick,
  flows,
  battery,
  alone,
  bound,
  stagger,
  listen,
  sweep,
  tune,
} = siphon;

/** A low cluster waiting in front of the obstacle, for swarms that never get going. */
function lineup(base, stance, count) {
  const body = shape(base, stance),
    modules = [],
    seen = new Set(),
    open = [{ cell: [0, 0, 0, 0], at: body.at([0, 0, 0, 0]), cost: 0 }];
  while (modules.length < count && open.length) {
    let pick = 0;
    for (let i = 1; i < open.length; i++) if (open[i].cost < open[pick].cost) pick = i;
    const [{ cell, at }] = open.splice(pick, 1),
      [u, v, w, t] = cell;
    if (seen.has('' + cell)) continue;
    seen.add('' + cell);
    modules.push({ at: [at[0], at[1], at[2] + body.floor], type: t });
    for (const { cell: d, center, contact } of body.near[t]) {
      const next = at.map((x, k) => x + center[k]);
      if (contact !== 'face' || next[2] < -1e-6) continue;
      open.push({
        cell: [u + d[0], v + d[1], w + d[2], d[3]],
        at: next,
        cost: Math.hypot(next[0] / 2.4, next[1]) + 2.6 * next[2],
      });
    }
  }
  const front = Math.max(...modules.map((m) => m.at[0])) + 1.6;
  for (const m of modules) m.at[0] -= front;
  return modules;
}

/**
 * The same crossing seen in a mirror across the way. Every course looks the same
 * from both sides, so this is a valid plan too. A shape that is not symmetric
 * stays as it is.
 */
export function mirror(run) {
  const { bodies } = shape(run.shape, run.stance),
    flip = ([x, y, z]) => [x, -y, z],
    key = (points) =>
      points
        .map((p) => p.map((x) => (Math.round(x * 1e6) / 1e6 + 0).toFixed(6)).join())
        .sort()
        .join(' '),
    keys = bodies.map((b) => key(b.points)),
    swap = bodies.map((b) => keys.indexOf(key(b.points.map(flip))));
  if (swap.includes(-1)) return run;
  return {
    ...run,
    modules: run.modules.map((m) => ({ ...m, at: flip(m.at), type: swap[m.type] })),
    strands: run.strands.map((strand) => strand.map(flip)),
    events: run.events.map((e) => ({
      ...e,
      type: swap[e.type],
      kind: swap[e.kind],
      from: flip(e.from),
      to: flip(e.to),
      p: flip(e.p),
      // The axis of a turn keeps its part along the mirror's normal and loses its sign elsewhere.
      axis: [-e.axis[0], e.axis[1], -e.axis[2]],
    })),
  };
}
/** Whether the swarm passes the obstacle on the side that faces away from the viewer. */
const hidden = ({ course, strands }) =>
  strands[0].reduce((sum, [x, y]) => sum + (x > -1 && x < course.exit ? y : 0), 0) > 0;

/**
 * Plan a crossing in step. Prisms can keep to their lanes, so for the siphon gait the
 * lanes only have to start at different moments. Cubes would lose a third of their
 * speed that way. They and any single file get a second plan, in which climbing
 * modules are paired with falling ones.
 */
export function compute(job, report) {
  const { base, stance, kind, options, modules, lanes } = job,
    strict = lanes > 1 && base !== 'cube',
    course = fitted(base, stance, kind, options),
    plan = (label, more) =>
      crossing.cross({
        shape: base,
        stance,
        course,
        modules,
        lanes,
        keep: strict,
        progress: (done, all) => report(done, label + ' ' + Math.round((100 * done) / all) + '%'),
        ...more,
      });
  const run = plan('Planning', {}),
    paired = run.ok && !strict && !job.plain ? plan('Pairing climbers', { siphon: true }) : null;
  if (!run.ok)
    Object.assign(run, {
      modules: lineup(base, stance, modules),
      events: [],
      strands: [],
      beats: 0,
      phases: 1,
    });
  const near = (r) => (r?.ok && kind === 'around' && hidden(r) ? mirror(r) : r);
  return { run: near(run), strict, paired: paired?.ok ? near(paired) : null };
}
