/* Fine pictures of a wish: drawings, outlines, turned bodies and filled models.
 *
 * A volume is a block of small voxels, much finer than a module. A table of sums tells at once
 * which share of any box is filled, so every size and every place of the grid can be tried
 * quickly. A flat picture is a volume with one layer. */
'use strict';
const { min, max, abs, floor, ceil, round, sqrt } = Math;
/** Usual number of voxels of a solid volume. */
const VOXELS = 216000;

/* Distances */

/**
 * Distance from every voxel to the nearest voxel with the given value, between centers. One pass
 * along x counts steps. The other passes take the lowest of all parabolas over a row
 * (Felzenszwalb and Huttenlocher), so the result is exact.
 */
function distances(data, [w, d, h], value) {
  const FAR = 1e9,
    f = new Float64Array(data.length),
    longest = max(w, d, h),
    row = new Float64Array(longest),
    hull = new Int32Array(longest + 1),
    cut = new Float64Array(longest + 2);
  for (let r = 0; r < data.length; r += w) {
    let gap = FAR;
    for (let x = r; x < r + w; x++) f[x] = gap = data[x] === value ? 0 : gap + 1;
    gap = FAR;
    for (let x = r + w - 1; x >= r; x--) {
      gap = min(f[x], gap + 1);
      f[x] = gap >= FAR ? FAR : gap * gap;
    }
  }
  const sweep = (start, n, step) => {
    let k = -1;
    for (let q = 0, i = start; q < n; q++, i += step) {
      const v = (row[q] = f[i]);
      if (v >= FAR) continue;
      let s = -Infinity;
      while (k >= 0) {
        const p = hull[k];
        s = (v + q * q - row[p] - p * p) / (2 * (q - p));
        if (s > cut[k]) break;
        k--;
      }
      hull[++k] = q;
      cut[k] = k ? s : -Infinity;
    }
    if (k < 0) return;
    cut[k + 1] = Infinity;
    for (let q = 0, i = start, j = 0; q < n; q++, i += step) {
      while (cut[j + 1] < q) j++;
      const p = hull[j];
      f[i] = (q - p) * (q - p) + row[p];
    }
  };
  if (d > 1) for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) sweep(x + w * d * z, d, w);
  if (h > 1) for (let r = 0; r < w * d; r++) sweep(r, h, w * d);
  for (let i = 0; i < f.length; i++) f[i] = sqrt(f[i]);
  return f;
}
/* Volumes */

