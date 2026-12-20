import { filterLoads } from './loads.mjs';
import engine from './engine.js';
import families from './families.js';
import support from './support.js';

export const L = engine,
  F = families,
  Support = support;

/** Compile the same constrained graph for live plans and both comparison tools. */
export function constrainedTask(map, settings) {
  let task = F.compile(map);
  if (!task.m.spine) return task;
  const { jam, stable, pad, massRatio, pricey } = settings;
  if (jam) task.arcs = task.arcs.map((row) => row.filter((a) => a.act.D || a.act.pod === 4));
  if (stable) task = Support.screen(task, pad, massRatio);
  if (settings.dynamic) task = filterLoads(task, settings);
  if (pricey)
    task.arcs = task.arcs.map((row) =>
      row.map((a) => (a.act.D ? a : { ...a, act: { ...a.act, E: 2 * a.act.E, J: a.act.J + a.act.E } })),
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
  if (job.type === 'lab') {
    const run = L.simulate(map, job.o, report);
    return job.stats ? { metrics: run.metrics, ok: run.ok, reason: run.reason } : run;
  }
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
  if (job.type === 'curve')
    return Array.from({ length: 41 }, (_, b) => {
      const { ok, E, T, J } = solve(task, b, fixed);
      report(expanded, 'Budget ' + b + ' / 40');
      return { ok, E, T, J };
    });
  const result = solve(task, budget, fixed),
    alternate = solve(task, budget, !fixed);
  let minimum = budget;
  if (!result.ok) {
    let hi = 41;
    minimum++;
    while (minimum < hi) {
      const mid = (minimum + hi) >> 1;
      if (solve(task, mid, fixed).ok) hi = mid;
      else minimum = mid + 1;
    }
  }
  return { result, alternate, minimum, valid: task.valid };
}
