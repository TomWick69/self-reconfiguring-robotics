/* The designs of all shapes that have a name.
 *
 * A design does not know its size in advance. It gets a scale and names the lengths that it
 * would like to have, in modules. The fit then tries the whole numbers around them, so a leg, a
 * wall or a finger is never thinner than one module and never falls between two cells.
 *
 * Every solid is a function that is positive inside and says roughly how deep a point lies, in
 * modules. x goes to the right, y to the back and z up. The floor is z = 0. */
'use strict';
const { pictures, maskOf } = require('./drawings');
const { min, max, abs, hypot, round, sqrt, sin, cos, atan2, PI } = Math;

const box = (x0, x1, y0, y1, z0, z1) => (x, y, z) =>
  min(x - x0, x1 - x, y - y0, y1 - y, z - z0, z1 - z);
const ball =
  (cx, cy, cz, rx, ry = rx, rz = rx) =>
  (x, y, z) =>
    (1 - hypot((x - cx) / rx, (y - cy) / ry, (z - cz) / rz)) * min(rx, ry, rz);
const any =
  (...parts) =>
  (x, y, z) => {
    let best = -Infinity;
    for (const part of parts) best = max(best, part(x, y, z));
    return best;
  };
/** Depth inside a closed outline given by its corners. */
function polygon(points) {
  return (x, z) => {
    let inside = false,
      near = Infinity;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [ax, az] = points[j],
        [bx, bz] = points[i];
      if (az > z !== bz > z && x < ax + ((bx - ax) * (z - az)) / (bz - az)) inside = !inside;
      const l = (bx - ax) ** 2 + (bz - az) ** 2,
        t = max(0, min(1, l ? ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l : 0));
      near = min(near, hypot(x - ax - t * (bx - ax), z - az - t * (bz - az)));
    }
    return inside ? near : -near;
  };
}
/**
 * Half width of a round line with thickness t whose normal is (a, b). A thin line gets just wide
 * enough on the slant that its cells still join over faces.
 */
const grip = (t, a, b) => max(t, (abs(a) + abs(b)) / (hypot(a, b) || 1)) / 2;
/** A picture in the x-z plane with d layers. */
const plate = (w, d, h, f) => ({ size: [w, d, h], flat: 1, depth: (x, _, z) => f(x, z) });
const solid = (w, d, h, depth, more) => ({ size: [w, d, h], depth, ...more });
/** A body that is turned around the z axis. r tells the radius at each height. */
const lathe = (w, d, h, r) =>
  solid(w, d, h, (x, y, z) => {
    const s = r(z);
    return s <= 0
      ? -1
      : min(((1 - hypot((x / w) * 2, (y / d) * 2) / s) * s * min(w, d)) / 2, z, h - z);
  });
const odd = (v) => v % 2 === 1;
/** Distance from point (x, z) to segment (ax, az)-(bx, bz), negated so inside radius r is positive. */
const seg2 = (ax, az, bx, bz, r) => (x, z) => {
  const dx = bx - ax,
    dz = bz - az,
    l = dx * dx + dz * dz,
    t = max(0, min(1, l ? ((x - ax) * dx + (z - az) * dz) / l : 0));
  return r - hypot(x - ax - t * dx, z - az - t * dz);
};
const FULL = [
  [1, 0],
  [0.96, 0.015],
  [1.04, 0.015],
  [0.92, 0.035],
  [1.08, 0.035],
];

const list = [];
/** ideal(k) returns the lengths that the design would like at scale k. */
const add = (group, id, name, words, ideal, make, more) =>
  list.push({ id, name, group, words: words.split(','), hollow: false, ideal, make, ...more });

/* Simple */
add(
  'simple',
  'cube',
  'Cube',
  'box,block,dice,die,brick,crate,square',
  (k) => ({ w: k, d: k, h: k }),
  ({ w, d, h }) =>
    max(w, d, h) - min(w, d, h) > 1
      ? null
      : solid(w, d, h, box(-w / 2, w / 2, -d / 2, d / 2, 0, h)),
);
add(
  'simple',
  'slab',
  'Slab',
  'plate,board,tile,sheet,panel,floor,platform,plank,raft,tray',
  (k) => ({ w: 1.3 * k, d: k, h: max(1, 0.2 * k) }),
  ({ w, d, h }) => solid(w, d, h, box(-w / 2, w / 2, -d / 2, d / 2, 0, h)),
);
add(
  'simple',
  'sphere',
  'Sphere',
  'ball,globe,orb,sun,marble,circle,bubble,egg,oval,football,basketball,soccer ball,soccer,earth,world,planet earth,baseball,tennis ball,volleyball,beach ball,snowball,coconut',
  (k) => ({ w: k, full: FULL }),
  ({ w, full }) =>
    solid(w, w, w, ball(0, 0, w / 2, (w / 2) * full, (w / 2) * full, (w / 2) * full)),
);
add(
  'simple',
  'cylinder',
  'Cylinder',
  'tube,tin,drum,barrel,column,pillar,roll,log,coin',
  (k) => ({ w: k, h: 1.25 * k, full: FULL }),
  ({ w, h, full }) => ({
    ...solid(w, w, h, ball(0, 0, 0, (w / 2) * full, (w / 2) * full, 1e9)),
    flat: 2,
  }),
);

