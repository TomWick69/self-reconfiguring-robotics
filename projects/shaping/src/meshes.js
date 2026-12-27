/* 3D files: read .obj and .stl, then fill them with small voxels.
 *
 * Real files are messy. They have holes, inverted faces, broken numbers and wrong counters. Everything
 * that can be saved is used, and every loss is told in plain words. */
'use strict';
const { Volume, fineness } = require('./pictures');
const { min, max, abs, floor, ceil } = Math;
const MOST = 1000000;

/* Reading */

const bytesOf = (data) =>
  data instanceof Uint8Array
    ? data
    : data instanceof ArrayBuffer
      ? new Uint8Array(data)
      : ArrayBuffer.isView(data)
        ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
        : null;
const plural = (n, one, many) => (n === 1 ? '1 ' + one : n + ' ' + many);

/**
 * Read a model. data is the text of an .obj file or the content of an .stl file.
 * @param {string} name
 * @param {string | ArrayBuffer | Uint8Array} data
 * @param {{ materials?: string[], textures?: Record<string, { width: number, height: number, data: ArrayLike<number> }> }} [extra]
 *   the text of .mtl files, and the pictures that they name, for the colors of an .obj file
 * @returns {{ triangles: Float32Array, notes: string[],
 *   colors: ((triangle: number, p: number, q: number) => number) | null }} colors: the color of a point, a number like
 *   0xff8800 or -1. The point is p of the way from the first corner to the second, and q of the way to the third
 */
function parseMesh(name, data, { materials = [], textures = {} } = {}) {
  const bytes = typeof data === 'string' ? null : bytesOf(data);
  if (typeof data !== 'string' && !bytes) throw Error('The file could not be read.');
  if (!(typeof data === 'string' ? data : bytes).length) throw Error('The file is empty.');
  const ending = String(name ?? '')
      .toLowerCase()
      .split('.')
      .pop(),
    text = () => (bytes ? new TextDecoder().decode(bytes) : /** @type {string} */ (data)),
    notes = [];
  let corners,
    /** The look of every triangle, if the file has colors. @type {Look[]} */
    colors = [];
  if (bytes && ending !== 'obj' && binary(bytes)) corners = readBinary(bytes, notes);
  else {
    const content = text();
    corners =
      ending === 'stl' || (ending !== 'obj' && /^\s*facet\s/m.test(content))
        ? readText(content)
        : readObj(content, notes, (colors = []), { library: readMaterials(materials), textures });
  }
  // Broken numbers and triangles without any area are of no use.
  const good = [],
    kept = [];
  let broken = 0;
  for (let i = 0; i + 8 < corners.length; i += 9) {
    let fine = true;
    for (let k = 0; k < 9; k++) if (!(abs(corners[i + k]) < 1e30)) fine = false;
    if (!fine) broken++;
    else if (!flat(corners, i)) {
      for (let k = 0; k < 9; k++) good.push(corners[i + k]);
      kept.push(colors[i / 9] ?? -1);
    }
  }
  if (broken)
    notes.push(plural(broken, 'triangle', 'triangles') + ' with broken numbers left out.');
  if (!good.length) throw Error('The file holds no triangles.');
  if (good.length > 9 * MOST)
    throw Error('The model has more than a million triangles. Make it simpler first.');
  return {
    triangles: Float32Array.from(good),
    colors: kept.some((look) => look !== -1) ? (t, p, q) => colorAt(kept[t], p, q) : null,
    notes,
  };
}
/**
 * One color, or something that changes from corner to corner: the colors of the corners, or a picture.
 * @typedef {number | { tints: number[][] } | { image: any, at: number[][], plain: number }} Look
 */
/** @param {Look} look @param {number} p @param {number} q */
function colorAt(look, p, q) {
  if (typeof look === 'number') return look;
  /** @param {number[][]} corners @param {number} k */
  const blend = (corners, k) => {
    const [a, b, c] = corners;
    return a[k] + p * (b[k] - a[k]) + q * (c[k] - a[k]);
  };
  if ('tints' in look) return shade([0, 1, 2].map((k) => blend(look.tints, k)));
  // A picture repeats beyond its borders.
  const { image, at, plain } = look,
    [u, v] = [0, 1].map((k) => {
      const w = blend(at, k);
      return w >= 0 && w <= 1 ? w : w - floor(w);
    }),
    x = min(image.width - 1, floor(u * image.width)),
    y = min(image.height - 1, floor((1 - v) * image.height)),
    i = 4 * (x + image.width * y);
  return image.data[i + 3] >= 128 ? shade([0, 1, 2].map((k) => image.data[i + k] / 255)) : plain;
}
/** Two corners in the same place. */
const flat = (t, i) => {
  const same = (a, b) => t[a] === t[b] && t[a + 1] === t[b + 1] && t[a + 2] === t[b + 2];
  return same(i, i + 3) || same(i + 3, i + 6) || same(i, i + 6);
};

