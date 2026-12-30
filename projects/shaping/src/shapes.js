/* From a wish to a set of cells: exactly n of them, connected, and with a list of every repair.
 *
 * Every source gives drafts: the wanted shape on the grid at several sizes. The fit takes the
 * draft that needs the smallest change, then adds or removes single cells where it shows least. */
'use strict';
const { Block, pieces, enclosed, articulation, connected, cutCells, voids } = require('./grid');
const { list } = require('./presets');
const { library: more } = require('./library');
const { bodies } = require('./bodies');
const letters = require('./letters');
const {
  Volume,
  refined,
  fromMask,
  fromTurning,
  fromSculpted,
  fromOutlines,
  maskFromImage,
} = require('./pictures');
const { parseMesh, fromMesh } = require('./meshes');
const { min, max, abs, floor, ceil, round } = Math;

const LEAST = 16,
  MOST = 2048,
  /** From so many modules on, a picture that suits it is turned around its middle or sculpted. */
  TURN_FROM = 256,
  SCULPT_FROM = 384,
  /** The more detail, the wider and the thinner a flat piece gets. */
  DETAIL = 90,
  /** Fine volumes of the last pictures, so that another number of modules can use them again. */
  volumes = new Map();
/**
 * What becomes of a picture with n modules? A body needs many of them for its depth. With too few its front
 * view is rougher than a flat piece, so then it stays flat.
 */
const bodyOf = ({ turn, sculpt }, n) =>
  turn === 'always' || (turn && n >= TURN_FROM)
    ? 'turned'
    : sculpt && n >= SCULPT_FROM
      ? 'sculpted'
      : 'flat';
function volumeOf({ id, name }, picture, body) {
  const key = id + ' ' + body,
    known = volumes.get(key);
  if (known) return known;
  const volume = { turned: fromTurning, sculpted: fromSculpted, flat: fromMask }[body](
    picture(),
    name,
  );
  if (volumes.size >= 64) volumes.delete(volumes.keys().next().value);
  volumes.set(key, volume);
  return volume;
}
const facts = ({ id, name, group, words, hollow, weak, signs }) => ({
    id,
    name,
    group,
    words,
    hollow,
    ...(signs ? { weak, signs } : {}),
  }),
  /** The shapes that the robots know by heart, also when somebody draws them. */
  presets = list.map(facts),
  /** Hundreds of further ones. */
  library = more.map(facts),
  designs = new Map([...list, ...more].map((p) => [p.id, p]));

/* Drafts */

/**
 * Put a solid on the grid. A cell belongs to it if its center does. With skin, only the cells
 * that have a face on the outside stay. An open skin has no floor.
 */
function sample(solid, hollow = false) {
  const [w, d, h] = solid.size,
    lo = solid.lo ?? [-w / 2, -d / 2, 0],
    block = new Block([0, 0, 0], [w, d, h]),
    { data } = block,
    flat = solid.flat ?? -1,
    skin = solid.skin || hollow;
  for (let z = 0; z < h; z++) {
    if (flat === 2 && z) break;
    for (let y = 0; y < d; y++) {
      if (flat === 1 && y) break;
      for (let x = 0; x < w; x++)
        if (solid.depth(lo[0] + x + 0.5, lo[1] + y + 0.5, lo[2] + z + 0.5) > -1e-9)
          data[block.at(x, y, z)] = 1;
    }
  }
  if (flat === 1)
    for (let y = 1; y < d; y++)
      for (let z = 0; z < h; z++)
        for (let x = 0; x < w; x++) data[block.at(x, y, z)] = data[block.at(x, 0, z)];
  if (flat === 2) {
    const layer = block.w * block.d,
      from = block.rim * layer;
    for (let z = 1; z < h; z++) data.copyWithin(from + z * layer, from, from + layer);
  }
  let open = null;
  if (skin) open = peel(block, solid.skin === 'open');
  return {
    block,
    flat: open?.some(Boolean) ? -1 : flat,
    void: open,
    solid,
    lo,
    skin,
    soft: (i) => {
      const [x, y, z] = block.cell(i);
      return solid.depth(lo[0] + x + 0.5, lo[1] + y + 0.5, lo[2] + z + 0.5);
    },
  };
}
/**
 * Keep only the outer skin of the cells. A cell belongs to it if it shares a face or an edge with
 * the outside. The edges make sure that the skin still joins over faces where it goes in steps.
 * Returns the cells that became empty. An open skin has no floor.
 */
function peel(block, open) {
  const { data } = block,
    { w, d } = block,
    layer = w * d,
    near = [1, w, layer, w + 1, w - 1, layer + 1, layer - 1, layer + w, layer - w],
    inner = enclosed(block);
  for (let i = 0; i < data.length; i++) if (inner[i]) data[i] = 1;
  inner.fill(0);
  for (let i = 0; i < data.length; i++) {
    if (!data[i]) continue;
    // Below an open skin the body goes on as it is, so nobody in the lowest layer looks down.
    const bottom = open && floor(i / layer) === block.rim;
    let out = false;
    for (const s of near)
      if (!data[i + s] || (!data[i - s] && !(bottom && s >= layer - w))) out = true;
    if (!out) inner[i] = 1;
  }
  for (let i = 0; i < data.length; i++) if (inner[i]) data[i] = 0;
  return inner;
}

