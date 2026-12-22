/* Ground, walls and paths. Neighboring cells share one mesh with a chamfered rim.
 * Corners are darkened where other cells block the light, so a map needs no extra
 * pass for soft shading. */
import { V, PI, half } from './studio.js';
import { nearestCell } from './geometry.js';
const T = Kit;

/** Corner bearings and neighbor offsets of a square or hexagonal cell, one per side. */
const tiles = {
  square: {
    n: 4,
    next: [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ],
  },
  hex: {
    n: 6,
    next: [
      [1, 0],
      [0, 1],
      [-1, 1],
      [-1, 0],
      [0, -1],
      [1, -1],
    ],
  },
};
for (const tile of Object.values(tiles)) {
  const { n } = tile,
    R = 0.5 / Math.cos(PI / n);
  Object.assign(tile, {
    normals: tile.next.map((_, k) => [Math.cos((2 * PI * k) / n), Math.sin((2 * PI * k) / n)]),
    corners: tile.next.map((_, k) => {
      const a = ((2 * k - 1) * PI) / n;
      return [R * Math.cos(a), R * Math.sin(a)];
    }),
  });
}

/** Collects shaded corners and winds every triangle to face the way its corners do. */
function mesher() {
  const position = [],
    normal = [],
    color = [],
    index = [];
  function triangle(a, b, c) {
    const [ax, ay, az, bx, by, bz, ex, ey, ez] = [a, b, c].flatMap((i) =>
        position.slice(3 * i, 3 * i + 3),
      ),
      ux = bx - ax,
      uy = by - ay,
      uz = bz - az,
      vx = ex - ax,
      vy = ey - ay,
      vz = ez - az;
    const face =
      (uy * vz - uz * vy) * (normal[3 * a] + normal[3 * b] + normal[3 * c]) +
      (uz * vx - ux * vz) * (normal[3 * a + 1] + normal[3 * b + 1] + normal[3 * c + 1]) +
      (ux * vy - uy * vx) * (normal[3 * a + 2] + normal[3 * b + 2] + normal[3 * c + 2]);
    if (face > 0) index.push(a, b, c);
    else index.push(a, c, b);
  }
  function build() {
    const geometry = new T.BufferGeometry();
    for (const [name, list] of Object.entries({ position, normal, color }))
      geometry.setAttribute(name, new T.BufferAttribute(new Float32Array(list), 3));
    geometry.setIndex(new T.BufferAttribute(new Uint32Array(index), 1));
    geometry.computeBoundingSphere();
    return geometry;
  }
  return { position, normal, color, triangle, build };
}

/**
 * @param {Iterable<number[]>} cells lattice positions [x, y, z]
 * @param {{
 *   hex?: boolean, rim?: number, low?: (z: number) => number, high?: (z: number) => number,
 *   solid: (x: number, y: number, z: number) => boolean,
 *   blocked?: (x: number, y: number, height: number) => boolean,
 *   tone: (x: number, y: number, z: number, top: boolean) => number[],
 *   shade?: number,
 * }} options solid tells which cells belong to this mesh and blocked what stops the light at a height
 */
