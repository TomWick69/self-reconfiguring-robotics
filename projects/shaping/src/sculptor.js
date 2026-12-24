/* Sculpting: put a shape together module by module, right on the floor of the big scene. */
import { $, all, dialog, notice, expand } from './shell.js';
import { thumb } from './thumbs.js';
import { percent, some } from './words.js';

/** How far the workshop reaches to every side and how high it is, in cells. */
const WIDE = 12,
  HIGH = 24,
  /** The least that can be called a shape. */
  LEAST = 5;
/** @param {number[]} cell */
const inside = ([x, y, z]) => Math.abs(x) <= WIDE && Math.abs(y) <= WIDE && z >= 0 && z < HIGH;

/**
 * Follow a line of sight through the cells.
 * @param {{ from: number[], way: number[] }} sight
 * @param {(cell: number[]) => boolean} full
 * @param {number} low the lowest layer that counts
 * @param {number} high the one above the highest
 * @returns {{ cell: number[], before: number[] } | null} the first full cell, and the empty one before it
 */
export function hit({ from, way }, full, low = 0, high = HIGH) {
  // Cells lie between whole numbers along z, and around them along x and y.
  const start = [from[0] + 0.5, from[1] + 0.5, from[2]],
    ends = [
      [-WIDE, WIDE + 1],
      [-WIDE, WIDE + 1],
      [low, high],
    ];
  let near = 0,
    far = Infinity;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(way[k]) < 1e-9) {
      if (start[k] < ends[k][0] || start[k] > ends[k][1]) return null;
      continue;
    }
    const a = (ends[k][0] - start[k]) / way[k],
      b = (ends[k][1] - start[k]) / way[k];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  if (near >= far) return null;
  const point = start.map((x, k) => x + way[k] * (near + 1e-6)),
    cell = point.map(Math.floor),
    turn = way.map((d) => Math.sign(d)),
    step = way.map((d) => (d ? Math.abs(1 / d) : Infinity)),
    next = way.map((d, k) =>
      d ? (d > 0 ? cell[k] + 1 - point[k] : point[k] - cell[k]) * step[k] : Infinity,
    );
  let before = null;
  for (let i = 0; i < 6 * (WIDE + HIGH); i++) {
    if (cell[2] < low || cell[2] >= high || !inside(cell)) return null;
    if (full(cell)) return { cell: [...cell], before };
    before = [...cell];
    const k = next.indexOf(Math.min(...next));
    cell[k] += turn[k];
    next[k] += step[k];
  }
  return null;
}

/**
 * @param {{
 *   scene: ReturnType<typeof import('./stage.js').createStage>, limits: number[], size: () => number,
 *   present: () => { name: string, cells: number[][] },
 *   preview: (spec: any) => Promise<any>,
 *   enter: () => void, leave: () => void,
 *   done: (result: { name: string, spec: any, n?: number }) => void,
 * }} options present gives the shape on the screen, preview builds a shape in the background, and
 *   done gets the finished one
 */