class Volume {
  /** data holds 1 for every filled voxel, x first, then y, then z. */
  constructor(size, data) {
    this.size = size;
    this.data = data;
    this.flat = size[1] === 1;
  }
  /** Sums over all voxels before each corner. */
  get table() {
    if (this.sums) return this.sums;
    const [w, d, h] = this.size,
      a = w + 1,
      b = a * (d + 1),
      sums = new Float64Array(b * (h + 1));
    for (let z = 0, i = 0; z < h; z++)
      for (let y = 0; y < d; y++) {
        let row = 0;
        for (let x = 0; x < w; x++, i++) {
          row += this.data[i];
          const p = x + 1 + a * (y + 1) + b * (z + 1);
          sums[p] = row + sums[p - a] + sums[p - b] - sums[p - a - b];
        }
      }
    return (this.sums = sums);
  }
  get filled() {
    return this.table[this.table.length - 1];
  }
  /**
   * Filled shares of all cells of a grid. from: corner of the first cell, step: size of a cell, both in
   * voxels. count: cells per axis.
   */
  shares(from, step, count) {
    const { table, size } = this,
      jump = [1, size[0] + 1, (size[0] + 1) * (size[1] + 1)],
      nodes = [0, 1, 2].map((k) => {
        const place = new Int32Array(count[k] + 1),
          part = new Float64Array(count[k] + 1);
        for (let i = 0; i <= count[k]; i++) {
          const v = max(0, min(size[k], from[k] + i * step[k])),
            low = min(size[k] - 1, floor(v));
          place[i] = low * jump[k];
          part[i] = v - low;
        }
        return { place, part };
      }),
      [w, d, h] = count,
      corner = new Float64Array((w + 1) * (d + 1) * (h + 1)),
      out = new Float64Array(w * d * h),
      cell = step[0] * step[1] * step[2];
    for (let z = 0, i = 0; z <= h; z++)
      for (let y = 0; y <= d; y++)
        for (let x = 0; x <= w; x++, i++) {
          const p = nodes[0].place[x] + nodes[1].place[y] + nodes[2].place[z],
            a = nodes[0].part[x],
            b = nodes[1].part[y],
            c = nodes[2].part[z],
            row = (q) => table[q] * (1 - a) + table[q + 1] * a,
            layer = (q) => row(q) * (1 - b) + row(q + jump[1]) * b;
          corner[i] = layer(p) * (1 - c) + layer(p + jump[2]) * c;
        }
    const u = w + 1,
      v = u * (d + 1);
    for (let z = 0, i = 0; z < h; z++)
      for (let y = 0; y < d; y++)
        for (let x = 0; x < w; x++, i++) {
          const p = x + u * y + v * z,
            sum = (q) => corner[q + 1 + u] - corner[q + u] - corner[q + 1] + corner[q];
          out[i] = (sum(p + v) - sum(p)) / cell;
        }
    return out;
  }
  /** Distance of every voxel to the outside, in a block with one empty voxel around the shape. */
  get depths() {
    if (this.near) return this.near;
    const block = this.padded(1);
    return (this.near = distances(block.data, block.size, 0));
  }
  /** The same volume with empty voxels around it. A flat one stays flat. */
  padded(pad) {
    const [w, d, h] = this.size,
      deep = this.flat ? 0 : pad,
      size = [w + 2 * pad, d + 2 * deep, h + 2 * pad],
      data = new Uint8Array(size[0] * size[1] * size[2]);
    for (let z = 0; z < h; z++)
      for (let y = 0; y < d; y++) {
        const from = w * (y + d * z);
        data.set(
          this.data.subarray(from, from + w),
          pad + size[0] * (y + deep + size[1] * (z + pad)),
        );
      }
    return new Volume(size, data);
  }
  /** Cut away empty voxels around the shape. Returns null if nothing is left. */
  cropped() {
    const [w, d, h] = this.size,
      low = [w, d, h],
      high = [-1, -1, -1];
    for (let z = 0, i = 0; z < h; z++)
      for (let y = 0; y < d; y++)
        for (let x = 0; x < w; x++, i++)
          if (this.data[i]) {
            if (x < low[0]) low[0] = x;
            if (y < low[1]) low[1] = y;
            if (z < low[2]) low[2] = z;
            if (x > high[0]) high[0] = x;
            if (y > high[1]) high[1] = y;
            if (z > high[2]) high[2] = z;
          }
    if (high[0] < 0) return null;
    const size = [0, 1, 2].map((k) => high[k] - low[k] + 1),
      data = new Uint8Array(size[0] * size[1] * size[2]);
    for (let z = 0; z < size[2]; z++)
      for (let y = 0; y < size[1]; y++) {
        const from = low[0] + w * (y + low[1] + d * (z + low[2]));
        data.set(this.data.subarray(from, from + size[0]), size[0] * (y + size[1] * z));
      }
    return new Volume(size, data);
  }
  /** The middle line of the shape: voxels that lie at least as deep as all neighbors. */
  get ridge() {
    if (this.middle) return this.middle;
    const [w, d, h] = this.size,
      { depths, flat } = this,
      a = w + 2,
      b = a * (flat ? 1 : d + 2),
      sides = flat ? [1, -1, b, -b] : [1, -1, a, -a, b, -b],
      out = [];
    for (let z = 0, i = 0; z < h; z++)
      for (let y = 0; y < d; y++)
        for (let x = 0; x < w; x++, i++) {
          if (!this.data[i]) continue;
          const p = x + 1 + a * (flat ? 0 : y + 1) + b * (z + 1),
            v = depths[p] + 1e-9;
          let top = true;
          for (const s of sides) if (depths[p + s] > v) top = false;
          if (top) out.push([x, y, z, depths[p] - 0.5]);
        }
    return (this.middle = out);
  }
  /**
   * The same shape with every thin part widened to one module. module is its size in voxels. Thin is
   * what lies far from every place where a module fits. Its middle line grows to the full width.
   */
  widened(module) {
    const { flat, depths, ridge } = this,
      half = module / 2,
      wide = half * 0.96;
    if (ridge.every((p) => p[3] >= wide)) return { volume: this, pad: 0, thin: 0 };
    const pad = ceil(half) + 1,
      block = this.padded(pad),
      { data, size } = block,
      [w, d, h] = this.size,
      a = w + 2,
      b = a * (flat ? 1 : d + 2),
      deep = flat ? 0 : pad,
      place = (x, y, z) => x + pad + size[0] * (y + deep + size[1] * (z + pad)),
      room = new Uint8Array(data.length),
      seeds = new Uint8Array(data.length);
    let any = false,
      thin = 0;
    for (let z = 0, i = 0; z < h; z++)
      for (let y = 0; y < d; y++)
        for (let x = 0; x < w; x++, i++)
          if (this.data[i] && depths[x + 1 + a * (flat ? 0 : y + 1) + b * (z + 1)] - 0.5 >= wide) {
            room[place(x, y, z)] = 1;
            any = true;
          }
    const far = any ? distances(room, size, 1) : null;
    for (const [x, y, z, own] of ridge) {
      const i = place(x, y, z);
      if (own >= wide || (far && far[i] <= module * 0.8)) continue;
      seeds[i] = 1;
      thin++;
    }
    if (!thin) return { volume: this, pad: 0, thin };
    const reach = distances(seeds, size, 1);
    for (let i = 0; i < data.length; i++) if (reach[i] <= half) data[i] = 1;
    return { volume: block, pad, thin };
  }
}