/* Everyday */
add(
  'everyday',
  'arch',
  'Arch',
  'archway,gate,gateway,portal,doorway,tunnel',
  (k) => ({ w: k, h: 1.02 * k, t: max(1, 0.22 * k), d: max(1, 0.34 * k) }),
  ({ w, h, t, d }) => {
    if (w - 2 * t < 1 || h < w / 2 + 1) return null;
    const c = h - w / 2,
      r = (w - t) / 2;
    return plate(w, d, h, (x, z) =>
      z < c ? t / 2 - abs(abs(x) - r) : grip(t, x, z - c) - abs(hypot(x, z - c) - r),
    );
  },
);
add(
  'everyday',
  'bridge',
  'Bridge',
  'stone bridge,footbridge,overpass,viaduct,crossing',
  (k) => ({ w: 2 * k, h: max(3, 0.75 * k), d: max(2, 0.55 * k) }),
  ({ w, h, d }) => {
    const rise = h * 0.5,
      a = w * 0.27,
      o = max(1, h - max(1, 0.22 * h) - 0.4);
    return plate(w, d, h, (x, z) => {
      const top = h - rise * ((2 * abs(x)) / w) ** 2;
      return min(top - z, (hypot(x / a, z / o) - 1) * min(a, o));
    });
  },
);
add(
  'everyday',
  'chair',
  'Chair',
  'seat,stool,armchair,kitchen chair',
  (k) => ({ w: k, d: k, up: 0.85 * k, back: k, t: max(1, 0.105 * k) }),
  ({ w, d, up, back, t }) => {
    if (w < 2 * t + 1 || d < 2 * t + 1 || abs(w - d) > 1) return null;
    const h = up + t + back;
    return solid(w, d, h, (x, y, z) => {
      if (z > up && z < up + t) return min(w / 2 - abs(x), d / 2 - abs(y), z - up, up + t - z);
      const post = min(t / 2 - abs(abs(x) - (w - t) / 2), t / 2 - abs(abs(y) - (d - t) / 2));
      return z < up ? max(post, z - up) : max(min(w / 2 - abs(x), y - d / 2 + t), up + t - z);
    });
  },
);
add(
  'everyday',
  'mug',
  'Mug',
  'cup,teacup,coffee cup,coffee mug,coffee,tea,beaker,tankard,beer',
  (k) => ({ w: k, h: 1.05 * k, t: max(1, 0.14 * k), e: max(2, 0.42 * k), g: max(3, 0.62 * k) }),
  ({ w, h, t, e, g }) => {
    if (g > h || g < 2 * t + 1 || e < t + 1 || w < 2 * t + 1) return null;
    const c = (h + ((h - g) % 2)) / 2,
      side = (odd(w) ? (odd(t) ? t : t + 1) : odd(t) ? t + 1 : t) / 2;
    return {
      size: [w + e, w, h],
      lo: [-w / 2, -w / 2, 0],
      depth: (x, y, z) => {
        const r = hypot(x, y),
          body = min(w / 2 - r, z, h - z),
          room = min(w / 2 - t - r, z - t),
          v = abs(z - c),
          out = min(w / 2 + e - x, g / 2 - v),
          gap = min(w / 2 + e - t - x, g / 2 - t - v);
        return max(min(body, -room), min(out, -gap, side - abs(y), x - w / 2 + 0.5));
      },
    };
  },
);
add(
  'everyday',
  'heart',
  'Heart',
  'love,valentine',
  // A small heart is a plate. A larger one has room for round sides.
  (k) => ({ w: k, h: 0.94 * k, d: k < 11 ? max(1, 0.27 * k) : 0.44 * k }),
  ({ w, d, h }) => {
    if (abs(h - 0.94 * w) > max(1.2, 0.14 * w)) return null;
    const r = 0.275 * w,
      cx = w / 2 - r,
      cz = h - r,
      tip = odd(w) ? 0.5 : 1,
      notch = max(1, 0.15 * w),
      maxs = max(1, 0.34 * w),
      face = (x, z) => {
        const a = abs(x),
          q = r * r - (a - cx) ** 2,
          top = a < tip ? h - notch : q > 0 ? cz + sqrt(q) : cz,
          u = min(1, max(0, z / cz)),
          side = max(tip, (w / 2) * (1 - (1 - u) ** 1.32));
        return min(top - z, side - a, z);
      };
    if (d < 5) return plate(w, d, h, face);
    return solid(w, d, h, (x, y, z) => {
      const s = face(x, z);
      if (s <= 0) return s;
      const u = min(1, s / maxs),
        dip = 1 - 0.16 * Math.exp(-((x / (0.18 * w)) ** 2 + ((z - cz) / (0.28 * h)) ** 2)),
        half = max(0.55, (d / 2) * sqrt(u * (2 - u)) * dip);
      return min(s, half - abs(y));
    });
  },
);
add(
  'everyday',
  'hand',
  'Hand',
  'palm,high five,fingers,glove,stop',
  (k) => ({
    f: max(1, 0.16 * k),
    l: max(1, 0.64 * k),
    p: max(1, 0.72 * k),
    d: max(1, 0.24 * k),
  }),
  ({ f, l, p, d }) => {
    const wide = 4 * f + 3;
    if (p >= 3 && (l > 1.15 * p || l < 0.7 * p || wide < 0.95 * p)) return null;
    const e = max(2, round(1.35 * f) + 1),
      w = wide + e,
      h = p + l,
      long = [0.84, 1, 0.91, 0.67].map((v) => max(1, round(v * l))),
      base = max(0, round(0.25 * p)),
      up = min(h, base + f + max(1, round(0.52 * l))),
      wrist = p >= 4 ? 1 : 0,
      ax = 0.2,
      az = base + f * 0.5,
      bx = -e + f * 0.55,
      bz = up - f * 0.55,
      thumb2d = seg2(ax, az, bx, bz, grip(f, bz - az, ax - bx)),
      palm2d = (x, z) =>
        min(
          x - (z < p * 0.28 ? wrist : 0),
          wide - (z < p * 0.28 ? wrist : 0) - x,
          p - z,
          z,
        ),
      finger2d = (i, x, z) => {
        const c = i * (f + 1) + f / 2,
          top = p + long[i];
        if (f >= 2 && z > top - f / 2) return f / 2 - hypot(x - c, z - (top - f / 2));
        return min(f / 2 - abs(x - c), top - z, z - p + 0.5);
      };
    if (d <= 2)
      return {
        ...plate(w, d, h, (x, z) => {
          let best = max(palm2d(x, z), thumb2d(x, z));
          for (let i = 0; i < 4; i++) best = max(best, finger2d(i, x, z));
          return best;
        }),
        lo: [-e, -d / 2, 0],
      };
    const fd = max(0.55, min(d / 2, (f + 0.6) / 2));
    return {
      size: [w, d, h],
      lo: [-e, -d / 2, 0],
      depth: (x, y, z) => {
        const ps = palm2d(x, z),
          pu = min(1, max(0, ps) / max(1, 0.22 * wide)),
          phalf = max(0.55, (d / 2) * (0.78 + 0.22 * sqrt(pu * (2 - pu))));
        let best = min(ps, phalf - abs(y));
        const ts = thumb2d(x, z);
        best = max(best, min(ts, fd - abs(y)));
        for (let i = 0; i < 4; i++) {
          const fs = finger2d(i, x, z),
            fy = f >= 2 ? fd * sqrt(max(0, 1 - min(1, (abs(x - (i * (f + 1) + f / 2)) / (f / 2 + 0.2)) ** 2 * 0.45))) : fd;
          best = max(best, min(fs, max(0.55, fy) - abs(y)));
        }
        return best;
      },
    };
  },
);
add(
  'everyday',
  'staircase',
  'Staircase',
  'stairs,steps,stair,stairway',
  (k) => ({
    s: k,
    d: max(2, 0.75 * k),
    land: [
      [0, 0],
      [1, 0.02],
      [2, 0.05],
    ],
  }),
  ({ s, d, land }) =>
    plate(s + land, d, s, (x, z) => min(Math.ceil(x + (s + land) / 2) - z, s - z + 0.5)),
);
add(
  'everyday',
  'dome',
  'Dome',
  'igloo,half sphere,hemisphere,vault,bowl,cupola',
  (k) => ({ w: k, h: 0.52 * k, full: FULL }),
  ({ w, h, full }) =>
    solid(w, w, h, ball(0, 0, 0, (w / 2) * full, (w / 2) * full, h * full), { skin: 'open' }),
);
add(
  'everyday',
  'torus',
  'Torus',
  'donut,doughnut,bagel,tyre,tire,life ring,lifebuoy',
  (k) => ({ w: k, t: max(1, 0.33 * k), full: FULL }),
  ({ w, t, full }) => {
    if (w < 2 * t + 1) return null;
    const rx = (w - t) / 2,
      h = t;
    return solid(w, w, h, (x, y, z) => {
      const off = hypot(x, y) - rx;
      if (h < 2 || t < 2) return min(grip(t, x, y) - abs(off), z, h - z);
      return (full - hypot((2 * off) / t, (2 * z) / h - 1)) * (t / 2);
    });
  },
);

