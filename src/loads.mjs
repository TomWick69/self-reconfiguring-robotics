import Support from './support.js';

// One weight unit is the weight of a rail module. Lengths use one pitch.
// Accelerations are fractions of g. Include both signs of every leg to
// bound starting and braking without claiming a measured motor profile.
export const ratings = {
  light: { force: 1.4, moment: 1.8 },
  heavy: { force: 3, moment: 5 },
};

/**
 * Effective pressure center from the moments of gravity and inertial
 * forces at the pad plane. Each unsupported pod loads its own ideal
 * cantilever from the hub center. Local stresses are unresolved.
 * @param {number[][]} body
 * @param {number[]} moving
 * @param {number[][]} accelerations
 * @param {{pad:number,massRatio:number}} settings
 */
export function resultants(body, moving, accelerations, settings) {
  const { pad, massRatio } = settings;
  const { polygon } = Support.balance(body, moving, pad, massRatio);
  let normal = 0,
    fx = 0,
    fy = 0,
    mx = 0,
    my = 0,
    force = 0,
    moment = 0;
  body.forEach(([x, y, z], id) => {
    const [a, b, c] = accelerations[id];
    const m = id < 3 ? 1 : massRatio;
    const u = m * a,
      v = m * b,
      w = m * (1 + c);
    normal += w;
    fx += u;
    fy += v;
    mx += x * w - (z + 0.5) * u;
    my += y * w - (z + 0.5) * v;
    if (id >= 3 && (moving.includes(id) || z > 0)) {
      force = Math.max(force, Math.hypot(u, v, w));
      moment = Math.max(moment, Math.hypot(y * w - z * v, z * u - x * w, x * v - y * u));
    }
  });
  if (normal <= 0 || polygon.length < 3)
    throw Error('Load case needs a positive normal force and a support area.');
  const x = mx / normal,
    y = my / normal;
  const margin = Math.min(
    ...polygon.map(([u, v], i) => {
      const [s, t] = polygon[(i + 1) % polygon.length];
      return ((s - u) * (y - v) - (t - v) * (x - u)) / Math.hypot(s - u, t - v);
    }),
  );
  return { margin, grip: Math.hypot(fx, fy) / normal, force, moment };
}

export function loadEnvelope(model, mode, action, drive, settings) {
  const body = model.modes[mode].body;
  const moving = action.D ? [] : action.kind === 'pair' ? [3, 4] : [action.pod];
  const path = [body];
  if (!action.D) {
    if (action.sweep.length) path.push(body.map((v, id) => action.sweep[moving.indexOf(id)] || v));
    path.push(model.modes[action.to].body);
  } else path.push(body);
  const worst = { margin: Infinity, grip: 0, force: 0, moment: 0 };
  for (let j = 1; j < path.length; j++) {
    const from = path[j - 1],
      to = path[j];
    for (const sign of [-1, 1]) {
      const acceleration = from.map((v, id) => {
        const direction = action.D ? drive : to[id].map((x, k) => x - v[k]);
        return direction.map((x) => sign * settings.acceleration * x);
      });
      for (const pose of [from, to]) {
        const sample = resultants(pose, moving, acceleration, settings);
        worst.margin = Math.min(worst.margin, sample.margin);
        for (const key of ['grip', 'force', 'moment']) worst[key] = Math.max(worst[key], sample[key]);
      }
    }
  }
  const rating = ratings[settings.rating];
  return {
    ...worst,
    ok:
      worst.margin > 1e-9 &&
      worst.grip <= settings.grip + 1e-9 &&
      worst.force <= rating.force + 1e-9 &&
      worst.moment <= rating.moment + 1e-9,
  };
}

/** Cache the screen by pose and primitive, independent of map location. */
export function filterLoads(task, settings) {
  const { m, g, N } = task;
  const cache = new Map();
  const arcs = task.arcs.map((row, id) => {
    const mode = Math.floor(id / N),
      from = g.coords[id % N];
    return row.filter(({ act, p, s }) => {
      const d = act.D ? g.coords[p].map((v, k) => v - from[k]) : null;
      const key = mode + '/' + (d ? d.join(',') : 'to' + s);
      if (!cache.has(key)) cache.set(key, loadEnvelope(m, mode, act, d, settings).ok);
      return cache.get(key);
    });
  });
  return { ...task, tables: null, arcs };
}
