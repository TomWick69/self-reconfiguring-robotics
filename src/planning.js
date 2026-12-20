import { filterLoads, filterSkids } from './loads.mjs';
export { L } from './lab-kernel.mjs';
import { compute as lab } from './lab-kernel.mjs';
export { loadEnvelope } from './loads.mjs';
import families from './families.js';
import support from './support.js';

export const F = families,
  Support = support;

/** Compile the same constrained graph for live plans and both comparison tools. */
export function constrainedTask(map, settings) {
  let task = F.compile(map, settings);
  if (task.m.space && settings.skidLoads) return filterSkids(task, settings);
  if (!task.m.spine) return task;
  const { jam, stable, pad, massRatio, pricey } = settings;
  if (jam)
    task.arcs = task.arcs.map((row) =>
      row.filter((a) => a.act.D || a.act.kind === 'turn' || a.act.pod === 4),
    );
  if (stable) task = Support.screen(task, pad, massRatio);
  if (settings.dynamic) task = filterLoads(task, settings);
  if (pricey)
    task.arcs = task.arcs.map((row) =>
      row.map((a) =>
        a.act.D || a.act.kind === 'turn'
          ? a
          : { ...a, act: { ...a.act, E: 2 * a.act.E, J: a.act.J + a.act.E } },
      ),
    );
  task.constrained = jam || stable || pricey || settings.dynamic;
  return task;
}

let cachedKey, cachedTask;
function compiled(map, settings) {
  const key = JSON.stringify([map, settings]);
  if (key !== cachedKey) {
    cachedTask = constrainedTask(map, settings);
    cachedKey = key;
  }
  return cachedTask;
}

/** Pure data in and out. Never transfer a compiled graph across the worker boundary. */
export function compute(job, report) {
  const { map, settings, budget, fixed } = job;
  if (job.type === 'lab') return lab(job, report);
  let expanded = 0;
  function solve(task, b, locked) {
    const result = F.solve(task, b, { fixed: locked, progress: (n) => report(n + expanded) });
    expanded += result.expanded;
    return result;
  }
  if (job.type === 'race') {
    return [...Object.keys(F.spines), 'bar'].map((key) => {
      const task = constrainedTask({ ...map, key }, settings);
      const result = solve(task, budget, false),
        locked = solve(task, budget, true);
      report(expanded, key);
      return { key, result, locked };
    });
  }
  const task = compiled(map, settings);
  if (job.type === 'curve') {
    const points = new Array(41);
    // An optimum at b stays optimal down to its own energy. A failure
    // rules out every smaller cap. This uses the same deterministic ties.
    for (let b = 40; b >= 0; ) {
      const { ok, E, T, J } = solve(task, b, fixed);
      const low = ok ? E : 0;
      points.fill({ ok, E, T, J }, low, b + 1);
      report(expanded, 'Budget ' + b + ' / 40');
      b = low - 1;
    }
    return points;
  }
  const result = solve(task, budget, fixed),
    alternate = solve(task, budget, !fixed);
  let minimum = budget;
  if (!result.ok) {
    const cheapest = F.solve(task, 40, {
      fixed,
      minimumEnergy: true,
      progress: (n) => report(n + expanded),
    });
    minimum = cheapest.ok ? cheapest.E : 41;
  }
  return { result, alternate, minimum, valid: task.valid };
}
