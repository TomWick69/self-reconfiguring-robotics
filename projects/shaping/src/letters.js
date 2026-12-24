/* Letters, digits and signs made of strokes that are whole modules wide.
 *
 * Every sign is drawn in a box of w times h modules with strokes of width t. Straight strokes
 * fill whole modules, so they stay crisp at every size. Corners are cut and slanted strokes go in
 * steps that still hang together over faces. */
'use strict';
const { min, max, abs, hypot, round, floor, sqrt } = Math;

/** Rows of a slanted stroke from (x0, 0) to (x1, h): positive between its two sides. */
function slant(x0, z0, x1, z1, t) {
  const slope = (x1 - x0) / (z1 - z0),
    // Wide enough that the cells of neighboring rows share a face.
    half = max(t * sqrt(1 + slope * slope), abs(slope) + 1) / 2;
  return (x, z) =>
    min((half - abs(x - x0 - slope * (z - z0))) / sqrt(1 + slope * slope), z - z0, z1 - z);
}
const bar = (x0, x1, z0, z1) => (x, z) => min(x - x0, x1 - x, z - z0, z1 - z);
/** A box with some corners cut. cut lists the corners: a top left, b top right, c bottom left, d bottom right. */
function slab(x0, x1, z0, z1, r, cut) {
  const inner = bar(x0, x1, z0, z1);
  if (r <= 0 || !cut) return inner;
  return (x, z) => {
    let v = inner(x, z);
    const corner = (cx, cz, sx, sz) => {
      const a = (cx - x) * sx,
        b = (cz - z) * sz;
      if (a > 0 && b > 0) v = min(v, r - hypot(a, b));
    };
    if (cut.includes('a')) corner(x0 + r, z1 - r, 1, -1);
    if (cut.includes('b')) corner(x1 - r, z1 - r, -1, -1);
    if (cut.includes('c')) corner(x0 + r, z0 + r, 1, 1);
    if (cut.includes('d')) corner(x1 - r, z0 + r, -1, 1);
    return v;
  };
}
const any =
  (...parts) =>
  (x, z) => {
    let best = -Infinity;
    for (const part of parts) best = max(best, part(x, z));
    return best;
  };
const less = (part, hole) => (x, z) => min(part(x, z), -hole(x, z));

/**
 * All signs. A sign gets its box and returns its picture. l, r: left and right stem. s: radius of the
 * corners. a, b: lower and upper edge of the middle bar.
 */