/* Adversarial */
add(
  'adversarial',
  'hollow-cube',
  'Hollow cube',
  'empty cube,hollow box,empty box,shell cube',
  (k) => ({ w: k, d: k, h: k }),
  ({ w, d, h }) =>
    max(w, d, h) - min(w, d, h) > 1
      ? null
      : solid(w, d, h, box(-w / 2, w / 2, -d / 2, d / 2, 0, h), { skin: true }),
  { hollow: true },
);
add(
  'adversarial',
  'hollow-sphere',
  'Hollow sphere',
  'hollow ball,empty ball,empty sphere,shell',
  (k) => (k < 4.5 ? { w: k, d: k, h: k, full: FULL } : { w: k, full: FULL }),
  ({ w, d = w, h = w, full }) =>
    max(w, d, h) - min(w, d, h) > 1
      ? null
      : solid(w, d, h, ball(0, 0, h / 2, (w / 2) * full, (d / 2) * full, (h / 2) * full), {
          skin: true,
        }),
  { hollow: true },
);
add(
  'adversarial',
  'helix',
  'Helix',
  'spiral,spring,coil,corkscrew,screw',
  (k) => ({
    w: 1.1 * k,
    t: max(1, 0.2 * k),
    p: max(2, 0.55 * k),
    turns: [
      [2.5, 0.03],
      [3, 0],
      [3.5, 0.03],
      [2, 0.1],
      [4, 0.1],
    ],
  }),
  ({ w, t, p, turns }) => {
    if (p < t + 1 || w < 2 * t + 1) return null;
    const r = (w - t) / 2,
      flat = 0.6,
      slope = (1.3 * p) / (2 * PI * r),
      v = max(t, 1 + slope) / 2,
      h = Math.ceil(t + p * (turns - flat) - 0.3);
    return solid(w, w, h, (x, y, z) => {
      const f = atan2(y, x) / (2 * PI),
        side = grip(t, x, y) - abs(hypot(x, y) - r);
      let best = -1;
      for (let m = f < 0 ? 1 : 0; f + m <= turns; m++)
        best = max(best, v - abs(z - t / 2 - p * max(0, f + m - flat)));
      return min(side, best);
    });
  },
);
add(
  'adversarial',
  'hourglass',
  'Hourglass',
  'sand clock,sandglass,egg timer,timer',
  (k) => ({ w: k, h: 1.45 * k, neck: max(1, 0.12 * k), full: FULL }),
  ({ w, h, neck, full }) => {
    if (odd(w) !== odd(neck)) return null;
    const rim = max(1, round(0.08 * h));
    return solid(w, w, h, (x, y, z) => {
      const u = abs((2 * z) / h - 1),
        r = z < rim || z > h - rim ? (w / 2) * full : max(neck / 2, (w / 2 - 0.4) * u ** 1.15);
      return r - hypot(x, y);
    });
  },
);
add(
  'adversarial',
  'combs',
  'Two combs',
  'comb,interlocking combs,zipper,teeth,meander',
  (k) => ({ m: max(2.7, 0.6 * k), h: max(5, 1.15 * k), d: max(1, 0.3 * k), t: max(1, 0.13 * k) }),
  ({ m, h, d, t }) => {
    if (h < 2 * t + 3) return null;
    const step = 2 * (t + 1),
      w = m * step + t;
    return {
      ...plate(w, d, h, (x, z) => {
        let best = max(t - z, z - h + t);
        for (let i = 0; i <= 2 * m; i++) {
          const c = i * (t + 1) + t / 2,
            across = t / 2 - abs(x - c);
          best = max(best, min(across, i === 0 ? 9 : i % 2 ? z - t - 1 : h - t - 1 - z));
        }
        return best;
      }),
      lo: [0, -d / 2, 0],
    };
  },
);
add(
  'adversarial',
  'thin-bridge',
  'Thin bridge',
  'long bridge,narrow bridge,catwalk,plank bridge',
  (k) => ({ w: 3 * k, h: max(3, 0.8 * k), b: max(1, 0.55 * k), a: max(1, 0.55 * k) }),
  ({ w, h, b, a }) => {
    if (w < 2 * b + 3) return null;
    const y = odd(a) ? 0 : 0.5;
    return solid(w, a, h, (x, v, z) =>
      max(min(abs(x) - w / 2 + b, h - 1 - z), min(0.5 - abs(v - y), z - h + 1)),
    );
  },
);