/** All ways to round the wished lengths to whole numbers, with the price of each. */
function roundings(ideal, limit = 0.09) {
  let out = [{ dims: {}, cost: 0 }];
  for (const [key, wish] of Object.entries(ideal)) {
    const options = [];
    if (Array.isArray(wish)) for (const [value, cost] of wish) options.push([value, cost]);
    else
      for (let value = max(1, floor(wish) - 1); value <= ceil(wish) + 1; value++)
        options.push([value, ((value - wish) / (wish + 1.5)) ** 2]);
    const next = [];
    for (const a of out)
      for (const [value, cost] of options)
        if (a.cost + cost <= limit)
          next.push({ dims: { ...a.dims, [key]: value }, cost: a.cost + cost });
    out = next;
  }
  return out.sort((a, b) => a.cost - b.cost);
}
/** Whole-number versions of a design with about n modules, the most promising ones first. */
function versions(design, n, hollow, tries = 12) {
  const known = new Map();
  const look = (dims, key = Object.values(dims).join()) => {
    if (!known.has(key)) {
      const solid = design.make(dims),
        draft = solid && sample(solid, hollow);
      known.set(key, draft ? { draft, dims, count: draft.block.count() } : null);
    }
    return known.get(key);
  };
  const typical = (k) => {
    for (const { dims } of roundings(design.ideal(k))) if (look(dims)) return look(dims).count;
    return 0;
  };
  let low = 1,
    high = 2;
  while (typical(high) < n && high < 1000) {
    low = high;
    high *= 1.4;
  }
  for (let i = 0; i < 8; i++) {
    const k = (low + high) / 2;
    if (typical(k) < n) low = k;
    else high = k;
  }
  const best = new Map();
  for (let i = -5; i <= 5; i++)
    for (const { dims, cost } of roundings(design.ideal(max(1, high * 1.03 ** i)))) {
      const key = Object.values(dims).join(),
        old = best.get(key);
      if (!old || old.cost > cost) best.set(key, { dims, cost, key });
    }
  // Cheap versions first. Stop as soon as no later one can be among the best.
  const out = [];
  for (const { dims, cost, key } of [...best.values()].sort((a, b) => a.cost - b.cost)) {
    if (out.length >= tries && cost * STRETCH >= out[tries - 1].guess) break;
    const found = look(dims, key);
    if (!found) continue;
    const { skin, void: room } = found.draft,
      price = cost * STRETCH + (skin && !room.some(Boolean) ? FULL : 0);
    out.push({ ...found, cost: price, guess: price + abs(found.count - n) * CELL });
    out.sort((a, b) => a.guess - b.guess);
    if (out.length > tries) out.pop();
  }
  return out;
}
/** The same for a round body. Only its scale changes, so a search in halves finds the best ones. */
function sizes({ make }, n, hollow, tries = 12) {
  const out = [];
  for (const odd of [1, 0]) {
    const look = (k) => {
      const draft = sample(make(k, odd), hollow),
        count = draft.block.count(),
        cost = (draft.skin && !draft.void.some(Boolean) ? FULL : 0) + (odd ? 0 : 0.01),
        found = { draft, dims: { k, odd }, count, cost, guess: cost + abs(count - n) * CELL };
      if (!out.some((o) => o.count === count && o.dims.odd === odd)) out.push(found);
      return count;
    };
    let low = 0,
      high = 2 * Math.cbrt(n);
    while (look(high) < n) {
      low = high;
      high *= 1.5;
    }
    for (let i = 0; i < 11; i++) {
      const k = (low + high) / 2;
      if (look(k) < n) low = k;
      else high = k;
    }
  }
  return out.sort((a, b) => a.guess - b.guess).slice(0, tries);
}
/** Price of a length that is off by a factor, and the usual price of one changed cell. */
const STRETCH = 40,
  CELL = 0.3,
  /** From so many modules on, squeezing a drawing or a model costs more. */
  STRICT = 32,
  /** A hollow body that has no room inside is hardly what somebody wanted. */
  FULL = 20,
  /** The least that a changed cell can cost. */
  LEAST_CELL = 0.12,
  /** So many cells are placed by the careful search. */
  SEARCH = 20;

/* The exact count */

/**
 * Add or remove cells until the draft has n of them. Mirror images and whole columns of a flat
 * shape go together as long as the number allows it. Many cells go one group after another, the last
 * ones by a search that keeps the best few ways to every number. Returns null if there is no way
 * below the bound.
 */