export function mass(
  cells,
  {
    hex = false,
    rim = 0.035,
    low = (z) => z,
    high = (z) => z + 1,
    solid,
    blocked = (x, y, height) => {
      const z = Math.floor(height + 1e-6);
      return height < high(z) && solid(x, y, z);
    },
    tone,
    shade = 0.5,
  },
) {
  const { n, next, normals, corners } = tiles[hex ? 'hex' : 'square'],
    { position, normal, color, triangle, build } = mesher(),
    light = [],
    owner = [];
  const row = hex ? Math.sqrt(0.75) : 1;
  let cx, cz, id, x, y, z, side, cap;
  // Part of the light that reaches a corner, from four points just outside it.
  function open(px, py, pz, nx, ny, nz, tx, tz) {
    let hidden = 0;
    for (const a of [-0.36, 0.36])
      for (const b of [-0.36, 0.36]) {
        const u = px + 0.3 * nx + a * tx + (ny ? b * -tz : 0),
          w = pz + 0.3 * nz + a * tz + (ny ? b * tx : 0),
          h = py + 0.3 * ny + (ny ? 0 : b);
        if (h < 0) {
          hidden++;
          continue;
        }
        const v = w / row,
          [i, j] = nearestCell(u - (hex ? v / 2 : 0), v, hex);
        if (blocked(i, j, h)) hidden++;
      }
    return 1 - (shade * hidden) / 4;
  }
  function vertex(px, py, pz, nx, ny, nz, tx, tz) {
    const bright = open(cx + px, py, cz + pz, nx, ny, nz, tx, tz),
      base = ny ? cap : side;
    position.push(cx + px, py, cz + pz);
    normal.push(nx, ny, nz);
    color.push(base[0] * bright, base[1] * bright, base[2] * bright);
    light.push(bright);
    owner.push(id);
    return position.length / 3 - 1;
  }
  id = -1;
  for (const cell of cells) {
    id++;
    [x, y, z] = cell;
    cx = x + (hex ? y / 2 : 0);
    cz = y * row;
    const bottom = low(z),
      top = high(z),
      bare = next.map(([dx, dy]) => !solid(x + dx, y + dy, z)),
      roof = !solid(x, y, z + 1);
    if (!roof && !bare.includes(true)) continue;
    side = tone(x, y, z, false);
    cap = tone(x, y, z, true);
    // Where two sides meet at a corner, each moved in by the rim if it is an outer side.
    const joint = (k, inset) => {
      const a = normals[(k + n - 1) % n],
        b = normals[k],
        p = 0.5 - (bare[(k + n - 1) % n] ? inset : 0),
        q = 0.5 - (bare[k] ? inset : 0),
        d = a[0] * b[1] - a[1] * b[0];
      return [(p * b[1] - q * a[1]) / d, (q * a[0] - p * b[0]) / d];
    };
    const crown = [];
    if (roof) {
      for (let k = 0; k < n; k++) {
        const [px, pz] = joint(k, rim),
          [nx, nz] = normals[k];
        crown.push(vertex(px, top, pz, 0, 1, 0, nx, nz));
      }
      const middle = vertex(0, top, 0, 0, 1, 0, 1, 0);
      for (let k = 0; k < n; k++) triangle(middle, crown[k], crown[(k + 1) % n]);
    }
    const walls = [];
    for (let k = 0; k < n; k++) {
      if (!bare[k]) continue;
      const [nx, nz] = normals[k],
        tx = -nz,
        tz = nx,
        [ax, az] = corners[k],
        [bx, bz] = corners[(k + 1) % n],
        from = bare[(k + n - 1) % n] ? rim : 0,
        to = bare[(k + 1) % n] ? rim : 0,
        lip = roof ? top - rim : top;
      const at = (px, py, pz) => vertex(px, py, pz, nx, 0, nz, tx, tz);
      const a = at(ax + tx * from, bottom, az + tz * from),
        b = at(bx - tx * to, bottom, bz - tz * to),
        c = at(bx - tx * to, lip, bz - tz * to),
        d = at(ax + tx * from, lip, az + tz * from);
      triangle(a, b, c);
      triangle(a, c, d);
      walls[k] = [a, b, c, d];
      if (!roof || !rim) continue;
      triangle(d, c, crown[(k + 1) % n]);
      triangle(d, crown[(k + 1) % n], crown[k]);
      // Close the open end of a rim that runs into another block.
      for (const [near, corner, end, top] of [
        [(k + n - 1) % n, k, d, crown[k]],
        [(k + 1) % n, (k + 1) % n, c, crown[(k + 1) % n]],
      ]) {
        if (bare[near]) continue;
        const [dx, dy] = next[near],
          [ex, ey] = next[k];
        if (!solid(x + dx + ex, y + dy + ey, z) && !solid(x + dx, y + dy, z + 1)) continue;
        const [px, pz] = corners[corner];
        triangle(end, top, vertex(px, high(z), pz, nx * 0.7, 0.7, nz * 0.7, tx, tz));
      }
    }
    for (let k = 0; k < n; k++) {
      const before = walls[(k + n - 1) % n],
        after = walls[k];
      if (!before || !after || !rim) continue;
      triangle(before[1], after[0], after[3]);
      triangle(before[1], after[3], before[2]);
      if (roof) triangle(before[2], after[3], crown[k]);
    }
  }
  const geometry = build();
  geometry.userData.owner = owner;
  /** Change the tone of whole cells without touching their soft shading. */
  geometry.userData.repaint = (tone) => {
    const { array } = geometry.attributes.color;
    for (let i = 0; i < owner.length; i++) {
      const c = tone(owner[i], normal[3 * i + 1] === 1);
      for (let k = 0; k < 3; k++) array[3 * i + k] = c[k] * light[i];
    }
    geometry.attributes.color.needsUpdate = true;
  };
  return geometry;
}