/** Is this .stl file binary? The size tells it, because some binary files start with "solid" too. */
function binary(bytes) {
  if (bytes.length < 84) return false;
  const count = new DataView(bytes.buffer, bytes.byteOffset).getUint32(80, true);
  if (bytes.length === 84 + 50 * count) return true;
  const start = new TextDecoder('latin1').decode(bytes.subarray(0, 2000));
  if (/^\s*solid/.test(start) && /facet|endsolid/.test(start)) return false;
  // Text has no zero bytes.
  return bytes.subarray(0, 2000).includes(0);
}
function readBinary(bytes, notes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length),
    told = view.getUint32(80, true),
    count = floor((bytes.length - 84) / 50),
    use = min(told || count, count),
    out = new Float64Array(9 * use);
  if (told !== count && told > count)
    notes.push('The file promises ' + told + ' triangles but holds only ' + count + '.');
  for (let i = 0; i < use; i++)
    for (let k = 0; k < 9; k++) out[9 * i + k] = view.getFloat32(84 + 50 * i + 12 + 4 * k, true);
  return out;
}
function readText(text) {
  const out = [];
  for (const facet of text.split(/\bfacet\b/i).slice(1)) {
    const points = [...facet.matchAll(/\bvertex\s+(\S+)\s+(\S+)\s+(\S+)/gi)].slice(0, 3);
    if (points.length === 3)
      for (const p of points) out.push(Number(p[1]), Number(p[2]), Number(p[3]));
  }
  return out;
}
/** Colors of materials by their names. @param {string[]} files the text of .mtl files */
function readMaterials(files) {
  const library = new Map();
  let entry = null;
  for (const line of files.join('\n').split(/\r\n|\n|\r/)) {
    const [word, ...rest] = line.trim().split(/\s+/);
    if (word === 'newmtl') library.set(rest.join(' '), (entry = { color: -1, texture: '' }));
    else if (word === 'Kd' && entry && rest.length >= 3 && rest.slice(0, 3).every((v) => +v >= 0))
      entry.color = shade(rest.map(Number));
    else if (word === 'map_Kd' && entry) entry.texture = plainName(pictureOf(rest));
  }
  return library;
}
/** The name of a picture stands behind its options and may have spaces. Three of them have one to three numbers. */
const OPTIONS = {
  '-blendu': 1,
  '-blendv': 1,
  '-clamp': 1,
  '-bm': 1,
  '-boost': 1,
  '-texres': 1,
  '-imfchan': 1,
  '-type': 1,
  '-mm': 2,
};
function pictureOf(words) {
  let i = 0;
  while (i < words.length - 1 && (words[i] in OPTIONS || /^-[ost]$/.test(words[i]))) {
    const most = OPTIONS[words[i++]];
    if (most) i += most;
    else for (let k = 0; k < 3 && i < words.length - 1 && Number.isFinite(+words[i]); k++) i++;
  }
  return words.slice(i).join(' ');
}
/** Name of a file without its folder. */
const plainName = (path) => path.split(/[\\/]/).pop().toLowerCase();
/** Red, green and blue from 0 to 1 as one number like 0xff8800. */
const shade = (rgb) =>
  [0, 1, 2].reduce((sum, k) => sum * 256 + Math.round(255 * max(0, min(1, rgb[k]))), 0);

/**
 * @param {string} text
 * @param {string[]} notes
 * @param {Look[]} colors gets the look of every triangle
 * @param {{ library: Map<string, { color: number, texture: string }>, textures: Record<string, any> }} looks
 */
