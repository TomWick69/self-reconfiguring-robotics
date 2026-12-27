/* The cut. It takes away the modules on one side of a plane, so that one can look inside. The plane always lies
 * between two layers of cells. A module that moves through it shrinks or grows, so nobody ever sees half a cube. */
import { all, $, fill } from './shell.js';
import { smooth } from './motion.js';

const AXES = ['x', 'y', 'z'];

/**
 * @param {{ camera: () => { yaw: number, tilt: number }, changed: () => void }} hooks
 */
export function createCut({ camera, changed }) {
  let axis = -1,
    /** 1 takes away what lies further along the axis than the plane, and -1 what comes before it. */
    side = 1,
    /** How much is left, from 0 to 1. */
    part = 0.5,
    low = [0, 0, 0],
    high = [0, 0, 0];
  /** The same plane for shaders: a point stays if its product with the first three numbers is no more than the last. */
  const plane = { value: [0, 0, 0, 1] };
  const length = () => high[axis] - low[axis] + 1,
    layers = () => Math.round(part * length()),
    at = () => (side > 0 ? low[axis] - 0.5 + layers() : high[axis] + 0.5 - layers());
  function settle() {
    if (axis < 0) plane.value = [0, 0, 0, 1];
    else {
      // Cells have z up. The scene has y up.
      const p = at(),
        way = [
          [side, 0, 0],
          [0, 0, -side],
          [0, side, 0],
        ][axis];
      plane.value = [...way, side * (axis === 2 ? p + 0.5 : p)];
    }
  }
  /** @param {number} next number of an axis, or -1 for none */
  function choose(next) {
    const { yaw, tilt } = camera();
    axis = next;
    // It opens the side that one looks at.
    side = [Math.sin(yaw) > 0, Math.cos(yaw) < 0, tilt >= 0][axis] ? 1 : -1;
    show();
  }
  function show() {
    for (const button of all('[data-cut]'))
      button.setAttribute('aria-pressed', String(button.dataset.cut === (AXES[axis] ?? '')));
    $('cutAt').hidden = axis < 0;
    $('cutAt').value = String(part);
    fill($('cutAt'));
    settle();
    changed();
  }
  /** Move the plane. @param {number} next how much shall be left */
  function move(next) {
    part = Math.max(0, Math.min(1, next));
    show();
  }
  for (const button of all('[data-cut]'))
    button.onclick = () => choose(AXES.indexOf(button.dataset.cut));
  $('cutAt').oninput = () => move(+$('cutAt').value);
  // A link can open the view with a cut, such as ?cut=x:0.4.
  const [name, left] = (new URLSearchParams(location.search).get('cut') ?? '').split(':');
  if (AXES.includes(name)) {
    axis = AXES.indexOf(name);
    if (left && +left >= 0 && +left <= 1) part = +left;
    choose(axis);
  }
  return {
    plane,
    get on() {
      return axis >= 0;
    },
    /** The box of cells that the cut goes through. It may still be on its way, but the plane never lies in a cell. */
    around(from, to) {
      low = from.map(Math.round);
      high = to.map(Math.round);
      settle();
    },
    /** How much of a module is to be seen: 1 for all of it, 0 for nothing. */
    left(x, y, z) {
      if (axis < 0) return 1;
      return smooth(side * (at() - (axis === 0 ? x : axis === 1 ? y : z)) + 0.5);
    },
    /** To the next axis, and in the end back to the whole swarm. */
    next: () => choose(axis === 2 ? -1 : axis + 1),
    /** One layer more or less. */
    move: (by) => axis >= 0 && move((layers() + Math.sign(by)) / length()),
  };
}
