import engine from './engine.js';

export const L = engine;
export function compute(job, report) {
  const run = L.simulate(job.map, job.o, report);
  if (!job.stats && job.o.policy !== 'fixed' && L.courses.isCourse(job.map.kind)) {
    const { ok, reason, metrics, frames } = L.simulate(job.map, { ...job.o, policy: 'fixed' });
    run.fixed = { ok, reason, metrics, path: ok ? frames.map((f) => f.p) : [] };
  }
  return job.stats ? { metrics: run.metrics, ok: run.ok, reason: run.reason } : run;
}