/* Masks: { width, height, data }, row 0 at the top, 1 = part of the shape */

/** A flat volume from a mask. Large masks shrink and tiny ones grow, so that distances stay useful. */
function fromMask(mask, name = 'The drawing') {
  check(mask, name);
  const { width, height } = mask,
    longest = max(width, height),
    shrink = max(1, ceil(longest / 512)),
    w = ceil(width / shrink),
    h = ceil(height / shrink),
    data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let sum = 0,
        all = 0;
      for (let v = y * shrink; v < min(height, (y + 1) * shrink); v++)
        for (let u = x * shrink; u < min(width, (x + 1) * shrink); u++) {
          all++;
          if (mask.data[u + width * v]) sum++;
        }
      if (sum && sum >= all * 0.35) data[x + w * (h - 1 - y)] = 1;
    }
  const cut = new Volume([w, 1, h], data).cropped();
  if (!cut) throw Error(name + ' is empty. Draw something first.');
  return refined(cut);
}
function check(mask, name) {
  if (
    !mask ||
    !Number.isInteger(mask.width) ||
    !Number.isInteger(mask.height) ||
    mask.width < 1 ||
    mask.height < 1 ||
    !mask.data ||
    mask.data.length !== mask.width * mask.height
  )
    throw Error(name + ' is damaged: its size does not fit its pixels.');
}
/** Every voxel becomes a block of smaller ones until the longest side has at least the given length. */
function refined(volume, least = 128, cap = VOXELS) {
  const [w, d, h] = volume.size;
  let f = max(1, ceil(least / max(w, volume.flat ? 1 : d, h)));
  while (f > 1 && w * d * h * f ** (volume.flat ? 2 : 3) > cap) f--;
  if (f === 1) return volume;
  const e = volume.flat ? 1 : f,
    size = [w * f, d * e, h * f],
    data = new Uint8Array(size[0] * size[1] * size[2]);
  for (let z = 0, i = 0; z < size[2]; z++)
    for (let y = 0; y < size[1]; y++)
      for (let x = 0; x < size[0]; x++, i++)
        data[i] = volume.data[floor(x / f) + w * (floor(y / e) + d * floor(z / f))];
  return new Volume(size, data);
}
/** Voxels per unit of length so that a box gets about the given number of voxels. */
const fineness = (w, d, h, voxels = VOXELS) =>
  min(256 / max(w, d, h), Math.cbrt(voxels / (w * d * h)));
