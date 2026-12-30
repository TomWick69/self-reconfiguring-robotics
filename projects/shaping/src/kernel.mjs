import shapes from './shapes.js';
import hues from './hues.js';
import statics from './loads.js';
import recognition from './identify.js';
import planner from './planner.js';
import auditor from '../tests/audit.js';

export const { presets, library, makeShape, maskFromImage, parseMesh } = shapes;
export const { dye, paintPicture, paintMesh } = hues;
export const { loads, carry } = statics;
export const { identifyText, identifyMask, identifyCells } = recognition;
export const { modes, settle, align } = planner;

/** The verdict of the independent auditor, in a form that can travel between threads. */
function inspect(plan) {
  try {
    return { ok: true, error: null, report: auditor.audit(plan, { partial: !plan.ok }) };
  } catch (error) {
    const { message, code = null, tick = null, id = null } = error;
    return { ok: false, error: { message, code, tick, id }, report: null };
  }
}

/** The load on every module, without the long lists that only the study needs. */
function weigh({ cells, moving = [], ids = null }) {
  const held = carry(cells, moving),
    { stress, most, pull, push, robots } = loads(cells, held.weights, held.arms);
  return {
    stress,
    most,
    pull: Math.max(pull, held.pull),
    push,
    ids,
    grip: Math.max(...robots.map((r) => r.grip)),
    tips: robots.some((r) => r.glued),
  };
}

/** The target, moved to where most modules can stay if the job wants that. */
function aligned(job) {
  const { floor = true } = job.options ?? {};
  return job.align ? align(job.start, job.target, { floor }) : job.target;
}
/** What a shape looks like to the robots. Names and presets are known already. */
function recognize(spec, cells) {
  if (spec.type === 'mask') return identifyMask(spec.mask);
  return ['hull', 'mesh', 'voxels'].includes(spec.type) ? identifyCells(cells) : null;
}

/**
 * Everything that takes a while. It runs in a worker, or on the page if workers are blocked.
 * @param {any} job
 * @param {(done: number, label: string) => void} report
 */
export function compute(job, report) {
  switch (job.task) {
    case 'text':
      return identifyText(job.text);
    case 'shape': {
      report(0, 'Building the shape');
      const shape = makeShape(job.spec, job.n, job.options);
      return { shape, identity: job.blind ? null : recognize(job.spec, shape.cells) };
    }
    // Nobody waits for this. It makes the first question about a drawing a lot faster.
    case 'prepare':
      return recognition.prepare();
    // Two workers can plan the two directions at the same time.
    case 'half':
      return planner.half({ ...job, target: aligned(job) }, job.back, report);
    case 'plan': {
      const { start, options = {}, paint, halves } = job,
        plan = planner.plan({ start, target: aligned(job), options, paint }, report, { halves });
      report(plan.moves.length, 'Checking every move');
      return { plan, audit: inspect(plan) };
    }
    case 'loads':
      return weigh(job);
    case 'audit':
      return inspect(job.plan);
    default:
      throw Error('Unknown task: ' + job.task);
  }
}
