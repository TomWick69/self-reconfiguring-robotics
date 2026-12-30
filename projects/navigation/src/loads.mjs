import Support from './support.js';

// One weight unit is the weight of a rail module. Lengths use one pitch.
// Accelerations are fractions of g. Include both signs of every leg to
// bound starting and braking without claiming a measured motor profile.
export const ratings = {
  light: { force: 1.4, moment: 1.8 },
  heavy: { force: 3, moment: 5 },
};
/** A setting that is left out takes the value that the page starts with. */
export const defaults = { pad: 0.35, massRatio: 1, acceleration: 0.1, grip: 0.5, rating: 'light' };

/**
 * Fill in the settings that are missing and refuse numbers that mean nothing.
 * @returns {typeof defaults & { sprintAcceleration?: number, hubMoment?: number }}
 */
function complete(settings = {}) {
  const all = { ...defaults };
  for (const [key, value] of Object.entries(settings)) if (value !== undefined) all[key] = value;
  for (const key of ['pad', 'massRatio', 'acceleration', 'grip', 'sprintAcceleration', 'hubMoment'])
    if (key in all && !(Number.isFinite(all[key]) && all[key] >= 0))
      throw Error('Expected a nonnegative number for ' + key + '.');
  if (!Object.hasOwn(ratings, all.rating)) throw Error('Expected light or heavy arms.');
  return all;
}

/**
 * Loads of the pad corners with the sum one and with their center at p. Of all such loads these
 * are the most even ones, as on a bed of equal springs that push but never pull. The dual problem
 * has three unknowns. Newton steps with an exact line search end after a few rounds.
 * @param {number[][]} corners @param {number[]} p a point inside the hull of the corners
 */
export function footing(corners, [px, py]) {
  const rows = corners.map(([x, y]) => [1, x - px, y - py]);
  const dot = (r, u) => r[0] * u[0] + r[1] * u[1] + r[2] * u[2];
  let u = [1 / rows.length, 0, 0];
  for (let round = 0; round < 100; round++) {
    const slope = [1, 0, 0],
      A = [0, 1, 2].map((i) => [0, 1, 2].map((j) => (i === j ? 1e-12 : 0)));
    for (const r of rows) {
      const n = dot(r, u);
      if (n <= 0) continue;
      for (let i = 0; i < 3; i++) {
        slope[i] -= n * r[i];
        for (let j = 0; j < 3; j++) A[i][j] += r[i] * r[j];
      }
    }
    if (Math.max(...slope.map(Math.abs)) < 1e-12) break;
    const step = solve(A, slope),
      from = rows.map((r) => dot(r, u)),
      change = rows.map((r) => dot(r, step));
    // The gain falls along the step. Go on until it is used up, at most once the full step.
    const gain = (t) =>
      change.reduce((sum, d, k) => sum - d * Math.max(0, from[k] + t * d), step[0]);
    let t = 1;
    if (gain(1) < 0)
      for (let low = 0, high = 1, k = 0; k < 60; k++) {
        t = (low + high) / 2;
        if (gain(t) < 0) high = t;
        else low = t;
      }
    u = u.map((v, i) => v + t * step[i]);
  }
  return rows.map((r) => Math.max(0, dot(r, u)));
}
/** Three equations by Cramer's rule. */
function solve(A, b) {
  const det = ([[a, c, e], [d, f, g], [h, i, j]]) =>
    a * (f * j - g * i) - c * (d * j - g * h) + e * (d * i - f * h);
  const all = det(A);
  return [0, 1, 2].map(
    (k) => det(A.map((row, i) => row.map((v, j) => (j === k ? b[i] : v)))) / all,
  );
}

/**
 * The least grip with which the floor can hold the robot, for given loads of the pad corners.
 *
 * A robot that slips turns about some point q of the floor. Friction resists with at most
 * mu * sum(load * distance to q). So the robot stays where it is if and only if for every q the
 * moment of the needed push about q is no larger. Instead of trying all q, this finds sideways
 * forces of the corners that add up to the needed push and twist. It starts with forces that
 * grow with the distance to the pressure center and makes them more even in each round. The
 * largest force per load is always enough grip, and a dual value tells how much is needed at
 * least. The search ends when both agree.
 * @param {number[][]} corners pad corners that stay on the floor
 * @param {number[]} center pressure center
 * @param {number} normal total load
 * @param {number[]} force needed sideways push
 * @param {number} twist needed moment about the vertical line through the pressure center
 */