/** The outline turned around the vertical line through its middle. Both sides count the same. */
function fromTurning(mask, name) {
  const flat = fromMask(mask, name),
    [w, , h] = flat.size,
    grid = flat.padded(1),
    deep = distances(grid.data, grid.size, 0),
    out = distances(grid.data, grid.size, 1),
    a = grid.size[0],
    side = (x, z) => {
      const i = min(a - 1, max(0, x + 1)) + a * (z + 1);
      return deep[i] > 0 ? deep[i] - 0.5 : 0.5 - out[i];
    },
    f = 1 / fineness(w, w, h),
    n = round(w / f),
    k = round(h / f),
    data = new Uint8Array(n * n * k);
  for (let z = 0, i = 0; z < k; z++) {
    const row = min(h - 1, floor((z + 0.5) * f)),
      radial = new Float64Array(ceil(w / 2) + 2);
    for (let r = 0; r < radial.length; r++)
      radial[r] = side(round((w - 1) / 2 - r), row) + side(round((w - 1) / 2 + r), row);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++, i++) {
        const r = Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) * f,
          low = min(radial.length - 2, floor(r)),
          t = min(1, r - low);
        if (r <= w / 2 + 0.5 && radial[low] * (1 - t) + radial[low + 1] * t > 0) data[i] = 1;
      }
  }
  const cut = new Volume([n, n, k], data).cropped();
  if (!cut)
    throw Error('Nothing is left after turning the drawing. Draw it around the middle line.');
  return cut;
}
/**
 * For every filled place of a picture the radius of the largest disc that holds it and fits into the picture.
 * A limb gets half its width everywhere, and a round part its radius.
 */
function thickness(w, h, inside) {
  const out = new Float64Array(w * h),
    discs = [];
  for (let z = 0, i = 0; z < h; z++)
    for (let x = 0; x < w; x++, i++) {
      const r = inside(x, z);
      if (r <= 0) continue;
      // Only a disc whose neighbors do not hold it entirely can be the largest one somewhere.
      if (
        inside(x + 1, z) < r + 0.95 &&
        inside(x - 1, z) < r + 0.95 &&
        inside(x, z + 1) < r + 0.95 &&
        inside(x, z - 1) < r + 0.95
      )
        discs.push([r, x, z]);
    }
  discs.sort((a, b) => b[0] - a[0]);
  const used = [];
  for (const disc of discs) {
    const [r, cx, cz] = disc;
    // Nothing new if it lies in a larger one, up to half a pixel.
    if (used.some(([s, x, z]) => (x - cx) ** 2 + (z - cz) ** 2 <= (s - r + 0.5) ** 2)) continue;
    used.push(disc);
    for (let z = max(0, ceil(cz - r)); z <= min(h - 1, cz + r); z++)
      for (let x = max(0, ceil(cx - r)); x <= min(w - 1, cx + r); x++) {
        const i = x + w * z;
        // The largest one comes first, so the first one counts.
        if (!out[i] && (x - cx) ** 2 + (z - cz) ** 2 < r * r) out[i] = r;
      }
  }
  for (let z = 0, i = 0; z < h; z++)
    for (let x = 0; x < w; x++, i++) out[i] ||= max(0, inside(x, z));
  return out;
}
/** Average over a small square, but only over places of the picture. So steps get soft and the edge stays. */
function soften(field, w, h, reach) {
  if (reach < 1) return field;
  let from = field;
  for (const [step, length, lines] of [
    [1, w, h],
    [w, h, w],
  ]) {
    const to = new Float64Array(field.length);
    for (let l = 0; l < lines; l++) {
      const start = step === 1 ? l * w : l;
      let sum = 0,
        count = 0;
      for (let k = -reach; k < length; k++) {
        const next = k + reach,
          last = k - reach - 1;
        if (next < length && from[start + next * step] > 0) {
          sum += from[start + next * step];
          count++;
        }
        if (last >= 0 && from[start + last * step] > 0) {
          sum -= from[start + last * step];
          count--;
        }
        if (k >= 0 && from[start + k * step] > 0) to[start + k * step] = sum / count;
      }
    }
    from = to;
  }
  return from;
}
/**
 * A picture that is its own mirror image but for a wobbly edge gets exactly symmetric. A part that only one side
 * has, such as a slanted stem, is no wobble, and then the picture stays as it is.
 */