export function createSculptor({ scene, limits, size, present, preview, enter, leave, done }) {
  let active = false,
    /** @type {Map<string, number[]>} */
    cells = new Map(),
    past = [],
    future = [],
    erase = false,
    mirror = false,
    /** Twice the place of the mirror along x. */
    middle = 0,
    /** @type {number | null} */
    layer = null,
    /** @type {number[] | null} */
    spot = null;
  const full = (cell) => cells.has(cell.join());

  function draw() {
    const list = [...cells.values()],
      n = list.length;
    scene.workshop({ cells: list, layer, spot, erase, wide: WIDE, high: HIGH });
    for (const button of all('[data-hand]'))
      button.setAttribute('aria-pressed', String((button.dataset.hand === 'erase') === erase));
    $('mirror').setAttribute('aria-pressed', String(mirror));
    $('undo').disabled = !past.length;
    $('redo').disabled = !future.length;
    $('clear').disabled = !n;
    $('sculpted').textContent = n + (n === 1 ? ' module' : ' modules');
    $('done').disabled = n < LEAST;
    $('layerValue').textContent = layer === null ? 'All layers' : 'Layer ' + (layer + 1);
    $('adopt').hidden = n > 0;
    $('sculptHelp').textContent =
      layer === null
        ? erase
          ? 'Click a module to take it away. Drag to turn the view.'
          : n
            ? 'Click a face to put a module on it. Drag to turn the view.'
            : 'Click the floor to put down the first module.'
        : erase
          ? 'Drag over this layer to take modules away.'
          : 'Drag over this layer to paint modules.';
  }
  /** Remember how it was before the next change. */
  function keep() {
    past.push([...cells.values()]);
    if (past.length > 200) past.shift();
    future = [];
  }
  const restore = (list) => new Map(list.map((c) => [c.join(), c]));
  function back(from, to) {
    if (!from.length) return;
    to.push([...cells.values()]);
    cells = restore(from.pop());
    draw();
  }
  /** Add or take away one cell and its mirror image. Returns whether something changed. */
  function change(cell) {
    let changed = false;
    for (const c of mirror ? [cell, [middle - cell[0], cell[1], cell[2]]] : [cell]) {
      if (!inside(c) || full(c) !== erase) continue;
      if (erase) cells.delete(c.join());
      else cells.set(c.join(), c);
      changed = true;
    }
    return changed;
  }
  /** The cell that a click at this place would change. */
  function target(e) {
    const sight = scene.sight(e);
    if (layer !== null) {
      if (erase) return hit(sight, full, layer, layer + 1)?.cell || null;
      return onLevel(sight, layer);
    }
    const found = hit(sight, full);
    if (erase) return found?.cell || null;
    const cell = found ? found.before : onLevel(sight, 0);
    return cell && inside(cell) && !full(cell) ? cell : null;
  }
  /** Where a line of sight meets the bottom of a layer. */
  function onLevel({ from, way }, z) {
    if (Math.abs(way[2]) < 1e-6) return null;
    const t = (z - from[2]) / way[2],
      cell = [Math.round(from[0] + way[0] * t), Math.round(from[1] + way[1] * t), z];
    return t > 0 && inside(cell) ? cell.map((x) => x + 0) : null;
  }

  const tool = {
    claim(e, pan) {
      if (pan || layer === null) return null;
      const first = target(e);
      // Next to the layer a drag still turns the view.
      if (!first) return null;
      let kept = false;
      const paint = (event) => {
        const cell = target(event);
        spot = cell;
        if (!cell) return draw();
        if (full(cell) === erase && !kept) {
          keep();
          kept = true;
        }
        change(cell);
        draw();
      };
      paint(e);
      return {
        immediate: true,
        move(event) {
          for (const part of event.getCoalescedEvents?.() || [event]) paint(part);
        },
        end(event, moved, completed) {
          // Two fingers move the view, so the first one was not meant to paint.
          if (!completed && !moved && kept) back(past, []);
          if (event.pointerType === 'touch') spot = null;
          draw();
        },
      };
    },
    tap(e) {
      if (layer !== null) return;
      const cell = target(e);
      if (cell) {
        keep();
        change(cell);
      }
      spot = e.pointerType === 'touch' ? null : target(e);
      draw();
    },
    hover(e) {
      const cell = target(e);
      if (String(cell) === String(spot)) return;
      spot = cell;
      draw();
    },
    leave() {
      if (!spot) return;
      spot = null;
      draw();
    },
  };

  /** Move the marked cell with the keys, as seen from the viewer. */
  function walk(right, away, up) {
    if (!spot) spot = [0, 0, layer ?? 0];
    else {
      const turns = Math.round(scene.rig.goal.yaw / (Math.PI / 2)),
        [c, s] = [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ][((turns % 4) + 4) % 4],
        next = [spot[0] + c * right - s * away, spot[1] + s * right + c * away, spot[2] + up];
      if (layer !== null) next[2] = layer;
      if (!inside(next)) return;
      spot = next;
    }
    draw();
    $('spoken').textContent =
      'Column ' +
      spot[0] +
      ', row ' +
      spot[1] +
      ', layer ' +
      (spot[2] + 1) +
      (full(spot) ? ', full' : ', empty');
  }
  function act() {
    if (!spot || full(spot) !== erase) return;
    keep();
    change(spot);
    draw();
  }
  const keys = {
    arrowright: () => walk(1, 0, 0),
    arrowleft: () => walk(-1, 0, 0),
    arrowup: () => walk(0, 1, 0),
    arrowdown: () => walk(0, -1, 0),
    pageup: () => walk(0, 0, 1),
    pagedown: () => walk(0, 0, -1),
    enter: act,
    ' ': act,
    a: () => hand(false),
    e: () => hand(true),
    m: () => $('mirror').click(),
    escape: close,
  };
  function pressed(e) {
    if (!active || $('modal').open || !(e.target instanceof HTMLElement)) return;
    const key = e.key.toLowerCase(),
      { tagName } = e.target;
    if ((e.ctrlKey || e.metaKey) && ['z', 'y'].includes(key)) {
      if (key === 'y' || e.shiftKey) back(future, past);
      else back(past, future);
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || tagName === 'SELECT') return;
    // A slider and a button have their own use for these keys.
    if (tagName === 'INPUT' && key !== 'escape') return;
    if (tagName === 'BUTTON' && (key === ' ' || key === 'enter')) return;
    if (['0', '+', '-', '=', 'f'].includes(key)) return;
    e.stopPropagation();
    if (!Object.hasOwn(keys, key)) return;
    e.preventDefault();
    keys[key]();
  }
  window.addEventListener('keydown', pressed, true);

  function hand(next) {
    erase = next;
    spot = null;
    draw();
  }
  function open() {
    if (active) return;
    active = true;
    enter();
    notice();
    expand(false);
    document.body.classList.add('sculpting');
    $('workbench').hidden = false;
    $('adoptName').textContent = present().name;
    draw();
    $('grid').focus({ preventScroll: true });
  }
  function close() {
    if (!active) return;
    active = false;
    spot = null;
    document.body.classList.remove('sculpting');
    $('workbench').hidden = true;
    scene.workshop(null);
    leave();
  }
  $('workbench').onclick = (e) => {
    const { hand: which } = /** @type {HTMLElement} */ (e.target).closest('button')?.dataset || {};
    if (which) hand(which === 'erase');
  };
  $('mirror').onclick = () => {
    mirror = !mirror;
    draw();
  };
  $('undo').onclick = () => back(past, future);
  $('redo').onclick = () => back(future, past);
  $('clear').onclick = () => {
    keep();
    cells.clear();
    draw();
  };
  $('layer').max = String(HIGH);
  $('layer').oninput = () => {
    const value = +$('layer').value;
    layer = value ? value - 1 : null;
    spot = null;
    draw();
  };
  $('adopt').onclick = () => {
    const list = present().cells,
      low = [0, 1].map((k) => Math.min(...list.map((c) => c[k]))),
      high = [0, 1].map((k) => Math.max(...list.map((c) => c[k]))),
      shift = [0, 1].map((k) => Math.floor((low[k] + high[k] + 1) / 2)),
      moved = list.map(([x, y, z]) => [x - shift[0], y - shift[1], z]);
    if (!moved.every(inside)) return notice('This shape is too large for the workshop.');
    keep();
    cells = restore(moved);
    middle = low[0] + high[0] - 2 * shift[0];
    draw();
    scene.fit();
  };
  $('leave').onclick = close;
  $('done').onclick = finish;

  /** Ask how the sculpture should be built, with a picture of every way. */
  async function finish() {
    const list = [...cells.values()].map((c) => [...c]),
      count = list.length,
      n = size(),
      [least, most] = limits,
      exact = count >= least && count <= most;
    dialog(
      'Build your sculpture',
      '<p id="sculptState" role="status">Looking at it…</p><div class="choices" id="choices"></div>',
    );
    const choice = (title, text, shape, take) => {
      const button = document.createElement('button'),
        image = new Image(),
        name = document.createElement('b'),
        note = document.createElement('span');
      image.src = thumb(shape, 240, 210);
      image.alt = '';
      name.textContent = title;
      note.textContent = text;
      button.append(image, name, note);
      button.onclick = () => {
        $('modal').close();
        close();
        take();
      };
      $('choices').append(button);
    };
    let known = null,
      fitted = null;
    try {
      fitted = await preview({ type: 'voxels', cells: list, name: 'Sculpture' });
      known = fitted.identity?.best || null;
    } catch (error) {
      if (!exact) {
        $('sculptState').textContent = error.message;
        return;
      }
    }
    if (!$('modal').open || !document.getElementById('choices')) return;
    const name = known ? 'My ' + known.name.toLowerCase() : 'My sculpture',
      spec = { type: 'voxels', cells: list, name };
    $('sculptState').textContent =
      (known
        ? 'This looks like ' + some(known.name) + ', ' + percent(known.score) + '.'
        : 'The robots do not know this shape, but they can build it.') +
      (count < least
        ? ' It has ' + count + ' modules, and ' + least + ' are the least. So it is built larger.'
        : count > most
          ? ' It has ' + count + ' modules, and ' + most + ' are the most. So it is built smaller.'
          : '');
    if (exact)
      choice(
        'Block by block',
        count === n ? 'With all ' + n + ' modules' : 'The swarm gets ' + count + ' modules',
        list,
        () => done({ name, spec, n: count }),
      );
    if (fitted && count !== n)
      choice('Fitted to ' + n, 'The same shape with ' + n + ' modules', fitted.shape.cells, () =>
        done({ name, spec }),
      );
    if (known) {
      const clean = { type: 'preset', id: known.id };
      try {
        const { shape } = await preview(clean);
        if (document.getElementById('choices'))
          choice('The clean one', known.name + ' with ' + n + ' modules', shape.cells, () =>
            done({ name: known.name, spec: clean }),
          );
      } catch {}
    }
  }
  return {
    open,
    close,
    get tool() {
      return active ? tool : null;
    },
    get cells() {
      return [...cells.values()];
    },
  };
}
