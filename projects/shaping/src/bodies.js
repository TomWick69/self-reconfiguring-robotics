/* Bodies with round limbs, for robots with enough modules.
 *
 * Each one is drawn once, in its own units: it is about 100 units long or high, x goes to the right, y to the
 * back and z up from the floor. It is scaled as a whole, so its proportions are the same in every size. Below
 * the number of modules that `from` names, the plain recipe or the picture is clearer.
 *
 * A part is a function that is positive inside and says how deep a point lies, in units. Parts that belong
 * together flow into each other over a few units. m is the size of one module in units, so that no part gets
 * thinner than its cells need to hold together. */
'use strict';
const { min, max, abs, hypot, sqrt, sin, cos, atan2, ceil, floor, round, PI } = Math;

/** An egg around c. turn tips it over in the x-z plane. @param {number[]} c @param {number[]} r */
const egg = ([cx, cy, cz], [rx, ry, rz], turn = 0) => {
  const least = min(rx, ry, rz),
    co = cos(turn),
    si = sin(turn);
  return (x, y, z) => {
    const u = x - cx,
      w = z - cz;
    return (1 - hypot((u * co + w * si) / rx, (y - cy) / ry, (w * co - u * si) / rz)) * least;
  };
};
/** A round limb from a to b that gets thinner or thicker on its way. @param {number[]} a @param {number[]} b */
const limb = ([ax, ay, az], [bx, by, bz], ra, rb = ra) => {
  const dx = bx - ax,
    dy = by - ay,
    dz = bz - az,
    l = dx * dx + dy * dy + dz * dz || 1;
  return (x, y, z) => {
    const u = x - ax,
      v = y - ay,
      w = z - az,
      t = max(0, min(1, (u * dx + v * dy + w * dz) / l));
    return ra + (rb - ra) * t - hypot(u - t * dx, v - t * dy, w - t * dz);
  };
};
/** Several limbs in a row. Every point has its own radius: [x, y, z, r]. @param {number[][]} points */
const chain = (...points) =>
  most(...points.slice(1).map((b, i) => limb(points[i], b, points[i][3], b[3])));
/** Depth inside a closed outline in a plane. */
const outline = (points) => {
  const us = points.map((p) => p[0]),
    vs = points.map((p) => p[1]),
    [u0, u1, v0, v1] = [min(...us), max(...us), min(...vs), max(...vs)];
  return (u, v) => {
    // Far away the box around it is exact enough.
    const out = max(u0 - u, u - u1, v0 - v, v - v1);
    return out > 6 ? -out : within(points, u, v);
  };
};
const within = (points, u, v) => {
  let inside = false,
    near = Infinity;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[j],
      [bx, by] = points[i];
    if (ay > v !== by > v && u < ax + ((bx - ax) * (v - ay)) / (by - ay)) inside = !inside;
    const l = (bx - ax) ** 2 + (by - ay) ** 2 || 1,
      t = max(0, min(1, ((u - ax) * (bx - ax) + (v - ay) * (by - ay)) / l));
    near = min(near, hypot(u - ax - t * (bx - ax), v - ay - t * (by - ay)));
  }
  return inside ? near : -near;
};
/** The parts side by side. */
const most =
  (...parts) =>
  (x, y, z) => {
    let best = -Infinity;
    for (const part of parts) best = max(best, part(x, y, z));
    return best;
  };
/** The parts with soft joints. They flow into each other where their depths differ by less than k. */
const flow =
  (k, ...parts) =>
  (x, y, z) => {
    let best = parts[0](x, y, z);
    for (let i = 1; i < parts.length; i++) {
      const next = parts[i](x, y, z),
        h = max(0, k - abs(best - next));
      best = max(best, next) + (h * h) / (4 * k);
    }
    return best;
  };
/** The same part on both sides of the middle: left and right (y), or in front view (x). */
const twin = (part) => (x, y, z) => part(x, abs(y), z);
const pair = (part) => (x, y, z) => part(abs(x), y, z);

