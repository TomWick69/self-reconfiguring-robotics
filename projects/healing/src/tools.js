/* What a person can do to the swarm with the pointer: look at a module, smash, cut, carry, feed, and put up a
 * flag. A tool shows what would happen before anything happens. */
import { $ } from '../../shaping/src/shell.js';
import { heap, ROLES } from './kernel.mjs';
import { find } from './film.js';
import { beside } from './scene.js';

const DEAD = ROLES.indexOf('dead');
/** Everything alive that hangs together with a module, as places in the frame. */
export function partOf(frame, start) {
  const list = [start],
    seen = new Set(list);
  for (const i of list)
    for (let way = 0; way < 6; way++) {
      const next = beside(frame, i, way);
      if (next < 0 || seen.has(next) || frame.role[next] === DEAD) continue;
      seen.add(next);
      list.push(next);
    }
  return list;
}
const cellOf = (frame, i) => Array.from(frame.cell.subarray(3 * i, 3 * i + 3)),
  /** The one of the four directions on the floor that comes closest. */
  level = ([x, y]) => (Math.abs(x) >= Math.abs(y) ? [Math.sign(x) || 1, 0] : [0, Math.sign(y)]);

/**
 * @param {{
 *   scene: () => any, frame: () => any, act: (job: any) => void, pick: (id: number) => void,
 *   show: (marks: { carry?: any, hot?: Set<number> | null, cold?: Set<number> | null,
 *     cells?: number[][] | null }) => void,
 *   hold: (on: boolean) => void, size: (name: string) => number, flag: () => number[] | null,
 *   say: (text: string, seconds?: number) => void,
 * }} hooks frame: what the swarm looks like right now. act: do it. show: mark something. hold: stop the time
 */