/* More */
add(
  'more',
  'tree',
  'Tree',
  'fir,christmas tree,pine,spruce,xmas tree,conifer,plant,forest,bonsai',
  (k) => ({
    w: k,
    q: max(2, 0.36 * k),
    m: [
      [3, 0],
      [2, 0.02],
    ],
    t: max(1, 0.2 * k),
    s: max(1, 0.2 * k),
  }),
  ({ w, q, m, t, s }) => {
    if (odd(w) !== odd(t) || w < 2 * m - 1) return null;
    const h = s + m * q;
    return lathe(w, w, h, (z) => {
      if (z < s) return (t / w) * 1.02;
      const i = min(m - 1, Math.floor((z - s) / q)),
        base = 1 - (i * (1 - 1.6 / w)) / m,
        u = (z - s - i * q - 0.5) / max(1, q - 1);
      return max((t / w) * 1.02, base * (1 - u * 0.62) * 1.02);
    });
  },
);
const fan = (w, h, spikes, inner, turn = 0) => {
  const points = [];
  for (let i = 0; i < 2 * spikes; i++) {
    const a = PI / 2 + turn + (i * PI) / spikes,
      r = i % 2 ? inner : 1;
    points.push([r * cos(a), r * sin(a)]);
  }
  const xs = points.map((p) => p[0]),
    zs = points.map((p) => p[1]),
    x0 = min(...xs),
    x1 = max(...xs),
    z0 = min(...zs),
    z1 = max(...zs);
  return polygon(
    points.map(([x, z]) => [((x - x0) / (x1 - x0) - 0.5) * w, ((z - z0) / (z1 - z0)) * h]),
  );
};
add(
  'more',
  'star',
  'Star',
  'pentagram,five pointed star,christmas star',
  (k) => ({ w: k, h: 0.95 * k, d: max(1, 0.22 * k) }),
  ({ w, h, d }) => {
    const f = fan(w + 0.6, h + 0.6, 5, 0.47);
    // With fewer than five layers the slopes would only be a bump in the middle.
    if (d < 5) return plate(w, d, h, (x, z) => f(x, z + 0.3) + 0.12);
    const maxs = max(1, 0.28 * w);
    return solid(w, d, h, (x, y, z) => {
      const s = f(x, z + 0.3) + 0.12;
      if (s <= 0) return s;
      const half = max(0.55, (d / 2) * min(1, (s / maxs) ** 0.72));
      return min(s, half - abs(y));
    });
  },
);
add(
  'more',
  'arrow',
  'Arrow',
  'pointer,up,direction,cursor',
  (k) => ({ w: k, h: 1.25 * k, s: max(1, 0.36 * k), a: 0.55 * k, d: max(1, 0.24 * k) }),
  ({ w, h, s, a, d }) => {
    if (odd(w) !== odd(s) || w < s + 2 || h < a + 1) return null;
    return plate(w, d, h, (x, z) => {
      const u = h - z;
      return u > a ? s / 2 - abs(x) : min((w / 2) * ((u + 0.5) / a) - abs(x), a - u + 0.5);
    });
  },
);
add(
  'more',
  'house',
  'House',
  'home,cottage,hut,cabin,building,garage,roof',
  (k) => ({ w: k, d: 0.8 * k, h: max(2, 0.62 * k) }),
  ({ w, d, h }) => {
    const top = Math.ceil((w + 2) / 2),
      door = odd(w) ? 1 : 2,
      high = min(h - 1, max(1, round(0.62 * h))),
      cx = round(w * 0.25) + (odd(w) ? 0 : 0.5);
    return solid(w + 2, d, h + top, (x, y, z) => {
      const roof = min(w / 2 + 1 - Math.floor(z - h) - abs(x), z - h),
        walls = min(w / 2 - abs(x), h - z),
        gap = w >= 3 && d >= 2 ? min(door / 2 - abs(x), high - z, -d / 2 + 1 - y) : -1,
        chimney =
          w >= 5 ? min(0.5 - abs(x - cx), 0.5 - abs(y - d / 2 + 1.5), z - h, h + top - z) : -1;
      return max(min(max(walls, roof), -gap), chimney);
    });
  },
);
add(
  'more',
  'rocket',
  'Rocket',
  'spaceship,space ship,missile,spacecraft,shuttle,rocketship',
  (k) => ({
    w: max(3, 0.62 * k),
    b: 1.1 * k,
    c: max(2, 0.72 * k),
    f: max(1, 0.3 * k),
    e: max(2, 0.55 * k),
  }),
  ({ w, b, c, f, e }) => {
    const h = b + c,
      wide = w + 2 * f,
      t = odd(w) ? 0.5 : 1;
    if (e >= b) return null;
    return solid(wide, wide, h, (x, y, z) => {
      const r = hypot(x, y),
        body =
          z < b
            ? w / 2 - r + 0.05
            : max((w / 2) * sqrt(max(0, 1 - ((z - b) / c) ** 1.6)), t * 1.01) - r,
        out = max(abs(x), abs(y)),
        fin = min(t - min(abs(x), abs(y)), w / 2 + f * min(1, (e - z + 0.5) / max(1, e - 1)) - out);
      return max(body, z < e ? fin : -1);
    });
  },
);
add(
  'more',
  'dog',
  'Dog',
  'puppy,hound,doggy,wolf,animal,pet',
  (k) => ({
    l: k,
    w: max(2, 0.42 * k),
    h: max(1, 0.4 * k),
    g: max(1, 0.34 * k),
    a: max(2, 0.4 * k),
    t: max(1, 0.16 * k),
  }),
  ({ l, w, h, g, a, t }) => {
    if (w < 2 * t + 1 && w !== 2) return null;
    const nose = max(1, round(0.5 * a)),
      ear = max(1, round(0.3 * a)),
      wide = l + nose,
      up = g + h + a - max(0, round(0.35 * a)),
      tail = max(1, round(0.75 * h)),
      high = up + ear,
      leg = min(t, max(1, Math.floor(w / 2 - 0.5)));
    return {
      size: [wide, w, high],
      lo: [0, -w / 2, 0],
      depth: any(
        box(0, l, -w / 2, w / 2, g, g + h),
        (x, y, z) =>
          min(
            max(min(x, t - x), min(x - l + t, l - x)),
            max(min(y + w / 2, -w / 2 + leg - y), min(y - w / 2 + leg, w / 2 - y)),
            g - z,
          ),
        box(l - a, l, -w / 2, w / 2, g + h, up),
        box(
          l,
          wide,
          -max(0.5, w / 2 - (w > 2 ? 1 : 0)),
          max(0.5, w / 2 - (w > 2 ? 1 : 0)),
          g + h,
          up - max(1, round(0.4 * (up - g - h))),
        ),
        (x, y, z) =>
          min(
            x - l + a,
            l - a + max(1, t) - x,
            abs(y) - w / 2 + max(1, leg),
            w / 2 - abs(y),
            z - up,
            high - z,
          ),
        (x, y, z) =>
          min(x, t - x, (odd(w) ? 0.5 : w === 2 ? 1 : 1) - abs(y), z - g - h, g + h + tail - z),
      ),
    };
  },
);
add(
  'more',
  'cat',
  'Cat',
  'kitten,kitty,pussycat,tiger,lion',
  (k) => ({ w: max(3, 0.8 * k), d: max(1, 0.5 * k), b: max(2, 0.75 * k), c: max(2, 0.6 * k) }),
  ({ w, d, b, c }) => {
    const ear = max(1, round(0.28 * w)),
      tail = max(1, round(0.24 * w)),
      h = b + c + ear,
      wide = w + 1 + tail,
      deep = max(1, d - (d > 2 ? 1 : 0));
    return {
      size: [wide, d, h],
      lo: [-w / 2, -d / 2, 0],
      depth: any(
        // Sitting body, a little narrower than the head at the top.
        (x, y, z) => min(w / 2 - (z > b * 0.55 && w > 3 ? 1 : 0) - abs(x), b - z, d / 2 - abs(y)),
        (x, y, z) => min(w / 2 - abs(x), z - b, b + c - z, y + d / 2, -d / 2 + deep - y),
        (x, y, z) =>
          min(
            w / 2 - abs(x),
            abs(x) - w / 2 + ear - (z - b - c) + 0.5,
            z - b - c,
            y + d / 2,
            -d / 2 + deep - y,
          ),
        (x, y, z) =>
          min(
            x - w / 2 + 0.5,
            wide - w / 2 - x,
            1.01 * tail - z,
            y,
            d / 2 - y + 0.5 * (d < 2 ? 1 : 0),
          ),
        (x, y, z) =>
          min(x - w / 2 - 1, wide - w / 2 - x, b * 0.9 + 1 - z, y + (d < 2 ? 0.5 : 0), d / 2 - y),
      ),
    };
  },
);
add(
  'more',
  'duck',
  'Duck',
  'rubber duck,duckling,bird,goose,swan,chicken,quack',
  (k) => ({ l: k, w: max(2, 0.62 * k), h: max(2, 0.48 * k), a: max(2, 0.5 * k) }),
  ({ l, w, h, a }) => {
    if (odd(a) !== odd(w)) return null;
    const beak = max(1, round(0.4 * a)),
      top = h + a - (a > 3 ? 1 : 0),
      cx = l - a / 2;
    return {
      size: [l + beak, w, top],
      lo: [0, -w / 2, 0],
      depth: any(
        // The lower half is flat enough to sit on.
        (x, y, z) => ball(l / 2, 0, h * 0.45, l / 2 + 0.2, w / 2 + 0.2, h * 0.58)(x, y, z),
        (x, y, z) =>
          min(
            x,
            max(1, 0.18 * l) - x,
            (odd(w) ? 0.5 : 1) * max(1, round(w / 5)) - abs(y),
            z - h * 0.4,
            h + max(0, round(h * 0.15)) - z,
          ),
        ball(cx, 0, top - a / 2, a / 2 + 0.1),
        (x, y, z) =>
          min(
            x - cx,
            l + beak - x,
            a / 2 - (a > 2 ? 1 : 0) - abs(y) + (a === 3 ? 0 : 0),
            z - top + a * 0.62,
            top - a * 0.62 + max(1, round(a * 0.3)) - z,
          ),
      ),
    };
  },
);
add(
  'more',
  'car',
  'Car',
  'auto,automobile,vehicle,taxi,race car',
  (k) => ({
    l: 1.25 * k,
    w: max(3, 0.62 * k),
    h: max(1, 0.26 * k),
    c: max(1, 0.26 * k),
    r: max(1, 0.28 * k),
  }),
  ({ l, w, h, c, r }) => {
    const lift = max(1, round(r / 2)),
      wheel = max(2, r),
      in_ = max(1, round(0.12 * l)),
      from = round(l * 0.2),
      to = round(l * 0.72);
    if (2 * (wheel + in_) + 1 > l) return null;
    return {
      size: [l, w, lift + h + c],
      lo: [0, -w / 2, 0],
      depth: any(
        box(0, l, -w / 2 + (w > 4 ? 1 : 0), w / 2 - (w > 4 ? 1 : 0), lift, lift + h),
        (x, y, z) => {
          const u = (z - lift - h) / c;
          return min(
            x - from - u * 0.4,
            to - x - u * (l > 10 ? 1.6 : 0.6),
            w / 2 - (w > 4 ? 1 : 0) - abs(y),
            z - lift - h,
          );
        },
        (x, y, z) => {
          const u = min(abs(x - in_ - wheel / 2), abs(x - l + in_ + wheel / 2));
          return min(
            wheel < 3 ? min(wheel / 2 - u, max(1, r) - z) : wheel / 2 - hypot(u, z - wheel / 2),
            abs(y) - w / 2 + max(1, round(w * 0.2)),
            w / 2 - abs(y),
          );
        },
      ),
    };
  },
);
add(
  'more',
  'boat',
  'Boat',
  'ship,sailboat,sailing boat,yacht,sail,vessel',
  (k) => ({
    l: k,
    w: max(2, 0.4 * k),
    h: max(1, 0.24 * k),
    m: max(3, 0.95 * k),
    t: max(1, 0.12 * k),
  }),
  ({ l, w, h, m, t }) => {
    const y0 = odd(w) ? 0 : odd(t) ? 0.5 : 0,
      mast = round(l * 0.42),
      foot = 1;
    return {
      size: [l, w, h + m],
      lo: [0, -w / 2, 0],
      depth: any(
        (x, y, z) => {
          const cut = (h - z) * 0.9,
            bow = max(0, x - l * 0.62) / (l * 0.38);
          return min(
            x - cut + 0.4,
            l - cut - x + 0.4,
            (w / 2) * sqrt(max(0, 1 - bow ** 2.2)) + 0.3 - abs(y),
            h - z,
          );
        },
        box(mast, mast + t, y0 - t / 2, y0 + t / 2, h - 0.5, h + m),
        (x, y, z) => {
          const u = (z - h - foot) / (m - foot);
          return min(
            x - mast,
            mast + t + (l - mast - t - 0.2) * (1 - u) - x,
            t / 2 - abs(y - y0),
            z - h - foot,
          );
        },
      ),
    };
  },
);
add(
  'more',
  'plane',
  'Plane',
  'airplane,aeroplane,aircraft,jet,glider,flight',
  (k) => ({
    l: 1.1 * k,
    w: 1.1 * k,
    r: max(1, 0.18 * k),
    c: max(1, 0.24 * k),
    f: max(1, 0.26 * k),
  }),
  ({ l, w, r, c, f }) => {
    if (odd(w) !== odd(r) || w < r + 4) return null;
    const mid = round(l * 0.56),
      tail = max(3, round(w * 0.42)) + ((round(w * 0.42) + w) % 2),
      low = r > 2 ? 1 : 0;
    return {
      size: [l, w, r + f],
      lo: [0, -w / 2, 0],
      depth: any(
        (x, y, z) =>
          min(
            x,
            l - x - (r > 1 && l - x < 1.5 && abs(z - r / 2) > r / 2 - 0.6 ? 9 : 0),
            r / 2 - abs(y),
            r - z,
          ),
        (x, y, z) => {
          const back = max(0, abs(y) - r / 2) * 0.35;
          return min(
            x - mid + c / 2 + back,
            mid + c / 2 - x - back * 0.4 + 0.4,
            w / 2 - abs(y),
            z - low,
            low + max(1, round(r * 0.4)) - z,
          );
        },
        (x, y, z) => min(x, max(1, round(c * 0.7)) - x, tail / 2 - abs(y), z - r + 1, r - z),
        (x, y, z) =>
          min(
            x,
            max(1, c * 0.8) + (r + f - z) * 0.5 - x - 0.3,
            (odd(r) ? 0.5 : 1) - abs(y),
            z - r,
            r + f - z,
          ),
      ),
    };
  },
);
add(
  'more',
  'table',
  'Table',
  'desk,bench,dining table,coffee table',
  (k) => ({ w: 1.35 * k, d: 0.9 * k, h: 0.75 * k, t: max(1, 0.13 * k) }),
  ({ w, d, h, t }) => {
    if (w < 2 * t + 1 || d < 2 * t + 1) return null;
    return solid(w, d, h + t, (x, y, z) =>
      z > h
        ? min(w / 2 - abs(x), d / 2 - abs(y), z - h)
        : max(min(t / 2 - abs(abs(x) - (w - t) / 2), t / 2 - abs(abs(y) - (d - t) / 2)), z - h),
    );
  },
);
add(
  'more',
  'ladder',
  'Ladder',
  'rungs,step ladder,stepladder',
  (k) => ({
    m: max(2, 0.62 * k),
    g: max(1, 0.24 * k),
    w: max(3, 0.62 * k),
    t: max(1, 0.14 * k),
    d: max(1, 0.16 * k),
  }),
  ({ m, g, w, t, d }) => {
    if (w < 2 * t + 1) return null;
    const h = m * (g + t) + g;
    return plate(w, d, h, (x, z) => {
      const v = z % (g + t);
      return max(t / 2 - abs(abs(x) - (w - t) / 2), min(v - g, w / 2 - abs(x)));
    });
  },
);
add(
  'more',
  'pyramid',
  'Pyramid',
  'egypt,ziggurat,tetrahedron,triangle',
  (k) => ({ w: 1.25 * k, d: 1.25 * k, h: 0.66 * k }),
  ({ w, d, h }) => {
    const most = Math.ceil(min(w, d) / 2);
    if (h > most * 1.5 || h < 2) return null;
    return solid(w, d, h, (x, y, z) => {
      const cut = (Math.floor(z) * (min(w, d) - (odd(min(w, d)) ? 1 : 2))) / 2 / max(1, h - 1);
      return min(w / 2 - round(cut) - abs(x), d / 2 - round(cut) - abs(y));
    });
  },
);
add(
  'more',
  'cone',
  'Cone',
  'traffic cone,funnel,ice cream cone,party hat,hat',
  (k) => ({ w: k, h: 1.15 * k, full: FULL }),
  ({ w, h, full }) =>
    lathe(w, w, h, (z) => max((odd(w) ? 1 : 1.45) / w, (1 - (z - 0.5) / h) * full)),
);
add(
  'more',
  'ring',
  'Ring',
  'hoop,circle outline,wedding ring,band,loop,wheel,bracelet,earring,earrings,bangle',
  (k) => ({ w: k, t: max(1, 0.16 * k), d: max(1, 0.26 * k) }),
  ({ w, t, d }) => {
    if (w < 2 * t + 2) return null;
    const r = (w - t) / 2;
    return plate(w, d, w, (x, z) => grip(t, x, z - w / 2) - abs(hypot(x, z - w / 2) - r));
  },
);
add(
  'more',
  'cross',
  'Cross',
  'plus,plus sign,add,medical cross,first aid',
  (k) => ({ w: k, t: max(1, 0.32 * k), d: max(1, 0.28 * k) }),
  ({ w, t, d }) => {
    if (odd(w) !== odd(t) || w < t + 2) return null;
    return plate(w, d, w, (x, z) => max(t / 2 - abs(x), t / 2 - abs(z - w / 2)));
  },
);
add(
  'more',
  'smiley',
  'Smiley',
  'smile,happy face,face,emoji,smiling face,happy,emoticon',
  (k) => ({ w: max(5, k), d: max(1, 0.17 * k), full: FULL }),
  ({ w, d, full }) => {
    const c = w / 2,
      e = max(1, round(0.13 * w)),
      ex = max(e / 2 + 0.5, round(0.19 * w + (odd(w) ? 0 : 0.5)) - (odd(w) ? 0 : 0.5)),
      ez = c + max(1, 0.15 * w),
      r = w * 0.3;
    return plate(w, d, w, (x, z) => {
      const disc = c * full - hypot(x, z - c),
        eye = min(e / 2 - abs(abs(x) - ex), max(1, 1.4 * e) / 2 - abs(z - ez)),
        l = hypot(x, z - c),
        mouth = min(max(0.5, 0.055 * w) - abs(l - r), c - 0.12 * w - z);
      return min(disc, -eye, -mouth);
    });
  },
);
add(
  'more',
  'robot',
  'Robot',
  'android,bot,microbot,machine,baymax,big hero 6,big hero six,big hero',
  (k) => ({
    b: max(2, 0.42 * k),
    h: max(2, 0.42 * k),
    d: max(1, 0.26 * k),
    a: max(1, 0.13 * k),
    g: max(1, 0.3 * k),
    c: max(2, 0.3 * k),
  }),
  ({ b, h, d, a, g, c }) => {
    const w = b + 2 * a + (b > 3 ? 2 : 0),
      gap = b > 3 ? 1 : 0,
      e = b - (b > 3 ? 2 : 0),
      high = g + h + 1 + c + 1;
    return solid(w, d, high, (x, y, z) => {
      const ax = abs(x),
        deep = d / 2 - abs(y);
      if (z < g) return min(deep, b / 2 - ax, ax - (odd(b) ? 0.5 : 1) * (b > 4 ? 1 : 1));
      if (z < g + h)
        return max(
          min(deep, b / 2 - ax),
          min(deep, w / 2 - ax, ax - w / 2 + a, z - g + 0.5),
          gap && z > g + h - 1 ? w / 2 - ax : -1,
        );
      if (z < g + h + 1) return min(deep, (odd(b) ? 0.5 : 1) - ax);
      if (z < g + h + 1 + c) return min(deep, e / 2 + (e < 3 ? 0.5 : 0) - ax);
      return min(0.5 - abs(y - (odd(d) ? 0 : 0.5)), (odd(b) ? 0.5 : 1) - ax);
    });
  },
);
add(
  'more',
  'person',
  'Person',
  'man,woman,human,stick man,stickman,boy,girl,people,body',
  (k) => ({
    a: max(2, 0.3 * k),
    b: max(2, 0.4 * k),
    g: max(2, 0.42 * k),
    t: max(1, 0.12 * k),
    d: max(1, 0.16 * k),
  }),
  ({ a, b, g, t, d }) => {
    const s = odd(a) ? 1 : 2,
      trunk = max(s, 2 * t + s - 2 + (a > 3 ? 2 : 0)),
      reach = max(2, round(0.62 * b)),
      w = trunk + 2 * reach,
      neck = a > 4 ? 1 : 0,
      h = g + b + neck + a;
    return plate(w, d, h, (x, z) => {
      const ax = abs(x),
        head = a < 4 ? min(a / 2 - ax, z - g - b - neck) : a / 2 - hypot(x, z - h + a / 2),
        body = min(trunk / 2 - ax, z - g + 0.5, g + b + neck + 0.5 - z),
        slope = (g + b - z) * 0.85,
        arm = min(
          max(t, 1.7) / 2 - abs(ax - trunk / 2 - slope + 0.3),
          g + b - z,
          z - g - b * 0.15,
          w / 2 - ax,
        ),
        leg = min(
          t / 2 + 0.15 - abs(ax - s / 2 - t / 2 - (g - z) * 0.32 + (s > 1 ? 0.6 : 0.2)),
          g - z + 0.5,
        );
      return max(head, body, arm, leg);
    });
  },
);
add(
  'more',
  'butterfly',
  'Butterfly',
  'moth,wings,insect',
  (k) => ({ w: 1.18 * k, h: 0.92 * k, d: k < 15 ? 1 : 0.2 * k }),
  ({ w, h, d }) => {
    const b = odd(w) ? 0.5 : 1,
      wing2d = (x, z) => {
        const u = abs(x) / (w / 2),
          v = z / h,
          // Distinct upper forewing (tilted outward/up) and smaller lower hindwing with a clear waist notch.
          ux = u - 0.56,
          uz = v - 0.68,
          upper = 0.44 - hypot((ux * 0.92 + uz * 0.38) / 1.02, (-ux * 0.38 + uz * 0.92) / 0.62),
          lower = 0.34 - hypot((u - 0.4) / 0.92, (v - 0.25) / 0.74);
        return max(upper * w * 0.44, lower * w * 0.44);
      };
    if (d <= 2)
      return plate(w, d, h, (x, z) =>
        max(wing2d(x, z), min(b - abs(x), z - h * 0.14, h * 0.86 - z)),
      );
    const wt = max(1, round(0.18 * d)),
      sweep = min(2.6, (d - wt) * 0.6);
    return solid(w, d, h, (x, y, z) => {
      const u = abs(x) / (w / 2),
        wy = -sweep / 2 + sweep * u,
        wing = min(wing2d(x, z), grip(wt, sweep, w / 2) - abs(y - wy)),
        br = max(b, 0.055 * w),
        body = min(br - hypot(x, y + sweep / 2), z - h * 0.12, h * 0.88 - z);
      return max(wing, body);
    });
  },
);
add(
  'more',
  'fish',
  'Fish',
  'goldfish,shark,nemo,salmon,tuna',
  (k) => ({ l: 1.1 * k, h: 0.66 * k, d: max(1, 0.32 * k), t: max(2, 0.34 * k) }),
  ({ l, h, d, t }) => {
    const r = l - t;
    return {
      size: [l, d, h],
      lo: [0, -d / 2, 0],
      depth: any(
        ball(t + r / 2 - 0.3, 0, h / 2, r / 2 + 0.35, d / 2 + 0.25, h / 2 + 0.1),
        (x, y, z) =>
          min(
            x,
            t + 1 - x,
            max(0.8, h * 0.12 + (h * 0.42 * max(0, t + 0.7 - x)) / t) - abs(z - h / 2),
            (odd(d) ? 0.5 : 1) - abs(y),
          ),
      ),
    };
  },
);
add(
  'more',
  'mushroom',
  'Mushroom',
  'toadstool,champignon,fungus,toad',
  (k) => ({ w: k, c: max(2, 0.5 * k), s: max(1, 0.45 * k), t: max(1, 0.36 * k) }),
  ({ w, c, s, t }) => {
    if (odd(w) !== odd(t) || w < t + 2) return null;
    return lathe(w, w, s + c, (z) =>
      z < s ? (t / w) * 1.05 : sqrt(max(0, 1 - ((z - s - 0.3) / (c + 0.25)) ** 2)) * 1.02,
    );
  },
);
add(
  'more',
  'crown',
  'Crown',
  'king,queen,tiara,royal,princess',
  (k) => ({ w: k, h: max(1, 0.3 * k), c: max(1, 0.28 * k), t: max(1, 0.1 * k) }),
  ({ w, h, c, t }) => {
    const r = (w - t) / 2,
      m = w < 6 ? 4 : w < 11 ? 6 : 8;
    return solid(w, w, h + c, (x, y, z) => {
      const wall = grip(t, x, y) - abs(hypot(x, y) - r),
        a = (((atan2(y, x) / (2 * PI)) * m + 10.25) % 1) - 0.5,
        half = 0.5 * (1 - (z - h) / c) + 0.12;
      return z < h ? wall : min(wall, half - abs(a));
    });
  },
);
add(
  'more',
  'snake',
  'Snake',
  'serpent,python,worm,cobra,eel',
  (k) => ({ m: max(2, 0.42 * k), a: max(3, 0.5 * k), t: max(1, 0.15 * k), u: max(2, 0.36 * k) }),
  ({ m, a, t, u }) => {
    const step = t + max(1, t),
      l = m * step + t;
    return {
      size: [l + max(1, t), a, u + t],
      lo: [0, -a / 2, 0],
      depth: (x, y, z) => {
        const i = Math.floor(x / step),
          v = x - i * step,
          side = i % 2 ? 1 : -1;
        let best = min(
          z < t ? t - z : -1,
          v < t
            ? min(v, t - v, a / 2 - abs(y))
            : min(t - (side > 0 ? y + a / 2 : a / 2 - y), step - v),
        );
        best = max(best, -1);
        const end = m * step,
          y1 = m % 2 ? -a / 2 : a / 2 - t,
          neck = min(x - end, end + t - x, y - y1, y1 + t - y, u + t - z),
          head = min(x - end, end + t + max(1, t) - x, y - y1, y1 + t - y, z - u, u + t - z);
        return max(x > l ? -1 : best, neck, head);
      },
    };
  },
);
add(
  'more',
  'cactus',
  'Cactus',
  'cacti,desert,saguaro,succulent',
  (k) => ({
    h: 1.3 * k,
    t: max(1, 0.24 * k),
    s: max(1, 0.17 * k),
    g: max(1, 0.12 * k),
    d: max(1, 0.24 * k),
  }),
  ({ h, t, s, g, d }) => {
    const w = t + 2 * (s + g),
      low = round(0.32 * h),
      high = round(0.5 * h),
      cut = t > 2 ? 1 : 0;
    return plate(w, d, h, (x, z) => {
      const ax = abs(x),
        from = x < 0 ? low : high - 1,
        to = x < 0 ? round(0.7 * h) : round(0.86 * h);
      return max(
        min(t / 2 - (z > h - 1 ? cut : 0) - ax, h - z),
        min(w / 2 - ax, z - from, from + s - z),
        min(w / 2 - ax, ax - w / 2 + s, z - from, to - z),
      );
    });
  },
);
add(
  'more',
  'castle',
  'Castle',
  'fort,fortress,palace,sandcastle,sand castle',
  (k) => ({ w: k, d: 0.8 * k, h: max(2, 0.55 * k), t: max(1, 0.3 * k), u: max(1, 0.3 * k) }),
  ({ w, d, h, t, u }) => {
    if (w < 2 * t + 1 || d < 2 * t) return null;
    return solid(w, d, h + u + 1, (x, y, z) => {
      const ax = abs(x),
        ay = abs(y),
        tower = min(ax - w / 2 + t, w / 2 - ax, ay - d / 2 + t, d / 2 - ay),
        notch =
          t >= 3 &&
          z > h + u &&
          (abs(ax - w / 2 + t / 2) < t / 2 - 1 || abs(ay - d / 2 + t / 2) < t / 2 - 1),
        wall = min(w / 2 - ax - (t > 1 ? 0.5 : 0), d / 2 - ay - (t > 1 ? 0.5 : 0), h - z),
        door = min(
          (odd(w) ? 0.5 : 1) * (w > 9 ? 2 : 1) - ax,
          max(1, round(0.6 * h)) - z,
          -d / 2 + 1.6 - y,
        );
      return max(min(tower, notch ? -1 : 1), min(wall, -door));
    });
  },
);
add(
  'more',
  'key',
  'Key',
  'door key,lock,unlock',
  (k) => ({ r: max(3, 0.45 * k), l: 0.85 * k, t: max(1, 0.14 * k), d: max(1, 0.14 * k) }),
  ({ r, l, t, d }) => {
    if (r < 2 * t + 1 || odd(r) !== odd(t)) return null;
    const bit = max(1, round(0.4 * r));
    return {
      size: [r + l, d, r],
      lo: [0, -d / 2, 0],
      flat: 1,
      depth: (x, _, z) => {
        const c = r / 2,
          bow =
            r < 5
              ? min(min(x, r - x, z, r - z), -min(x - t, r - t - x, z - t, r - t - z))
              : grip(t, x - c, z - c) - abs(hypot(x - c, z - c) - (r - t) / 2),
          shaft = min(x - r + 0.5, r + l - x, t / 2 - abs(z - c)),
          one = min(x - r - l + t, r + l - x),
          two = min(x - r - l + 3 * t, r + l - 2 * t - x),
          teeth = min(max(one, two), c - z, z - c + t / 2 + bit);
        return max(bow, shaft, teeth);
      },
    };
  },
);
add(
  'more',
  'umbrella',
  'Umbrella',
  'parasol,rain,brolly',
  (k) => ({ w: k, c: max(2, 0.42 * k), s: max(2, 0.62 * k), t: max(1, 0.1 * k) }),
  ({ w, c, s, t }) => {
    if (odd(w) !== odd(t)) return null;
    const h = c + s,
      hook = max(1, round(0.14 * w));
    return solid(w, w, h, (x, y, z) => {
      const u = (z - s) / c,
        r = hypot(x, y),
        outer = u < 0 ? -1 : (w / 2) * sqrt(max(0, 1 - (u * 0.97) ** 2)) - r + 0.1,
        inner =
          u < 0 ? -1 : (w / 2 - 1.1) * sqrt(max(0, 1 - ((u * c) / max(0.5, c - 1.1)) ** 2)) - r,
        pole = min(t / 2 - max(abs(x), abs(y)), h - 0.5 - z),
        grab = min(
          t / 2 - abs(y),
          x + t / 2,
          t / 2 + hook + t - x,
          max(t - z, min(x - t / 2 - hook, 2 * t - z)),
        );
      return max(min(outer, -inner), pole, grab);
    });
  },
);
add(
  'more',
  'giraffe',
  'Giraffe',
  'long neck,camel,llama,alpaca',
  (k) => ({
    l: 0.75 * k,
    w: max(2, 0.36 * k),
    h: max(1, 0.28 * k),
    g: max(2, 0.5 * k),
    n: max(2, 0.62 * k),
    t: max(1, 0.13 * k),
  }),
  ({ l, w, h, g, n, t }) => {
    const nose = max(1, round(1.6 * t)),
      top = g + h + n;
    return {
      size: [l + nose, w, top + t + 1],
      lo: [0, -w / 2, 0],
      depth: any(
        box(0, l, -w / 2, w / 2, g, g + h),
        (x, y, z) =>
          min(
            max(min(x, t - x), min(x - l + t, l - x)),
            abs(y) - w / 2 + min(t, w / 2 - 0.4),
            w / 2 - abs(y),
            g - z,
          ),
        (x, y, z) =>
          min(
            x - l + t,
            l - x,
            (odd(w) ? 0.5 : 1) * max(1, t - 1) - abs(y),
            z - g - h + 0.5,
            top + t - z,
          ),
        (x, y, z) =>
          min(
            x - l + t,
            l + nose - x,
            (odd(w) ? 0.5 : 1) * max(1, t - 1) - abs(y),
            z - top,
            top + t - z,
          ),
        (x, y, z) =>
          min(
            x - l + t,
            l - t + 1 - x,
            (odd(w) ? 0.5 : 1) * max(1, t - 1) - abs(y),
            z - top - t + 0.5,
          ),
        (x, y, z) => min(x + 0.01, 1 - x, (odd(w) ? 0.5 : 1) - abs(y), g + h + 1 - z, z - g - h),
      ),
    };
  },
);
add(
  'more',
  'goblet',
  'Goblet',
  'trophy,wine glass,wine,chalice,glass,award,winner',
  (k) => ({
    w: k,
    c: max(2, 0.62 * k),
    s: max(1, 0.4 * k),
    t: max(1, 0.16 * k),
    b: max(3, 0.68 * k),
  }),
  ({ w, c, s, t, b }) => {
    if (odd(w) !== odd(t) || odd(w) !== odd(b)) return null;
    const foot = max(1, round(0.08 * w)),
      h = foot + s + c;
    return solid(w, w, h, (x, y, z) => {
      const r = hypot(x, y);
      if (z < foot) return b / 2 - r + 0.05;
      if (z < foot + s) return t / 2 - r + 0.05;
      const u = (z - foot - s) / c,
        outer = (w / 2) * min(1, sqrt(u * 1.5 + 0.12)) + 0.05,
        inner = u * c < 1 ? 0 : outer - max(1, 0.1 * w);
      return min(outer - r, r - inner);
    });
  },
);