function settle(draft, n, bound = Infinity, beam = 3) {
  const { block, flat } = draft,
    { data, steps, w, d, h } = block,
    layer = w * d,
    room = draft.void,
    raw = data.slice(),
    count = block.count(),
    adds = count < n,
    goal = abs(count - n),
    mark = adds ? 1 : 0;
  if (!goal) return { cost: 0, changed: [], adds };
  if (goal * LEAST_CELL >= bound) return null;
  const low = [w, d, h],
    high = [-1, -1, -1],
    own = [];
  for (let z = 0, i = 0; z < h; z++)
    for (let y = 0; y < d; y++)
      for (let x = 0; x < w; x++, i++)
        if (raw[i]) {
          own.push(i);
          low[0] = min(low[0], x);
          low[1] = min(low[1], y);
          low[2] = min(low[2], z);
          high[0] = max(high[0], x);
          high[1] = max(high[1], y);
          high[2] = max(high[2], z);
        }
  /** Where every cell goes under a mirror. 0 stands for nowhere. */
  const map = (f) => {
    const out = new Int32Array(raw.length);
    for (let z = 0, i = 0; z < h; z++)
      for (let y = 0; y < d; y++)
        for (let x = 0; x < w; x++, i++) {
          const [u, v, t] = f(x, y, z);
          if (u >= 0 && v >= 0 && t >= 0 && u < w && v < d && t < h) out[i] = u + w * (v + d * t);
        }
    return own.every((i) => raw[out[i]]) ? out : null;
  };
  const mx = map((x, y, z) => [low[0] + high[0] - x, y, z]),
    my = map((x, y, z) => [x, low[1] + high[1] - y, z]),
    mz = map((x, y, z) => [x, y, low[2] + high[2] - z]),
    diagonal =
      high[0] - low[0] === high[1] - low[1]
        ? map((x, y, z) => [low[0] + y - low[1], low[1] + x - low[0], z])
        : null;
  const laws = [
    { f: mx, weight: 0.8 },
    { f: my, weight: 0.5 },
    { f: mz, weight: 0.05 },
    { f: diagonal, weight: 0.15 },
  ].filter(({ f }) => f);
  const groups = [];
  for (const g of [[mx, my, diagonal, mz], [mx, my, diagonal], [mx, my], [mx], [my], []]) {
    const real = g.filter(Boolean);
    if (!groups.some((o) => o.length === real.length && o.every((f, k) => f === real[k])))
      groups.push(real);
  }
  const depths = new Map(),
    depth = (i) => {
      if (!depths.has(i)) depths.set(i, draft.soft(i));
      return depths.get(i);
    };
  const ground = block.rim * layer,
    layerOf = (i) => floor(i / w) % d,
    allowed = (i) => i > 0 && (adds ? !raw[i] && i >= ground && block.wide(i) : raw[i] === 1);

  /** How much a changed cell shows, given all other changes. */
  const harm = (i) => {
    let near = 0,
      pairs = 0,
      thin = 0,
      sum = 0;
    for (let k = 0; k < 6; k += 2) {
      const a = data[i + steps[k]],
        b = data[i + steps[k + 1]];
      near += a + b;
      if (a && b) pairs++;
      if (!raw[i + steps[k]] && !raw[i + steps[k + 1]]) thin++;
    }
    // Inside a hollow body nobody sees it.
    if (adds && room?.[i]) return LEAST_CELL + 0.05 * (6 - near);
    if (adds) {
      sum += 0.15 + 0.5 * min(2, max(0, -depth(i))) + 1.2 * pairs;
      if (near === 1) {
        // A module that makes a limb longer looks natural. A single bump does not.
        const s = steps.find((s) => data[i + s]),
          p = i + s;
        let links = 0;
        for (const q of steps) links += data[p + q];
        sum += data[p + s] && links === 2 ? 0.2 : 1.1;
      } else if (near === 2) sum += 0.3;
    } else {
      // Removing this cell would open the void.
      if (room && steps.some((s) => room[i + s])) return 50;
      sum += 0.15 + 0.5 * min(2, max(0, depth(i))) + 0.5 * pairs + 0.06 * max(0, near - 1);
      if (thin === 2) sum += near === 1 ? 0.4 : 1.2;
      else if (thin === 1) sum += 0.1;
      if (floor(i / layer) === low[2]) sum += 0.3;
      if (data[i + layer]) sum += 0.05;
    }
    if (flat === 1) {
      // The front of a picture stays as it is: no bumps on it and no single dents.
      const y = layerOf(i);
      if (y < low[1] || y > high[1]) sum += 0.6;
      else if (y === low[1] && data[i + w] !== mark && high[1] > low[1]) sum += 0.3;
    }
    for (const { f, weight } of laws) if (data[f[i]] === raw[f[i]]) sum += weight;
    return sum;
  };
  /** The images of a cell under some mirrors, and the whole column if the shape is flat. */
  const orbit = (i, group, column) => {
    const out = [i];
    if (column) {
      const step = steps[2 * flat],
        place = flat === 1 ? floor(i / w) % d : floor(i / layer),
        first = i - (place - low[flat]) * step;
      out.length = 0;
      for (let c = 0; c <= high[flat] - low[flat]; c++) out.push(first + c * step);
    }
    for (let k = 0; k < out.length; k++)
      for (const f of group) if (!out.includes(f[out[k]])) out.push(f[out[k]]);
    return out;
  };
  /** Cells that may change next, the least visible ones first. */
  const seeds = (most) => {
    const out = [],
      needed = new Set(adds ? [] : articulation(block));
    for (let i = ground; i < data.length - layer; i++) {
      if (!allowed(i) || data[i] !== raw[i] || needed.has(i)) continue;
      let near = 0;
      for (const s of steps) near += data[i + s];
      if (adds ? near : near < 6) {
        data[i] = mark;
        out.push([harm(i), i]);
        data[i] = raw[i];
      }
    }
    return out
      .sort((a, b) => a[0] - b[0] || a[1] - b[1])
      .slice(0, most)
      .map((s) => s[1]);
  };
  /** Try every group of cells around the seeds. use gets the group while it is applied. */
  const groupsAround = (list, room, use) => {
    const tried = new Set();
    for (const i of list)
      for (const column of flat >= 0 ? [true, false] : [false])
        for (const group of groups) {
          const more = orbit(i, group, column);
          if (more.length > room || !more.every((j) => allowed(j) && data[j] === raw[j])) continue;
          const name = more.sort((a, b) => a - b).join();
          if (tried.has(name)) continue;
          tried.add(name);
          for (const j of more) data[j] = mark;
          use(more);
          for (const j of more) data[j] = raw[j];
        }
  };
  const fixed = [],
    total = (cells) => {
      let sum = 0;
      for (const j of cells) sum += harm(j);
      return sum;
    },
    // Local reconnection check: G - S stays connected iff all filled neighbors of S remain in one piece.
    marks = new Int32Array(data.length),
    queue = new Int32Array(data.length),
    targets = new Int32Array(data.length);
  let stamp = 0;
  const whole = (more) => {
    if (adds) return true;
    const tag = ++stamp;
    let need = 0,
      first = -1;
    for (const i of more)
      for (const s of steps) {
        const q = i + s;
        if (data[q] && targets[q] !== tag) {
          targets[q] = tag;
          need++;
          if (first < 0) first = q;
        }
      }
    if (need <= 1) return need === 1;
    let head = 0,
      tail = 0,
      seen = 1;
    marks[first] = tag;
    queue[tail++] = first;
    while (head < tail) {
      const p = queue[head++];
      for (const s of steps) {
        const q = p + s;
        if (!data[q] || marks[q] === tag) continue;
        marks[q] = tag;
        if (targets[q] === tag && ++seen === need) return true;
        queue[tail++] = q;
      }
    }
    return false;
  };
  let left = goal,
    paid = 0;
  while (left > SEARCH) {
    /** @type {any} */
    let best = null;
    groupsAround(seeds(12), left, (more) => {
      const cost = total(more) / more.length - 0.01 * more.length;
      if ((!best || cost < best.cost - 1e-9) && whole(more)) best = { cost, more };
    });
    if (!best) break;
    for (const j of best.more) data[j] = mark;
    fixed.push(...best.more);
    left -= best.more.length;
    paid += best.cost * best.more.length;
    if (paid >= bound) break;
  }
  const buckets = Array.from({ length: left + 1 }, () => []);
  buckets[0].push({ cells: [], cost: 0, key: '' });
  for (let size = 0; size < left; size++)
    for (const state of buckets[size]) {
      for (const i of state.cells) data[i] = mark;
      groupsAround(seeds(40), left - size, (more) => {
        const cells = [...state.cells, ...more],
          row = buckets[cells.length],
          cost = total(cells);
        if (
          paid + cost + (left - cells.length) * LEAST_CELL >= min(bound, 50 + paid) ||
          (row.length >= beam && row[beam - 1].cost <= cost + 1e-9) ||
          (more.length > 1 && !whole(more))
        )
          return;
        const key = cells.sort((a, b) => a - b).join();
        if (row.some((s) => s.key === key)) return;
        row.push({ cells, cost, key });
        row.sort((a, b) => a.cost - b.cost || (a.key < b.key ? -1 : 1));
        if (row.length > beam) row.pop();
      });
      for (const i of state.cells) data[i] = raw[i];
    }
  let found = null;
  for (const { cells, cost } of buckets[left]) {
    if (found) break;
    for (const i of cells) data[i] = mark;
    if (
      pieces(block).count === 1 &&
      (!room?.some(Boolean) || draft.solid?.skin === 'open' || enclosed(block).some(Boolean))
    )
      found = { cost: paid + cost, changed: [...fixed, ...cells], adds };
    for (const i of cells) data[i] = raw[i];
  }
  data.set(raw);
  return found;
}
/** The last resort: one cell after another, whatever it looks like. Works for every connected set. */
function force(draft, n) {
  const { block } = draft,
    { data, steps } = block,
    raw = data.slice(),
    changed = [],
    ground = block.rim * block.w * block.d;
  let count = block.count();
  const adds = count < n;
  while (count !== n) {
    const needed = new Set(adds ? [] : articulation(block));
    let best = -1,
      most = -Infinity;
    for (let i = ground; i < data.length; i++) {
      if (adds ? data[i] || !block.wide(i) : !data[i] || needed.has(i)) continue;
      let near = 0;
      for (const s of steps) near += data[i + s];
      if (!near) continue;
      const score = adds ? near + draft.soft(i) : -near - draft.soft(i);
      if (score > most) {
        most = score;
        best = i;
      }
    }
    if (best < 0) break;
    data[best] = adds ? 1 : 0;
    changed.push(best);
    count += adds ? 1 : -1;
  }
  data.set(raw);
  return { cost: 100 + changed.length, changed, adds };
}