/**
 * make draws a body with k modules along 50 units. odd: an odd number of cells from the front to the back.
 * @type {Record<string, { from: number, make: (k: number, odd: number) => any }>} */
const bodies = {};
/**
 * @param {string} id
 * @param {number} from the least number of modules
 * @param {[number, number, number, number, number]} room from and to in x, half the depth, middle in y, height
 * @param {(m: number, odd: number) => (x: number, y: number, z: number) => number} draw
 */
const body = (id, from, [x0, x1, half, mid, high], draw) =>
  (bodies[id] = {
    from,
    make: (k, odd) => {
      const scale = k / 50,
        m = 1 / scale,
        depth = draw(m, odd),
        w = ceil((x1 - x0) * scale) + 1,
        d = 2 * ceil(half * scale) + 1 + odd,
        h = ceil(high * scale) + 1,
        cx = (x0 + x1) / 2;
      return {
        size: [w, d, h],
        lo: [-w / 2, -d / 2, 0],
        depth: (x, y, z) => depth(cx + x * m, mid + y * m, z * m) * scale,
      };
    },
  });
/** No limb gets thinner than this. A slanted one needs a little more than a straight one. */
const thin = (r, m) => max(r, 0.84 * m);
/** Half the thickness of a sheet that is t units thick, in whole modules around the middle. */
const sheet = (t, m, odd) => {
  const cells = max(1, round(t / m));
  return ((cells % 2 === (odd ? 1 : 0) ? cells : cells + 1) * m) / 2;
};