function readObj(text, notes, colors, { library, textures }) {
  const points = [],
    /** Colors of the corners. Some programs write them behind the coordinates. */
    tints = [],
    places = [],
    out = [];
  let missing = 0,
    curves = 0,
    material = null;
  /** The look of a triangle: the colors of its corners, the picture on it, or the color of its material. */
  function lookOf(corners) {
    const own = corners.map(({ i }) => tints[i]);
    if (own.every(Boolean)) return { tints: own };
    const image = material && textures[material.texture],
      at = corners.map(({ t }) => places[t]),
      plain = material ? material.color : -1;
    return image && at.every((place) => place?.every(Number.isFinite))
      ? { image, at, plain }
      : plain;
  }
  for (const line of text.replace(/\\\r?\n/g, ' ').split(/\r\n|\n|\r/)) {
    const all = line.trim().split(/\s+/),
      remark = all.findIndex((word) => word.startsWith('#')),
      // The name of a material may have such a sign.
      words = remark < 0 || all[0] === 'usemtl' ? all : all.slice(0, remark);
    if (words[0] === 'v') {
      points.push([Number(words[1]), Number(words[2]), Number(words[3])]);
      // Red, green and blue, and sometimes how solid it is
      const tint = words.slice(4, 7).map(Number);
      tints.push(
        [7, 8].includes(words.length) && tint.every((v) => v >= 0 && v <= 1) ? tint : null,
      );
    } else if (words[0] === 'vt') places.push([Number(words[1]), Number(words[2] ?? 0)]);
    else if (words[0] === 'usemtl') material = library.get(words.slice(1).join(' ')) ?? null;
    else if (words[0] === 'f') {
      const loop = [];
      for (const word of words.slice(1)) {
        if (word.startsWith('#')) break;
        const [a, b] = word.split('/'),
          i = parseInt(a, 10),
          t = parseInt(b, 10),
          at = i < 0 ? points.length + i : i - 1,
          p = points[at];
        if (p)
          // The numbers of the corner and of its place on the picture go along with it.
          loop.push(Object.assign([...p], { i: at, t: t < 0 ? places.length + t : t - 1 }));
        else missing++;
      }
      for (const t of split(loop)) {
        for (const p of t) out.push(p[0], p[1], p[2]);
        colors.push(lookOf(t));
      }
    } else if (words[0] === 'surf' || words[0] === 'curv') curves++;
  }
  if (missing)
    notes.push(
      plural(missing, 'corner', 'corners') + ' of faces point to nowhere and were left out.',
    );
  if (curves) notes.push('Curved surfaces in the file are not supported and were left out.');
  return out;
}
/** Cut a polygon into triangles. Hollows in its outline are respected. */
function split(loop) {
  if (loop.length < 3) return [];
  if (loop.length === 3) return [loop];
  // The normal from the sum over all edges (Newell) also works for polygons that are not quite flat.
  const n = [0, 0, 0];
  loop.forEach((p, i) => {
    const q = loop[(i + 1) % loop.length];
    n[0] += (p[1] - q[1]) * (p[2] + q[2]);
    n[1] += (p[2] - q[2]) * (p[0] + q[0]);
    n[2] += (p[0] - q[0]) * (p[1] + q[1]);
  });
  const k = abs(n[0]) > abs(n[1]) ? (abs(n[0]) > abs(n[2]) ? 0 : 2) : abs(n[1]) > abs(n[2]) ? 1 : 2,
    sign = n[k] < 0 ? -1 : 1,
    u = (k + 1) % 3,
    v = (k + 2) % 3,
    area = (a, b, c) => sign * ((b[u] - a[u]) * (c[v] - a[v]) - (b[v] - a[v]) * (c[u] - a[u])),
    rest = loop.slice(),
    out = [];
  let turns = 0;
  while (rest.length > 3 && turns < rest.length) {
    const [a, b, c] = rest,
      ear =
        area(a, b, c) > 0 &&
        !rest.slice(3).some((p) => area(a, b, p) >= 0 && area(b, c, p) >= 0 && area(c, a, p) >= 0);
    if (ear) {
      out.push([a, b, c]);
      rest.splice(1, 1);
      turns = 0;
    } else {
      rest.push(rest.shift());
      turns++;
    }
  }
  // A polygon that crosses itself: a fan is as good as anything.
  for (let i = 1; i + 1 < rest.length; i++) out.push([rest[0], rest[i], rest[i + 1]]);
  return out;
}

/* Filling */