add(
  'more',
  'dinosaur',
  'Dinosaur',
  'dino,t rex,trex,tyrannosaurus,dragon,lizard,godzilla,kangaroo,crocodile',
  (k) => ({ l: k, h: k, w: max(2, 0.36 * k) }),
  ({ l, h, w }) => {
    const legW = w >= 3 ? max(1, round(0.32 * w)) : w,
      legY = w >= 3 ? (w - legW) / 2 : 0,
      armY = w >= 3 ? min(w / 2 - 0.5, max(0.5, 0.28 * w)) : 0,
      armR = max(0.55, 0.045 * h),
      mouthH = h >= 11 ? max(1.15, 0.085 * h) : 0.04 * h,
      tailPt = (t) => [0.42 * l * (1 - t), h * (0.42 - 0.06 * sin(PI * t) + 0.14 * t * t)],
      neck = seg2(0.54 * l, 0.56 * h, 0.63 * l, 0.78 * h, max(0.75, 0.1 * l)),
      arm1 = seg2(0.58 * l, 0.53 * h, 0.75 * l, 0.5 * h, armR),
      arm2 = seg2(0.75 * l, 0.5 * h, 0.76 * l, 0.44 * h, armR);
    return {
      size: [l, w, h],
      lo: [0, -w / 2, 0],
      depth: (x, y, z) => {
        const ay = abs(y),
          // Rounded torso angled forward-upward from hip to chest.
          torso = ball(0.49 * l, 0, 0.47 * h, 0.17 * l, 0.48 * w, 0.18 * h)(x, y, z),
          // Tapered curved tail sweeping left and upward.
          tu = min(1, max(0, (0.42 * l - x) / (0.42 * l))),
          [, tz] = tailPt(tu),
          tr = max(0.55, (0.14 * (1 - tu) + 0.03 * tu) * h),
          ty = max(0.55, (0.42 * (1 - 0.78 * tu)) * w),
          tail =
            x <= 0.45 * l
              ? min(
                  (1 - hypot((z - tz) / tr, ay / ty)) * min(tr, ty),
                  x,
                  0.45 * l - x,
                )
              : -1,
          // Muscular neck rising to the skull.
          nk = min(neck(x, z), max(0.55, 0.32 * w) - ay),
          // Upper skull + slightly rounded snout, plus hinged lower jaw with open roaring mouth.
          snoutW = max(0.55, (x > 0.76 * l ? 0.29 : 0.36) * w),
          brow = x > 0.82 * l ? (x - 0.82 * l) * 0.35 : 0,
          skull = box(0.53 * l, 0.96 * l, -snoutW, snoutW, 0.76 * h, 0.97 * h - brow)(x, y, z),
          hinge = box(0.54 * l, 0.71 * l, -0.32 * w, 0.32 * w, 0.62 * h, 0.78 * h)(x, y, z),
          jawW = max(0.55, 0.27 * w),
          jaw = box(0.56 * l, 0.88 * l, -jawW, jawW, 0.61 * h, 0.76 * h - mouthH)(x, y, z),
          // Two distinct side-by-side legs with thighs, shins, and flat feet on z = 0.
          ly = w >= 3 ? legW / 2 - abs(ay - legY) : w / 2 - ay,
          thigh = min(
            box(0.37 * l, 0.58 * l, -w, w, 0.19 * h, 0.41 * h)(x, y, z),
            ly + (w >= 3 ? 0.15 : 0),
          ),
          shin = min(box(0.41 * l, 0.51 * l, -w, w, 0.05 * h, 0.22 * h)(x, y, z), ly),
          foot = min(box(0.41 * l, 0.63 * l, -w, w, 0, max(1, 0.09 * h))(x, y, z), ly),
          // Twin small arms on the sides of the chest.
          arms = min(max(arm1(x, z), arm2(x, z)), max(0.55, 0.14 * w) - abs(ay - armY));
        return max(torso, tail, nk, skull, hinge, jaw, thigh, shin, foot, arms);
      },
    };
  },
  // The side view alone tells more as long as there are too few modules for a body.
  {
    few: {
      below: 200,
      picture: () =>
        maskOf({
          id: 'dinosaur',
          parts: [
            'p 52,4 92,4 96,22 72,26 72,30 88,30 88,36 66,38 64,58 52,72 34,72 14,60 0,38 26,50 44,42 50,24',
            'l 6 62,46 78,50 78,56',
            'p 36,66 58,62 58,82 50,84 50,94 62,94 62,100 40,100 40,82',
          ],
        }),
    },
  },
);

/* Flat pictures. They have no lengths to choose, so the fit treats them like drawings. */
for (const { id, name, words, parts, turn, sculpt } of pictures)
  list.push({
    id,
    name,
    group: 'pictures',
    words,
    hollow: false,
    ...(turn ? { turn: true } : {}),
    ...(sculpt ? { sculpt: true } : {}),
    picture: () => maskOf({ id, parts }),
  });

module.exports = { list, solid, box, ball, any, FULL };