const reach = 4,
  // Directions over a level spot, denser towards the zenith, as light arrives from an even sky.
  rays = Array.from({ length: 40 }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / 40),
      a = i * PI * (3 - Math.sqrt(5));
    return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)];
  });
/** Distance along a ray to the closest box, or Infinity. */
function distance(from, way, boxes) {
  let best = Infinity;
  for (const { low, high } of boxes) {
    let near = 0,
      far = best;
    for (let k = 0; k < 3 && near < far; k++) {
      const a = (low[k] - from[k]) / way[k],
        b = (high[k] - from[k]) / way[k];
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
    }
    if (near < far) best = near;
  }
  return best;
}
/**
 * Solid boxes of any size as one clay model. Seams between touching boxes vanish and
 * outer edges are chamfered. Corners are darkened where other boxes block the light.
 * @param {{low: number[], high: number[], tag?: string}[]} boxes in scene axes, so y is up
 * @param {{rim?: number, tone: (tag: string, top: boolean) => number[], shade?: number}} options
 */
export function blocks(boxes, { rim = 0.05, tone, shade = 0.75 }) {
  const { position, normal, color, triangle, build } = mesher(),
    distinct = (list, gap) =>
      list.sort((a, b) => a - b).filter((x, i) => !i || x - list[i - 1] > gap),
    planes = [0, 1, 2].map((k) =>
      distinct(
        boxes.flatMap((b) => [b.low[k], b.high[k]]),
        1e-6,
      ),
    ),
    // Shading changes fastest close to an edge, so corners sit closer together there.
    cuts = planes.map((list) => {
      const near = list.flatMap((x) => [0.1, 0.3, 0.7, 1.4, 2.6].flatMap((d) => [x - d, x + d])),
        even = [];
      for (let x = list[0]; x < list.at(-1); x += 2.5) even.push(x);
      return distinct([...near, ...even], 0.02);
    }),
    count = planes.map((list) => list.length - 1),
    middle = (k, i) => (planes[k][i] + planes[k][i + 1]) / 2,
    tags = new Map();
  const name = (cell) => cell.join();
  for (let i = 0; i < count[0]; i++)
    for (let j = 0; j < count[1]; j++)
      for (let k = 0; k < count[2]; k++) {
        const c = [middle(0, i), middle(1, j), middle(2, k)],
          box = boxes.findLast((b) => c.every((x, a) => x > b.low[a] && x < b.high[a]));
        if (box) tags.set(name([i, j, k]), box.tag);
      }
  const next = (cell, axis, way) => cell.map((x, k) => (k === axis ? x + way : x)),
    solid = (cell) => tags.has(name(cell)),
    faces = new Map();
  /** Corner list of one side of a cell, stopping short of outer edges. */
  function along(cell, axis) {
    const low = planes[axis][cell[axis]],
      high = planes[axis][cell[axis] + 1],
      r = Math.min(rim, (high - low) / 3),
      a = low + (solid(next(cell, axis, -1)) ? 0 : r),
      b = high - (solid(next(cell, axis, 1)) ? 0 : r);
    return [a, ...cuts[axis].filter((x) => x > a + 0.02 && x < b - 0.02), b];
  }
  function vertex(p, n, tag, inside = p) {
    const axis = n.findIndex((x) => Math.abs(x) > 0.9);
    let hidden = 0;
    if (axis >= 0)
      for (const [x, y, z] of rays) {
        const way = [0, 0, 0];
        way[axis] = z * n[axis];
        way[(axis + 1) % 3] = x || 1e-9;
        way[(axis + 2) % 3] = y || 1e-9;
        hidden += Math.max(0, 1 - distance(inside, way, boxes) / reach);
      }
    const bright = 1 - (shade * hidden) / rays.length;
    position.push(...p);
    normal.push(...n);
    color.push(...tone(tag, n[1] > 0.9).map((x) => x * bright));
    return position.length / 3 - 1;
  }
  const cells = [...tags].map(([key, tag]) => ({ cell: key.split(',').map(Number), tag })),
    ways = [-1, 1],
    side = (cell, axis, way) => faces.get(name(cell) + '/' + axis + '/' + way);
  for (const { cell, tag } of cells)
    for (let axis = 0; axis < 3; axis++)
      for (const way of ways) {
        // Nobody sees the underside of the whole model.
        if (axis === 1 && way < 0 && !cell[1]) continue;
        if (solid(next(cell, axis, way))) continue;
        const u = (axis + 1) % 3,
          v = (axis + 2) % 3,
          us = along(cell, u),
          vs = along(cell, v),
          n = [0, 0, 0],
          at = [0, 0, 0],
          within = (x, list) => Math.min(Math.max(x, list[0] + 0.02), list.at(-1) - 0.02);
        n[axis] = way;
        at[axis] = planes[axis][cell[axis] + (way > 0 ? 1 : 0)];
        const grid = us.map((x) =>
          vs.map((y) => {
            const p = [...at],
              inside = [...at];
            p[u] = x;
            p[v] = y;
            inside[axis] += 0.01 * way;
            inside[u] = within(x, us);
            inside[v] = within(y, vs);
            return vertex(p, n, tag, inside);
          }),
        );
        for (let i = 1; i < us.length; i++)
          for (let j = 1; j < vs.length; j++) {
            triangle(grid[i - 1][j - 1], grid[i][j - 1], grid[i][j]);
            triangle(grid[i - 1][j - 1], grid[i][j], grid[i - 1][j]);
          }
        faces.set(name(cell) + '/' + axis + '/' + way, {
          /** Corners along the edge shared with another side of the same cell. */
          edge: (other, towards) =>
            other === u
              ? grid[towards < 0 ? 0 : us.length - 1]
              : grid.map((row) => row[towards < 0 ? 0 : vs.length - 1]),
        });
      }
  // Chamfers join the sides that meet at an outer edge.
  for (const { cell, tag } of cells)
    for (let a = 0; a < 3; a++) {
      const b = (a + 1) % 3,
        c = (a + 2) % 3;
      for (const s of ways)
        for (const r of ways) {
          const one = side(cell, a, s)?.edge(b, r),
            two = side(cell, b, r)?.edge(a, s);
          if (!one || !two) continue;
          for (let i = 1; i < one.length; i++) {
            triangle(one[i - 1], one[i], two[i]);
            triangle(one[i - 1], two[i], two[i - 1]);
          }
          for (const q of ways) {
            const beyond = next(cell, c, q),
              i = q < 0 ? 0 : one.length - 1;
            if (!solid(beyond)) {
              const third = side(cell, c, q);
              if (a === 0 && third) triangle(one[i], two[i], third.edge(a, s).at(r < 0 ? 0 : -1));
              continue;
            }
            if (side(beyond, a, s) && side(beyond, b, r)) continue;
            // The rim runs into another block. Close its open end.
            const p = [0, 0, 0],
              n = [0, 0, 0];
            p[a] = planes[a][cell[a] + (s > 0 ? 1 : 0)];
            p[b] = planes[b][cell[b] + (r > 0 ? 1 : 0)];
            p[c] = planes[c][cell[c] + (q > 0 ? 1 : 0)];
            n[a] = s * Math.SQRT1_2;
            n[b] = r * Math.SQRT1_2;
            triangle(one[i], two[i], vertex(p, n, tag));
          }
        }
    }
  return build();
}