/** Connected parts of the mesh and the edges at which it is open. */
function parts(t) {
  const ids = new Map(),
    corner = new Int32Array(t.length / 3),
    parent = [];
  const root = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  for (let i = 0; i < corner.length; i++) {
    const key = t[3 * i] + ' ' + t[3 * i + 1] + ' ' + t[3 * i + 2];
    let id = ids.get(key);
    if (id === undefined) {
      id = parent.length;
      ids.set(key, id);
      parent.push(id);
    }
    corner[i] = id;
  }
  const edges = new Map();
  for (let i = 0; i < corner.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const a = corner[i + k],
        b = corner[i + ((k + 1) % 3)];
      parent[root(a)] = root(b);
      const key = min(a, b) * parent.length + max(a, b),
        e = edges.get(key) ?? [0, 0];
      e[0]++;
      e[1] += a < b ? 1 : -1;
      edges.set(key, e);
    }
  let open = 0,
    twisted = 0;
  for (const [count, turn] of edges.values()) {
    if (count % 2) open++;
    else if (turn) twisted++;
  }
  const names = new Map(),
    part = new Int32Array(corner.length / 3);
  for (let i = 0; i < part.length; i++) {
    const r = root(corner[3 * i]);
    if (!names.has(r)) names.set(r, names.size);
    part[i] = names.get(r);
  }
  return { part, count: names.size, open, twisted, edges: edges.size };
}

/**
 * Fill a model with voxels.
 * @param {ArrayLike<number>} triangles
 * @param {'y' | 'z'} up
 */
function fromMesh(triangles, up = 'z') {
  if (!triangles?.length || triangles.length % 9) throw Error('The model holds no triangles.');
  const notes = [],
    count = triangles.length / 9,
    t = new Float64Array(triangles.length),
    low = [Infinity, Infinity, Infinity],
    high = [-Infinity, -Infinity, -Infinity];
  // The viewer looks along +y here. In files with y up, the viewer looks along -z.
  for (let i = 0; i < t.length; i += 3) {
    const x = triangles[i],
      y = triangles[i + 1],
      z = triangles[i + 2];
    t[i] = x;
    t[i + 1] = up === 'y' ? -z : y;
    t[i + 2] = up === 'y' ? y : z;
    for (let k = 0; k < 3; k++) {
      if (!Number.isFinite(t[i + k])) throw Error('The model holds broken numbers.');
      low[k] = min(low[k], t[i + k]);
      high[k] = max(high[k], t[i + k]);
    }
  }
  const span = high.map((v, k) => v - low[k]),
    longest = max(...span);
  if (!(longest > 0)) throw Error('The model has no size: all its corners lie in one place.');
  const extent = span.map((v) => max(v, longest / 200)),
    f = fineness(...extent),
    size = extent.map((v) => max(1, ceil(v * f - 1e-6))),
    [w, d, h] = size;
  // Voxel units, centered in the block.
  for (let i = 0; i < t.length; i++)
    t[i] = (t[i] - low[i % 3]) * f + (size[i % 3] - span[i % 3] * f) / 2;

  const { part, count: bodies, open, twisted, edges } = parts(t),
    shell = new Uint8Array(w * d * h);
  for (let i = 0; i < count; i++) touch(t, 9 * i, size, shell);

  // Orientation of every part, so that parts which overlap add up and cavities stay empty.
  const flip = orient(t, part, bodies),
    votes = new Uint8Array(w * d * h);
  let odd = 0,
    lines = 0;
  const signed = twisted <= edges * 0.01;
  for (let axis = 0; axis < 3; axis++) {
    const result = scan(t, part, flip, size, axis, signed, votes);
    odd += result.odd;
    lines += result.lines;
  }
  let sure = 0,
    likely = 0;
  for (const v of votes) {
    if (v >= 2) likely++;
    if (v === 3) sure++;
  }
  const data = new Uint8Array(w * d * h);
  // Lines that enter and never leave, or directions that do not agree: there is no real inside.
  if (odd > 0.2 * lines || (open && sure < 0.6 * likely)) {
    // Mostly open: there is no inside.
    data.set(shell);
    notes.push('The model is an open surface, so only a skin was built.');
  } else {
    for (let i = 0; i < data.length; i++) if (votes[i] >= 2) data[i] = 1;
    // Sheets thinner than a voxel have no inside, but they are part of the shape.
    const solid = data.slice(),
      a = w,
      b = w * d;
    for (let z = 0, i = 0; z < h; z++)
      for (let y = 0; y < d; y++)
        for (let x = 0; x < w; x++, i++) {
          if (!shell[i] || solid[i]) continue;
          let near = false;
          for (let k = -1; k <= 1 && !near; k++)
            for (let j = -1; j <= 1 && !near; j++)
              for (let e = -1; e <= 1; e++)
                if (
                  x + e >= 0 &&
                  x + e < w &&
                  y + j >= 0 &&
                  y + j < d &&
                  z + k >= 0 &&
                  z + k < h &&
                  solid[i + e + a * j + b * k]
                )
                  near = true;
          if (!near) data[i] = 1;
        }
    if (open) notes.push('The model has holes in its surface, so its inside was guessed.');
  }
  const volume = new Volume(size, data).cropped();
  if (!volume) throw Error('The model is too thin to be built.');
  return { volume, notes };
}
/** +1 or -1 for every part: turn parts inside out unless they are cavities of another part. */
function orient(t, part, bodies) {
  const flip = new Int8Array(bodies).fill(1);
  if (bodies > 300) return flip;
  const volume = new Float64Array(bodies),
    first = new Int32Array(bodies).fill(-1);
  for (let i = 0; i < part.length; i++) {
    const a = 9 * i;
    if (first[part[i]] < 0) first[part[i]] = i;
    volume[part[i]] +=
      t[a] * (t[a + 4] * t[a + 8] - t[a + 5] * t[a + 7]) -
      t[a + 1] * (t[a + 3] * t[a + 8] - t[a + 5] * t[a + 6]) +
      t[a + 2] * (t[a + 3] * t[a + 7] - t[a + 4] * t[a + 6]);
  }
  for (let p = 0; p < bodies; p++) {
    if (volume[p] >= 0) continue;
    // Count the outer parts around one corner with a line upwards.
    const x = t[9 * first[p]] + 1e-4,
      y = t[9 * first[p] + 1] + 2e-4,
      z = t[9 * first[p] + 2];
    const hits = new Map();
    for (let i = 0; i < part.length; i++) {
      if (part[i] === p) continue;
      const at = crossing(t, 9 * i, 2, x, y);
      if (at !== null && at > z) hits.set(part[i], (hits.get(part[i]) ?? 0) + 1);
    }
    let around = 0;
    for (const v of hits.values()) around += v % 2;
    if (around % 2 === 0) flip[p] = -1;
  }
  return flip;
}
/**
 * Where a line along an axis through (a, b) meets a triangle, or null. Shared edges count for exactly
 * one of their two triangles, because both compute them in the same order.
 */