function mirrorMask(volume) {
  const { size, data } = volume,
    [w, , h] = size,
    odd = new Uint8Array(data.length);
  let both = 0,
    all = 0;
  for (let z = 0; z < h; z++)
    for (let x = 0; x < w; x++) {
      const a = data[x + w * z],
        b = data[w - 1 - x + w * z];
      if (a || b) all++;
      if (a && b) both++;
      else if (a || b) odd[x + w * z] = 1;
    }
  if (both === all || both < 0.93 * all) return volume;
  const deepest = new Volume(size, odd).depths.reduce((a, b) => max(a, b), 0) - 0.5;
  if (deepest > 0.02 * max(w, h)) return volume;
  const out = data.slice();
  for (let z = 0; z < h; z++)
    for (let x = 0; x < w >> 1; x++) {
      // Of both halves the fuller one counts, so nothing thin gets lost.
      const a = x + w * z,
        b = w - 1 - x + w * z;
      out[a] = out[b] = data[a] || data[b] ? 1 : 0;
    }
  return new Volume(size, out);
}
/**
 * The outline as a rounded body: limbs become round, discs become balls, and broad parts get a flat dome. The
 * front view stays faithful to the drawing.
 */
function fromSculpted(mask, name = 'The drawing') {
  const flat = mirrorMask(fromMask(mask, name)),
    [w, , h] = flat.size,
    deep = flat.depths,
    a = w + 2,
    /** Distance to the edge. */
    inside = (x, z) => (x < 0 || z < 0 || x >= w || z >= h ? 0 : deep[x + 1 + a * (z + 1)] - 0.5),
    long = max(w, h),
    cap = max(1, 0.2 * long),
    // Soft, so that a limb grows out of a body and the steps of the picture do not count as limbs.
    ball = soften(thickness(w, h, inside), w, h, max(1, round(0.03 * long))),
    half = new Float64Array(w * h);
  let maxHalf = 0;
  for (let z = 0, i = 0; z < h; z++)
    for (let x = 0; x < w; x++, i++) {
      const r = inside(x, z);
      if (r <= 0) continue;
      const u = min(1, r / ball[i]);
      // Very broad parts do not get deeper and deeper.
      half[i] = max(min(r, 1), cap * Math.tanh(ball[i] / cap) * sqrt(u * (2 - u)));
      maxHalf = max(maxHalf, half[i]);
    }
  const depth = max(2, 2 * maxHalf),
    f = 1 / fineness(w, depth, h, 90000),
    nx = max(1, round(w / f)),
    ny = max(2, round(depth / f)),
    nz = max(1, round(h / f)),
    data = new Uint8Array(nx * ny * nz);
  for (let z = 0; z < nz; z++) {
    const sz = min(h - 1, floor((z + 0.5) * f));
    for (let x = 0; x < nx; x++) {
      const sx = min(w - 1, floor((x + 0.5) * f)),
        t = half[sx + w * sz];
      if (!(t > 0)) continue;
      const reach = max(t, 0.55 * f);
      for (let y = 0; y < ny; y++)
        if (abs(y + 0.5 - ny / 2) * f < reach) data[x + nx * (y + ny * z)] = 1;
    }
  }
  const cut = new Volume([nx, ny, nz], data).cropped();
  if (!cut) throw Error(name + ' is empty. Draw something first.');
  return cut;
}
/**
 * The block that shows one outline from the front and the other one from the right. Both outlines
 * get the same height. In the side view the front of the shape is on the left.
 */