/**
 * Matte surface with optional hairlines, one pixel wide at any zoom. They follow the
 * cells on level faces up to a top height, and also the layers when sides is set. A rim
 * too thin to draw takes the shade of the face above it, so distant edges stay clean.
 * @param {{grid?: {color: number, hex?: boolean, sides?: boolean, strength?: number, top?: number} | null, [key: string]: any}} [options]
 */
export function clay({ grid = null, ...options } = {}) {
  const material = new T.MeshLambertMaterial({ vertexColors: true, toneMapped: false, ...options }),
    uniforms = {
      lineColor: { value: new T.Color(grid?.color ?? 0) },
      lineStrength: { value: grid?.strength ?? 1 },
      lineTop: { value: grid?.top ?? 1e6 },
    };
  material.defines = {
    ...(grid ? { GRID: '' } : {}),
    ...(grid?.hex ? { HEX_GRID: '' } : {}),
    ...(grid?.sides ? { SIDE_GRID: '' } : {}),
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vPlace;\nvarying vec3 vFacing;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvPlace = ( modelMatrix * vec4( position, 1.0 ) ).xyz;\nvFacing = abs( normal );',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vPlace;
        varying vec3 vFacing;
        uniform vec3 lineColor;
        uniform float lineStrength;
        uniform float lineTop;
        float gridLine( vec2 p ) {
          vec2 w = fwidth( p );
          float soft = max( w.x, w.y );
          #ifdef HEX_GRID
            vec2 r = vec2( 1.0, 1.7320508 ), h = r * 0.5;
            vec2 a = mod( p + h, r ) - h, b = mod( p, r ) - h;
            vec2 q = abs( dot( a, a ) < dot( b, b ) ? a : b );
            float d = 0.5 - max( q.x, q.x * 0.5 + q.y * 0.8660254 );
            float line = clamp( 1.0 - d / soft, 0.0, 1.0 );
          #else
            vec2 d = abs( fract( p ) - 0.5 ) / max( w, vec2( 1e-6 ) );
            vec2 l = clamp( 1.0 - d, 0.0, 1.0 );
            float line = max( l.x, l.y );
          #endif
          return line * ( 1.0 - smoothstep( 0.12, 0.45, soft ) );
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        #ifdef GRID
          float hairline = vFacing.y > 0.99 && vPlace.y < lineTop ? gridLine( vPlace.xz ) : 0.0;
          #ifdef SIDE_GRID
            if ( vFacing.x > 0.99 ) hairline = gridLine( vPlace.zy - vec2( 0.0, 0.5 ) );
            if ( vFacing.z > 0.99 ) hairline = gridLine( vPlace.xy - vec2( 0.0, 0.5 ) );
          #endif
          diffuseColor.rgb = mix( diffuseColor.rgb, lineColor, lineStrength * hairline );
        #endif`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = normalize( mix( normal, ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz,
          smoothstep( 0.45, 0.9, fwidth( vFacing.y ) ) ) );`,
      );
  };
  return material;
}

/** Colors of the model world for the light and the dark theme. */
export const palette = (dark) =>
  dark
    ? {
        floor: 0x26292f,
        grid: 0x363a42,
        fog: 0x17191d,
        wall: [0x4a4f59, 0x434852],
        faint: [0x343841, 0x2f333b],
        raised: [0x46608f, 0x3d5580],
        seam: 0x5c626e,
        ink: 0xe8eaee,
        water: [0x24516e, 0x3c7191],
        shade: 0x000000,
      }
    : {
        floor: 0xf6f7f8,
        grid: 0xdcdfe4,
        fog: 0xd3d6dc,
        wall: [0xd9dce1, 0xd3d7dd],
        faint: [0xc4c8cf, 0xbfc3ca],
        raised: [0xa9bfec, 0x9fb6e6],
        seam: 0xbfc4cc,
        ink: 0x22252b,
        water: [0x9fcbe2, 0xc9e3f0],
        shade: 0x0b0f18,
      };

/** Blurred dark rectangles that anchor objects to the ground. Each instance has its own strength. */
export function softShadows(parent, count, { size = 0.48, blur = 0.3, tone = 0x0b0f18 } = {}) {
  const geometry = new T.PlaneGeometry(1, 1).rotateX(-half),
    strength = new T.InstancedBufferAttribute(new Float32Array(count), 1);
  geometry.setAttribute('strength', strength);
  const reach = size + blur,
    material = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { tone: { value: new T.Color(tone) } },
      vertexShader: `
        attribute float strength;
        varying vec2 vAt;
        varying float vStrength;
        void main() {
          vAt = position.xz * ${(2 * reach).toFixed(4)};
          vStrength = strength;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position * ${(2 * reach).toFixed(4)}, 1.0 );
        }`,
      fragmentShader: `
        uniform vec3 tone;
        varying vec2 vAt;
        varying float vStrength;
        void main() {
          vec2 d = smoothstep( ${reach.toFixed(4)}, ${(size - blur).toFixed(4)}, abs( vAt ) );
          gl_FragColor = vec4( tone, vStrength * d.x * d.y );
        }`,
    });
  const mesh = new T.InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  parent.add(mesh);
  const matrix = new T.Matrix4();
  return {
    mesh,
    set(i, x, y, z, value, w = 1, d = 1, slant = 0) {
      strength.array[i] = value;
      matrix.makeScale(w, 1, d).setPosition(x, y, z);
      matrix.elements[8] = slant * d;
      mesh.setMatrixAt(i, matrix);
      strength.needsUpdate = mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}

/** Round the corners of a polyline. */
export function smooth(points, radius = 0.32, steps = 5) {
  const out = [points[0]];
  for (let i = 1; i + 1 < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      c = points[i + 1],
      u = a.clone().sub(b),
      v = c.clone().sub(b),
      p = u.length(),
      q = v.length();
    if (p < 1e-9 || q < 1e-9) continue;
    u.divideScalar(p);
    v.divideScalar(q);
    if (u.dot(v) < -0.9999) continue;
    const r = Math.min(radius, p / 2, q / 2);
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      out.push(
        b
          .clone()
          .addScaledVector(u, r * (1 - t) ** 2)
          .addScaledVector(v, r * t ** 2),
      );
    }
  }
  if (points.length > 1) out.push(points.at(-1));
  return out;
}
/** A thin round line. The attribute along holds the distance from its start, or to its end. */
export function tube(points, radius, sides = 6, backwards = false) {
  const position = [],
    along = [],
    index = [];
  let distance = 0,
    side = V(1, 0, 0);
  points.forEach((p, i) => {
    const before = points[Math.max(0, i - 1)],
      after = points[Math.min(points.length - 1, i + 1)],
      d = after.clone().sub(before).normalize();
    if (i) distance += p.distanceTo(before);
    if (Math.abs(d.y) < 0.95) side = V(-d.z, 0, d.x).normalize();
    const up = V().crossVectors(side, d).normalize(),
      out = V().crossVectors(d, up).normalize();
    for (let k = 0; k < sides; k++) {
      const a = (2 * PI * (k + 0.5)) / sides,
        q = p
          .clone()
          .addScaledVector(out, radius * Math.cos(a))
          .addScaledVector(up, radius * Math.sin(a));
      position.push(q.x, q.y, q.z);
      along.push(distance);
      if (!i) continue;
      const j = (k + 1) % sides,
        m = (i - 1) * sides;
      index.push(m + k, m + j, m + sides + j, m + k, m + sides + j, m + sides + k);
    }
  });
  if (backwards) along.forEach((d, i) => (along[i] = distance - d));
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('along', new T.BufferAttribute(new Float32Array(along), 1));
  geometry.setIndex(new T.BufferAttribute(new Uint32Array(index), 1));
  return geometry;
}
/**
 * Flat color, broken into dashes when dash is the length of one dash and gap.
 * @param {number} color
 * @param {{dash?: number, [key: string]: any}} [options]
 */
export function stroke(color, { dash = 0, ...options } = {}) {
  const material = new T.MeshBasicMaterial({
    color,
    side: T.DoubleSide,
    toneMapped: false,
    ...options,
  });
  if (dash) {
    // A define keeps materials with different dashes apart in the shader cache.
    material.defines = { DASH: dash.toFixed(3) };
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute float along;\nvarying float vAlong;',
        )
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlong = along;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vAlong;')
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\nif ( fract( vAlong / DASH ) > 0.58 ) discard;',
        );
    };
  }
  return material;
}