/* Fine volumes: drawings, outlines, models and sculptures */

/** What a voxel volume loses by a bad place on the grid costs this much. */
const LOSS = 30,
  ALIGN = 1.5;

/** How many filled faces lie in each plane across an axis. Planes with many of them want to be cell borders. */
function planes(volume, axis) {
  const { size, data } = volume,
    jump = [1, size[0], size[0] * size[1]][axis],
    out = new Float64Array(size[axis] + 1),
    [w, d, h] = size;
  for (let z = 0, i = 0; z < h; z++)
    for (let y = 0; y < d; y++)
      for (let x = 0; x < w; x++, i++) {
        const v = axis === 0 ? x : axis === 1 ? y : z,
          before = v ? data[i - jump] : 0;
        if (data[i] !== before) out[v]++;
        if (v === size[axis] - 1 && data[i]) out[v + 1]++;
      }
  return out;
}
/** Is the volume nearly its own mirror image along this axis? */
function mirrored(volume, axis) {
  const { size, data } = volume,
    [w, d, h] = size;
  let both = 0,
    all = 0;
  for (let z = 0, i = 0; z < h; z++)
    for (let y = 0; y < d; y++)
      for (let x = 0; x < w; x++, i++) {
        const j =
          (axis === 0 ? w - 1 - x : x) +
          w * ((axis === 1 ? d - 1 - y : y) + d * (axis === 2 ? h - 1 - z : z));
        if (data[i] || data[j]) all++;
        if (data[i] && data[j]) both++;
      }
  return both > 0.93 * all;
}
/** Does the volume stay the same when x and y change places? */
function turned({ size, data }) {
  const [w, , h] = size;
  let both = 0,
    all = 0;
  for (let z = 0; z < h; z++)
    for (let y = 0; y < w; y++)
      for (let x = 0; x < y; x++) {
        const a = data[x + w * (y + w * z)],
          b = data[y + w * (x + w * z)];
        if (a || b) all++;
        if (a && b) both++;
      }
  return both > 0.93 * all;
}
/**
 * Good ways to lay cells of about the given size along one axis of a volume: whole cells from end to
 * end, cells around the middle, or cells whose borders fall on many faces of the shape.
 */
function layouts(length, module, faces, pad, even, most) {
  const total = faces.reduce((a, b) => a + b, 0) || 1,
    out = [];
  const add = (step, from, count) => {
    let fit = 0;
    for (let v = 0; v < faces.length; v++)
      if (faces[v]) {
        const t = (v - pad - from) / step;
        fit += faces[v] * max(0, 1 - abs(t - round(t)) / 0.3);
      }
    const cost = ALIGN * (1 - fit / total);
    if (
      !out.some((o) => abs(o.step - step) < 1e-6 && abs(o.from - from) < 1e-6 && o.count === count)
    )
      out.push({ step, from, count, cost, sort: cost + 6 * Math.log(step / module) ** 2 });
  };
  for (let count = max(1, ceil(length / module / 1.2)); count <= (length / module) * 1.2; count++)
    add(length / count, 0, count);
  for (const stretch of [0, 0.04, -0.04, 0.08, -0.08, 0.12, -0.12]) {
    const step = module * (1 + stretch),
      share = length / step;
    for (const count of new Set([max(1, floor(share)), ceil(share)]))
      add(step, (length - count * step) / 2, count);
    if (!even)
      for (let shift = 0.125; shift < 1; shift += 0.125)
        add(step, -shift * step, ceil(share + shift - 0.02));
  }
  return out.sort((a, b) => a.sort - b.sort).slice(0, most);
}
/** Single cells that stick out of a face, and holes of one cell. Both look like mistakes. */
function rough(block) {
  const { data, steps } = block;
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    let near = 0;
    if (data[i]) {
      let last = 0;
      for (const s of steps)
        if (data[i + s]) {
          near++;
          last = s;
        }
      if (near !== 1) continue;
      let links = 0;
      for (const s of steps) links += data[i + last + s];
      if (links > 3) sum++;
    } else if (i > steps[4] && i < data.length - steps[4]) {
      for (const s of steps) near += data[i + s];
      if (near >= 5) sum++;
    }
  }
  return sum;
}
/**
 * Thin slanted parts can end up as cells that share only an edge. Fill the step between them with the
 * cell that holds more of the shape, unless the two are joined close by anyway.
 */
