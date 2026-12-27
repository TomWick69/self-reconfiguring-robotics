/* Shapes, options and plans as a JSON file, and back. A file can come from anywhere, so
 * everything the page relies on is checked here. The moves are checked by the auditor. */

const FORMAT = 'shaper-session',
  VERSION = 1;
/** Typed arrays become plain lists. Coordinates of 3D files need no more than five digits. */
const plain = (spec) =>
  Object.fromEntries(
    Object.entries(spec).map(([key, value]) => {
      if (key === 'triangles') return [key, Array.from(value, (x) => +x.toPrecision(5))];
      if (value?.data) return [key, { ...value, data: Array.from(value.data) }];
      return [key, value];
    }),
  );

/** @param {{ options: any, stages: any[] }} session */
export function pack({ options, stages }) {
  const shapes = [],
    number = (wish) => {
      const i = shapes.findIndex((w) => w.key === wish.key);
      return i < 0 ? shapes.push(wish) - 1 : i;
    },
    changes = stages.map(({ from, to, shape, identity, plan, audit }) => ({
      from: number(from),
      to: number(to),
      shape,
      identity,
      plan,
      audit,
    }));
  return {
    format: FORMAT,
    version: VERSION,
    options,
    shapes: shapes.map(({ key, name, spec }) => ({ key, name, spec: plain(spec) })),
    changes,
  };
}

const record = (x) => x !== null && typeof x === 'object' && !Array.isArray(x),
  whole = (x, low, high) => Number.isInteger(x) && x >= low && x <= high,
  number = (x) => typeof x === 'number' && Number.isFinite(x),
  cells = (list, n = null) =>
    Array.isArray(list) &&
    (n === null || list.length === n) &&
    list.every((c) => Array.isArray(c) && c.length === 3 && c.every((v) => whole(v, -4000, 4000)));
/** The same text for the same cells in any order and at any place. */
const level = (list) => {
  if (!cells(list)) return '';
  const low = [0, 1, 2].map((k) => Math.min(...list.map((c) => c[k])));
  return list
    .map((c) => c.map((x, k) => x - low[k]).join())
    .sort()
    .join(' ');
};
/** @type {(good: any, text: string) => void} */
const need = (good, text) => {
  if (!good) throw Error(text);
};

function readMask(mask) {
  need(
    record(mask) &&
      whole(mask.width, 1, 4096) &&
      whole(mask.height, 1, 4096) &&
      Array.isArray(mask.data) &&
      mask.data.length === mask.width * mask.height,
    'A drawing in it is damaged.',
  );
  return { width: mask.width, height: mask.height, data: Uint8Array.from(mask.data, (x) => +!!x) };
}
/** The colors of an uploaded picture or model. Without them the shape is still complete. */
function readPaint(paint) {
  if (!paint) return {};
  need(
    record(paint) &&
      Array.isArray(paint.size) &&
      paint.size.length === 3 &&
      paint.size.every((n) => whole(n, 1, 64)) &&
      Array.isArray(paint.data) &&
      paint.data.length === paint.size[0] * paint.size[1] * paint.size[2] &&
      paint.data.every((v) => whole(v, -1, 0xffffff)),
    'The colors of a shape in it are damaged.',
  );
  return { paint: { size: paint.size, data: Int32Array.from(paint.data) } };
}
function readSpec(spec, presets) {
  need(record(spec), 'A shape in it is damaged.');
  const name = String(spec.name ?? '').slice(0, 80);
  switch (spec.type) {
    case 'preset':
      need(presets.includes(spec.id), 'It uses a shape that this page does not know.');
      return { type: 'preset', id: spec.id };
    case 'text':
      need(typeof spec.text === 'string' && spec.text.length <= 40, 'A word in it is damaged.');
      return { type: 'text', text: spec.text };
    case 'mask':
      return {
        type: 'mask',
        mask: readMask(spec.mask),
        how: spec.how === 'revolve' ? 'revolve' : spec.how === 'sculpt' ? 'sculpt' : 'extrude',
        depth: whole(spec.depth, 1, 64) ? spec.depth : null,
        name,
        ...readPaint(spec.paint),
      };
    case 'hull':
      return { type: 'hull', front: readMask(spec.front), side: readMask(spec.side), name };
    case 'mesh':
      need(
        Array.isArray(spec.triangles) &&
          spec.triangles.length >= 9 &&
          spec.triangles.length % 9 === 0 &&
          spec.triangles.every(number),
        'A 3D model in it is damaged.',
      );
      return {
        type: 'mesh',
        triangles: Float32Array.from(spec.triangles),
        up: spec.up === 'y' ? 'y' : 'z',
        name,
        ...readPaint(spec.paint),
      };
    case 'voxels':
      need(cells(spec.cells) && spec.cells.length, 'A sculpture in it is damaged.');
      return { type: 'voxels', cells: spec.cells, name };
    default:
      throw Error('A shape in it is of an unknown kind.');
  }
}
/** What the page shows about a plan. The auditor checks the values, but not that all of them are there. */
const METRICS = ['moduleSteps', 'slides', 'wraps', 'peakMoving', 'overlapKept', 'lift', 'latches'];
/** The numbers of a shape are shown as they are, so they have to be numbers. */
function readShape(shape, n) {
  need(
    record(shape) && cells(shape.cells, n) && cells(shape.raw),
    'The cells of a shape are damaged.',
  );
  const { metrics: m, repairs: r } = shape;
  need(
    record(m) &&
      ['n', 'iou', 'repairedVoxels', 'voidCount', 'voidCells', 'cutVertexCount'].every((key) =>
        number(m[key]),
      ) &&
      (m.likeness === null || number(m.likeness)) &&
      Array.isArray(m.size) &&
      m.size.length === 3 &&
      m.size.every(number) &&
      record(r) &&
      ['added', 'removed', 'bridged', 'pruned'].every((key) => cells(r[key])),
    'The numbers of a shape are damaged.',
  );
  const notes = Array.isArray(shape.notes) ? shape.notes.map((x) => String(x).slice(0, 300)) : [];
  return { ...shape, name: String(shape.name ?? '').slice(0, 80), notes: notes.slice(0, 20) };
}
function readIdentity(identity) {
  const best = record(identity) && record(identity.best) ? identity.best : null;
  if (!best || typeof best.name !== 'string' || !number(best.score)) return null;
  return {
    matches: [],
    best: { id: String(best.id), name: best.name.slice(0, 80), score: best.score },
  };
}

