/* The robot modules. A square or hexagonal module fills one grid cell and stands
 * on y = 0. The crossing solids are centered and take their faces from the planner. */
import { sculpt, plate, regular, circle, tones, half, PI } from './studio.js';
const { ink, rubber, metal, bone, glass, light, magnet } = tones;

/** Thin round or square inlay on top of a housing. */
const inlay = (s, shape, y, tone, coat, rise = 0.012) =>
  s.slab(shape, y - 0.01, y + rise, tone, coat, { top: rise * 0.6, steps: 1 });
/** Dark glass dome with a small lamp. */
function eye(s, y, r = 0.26) {
  inlay(s, circle(r, 36), y, ink, 'matte', 0.01);
  s.slab(circle(r - 0.034, 36), y, y + 0.034, glass, 'glass', { top: 0.024, steps: 3 });
  inlay(s, circle(r * 0.3, 20), y + 0.034, metal, 'metal', 0.008);
  inlay(s, circle(r * 0.17, 14), y + 0.044, light, 'light', 0.006);
}
/** Dock on an upright side: a dark plate with two steel contacts. */
function dock(s, bearing, distance, height, w = 0.32, h = 0.13) {
  s.side(bearing, distance, height, () => {
    s.slab(plate(w, h, Math.min(w, h) * 0.32, 3), -0.03, 0.01, ink, 'matte', {
      top: 0.006,
      steps: 1,
    });
    for (const j of [-1, 1])
      s.within([j * w * 0.27, 0.01, 0], [0, 1, 0], [0, 0, 1], () =>
        s.slab(circle(h * 0.19, 10), -0.01, 0.007, metal, 'metal', { top: 0.004, steps: 1 }),
      );
  });
}
const quarters = [0, half, PI, -half];
function wheel(s, x, y, z, r, w) {
  s.within([x, y, z], [0, 0, Math.sign(z)], [0, 1, 0], () => {
    s.slab(circle(r, 20), -w / 2, w / 2, rubber, 'rubber', {
      foot: 0.018,
      top: 0.026,
      steps: 1,
      base: true,
    });
    s.slab(circle(r * 0.58, 16), 0, w / 2 + 0.006, metal, 'metal', { top: 0.01, steps: 1 });
    s.slab(circle(r * 0.24, 10), 0, w / 2 + 0.014, ink, 'matte', { top: 0.006, steps: 1 });
  });
}
/** Wheeled base with a square shell. Its top is at 0.64. */
function rover(s, tint, sides = quarters) {
  for (const x of [-0.27, 0.27]) for (const z of [-0.4, 0.4]) wheel(s, x, 0.16, z, 0.15, 0.13);
  s.slab(plate(0.84, 0.72, 0.1, 3), 0.075, 0.4, ink, 'matte', { foot: 0.03, base: true });
  s.slab(plate(0.956, 0.956, 0.18, 5), 0.285, 0.64, tint, 'shell', {
    foot: 0.035,
    top: 0.07,
    steps: 3,
  });
  for (const a of sides) dock(s, a, 0.478, 0.45);
}
function crawler(s, tint, lead) {
  for (const z of [-1, 1]) {
    s.within([0, 0.23, z * 0.375], [0, 0, z], [0, 1, 0], () => {
      s.slab(plate(0.95, 0.44, 0.215, 7), -0.1, 0.1, rubber, 'rubber', {
        foot: 0.02,
        top: 0.022,
        steps: 1,
        base: true,
      });
      for (const x of [-0.27, 0, 0.27])
        s.within([x, 0, x ? 0 : -0.05], [0, 1, 0], [0, 0, 1], () => {
          s.slab(circle(x ? 0.13 : 0.1, 16), 0, 0.107, metal, 'metal', { top: 0.008, steps: 1 });
          s.slab(circle(x ? 0.055 : 0.045, 10), 0, 0.113, ink, 'matte');
        });
    });
    for (let j = -3; j <= 3; j++)
      s.within([j * 0.105, 0.445, z * 0.375], [0, 1, 0], [0, 0, 1], () =>
        s.slab(plate(0.05, 0.19, 0.012, 1), 0, 0.018, ink, 'matte'),
      );
  }
  s.slab(plate(0.9, 0.52, 0.1, 4), 0.12, 0.64, tint, 'shell', {
    foot: 0.03,
    top: 0.06,
    steps: 3,
    base: true,
  });
  for (const a of [0, PI]) dock(s, a, 0.45, 0.36, 0.28);
  if (lead) {
    inlay(s, plate(0.5, 0.34, 0.08, 4), 0.64, ink, 'matte');
    for (const j of [-1, 1])
      s.within([0.03, 0.65, j * 0.062], [0, 1, 0], [-j * 0.7, 0, 1], () =>
        s.slab(plate(0.05, 0.19, 0.02, 2), 0, 0.012, bone, 'matte'),
      );
  } else {
    inlay(s, plate(0.62, 0.38, 0.07, 4), 0.64, ink, 'matte');
    for (let j = -2; j <= 2; j++)
      s.within([j * 0.11, 0.652, 0], [0, 1, 0], [0, 0, 1], () =>
        s.slab(plate(0.036, 0.3, 0.016, 2), 0, 0.012, metal, 'metal'),
      );
  }
}
/** Round coupling that looks the same after every quarter turn. */
function coupling(s, tint, r = 0.25) {
  s.slab(circle(r, 32), -0.03, 0.004, ink, 'matte');
  s.slab(circle(r * 0.86, 32), 0, 0.008, tint, 'shell', { top: 0.004, steps: 1 });
  s.slab(circle(r * 0.34, 18), 0, 0.011, ink, 'matte');
  s.slab(circle(r * 0.2, 14), 0, 0.014, metal, 'metal', { top: 0.003, steps: 1 });
}
/** Which regular polygon marks the pods of each five-module design. */
const crest = { compass: 4, cradle: 8, saddle: 6, switchback: 3 };
const kinds = {
  rover(s, tint) {
    rover(s, tint);
    eye(s, 0.64);
  },
  cargo: (s, tint) => crawler(s, tint, false),
  track: (s, tint) => crawler(s, tint, false),
  lead: (s, tint) => crawler(s, tint, true),
  latch(s, tint) {
    rover(s, tint, []);
    for (const a of quarters)
      s.side(a, 0.478, 0.45, () => {
        s.slab(plate(0.44, 0.16, 0.05, 3), -0.03, 0.01, ink, 'matte', { top: 0.006, steps: 1 });
        s.slab(plate(0.34, 0.075, 0.03, 3), 0, 0.016, metal, 'metal', { top: 0.005, steps: 1 });
      });
    inlay(s, plate(0.56, 0.56, 0.1, 4), 0.64, ink, 'matte');
    s.slab(plate(0.44, 0.44, 0.07, 4), 0.64, 0.664, metal, 'metal', { top: 0.01, steps: 1 });
    s.slab(plate(0.3, 0.3, 0.045, 3), 0.65, 0.668, ink, 'matte');
    s.slab(circle(0.05, 14), 0.65, 0.674, light, 'light');
  },
  hinge(s, tint) {
    rover(s, tint);
    eye(s, 0.64, 0.23);
    for (const x of [-0.375, 0.375])
      for (const z of [-0.375, 0.375])
        s.within([x, 0, z], [0, 1, 0], [0, 0, 1], () => {
          s.slab(circle(0.066, 16), 0.6, 0.652, ink, 'matte', { top: 0.008, steps: 1 });
          s.slab(circle(0.044, 14), 0.6, 0.67, metal, 'metal', { top: 0.012, steps: 1 });
        });
  },
  dock(s, tint) {
    rover(s, tint, [0, PI]);
    for (const z of [-half, half]) {
      s.side(z, 0.478, 0.45, () => {
        s.slab(circle(0.15, 24), -0.05, 0.012, ink, 'matte', { top: 0.006, steps: 1 });
        s.slab(circle(0.1, 20), 0, 0.02, metal, 'metal', { top: 0.008, steps: 1 });
        s.slab(circle(0.062, 16), 0, 0.022, glass, 'glass');
      });
    }
    eye(s, 0.64, 0.21);
    for (const x of [-0.345, 0.345])
      s.within([x, 0.64, 0], [0, 1, 0], [0, 0, 1], () =>
        s.slab(plate(0.05, 0.5, 0.024, 3), -0.01, 0.01, ink, 'matte'),
      );
  },
  hex(s, tint) {
    for (let k = 0; k < 6; k++) {
      const a = (k * PI) / 3 + PI / 6;
      s.within(
        [Math.cos(a) * 0.36, 0.1, Math.sin(a) * 0.36],
        [Math.cos(a), 0, Math.sin(a)],
        [0, 1, 0],
        () =>
          s.slab(circle(0.095, 14), -0.045, 0.045, rubber, 'rubber', {
            foot: 0.02,
            top: 0.02,
            steps: 1,
          }),
      );
    }
    s.slab(regular(6, 0.38, 0.07, 0, 2), 0.075, 0.4, ink, 'matte', { foot: 0.03, base: true });
    s.slab(regular(6, 0.478, 0.1, 0, 3), 0.26, 0.64, tint, 'shell', {
      foot: 0.035,
      top: 0.07,
      steps: 3,
    });
    for (let k = 0; k < 6; k++) dock(s, (k * PI) / 3, 0.478, 0.44, 0.24, 0.12);
    eye(s, 0.64, 0.24);
  },
  cube(s, tint) {
    s.slab(plate(0.968, 0.968, 0.1, 4), 0.016, 0.984, tint, 'shell', {
      foot: 0.09,
      top: 0.09,
      steps: 3,
      base: true,
    });
    for (const a of quarters) s.side(a, 0.484, 0.5, () => coupling(s, tint));
    s.within([0, 0.984, 0], [0, 1, 0], [0, 0, 1], () => coupling(s, tint));
  },
};
/** Upright module of the five-part designs. The top tells hub, rail and pod apart. */
function spine(s, tint, design, role) {
  for (const x of [-0.28, 0.28]) for (const z of [-0.4, 0.4]) wheel(s, x, 0.13, z, 0.12, 0.13);
  s.slab(plate(0.86, 0.74, 0.1, 3), 0.055, 0.4, ink, 'matte', { foot: 0.03, base: true });
  s.slab(plate(0.96, 0.96, 0.15, 4), 0.225, 0.925, tint, 'shell', {
    foot: 0.04,
    top: 0.075,
    steps: 3,
  });
  for (const a of quarters)
    s.side(a, 0.48, 0.57, () => {
      s.slab(plate(0.5, 0.3, 0.07, 3), -0.03, 0.008, ink, 'matte', { top: 0.005, steps: 1 });
      s.slab(plate(0.36, 0.17, 0.04, 3), 0, 0.014, metal, 'metal', { top: 0.005, steps: 1 });
      s.slab(plate(0.27, 0.09, 0.02, 2), 0, 0.016, ink, 'matte');
    });
  s.mark();
  if (role === 'hub') return eye(s, 0.925, 0.29);
  if (role === 'rail') {
    for (const z of [-0.2, 0.2]) {
      s.within([0, 0.925, z], [0, 1, 0], [0, 0, 1], () => {
        s.slab(plate(0.8, 0.1, 0.045, 4), -0.01, 0.01, ink, 'matte', { top: 0.005, steps: 1 });
        s.slab(plate(0.72, 0.034, 0.016, 3), 0, 0.022, metal, 'metal', { top: 0.006, steps: 1 });
      });
    }
    return;
  }
  const n = crest[design];
  inlay(s, regular(n, 0.25, 0.05, half, 3), 0.925, ink, 'matte');
  s.slab(regular(n, 0.175, 0.04, half, 3), 0.92, 0.946, tint, 'shell', { top: 0.01, steps: 1 });
  inlay(s, circle(0.055, 14), 0.946, light, 'light', 0.006);
}
/** @param {string} key a robot family, or spine/design/role */
export function buildModule(key, tint) {
  const s = sculpt(),
    [family, design, role] = key.split('/');
  if (family === 'spine') spine(s, tint, design, role);
  else kinds[family](s, tint);
  return s.build();
}