function knit(block, share) {
  const { data, steps } = block,
    { w, d } = block;
  const near = (p, q) => {
    const apart = (i, j) =>
      max(
        abs((i % w) - (j % w)),
        abs((floor(i / w) % d) - (floor(j / w) % d)),
        abs(floor(i / (w * d)) - floor(j / (w * d))),
      );
    const seen = new Set([p]);
    for (const i of seen)
      for (const s of steps) {
        if (i + s === q) return true;
        if (data[i + s] && apart(i + s, p) <= 1) seen.add(i + s);
      }
    return false;
  };
  for (let p = 0; p < data.length; p++) {
    if (!data[p]) continue;
    for (const [a, b] of [
      [steps[0], steps[4]],
      [steps[1], steps[4]],
      [steps[2], steps[4]],
      [steps[3], steps[4]],
      [steps[0], steps[2]],
      [steps[1], steps[2]],
    ]) {
      if (!data[p + a + b] || data[p + a] || data[p + b]) continue;
      const one = share(p + a),
        two = share(p + b);
      if (max(one, two) > 0.02 && !near(p, p + a + b)) data[one >= two ? p + a : p + b] = 1;
    }
  }
}
/**
 * Drafts of a volume with about n modules. depth: layers of a flat picture, or null to choose them.
 * Then more detail means fewer layers and a larger picture.
 */
function drafts(volume, n, { hollow, depth, detail }) {
  const { flat, size } = volume,
    axes = [0, 1, 2],
    even = axes.map((k) => mirrored(volume, k)),
    square = !flat && size[0] === size[1] && even[0] && even[1] && turned(volume),
    // The same factor shifts more cells in a larger shape, so there it costs more.
    strict = STRETCH * max(1, n / STRICT),
    wide = new Map();
  /** The volume with its thin parts widened. Sizes of a module within 4 % share one. */
  const widen = (module) => {
    const key = round(Math.log(module) / 0.04);
    if (!wide.has(key)) wide.set(key, volume.widened(module));
    return wide.get(key);
  };
  const layer = { step: 1, from: 0, count: 1, cost: 0 };
  /** Fill the cells that are at least half full. */
  const raster = (form, lay, layers) => {
    const count = lay.map((l) => l.count),
      from = lay.map((l) => l.from),
      step = lay.map((l) => l.step),
      start = from.map((v, k) => (flat && k === 1 ? 0 : v + form.pad)),
      shares = form.volume.shares(start, step, count),
      block = new Block([0, 0, 0], flat ? [count[0], layers, count[2]] : count);
    let inside = 0,
      cells = 0;
    for (let z = 0, i = 0; z < count[2]; z++)
      for (let y = 0; y < count[1]; y++)
        for (let x = 0; x < count[0]; x++, i++)
          if (shares[i] >= 0.5 - 1e-9) {
            inside += shares[i];
            cells++;
            for (let j = 0; j < (flat ? layers : 1); j++)
              block.data[block.at(x, flat ? j : y, z)] = 1;
          }
    /** Filled share of any cell, also beside the grid. */
    const share = (i) => {
      const [x, y, z] = block.cell(i);
      return x < 0 || y < 0 || z < 0 || x >= count[0] || y >= block.size[1] || z >= count[2]
        ? 0
        : shares[x + count[0] * ((flat ? 0 : y) + count[1] * z)];
    };
    if (form.thin) knit(block, share);
    const full = form.volume.filled / (step[0] * step[1] * step[2]),
      bloat = form.thin ? max(0, 1 - volume.filled / form.volume.filled) : 0,
      room = hollow ? peel(block, false) : null;
    return {
      block,
      flat: flat && !room?.some(Boolean) ? 1 : -1,
      void: room,
      thin: form.thin > 0,
      loss: 1 - inside / (cells + full - inside) + 0.65 * bloat,
      soft: (i) => share(i) - 0.5,
      ideal: () => ({ volume, from, step }),
    };
  };
  const wishes = [];
  if (!flat) wishes.push([1, 0]);
  else if (depth) wishes.push([depth, 0]);
  else {
    const long = max(size[0], size[2]),
      share = volume.filled / (long * long),
      edge = [0, 2].reduce((sum, k) => sum + planes(volume, k).reduce((a, b) => a + b, 0), 0),
      wish = (n / (detail * share)) ** (1 / 3),
      // Not much deeper than its strokes are wide.
      stroke = ((2.4 * volume.filled) / edge / long) * Math.sqrt(n / (share * wish)),
      best = max(1, min(wish, 1.2 * stroke + 0.15));
    for (const v of new Set([floor(best), ceil(best), ceil(best) + 1]))
      wishes.push([v, STRETCH * ((v - best) / (best + 1.5)) ** 2]);
  }
  const out = [];
  for (const [layers, extra] of wishes) {
    if (extra > 6) continue;
    const power = flat ? 1 / 2 : 1 / 3,
      // The middle layout decides about the size. The count falls with it, roughly like the volume.
      middle = (module) =>
        axes.map((k) => {
          if (flat && k === 1) return layer;
          const count = max(1, round(size[k] / module));
          return { step: module, from: (size[k] - count * module) / 2, count, cost: 0 };
        }),
      tally = (module) => raster(widen(module), middle(module), layers).block.count();
    let small = 0,
      large = Infinity,
      module = (volume.filled / (n / layers)) ** power;
    for (let i = 0; i < 12 && small < large * 0.985; i++) {
      const got = max(0.5, tally(module));
      if (got > n) small = max(small, module);
      else large = min(large, module);
      if (got === n) break;
      const next = module * (got / n) ** power;
      module =
        next > small && next < large ? next : large < Infinity ? (small + large) / 2 : small * 1.1;
    }
    // Two rounds: the second one corrects the size by what the best places of the first one gave.
    for (let turn = 0; turn < 2; turn++) {
      const form = widen(module),
        lists = axes.map((k) =>
          flat && k === 1
            ? [layer]
            : layouts(size[k], module, planes(form.volume, k), form.pad, even[k], flat ? 24 : 14),
        ),
        list = [];
      for (const a of lists[0])
        for (const b of lists[1]) {
          if (square && b !== lists[1].find((o) => o.step === a.step && o.from === a.from))
            continue;
          for (const c of lists[2]) {
            const logs = (flat ? [a, c] : [a, b, c]).map((l) => Math.log(l.step)),
              mean = logs.reduce((s, v) => s + v, 0) / logs.length,
              uneven = logs.reduce((s, v) => s + (v - mean) ** 2, 0),
              off = Math.log(Math.exp(mean) / module) / power;
            // Changed cells pay for a wrong count anyway, so this only sorts.
            list.push({
              lay: [a, b, c],
              mean,
              cost: extra + strict * uneven + (a.cost + b.cost + c.cost) / 2,
              off,
            });
          }
        }
      const first = list
          .map((o) => ({ ...o, sort: o.cost + 20 * max(0, abs(o.off) - 0.04) }))
          .sort((a, b) => a.sort - b.sort)
          .slice(0, flat ? 160 : 220),
        round1 = [];
      for (const { lay, cost, mean } of first) {
        const draft = raster(widen(Math.exp(mean)), lay, layers),
          count = draft.block.count();
        if (!count) continue;
        const price = cost + LOSS * draft.loss + 0.4 * rough(draft.block);
        round1.push({ draft, count, cost: price, guess: price + abs(count - n) * CELL, mean });
      }
      if (!round1.length) break;
      out.push(...round1);
      const best = round1.sort((a, b) => a.cost - b.cost).slice(0, 8),
        ratio = best.reduce((s, o) => s + Math.log(o.count / n) * power + o.mean, 0) / best.length;
      if (abs(ratio - Math.log(module)) < 0.03) break;
      module = Math.exp(ratio);
    }
  }
  return out.sort((a, b) => a.guess - b.guess).slice(0, 10);
}