function kit(w, h, t) {
  const r = min(w, h) > 2 * t + 2 && t > 1 ? min(t * 1.35, w / 2) : t > 1 ? t * 0.8 : 0,
    a = floor((h - t) / 2),
    b = a + t,
    q = max(0, r - t);
  const ring = (x0, x1, z0, z1, cut) =>
    less(slab(x0, x1, z0, z1, r, cut), slab(x0 + t, x1 - t, z0 + t, z1 - t, q, cut));
  const stem = (x) => bar(x, x + t, 0, h),
    row = (z, x0 = 0, x1 = w) => bar(x0, x1, z, z + t);
  return {
    r,
    q,
    a,
    b,
    ring,
    stem,
    row,
    left: stem(0),
    right: stem(w - t),
    top: row(h - t),
    low: row(0),
    mid: row(a),
  };
}
const signs = {
  A: (w, h, t, k) =>
    any(less(slab(0, w, 0, h, k.r, 'ab'), slab(t, w - t, -1, h - t, k.q, 'ab')), k.mid),
  B: (w, h, t, k) => any(k.ring(0, w, 0, k.b, 'bd'), k.ring(0, w, k.a, h, 'bd')),
  C: (w, h, t, k) =>
    less(k.ring(0, w, 0, h, 'abcd'), bar(w - t - 0.01, w + 1, 1.35 * t, h - 1.35 * t)),
  D: (w, h, t, k) => k.ring(0, w, 0, h, 'bd'),
  E: (w, h, t, k) => any(k.left, k.top, k.low, k.row(k.a, 0, w - max(0, round(t / 2)))),
  F: (w, h, t, k) => any(k.left, k.top, k.row(k.a, 0, w - max(0, round(t / 2)))),
  G: (w, h, t, k) =>
    any(
      less(k.ring(0, w, 0, h, 'abcd'), bar(w - t - 0.01, w + 1, k.b, h - 1.35 * t)),
      k.row(k.b - t, floor(w / 2), w),
    ),
  H: (w, h, t, k) => any(k.left, k.right, k.mid),
  I: (w, h, t, k) => any(k.top, k.low, bar((w - t) / 2, (w + t) / 2, 0, h)),
  J: (w, h, t, k) =>
    any(
      k.right,
      less(
        less(slab(0, w, 0, h, k.r, 'cd'), slab(t, w - t, t, h + 1, k.q, 'cd')),
        bar(-1, w - t, k.a, h + 1),
      ),
    ),
  K: (w, h, t, k) =>
    any(
      k.left,
      slant(t / 2 + 0.5, h / 2 - t / 2, w - t / 2, h, t),
      slant(w - t / 2, 0, t / 2 + 0.5, h / 2 + t / 2, t),
    ),
  L: (w, h, t, k) => any(k.left, k.low),
  M: (w, h, t, k) =>
    any(
      k.left,
      k.right,
      slant(w / 2, h * 0.35, t / 2, h, t),
      slant(w / 2, h * 0.35, w - t / 2, h, t),
    ),
  N: (w, h, t, k) => any(k.left, k.right, slant(w - t / 2 - 0.5, 0, t / 2 + 0.5, h, t)),
  O: (w, h, t, k) => k.ring(0, w, 0, h, 'abcd'),
  P: (w, h, t, k) => any(k.left, k.ring(0, w, k.a, h, 'bd')),
  Q: (w, h, t, k) => any(k.ring(0, w, 0, h, 'abcd'), slant(w - t / 2, 0, w / 2, h * 0.36, t)),
  R: (w, h, t, k) => any(k.left, k.ring(0, w, k.a, h, 'bd'), slant(w - t / 2, 0, w / 2, k.b, t)),
  S: (w, h, t, k) =>
    any(
      less(k.ring(0, w, k.a, h, 'abc'), bar(w - t - 0.01, w + 1, k.b, h - 1.35 * t)),
      less(k.ring(0, w, 0, k.b, 'bcd'), bar(-1, t + 0.01, 1.35 * t, k.a)),
    ),
  T: (w, h, t, k) => any(k.top, bar((w - t) / 2, (w + t) / 2, 0, h)),
  U: (w, h, t, k) => less(slab(0, w, 0, h, k.r, 'cd'), slab(t, w - t, t, h + 1, k.q, 'cd')),
  V: (w, h, t) => any(slant(w / 2, 0, t / 2, h, t), slant(w / 2, 0, w - t / 2, h, t)),
  W: (w, h, t, k) =>
    any(
      k.left,
      k.right,
      slant(t / 2, 0, w / 2, h * 0.65, t),
      slant(w - t / 2, 0, w / 2, h * 0.65, t),
    ),
  X: (w, h, t) => any(slant(t / 2, 0, w - t / 2, h, t), slant(w - t / 2, 0, t / 2, h, t)),
  Y: (w, h, t) =>
    any(
      bar((w - t) / 2, (w + t) / 2, 0, h * 0.5),
      slant(w / 2, h * 0.4, t / 2, h, t),
      slant(w / 2, h * 0.4, w - t / 2, h, t),
    ),
  Z: (w, h, t, k) => any(k.top, k.low, slant(t / 2 + 0.5, 0, w - t / 2 - 0.5, h, t)),
  0: (w, h, t, k) => k.ring(0, w, 0, h, 'abcd'),
  1: (w, h, t, k) =>
    any(
      bar((w - t) / 2, (w + t) / 2, 0, h),
      k.low,
      bar((w - t) / 2 - max(1, t / 2), w / 2, h - 2 * t, h - t),
    ),
  2: (w, h, t, k) =>
    any(
      less(k.ring(0, w, k.a, h, 'abd'), bar(-1, t + 0.01, k.a - 1, h - 1.35 * t)),
      less(k.ring(0, w, 0, k.b, 'a'), bar(w - t - 0.01, w + 1, t, k.b + 1)),
    ),
  3: (w, h, t, k) =>
    less(
      any(k.ring(0, w, 0, k.b, 'bd'), k.ring(0, w, k.a, h, 'bd')),
      any(bar(-1, t + 0.01, t, h - t)),
    ),
  4: (w, h, t, k) => any(bar(0, t, k.a, h), k.right, k.mid),
  5: (w, h, t, k) =>
    any(
      less(k.ring(0, w, k.a, h, ''), bar(w - t - 0.01, w + 1, k.a - 1, h - t)),
      less(k.ring(0, w, 0, k.b, 'bd'), bar(-1, t + 0.01, t, k.a)),
    ),
  6: (w, h, t, k) =>
    any(
      k.ring(0, w, 0, k.b, 'bcd'),
      less(k.ring(0, w, 0, h, 'abc'), bar(w - t - 0.01, w + 1, 0, h - t)),
    ),
  7: (w, h, t, k) => any(k.top, slant(w * 0.36, 0, w - t / 2, h, t)),
  8: (w, h, t, k) => any(k.ring(0, w, 0, k.b, 'abcd'), k.ring(0, w, k.a, h, 'abcd')),
  9: (w, h, t, k) =>
    any(k.ring(0, w, k.a, h, 'abc'), less(k.ring(0, w, 0, h, 'bcd'), bar(-1, t + 0.01, t, h + 1))),
  '!': (w, h, t) => any(bar(0, w, 0, t), bar(0, w, min(h - 1, t + 1), h)),
  '?': (w, h, t, k) =>
    any(
      less(k.ring(0, w, k.a, h, 'abd'), bar(-1, t + 0.01, k.a - 1, h - 1.35 * t)),
      bar((w - t) / 2, (w + t) / 2, t + 1, k.b),
      bar((w - t) / 2, (w + t) / 2, 0, t),
    ),
  '+': (w, h, t, k) =>
    any(bar(0, w, k.a, k.b), bar((w - t) / 2, (w + t) / 2, (h - w) / 2, (h + w) / 2)),
  '-': (w, h, t, k) => k.mid,
  '=': (w, h, t, k) => any(k.row(k.a - t), k.row(k.a + t)),
  '.': (w, h, t) => bar(0, w, 0, t),
  ':': (w, h, t, k) => any(bar(0, w, 0, t), bar(0, w, k.a + 1, k.b + 1)),
  '/': (w, h, t) => slant(t / 2, 0, w - t / 2, h, t),
  '#': (w, h, t, k) =>
    any(
      bar(t, 2 * t, 0, h),
      bar(w - 2 * t, w - t, 0, h),
      k.row(floor(h * 0.25)),
      k.row(Math.ceil(h * 0.75) - t),
    ),
};
/** Width of a sign compared with a normal letter. */
const widths = { I: 0.8, 1: 0.9, M: 1.35, W: 1.35, '!': 0, '.': 0, ':': 0, '-': 0.8, J: 0.9 };