/* Animals */
body('dog', 160, [-14, 112, 20, 0, 104], (m) => {
  const r = (v) => thin(v, m);
  return most(
    flow(
      7,
      limb([22, 0, 52], [62, 0, 55], 14.5, 17),
      egg([24, 0, 51], [16, 14, 17]),
      egg([65, 0, 52], [16, 15, 19]),
      limb([68, 0, 60], [82, 0, 82], 12, 9.5),
      egg([85, 0, 88], [13, 11.5, 12]),
      limb([90, 0, 85], [106, 0, 82], 8.5, 6.5),
      twin(limb([22, 8, 46], [18, 9, 28], 11, r(7))),
    ),
    twin(chain([18, 9, 28, r(7)], [25, 9, 14, r(5.5)], [23, 9, 0, r(5.5)])),
    twin(chain([67, 9, 46, r(8)], [67, 9, 20, r(6)], [66, 9, 0, r(5.5)])),
    twin(limb([24, 9, 3], [30, 9, 2], r(4.8))),
    twin(limb([67, 9, 3], [74, 9, 2], r(4.8))),
    // Ears that hang, and a tail that stands up.
    twin(chain([80, 8, 97, r(4)], [76, 13.5, 92, r(5)], [75, 14.5, 80, r(4.5)])),
    chain([12, 0, 58, r(5.5)], [0, 0, 68, r(4.5)], [-6, 0, 82, r(3.5)]),
  );
});
body('cat', 300, [-30, 42, 32, 2, 106], (m) => {
  const r = (v) => thin(v, m);
  return most(
    flow(
      6,
      egg([0, 8, 26], [22, 24, 27]),
      egg([0, 0, 44], [16.5, 16, 24]),
      pair(egg([15, 6, 14], [11, 19, 15])),
      egg([0, -5, 76], [20, 17, 16.5]),
      egg([0, -19, 70], [9, 7, 6.5]),
    ),
    pair(limb([8, -10, 40], [8, -15, 0], r(7), r(6))),
    pair(limb([8, -15, 2], [8, -22, 2], r(5))),
    // Pointed ears.
    pair((x, y, z) => {
      const u = (z - 84) / 20;
      return u < 0 || u > 1
        ? -1
        : min(
            (1 - u) * 9 + 0.5 * m - abs(x - 12.5 - 3 * u),
            max(4 - 1.5 * u, 0.55 * m) - abs(y + 5),
          );
    }),
    chain([14, 26, 5, r(5.5)], [32, 20, 5, r(5.5)], [36, 2, 5, r(5)], [28, -14, 5, r(4)]),
  );
});
body('duck', 160, [-10, 104, 26, 0, 88], (m) => {
  const r = (v) => thin(v, m);
  return most(
    flow(
      9,
      egg([38, 0, 22], [38, 25, 25]),
      egg([58, 0, 26], [21, 20, 22]),
      limb([10, 0, 34], [-4, 0, 50], 9, r(3.5)),
      limb([66, 0, 40], [70, 0, 60], 11.5, 10.5),
      egg([73, 0, 70], [16, 14, 15]),
    ),
    // A flat bill, open to the sides.
    (x, y, z) =>
      min(
        1.02 - hypot((x - 86) / 17, y / max(8, 1.02 * m)),
        (max(3.2, 0.52 * m) - abs(z - 66 - max(0, x - 92) * 0.25)) / 8,
      ) * 8,
    twin(egg([34, 21, 32], [21, max(6, 0.9 * m), 11], 0.25)),
  );
});
body('elephant', 300, [-8, 118, 36, 0, 94], (m) => {
  const r = (v) => thin(v, m),
    ear = sheet(3, m, 0);
  return most(
    flow(
      8,
      egg([36, 0, 56], [35, 25, 27]),
      egg([58, 0, 58], [21, 22, 25]),
      egg([82, 0, 70], [17, 16, 19]),
      chain([92, 0, 64, 10], [102, 0, 44, 7.5], [103, 0, 24, r(6)], [110, 0, 13, r(5)]),
    ),
    twin(limb([18, 13, 44], [16, 13, 0], 11.5, 10)),
    twin(limb([60, 13, 44], [60, 13, 0], 11.5, 10)),
    // Big ears that stand off a little.
    twin((x, y, z) => {
      const flap = 1 - hypot((x - 70) / 16, (z - 63) / 20);
      return min(flap * 16, ear - abs(y - 19 - max(0, 80 - x) * 0.62));
    }),
    twin(chain([95, 7, 56, r(3)], [106, 8, 48, r(2.5)], [113, 8, 52, r(2)])),
    chain([3, 0, 62, r(2.5)], [-3, 0, 48, r(2)], [-4, 0, 34, r(2.8)]),
  );
});
body('horse', 200, [-12, 112, 18, 0, 114], (m, odd) => {
  const r = (v) => thin(v, m),
    mane = sheet(4, m, odd);
  return most(
    flow(
      7,
      limb([20, 0, 60], [62, 0, 60], 15, 16),
      egg([20, 0, 61], [17, 14.5, 17]),
      egg([65, 0, 59], [15, 14, 18]),
      chain([68, 0, 66, 13], [80, 0, 88, 10], [86, 0, 100, 8]),
      chain([85, 0, 99, 8.5], [98, 0, 90, 7], [107, 0, 82, r(5.5)]),
      twin(limb([17, 8, 54], [15, 9, 36], 10.5, r(6))),
    ),
    twin(chain([15, 9, 38, r(6)], [10, 9, 22, r(4.8)], [13, 9, 0, r(4.8)])),
    twin(chain([68, 8, 52, r(8)], [68, 8, 26, r(5)], [68, 8, 0, r(4.8)])),
    twin(limb([85, 5, 104], [86, 6, 111], r(3), r(2))),
    // The mane stands on the back of the neck.
    (x, y, z) => min(limb([60, 0, 82], [80, 0, 107], 6, 6)(x, 0, z), mane - abs(y)),
    chain([4, 0, 68, r(5)], [-5, 0, 56, r(5.5)], [-6, 0, 30, r(4)]),
  );
});
body('giraffe', 200, [-6, 92, 15, 0, 156], (m) => {
  const r = (v) => thin(v, m);
  return most(
    flow(
      6,
      limb([16, 0, 62], [46, 0, 68], 12.5, 14),
      egg([16, 0, 62], [13, 12, 14]),
      egg([48, 0, 67], [13, 12.5, 17]),
      chain([52, 0, 74, 10.5], [62, 0, 108, 7.5], [68, 0, 136, r(6)]),
      chain([67, 0, 139, 7.5], [78, 0, 134, 6], [86, 0, 130, r(4.8)]),
    ),
    twin(chain([13, 7, 54, r(7)], [13, 7, 28, r(4.6)], [12, 7, 0, r(4.6)])),
    twin(chain([48, 7, 56, r(7)], [48, 7, 28, r(4.6)], [48, 7, 0, r(4.6)])),
    twin(limb([64, 3.5, 143], [62, 4.5, 153], r(2.2), r(2.6))),
    twin(limb([64, 7, 142], [58, 13, 144], r(3), r(2))),
    chain([4, 0, 66, r(2.6)], [-1, 0, 50, r(2.4)], [-2, 0, 38, r(3.6)]),
  );
});
body('rabbit', 300, [-10, 82, 24, 0, 104], (m) => {
  const r = (v) => thin(v, m);
  return most(
    flow(
      7,
      egg([28, 0, 27], [28, 22, 26]),
      egg([46, 0, 30], [16, 16, 23]),
      egg([62, 0, 54], [17, 14, 15]),
      egg([73, 0, 49], [8, 8.5, 7.5]),
      twin(egg([22, 14, 17], [18, 10, 17])),
    ),
    twin(limb([14, 14, 3], [36, 15, 3], r(6))),
    twin(limb([54, 8, 24], [58, 8, 0], r(6), r(5))),
    twin(limb([58, 8, 2], [65, 8, 2], r(4.5))),
    // Long ears, a little apart.
    twin(chain([56, 6, 66, r(4.5)], [50, 8, 84, r(5.5)], [46, 9, 99, r(3.5)])),
    egg([-2, 0, 24], [8, 8, 8]),
  );
});
body('turtle', 200, [-4, 116, 42, 0, 50], (m) => {
  const r = (v) => thin(v, m);
  return most(
    // The shell is a dome with a rim. Below it the belly is flat.
    (x, y, z) => min(egg([46, 0, 12], [43, 36, 35])(x, y, z), z - 9),
    (x, y, z) => min((1 - hypot((x - 46) / 47, y / 40)) * 40, max(3.4, 0.55 * m) - abs(z - 13)),
    flow(5, limb([84, 0, 18], [98, 0, 27], 9, 8), egg([103, 0, 30], [12, 9.5, 9.5])),
    twin(chain([74, 26, 12, r(8)], [84, 34, 4, r(7)], [88, 36, 2, r(6.5)])),
    twin(chain([20, 26, 12, r(8)], [11, 32, 4, r(7)], [8, 34, 2, r(6.5)])),
    limb([6, 0, 11], [-3, 0, 7], r(4), r(2)),
  );
});
body('whale', 256, [-16, 112, 34, 0, 62], (m) => {
  const r = (v) => thin(v, m),
    fluke = max(3, 0.55 * m);
  return most(
    flow(
      10,
      egg([70, 0, 24], [40, 25, 25]),
      limb([60, 0, 26], [12, 0, 30], 22, 8),
      limb([14, 0, 30], [-4, 0, 42], 8, r(4.5)),
    ),
    // The tail fin lies flat, in two halves that point backwards.
    twin((x, y, z) => {
      const back = -4 - y * 0.45,
        wide = 11 - y * 0.24;
      return y > 32 ? -1 : min((wide - abs(x - back)) * 0.8, fluke - abs(z - 43 - y * 0.12));
    }),
    twin(chain([78, 18, 13, r(6)], [66, 28, 6, r(6)], [56, 33, 3, r(4)])),
    (x, y, z) => min(limb([40, 0, 44], [32, 0, 54], 7, 3)(x, 0, z), max(3, 0.55 * m) - abs(y)),
  );
});
body('penguin', 256, [-38, 38, 26, -2, 104], (m) => {
  const r = (v) => thin(v, m);
  return most(
    flow(
      8,
      egg([0, 0, 40], [25, 21, 38]),
      egg([0, 0, 58], [19, 16, 24]),
      egg([0, -1, 86], [15.5, 15, 15]),
    ),
    limb([0, -13, 84], [0, -26, 81], r(5), r(2.6)),
    // Wings that hang down beside the body.
    pair(chain([17, 0, 68, r(5)], [29, -1, 48, r(5)], [34, -4, 28, r(3.6)])),
    pair((x, y, z) => min((1 - hypot((x - 11) / 10, (y + 14) / 13)) * 10, max(5, 0.9 * m) - z)),
    limb([0, 18, 10], [0, 27, 3], r(6), r(4)),
  );
});
body('fish', 160, [0, 114, 17, 0, 70], (m, odd) => {
  const fin = sheet(3.4, m, odd),
    r = (v) => thin(v, m),
    tail = outline([
      [34, 40],
      [16, 52],
      [2, 66],
      [8, 36],
      [2, 6],
      [16, 20],
      [34, 32],
    ]),
    back = outline([
      [46, 52],
      [52, 69],
      [62, 68],
      [82, 54],
    ]),
    belly = outline([
      [50, 22],
      [48, 6],
      [56, 5],
      [66, 18],
    ]);
  return most(
    flow(
      9,
      egg([72, 0, 36], [38, 15, 23]),
      egg([46, 0, 36], [28, 8.5, 13]),
      egg([90, 0, 35], [22, 12.5, 17]),
    ),
    (x, y, z) => min(max(tail(x, z), back(x, z), belly(x, z)) + 0.3 * m, fin - abs(y)),
    twin(chain([78, 13, 30, r(3.5)], [68, 17, 24, r(4)])),
  );
});
body('snake', 300, [-6, 118, 34, 0, 52], (m) => {
  const r = (v) => max(v, 0.9 * m),
    points = [],
    parts = 26;
  for (let i = 0; i <= parts; i++) {
    const t = i / parts,
      // The bends are widest in the middle, and the tail is thin.
      y = 25 * sin(t * 3.5 * PI + 0.2) * min(1, 3 * t + 0.3) * (t > 0.8 ? (1 - t) / 0.2 : 1),
      thick = r(2.6 + 4.8 * min(1, 2.6 * t));
    points.push([92 * t, y, thick, thick]);
  }
  const trunk = points.slice(1).map((b, i) => limb(points[i], b, points[i][3], b[3]));
  return most(
    ...trunk,
    flow(
      4,
      chain([92, 0, 7.4, r(7.4)], [98, 0, 20, r(7)], [96, 0, 36, r(6.6)]),
      egg([103, 0, 41], [14, 9.5, 7.5]),
    ),
  );
});