/**
 * Join separate pieces with the shortest bridges. Tiny pieces that would need a longer bridge than
 * they are large are left out.
 */
function join(draft, n) {
  const { block } = draft,
    { data, steps, size } = block,
    bridged = [],
    pruned = [];
  let { label, sizes, count } = pieces(block);
  const islands = count > 1 ? count - 1 : 0;
  while (count > 1) {
    const main = sizes.indexOf(max(...sizes)),
      price = new Int32Array(data.length).fill(1e9),
      from = new Int32Array(data.length).fill(-1),
      rows = [[]];
    for (let i = 0; i < data.length; i++)
      if (label[i] === main) {
        price[i] = 0;
        rows[0].push(i);
      }
    let found = -1;
    for (let p = 0; p < rows.length && found < 0; p++)
      for (const i of rows[p] ?? []) {
        if (price[i] !== p) continue;
        if (label[i] && label[i] !== main) {
          found = i;
          break;
        }
        for (const s of steps) {
          const j = i + s,
            c = block.cell(j);
          if (c.some((v, k) => v < 0 || v >= size[k])) continue;
          // Cells that are partly full come first, then those at the back of a flat picture.
          const next =
            p +
            (label[j]
              ? 1
              : max(
                  2,
                  round(12 + 8 * -draft.soft(j)) + (draft.flat === 1 ? size[1] - 1 - c[1] : 0),
                ));
          if (next < price[j]) {
            price[j] = next;
            from[j] = i;
            (rows[next] ??= []).push(j);
          }
        }
      }
    if (found < 0) throw Error('The pieces of this shape cannot be joined.');
    const path = [];
    for (let i = from[found]; label[i] !== main; i = from[i]) path.push(i);
    const id = label[found];
    if (sizes[id] <= max(1, 0.03 * n) && sizes[id] < path.length) {
      for (let i = 0; i < data.length; i++)
        if (label[i] === id) {
          data[i] = 0;
          pruned.push(i);
        }
    } else
      for (const i of path) {
        data[i] = 1;
        bridged.push(i);
      }
    ({ label, sizes, count } = pieces(block));
  }
  return { bridged, pruned, islands };
}

/* Measures */

/** Compare cells with the ideal cells. extra is merged into the result. */
function measure(cells, raw, extra = {}) {
  const block = Block.from(cells),
    wanted = new Set(raw.map(String));
  let both = 0;
  for (const c of cells) if (wanted.has(String(c))) both++;
  const inner = enclosed(block),
    rooms = pieces(block, inner),
    all = cells.length + raw.length;
  return {
    n: cells.length,
    iou: both / (all - both),
    dice: (2 * both) / all,
    likeness: null,
    repairedVoxels: all - 2 * both,
    hasInternalVoids: rooms.count > 0,
    voidCells: rooms.sizes.reduce((a, b) => a + b, 0),
    voidCount: rooms.count,
    cutVertexCount: articulation(block).length,
    isHollow: rooms.count > 0,
    size: block.size.slice(),
    ...extra,
  };
}
/** A solid as a fine volume with several voxels per module. */
function finely(draft, fine = 4) {
  const { solid, lo } = draft,
    // The skin of an open body goes on below the floor.
    under = solid.skin === 'open' ? 1 : 0,
    box = solid.size[0] * solid.size[1] * (solid.size[2] + under),
    step = max(2, min(fine, floor(Math.cbrt(220000 / max(1, box))))),
    size = solid.size.map((v, k) => (v + (k === 2 ? under : 0)) * step),
    data = new Uint8Array(size[0] * size[1] * size[2]);
  for (let z = 0, i = 0; z < size[2]; z++)
    for (let y = 0; y < size[1]; y++)
      for (let x = 0; x < size[0]; x++, i++)
        if (
          solid.depth(
            lo[0] + (x + 0.5) / step,
            lo[1] + (y + 0.5) / step,
            lo[2] - under + (z + 0.5) / step,
          ) > 0
        )
          data[i] = 1;
  return { volume: new Volume(size, data), from: [0, 0, under * step], step: [step, step, step] };
}
/** The part of an ideal body that is not deeper than one module below the surface. */
function rind(whole, step) {
  const { flat, depths, data } = whole,
    [w, d, h] = whole.size,
    own = data.slice(),
    // In front of a flat picture and behind it there is no empty voxel.
    pad = flat ? 0 : 1,
    thick = flat ? Math.sqrt(step[0] * step[2]) : Math.cbrt(step[0] * step[1] * step[2]);
  for (let z = 0, i = 0; z < h; z++)
    for (let y = 0; y < d; y++)
      for (let x = 0; x < w; x++, i++)
        if (depths[x + 1 + (w + 2) * (y + pad + (d + 2 * pad) * (z + 1))] - 0.5 >= thick)
          own[i] = 0;
  return new Volume(whole.size, own);
}
/** Overlap of the final cells with the ideal shape itself, measured on a much finer grid. */
function likeness(draft, data) {
  const { block } = draft,
    { from, step, volume: whole } = draft.ideal ? draft.ideal() : finely(draft),
    layers = whole.flat ? block.size[1] : 1,
    open = draft.solid?.skin === 'open',
    grid = [block.w, whole.flat ? 1 : block.d, block.h],
    start = from.map((v, k) => (whole.flat && k === 1 ? 0 : v - block.rim * step[k])),
    full = whole.shares(start, step, grid),
    hollow = draft.void?.some(Boolean) ? rind(whole, step).shares(start, step, grid) : full;
  let both = 0,
    n = 0,
    ideal = 0;
  for (let z = 0, i = 0; z < block.h; z++)
    for (let y = 0; y < block.d; y++)
      for (let x = 0; x < block.w; x++, i++) {
        const inside =
            (!open || z >= block.rim) &&
            (whole.flat ? y >= block.rim && y < block.rim + layers : true),
          // A flat picture that is hollow keeps its front and its back. Only the layers in between are a rim.
          plate = whole.flat && (y === block.rim || y === block.rim + layers - 1),
          share = inside
            ? (plate ? full : hollow)[x + grid[0] * ((whole.flat ? 0 : y) + grid[1] * z)]
            : 0;
        ideal += share;
        if (data[i]) {
          n++;
          both += share;
        }
      }
  return both / (n + ideal - both);
}