export function friction(corners, center, normal, [fx, fy], twist) {
  const loads = footing(corners, center).map((n) => n * normal),
    feet = corners.map(([x, y]) => [x - center[0], y - center[1]]);
  let push = loads.map((n) => [(fx * n) / normal, (fy * n) / normal]);
  // Without a twist every corner simply takes its share.
  if (Math.abs(twist) < 1e-12 * normal) return { grip: Math.hypot(fx, fy) / normal, loads, push };
  let grip = Infinity,
    least = 0,
    size = corners.map(() => 1);
  for (let round = 0; round < 400; round++) {
    // Forces of the form weight * (u + o x r). Three equations fix u and o.
    const A = [0, 1, 2].map(() => [0, 0, 0]);
    feet.forEach(([x, y], k) => {
      const w = loads[k] / size[k];
      A[0][0] += w;
      A[1][1] += w;
      A[0][2] -= w * y;
      A[1][2] += w * x;
      A[2][2] += w * (x * x + y * y);
    });
    A[2][0] = A[0][2];
    A[2][1] = A[1][2];
    const [u, v, o] = solve(A, [fx, fy, twist]),
      slip = feet.map(([x, y]) => [u - o * y, v + o * x]),
      speed = slip.map(([a, b]) => Math.hypot(a, b));
    const most = Math.max(...speed.map((s, k) => (loads[k] > 0 ? s / size[k] : 0)));
    // One loaded point alone cannot hold a twist.
    if (!Number.isFinite(most)) break;
    if (most < grip) {
      grip = most;
      push = slip.map((s, k) => s.map((c) => (c * loads[k]) / size[k]));
    }
    least = Math.max(
      least,
      (fx * u + fy * v + twist * o) / speed.reduce((sum, s, k) => sum + loads[k] * s, 0),
    );
    if (grip - least <= 1e-5 * grip) break;
    const top = Math.max(...speed);
    size = speed.map((s) => Math.max(s / top, 1e-9));
  }
  return { grip, loads, push };
}

/**
 * Effective pressure center from the moments of gravity and inertial
 * forces at the pad plane, the floor grip for the sideways force and for
 * the twist, and the load of the guides. The guide of a pod hangs on the
 * rail tip at its side. Local stresses are unresolved.
 * @param {number[][]} body
 * @param {number[]} moving
 * @param {number[][]} accelerations
 * @param {{pad?:number,massRatio?:number}} settings
 * @param {number} [spin] angular acceleration of all modules about the vertical, in g per pitch
 */
export function resultants(body, moving, accelerations, settings, spin = 0) {
  const { pad = defaults.pad, massRatio = defaults.massRatio } = settings;
  const { polygon } = Support.balance(body, moving, pad, massRatio);
  let normal = 0,
    fx = 0,
    fy = 0,
    mx = 0,
    my = 0,
    twist = 0,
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
    // A solid cube also resists its own rotation.
    const own = (m * spin) / 6;
    normal += w;
    fx += u;
    fy += v;
    mx += x * w - (z + 0.5) * u;
    my += y * w - (z + 0.5) * v;
    twist += x * v - y * u + own;
    if (id >= 3 && (moving.includes(id) || z > 0)) {
      // A docked overhead pod bears on the stationary rail tip below it.
      // Keep its lateral inertia on the arm, but send weight through the tip.
      const stacked =
        !moving.includes(id) &&
        z === 1 &&
        body.some(([i, j, k], q) => i === x && j === y && k === 0 && !moving.includes(q));
      const vertical = stacked ? 0 : w;
      const [i, j] = body[id - 2],
        tx = (y - j) * vertical - z * v,
        ty = z * u - (x - i) * vertical,
        tz = (x - i) * v - (y - j) * u + own;
      // The weight of an arm goes into the floor below its tip. The middle
      // gets the bending moments and the twist of the sideways forces.
      hx += tx;
      hy += ty;
      hz += x * v - y * u + own;
      force = Math.max(force, Math.hypot(u, v, vertical));
      moment = Math.max(moment, Math.hypot(tx, ty, tz));
    }
  });
  const hub = Math.hypot(hx, hy, hz);
  if (normal <= 0) return { margin: -Infinity, grip: Infinity, force, moment, hub };
  const center = [mx / normal, my / normal],
    margin = Support.marginAt(polygon, center);
  // Nothing holds a robot by friction while it tips over.
  if (!(margin > 0)) return { margin, grip: fx || fy || twist ? Infinity : 0, force, moment, hub };
  const about = twist - (center[0] * fy - center[1] * fx);
  const { grip } = friction(corners(body, moving, pad), center, normal, [fx, fy], about);
  return { margin, grip, force, moment, hub };
}
/** The four corners of every pad that stays on the floor. */
function corners(body, moving, pad) {
  return body.flatMap(([x, y, z], id) =>
    z || moving.includes(id)
      ? []
      : [
          [x - pad, y - pad],
          [x + pad, y - pad],
          [x + pad, y + pad],
          [x - pad, y + pad],
        ],
  );
}