/** The characters of a text that can be built, as capitals. dropped counts the others. */
function readable(text) {
  const all = [
      ...String(text ?? '')
        .toUpperCase()
        .normalize('NFD'),
    ].filter((c) => !/\p{M}/u.test(c)),
    good = all.filter((c) => c === ' ' || Object.hasOwn(signs, c)),
    out = [...good.join('').replace(/ +/g, ' ').trim()];
  return Object.assign(out, {
    dropped: all.filter((c) => !/\s/.test(c)).length - good.filter((c) => c !== ' ').length,
  });
}
/** Modules that the smallest version of a text needs, about. */
function least(chars) {
  const solid = design(chars.join('')).make({ h: 5, w: 3, t: 1, d: 1 });
  let sum = 0;
  for (let z = 0; z < solid.size[2]; z++)
    for (let x = 0; x < solid.size[0]; x++)
      if (solid.depth(x + 0.5 - solid.size[0] / 2, 0, z + 0.5) > -1e-9) sum++;
  return sum;
}

/** How people call it: 'Letter R', 'Number 7', 'Sign +' or the text in quotes. */
const nameOf = (text) =>
  text.length > 1
    ? '"' + text.toUpperCase() + '"'
    : (/\d/.test(text) ? 'Number ' : /[a-z]/i.test(text) ? 'Letter ' : 'Sign ') +
      text.toUpperCase();
/** A design in the sense of presets.js for one or several signs. */
function design(text) {
  const all = [...text.toUpperCase()].filter((c, i, a) => c !== ' ' || (i && i < a.length - 1)),
    many = all.length > 1;
  return {
    name: nameOf(all.join('')),
    ideal: (k) => ({
      h: max(5, 1.1 * k),
      w: max(3, 0.74 * k),
      t: max(1, 0.21 * k),
      d: max(1, 0.25 * k),
    }),
    make({ h, w, t, d }) {
      if (h < 2 * t + 2 || w < 2 * t + 1) return null;
      const parts = [],
        gap = max(1, round(0.7 * t)),
        base = many ? 1 : 0;
      let x = 0;
      for (const c of all) {
        if (c === ' ') {
          x += max(2, round(w * 0.5));
          continue;
        }
        const share = widths[c] ?? 1;
        let own = share ? max(2 * t + 1, round(w * share)) : t;
        if ('ITYV1M+'.includes(c) && (own - t) % 2) own++;
        parts.push({ x, own, f: signs[c](own, h, t, kit(own, h, t)) });
        x += own + gap;
      }
      const wide = x - gap;
      return {
        size: [wide, d, h + base],
        flat: 1,
        depth: (px, _, z) => {
          const u = px + wide / 2;
          let best = base ? min(u, wide - u, z, base - z) : -Infinity;
          for (const p of parts)
            if (u > p.x - 1 && u < p.x + p.own + 1)
              best = max(best, min(p.f(u - p.x, z - base), u - p.x, p.x + p.own - u, z));
          return best;
        },
      };
    },
  };
}
module.exports = { design, readable, least, nameOf, signs };