/* Putting it together */

/** The best draft with exactly n cells. */
function choose(list, n) {
  let best = null;
  const price = (links) => (links.bridged.length + links.pruned.length) * CELL;
  for (const option of list) {
    if (best && option.cost >= best.total) continue;
    const { draft } = option,
      raw = draft.block.data.slice(),
      links = join(draft, n),
      extra = option.cost + price(links),
      fix = settle(draft, n, best ? best.total - extra : Infinity);
    if (fix && (!best || extra + fix.cost < best.total))
      best = { ...option, fix, links, raw, total: extra + fix.cost };
    else draft.block.data.set(raw);
  }
  if (!best && list.length) {
    const [option] = list,
      raw = option.draft.block.data.slice(),
      links = join(option.draft, n),
      fix = force(option.draft, n);
    best = { ...option, fix, links, raw, total: option.cost + price(links) + fix.cost };
  }
  return best;
}
function fromDesign(design, n, options) {
  return { name: design.name, best: choose(versions(design, n, options.hollow), n), notes: [] };
}
/** Text gets shorter until its letters fit. */
function fromText(text, n, options) {
  const all = letters.readable(text),
    notes = [];
  if (!all.length) throw Error('None of these characters can be built.');
  if (all.dropped)
    notes.push(
      count(all.dropped, 'character') +
        ' cannot be built and ' +
        (all.dropped === 1 ? 'was' : 'were') +
        ' left out.',
    );
  let m = all.length;
  while (m > 1 && letters.least(all.slice(0, m)) > n * 1.1) m--;
  const shown = all.slice(0, m).join('').trim();
  if (m < all.length)
    notes.push(n + ' modules are too few for the whole text. Only "' + shown + '" is shown.');
  const made = fromDesign(letters.design(shown), n, options);
  if ([...shown].filter((c) => c !== ' ').length > 1)
    notes.push('The letters stand on a common bar so that they hold together.');
  return { ...made, notes };
}
function fromVolume(volume, n, options, name, { depth = null, detail = 40, notes = [] } = {}) {
  const best = choose(drafts(volume, n, { ...options, depth, detail }), n);
  if (!best) throw Error('This shape is too thin to be built.');
  const { thin } = best.draft,
    out = [...notes];
  if (thin) out.push('Thin parts were widened to one module.');
  return { name, best, notes: out };
}
/** A sculpture of whole cells as a volume with several voxels per cell. */
function fromCells(cells) {
  const block = Block.from(cells, 0);
  return refined(new Volume(block.size, block.data), 4 * max(...block.size));
}
/** A sculpture with the right number of cells stays as it is. */
function fromVoxels(cells, n, options, name) {
  if (cells.length === n && !options.hollow) {
    const block = Block.from(cells),
      draft = { block, flat: -1, void: null, soft: (i) => block.data[i] - 0.5 },
      exact = { from: [0, 0, 0], step: [1, 1, 1] };
    draft.ideal = () => ({ volume: new Volume(block.size, Block.from(cells, 0).data), ...exact });
    return { name, best: choose([{ draft, cost: 0, count: n }], n), notes: [] };
  }
  const made = fromVolume(fromCells(cells), n, options, name);
  made.notes.unshift(
    'The sculpture has ' + count(cells.length, 'cell') + '. It was fitted to ' + n + ' modules.',
  );
  return made;
}
function checkCells(cells) {
  if (!Array.isArray(cells) || !cells.length)
    throw Error('The sculpture is empty. Add a few modules first.');
  const seen = new Map();
  for (const c of cells) {
    if (
      !Array.isArray(c) ||
      c.length !== 3 ||
      !c.every((v) => Number.isInteger(v) && abs(v) < 10000)
    )
      throw Error('The sculpture is damaged: a cell needs three whole numbers.');
    seen.set(String(c), c.slice());
  }
  return [...seen.values()];
}