/* People and plants */
body('person', 200, [-36, 36, 15, 0, 130], (m) => {
  const r = (v) => thin(v, m);
  return most(
    flow(
      5,
      egg([0, 0, 116], [10.5, 11.5, 13]),
      limb([0, 0, 106], [0, 0, 94], 5.5, 6.5),
      limb([-11, 0, 89], [11, 0, 89], 8.5),
      limb([0, 0, 86], [0, 0, 62], 13.5, 11),
      limb([-5, 0, 56], [5, 0, 56], 10.5),
      pair(limb([14, 0, 90], [24, 0, 68], r(6), r(5))),
    ),
    pair(chain([24, 0, 68, r(5)], [30, -3, 48, r(4.2)], [31, -4, 43, r(4.6)])),
    pair(chain([7, 0, 52, r(8)], [9.5, 0, 28, r(6)], [10.5, 1, 0, r(5)])),
    pair(limb([11, 1, 2], [12, -9, 2], r(4.6))),
  );
});
body('cactus', 200, [-34, 34, 13, 0, 116], (m) => {
  const r = (v) => thin(v, m),
    ribs = (x, y) => 0.5 * cos(8 * atan2(y, x));
  return most(
    (x, y, z) => limb([0, 0, 0], [0, 0, 102], 12.5, 11)(x, y, z) + ribs(x, y),
    flow(3, limb([6, 0, 36], [-22, 0, 38], r(6)), limb([-25, 0, 40], [-26, 0, 72], r(7), r(6.4))),
    flow(3, limb([-6, 0, 52], [22, 0, 54], r(6)), limb([25, 0, 56], [26, 0, 92], r(7), r(6.4))),
  );
});
body('tree', 256, [-33, 33, 33, 0, 110], (m, odd) => {
  // Four tiers of branches that hang down a little, and a trunk of whole cells.
  const trunk = max(5, (odd ? 0.5 : 1) * m * 1.05),
    tiers = [
      [16, 48, 32],
      [36, 66, 26],
      [55, 84, 19.5],
      [73, 108, 13],
    ];
  return (x, y, z) => {
    const r = hypot(x, y);
    let best = min(trunk - max(abs(x), abs(y)) * 0.98, 100 - z);
    if (z < 20) best = max(best, trunk * 1.1 - r);
    const bough = 1 + 0.045 * cos(8 * atan2(y, x));
    for (const [low, high, wide] of tiers) {
      const u = (z - low + 0.12 * r) / (high - low);
      if (u >= 0 && u <= 1) best = max(best, (wide * bough * (1 - u) ** 0.86 - r) * 0.8);
    }
    return best;
  };
});