/** Planner axes have z up. The scene has y up, turned about x so nothing is mirrored. */
export const upright = (v) => [v[0], v[2], -v[1]];
/**
 * A convex solid with softened edges and slim magnets along its edges. Edges and
 * corners blend between the normals of their faces, which reads as a rounded rim.
 * @param {{points: number[][], faces: {normal: number[], offset: number, loop: number[]}[]}} body
 */
export function buildSolid(
  body,
  { rim = 0.055, fit = 0.982, tint = 0xffffff, plain = false } = {},
) {
  const s = sculpt(),
    shell = s.coats.shell,
    at = new Map(),
    add = (a, b, k = 1) => a.map((v, i) => v + k * b[i]),
    unit = (v) => {
      const l = Math.hypot(...v);
      return v.map((x) => x / l);
    };
  for (const [f, { normal, loop }] of body.faces.entries()) {
    const n = loop.length,
      corners = loop.map((id, i) => {
        const p = body.points[id],
          u = unit(add(body.points[loop[(i + n - 1) % n]], p, -1)),
          v = unit(add(body.points[loop[(i + 1) % n]], p, -1)),
          sine = Math.sqrt(1 - u.reduce((sum, x, k) => sum + x * v[k], 0) ** 2);
        const inner = add(p, add(u, v), rim / sine).map((x) => x * fit);
        return s.vertex(upright(inner), upright(normal), tint, shell);
      });
    loop.forEach((id, i) => at.set(f + '/' + id, corners[i]));
    for (let i = 2; i < n; i++) s.triangle(corners[0], corners[i - 1], corners[i]);
  }
  const around = body.points.map(() => []);
  for (const [f, { loop }] of body.faces.entries())
    loop.forEach((a, i) => {
      const b = loop[(i + 1) % loop.length];
      around[a].push(f);
      if (a > b) return;
      const g = body.faces.findIndex(
        (face, k) => k !== f && face.loop.includes(a) && face.loop.includes(b),
      );
      s.quad(at.get(f + '/' + a), at.get(f + '/' + b), at.get(g + '/' + b), at.get(g + '/' + a));
    });
  for (const [id, faces] of around.entries()) {
    // Order the faces around the corner before closing it.
    const p = unit(body.points[id]),
      first = unit(
        add(
          body.faces[faces[0]].normal,
          p,
          -body.faces[faces[0]].normal.reduce((q, x, k) => q + x * p[k], 0),
        ),
      ),
      other = [
        p[1] * first[2] - p[2] * first[1],
        p[2] * first[0] - p[0] * first[2],
        p[0] * first[1] - p[1] * first[0],
      ],
      bearing = (f) => {
        const n = body.faces[f].normal,
          on = (axis) => n.reduce((q, x, k) => q + x * axis[k], 0);
        return Math.atan2(on(other), on(first));
      },
      ids = faces.sort((a, b) => bearing(a) - bearing(b)).map((f) => at.get(f + '/' + id));
    for (let i = 2; i < ids.length; i++) s.triangle(ids[0], ids[i - 1], ids[i]);
  }
  if (plain) return s.build();
  // Shadows need only the solid, not its magnets.
  s.mark();
  const dot = (a, b) => a.reduce((sum, x, k) => sum + x * b[k], 0);
  // A steel magnet in the middle of every edge. The module rolls about these.
  for (const [f, { normal, loop }] of body.faces.entries())
    loop.forEach((a, i) => {
      const b = loop[(i + 1) % loop.length];
      if (a > b) return;
      const other = body.faces.find(
          (face, k) => k !== f && face.loop.includes(a) && face.loop.includes(b),
        ).normal,
        along = add(body.points[b], body.points[a], -1),
        way = unit(add(normal, other)),
        // The rim cuts the corner between two faces that meet at this half angle.
        slope = Math.sqrt((1 + dot(normal, other)) / 2),
        depth = rim * Math.sqrt(1 - slope * slope),
        width = 1.7 * rim * slope,
        at = add(add(body.points[a], along, 0.5), way, -depth).map((x) => x * fit);
      // Flush with the rim, so a flat plate is enough.
      s.within(upright(at), upright(way), upright(along), () => {
        const { points, r } = plate(width, 0.36 * Math.hypot(...along), width * 0.45, 2),
          ring = points.map(([x, z, u, w]) =>
            s.vertex([x + r * u, 0.005, z + r * w], [0, 1, 0], magnet, s.coats.matte),
          );
        for (let i = 2; i < ring.length; i++) s.triangle(ring[0], ring[i - 1], ring[i]);
      });
    });
  return s.build();
}
