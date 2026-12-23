// Extra live courses, outside the published layout sets. All equipment is
// derived from the preset. Only the ordinary occupancy grid is paintable.
'use strict';
const names = { tide: 'Tidal bridges', relay: 'Relay locks', freight: 'Freight loop' };
const isCourse = (kind) => Object.hasOwn(names, kind);

// Locations relative to each scanner, in grid pitches. The test is coverage,
// independent of module identity, heading and the mechanism's pose numbering.
const bar = (lo, hi) => Array.from({ length: hi - lo + 1 }, (_, i) => [lo + i, 0, 0]);
const line = bar(-1, 1),
  rail = bar(-2, 2);
const fork = [...line, [-1, 1, 0], [1, 1, 0]];
const high = (side) => [...line, [side, 0, 1], [-2 * side, 0, 0]];
const signatures = {
  hinge: [[...line, [1, 1, 0]], bar(-1, 2), [...bar(0, 2), [0, 1, 0]]],
  track: [
    line,
    [
      [0, -1, 0],
      [0, 0, 0],
      [0, 1, 0],
    ],
    line,
  ],
  hex: [[...bar(-1, 0), [0, 1, 0]], line, [...bar(-1, 0), [0, 1, 0]]],
  dock: [bar(0, 3), [...bar(0, 2), [1, 1, 0]], bar(0, 3)],
  cube: [line, [...bar(0, 1), [0, 1, 0]], bar(0, 2)],
  cradle: [rail, fork, rail],
  compass: [
    [...line, [-1, -1, 0], [0, 1, 0]],
    [...line, [-2, 0, 0], [1, 1, 0]],
    [...line, [0, -1, 0], [2, 0, 0]],
  ],
  saddle: [high(1), rail, high(-1)],
  switchback: [
    [...line, [-1, 0, 1], [1, 1, 0]],
    [...line, [-2, 0, 0], [1, 0, 1]],
    [...line, [-1, -1, 0], [2, 0, 0]],
  ],
  bar: [rail, fork, rail],
};

function equipment(map, n = 12) {
  const { kind, seed, key } = map;
  if (!isCourse(kind)) return null;
  const lab = !key;
  const sign = seed % 2 ? -1 : 1;
  const offset = Math.floor(seed / 2) % 3;
  const decks = [],
    locks = [],
    belts = [];
  if (kind === 'tide') {
    const mid = lab ? 13 : 7,
      gap = sign * (lab ? 5 + offset : 3 + offset);
    for (const side of [-1, 1]) {
      const x = lab ? (side < 0 ? 13 : 30) : side < 0 ? 6 : 15;
      const y = mid + side * gap;
      const half = lab ? 3 : 2;
      decks.push({
        x,
        end: x + (lab ? 4 : 1),
        top: y - half,
        bottom: y + half,
        limit: lab && n > 6 ? 2 : 1,
      });
    }
  } else if (kind === 'relay') {
    const reach = Math.min(n, 6) - 1;
    const targets = lab
      ? [
          [
            [0, 0, 0],
            [reach, 0, 0],
          ],
          [
            [0, 0, 0],
            [0, reach, 0],
          ],
          [
            [0, 0, 0],
            [reach, 0, 0],
          ],
        ]
      : signatures[map.layout || key];
    for (const [i, pattern] of targets.entries()) {
      const x = lab ? 11 + i * 12 : key === 'dock' && i === 2 ? 15 : 6 + i * 5;
      const primary = 7 + sign * (offset + 1);
      const stagger = key === 'track' || i !== 1 ? 0 : sign * (1 + (offset % 2));
      const y = lab ? 11 + (i === 1 ? -1 : 1) * sign * (offset + 1) : primary - stagger;
      const z = key === 'cube' && i === 1 ? 1 : 0;
      locks.push({ x, pads: pattern.map(([u, v, h]) => [x + u, y + v, z + h]) });
    }
  } else {
    const span = lab ? Math.min(n, 6) : signatures[key][0].length;
    const x = lab ? 15 + offset : 8 + (offset % 2);
    const end = (lab ? 46 : 22) - x;
    const top = lab ? 4 + offset : 4 + (offset === 2 ? 1 : 0);
    const width = lab ? 4 : 3;
    for (const dir of [1, -1]) {
      const y = top + (dir === sign ? 0 : width + 1);
      belts.push({ x, end, top: y, bottom: y + width - 1, dir, span });
    }
  }
  return { kind, decks, locks, belts };
}

