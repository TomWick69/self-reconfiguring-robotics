// Five unit modules on a rigid three-cell rail. World coordinates are x,y,z.
// A corner transfer uses two translations on a captive guide, never a diagonal.
'use strict';
const names = {
  cradle: 'Cradle · paired arms',
  compass: 'Compass · cross slide',
  saddle: 'Saddle · overhead pods',
  switchback: 'Switchback · split guides',
};
const layouts = {
  elbow: 'Offset gallery',
  canopy: 'Low canopy',
  weave: 'Staggered gates',
  pockets: 'Side pockets',
  warehouse: 'Storage aisles',
};
const core = [
  [0, 0, 0],
  [-1, 0, 0],
  [1, 0, 0],
];
function modes(key, pose, edge) {
  // Each pair of sockets is addressed by the left and right pod index.
  function sockets(d) {
    const out = [2 * d, 0, 0],
      tip = [d, d, 0],
      up = [d, 0, 1];
    switch (key) {
      case 'cradle':
        return [[d, 1, 0], out];
      case 'compass':
        return [[0, d, 0], tip, out];
      case 'saddle':
        return [up, out];
      case 'switchback':
        return [tip, out, up];
    }
  }
  const L = sockets(-1),
    R = sockets(1),
    paired = key === 'cradle';
  const labels = {
    cradle: ['Fork', 'Bar'],
    compass: ['Center', 'Tip', 'Out'],
    saddle: ['High', 'Out'],
    switchback: ['Side', 'Out', 'High'],
  }[key];
  const n = L.length,
    index = (i, j) => (paired ? i : i * n + j);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      if (paired && i !== j) continue;
      const a = pose([...core, L[i], R[j]], paired ? labels[i] : labels[i] + ' / ' + labels[j]);
      if (paired) {
        edge(
          a,
          1 - i,
          i ? 'Close both arms' : 'Extend both arms',
          [
            [-2, 1, 0],
            [2, 1, 0],
          ],
          4,
          3,
          'pair',
        );
        continue;
      }
      for (const left of [true, false]) {
        const row = left ? L : R,
          k = left ? i : j,
          d = left ? -1 : 1;
        for (let t = 0; t < n; t++) {
          if (t === k || (key === 'compass' && Math.abs(k - t) !== 1)) continue;
          const u = row[k],
            v = row[t],
            dz = v[2] - u[2],
            slide = key === 'compass' && k + t === 1;
          const via = [u[0] + v[0] - d, u[1] + v[1], u[2] + v[2]];
          const verb = slide ? 'Slide' : dz > 0 ? 'Lift' : dz < 0 ? 'Lower' : 'Wrap';
          edge(
            a,
            left ? index(t, j) : index(i, t),
            verb + (left ? ' left pod' : ' right pod'),
            slide ? [] : [via],
            slide ? 1 : dz > 0 ? 3 : 2,
            slide ? 2 : dz > 0 ? 4 : 3,
            'guide',
          );
          a.actions.at(-1).pod = left ? 3 : 4;
        }
      }
    }
}
function world(key, kind, seed, rng) {
  if (!Object.hasOwn(names, key) && key !== 'bar') throw Error('Unknown spine');
  if (
    !['open', 'sealed', 'slot', 'fork', 'clutter', ...Object.keys(layouts)].includes(kind) ||
    !Number.isInteger(seed) ||
    seed < 0 ||
    seed > 9999
  )
    throw Error('Invalid spine layout or seed');
  const W = 19,
    H = 13,
    D = 2,
    walls = new Uint8Array(W * H * D);
  const a = seed % 6,
    dy = [0, -1, 1, -2, 2, -3][a],
    line = 6 + dy;
  const rand = rng(4217 + seed);
  for (let x = 6; x <= 12; x++)
    for (let y = 0; y < H; y++) {
      let floor = false,
        roof = false;
      switch (kind) {
        case 'sealed':
          floor = true;
          break;
        case 'slot':
        case 'fork':
          floor = y !== line && !(kind === 'fork' && (line > 6 ? y >= 1 && y <= 4 : y >= 8 && y <= 11));
          roof = y === line;
          break;
        case 'elbow': {
          const h = (a % 2 ? 1 : -1) * (1 + Math.floor(a / 2));
          floor = x < 8 ? y !== 6 + h : x > 10 ? y !== 6 - h : Math.abs(y - 6) > Math.abs(h);
          break;
        }
        case 'canopy':
          floor = y < line || y > line + 1;
          roof = true;
          break;
        case 'weave':
          floor =
            [7, 11].includes(x) &&
            y !== 6 - (x === 7 ? -1 : 1) * (a % 2 ? 1 : -1) * (1 + Math.floor(a / 2));
          roof = a >= 4 && x === 11;
          break;
        case 'pockets': {
          const h = (a % 2 ? 1 : -1) * (2 + Math.floor(a / 2));
          floor =
            x < 8
              ? Math.abs(y - 6 - h) > 1
              : x > 10
                ? Math.abs(y - 6 + h) > 1
                : Math.abs(y - 6) > Math.abs(h) + (x === 9 ? 1 : 0);
          roof = true;
          break;
        }
        case 'warehouse': {
          const gap = 2 + (a % 3);
          floor = x === 6 ? Math.abs(y - 6 - gap) > 1 : x === 12 && Math.abs(y - 6 + gap) > 1;
          roof = a >= 3 && x >= 8 && x <= 10;
          break;
        }
        case 'clutter':
          floor = rand() < 0.1 + 0.035 * a;
          roof = rand() < 0.12 + 0.025 * a;
          break;
      }
      walls[x + W * y] = +floor;
      walls[x + W * (y + H)] = +(roof || floor);
    }
  return { key, kind, seed, W, H, D, walls, start: 3 + W * 6, goal: 15 + W * 6 };
}
module.exports = { names, layouts, modes, world };