/* Things that move */
body('car', 200, [-2, 102, 24, 0, 46], (m) => {
  const wheel = max(9.5, 1.45 * m),
    gap = max(2.5, 0.95 * m),
    deep = max(6, 1.05 * m),
    // The side of the car: trunk, rear window, roof, windshield, hood.
    lower = outline([
      [0, 11],
      [0, 24],
      [3, 27],
      [30, 28],
      [70, 27],
      [94, 23],
      [99, 19],
      [100, 9],
      [97, 6.5],
      [3, 6.5],
    ]),
    upper = outline([
      [5, 24],
      [15, 40],
      [20, 44],
      [50, 44],
      [55, 42],
      [72, 24],
    ]);
  return (x, y, z) => {
    const ay = abs(y),
      // Seen from above the ends are round, and the cabin leans in a little.
      wide = 22.5 - 5 * max(0, (abs(x - 50) - 34) / 16) ** 2,
      cabin = 20.5 - max(0, z - 26) * 0.17,
      u = min(abs(x - 20), abs(x - 79)),
      hub = hypot(u, z - wheel),
      shell = max(min(lower(x, z) + 0.2 * m, wide - ay), min(upper(x, z) + 0.2 * m, cabin - ay)),
      arch = min(wheel + gap - hub, ay - 22.5 + deep);
    return max(min(shell, -arch), min(wheel + 0.1 * m - hub, ay - 22.5 + deep, 22.5 - ay));
  };
});
body('boat', 400, [-4, 104, 18, 0, 116], (m, odd) => {
  const sail = sheet(3, m, odd),
    mast = thin(2.4, m),
    big = outline([
      [38, 28],
      [38, 108],
      [2, 32],
    ]),
    jib = outline([
      [47, 30],
      [47, 96],
      [92, 29],
    ]);
  return most(
    (x, y, z) => {
      // A round hull that gets narrow towards the bow, with a sheer that rises at both ends.
      const u = (x - 46) / (x > 46 ? 56 - (24 - z) * 0.75 : 48 - (24 - z) * 0.35),
        rim = 21 + 6 * ((x - 46) / 50) ** 2;
      if (abs(u) >= 1) return -1;
      const wide = 17 * (1 - abs(u) ** (x > 46 ? 1.9 : 3.2)) * sqrt(min(1, (z + 7) / 24));
      return min(wide - abs(y), rim - z, 9);
    },
    limb([42, 0, 14], [42, 0, 113], mast),
    (x, y, z) => min(max(big(x, z), jib(x, z)) + 0.25 * m, sail - abs(y)),
    limb([4, 0, 29], [42, 0, 29], mast),
  );
});
body('plane', 300, [0, 116, 54, 0, 42], (m, odd) => {
  const flat = max(3, 0.52 * m),
    fin = sheet(3, m, odd),
    wing = outline([
      [70, 0],
      [66, 6],
      [38, 53],
      [27, 53],
      [40, 6],
      [40, 0],
    ]),
    small = outline([
      [22, 0],
      [21, 3],
      [8, 21],
      [1, 21],
      [6, 3],
      [6, 0],
    ]),
    rudder = outline([
      [26, 18],
      [8, 40],
      [0, 40],
      [5, 18],
    ]),
    r = (v) => thin(v, m);
  return most(
    flow(
      6,
      limb([20, 0, 14], [96, 0, 12], 8.6, 8.6),
      limb([26, 0, 14], [3, 0, 18], 8.4, r(3.4)),
      egg([98, 0, 11.6], [16, 8.6, 8.4]),
      egg([92, 0, 17], [11, 6, 5.5]),
    ),
    // Wings that point backwards and rise a little towards their tips.
    twin((x, y, z) => min(wing(x, y) + 0.3 * m, flat - abs(z - 9 - 0.09 * y))),
    twin((x, y, z) => min(small(x, y) + 0.3 * m, flat - abs(z - 20))),
    (x, y, z) => min(rudder(x, z) + 0.3 * m, fin - abs(y)),
    twin(limb([50, 22, 5], [66, 22, 5], r(4.6), r(5))),
  );
});
body('rocket', 256, [-34, 34, 34, 0, 124], (m, odd) => {
  const fin = sheet(3.4, m, odd),
    // The body bulges a little and ends in a pointed nose.
    round_ = (z) =>
      z < 8
        ? 9 + 0.3 * z
        : z < 70
          ? 12.6 + 3 * sin(((z - 8) / 62) * PI * 0.5)
          : 15.6 * sqrt(max(0, 1 - ((z - 70) / 53) ** 1.75)),
    blade = outline([
      [8, 50],
      [17, 36],
      [30, 16],
      [33, 0],
      [26, 0],
      [20, 9],
      [8, 13],
    ]);
  return (x, y, z) => {
    const r = hypot(x, y),
      far = max(abs(x), abs(y)),
      near = min(abs(x), abs(y)),
      tip = z < 122 ? max(round_(z), (odd ? 0.55 : 1.05) * m) - r : -1;
    return max(tip, min(blade(far, z) + 0.3 * m, fin - near));
  };
});