function rate(action, settings) {
  return (action.speed || action.name) === 'sprint'
    ? (settings.sprintAcceleration ?? 2 * settings.acceleration)
    : settings.acceleration;
}

export function loadEnvelope(model, mode, action, drive, options) {
  const settings = complete(options),
    body = model.modes[mode].body;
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
      // The ideal pivot is evaluated in body coordinates at both
      // acceleration signs, with a centripetal term at the speed limit.
      const alpha = turn ? sign * settings.acceleration : 0;
      const acceleration = from.map((v, id) => {
        if (turn) {
          const omega2 = (settings.acceleration * Math.PI) / 2;
          return [-alpha * v[1] - omega2 * v[0], alpha * v[0] - omega2 * v[1], 0];
        }
        const direction = action.D ? drive : to[id].map((x, k) => x - v[k]);
        return direction.map((x) => sign * rate(action, settings) * x);
      });
      for (const pose of new Set([from, to])) {
        const sample = resultants(pose, moving, acceleration, settings, alpha);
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
      // The middle holds two arms, so it may take twice the moment of one.
      worst.hub <= (settings.hubMoment ?? 2 * rating.moment) + 1e-9,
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

/**
 * One stride of the cubes on their telescoping skids. A stepped stride may start to sink while
 * it starts to move. Then only the part 1 - a of the weight presses on the floor, and both the
 * needed grip and the shift of the pressure center grow by 1 / (1 - a).
 * @param {{polygon:number[][],center:number[]}} rest
 * @param {number[]} direction @param {boolean} stepped
 * @param {number} height of the center of mass above the lowest foot
 * @param {number} a acceleration @param {number} grip
 */
export function strideHolds({ polygon, center }, [dx, dy], stepped, height, a, grip) {
  const weight = stepped ? 1 - a : 1;
  if (weight <= 0 || a / weight > grip + 1e-9) return false;
  const shift = (a * height) / weight;
  return [-1, 1].every(
    (sign) =>
      Support.marginAt(polygon, [center[0] + sign * shift * dx, center[1] + sign * shift * dy]) >
      1e-9,
  );
}

// For a telescoping skid, bound the overturning lever by the lowest
// foundation under either footprint. Require positive margin for both
// signs of horizontal and vertical acceleration on a stepped stride.
// Every answer depends on the shape and the move only, not on the place.
export function filterSkids(task, options) {
  const settings = complete(options),
    {
      m,
      g,
      N,
      ground,
      map: { W, H },
    } = task;
  const layer = W * H,
    rest = m.modes.map(({ body }) => Support.balance(body, [], settings.pad)),
    stable = rest.map(({ margin }) => margin > 1e-9),
    poses = task.poses.map((row, s) => (stable[s] ? row : new Uint8Array(N)));
  const transfers = new Map(),
    strides = new Map();
  function transfer(mode, s, act) {
    const [a, b, c] = m.modes[mode].body,
      path = [c, ...act.sweep, m.modes[s].body[2]];
    return path.every(
      (v, k) =>
        !k ||
        [-1, 1].every((sign) =>
          [v, path[k - 1]].every((pos) => {
            const pull = v.map((u, j) => sign * settings.acceleration * (u - path[k - 1][j]));
            const r = resultants([a, b, pos], [2], [[0, 0, 0], [0, 0, 0], pull], settings);
            return r.margin > 1e-9 && r.grip <= settings.grip + 1e-9;
          }),
        ),
    );
  }
  const arcs = task.arcs.map((row, id) => {
    const p = id % N,
      mode = Math.floor(id / N),
      body = m.modes[mode].body;
    if (!row.length || !poses[mode][p]) return [];
    const [x, y, z] = g.coords[p];
    return row.filter(({ p: q, s, act }) => {
      if (!poses[s][q]) return false;
      if (!act.D) {
        const key = mode * m.modes.length + s;
        if (!transfers.has(key)) transfers.set(key, transfer(mode, s, act));
        return transfers.get(key);
      }
      const [u, v, w] = g.coords[q];
      let low = Infinity;
      for (const [i, j, k] of body)
        if (!k)
          low = Math.min(low, ground[(p % layer) + i + j * W], ground[(q % layer) + i + j * W]);
      const rise = Math.max(z, w) - low,
        a = rate(act, settings),
        key = [mode, u - x, v - y, w === z, rise, a].join();
      if (!strides.has(key))
        strides.set(
          key,
          strideHolds(
            rest[mode],
            [u - x, v - y],
            w !== z,
            rest[mode].center[2] + rise,
            a,
            settings.grip,
          ),
        );
      return strides.get(key);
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
