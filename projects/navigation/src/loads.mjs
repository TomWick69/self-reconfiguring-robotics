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
    moment = 0,
    hx = 0,
    hy = 0,
    hz = 0;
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
      // A docked overhead pod bears on the stationary rail tip below it.
      // Keep its lateral inertia on the arm, but send weight through the tip.
      const stacked =
        !moving.includes(id) &&
        z === 1 &&
        body.some(([i, j, k], q) => i === x && j === y && k === 0 && !moving.includes(q));
      const vertical = stacked ? 0 : w;
      const tx = y * vertical - z * v,
        ty = z * u - x * vertical,
        tz = x * v - y * u;
      hx += tx;
      hy += ty;
      hz += tz;
      force = Math.max(force, Math.hypot(u, v, vertical));
      moment = Math.max(moment, Math.hypot(tx, ty, tz));
    }
  });
  const hub = Math.hypot(hx, hy, hz);
  if (normal <= 0) return { margin: -Infinity, grip: Infinity, force, moment, hub };
  const margin = Support.marginAt(polygon, [mx / normal, my / normal]);
  return { margin, grip: Math.hypot(fx, fy) / normal, force, moment, hub };
}

function rate(action, settings) {
  return (action.speed || action.name) === 'sprint'
    ? (settings.sprintAcceleration ?? 2 * settings.acceleration)
    : settings.acceleration;
}

export function loadEnvelope(model, mode, action, drive, settings) {
  const body = model.modes[mode].body;
  const turn = action.kind === 'turn';
  const moving = action.D || turn ? [] : action.kind === 'pair' ? [3, 4] : [action.pod];
  const path = [body];
  if (!action.D && !turn) {
    if (action.sweep.length) path.push(body.map((v, id) => action.sweep[moving.indexOf(id)] || v));
    path.push(model.modes[action.to].body);
  } else path.push(body);
  const worst = { margin: Infinity, grip: 0, force: 0, moment: 0, hub: 0 };
  for (let j = 1; j < path.length; j++) {
    const from = path[j - 1],
      to = path[j];
    for (const sign of [-1, 1]) {
      const acceleration = from.map((v, id) => {
        // The ideal pivot is evaluated in body coordinates at both
        // acceleration signs, with a centripetal term at the speed limit.
        if (turn) {
          const alpha = sign * settings.acceleration;
          const omega2 = (settings.acceleration * Math.PI) / 2;
          return [-alpha * v[1] - omega2 * v[0], alpha * v[0] - omega2 * v[1], 0];
        }
        const direction = action.D ? drive : to[id].map((x, k) => x - v[k]);
        return direction.map((x) => sign * rate(action, settings) * x);
      });
      for (const pose of [from, to]) {
        const sample = resultants(pose, moving, acceleration, settings);
        worst.margin = Math.min(worst.margin, sample.margin);
        for (const key of ['grip', 'force', 'moment', 'hub'])
          worst[key] = Math.max(worst[key], sample[key]);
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
      worst.moment <= rating.moment + 1e-9 &&
      worst.hub <= (settings.hubMoment ?? rating.moment) + 1e-9,
  };
}

/** Cache the screen by pose and primitive, independent of map location. */
export function filterLoads(task, settings) {
  const { m, g, N } = task;
  const cache = new Map();
  const stable = m.modes.map((mode, i) => loadEnvelope(m, i, { D: 1 }, [0, 0, 0], settings).ok);
  return Support.restrict(task, stable, ({ act, p, s }, id) => {
    const mode = Math.floor(id / N),
      from = g.coords[id % N];
    const d = act.D ? g.coords[p].map((v, k) => v - from[k]) : null;
    const key = mode + '/' + (d ? act.name + d.join(',') : 'to' + s);
    if (!cache.has(key)) cache.set(key, loadEnvelope(m, mode, act, d, settings).ok);
    return cache.get(key);
  });
}

// For a telescoping skid, bound the overturning lever by the lowest
// foundation under either footprint. Require positive margin for both
// signs of horizontal and vertical acceleration on a stepped stride.
export function filterSkids(task, settings) {
  const {
    m,
    g,
    N,
    ground,
    map: { W, H },
  } = task;
  const layer = W * H;
  const poses = task.poses.map((row, s) => {
    const stable = Support.balance(m.modes[s].body, [], settings.pad).margin > 1e-9;
    return stable ? row : new Uint8Array(N);
  });
  const arcs = task.arcs.map((row, id) => {
    const p = id % N,
      mode = Math.floor(id / N),
      body = m.modes[mode].body;
    if (!poses[mode][p]) return [];
    const [x, y, z] = g.coords[p];
    return row.filter(({ p: q, s, act }) => {
      if (!poses[s][q]) return false;
      if (!act.D) {
        const path = [body[2], ...act.sweep, m.modes[s].body[2]];
        return path.every(
          (v, k) =>
            !k ||
            [-1, 1].every((sign) =>
              [v, path[k - 1]].every((pos) => {
                const a = v.map((u, j) => sign * settings.acceleration * (u - path[k - 1][j]));
                const r = resultants([body[0], body[1], pos], [2], [[0, 0, 0], [0, 0, 0], a], settings);
                return r.margin > 1e-9 && r.grip <= settings.grip;
              }),
            ),
        );
      }
      const [u, v, w] = g.coords[q],
        a = rate(act, settings);
      if (a > settings.grip || (w !== z && a >= 1)) return false;
      const low = Math.min(
        ...body
          .filter((c) => !c[2])
          .flatMap(([i, j]) => [ground[(p % layer) + i + j * W], ground[(q % layer) + i + j * W]]),
      );
      const { polygon, center } = Support.balance(body, [], settings.pad);
      const h = center[2] + Math.max(z, w) - low;
      return [-1, 1].every(
        (sign) =>
          Support.marginAt(polygon, [
            center[0] + sign * a * h * (u - x),
            center[1] + sign * a * h * (v - y),
          ]) > 1e-9,
      );
    });
  });
  return {
    ...task,
    poses,
    arcs,
    valid: !!(poses[0][task.map.start] && poses[0][task.map.goal]),
    constrained: true,
    tables: null,
    fixedTables: null,
  };
}