/**
 * Read a saved file. Throws an error with a plain sentence if it does not hold what it should.
 * The verdicts in the file are left out, because every plan has to be checked again.
 * @param {string} text
 * @param {{ modes: Record<string, string>, presets: string[], least: number, most: number }} known
 */
export function unpack(text, { modes, presets, least, most }) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw Error('This is not a JSON file.');
  }
  need(record(data) && data.format === FORMAT, 'It was not saved by this page.');
  need(data.version === VERSION, 'It comes from another version of this page.');
  const { options, shapes, changes } = data;
  need(
    record(options) &&
      whole(options.n, least, most) &&
      typeof options.mode === 'string' &&
      Object.hasOwn(modes, options.mode),
    'Its settings are damaged.',
  );
  need(Array.isArray(shapes) && shapes.length && shapes.length <= 200, 'Its shapes are missing.');
  need(Array.isArray(changes) && changes.length && changes.length <= 100, 'It holds no plan.');
  const { n, mode } = options,
    wishes = shapes.map((w, i) => {
      need(record(w) && typeof w.name === 'string', 'A shape in it has no name.');
      const spec = readSpec(w.spec, presets);
      return {
        key: spec.type === 'preset' ? spec.id : 'file ' + i + ' ' + String(w.key).slice(0, 80),
        name: w.name.slice(0, 80),
        spec,
      };
    });
  let before = null;
  const stages = changes.map((c) => {
    need(record(c) && record(c.plan), 'A plan in it is damaged.');
    const from = wishes[c.from],
      to = wishes[c.to],
      { plan } = c;
    need(from && to, 'A plan in it belongs to no shape.');
    need(
      cells(plan.start, n) &&
        cells(plan.target, n) &&
        Array.isArray(plan.moves) &&
        whole(plan.ticks, 0, 1e6) &&
        record(plan.options) &&
        (record(plan.metrics)
          ? METRICS.every((key) => number(plan.metrics[key]))
          : plan.metrics === null && !plan.moves.length) &&
        plan.moves.every(
          (m) =>
            record(m) &&
            whole(m.id, 0, n - 1) &&
            whole(m.t, 0, plan.ticks - 1) &&
            cells([m.from, m.to]) &&
            (m.via === null || cells([m.via])),
        ),
      'A plan in it is damaged.',
    );
    need(
      level(c.shape?.cells) === level(plan.target),
      'A plan in it does not lead to the shape that it belongs to.',
    );
    // Nothing may jump between two changes.
    need(
      !before || plan.start.every((cell, id) => cell.join() === before[id].join()),
      'Its changes do not fit together: one begins where the last one did not end.',
    );
    before = plan.start.slice();
    for (const { id, to: cell } of plan.moves) before[id] = cell;
    return { from, to, shape: readShape(c.shape, n), identity: readIdentity(c.identity), plan };
  });
  return {
    options: {
      n,
      mode,
      hollow: options.hollow === true,
      support: options.support === true,
      match: options.match === true,
    },
    stages,
  };
}