const count = (n, one, many = one + 's') => (n === 1 ? '1 ' + one : n + ' ' + many);
const were = (n) => (n === 1 ? 'was' : 'were');
/** What was changed, in plain sentences. */
function explain({ best, notes }, n, options) {
  const { fix, links, draft, raw } = best,
    out = [...notes],
    wanted = raw.reduce((a, b) => a + b, 0);
  if (links.pruned.length)
    out.push(
      'Loose bits with ' +
        count(links.pruned.length, 'module') +
        ' in all were left out, because a bridge to them would be longer than they are.',
    );
  if (links.bridged.length)
    out.push(
      (links.islands === 1 ? 'A separate piece was' : links.islands + ' separate pieces were') +
        ' joined with ' +
        count(links.bridged.length, 'module') +
        '.',
    );
  if (fix.changed.length)
    out.push(
      count(fix.changed.length, 'module') +
        ' ' +
        were(fix.changed.length) +
        ' ' +
        (fix.adds ? 'added' : 'taken away') +
        ' to reach exactly ' +
        n +
        '.',
    );
  if (options.hollow && !draft.void?.some(Boolean))
    out.push('The shape is too thin to be hollow at this size, so it stays solid.');
  if (fix.changed.length > 0.25 * wanted)
    out.push(n + ' modules are very few for this shape. It is only hinted at.');
  return out;
}
/** Take a few of the least visible cells away from a finished shape, or add some. */
function patched(best, n) {
  const { draft, fix } = best,
    { data } = draft.block;
  for (const i of fix.changed) data[i] = fix.adds ? 1 : 0;
  const raw = data.slice();
  return {
    ...best,
    raw,
    links: { bridged: [], pruned: [], islands: 0 },
    fix: settle(draft, n) ?? force(draft, n),
  };
}
/** Build a design, a drawing, a text or a model with exactly n cells. */
function realize(spec, n, o) {
  if (spec.type === 'preset') {
    const design = designs.get(spec.id);
    if (!design) throw Error('There is no shape called "' + spec.id + '".');
    // Many shapes have a round body for robots that are large enough, and a few recipes have a picture for
    // robots that are too small for them.
    const round_ = bodies[spec.id],
      picture = design.picture ?? (n < design.few?.below ? design.few.picture : null);
    if (n >= round_?.from)
      return { name: design.name, best: choose(sizes(round_, n, o.hollow), n), notes: [] };
    if (!picture) return fromDesign(design, n, o);
    const volume = volumeOf(design, picture, bodyOf(design, n));
    return { ...fromVolume(volume, n, o, design.name, { detail: DETAIL }), notes: [] };
  }
  if (spec.type === 'text') return fromText(spec.text, n, o);
  if (spec.type === 'mask' && spec.how === 'revolve')
    return fromVolume(fromTurning(spec.mask, 'The drawing'), n, o, spec.name || 'Turned drawing');
  if (spec.type === 'mask' && spec.how === 'sculpt')
    return fromVolume(
      fromSculpted(spec.mask, 'The drawing'),
      n,
      o,
      spec.name || 'Sculpted drawing',
    );
  if (spec.type === 'mask')
    return fromVolume(fromMask(spec.mask), n, o, spec.name || 'Drawing', {
      depth: checkDepth(spec.depth, n),
      detail: DETAIL,
    });
  if (spec.type === 'hull')
    return fromVolume(fromOutlines(spec.front, spec.side), n, o, spec.name || 'Two outlines');
  if (spec.type === 'voxels')
    return fromVoxels(checkCells(spec.cells), n, o, spec.name || 'Sculpture');
  if (spec.type === 'mesh') {
    const { volume, notes } = fromMesh(spec.triangles, spec.up);
    return fromVolume(volume, n, o, spec.name || '3D model', { notes });
  }
  throw Error('This kind of shape is unknown.');
}
/**
 * The last shape that was built, before anything was changed in it. Whoever looks for the best place among dead modules
 * asks for many numbers of cells with the same base.
 * @type {{ spec: any, key: string, made: any, data: Uint8Array } | null}
 */
let last = null;
/** Build a shape, or take the last one if it is the same. */
function recall(spec, n, o) {
  const key = [n, o.hollow, o.ground].join();
  if (last?.spec !== spec || last?.key !== key) {
    const made = realize(spec, n, o);
    last = { spec, key, made, data: made.best.draft.block.data.slice() };
  }
  const { made, data } = /** @type {NonNullable<typeof last>} */ (last);
  made.best.draft.block.data.set(data);
  return { ...made };
}
/**
 * Build a shape with exactly n cells. With base it is the shape for that many cells, but with a few of the
 * least visible ones taken away or added until there are n. So it differs from it as little as possible.
 * @param {any} spec @param {number} n
 * @param {{ hollow?: boolean, ground?: boolean, metrics?: boolean, base?: number }} [options]
 */
function makeShape(spec, n, options = {}) {
  const o = { hollow: false, ground: true, metrics: true, base: n, ...options };
  for (const count of [n, o.base])
    if (!Number.isInteger(count) || count < LEAST || count > MOST)
      throw Error('Choose a whole number of modules from ' + LEAST + ' to ' + MOST + '.');
  if (!spec || typeof spec !== 'object') throw Error('No shape was given.');
  let made = recall(spec, o.base, o);
  if (o.base !== n) {
    made.best = patched(made.best, n);
    // There may be no room for so many more cells around it, or too few that can go.
    const { raw, fix } = made.best,
      change = (fix.adds ? 1 : -1) * fix.changed.length;
    if (raw.reduce((a, b) => a + b, change) !== n) made = realize(spec, n, o);
  }
  const { best } = made,
    { block } = best.draft,
    { size } = block,
    data = block.data.slice();
  for (const i of best.fix.changed) data[i] = best.fix.adds ? 1 : 0;
  let bottom = Infinity;
  for (let i = 0; i < data.length; i++) if (data[i]) bottom = min(bottom, block.cell(i)[2]);
  const shift = [
      -floor(size[0] / 2),
      -floor(size[1] / 2),
      o.ground ? -bottom : -floor(size[2] / 2),
    ],
    move = (c) => c.map((v, k) => v + shift[k]),
    pick = (list) => list.map((i) => move(block.cell(i)));
  const cells = block.cells(data).map(move),
    raw = block.cells(best.raw).map(move);
  return {
    name: made.name,
    cells,
    raw,
    repairs: {
      added: best.fix.adds ? pick(best.fix.changed) : [],
      removed: best.fix.adds ? [] : pick(best.fix.changed),
      bridged: pick(best.links.bridged),
      pruned: pick(best.links.pruned),
      islands: best.links.islands,
    },
    metrics: o.metrics ? measure(cells, raw, { likeness: likeness(best.draft, data) }) : null,
    notes: explain(made, n, o),
    debug: { dims: best.dims, total: best.total },
  };
}
/** Layers of a flat picture, or null for a depth that suits the size. */
function checkDepth(depth, n) {
  if (depth === null || depth === undefined || depth === 0) return null;
  if (!Number.isInteger(depth) || depth < 1)
    throw Error('The depth has to be a whole number of modules.');
  return min(depth, n);
}

module.exports = {
  presets,
  library,
  makeShape,
  measure,
  connected,
  cutCells,
  voids,
  parseMesh,
  maskFromImage,
};