function crossing(t, i, axis, a, b) {
  const u = (axis + 1) % 3,
    v = (axis + 2) % 3;
  let inside = false;
  for (let k = 0; k < 3; k++) {
    let p = i + 3 * k,
      q = i + 3 * ((k + 1) % 3);
    if (t[p + v] > b === t[q + v] > b) continue;
    if (t[p + v] > t[q + v] || (t[p + v] === t[q + v] && t[p + u] > t[q + u])) [p, q] = [q, p];
    if (a < t[p + u] + ((b - t[p + v]) / (t[q + v] - t[p + v])) * (t[q + u] - t[p + u]))
      inside = !inside;
  }
  if (!inside) return null;
  const ux = t[i + 3 + u] - t[i + u],
    uy = t[i + 3 + v] - t[i + v],
    uz = t[i + 3 + axis] - t[i + axis],
    vx = t[i + 6 + u] - t[i + u],
    vy = t[i + 6 + v] - t[i + v],
    vz = t[i + 6 + axis] - t[i + axis],
    det = ux * vy - uy * vx;
  if (!det) return null;
  const s = ((a - t[i + u]) * vy - (b - t[i + v]) * vx) / det,
    r = (ux * (b - t[i + v]) - uy * (a - t[i + u])) / det;
  return t[i + axis] + s * uz + r * vz;
}
/** Lines along one axis through all voxel centers. Voxels inside get one more vote. */
function scan(t, part, flip, size, axis, signed, votes) {
  const u = (axis + 1) % 3,
    v = (axis + 2) % 3,
    jump = [1, size[0], size[0] * size[1]],
    lists = Array.from({ length: size[u] * size[v] }, () => null);
  for (let i = 0; i < part.length; i++) {
    const p = 9 * i,
      a0 = max(0, ceil(min(t[p + u], t[p + 3 + u], t[p + 6 + u]) - 0.5)),
      a1 = min(size[u] - 1, floor(max(t[p + u], t[p + 3 + u], t[p + 6 + u]) - 0.5)),
      b0 = max(0, ceil(min(t[p + v], t[p + 3 + v], t[p + 6 + v]) - 0.5)),
      b1 = min(size[v] - 1, floor(max(t[p + v], t[p + 3 + v], t[p + 6 + v]) - 0.5));
    if (a0 > a1 || b0 > b1) continue;
    const det =
        (t[p + 3 + u] - t[p + u]) * (t[p + 6 + v] - t[p + v]) -
        (t[p + 3 + v] - t[p + v]) * (t[p + 6 + u] - t[p + u]),
      turn = (det > 0 ? 1 : -1) * flip[part[i]];
    for (let b = b0; b <= b1; b++)
      for (let a = a0; a <= a1; a++) {
        const at = crossing(t, p, axis, a + 0.5, b + 0.5);
        if (at !== null) (lists[a + size[u] * b] ??= []).push([at, turn]);
      }
  }
  let odd = 0,
    lines = 0;
  lists.forEach((list, i) => {
    if (!list) return;
    lines++;
    if (list.length % 2) odd++;
    list.sort((a, b) => a[0] - b[0]);
    const start = (i % size[u]) * jump[u] + floor(i / size[u]) * jump[v];
    let sum = 0;
    for (let k = 0; k + 1 < list.length; k++) {
      sum = signed && list.length % 2 === 0 ? sum + list[k][1] : sum ? 0 : 1;
      if (!sum) continue;
      const to = min(size[axis] - 1, ceil(list[k + 1][0] - 0.5) - 1);
      for (let c = max(0, ceil(list[k][0] - 0.5)); c <= to; c++) votes[start + c * jump[axis]]++;
    }
  });
  return { odd, lines };
}
/** Mark all voxels that a triangle touches (separating axes for a box and a triangle). */
function touch(t, i, size, shell) {
  const lo = [0, 0, 0],
    hi = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    lo[k] = max(0, min(size[k] - 1, floor(min(t[i + k], t[i + 3 + k], t[i + 6 + k]))));
    hi[k] = max(0, min(size[k] - 1, floor(max(t[i + k], t[i + 3 + k], t[i + 6 + k]))));
  }
  const [w, d] = size;
  if (lo[0] === hi[0] && lo[1] === hi[1] && lo[2] === hi[2]) {
    shell[lo[0] + w * (lo[1] + d * lo[2])] = 1;
    return;
  }
  const e = [0, 1, 2].map((k) => {
      const p = i + 3 * k,
        q = i + 3 * ((k + 1) % 3);
      return [t[q] - t[p], t[q + 1] - t[p + 1], t[q + 2] - t[p + 2]];
    }),
    n = [
      e[0][1] * e[1][2] - e[0][2] * e[1][1],
      e[0][2] * e[1][0] - e[0][0] * e[1][2],
      e[0][0] * e[1][1] - e[0][1] * e[1][0],
    ],
    axes = [n];
  for (const [x, y, z] of e) axes.push([0, -z, y], [z, 0, -x], [-y, x, 0]);
  const spans = axes.map((a) => {
    const p = [0, 3, 6].map((k) => a[0] * t[i + k] + a[1] * t[i + k + 1] + a[2] * t[i + k + 2]),
      r = (abs(a[0]) + abs(a[1]) + abs(a[2])) / 2 + 1e-9;
    return [a[0], a[1], a[2], min(...p) - r, max(...p) + r];
  });
  for (let z = lo[2]; z <= hi[2]; z++)
    for (let y = lo[1]; y <= hi[1]; y++)
      for (let x = lo[0]; x <= hi[0]; x++) {
        let hit = true;
        for (const [a, b, c, from, to] of spans) {
          const v = a * (x + 0.5) + b * (y + 0.5) + c * (z + 0.5);
          if (v < from || v > to) {
            hit = false;
            break;
          }
        }
        if (hit) shell[x + w * (y + d * z)] = 1;
      }
}

module.exports = { parseMesh, fromMesh };
