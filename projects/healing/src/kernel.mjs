import shapes from '../../shaping/src/shapes.js';
import recognition from '../../shaping/src/identify.js';
import living from './live.js';

export const { presets, library, makeShape, maskFromImage, parseMesh } = shapes;
export const { identifyText, identifyMask, identifyCells } = recognition;
export const { ROLES, heap } = living;

/** What a shape looks like to the robots. Names and presets are known already. */
function recognize(spec, cells) {
  if (spec.type === 'mask') return identifyMask(spec.mask);
  return ['hull', 'mesh', 'voxels'].includes(spec.type) ? identifyCells(cells) : null;
}

/**
 * Someone who answers questions, with a living world of its own. It sits in a worker, or on the page if
 * workers are blocked.
 */
export function serve() {
  /** @type {InstanceType<typeof living.Live> | null} */
  let live = null;
  return (job) => {
    switch (job.do) {
      case 'start':
        live = new living.Live(job);
        return live.report([], new Map());
      case 'tick':
        return live.tick();
      case 'shape': {
        const shape = makeShape(job.spec, job.n, job.options);
        return { shape, identity: recognize(job.spec, shape.cells) };
      }
      default:
        if (!live) throw Error('There is no world yet.');
        return live.act(job);
    }
  };
}
export const { buffers } = living;
