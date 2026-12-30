/* Ground-supported stop-to-stop model with an optional adverse grade allowance. SI units internally.
 * The optimizer uses integer hundredths of joules and seconds per action. */
(function (root) {
  'use strict';
  const machines = {
    rover: { mass: 0.3, force: 0.65, speed: 0.4 },
    cargo: { mass: 0.7, force: 1.0, speed: 0.23 },
    latch: { mass: 0.25, force: 0.7, speed: 0.48 },
  };
  const ranges = {
    mass: [0.01, 10],
    pitch: [0.01, 1],
    force: [0.01, 100],
    speed: [0.01, 5],
    grip: [0, 1.5],
    rolling: [0, 0.4],
    grade: [0, 50],
    inertia: [0, 3],
    accel: [0.01, 10],
    efficiency: [0.05, 1],
    idle: [0, 5],
    latchSeconds: [0, 10],
    attachJ: [0, 100],
    detachJ: [0, 100],
  };
  // Independent SI assumptions, in joules per engaged or released contact.
  const connectorJ = { rover: [0.08, 0.06], cargo: [0.05, 0.05], latch: [0.25, 0.18] };
  function parameters(profile, changes = {}) {
    if (
      !Object.hasOwn(machines, profile) ||
      !changes ||
      typeof changes !== 'object' ||
      Array.isArray(changes)
    )
      throw Error('Invalid physics parameters.');
    const [attachJ, detachJ] = connectorJ[profile];
    const p = {
      latchSeconds: { rover: 0.15, cargo: 0.2, latch: 0.1 }[profile],
      attachJ,
      detachJ,
      ...machines[profile],
      pitch: 0.1,
      grip: 0.5,
      rolling: 0.025,
      grade: 0,
      inertia: 0,
      accel: 1.75,
      efficiency: 0.72,
      idle: 0.08,
      ...changes,
    };
    for (const key of Object.keys(p)) {
      if (!Object.hasOwn(ranges, key)) throw Error('Unknown physics parameter ' + key);
      const [low, high] = ranges[key];
      if (!Number.isFinite(p[key]) || p[key] < low || p[key] > high)
        throw Error(key + ' must be in the range ' + low + ' to ' + high + '.');
    }
    return p;
  }
  function stroke(parameters, moving, powered, cells = 1) {
    if (!Number.isSafeInteger(cells) || cells < 1) throw Error('Invalid drive distance');
    const p = { ...parameters, pitch: parameters.pitch * cells };
    // Charge each stroke for the specified adverse grade. This is a
    // uniform design allowance, independent of the path's heading.
    const mass = p.mass * moving;
    const grade = (p.grade ?? 0) / 100;
    const normal = (9.81 * mass) / Math.hypot(1, grade);
    const effectiveMass = mass * (1 + (p.inertia ?? 0));
    const motor = p.force * powered;
    const traction = (9.81 * p.mass * powered * p.grip) / Math.hypot(1, grade);
    const resistance = normal * (p.rolling + grade);
    const available = Math.min(motor, traction);
    const acceleration = Math.min(p.accel, (available - resistance) / effectiveMass);
    const info = { mass, effectiveMass, available, resistance, motor, traction, acceleration };
    // Numerical guard for a vanishing drive margin at static equilibrium.
    if (acceleration <= 1e-8) return { ...info, blocked: true, acceleration: 0 };
    const braking = Math.min(p.accel, (available + resistance) / effectiveMass);
    const inverse = 1 / acceleration + 1 / braking;
    const peak = Math.min(p.speed, Math.sqrt((2 * p.pitch) / inverse));
    const ramp = peak / acceleration,
      brake = peak / braking,
      cruise = Math.max(0, p.pitch / peak - (ramp + brake) / 2);
    const brakingDistance = 0.5 * peak * brake,
      kinetic = 0.5 * effectiveMass * peak * peak;
    // Positive motor work only. During gentle deceleration the drive may
    // still have to overcome part of rolling resistance. No regeneration.
    const work =
      kinetic +
      resistance * (p.pitch - brakingDistance) +
      Math.max(0, resistance * brakingDistance - kinetic);
    return {
      ...info,
      blocked: false,
      peak,
      ramp,
      cruise,
      braking,
      brake,
      duration: ramp + cruise + brake,
      work,
      batteryWork: work / p.efficiency,
      pitch: p.pitch,
    };
  }
  function model(o, failed) {
    const p = parameters(o.profile, o.physics);
    return {
      p,
      idle: p.idle * o.n,
      drive: stroke(p, o.n, o.n - Number(failed)),
      single: stroke(p, 1, 1),
    };
  }
  // Round up to whole hundredths. The tiny allowance keeps 100 * 0.14, which is
  // 14.000000000000002 in floating point, from being charged as 15.
  const hundredths = (x) => Math.ceil(100 * x - 1e-9);
  function action(model, profile, edge) {
    const motion = edge ? model.single : model.drive;
    if (motion.blocked) return null;
    const steps = edge ? edge.steps : 1;
    const contacts = edge ? edge.attach + edge.detach : 0;
    const latch = edge ? edge.attach * model.p.attachJ + edge.detach * model.p.detachJ : 0;
    const T = hundredths(steps * motion.duration + model.p.latchSeconds * contacts);
    const propulsion = motion.batteryWork * steps,
      idle = (T / 100) * model.idle;
    const E = hundredths(propulsion + idle + latch);
    return { E, T, motion, propulsion, idle, latch, latchSeconds: model.p.latchSeconds };
  }
  // Distance fraction of a single cell as a function of elapsed SI time.
  function position(s, t) {
    if (t <= 0) return 0;
    if (t >= s.duration) return 1;
    if (t < s.ramp) return (0.5 * s.acceleration * t * t) / s.pitch;
    if (t < s.ramp + s.cruise) return (s.peak * (t - 0.5 * s.ramp)) / s.pitch;
    return 1 - (0.5 * s.braking * (s.duration - t) ** 2) / s.pitch;
  }
  // Elapsed action fraction -> path fraction. Stop at each change of
  // direction, release before each primitive and re-latch after it.
  function progress(a, f) {
    if (!a?.motion) return f;
    if (f <= 0 || f >= 1) return f <= 0 ? 0 : 1;
    let t = (f * a.T) / 100;
    if (a.D) return position(a.motion, t);
    let i = 0;
    for (const step of a.trace) {
      t -= a.latchSeconds * step.detach;
      for (let count = step.via === null ? 1 : 2; count > 0; count--) {
        if (t <= a.motion.duration) return (i + position(a.motion, t)) / a.steps;
        i++;
        t -= a.motion.duration;
      }
      t -= a.latchSeconds * step.attach;
    }
    return 1;
  }
  // Signed wheel force and scalar velocity along the stroke tangent.
  function vectors(s, time) {
    if (s.blocked || time <= 0 || time >= s.duration) return { velocity: 0, force: 0 };
    const acceleration = time < s.ramp ? s.acceleration : time < s.ramp + s.cruise ? 0 : -s.braking;
    return {
      velocity: Math.min(s.peak, time * s.acceleration, (s.duration - time) * s.braking),
      force: s.resistance + s.effectiveMass * acceleration,
    };
  }
  const api = { vectors, parameters, model, action, stroke, position, progress };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Dynamics = api;
})(globalThis);