function generate(kind, seed, key = '', layout = key) {
  const lab = !key;
  if (!Number.isSafeInteger(seed) || seed < 0 || (!lab && seed > 5))
    throw Error('Invalid course seed');
  if (
    !lab &&
    (!Object.hasOwn(signatures, key) || (layout !== key && !(isSpine(layout) && isSpine(key))))
  )
    throw Error('Invalid mechanism');
  const W = lab ? 48 : 23,
    H = lab ? 27 : kind === 'freight' ? 18 : 15;
  const D = key === 'cube' ? 5 : isSpine(key) ? 2 : 1;
  const walls = new Uint8Array(W * H * D);
  const start = lab ? 2 : 3,
    goal = lab ? 41 : 19;
  const map = {
    kind,
    seed,
    W,
    H,
    start,
    goal,
    walls,
    ...(lab ? { door: [] } : { key, D, layout }),
  };
  const { decks, locks, belts } = equipment(map);
  function fill(x, y, width, height, layers = D) {
    for (let z = 0; z < layers; z++)
      for (let j = y; j < y + height; j++) {
        const p = x + W * (j + H * z);
        walls.fill(1, p, p + width);
      }
  }
  if (kind === 'tide') {
    for (const { x, end, top, bottom } of decks) {
      fill(x, 0, end - x + 1, top);
      fill(x, bottom + 1, end - x + 1, H - bottom - 1);
    }
    map.start += W * (decks[0].top + 2);
    map.goal += W * (decks[1].top + 2);
    // Moorings leave a dry turning bay on the central island.
    for (const y of [0, H - 2]) {
      fill(lab ? 19 : 8, y, lab ? 3 : 1, 2);
      fill(lab ? 26 : 14, y, lab ? 3 : 1, 2);
    }
    if (key === 'cube') fill(10, 0, 3, H, 1);
  } else if (kind === 'relay') {
    const base = lab ? 12 : locks[0].pads[0][1];
    // Keep the scanner targets separate from the home and goal footprints.
    map.start += W * base - Number(isSpine(key));
    map.goal += W * base + Number(isSpine(key));
    for (const { x, pads } of locks) {
      const y = pads[0][1],
        reach = lab ? 5 : 4;
      const top = y - reach,
        bottom = y + (lab ? 8 : 4);
      fill(x - 1, 0, 3, top);
      fill(x - 1, bottom, 3, H - bottom);
      fill(x - 2, 0, 5, top - 1);
      fill(x - 2, bottom + 1, 5, H - bottom - 1);
    }
    if (key === 'cube') fill(9, 0, 5, H, 1);
  } else {
    const { x, end } = belts[0],
      top = Math.min(...belts.map((b) => b.top));
    const bottom = Math.max(...belts.map((b) => b.bottom));
    const base = 6;
    map.start += W * base;
    map.goal += W * base;
    // The sorter has two counter-running lanes and an unrestricted service road.
    fill(x, 0, end - x + 1, top);
    fill(x, (top + bottom) / 2, end - x + 1, 1);
    fill(x, bottom + 1, end - x + 1, (lab ? 20 : 13) - bottom - 1);
    if (lab) {
      for (const u of [x - 3, end + 1]) fill(u, 16, 3, 3);
      fill(22, 20, 3, 2);
    }
    if (key === 'cube') fill(x, top, end - x + 1, bottom - top + 1, 1);
  }
  return lab ? { ...map, walls: Array.from(walls) } : map;
}

function isSpine(key) {
  return ['cradle', 'compass', 'saddle', 'switchback', 'bar'].includes(key);
}
const inside = (r, x, y) => x >= r.x && x <= r.end && y >= r.top && y <= r.bottom;

// Only docked geometry matters at a scanner. A belt carries a straight
// translation along its arrow. No turns or transfers on a moving surface.
function rules(map, bodies) {
  const { W, H } = map;
  const site = equipment(map, bodies[0].length);
  if (!site) return null;
  const { decks, locks, belts } = site;
  const scanner = new Map(locks.map((gate) => [gate.x, gate.pads]));
  const surfaces = [...decks, ...belts];
  const shape = bodies.map((body) => {
    const xs = body.map(([x]) => x);
    const columns = new Map();
    for (const [x, y] of body) {
      if (!columns.has(x)) columns.set(x, []);
      columns.get(x).push(y);
    }
    return { body, columns, width: Math.max(...xs) - Math.min(...xs) + 1 };
  });
  const row = (p) => Math.floor(p / W) % H;
  const touches = (r, p, points) => {
    const x = p % W,
      y = row(p);
    return points.some(([u, v]) => inside(r, x + u, y + v));
  };
  function valid(p, s) {
    const x = p % W,
      y = row(p),
      z = Math.floor(p / (W * H));
    const { body, columns, width } = shape[s];
    const pads = scanner.get(x);
    if (
      pads &&
      !pads.every(([a, b, c]) =>
        body.some(([u, v, h = 0]) => a === x + u && b === y + v && c === z + h),
      )
    )
      return false;
    for (const r of decks)
      for (const [u, ys] of columns) {
        if (ys.length <= r.limit || x + u < r.x || x + u > r.end) continue;
        let load = 0;
        for (const v of ys)
          if (y + v >= r.top && y + v <= r.bottom && ++load > r.limit) return false;
      }
    for (const r of belts) if (width < r.span && touches(r, p, body)) return false;
    return true;
  }
  function drive(p, q, s) {
    for (const r of belts)
      if (
        ((q % W) - (p % W) !== r.dir || row(p) !== row(q)) &&
        (touches(r, p, shape[s].body) || touches(r, q, shape[s].body))
      )
        return false;
    return true;
  }
  function transfer(p, s, q, t, sweep) {
    // A transfer with a moving reference cell cannot jump across a scanner.
    if (locks.some(({ x }) => ((p % W) - x) * ((q % W) - x) < 0)) return false;
    return !surfaces.some(
      (r) => touches(r, p, shape[s].body) || touches(r, q, shape[t].body) || touches(r, p, sweep),
    );
  }
  function moving(p, [u, v]) {
    return surfaces.some((r) => inside(r, (p % W) + u, row(p) + v));
  }
  return { valid, drive, transfer, moving };
}
module.exports = { names, isCourse, equipment, generate, rules };