function fromOutlines(front, side) {
  const a = fromMask(front, 'The front outline'),
    b = fromMask(side, 'The side outline'),
    w = a.size[0] / a.size[2],
    d = b.size[0] / b.size[2],
    f = fineness(w, d, 1),
    size = [w, d, 1].map((v) => max(1, round(v * f))),
    data = new Uint8Array(size[0] * size[1] * size[2]),
    pick = (v, x, z, wide) =>
      v.data[
        floor(((x + 0.5) * v.size[0]) / wide) + v.size[0] * floor(((z + 0.5) * v.size[2]) / size[2])
      ];
  for (let z = 0, i = 0; z < size[2]; z++)
    for (let y = 0; y < size[1]; y++)
      for (let x = 0; x < size[0]; x++, i++)
        if (pick(a, x, z, size[0]) && pick(b, y, z, size[1])) data[i] = 1;
  const cut = new Volume(size, data).cropped();
  if (!cut) throw Error('The two outlines have nothing in common.');
  return cut;
}

/* Images */

/**
 * RGBA pixels to a mask. threshold is a brightness from 0 to 255, null finds it by itself. Dark parts
 * are the shape, or bright ones with invert. invert = null takes what does not touch the border. swap takes everything
 * else in the end. Where a picture is clear, nothing was drawn, so that stays outside if there is any choice.
 */
function maskFromImage(image, { threshold = null, invert = null, swap = false } = {}) {
  const { width, height, data } = image ?? {};
  if (!(width > 0) || !(height > 0) || data?.length !== width * height * 4)
    throw Error('The picture is damaged: its size does not fit its pixels.');
  const n = width * height,
    light = new Float64Array(n),
    clear = new Uint8Array(n),
    bars = new Float64Array(256);
  let empty = 0;
  for (let i = 0; i < n; i++) {
    const a = data[4 * i + 3] / 255,
      v = 0.299 * data[4 * i] + 0.587 * data[4 * i + 1] + 0.114 * data[4 * i + 2];
    if (a < 0.5) {
      clear[i] = 1;
      empty++;
    }
    light[i] = v * a + 255 * (1 - a);
  }
  const out = new Uint8Array(n);
  // A picture with a clear background shows its shape by that alone.
  if (threshold === null && invert === null && empty > 0.02 * n && empty < n) {
    for (let i = 0; i < n; i++) out[i] = +(!!clear[i] === swap);
    return { width, height, data: out };
  }
  for (let i = 0; i < n; i++) if (!clear[i]) bars[min(255, round(light[i]))]++;
  let level = threshold === null ? split(bars) : threshold;
  if (threshold !== null && !(threshold >= 0 && threshold <= 255)) level = 128;
  let bright = invert;
  if (invert === null) {
    let dark = 0,
      all = 0;
    for (let x = 0; x < width; x++)
      for (const y of [0, height - 1]) {
        all++;
        if (light[x + width * y] < level) dark++;
      }
    for (let y = 0; y < height; y++)
      for (const x of [0, width - 1]) {
        all++;
        if (light[x + width * y] < level) dark++;
      }
    bright = dark > all / 2;
  }
  for (let i = 0; i < n; i++) out[i] = !clear[i] && light[i] < level !== bright ? 1 : 0;
  if (swap) {
    const rest = out.map((x, i) => (clear[i] ? 0 : 1 - x));
    if (rest.includes(1)) out.set(rest);
    else for (let i = 0; i < n; i++) out[i] = 1 - out[i];
  }
  return { width, height, data: out };
}
/** The brightness that separates dark from bright best (method of Otsu). */
function split(bars) {
  let all = 0,
    sum = 0;
  bars.forEach((v, i) => {
    all += v;
    sum += v * i;
  });
  let below = 0,
    part = 0,
    best = 0,
    level = 128;
  for (let i = 0; i < 256; i++) {
    below += bars[i];
    part += bars[i] * i;
    if (!below || below === all) continue;
    const gap = part / below - (sum - part) / (all - below),
      score = below * (all - below) * gap * gap;
    if (score > best) {
      best = score;
      level = i + 1;
    }
  }
  return level;
}

module.exports = {
  Volume,
  distances,
  refined,
  fineness,
  fromMask,
  fromTurning,
  fromSculpted,
  fromOutlines,
  maskFromImage,
};