export function createTools({ scene, frame, act, pick, show, hold, size, flag, say }) {
  let name = 'look';
  const knife = $('knife'),
    blade = /** @type {SVGLineElement} */ (/** @type {unknown} */ (knife.firstElementChild));

  /** All modules within the reach of a blow. */
  function near(id, radius) {
    const f = frame(),
      i = find(f, id),
      hit = new Set();
    if (i < 0) return hit;
    const [x, y, z] = cellOf(f, i);
    for (let k = 0; k < f.n; k++)
      if (Math.hypot(f.cell[3 * k] - x, f.cell[3 * k + 1] - y, f.cell[3 * k + 2] - z) <= radius)
        hit.add(f.id[k]);
    return hit;
  }
  /** Where new modules would go. */
  function gift({ id, side, floor }) {
    const f = frame();
    let cell = null;
    if (id >= 0) {
      const i = find(f, id);
      if (i >= 0) cell = cellOf(f, i).map((x, k) => x + side[k]);
    } else if (floor) cell = [Math.round(floor[0]), Math.round(floor[1]), 0];
    if (!cell || cell[2] < 0) return null;
    const taken = Array.from({ length: f.n }, (_, i) => cellOf(f, i));
    return { cell, cells: heap(cell, size('feed'), taken) };
  }
  /** The modules on the smaller side of a stroke through the picture, and where to pull them. */
  function slice(from, to) {
    const f = frame(),
      points = scene().flat(),
      [dx, dy] = [to[0] - from[0], to[1] - from[1]],
      long = Math.hypot(dx, dy);
    if (long < 12) return null;
    /** Distance from the stroke, and how far along it. */
    const side = points.map(({ at }) => ((at[0] - from[0]) * dy - (at[1] - from[1]) * dx) / long),
      along = points.map(({ at }) => ((at[0] - from[0]) * dx + (at[1] - from[1]) * dy) / long);
    let best = null;
    const left = new Set(points.map((_, i) => i));
    for (const start of left) {
      const part = partOf(f, start);
      for (const i of part) left.delete(i);
      if (f.role[start] === DEAD) continue;
      const halves = [part.filter((i) => side[i] > 0), part.filter((i) => side[i] <= 0)];
      // The stroke has to go through this robot, not just past it.
      const crossed = part.some((i) => Math.abs(side[i]) < 30 && along[i] > 0 && along[i] < long);
      if (!halves[0].length || !halves[1].length || !crossed) continue;
      const small = halves[0].length <= halves[1].length ? 0 : 1;
      if (!best || part.length > best.part.length)
        best = { part, cut: halves[small], rest: halves[1 - small] };
    }
    if (!best) return null;
    const middle = (list) =>
      [0, 1].map((k) => list.reduce((sum, i) => sum + points[i].cell[k], 0) / list.length);
    const [a, b] = [middle(best.cut), middle(best.rest)];
    return { ids: best.cut.map((i) => f.id[i]), way: level([a[0] - b[0], a[1] - b[1]]) };
  }
  const local = (e) => {
    const box = $('grid').getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  };

  const none = { claim: () => null, tap: () => {}, hover: () => {}, leave: () => show({}) };
  /** @type {Record<string, import('./scene.js').Tool>} */
  const tools = {
    look: {
      ...none,
      tap: (e) => pick(scene().hit(e).id),
    },
    smash: {
      ...none,
      hover(e) {
        const { id } = scene().hit(e);
        show({ hot: id >= 0 ? near(id, size('smash')) : null });
      },
      tap(e) {
        const { id } = scene().hit(e);
        show({});
        if (id < 0) return say('Click on a robot to break a piece out of it.', 3);
        act({ do: 'smash', id, radius: size('smash') });
      },
    },
    kill: {
      ...none,
      hover(e) {
        const { id } = scene().hit(e);
        show({ hot: id >= 0 ? near(id, size('kill')) : null });
      },
      tap(e) {
        const { id } = scene().hit(e);
        show({});
        if (id < 0) return say('Click on a module to switch it off for good.', 3);
        const f = frame(),
          alive = [...near(id, size('kill'))].some((one) => f.role[find(f, one)] !== DEAD);
        if (alive) act({ do: 'kill', id, radius: size('kill') });
        else say('It is dead already. Only Smash takes it away.', 3);
      },
    },
    cut: {
      ...none,
      claim(e, pan) {
        if (pan) return null;
        const from = local(e);
        let cut = null;
        hold(true);
        return {
          move(next) {
            const to = local(next);
            knife.removeAttribute('hidden');
            for (const [key, value] of Object.entries({
              x1: from[0],
              y1: from[1],
              x2: to[0],
              y2: to[1],
            }))
              blade.setAttribute(key, String(value));
            cut = slice(from, to);
            show({ cold: cut && new Set(cut.ids) });
          },
          end(_, moved, completed) {
            knife.setAttribute('hidden', '');
            show({});
            hold(false);
            if (!completed) return;
            if (cut) act({ do: 'cut', ...cut });
            else say('Draw a line right through a robot to cut it.', 3);
          },
        };
      },
    },
    carry: {
      ...none,
      hover(e) {
        const { id } = scene().hit(e);
        show({ cold: id >= 0 ? hand(id) : null });
      },
      claim(e, pan) {
        const { id } = pan ? { id: -1 } : scene().hit(e);
        if (id < 0) return null;
        const f = frame();
        if (f.role[find(f, id)] === DEAD) {
          say('A dead module holds on to its neighbors and cannot be carried.', 4);
          return null;
        }
        const ids = hand(id),
          list = [...ids].map((module) => cellOf(f, find(f, module))),
          // The point that was taken stays under the pointer.
          i = find(f, id),
          height = f.cell[3 * i + 2] + 0.5,
          start = ground(e, height),
          full = new Set(
            Array.from({ length: f.n }, (_, k) => k)
              .filter((k) => !ids.has(f.id[k]))
              .map((k) => cellOf(f, k).join()),
          );
        let by = [0, 0],
          free = true;
        hold(true);
        return {
          move(next) {
            const at = start && ground(next, height);
            if (!at) return;
            by = [Math.round(at[0] - start[0]), Math.round(at[1] - start[1])];
            free = !list.some(([x, y, z]) => full.has([x + by[0], y + by[1], z].join()));
            show({ carry: { ids, by }, cold: free ? ids : null, hot: free ? null : ids });
          },
          end(_, moved, completed) {
            show({});
            hold(false);
            if (!completed || (!by[0] && !by[1])) return;
            if (free) act({ do: 'carry', id, by });
            else say('Another robot is in the way.', 3);
          },
        };
      },
      tap: () => say('Drag a robot along the floor. Two that touch become one.', 4),
    },
    feed: {
      ...none,
      hover: (e) => show({ cells: gift(scene().hit(e))?.cells ?? null }),
      tap(e) {
        const next = gift(scene().hit(e));
        show({});
        if (next?.cells.length) act({ do: 'feed', cell: next.cell, count: size('feed') });
      },
    },
    flag: {
      ...none,
      tap(e) {
        const { id, floor } = scene().hit(e);
        let at = floor && floor.map(Math.round);
        if (id >= 0) at = cellOf(frame(), find(frame(), id)).slice(0, 2);
        if (!at) return;
        const old = flag();
        // A click on the flag takes it away.
        act({ do: 'goal', at: old && Math.hypot(at[0] - old[0], at[1] - old[1]) < 1 ? null : at });
      },
    },
  };
  /** The whole robot to which a module belongs. */
  function hand(id) {
    const f = frame(),
      i = find(f, id);
    return new Set(i < 0 ? [] : partOf(f, i).map((k) => f.id[k]));
  }
  function ground(e, height) {
    const { rig } = scene();
    rig.cast(e);
    const at = rig.surface(height);
    return at && [at.x, -at.z];
  }

  return {
    get now() {
      return tools[name];
    },
    get name() {
      return name;
    },
    choose(next) {
      name = next;
      show({});
    },
    near,
    slice,
  };
}