/* Buildings */
body('castle', 400, [-52, 52, 44, 0, 104], (m) => {
  const wall = max(8, 1.05 * m),
    // Battlements: as many cells stand as are missing.
    cells = max(1, round(5 / m)),
    battle = max(5, 0.95 * m),
    gone = (v) => floor(abs(v) / m / cells + 0.25) % 2 === 1;
  return (x, y, z) => {
    const ax = abs(x),
      ay = abs(y),
      // Four round towers with pointed roofs.
      r = hypot(ax - 38, ay - 30),
      eaves = 56 + max(4, m),
      tower = z < 56 ? 12.5 - r : z < eaves ? 14.5 - r : 14.5 * (1 - (z - eaves) / 28) - r,
      inner = min(38 - ax, 30 - ay),
      ring = min(inner + wall / 2, wall / 2 - inner),
      along = 38 - ax < 30 - ay ? y : x,
      top = 42 - (gone(along) ? battle : 0),
      gate = min(max(7.5, m) - ax, 24 - z, -y),
      // The keep in the middle, with battlements of its own.
      side = 17 - ax < 14 - ay ? y : x,
      edge = min(17 - ax, 14 - ay),
      high = edge > max(4, m) ? 78 - battle : 78 - (gone(side) ? battle : 0);
    return max(
      tower,
      min(ring, top - z, -gate),
      min(edge, high - z),
      min(inner, max(3, 0.9 * m) - z),
    );
  };
});

module.exports = { bodies };
